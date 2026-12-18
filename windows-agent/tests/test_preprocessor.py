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


def test_small_poster_image_fits_full_a4_width(tmp_path: Path):
    poster = tmp_path / "poster_864x1152.png"
    Image.new("RGB", (864, 1152), "navy").save(poster)

    out_fit = tmp_path / "poster_fit.pdf"
    prepare_printable_pdf(poster, "image/png", "all", out_fit, orientation="portrait", scale_mode="fit")
    fit_reader = PdfReader(str(out_fit))
    fit_imgs = list(fit_reader.pages[0].images)
    assert len(fit_imgs) == 1
    embedded = fit_imgs[0].image
    # Full A4 canvas at 300 DPI is 2480x3508; fit mode must upscale 864x1152 onto A4 canvas
    assert embedded.size == (2480, 3508)
    # Left edge at x=200 (y=1754) should be navy (dark blue), not white margin!
    r, g, b = embedded.getpixel((200, 1754))
    assert b > 80 and r < 40, f"Expected scaled navy poster pixel near margin, got {(r, g, b)}"

    out_shrink = tmp_path / "poster_shrink.pdf"
    prepare_printable_pdf(poster, "image/png", "all", out_shrink, orientation="portrait", scale_mode="shrink")
    shrink_reader = PdfReader(str(out_shrink))
    shrink_imgs = list(shrink_reader.pages[0].images)
    shrunk = shrink_imgs[0].image
    # Shrink mode must NOT stretch small 864x1152 image outward to x=200
    assert shrunk.getpixel((200, 1754)) == (255, 255, 255)


def test_image_fit_with_nup_imposition(tmp_path: Path):
    poster = tmp_path / "poster_864x1152.png"
    Image.new("RGB", (864, 1152), "teal").save(poster)
    out_2up = tmp_path / "poster_2up.pdf"
    sheets, pre_imposed = prepare_printable_pdf(
        poster,
        "image/png",
        "all",
        out_2up,
        orientation="landscape",
        pages_per_sheet=2,
        margins="minimum",
        scale_mode="fit",
    )
    assert sheets == 1
    assert pre_imposed is True
    assert len(PdfReader(str(out_2up)).pages) == 1
