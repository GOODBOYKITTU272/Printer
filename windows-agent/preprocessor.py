"""Local PDF page-range slicing and image-to-A4 PDF conversion."""

from pathlib import Path
from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter


def parse_page_range(raw: str, total_pages: int) -> list[int]:
    """Return 1-indexed sorted page numbers matching `raw` (e.g. 'all' or '1-3, 5')."""
    if total_pages < 1:
        raise ValueError("PDF has zero pages")

    cleaned = (raw or "all").strip().lower()
    if cleaned in ("", "all"):
        return list(range(1, total_pages + 1))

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


def convert_image_to_a4_pdf(
    image_path: Path, output_pdf_path: Path, orientation: str = "portrait"
) -> int:
    """Auto-orient image via EXIF and fit onto a crisp 300-DPI A4 PDF page."""
    a4_w, a4_h = (3508, 2480) if orientation == "landscape" else (2480, 3508)
    margin = 100

    with Image.open(image_path) as img:
        oriented = ImageOps.exif_transpose(img).convert("RGB")
        max_w = a4_w - (margin * 2)
        max_h = a4_h - (margin * 2)
        oriented.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)

        canvas = Image.new("RGB", (a4_w, a4_h), "white")
        offset_x = (a4_w - oriented.width) // 2
        offset_y = (a4_h - oriented.height) // 2
        canvas.paste(oriented, (offset_x, offset_y))
        canvas.save(output_pdf_path, "PDF", resolution=300.0)

    return 1


def prepare_printable_pdf(
    input_path: Path,
    file_mime: str,
    page_range: str,
    output_pdf_path: Path,
    orientation: str = "portrait",
) -> int:
    """Normalize input document into a sliced, ready-to-print PDF."""
    if file_mime.startswith("image/"):
        return convert_image_to_a4_pdf(input_path, output_pdf_path, orientation)

    reader = PdfReader(str(input_path))
    if reader.is_encrypted:
        raise ValueError("Password-protected PDF cannot be printed")

    total_pages = len(reader.pages)
    pages_to_print = parse_page_range(page_range, total_pages)

    writer = PdfWriter()
    for page_num in pages_to_print:
        writer.add_page(reader.pages[page_num - 1])

    with output_pdf_path.open("wb") as handle:
        writer.write(handle)

    return len(pages_to_print)
