"""Silent PDF printing via SumatraPDF and Windows print queue monitoring."""

import json
import platform
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from config import AgentConfig
from printer_health import (
    NO_WINDOW_FLAG,
    decode_printer_flags,
    read_snmp_error_bits,
    read_snmp_page_count,
    tcp_probe,
)

HANDSHAKE_TIMEOUT_SECONDS = 25.0


def evaluate_spooler_wait(
    saw_job: bool,
    elapsed_seconds: float,
    printer_reachable: bool,
    handshake_timeout_seconds: float = HANDSHAKE_TIMEOUT_SECONDS,
) -> str | None:
    """Fail fast when a printer refuses to accept/acknowledge a job beyond handshake timeout."""
    if not saw_job and not printer_reachable and elapsed_seconds >= handshake_timeout_seconds:
        return "Printer did not respond on ITS-WIFI within 25s (check power or sleep state)."
    return None


@dataclass
class DispatchResult:
    success: bool
    windows_job_id: str | None = None
    confirmed_pages: int | None = None
    error_message: str | None = None


def build_sumatra_settings(
    target_printer: str,
    color_mode: str,
    sides: str,
    copies: int,
    orientation: str = "portrait",
    scale_mode: str = "fit",
    duplex_edge: str = "long",
    pre_imposed: bool = False,
) -> str:
    """
    Build SumatraPDF -print-settings flags.
    Both ApplyWizz printers hold A4 trays only (`paper=A4`).
    Hardware invariant: Epson L8050 never receives duplex flags (prevents manual-flip popup).
    """
    if pre_imposed or scale_mode == "actual":
        scale_flag = "noscale"
    elif scale_mode == "shrink":
        scale_flag = "shrink"
    else:
        scale_flag = "fit"

    parts = [scale_flag, "paper=A4", f"{copies}x"]

    if target_printer == "epson_l8050":
        parts.append("simplex")
    elif sides == "double":
        parts.append("duplexshort" if duplex_edge == "short" else "duplexlong")
    else:
        parts.append("simplex")

    parts.append("landscape" if orientation == "landscape" else "portrait")
    parts.append("color" if color_mode == "color" else "monochrome")
    return ",".join(parts)


def _list_print_jobs(printer_name: str) -> list[dict]:
    if platform.system() != "Windows":
        return []
    ps_cmd = (
        f"Get-PrintJob -PrinterName '{printer_name}' -ErrorAction SilentlyContinue "
        "| Select-Object Id, DocumentName, JobStatus | ConvertTo-Json -Compress"
    )
    res = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_cmd],
        capture_output=True,
        text=True,
        timeout=5,
        check=False,
        creationflags=NO_WINDOW_FLAG,
    )
    raw = res.stdout.strip()
    if not raw:
        return []
    parsed = json.loads(raw)
    return parsed if isinstance(parsed, list) else [parsed]


def dispatch_print_job(
    cfg: AgentConfig,
    pdf_path: Path,
    target_printer: str,
    color_mode: str,
    sides: str,
    copies: int,
    expected_pages: int,
    orientation: str = "portrait",
    scale_mode: str = "fit",
    duplex_edge: str = "long",
    pre_imposed: bool = False,
) -> DispatchResult:
    """Send PDF to HP M208dw or Epson L8050 and monitor Windows spooler completion."""
    if platform.system() != "Windows":
        return DispatchResult(
            success=False,
            error_message="Windows Print Agent must run on a Windows PC to print.",
        )

    printer_name = (
        cfg.epson_printer_name
        if target_printer == "epson_l8050"
        else cfg.hp_printer_name
    )
    printer_ip = cfg.epson_ip if target_printer == "epson_l8050" else cfg.hp_ip

    sumatra = Path(cfg.sumatra_path)
    if not sumatra.exists():
        return DispatchResult(
            success=False,
            error_message=f"SumatraPDF not found at {cfg.sumatra_path}",
        )

    baseline_pages = read_snmp_page_count(printer_ip)
    existing_ids = {str(j.get("Id")) for j in _list_print_jobs(printer_name)}

    settings = build_sumatra_settings(
        target_printer,
        color_mode,
        sides,
        copies,
        orientation,
        scale_mode=scale_mode,
        duplex_edge=duplex_edge,
        pre_imposed=pre_imposed,
    )
    cmd = [
        str(sumatra),
        "-print-to",
        printer_name,
        "-print-settings",
        settings,
        "-silent",
        str(pdf_path),
    ]

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
        creationflags=NO_WINDOW_FLAG,
    )
    if proc.returncode != 0:
        return DispatchResult(
            success=False,
            error_message=f"Print engine failed: {proc.stderr.strip() or proc.returncode}",
        )

    # Watch Windows spooler queue until job clears or hardware stalls
    start_time = time.monotonic()
    deadline = start_time + cfg.spooler_timeout_seconds
    tracked_job_id: str | None = None
    saw_job = False
    last_hw_check = 0.0

    while time.monotonic() < deadline:
        elapsed = time.monotonic() - start_time
        jobs = _list_print_jobs(printer_name)
        new_jobs = [j for j in jobs if str(j.get("Id")) not in existing_ids]

        if not saw_job and new_jobs:
            saw_job = True
            tracked_job_id = str(new_jobs[0].get("Id"))

        if saw_job:
            matching = [j for j in jobs if str(j.get("Id")) == tracked_job_id]
            if not matching:
                break
            status_str = str(matching[0].get("JobStatus", "")).lower()
            if any(err in status_str for err in ("error", "paperout", "offline", "blocked")):
                return DispatchResult(
                    success=False,
                    windows_job_id=tracked_job_id,
                    error_message=f"{printer_name} stalled: {matching[0].get('JobStatus')}",
                )
        elif not jobs and elapsed > 4:
            # Fast spooler already flushed job before first poll
            break

        # Periodic live hardware handshake & SNMP check (every 5s) so dead/empty printers fail fast
        if printer_ip and (elapsed - last_hw_check) >= 5.0:
            last_hw_check = elapsed
            reachable = tcp_probe(printer_ip, timeout=1.0)
            handshake_err = evaluate_spooler_wait(
                saw_job=saw_job,
                elapsed_seconds=elapsed,
                printer_reachable=reachable,
            )
            if handshake_err:
                return DispatchResult(
                    success=False,
                    windows_job_id=tracked_job_id,
                    error_message=f"{printer_name}: {handshake_err}",
                )
            snmp_bits = read_snmp_error_bits(printer_ip)
            if snmp_bits:
                flags = decode_printer_flags("Normal", snmp_error_bits=snmp_bits)
                if not flags["online"]:
                    return DispatchResult(
                        success=False,
                        windows_job_id=tracked_job_id,
                        error_message=f"{printer_name}: {flags['detail']}",
                    )

        time.sleep(1.0)

    if saw_job and any(str(j.get("Id")) == tracked_job_id for j in _list_print_jobs(printer_name)):
        return DispatchResult(
            success=False,
            windows_job_id=tracked_job_id,
            error_message=f"{printer_name} timed out waiting for printout (check paper/power).",
        )

    after_pages = read_snmp_page_count(printer_ip)
    confirmed_pages = (
        max(0, after_pages - baseline_pages)
        if baseline_pages is not None and after_pages is not None
        else expected_pages
    )

    return DispatchResult(
        success=True,
        windows_job_id=tracked_job_id,
        confirmed_pages=confirmed_pages,
    )
