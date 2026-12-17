"""Configuration loader for the ApplyWizz Windows Print Agent."""

from dataclasses import dataclass
import os
import socket
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class AgentConfig:
    portal_url: str
    agent_api_key: str
    agent_id: str
    pc_name: str
    hp_printer_name: str
    hp_ip: str
    epson_printer_name: str
    epson_ip: str
    sumatra_path: str
    poll_interval_seconds: float
    heartbeat_interval_seconds: float
    spooler_timeout_seconds: int
    temp_dir: Path

    @classmethod
    def from_env(cls) -> "AgentConfig":
        portal_url = os.getenv("PORTAL_URL", "").rstrip("/")
        api_key = os.getenv("AGENT_API_KEY", "")
        if not portal_url or not api_key:
            raise RuntimeError("PORTAL_URL and AGENT_API_KEY must be set in .env")

        base_dir = Path(__file__).resolve().parent
        temp_dir = base_dir / "temp"
        temp_dir.mkdir(parents=True, exist_ok=True)

        return cls(
            portal_url=portal_url,
            agent_api_key=api_key,
            agent_id=os.getenv("AGENT_ID", "office-its-win01"),
            pc_name=os.getenv("PC_NAME", socket.gethostname()),
            hp_printer_name=os.getenv("HP_PRINTER_NAME", "HP LaserJet M208dw"),
            hp_ip=os.getenv("HP_IP", ""),
            epson_printer_name=os.getenv("EPSON_PRINTER_NAME", "EPSON L8050 Series"),
            epson_ip=os.getenv("EPSON_IP", ""),
            sumatra_path=os.getenv(
                "SUMATRA_PATH", r"C:\Program Files\SumatraPDF\SumatraPDF.exe"
            ),
            poll_interval_seconds=float(os.getenv("POLL_INTERVAL_SECONDS", "1.5")),
            heartbeat_interval_seconds=float(
                os.getenv("HEARTBEAT_INTERVAL_SECONDS", "10")
            ),
            spooler_timeout_seconds=int(os.getenv("SPOOLER_TIMEOUT_SECONDS", "90")),
            temp_dir=temp_dir,
        )
