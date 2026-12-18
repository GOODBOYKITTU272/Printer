"""ApplyWizz Windows Print Agent — Heartbeat & Outbound Job Polling Service."""

import argparse
import logging
import os
import platform
import sys
import threading
import time
from pathlib import Path
from typing import IO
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


_LOCK_HANDLE: IO[str] | None = None


def acquire_instance_lock(lock_path: Path) -> None:
    """
    Acquire an OS-enforced non-blocking file lock so only one agent runs.
    OS automatically releases the lock on crash or power loss (no stale PID bugs).
    """
    global _LOCK_HANDLE
    handle = lock_path.open("a+")
    try:
        if platform.system() == "Windows":
            import msvcrt

            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as exc:
        handle.close()
        raise RuntimeError("Another ApplyWizz Print Agent instance is already running") from exc

    handle.seek(0)
    handle.truncate()
    handle.write(str(os.getpid()))
    handle.flush()
    _LOCK_HANDLE = handle


def release_instance_lock() -> None:
    global _LOCK_HANDLE
    if _LOCK_HANDLE is None:
        return
    try:
        if platform.system() == "Windows":
            import msvcrt

            _LOCK_HANDLE.seek(0)
            msvcrt.locking(_LOCK_HANDLE.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(_LOCK_HANDLE.fileno(), fcntl.LOCK_UN)
    except OSError:
        pass
    try:
        _LOCK_HANDLE.close()
    finally:
        _LOCK_HANDLE = None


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

        orientation = job.get("orientation", "portrait")
        pages_per_sheet = int(job.get("pagesPerSheet", 1) or 1)
        margins = str(job.get("margins", "default") or "default")
        scale_mode = str(job.get("scaleMode", "fit") or "fit")
        scale_percent = int(job.get("scalePercent", 100) or 100)
        duplex_edge = str(job.get("duplexEdge", "long") or "long")
        collate = bool(job.get("collate", True))
        reverse_order = bool(job.get("reverseOrder", False))
        copies = int(job["copies"])

        sheet_sides_per_copy, pre_imposed = prepare_printable_pdf(
            raw_path,
            job["fileMime"],
            job["pageRange"],
            ready_pdf,
            orientation=orientation,
            pages_per_sheet=pages_per_sheet,
            margins=margins,
            scale_mode=scale_mode,
            scale_percent=scale_percent,
            reverse_order=reverse_order,
            copies=copies,
            collate=collate,
        )
        effective_copies = 1 if (not collate and copies > 1) else copies
        expected_total = sheet_sides_per_copy * copies

        result = dispatch_print_job(
            cfg=cfg,
            pdf_path=ready_pdf,
            target_printer=job["targetPrinter"],
            color_mode=job["colorMode"],
            sides=job["sides"],
            copies=effective_copies,
            expected_pages=expected_total,
            orientation=orientation,
            scale_mode=scale_mode,
            duplex_edge=duplex_edge,
            pre_imposed=pre_imposed,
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

    lock_path = cfg.temp_dir / "agent.lock"
    acquire_instance_lock(lock_path)

    # Clean up any leftover temp files if the Windows PC rebooted mid-job
    for stale in cfg.temp_dir.glob("*_raw"):
        stale.unlink(missing_ok=True)
    for stale in cfg.temp_dir.glob("*_ready*.pdf"):
        stale.unlink(missing_ok=True)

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
        release_instance_lock()

    return 0


if __name__ == "__main__":
    sys.exit(main())
