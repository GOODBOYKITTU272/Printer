"""Unit tests for Windows PrinterStatus numeric bitmasks and SNMP error parsing."""

from printer_health import decode_printer_flags


def test_decode_numeric_windows_printer_status_codes():
    # 131072 = 0x20000 (TonerLow): printer stays ready with toner_low flag
    toner_low = decode_printer_flags("131072", work_offline=False)
    assert toner_low["online"] is True
    assert toner_low["toner_low"] is True
    assert toner_low["paper_out"] is False

    # 16 = 0x10 (PaperOut)
    paper_out = decode_printer_flags("16", work_offline=False)
    assert paper_out["online"] is False
    assert paper_out["paper_out"] is True
    assert "Out of paper" in paper_out["detail"]

    # 8 = 0x8 (PaperJam)
    jam = decode_printer_flags("8", work_offline=False)
    assert jam["online"] is False
    assert jam["jammed"] is True

    # Text fallback + WorkOffline
    text_out = decode_printer_flags("PaperOut, Error", work_offline=False)
    assert text_out["paper_out"] is True
    assert text_out["online"] is False


def test_decode_snmp_error_state_overrides():
    # SNMP hrPrinterDetectedErrorState: bit 1 (0x40 lowPaper / 0x20 noPaper)
    snmp_no_paper = decode_printer_flags("0", work_offline=False, snmp_error_bits=0x20)
    assert snmp_no_paper["paper_out"] is True
    assert snmp_no_paper["online"] is False

    # Bit 4 / 5 door open / cover open (0x08 / 0x04 / 0x02 / serviceRequested) -> not online
    cover_open = decode_printer_flags("0", work_offline=False, snmp_error_bits=0x04)
    assert cover_open["online"] is False


def test_spooler_handshake_fast_fail_helper():
    from dispatcher import evaluate_spooler_wait

    assert (
        evaluate_spooler_wait(
            saw_job=False,
            elapsed_seconds=10.0,
            printer_reachable=False,
            handshake_timeout_seconds=25.0,
        )
        is None
    )
    fail_msg = evaluate_spooler_wait(
        saw_job=False,
        elapsed_seconds=26.0,
        printer_reachable=False,
        handshake_timeout_seconds=25.0,
    )
    assert fail_msg is not None and "did not respond" in fail_msg.lower()

    # If hardware IS reachable and spooler still waiting under overall timeout, keep waiting
    assert (
        evaluate_spooler_wait(
            saw_job=False,
            elapsed_seconds=26.0,
            printer_reachable=True,
            handshake_timeout_seconds=25.0,
        )
        is None
    )
