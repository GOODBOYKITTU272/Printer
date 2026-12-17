"""Printer reachability, Windows spooler status, and SNMP page counter probes."""

import asyncio
import json
import platform
import socket
import subprocess
from typing import Any


NO_WINDOW_FLAG: int = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def tcp_probe(ip: str, ports: tuple[int, ...] = (9100, 631), timeout: float = 1.5) -> bool:
    """Check if printer IP responds on Raw 9100 or IPP 631."""
    if not ip:
        return True  # Skip network IP probe if only Windows USB/shared name is configured
    for port in ports:
        try:
            with socket.create_connection((ip, port), timeout=timeout):
                return True
        except OSError:
            continue
    return False


def query_windows_printer(printer_name: str) -> dict[str, Any] | None:
    """Query Windows Print Spooler via PowerShell Get-Printer."""
    if platform.system() != "Windows":
        return None

    ps_cmd = (
        f"Get-Printer -Name '{printer_name}' -ErrorAction Stop "
        "| Select-Object Name, PrinterStatus, WorkOffline | ConvertTo-Json -Compress"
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


async def _snmp_get_int(ip: str, oid: str) -> int | None:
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
        return int(var_binds[0][1])
    except Exception:
        return None


def read_snmp_page_count(ip: str) -> int | None:
    """Read standard Printer MIB lifetime page count (prtMarkerLifeCount)."""
    if not ip:
        return None
    try:
        return asyncio.run(_snmp_get_int(ip, "1.3.6.1.2.1.43.10.2.1.4.1.1"))
    except Exception:
        return None


def probe_printer_health(printer_name: str, ip: str) -> dict[str, Any]:
    """Combine LAN port reachability, Windows Spooler state, and SNMP page count."""
    net_ok = tcp_probe(ip)
    if ip and not net_ok:
        return {
            "online": False,
            "status": "offline",
            "detail": f"Unreachable on ITS LAN ({ip})",
            "pageCount": None,
        }

    win_info = query_windows_printer(printer_name)
    page_count = read_snmp_page_count(ip) if ip else None

    if win_info is None:
        return {
            "online": net_ok,
            "status": "ready" if net_ok else "offline",
            "detail": "Reachable on LAN" if net_ok else "Offline",
            "pageCount": page_count,
        }

    if win_info.get("missing"):
        return {
            "online": False,
            "status": "missing",
            "detail": f"Printer '{printer_name}' not installed in Windows",
            "pageCount": page_count,
        }

    work_offline = bool(win_info.get("WorkOffline"))
    raw_status = str(win_info.get("PrinterStatus", "Normal"))
    lowered = raw_status.lower()

    paper_out = "paperout" in lowered or "paper_out" in lowered
    jammed = "jam" in lowered
    error_flag = "error" in lowered or "offline" in lowered or work_offline

    online = not error_flag and not paper_out and not jammed
    detail = "Ready"
    if work_offline:
        detail = "Windows printer marked Work Offline"
    elif paper_out:
        detail = "Out of paper"
    elif jammed:
        detail = "Paper jam detected"
    elif error_flag:
        detail = f"Printer state: {raw_status}"

    return {
        "online": online,
        "status": lowered,
        "detail": detail,
        "paperOut": paper_out,
        "jammed": jammed,
        "pageCount": page_count,
    }
