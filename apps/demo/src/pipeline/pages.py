# python3 -I src/pipeline/pages.py <file.pdf> <out dir> <page> [<page> ...]    pages as small, crisp images
# python3 -I src/pipeline/pages.py --cover <file.pdf> <out.webp>               the cover, in colour
import io, os, sys
import pymupdf
from PIL import Image

def shot(doc, n, width, grey):
    page = doc[n - 1]
    pix = page.get_pixmap(matrix=pymupdf.Matrix(width / page.rect.width, width / page.rect.width), alpha=False)
    im = Image.open(io.BytesIO(pix.tobytes("png")))
    # sixteen greys keep small print sharp at a third of the size
    return im.convert("L").quantize(16).convert("L") if grey else im.convert("RGB")

args = sys.argv[1:]
if args[0] == "--cover":
    shot(pymupdf.open(args[1]), 1, 450, False).save(args[2], "WEBP", quality=82, method=6)
else:
    doc, out = pymupdf.open(args[0]), args[1]
    os.makedirs(out, exist_ok=True)
    for n in map(int, args[2:]):
        path = os.path.join(out, f"{n}.webp")
        if not os.path.exists(path):
            shot(doc, n, 1240, True).save(path, "WEBP", lossless=True, method=6)
