"""Unit tests for page-range slicing, image-to-A4 PDF, and Epson simplex invariant."""

from pathlib import Path
from PIL import Image
from pypdf import PdfReader, PdfWriter
import pytest

from dispatcher import build_sumatra_settings
from preprocessor import parse_page_range, prepare_printable_pdf


def test_parse_page_range_valid():
    assert parse_page_range("all", 4) == [1, 2, 3, 4]
    assert parse_page_range("4, 1-2", 5) == [1, 2, 4]


def test_parse_page_range_invalid():
    with pytest.raises(ValueError):
        parse_page_range("1-6", 4)
    with pytest.raises(ValueError):
        parse_page_range("3-1", 4)


def test_slice_pdf_pages(tmp_path: Path):
    src = tmp_path / "source.pdf"
    writer = PdfWriter()
    for _ in range(5):
        writer.add_blank_page(width=595, height=842)
    with src.open("wb") as f:
        writer.write(f)

    out = tmp_path / "sliced.pdf"
    count = prepare_printable_pdf(src, "application/pdf", "2-3, 5", out)
    assert count == 3
    assert len(PdfReader(str(out)).pages) == 3


def test_convert_image_to_a4_pdf(tmp_path: Path):
    img_path = tmp_path / "photo.png"
    Image.new("RGB", (800, 600), "blue").save(img_path)

    out = tmp_path / "image.pdf"
    count = prepare_printable_pdf(img_path, "image/png", "all", out, "landscape")
    assert count == 1
    reader = PdfReader(str(out))
    assert len(reader.pages) == 1
    box = reader.pages[0].mediabox
    assert float(box.width) > float(box.height)


def test_epson_always_forces_simplex():
    settings = build_sumatra_settings("epson_l8050", "color", "double", 2, "landscape")
    assert "fit" in settings
    assert "simplex" in settings
    assert "duplex" not in settings
    assert "landscape" in settings

    hp_settings = build_sumatra_settings("hp_m208dw", "bw", "double", 3)
    assert "fit" in hp_settings
    assert "duplexlong" in hp_settings
    assert "monochrome" in hp_settings
    assert "portrait" in hp_settings
