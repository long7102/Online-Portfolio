#!/usr/bin/env python3
"""Generate 480w / 800w / 1200w WebP variants of the large card images and add srcset/sizes to index.html.

Run once after adding/replacing one of these images:  python3 scripts/responsive-images.py
(needs Pillow). `src` is left pointing at the original file so lightboxes and JS that read img.src still get the full image.
"""
import re, pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMG = ROOT / "assets/images"
HTML = ROOT / "index.html"
WIDTHS = (480, 800, 1200)

# (regex that finds the <img> tags to upgrade, sizes attribute)
GROUPS = [
    (r'<figure class="project-img">.*?</figure>', "(max-width: 767px) 90vw, 340px"),
    (r'<figure class="blog-banner-box[^"]*">.*?</figure>', "(max-width: 767px) 92vw, 380px"),
    (r'<figure[^>]*>\s*<img src="\./assets/images/tiktok-viral-[23]\.webp".*?</figure>', "(max-width: 767px) 80vw, 420px"),
]

def variants(name: str) -> list[tuple[str, int]]:
    src = IMG / name
    im = Image.open(src)
    out = []
    for w in WIDTHS:
        if w >= im.width:
            continue
        dst = IMG / f"{src.stem}-{w}.webp"
        if not dst.exists():
            h = round(im.height * w / im.width)
            im.convert("RGB").resize((w, h), Image.LANCZOS).save(dst, "WEBP", quality=78, method=6)
        out.append((dst.name, w))
    return out

def patch_img(m: re.Match, sizes: str) -> str:
    tag = re.sub(r' srcset="[^"]*" sizes="[^"]*"', "", m.group(0))  # idempotent: rebuild from scratch
    found = re.search(r'src="\./assets/images/([^"]+\.webp)"', tag)
    if not found:
        return tag
    name = found.group(1)
    vs = variants(name)
    if not vs:
        return tag
    full_w = Image.open(IMG / name).width
    srcset = ", ".join(f"./assets/images/{n} {w}w" for n, w in vs) + f", ./assets/images/{name} {full_w}w"
    return tag.replace(' loading="lazy"', f' srcset="{srcset}" sizes="{sizes}" loading="lazy"', 1)

html = HTML.read_text(encoding="utf-8")
for pattern, sizes in GROUPS:
    html = re.sub(pattern, lambda g: re.sub(r'<img [^>]*>', lambda m: patch_img(m, sizes), g.group(0), flags=re.S), html, flags=re.S)
HTML.write_text(html, encoding="utf-8")
print("srcset tags:", html.count("srcset="))
