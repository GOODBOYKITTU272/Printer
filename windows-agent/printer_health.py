"""Printer reachability, Windows spooler bitmask status, and SNMP MIB probes."""

import asyncio
import json
import platform
import socket
import subprocess
from typing import Any


NO_WINDOW_FLAG: int = getattr(subprocess, "CREATE_NO_WINDOW", 0)

# Windows MSFT_Printer.PrinterStatus bitmask flags when serialized numerically
STATUS_PAPER_OUT = 16
STATUS_PAPER_JAM = 8
STATUS_OFFLINE = 128
STATUS_ERROR = 2
STATUS_TONER_LOW = 131072
STATUS_NO_TONER = 262144

# RFC 2790 hrPrinterDetectedErrorState bit flags (byte 0 bitmask)
SNMP_LOW_PAPER = 0x80
SNMP_NO_PAPER = 0x40 | 0x20
SNMP_LOW_TONER = 0x10
SNMP_NO_TONER = 0x08
SNMP_DOOR_OPEN = 0x04
SNMP_JAMMED = 0x02 | 0x01


def tcp_probe(ip: str, ports: tuple[int, ...] = (9100, 631), timeout: float = 1.5) -> bool:
    """Check if printer IP responds on Raw 9100 or IPP 631."""
    if not ip:
        return True
    for port in ports:
        try:
            with socket.create_connection((ip, port), timeout=timeout):
                return True
        except OSError:
            continue
    return False


def query_windows_printer(printer_name: str) -> dict[str, Any] | None:
    """Query Windows Print Spooler via PowerShell Get-Printer with stringified enum."""
    if platform.system() != "Windows":
        return None

    ps_cmd = (
        f"Get-Printer -Name '{printer_name}' -ErrorAction Stop "
        "| Select-Object Name, @{Name='PrinterStatus';Expression={[string]$_.PrinterStatus}}, "
        "@{Name='PrinterStatusCode';Expression={[int]$_.PrinterStatus}}, WorkOffline "
        "| ConvertTo-Json -Compress"
    )
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_cmd],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
            creationflags=NO_WINDOW_FLAG,
        )
        if res.returncode != 0 or not res.stdout.strip():
            stderr = (res.stderr or "").lower()
            if "no msft_printer" in stderr or "cannot find" in stderr:
                return {"missing": True}
            return None
        return json.loads(res.stdout.strip())
    except Exception:
        return None


async def _snmp_get_value(ip: str, oid: str) -> Any:
    try:
        from pysnmp.hlapi.v3arch.asyncio import (
            CommunityData,
            ContextData,
            ObjectIdentity,
            ObjectType,
            SnmpEngine,
            UdpTransportTarget,
            get_cmd,
        )

        engine = SnmpEngine()
        target = await UdpTransportTarget.create((ip, 161), timeout=1.5, retries=0)
        error_indication, error_status, _, var_binds = await get_cmd(
            engine,
            CommunityData("public", mpModel=1),
            target,
            ContextData(),
            ObjectType(ObjectIdentity(oid)),
        )
        engine.close_dispatcher()
        if error_indication or error_status or not var_binds:
            return None
        return var_binds[0][1]
    except Exception:
        return None


def read_snmp_page_count(ip: str) -> int | None:
    """Read standard Printer MIB lifetime page count (prtMarkerLifeCount)."""
    if not ip:
        return None
    try:
        val = asyncio.run(_snmp_get_value(ip, "1.3.6.1.2.1.43.10.2.1.4.1.1"))
        return int(val) if val is not None else None
    except Exception:
        return None


def read_snmp_error_bits(ip: str) -> int:
    """Read RFC 2790 hrPrinterDetectedErrorState byte bitmask."""
    if not ip:
        return 0
    try:
        val = asyncio.run(_snmp_get_value(ip, "1.3.6.1.2.1.25.3.5.1.2.1"))
        if val is None:
            return 0
        raw = bytes(val)
        return raw[0] if len(raw) > 0 else 0
    except Exception:
        return 0


def decode_printer_flags(
    raw_status: str,
    work_offline: bool = False,
    status_code: int | None = None,
    snmp_error_bits: int = 0,
) -> dict[str, Any]:
    """Decode both numeric MSFT_Printer codes, readable text status, and SNMP error flags."""
    lowered = str(raw_status or "Normal").strip().lower()
    code = status_code
    if code is None and lowered.isdigit():
        code = int(lowered)

    paper_out = (
        "paperout" in lowered
        or "paper_out" in lowered
        or (code is not None and bool(code & STATUS_PAPER_OUT))
        or bool(snmp_error_bits & SNMP_NO_PAPER)
    )
    cover_open = bool(snmp_error_bits & SNMP_DOOR_OPEN)
    jammed = (
        "jam" in lowered
        or (code is not None and bool(code & STATUS_PAPER_JAM))
        or bool(snmp_error_bits & SNMP_JAMMED)
    )
    toner_low = (
        "toner" in lowered
        or (code is not None and bool(code & (STATUS_TONER_LOW | STATUS_NO_TONER)))
        or bool(snmp_error_bits & (SNMP_LOW_TONER | SNMP_NO_TONER))
    )
    error_flag = (
        "error" in lowered
        or "offline" in lowered
        or work_offline
        or cover_open
        or (code is not None and bool(code & (STATUS_OFFLINE | STATUS_ERROR)))
    )

    online = not error_flag and not paper_out and not jammed
    detail = "Ready"
    if work_offline:
        detail = "Windows printer marked Work Offline"
    elif cover_open:
        detail = "Printer door or cover open"
    elif paper_out:
        detail = "Out of paper — refill A4 tray"
    elif jammed:
        detail = "Paper jam detected"
    elif error_flag:
        detail = f"Printer state: {raw_status}"
    elif toner_low:
        detail = "Ready (Toner/Ink Low)"

    return {
        "online": online,
        "status": lowered,
        "detail": detail,
        "paper_out": paper_out,
        "jammed": jammed,
        "toner_low": toner_low,
    }


def probe_printer_health(printer_name: str, ip: str) -> dict[str, Any]:
    """Combine LAN port reachability, Windows Spooler bitmask, and SNMP sensors."""
    net_ok = tcp_probe(ip)
    if ip and not net_ok:
        return {
            "online": False,
            "status": "offline",
            "detail": f"Unreachable on ITS LAN ({ip})",
            "paperOut": False,
            "jammed": False,
            "tonerLow": False,
            "pageCount": None,
        }

    win_info = query_windows_printer(printer_name)
    page_count = read_snmp_page_count(ip) if ip else None
    snmp_bits = read_snmp_error_bits(ip) if ip else 0

    if win_info is None:
        decoded = decode_printer_flags("Normal", work_offline=False, snmp_error_bits=snmp_bits)
        return {
            "online": net_ok and decoded["online"],
            "status": "ready" if (net_ok and decoded["online"]) else decoded["status"],
            "detail": decoded["detail"] if not decoded["online"] else ("Reachable on LAN" if net_ok else "Offline"),
            "paperOut": decoded["paper_out"],
            "jammed": decoded["jammed"],
            "tonerLow": decoded["toner_low"],
            "pageCount": page_count,
        }

    if win_info.get("missing"):
        return {
            "online": False,
            "status": "missing",
            "detail": f"Printer '{printer_name}' not installed in Windows",
            "paperOut": False,
            "jammed": False,
            "tonerLow": False,
            "pageCount": page_count,
        }

    decoded = decode_printer_flags(
        raw_status=str(win_info.get("PrinterStatus", "Normal")),
        work_offline=bool(win_info.get("WorkOffline")),
        status_code=(
            int(win_info["PrinterStatusCode"])
            if win_info.get("PrinterStatusCode") is not None
            else None
        ),
        snmp_error_bits=snmp_bits,
    )

    return {
        "online": decoded["online"],
        "status": decoded["status"],
        "detail": decoded["detail"],
        "paperOut": decoded["paper_out"],
        "jammed": decoded["jammed"],
        "tonerLow": decoded["toner_low"],
        "pageCount": page_count,
    }
