"""Unit tests for page-range slicing, A4 layout imposition, and SumatraPDF flags."""

from pathlib import Path
from PIL import Image
from pypdf import PdfReader, PdfWriter
import pytest

from dispatcher import build_sumatra_settings
from page_layout import A4_HEIGHT_PT, A4_WIDTH_PT
from preprocessor import parse_page_range, prepare_printable_pdf


def test_parse_page_range_valid():
    assert parse_page_range("all", 4) == [1, 2, 3, 4]
    assert parse_page_range("odd", 5) == [1, 3, 5]
    assert parse_page_range("even", 5) == [2, 4]
    assert parse_page_range("4, 1-2", 5) == [1, 2, 4]


def test_parse_page_range_invalid():
    with pytest.raises(ValueError):
        parse_page_range("1-6", 4)
    with pytest.raises(ValueError):
        parse_page_range("3-1", 4)
    with pytest.raises(ValueError):
        parse_page_range("even", 1)


def test_slice_pdf_pages(tmp_path: Path):
    src = tmp_path / "source.pdf"
    writer = PdfWriter()
    for _ in range(5):
        writer.add_blank_page(width=595, height=842)
    with src.open("wb") as f:
        writer.write(f)

    out = tmp_path / "sliced.pdf"
    sheet_sides, pre_imposed = prepare_printable_pdf(
        src, "application/pdf", "2-3, 5", out
    )
    assert sheet_sides == 3
    assert pre_imposed is False
    assert len(PdfReader(str(out)).pages) == 3


def test_nup_imposition_and_reverse_order(tmp_path: Path):
    src = tmp_path / "letter_six.pdf"
    writer = PdfWriter()
    for _ in range(6):
        writer.add_blank_page(width=612, height=792)
    with src.open("wb") as f:
        writer.write(f)

    out = tmp_path / "imposed_4up.pdf"
    sheet_sides, pre_imposed = prepare_printable_pdf(
        src,
        "application/pdf",
        "all",
        out,
        orientation="landscape",
        pages_per_sheet=4,
        margins="minimum",
        scale_mode="fit",
        reverse_order=True,
    )
    assert pre_imposed is True
    assert sheet_sides == 2
    reader = PdfReader(str(out))
    assert len(reader.pages) == 2
    assert float(reader.pages[0].mediabox.width) == pytest.approx(A4_HEIGHT_PT, abs=1)
    assert float(reader.pages[0].mediabox.height) == pytest.approx(A4_WIDTH_PT, abs=1)


def test_uncollated_copies_expand_pages(tmp_path: Path):
    src = tmp_path / "two_pages.pdf"
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    writer.add_blank_page(width=595, height=842)
    with src.open("wb") as f:
        writer.write(f)

    out = tmp_path / "uncollated.pdf"
    sheet_sides, _ = prepare_printable_pdf(
        src,
        "application/pdf",
        "all",
        out,
        copies=3,
        collate=False,
    )
    assert sheet_sides == 2
    assert len(PdfReader(str(out)).pages) == 6


def test_convert_image_to_a4_pdf(tmp_path: Path):
    img_path = tmp_path / "photo.png"
    Image.new("RGB", (800, 600), "blue").save(img_path)

    out = tmp_path / "image.pdf"
    count, pre_imposed = prepare_printable_pdf(
        img_path, "image/png", "all", out, "landscape"
    )
    assert count == 1
    assert pre_imposed is False
    reader = PdfReader(str(out))
    assert len(reader.pages) == 1
    box = reader.pages[0].mediabox
    assert float(box.width) > float(box.height)


def test_sumatra_settings_precision_and_epson_simplex():
    settings = build_sumatra_settings(
        "epson_l8050",
        "color",
        "double",
        2,
        "landscape",
        scale_mode="actual",
        duplex_edge="short",
    )
    assert "noscale" in settings
    assert "paper=A4" in settings
    assert "simplex" in settings
    assert "duplex" not in settings
    assert "landscape" in settings

    hp_short = build_sumatra_settings(
        "hp_m208dw",
        "bw",
        "double",
        3,
        orientation="landscape",
        scale_mode="shrink",
        duplex_edge="short",
    )
    assert "shrink" in hp_short
    assert "paper=A4" in hp_short
    assert "duplexshort" in hp_short
    assert "monochrome" in hp_short

    imposed_settings = build_sumatra_settings(
        "hp_m208dw",
        "bw",
        "double",
        1,
        scale_mode="fit",
        pre_imposed=True,
    )
    assert imposed_settings.startswith("noscale,paper=A4")
