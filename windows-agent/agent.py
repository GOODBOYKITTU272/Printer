"""ApplyWizz Windows Print Agent — Heartbeat & Outbound Job Polling Service."""

import argparse
import logging
import os
import sys
import threading
import time
from pathlib import Path
import requests

from config import AgentConfig
from dispatcher import dispatch_print_job
from preprocessor import prepare_printable_pdf
from printer_health import probe_printer_health

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("applywizz-agent")


def acquire_pid_lock(lock_path: Path) -> None:
    """Prevent duplicate agent instances on the same Windows PC."""
    if lock_path.exists():
        try:
            old_pid = int(lock_path.read_text().strip())
            if old_pid != os.getpid():
                os.kill(old_pid, 0)
                raise RuntimeError(f"Another agent instance (PID {old_pid}) is already running")
        except ProcessLookupError:
            pass
        except PermissionError:
            raise RuntimeError("Another agent instance appears to be running")
        except ValueError:
            pass
    lock_path.write_text(str(os.getpid()))


def send_heartbeat(cfg: AgentConfig) -> None:
    hp = probe_printer_health(cfg.hp_printer_name, cfg.hp_ip)
    epson = probe_printer_health(cfg.epson_printer_name, cfg.epson_ip)
    requests.post(
        f"{cfg.portal_url}/api/agent/heartbeat",
        headers={"Authorization": f"Bearer {cfg.agent_api_key}"},
        json={
            "agentId": cfg.agent_id,
            "pcName": cfg.pc_name,
            "hp": hp,
            "epson": epson,
        },
        timeout=8,
    ).raise_for_status()


def heartbeat_loop(cfg: AgentConfig, stop_event: threading.Event) -> None:
    while not stop_event.is_set():
        try:
            send_heartbeat(cfg)
        except Exception as exc:
            log.warning("Heartbeat failed: %s", exc)
        stop_event.wait(cfg.heartbeat_interval_seconds)


def process_one_job(cfg: AgentConfig) -> bool:
    headers = {"Authorization": f"Bearer {cfg.agent_api_key}"}
    res = requests.post(f"{cfg.portal_url}/api/agent/claim", headers=headers, timeout=10)
    res.raise_for_status()
    job = res.json().get("job")
    if not job:
        return False

    job_id = job["id"]
    log.info(
        "Claimed job %s (%s -> %s, %s, %sx, range=%s)",
        job_id,
        job["fileName"],
        job["targetPrinter"],
        job["sides"],
        job["copies"],
        job["pageRange"],
    )

    raw_path = cfg.temp_dir / f"{job_id}_raw"
    ready_pdf = cfg.temp_dir / f"{job_id}_ready.pdf"

    try:
        dl = requests.get(job["downloadUrl"], timeout=60)
        dl.raise_for_status()
        raw_path.write_bytes(dl.content)

        selected_pages = prepare_printable_pdf(
            raw_path, job["fileMime"], job["pageRange"], ready_pdf
        )
        expected_total = selected_pages * int(job["copies"])

        result = dispatch_print_job(
            cfg=cfg,
            pdf_path=ready_pdf,
            target_printer=job["targetPrinter"],
            color_mode=job["colorMode"],
            sides=job["sides"],
            copies=int(job["copies"]),
            expected_pages=expected_total,
        )

        requests.post(
            f"{cfg.portal_url}/api/agent/jobs/{job_id}/complete",
            headers=headers,
            json={
                "status": "completed" if result.success else "failed",
                "windowsJobId": result.windows_job_id,
                "confirmedPages": result.confirmed_pages,
                "errorMessage": result.error_message,
            },
            timeout=10,
        ).raise_for_status()
        log.info("Job %s finished: success=%s", job_id, result.success)
    except Exception as exc:
        log.exception("Job %s crashed: %s", job_id, exc)
        try:
            requests.post(
                f"{cfg.portal_url}/api/agent/jobs/{job_id}/complete",
                headers=headers,
                json={"status": "failed", "errorMessage": str(exc)[:450]},
                timeout=10,
            )
        except Exception:
            pass
    finally:
        raw_path.unlink(missing_ok=True)
        ready_pdf.unlink(missing_ok=True)

    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="ApplyWizz Windows Print Agent")
    parser.add_argument(
        "--check-printers",
        action="store_true",
        help="Probe HP M208dw and Epson L8050 once and exit",
    )
    args = parser.parse_args()

    cfg = AgentConfig.from_env()

    if args.check_printers:
        print("HP M208dw:", probe_printer_health(cfg.hp_printer_name, cfg.hp_ip))
        print("Epson L8050:", probe_printer_health(cfg.epson_printer_name, cfg.epson_ip))
        return 0

    lock_path = cfg.temp_dir / "agent.pid"
    acquire_pid_lock(lock_path)

    stop_event = threading.Event()
    hb_thread = threading.Thread(
        target=heartbeat_loop, args=(cfg, stop_event), daemon=True
    )
    hb_thread.start()
    log.info("ApplyWizz Windows Print Agent started (%s)", cfg.pc_name)

    try:
        while True:
            try:
                had_job = process_one_job(cfg)
                if not had_job:
                    time.sleep(cfg.poll_interval_seconds)
            except KeyboardInterrupt:
                break
            except Exception as exc:
                log.warning("Poll error: %s", exc)
                time.sleep(3.0)
    finally:
        stop_event.set()
        lock_path.unlink(missing_ok=True)

    return 0


if __name__ == "__main__":
    sys.exit(main())
