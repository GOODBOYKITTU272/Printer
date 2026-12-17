"""A4 physical sheet imposition, N-up layout, scaling, margins, and ordering."""

from pypdf import PdfReader, PdfWriter, Transformation
from pypdf._page import PageObject

A4_WIDTH_PT = 595.28
A4_HEIGHT_PT = 841.89
PT_PER_MM = 72.0 / 25.4


def margin_pt_for_mode(margins: str) -> float:
    """Return physical A4 margin in PostScript points for a margin preset."""
    if margins == "none":
        return 0.0
    if margins == "minimum":
        return 4.5 * PT_PER_MM
    return 10.0 * PT_PER_MM


def needs_python_imposition(
    pages_per_sheet: int,
    margins: str,
    scale_mode: str,
) -> bool:
    """
    Use Python A4 imposition whenever N-up (>1), non-default margins, or custom %
    scaling is requested so SumatraPDF can print exact 1:1 A4 sheets (`noscale,paper=A4`).
    """
    return pages_per_sheet in (2, 4) or margins in ("minimum", "none") or scale_mode == "custom"


def _normalize_page_copy(src: PageObject) -> tuple[PageObject, float, float, float, float]:
    """Flatten any /Rotate flag onto content and return (page, left, bottom, width, height)."""
    writer = PdfWriter()
    copied = writer.add_page(src)
    copied.transfer_rotation_to_content()
    box = copied.mediabox
    left = float(box.left)
    bottom = float(box.bottom)
    width = max(1.0, float(box.width))
    height = max(1.0, float(box.height))
    return copied, left, bottom, width, height


def _grid_for_nup(pages_per_sheet: int, orientation: str) -> tuple[int, int]:
    if pages_per_sheet == 4:
        return (2, 2)
    if pages_per_sheet == 2:
        return (2, 1) if orientation == "landscape" else (1, 2)
    return (1, 1)


def compose_a4_pdf(
    reader: PdfReader,
    selected_pages: list[int],
    orientation: str = "portrait",
    pages_per_sheet: int = 1,
    margins: str = "default",
    scale_mode: str = "fit",
    scale_percent: int = 100,
    reverse_order: bool = False,
    copies: int = 1,
    collate: bool = True,
) -> tuple[PdfWriter, int]:
    """
    Compose an exact A4 PDF according to Windows Ctrl+P settings.
    Returns (writer, output_sheet_sides_per_copy).
    """
    ordered = list(reversed(selected_pages)) if reverse_order else list(selected_pages)
    nup = pages_per_sheet if pages_per_sheet in (1, 2, 4) else 1
    sheet_w, sheet_h = (
        (A4_HEIGHT_PT, A4_WIDTH_PT)
        if orientation == "landscape"
        else (A4_WIDTH_PT, A4_HEIGHT_PT)
    )

    if not needs_python_imposition(nup, margins, scale_mode):
        writer = PdfWriter()
        pages_sequence = ordered if (collate or copies <= 1) else [
            p for p in ordered for _ in range(copies)
        ]
        for p_num in pages_sequence:
            writer.add_page(reader.pages[p_num - 1])
        return writer, len(ordered)

    margin_pt = margin_pt_for_mode(margins)
    gap_pt = 8.0 if nup > 1 else 0.0
    cols, rows = _grid_for_nup(nup, orientation)
    usable_w = max(72.0, sheet_w - (margin_pt * 2.0) - (gap_pt * (cols - 1)))
    usable_h = max(72.0, sheet_h - (margin_pt * 2.0) - (gap_pt * (rows - 1)))
    slot_w = usable_w / cols
    slot_h = usable_h / rows

    safe_pct = max(50, min(200, int(scale_percent or 100))) / 100.0
    groups = [ordered[i : i + nup] for i in range(0, len(ordered), nup)]

    sheet_objects: list[PageObject] = []
    writer = PdfWriter()
    for group in groups:
        blank = PageObject.create_blank_page(width=sheet_w, height=sheet_h)
        for idx, p_num in enumerate(group):
            src, left, bottom, src_w, src_h = _normalize_page_copy(
                reader.pages[p_num - 1]
            )
            fit_scale = min(slot_w / src_w, slot_h / src_h)
            if scale_mode == "actual":
                scale = 1.0
            elif scale_mode == "shrink":
                scale = min(1.0, fit_scale)
            elif scale_mode == "custom":
                base = 1.0 if nup == 1 else fit_scale
                scale = base * safe_pct
            else:
                scale = fit_scale

            col = idx % cols
            row = idx // cols
            slot_x = margin_pt + col * (slot_w + gap_pt)
            slot_y = sheet_h - margin_pt - ((row + 1) * slot_h) - (row * gap_pt)

            drawn_w = src_w * scale
            drawn_h = src_h * scale
            tx = slot_x + (slot_w - drawn_w) / 2.0 - (left * scale)
            ty = slot_y + (slot_h - drawn_h) / 2.0 - (bottom * scale)

            transform = Transformation().scale(scale, scale).translate(tx, ty)
            blank.merge_transformed_page(src, transform)
        sheet_objects.append(blank)

    if not collate and copies > 1:
        for sheet in sheet_objects:
            for _ in range(copies):
                writer.add_page(sheet)
    else:
        for sheet in sheet_objects:
            writer.add_page(sheet)

    return writer, len(groups)
