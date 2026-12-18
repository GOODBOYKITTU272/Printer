"""Local PDF page-range slicing and image-to-A4 PDF conversion."""

from pathlib import Path
from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter
from page_layout import compose_a4_pdf, needs_python_imposition


def parse_page_range(raw: str, total_pages: int) -> list[int]:
    """Return 1-indexed sorted page numbers matching `raw` (e.g. 'all', 'odd', 'even', or '1-3, 5')."""
    if total_pages < 1:
        raise ValueError("PDF has zero pages")

    cleaned = (raw or "all").strip().lower()
    if cleaned in ("", "all"):
        return list(range(1, total_pages + 1))

    if cleaned == "odd":
        return [p for p in range(1, total_pages + 1) if p % 2 == 1]

    if cleaned == "even":
        evens = [p for p in range(1, total_pages + 1) if p % 2 == 0]
        if not evens:
            raise ValueError(f"This {total_pages}-page document has no even pages")
        return evens

    selected: set[int] = set()
    for token in [t.strip() for t in cleaned.split(",") if t.strip()]:
        if "-" in token:
            parts = token.split("-", maxsplit=1)
            start = int(parts[0].strip())
            end = int(parts[1].strip())
            if start < 1 or end > total_pages or start > end:
                raise ValueError(f"Invalid page range {token} for {total_pages} pages")
            selected.update(range(start, end + 1))
        else:
            page = int(token)
            if page < 1 or page > total_pages:
                raise ValueError(f"Page {page} out of range 1..{total_pages}")
            selected.add(page)

    if not selected:
        raise ValueError("No valid pages selected")

    return sorted(selected)


def _image_margin_px(margins: str) -> int:
    if margins == "none":
        return 0
    if margins == "minimum":
        return 53  # ~4.5mm at 300 DPI
    return 118  # ~10mm at 300 DPI


def _center_crop_to_box(img: Image.Image, box_w: int, box_h: int) -> Image.Image:
    if img.width <= box_w and img.height <= box_h:
        return img
    left = max(0, (img.width - box_w) // 2)
    top = max(0, (img.height - box_h) // 2)
    right = min(img.width, left + box_w)
    bottom = min(img.height, top + box_h)
    return img.crop((left, top, right, bottom))


def _fit_image_for_mode(
    oriented: Image.Image,
    raw_dpi: tuple[float, float] | None,
    max_w: int,
    max_h: int,
    a4_w: int,
    a4_h: int,
    scale_mode: str,
    scale_percent: int,
) -> Image.Image:
    if scale_mode == "shrink":
        copy = oriented.copy()
        copy.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
        return copy

    if scale_mode == "actual":
        dpi_x = float(raw_dpi[0]) if raw_dpi and raw_dpi[0] > 0 else 96.0
        dpi_y = float(raw_dpi[1]) if raw_dpi and raw_dpi[1] > 0 else dpi_x
        target_w = max(1, round(oriented.width * (300.0 / dpi_x)))
        target_h = max(1, round(oriented.height * (300.0 / dpi_y)))
        scaled = oriented.resize((target_w, target_h), Image.Resampling.LANCZOS)
        return _center_crop_to_box(scaled, a4_w, a4_h)

    fitted = ImageOps.contain(oriented, (max_w, max_h), Image.Resampling.LANCZOS)
    if scale_mode == "custom":
        factor = max(50, min(200, int(scale_percent or 100))) / 100.0
        scaled_w = max(1, round(fitted.width * factor))
        scaled_h = max(1, round(fitted.height * factor))
        scaled = fitted.resize((scaled_w, scaled_h), Image.Resampling.LANCZOS)
        return _center_crop_to_box(scaled, a4_w, a4_h)

    return fitted


def convert_image_to_a4_pdf(
    image_path: Path,
    output_pdf_path: Path,
    orientation: str = "portrait",
    scale_mode: str = "fit",
    margins: str = "default",
    scale_percent: int = 100,
) -> int:
    """Auto-orient image via EXIF and fit cleanly onto a 300-DPI A4 PDF page."""
    a4_w, a4_h = (3508, 2480) if orientation == "landscape" else (2480, 3508)
    margin = _image_margin_px(margins)

    with Image.open(image_path) as img:
        raw_dpi = img.info.get("dpi")
        oriented = ImageOps.exif_transpose(img).convert("RGB")
        max_w = max(100, a4_w - (margin * 2))
        max_h = max(100, a4_h - (margin * 2))
        placed = _fit_image_for_mode(
            oriented,
            raw_dpi if isinstance(raw_dpi, tuple) else None,
            max_w,
            max_h,
            a4_w,
            a4_h,
            scale_mode,
            scale_percent,
        )

        canvas = Image.new("RGB", (a4_w, a4_h), "white")
        offset_x = (a4_w - placed.width) // 2
        offset_y = (a4_h - placed.height) // 2
        canvas.paste(placed, (offset_x, offset_y))
        canvas.save(output_pdf_path, "PDF", resolution=300.0)

    return 1


def _convert_image_full_bleed_pdf(image_path: Path, output_pdf_path: Path) -> None:
    """Save EXIF-oriented image directly as a marginless PDF before A4 N-up imposition."""
    with Image.open(image_path) as img:
        oriented = ImageOps.exif_transpose(img).convert("RGB")
        oriented.save(output_pdf_path, "PDF", resolution=96.0)


def prepare_printable_pdf(
    input_path: Path,
    file_mime: str,
    page_range: str,
    output_pdf_path: Path,
    orientation: str = "portrait",
    pages_per_sheet: int = 1,
    margins: str = "default",
    scale_mode: str = "fit",
    scale_percent: int = 100,
    reverse_order: bool = False,
    copies: int = 1,
    collate: bool = True,
) -> tuple[int, bool]:
    """
    Normalize input document into a sliced, ready-to-print A4 PDF.
    Returns (sheet_sides_per_copy, was_pre_imposed).
    """
    if file_mime.startswith("image/"):
        pre_imposed = needs_python_imposition(pages_per_sheet, margins, scale_mode)
        if not pre_imposed and (collate or copies <= 1):
            convert_image_to_a4_pdf(
                input_path,
                output_pdf_path,
                orientation=orientation,
                scale_mode=scale_mode,
                margins=margins,
                scale_percent=scale_percent,
            )
            return 1, False

        img_pdf = output_pdf_path.with_suffix(".img.pdf")
        _convert_image_full_bleed_pdf(input_path, img_pdf)
        reader = PdfReader(str(img_pdf))
        writer, sheet_sides = compose_a4_pdf(
            reader=reader,
            selected_pages=[1],
            orientation=orientation,
            pages_per_sheet=pages_per_sheet,
            margins=margins,
            scale_mode=scale_mode,
            scale_percent=scale_percent,
            reverse_order=False,
            copies=copies,
            collate=collate,
        )
        with output_pdf_path.open("wb") as handle:
            writer.write(handle)
        img_pdf.unlink(missing_ok=True)
        return sheet_sides, pre_imposed

    reader = PdfReader(str(input_path))
    if reader.is_encrypted:
        raise ValueError("Password-protected PDF cannot be printed")

    total_pages = len(reader.pages)
    pages_to_print = parse_page_range(page_range, total_pages)
    pre_imposed = needs_python_imposition(pages_per_sheet, margins, scale_mode)

    writer, sheet_sides = compose_a4_pdf(
        reader=reader,
        selected_pages=pages_to_print,
        orientation=orientation,
        pages_per_sheet=pages_per_sheet,
        margins=margins,
        scale_mode=scale_mode,
        scale_percent=scale_percent,
        reverse_order=reverse_order,
        copies=copies,
        collate=collate,
    )

    with output_pdf_path.open("wb") as handle:
        writer.write(handle)

    return sheet_sides, pre_imposed
