"""Inspect the actual PDF and export QR crops for independent decoding."""

import base64
import json
import sys
from pathlib import Path

import pymupdf


pdf_path = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/nine_operations_software_ru_v2_album.pdf")
layout = json.loads(pdf_path.with_suffix(".validation.json").read_text())
document = pymupdf.open(pdf_path)
assert len(document) == layout["pagination"]["pageCount"]
expected_width, expected_height = 841.89, 595.28
qr_crops = []
page_summary = []
out_of_bounds = []
for number, page in enumerate(document, 1):
    assert abs(page.rect.width - expected_width) < 1
    assert abs(page.rect.height - expected_height) < 1
    links = [link for link in page.get_links() if link.get("uri", "").startswith("http")]
    spans = [span for block in page.get_text("dict")["blocks"] if "lines" in block for line in block["lines"] for span in line["spans"]]
    for span in spans:
        box = pymupdf.Rect(span["bbox"])
        if not page.rect.contains(box) and span["text"].strip():
            out_of_bounds.append({"page": number, "text": span["text"], "bbox": list(box)})
    images = page.get_image_info(xrefs=True)
    for image in images:
        box = pymupdf.Rect(image["bbox"])
        assert page.rect.contains(box), (number, box)
        assert box.width >= 22 * 72 / 25.4 - 0.2
        assert links, f"QR without an external link on page {number}"
        expected_pairs = [pair for pair in layout["pagination"]["anchorPairs"] if pair["page"] == number]
        expected = min(expected_pairs, key=lambda pair: sum(abs(a - b) for a, b in zip(pair["qrRectPt"], box)))
        assert max(abs(a - b) for a, b in zip(expected["qrRectPt"], box)) < 2, (number, expected, box)
        group = pymupdf.Rect(expected["groupRectPt"]) + (-2, -2, 2, 2)
        adjacent_links = [link for link in links if link["uri"] == expected["url"] and group.intersects(pymupdf.Rect(link["from"]))]
        assert adjacent_links, f"No matching PDF link annotation beside QR on page {number}: {expected['url']}"
        # Decode the printed QR, including its quiet zone, at 288 dpi.
        crop = page.get_pixmap(matrix=pymupdf.Matrix(4, 4), clip=box + (-1, -1, 1, 1), alpha=False)
        qr_crops.append({"page": number, "rect": list(box), "expectedUrl": expected["url"], "adjacentPdfAnnotation": True, "png": "data:image/png;base64," + base64.b64encode(crop.tobytes("png")).decode()})
    content_spans = [s for s in spans if 40 < s["bbox"][1] < page.rect.height - 40 and s["text"].strip()]
    page_summary.append({"page": number, "widthPt": page.rect.width, "heightPt": page.rect.height, "textChars": len(page.get_text()), "externalLinkAnnotations": len(links), "qrImages": len(images), "minContentFontPt": min((s["size"] for s in content_spans), default=None)})

assert not out_of_bounds, out_of_bounds[:10]
assert len(qr_crops) == layout["pagination"]["qrCount"]
assert all(p["textChars"] > 20 for p in page_summary), "Unexpected empty PDF page"
preview_dir = pdf_path.with_name(pdf_path.stem + "_previews")
preview_dir.mkdir(exist_ok=True)
for old_preview in preview_dir.glob("page-*.png"):
    old_preview.unlink()
preview_pages = {1, 2, len(document)} | {item["page"] for item in layout["pagination"]["diagramPages"]}
if qr_crops:
    preview_pages |= {qr_crops[0]["page"], qr_crops[-1]["page"]}
for number in sorted(preview_pages):
    document[number - 1].get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)).save(preview_dir / f"page-{number:03d}.png")
report = {"pdf": str(pdf_path), "pages": page_summary, "qrCount": len(qr_crops), "outOfBoundsText": out_of_bounds, "qrCrops": qr_crops}
output = pdf_path.with_suffix(".pdf-inspection.json")
output.write_text(json.dumps(report, ensure_ascii=False))
print(f"PDF inspected: {len(document)} A4 landscape pages, {len(qr_crops)} QR crops; no text outside page bounds. {output}")
