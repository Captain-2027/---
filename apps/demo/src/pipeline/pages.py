# python3 -I src/pipeline/pages.py <file.pdf> <out dir> <page>[:<turn>] ...     pages as small, crisp images; 113:90 is turned clockwise
# python3 -I src/pipeline/pages.py --cover <file.pdf> <out.webp>               the cover, in colour
import io, os, sys
import pymupdf
from PIL import Image

def shot(doc, n, width, grey, turn=0):
    page = doc[n - 1]
    if turn:
        page.set_rotation((page.rotation + turn) % 360)
    zoom = width / min(page.rect.width, page.rect.height)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
    im = Image.open(io.BytesIO(pix.tobytes("png")))
    # sixteen greys keep small print sharp at a third of the size
    return im.convert("L").quantize(16).convert("L") if grey else im.convert("RGB")

args = sys.argv[1:]
if args[0] == "--cover":
    shot(pymupdf.open(args[1]), 1, 450, False).save(args[2], "WEBP", quality=82, method=6)
else:
    doc, out = pymupdf.open(args[0]), args[1]
    os.makedirs(out, exist_ok=True)
    for n, turn in ((int(x), int(y or 0)) for x, _, y in (a.partition(":") for a in args[2:])):
        path = os.path.join(out, f"{n}.webp")
        if not os.path.exists(path):
            shot(doc, n, 1240, True, turn).save(path, "WEBP", lossless=True, method=6)
