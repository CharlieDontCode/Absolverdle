"""Generate the Absolverdle (BOLV) icon as a crisp 1024x1024 PNG.

The design mirrors the supplied reference: four rounded Wordle tiles on a dark
forest-green field, with bold white rounded letters. The tiles spell BOLV
(top-left B green, top-right O yellow, bottom-left L grey, bottom-right V green).

Usage:
    python tools/make_icon.py
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT_PATH = ROOT / "assets" / "fonts" / "Baloo2.ttf"
OUT_PATH = ROOT / "assets" / "icon.png"

# Palette sampled from the supplied reference image.
BACKGROUND = "#1b2a22"
GREEN = "#6aaa64"
YELLOW = "#c9b458"
GREY = "#3a3a3c"
LETTER = "#ffffff"

# B O / L V  ->  green, yellow / grey, green
TILES = [
    ("B", GREEN),
    ("O", YELLOW),
    ("L", GREY),
    ("V", GREEN),
]


def load_font(size: int) -> ImageFont.FreeTypeFont:
    font = ImageFont.truetype(str(FONT_PATH), size)
    try:
        font.set_variation_by_axes([800])  # Baloo 2 ExtraBold
    except Exception:
        pass
    return font


def make_icon(size: int = 1024) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGB", (s, s), BACKGROUND)
    draw = ImageDraw.Draw(img)

    margin = round(s * 0.105)
    gap = round(s * 0.062)
    tile = (s - 2 * margin - gap) // 2
    radius = round(tile * 0.18)
    font = load_font(round(tile * 0.72))

    positions = [
        (margin, margin),
        (margin + tile + gap, margin),
        (margin, margin + tile + gap),
        (margin + tile + gap, margin + tile + gap),
    ]

    for (letter, color), (x, y) in zip(TILES, positions):
        draw.rounded_rectangle((x, y, x + tile, y + tile), radius=radius, fill=color)
        # Optical centering: use the glyph's ink bounding box.
        bbox = draw.textbbox((0, 0), letter, font=font)
        tx = x + (tile - (bbox[2] - bbox[0])) / 2 - bbox[0]
        ty = y + (tile - (bbox[3] - bbox[1])) / 2 - bbox[1]
        draw.text((tx, ty), letter, font=font, fill=LETTER)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    icon = make_icon()
    icon.save(OUT_PATH, "PNG")
    icon.resize((256, 256), Image.Resampling.LANCZOS).save(
        OUT_PATH.with_name("icon_256.png"), "PNG"
    )
    print(f"Wrote {OUT_PATH} ({icon.width}x{icon.height})")


if __name__ == "__main__":
    main()
