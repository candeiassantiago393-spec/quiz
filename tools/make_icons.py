"""Gera os ícones PNG da PWA a partir da mesma geometria do icons/icon.svg.

    python tools/make_icons.py

Produz, em icons/:
  icon-192.png, icon-512.png            — ícones normais, com cantos arredondados
  icon-maskable-192/512.png             — fundo a sangrar, conteúdo na zona segura
  apple-touch-icon.png                  — 180x180 opaco, sem transparência
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
SS = 4  # supersampling para suavizar os contornos

GRAD_FROM = (0x22, 0xD3, 0xEE)
GRAD_TO = (0x5B, 0x8D, 0xEF)
INK = (0x06, 0x13, 0x18)

# Relâmpago, normalizado a partir da grelha 24x24 do ícone vetorial.
BOLT = [(13, 2.5), (5.5, 13.5), (10.5, 13.5), (9.5, 21.5), (18.5, 10.5), (13, 10.5)]


def gradient(size):
    """Degradé diagonal, desenhado linha a linha e depois enviesado."""
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / max(1, 2 * (size - 1))
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(GRAD_FROM, GRAD_TO))
    return img


def bolt_polygon(size, inset):
    """Converte o relâmpago para coordenadas de pixel, centrado e à escala pedida."""
    span = size * (1 - 2 * inset)
    off = size * inset
    return [(off + x / 24 * span, off + y / 24 * span) for x, y in BOLT]


def build(size, *, maskable=False, opaque=False):
    big = size * SS
    base = gradient(big)

    if maskable:
        # A zona segura de um ícone maskable é um círculo com 80% do lado;
        # encolhe-se o conteúdo para caber lá dentro com folga.
        inset = 0.26
        mask = None
    else:
        inset = 0.17
        mask = Image.new("L", (big, big), 0)
        ImageDraw.Draw(mask).rounded_rectangle(
            [0, 0, big - 1, big - 1], radius=int(big * 0.227), fill=255
        )

    draw = ImageDraw.Draw(base)
    draw.polygon(bolt_polygon(big, inset), fill=INK)

    if opaque or maskable:
        img = base.resize((size, size), Image.LANCZOS).convert("RGB")
    else:
        rgba = base.convert("RGBA")
        rgba.putalpha(mask)
        img = rgba.resize((size, size), Image.LANCZOS)
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, {}),
        ("icon-512.png", 512, {}),
        ("icon-maskable-192.png", 192, {"maskable": True}),
        ("icon-maskable-512.png", 512, {"maskable": True}),
        ("apple-touch-icon.png", 180, {"opaque": True}),
    ]
    for name, size, kw in jobs:
        img = build(size, **kw)
        path = OUT / name
        img.save(path, "PNG", optimize=True)
        print(f"{name:28} {size}x{size}  {path.stat().st_size / 1024:6.1f} KB")


if __name__ == "__main__":
    main()
