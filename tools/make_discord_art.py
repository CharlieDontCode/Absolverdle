"""Generate Discord Developer Portal art assets for Absolverdle from the local hero art.

Outputs (in assets/discord/):
  app-icon-1024.png               1024x1024  App Icon
  cover-image-1024x576.png        1024x576   Cover Image
  banner-680x240.png              680x240    Banner
  activity-cover-art-1024x576.png 1024x576   Activity Cover Art
  activity-background-1024x576.png 1024x576  Activity Background (plain green + faint texture)
  Absolverdle_Discord_Art_Assets.zip

Run: python tools/make_discord_art.py
Requires Pillow, assets/discord/source-hero.webp (hero key art) and
assets/discord/source-texture.webp (tiled triangle overlay).
"""

from __future__ import annotations

import math
import shutil
import zipfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
OUT = ASSETS / "discord"
FONT_DISPLAY = ASSETS / "fonts" / "Baloo2.ttf"
ICON_PATH = ASSETS / "icon.png"
HERO_PATH = OUT / "source-hero.webp"
TEXTURE_PATH = OUT / "source-texture.webp"

# Accent colours shared with the in-app theme.
GREEN = (106, 170, 100)
YELLOW = (201, 180, 88)
GRAY = (58, 58, 60)
CREAM = (244, 241, 232)
SOFT = (195, 206, 199)
MUTED = (156, 174, 162)
DARK = (11, 22, 16)

ART_FILES = [
    ("app-icon-1024.png", "App Icon", "1024x1024"),
    ("cover-image-1024x576.png", "Cover Image", "1024x576"),
    ("banner-680x240.png", "Banner", "680x240"),
    ("activity-cover-art-1024x576.png", "Activity Assets -> Cover Art", "1024x576"),
    ("activity-background-1024x576.png", "Activity Assets -> Background", "1024x576"),
]


def display_font(size: int, weight: int = 800) -> ImageFont.FreeTypeFont:
    font = ImageFont.truetype(str(FONT_DISPLAY), size)
    try:
        font.set_variation_by_axes([weight])
    except Exception:  # pragma: no cover - static font fallback
        pass
    return font


def cover_fit(
    image: Image.Image,
    width: int,
    height: int,
    *,
    focus_x: float = 0.5,
    focus_y: float = 0.5,
    zoom: float = 1.0,
) -> Image.Image:
    """Scale/crop ``image`` to cover width x height around a focus point."""
    src_w, src_h = image.size
    scale = max(width / src_w, height / src_h) * zoom
    resized_w, resized_h = max(width, round(src_w * scale)), max(height, round(src_h * scale))
    resized = image.resize((resized_w, resized_h), Image.LANCZOS)
    left = round((resized_w - width) * focus_x)
    top = round((resized_h - height) * focus_y)
    left = min(max(0, left), resized_w - width)
    top = min(max(0, top), resized_h - height)
    return resized.crop((left, top, left + width, top + height)).convert("RGB")


def horizontal_gradient(
    width: int, height: int, stops: list[tuple[float, tuple[int, int, int, int]]]
) -> Image.Image:
    """Return RGBA gradient. ``stops`` are (position 0..1, (r,g,b,a))."""
    strip = Image.new("RGBA", (width, 1))
    pixels = strip.load()
    for x in range(width):
        t = x / max(1, width - 1)
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                f = 0.0 if p1 == p0 else (t - p0) / (p1 - p0)
                pixels[x, 0] = tuple(round(c0[k] + (c1[k] - c0[k]) * f) for k in range(4))
                break
        else:
            pixels[x, 0] = stops[-1][1]
    return strip.resize((width, height), Image.NEAREST)


def vertical_gradient(
    width: int, height: int, stops: list[tuple[float, tuple[int, int, int, int]]]
) -> Image.Image:
    strip = Image.new("RGBA", (1, height))
    pixels = strip.load()
    for y in range(height):
        t = y / max(1, height - 1)
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                f = 0.0 if p1 == p0 else (t - p0) / (p1 - p0)
                pixels[0, y] = tuple(round(c0[k] + (c1[k] - c0[k]) * f) for k in range(4))
                break
        else:
            pixels[0, y] = stops[-1][1]
    return strip.resize((width, height), Image.NEAREST)


def rounded_icon(size: int, radius: int) -> Image.Image:
    icon = Image.open(ICON_PATH).convert("RGBA").resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    icon.putalpha(mask)
    return icon


def paste_icon(canvas: Image.Image, x: int, y: int, size: int, radius: int, shadow: bool = True) -> None:
    if shadow:
        layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        d.rounded_rectangle((x, y + size * 0.06, x + size, y + size * 1.06), radius=radius, fill=(0, 0, 0, 150))
        layer = layer.filter(ImageFilter.GaussianBlur(max(6, size * 0.10)))
        canvas.alpha_composite(layer)
    # Subtle light rim to lift the icon off dark artwork.
    rim = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle(
        (x - 2, y - 2, x + size + 1, y + size + 1), radius=radius + 2, outline=(255, 255, 255, 46), width=2
    )
    icon = rounded_icon(size, radius)
    canvas.alpha_composite(icon, (x, y))
    canvas.alpha_composite(rim)


def pill(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    *,
    size: int = 18,
    weight: int = 700,
    fg: tuple[int, int, int] = CREAM,
    bg: tuple[int, int, int, int] = (255, 255, 255, 22),
    outline: tuple[int, int, int, int] = (255, 255, 255, 42),
    pad_x: int = 18,
    height: int | None = None,
    tracking: float = 1.2,
) -> int:
    """Draw a rounded label pill; returns its width."""
    font = display_font(size, weight)
    draw = ImageDraw.Draw(canvas)
    tracking_px = tracking * size / 18
    widths = [draw.textlength(ch, font=font) for ch in text]
    text_w = sum(widths) + tracking_px * max(0, len(text) - 1)
    h = height or round(size * 1.9)
    w = round(text_w + pad_x * 2)
    # Draw translucent backgrounds on their own layer so alpha is composited
    # over the artwork instead of replacing it.
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    layer_draw = ImageDraw.Draw(layer)
    layer_draw.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=bg, outline=outline, width=1)
    canvas.alpha_composite(layer)
    draw = ImageDraw.Draw(canvas)
    cursor = x + pad_x
    bbox = draw.textbbox((0, 0), "Hg", font=font)
    text_h = bbox[3] - bbox[1]
    ty = y + (h - text_h) / 2 - bbox[1]
    for ch, cw in zip(text, widths):
        draw.text((cursor, ty), ch, font=font, fill=fg)
        cursor += cw + tracking_px
    return w


def tracked_text(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    text: str,
    *,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int],
    tracking: float = 2.0,
) -> None:
    cursor = x
    for ch in text:
        draw.text((cursor, y), ch, font=font, fill=fill)
        cursor += draw.textlength(ch, font=font) + tracking


def tile_grid(
    canvas: Image.Image,
    x: int,
    y: int,
    *,
    tile: int,
    gap: int,
    radius: int,
    rows: list[list[tuple[str, str]]],
) -> None:
    """Draw a decorative mini Absolverdle board. Each cell is (letter, state)."""
    colors = {"green": GREEN, "yellow": YELLOW, "gray": GRAY, "empty": (22, 38, 30)}
    draw = ImageDraw.Draw(canvas)
    font = display_font(round(tile * 0.58), 800)
    for r, row in enumerate(rows):
        for c, (letter, state) in enumerate(row):
            tx = x + c * (tile + gap)
            ty = y + r * (tile + gap)
            if not letter:
                draw.rounded_rectangle(
                    (tx, ty, tx + tile, ty + tile), radius=radius, fill=(255, 255, 255, 10),
                    outline=(255, 255, 255, 30), width=2,
                )
                continue
            if state == "empty":
                draw.rounded_rectangle(
                    (tx, ty, tx + tile, ty + tile), radius=radius, fill=colors["empty"],
                    outline=(255, 255, 255, 56), width=2,
                )
            else:
                draw.rounded_rectangle((tx, ty, tx + tile, ty + tile), radius=radius, fill=colors[state])
            draw.text((tx + tile / 2, ty + tile / 2), letter, font=font, fill=CREAM, anchor="mm")


# ------------------------------------------------------------------- assets
def make_app_icon() -> None:
    icon = Image.open(ICON_PATH).convert("RGBA")
    if icon.size != (1024, 1024):
        icon = icon.resize((1024, 1024), Image.LANCZOS)
    icon.save(OUT / "app-icon-1024.png", "PNG", optimize=True)


def make_cover_image(hero: Image.Image) -> None:
    w, h = 1024, 576
    base = cover_fit(hero, w, h, zoom=1.0).convert("RGBA")
    # Darken left for text, keep the valley/sunset on the right bright.
    overlay = horizontal_gradient(
        w, h,
        [
            (0.0, (7, 16, 11, 242)),
            (0.40, (8, 18, 13, 214)),
            (0.62, (9, 20, 14, 120)),
            (0.82, (9, 20, 14, 26)),
            (1.0, (9, 20, 14, 0)),
        ],
    )
    base.alpha_composite(overlay)
    base.alpha_composite(vertical_gradient(w, h, [(0.0, (5, 12, 9, 55)), (0.35, (5, 12, 9, 0)), (0.72, (5, 12, 9, 0)), (1.0, (5, 12, 9, 130))]))

    paste_icon(base, 62, 64, 112, 27)
    draw = ImageDraw.Draw(base)
    title_font = display_font(116, 800)
    draw.text((60, 184), "Absolverdle", font=title_font, fill=CREAM)
    draw.text((65, 318), "Guess the Absolver word.", font=display_font(36, 600), fill=(224, 235, 227))
    tracked_text(draw, 67, 378, "DAILY WORD PUZZLE  ·  5 & 6 LETTERS  ·  ABSOLVER LORE", font=display_font(16, 700), fill=(151, 203, 145), tracking=2.4)

    # A small decorative result row, tucked into the lower-right corner.
    board = [
        [("B", "green"), ("L", "gray"), ("I", "green"), ("N", "yellow"), ("K", "gray")],
    ]
    tile_grid(base, 746, 482, tile=44, gap=7, radius=10, rows=board)
    base.convert("RGB").save(OUT / "cover-image-1024x576.png", "PNG", optimize=True)


def make_banner(hero: Image.Image) -> None:
    w, h = 680, 240
    base = cover_fit(hero, w, h, focus_x=0.52, focus_y=0.42, zoom=1.0).convert("RGBA")
    base.alpha_composite(
        horizontal_gradient(
            w, h,
            [
                (0.0, (7, 16, 11, 246)),
                (0.42, (8, 18, 13, 222)),
                (0.72, (9, 20, 14, 118)),
                (1.0, (9, 20, 14, 42)),
            ],
        )
    )
    base.alpha_composite(vertical_gradient(w, h, [(0.0, (5, 12, 9, 50)), (0.5, (5, 12, 9, 0)), (1.0, (5, 12, 9, 120))]))

    paste_icon(base, 30, 46, 76, 19)
    draw = ImageDraw.Draw(base)
    draw.text((124, 30), "Absolverdle", font=display_font(64, 800), fill=CREAM)
    draw.text((127, 106), "The Absolver word game", font=display_font(22, 600), fill=(217, 230, 221))
    tracked_text(draw, 128, 146, "DAILY · 5 & 6 LETTERS · FREE", font=display_font(11, 700), fill=(151, 203, 145), tracking=1.8)

    # BOLV tile accent on the right.
    bolv = [[("B", "green"), ("O", "yellow"), ("L", "gray"), ("V", "green")]]
    tile_grid(base, 498, 162, tile=36, gap=7, radius=8, rows=bolv)
    base.convert("RGB").save(OUT / "banner-680x240.png", "PNG", optimize=True)


def make_activity_cover(hero: Image.Image) -> None:
    w, h = 1024, 576
    base = cover_fit(hero, w, h, focus_x=0.58, focus_y=0.45, zoom=1.12).convert("RGBA")
    base.alpha_composite(vertical_gradient(w, h, [(0.0, (6, 14, 10, 155)), (0.42, (6, 14, 10, 96)), (0.72, (6, 14, 10, 110)), (1.0, (6, 14, 10, 205))]))
    base.alpha_composite(horizontal_gradient(w, h, [(0.0, (6, 14, 10, 120)), (0.5, (6, 14, 10, 30)), (1.0, (6, 14, 10, 100))]))

    paste_icon(base, 448, 54, 128, 31)
    draw = ImageDraw.Draw(base)
    title_font = display_font(128, 800)
    title = "Absolverdle"
    tw = draw.textlength(title, font=title_font)
    draw.text(((w - tw) / 2, 212), title, font=title_font, fill=CREAM)
    sub = "The Absolver word game"
    sub_font = display_font(34, 600)
    sw = draw.textlength(sub, font=sub_font)
    draw.text(((w - sw) / 2, 354), sub, font=sub_font, fill=(226, 236, 229))

    # Centred chips.
    chips = [("5 LETTERS", (106, 170, 100, 54), (131, 201, 124, 190), (206, 238, 202)),
             ("6 LETTERS", (201, 180, 88, 50), (228, 205, 114, 180), (244, 230, 172)),
             ("DAILY ARCHIVE", (255, 255, 255, 24), (255, 255, 255, 52), CREAM)]
    widths = []
    chip_font_size = 17
    probe = ImageDraw.Draw(base)
    for text, *_ in chips:
        f = display_font(chip_font_size, 700)
        widths.append(sum(probe.textlength(ch, font=f) for ch in text) + 1.4 * (len(text) - 1) + 36)
    total = sum(widths) + 12 * (len(chips) - 1)
    cx = (w - total) / 2
    for (text, bg, outline, fg), cw in zip(chips, widths):
        pill(base, round(cx), 416, text, size=chip_font_size, weight=700, fg=fg, bg=bg, outline=outline, pad_x=18, height=38, tracking=1.4)
        cx += cw + 12

    base.convert("RGB").save(OUT / "activity-cover-art-1024x576.png", "PNG", optimize=True)


def make_activity_background() -> None:
    """Grid-view background: plain Absolverdle green with a faint triangle texture.

    This mirrors the Draw a Match site treatment: a flat background colour (with a
    very subtle warm glow) and the tiled triangle pattern overlaid at low opacity.
    No hero art or baked logo, so the Activity UI always reads cleanly on top.
    """
    w, h = 1024, 576
    tile = 560  # same tiled texture size as the match-draw site body
    if not TEXTURE_PATH.exists():
        raise SystemExit(f"Missing texture overlay: {TEXTURE_PATH}")

    # 1) Plain Absolverdle deep green base.
    base = Image.new("RGB", (w, h), (18, 35, 27))  # #12231b

    # 2) Very subtle warm radial glow from the top-left, like the site's body accent.
    glow_mask = Image.new("L", (w, h), 0)
    glow_px = glow_mask.load()
    cx, cy, radius = 0.12 * w, 0.0, 0.62 * max(w, h)
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, y - cy) / radius
            t = max(0.0, min(1.0, 1.0 - d))
            t = t * t * (3 - 2 * t)
            glow_px[x, y] = round(255 * t * 0.10)
    glow = Image.new("RGBA", (w, h), (226, 196, 141, 255))
    glow.putalpha(glow_mask)
    canvas = base.convert("RGBA")
    canvas.alpha_composite(glow)
    base = canvas.convert("RGB")

    # 3) Faint tiled triangle texture: same 560 px tile and ~8% visibility that the
    #    match-draw site gets from its cream overlay, tuned for a dark green surface.
    with Image.open(TEXTURE_PATH) as tex:
        tile_gray = tex.convert("L").resize((tile, tile), Image.LANCZOS)
    tiled_mask = Image.new("L", (w, h), 0)
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            tiled_mask.paste(tile_gray, (x, y))
    tiled_rgb = Image.merge("RGB", (tiled_mask, tiled_mask, tiled_mask))
    # Screen keeps the green hue and adds a soft, luminous triangle overlay.
    screened = ImageChops.screen(base, tiled_rgb)
    result = Image.blend(base, screened, 0.085)

    # 4) Gentle vignette so the edges sit back behind Discord's grid-view UI.
    vignette = Image.new("L", (w, h), 0)
    vig_px = vignette.load()
    for y in range(h):
        for x in range(w):
            nx = (x - w / 2) / (w / 2)
            ny = (y - h / 2) / (h / 2)
            d = min(1.0, (nx * nx + ny * ny) ** 0.5 / 1.35)
            vig_px[x, y] = round(255 * max(0.0, (d - 0.35) / 0.65) * 0.22)
    shade = Image.new("RGBA", (w, h), (5, 12, 9, 255))
    shade.putalpha(vignette)
    final = result.convert("RGBA")
    final.alpha_composite(shade)
    final.convert("RGB").save(OUT / "activity-background-1024x576.png", "PNG", optimize=True)


def write_readme() -> None:
    lines = [
        "Absolverdle - Discord Developer Portal art assets",
        "=================================================",
        "",
        "Upload these in the Discord Developer Portal for the Absolverdle application.",
        "",
        "1) General Information -> App Icon",
        "   app-icon-1024.png  (1024x1024 PNG, 1:1)",
        "",
        "2) General Information -> Cover Image",
        "   cover-image-1024x576.png  (1024x576 PNG, 16:9)",
        "",
        "3) General Information -> Banner",
        "   banner-680x240.png  (680x240 PNG, 17:6)",
        "",
        "4) Activities -> Assets -> Cover Art",
        "   activity-cover-art-1024x576.png  (1024x576 PNG, 16:9)",
        "",
        "5) Activities -> Assets -> Background",
        "   activity-background-1024x576.png  (1024x576 PNG, 16:9)",
        "   Plain Absolverdle green with a faint tiled triangle texture overlay",
        "   (same texture treatment as the Draw a Match site). No busy art, so the UI overlays cleanly.",
        "",
        "Optional: Activities -> Assets -> Video Preview (640x360 MP4, max 0.5 MB, <= 10 s).",
        "That one must be a short screen recording of the Activity and is not included here.",
        "",
        "All images are original Absolverdle artwork generated for this project and use the",
        "BOLV icon and Baloo 2 font (SIL Open Font License).",
        "",
    ]
    (OUT / "README.txt").write_text("\n".join(lines), encoding="utf-8")


def zip_assets() -> None:
    zip_path = OUT / "Absolverdle_Discord_Art_Assets.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, *_ in ART_FILES:
            zf.write(OUT / name, arcname=name)
        zf.write(OUT / "README.txt", arcname="README.txt")
    print(f"zip: {zip_path.name} ({zip_path.stat().st_size / 1024:.0f} KB)")


def main() -> None:
    if not HERO_PATH.exists():
        raise SystemExit(f"Missing hero art: {HERO_PATH}. Generate assets/discord/source-hero.webp first.")
    OUT.mkdir(parents=True, exist_ok=True)
    hero = Image.open(HERO_PATH).convert("RGB")
    make_app_icon()
    make_cover_image(hero)
    make_banner(hero)
    make_activity_cover(hero)
    make_activity_background()
    write_readme()
    zip_assets()
    for name, field, size in ART_FILES:
        p = OUT / name
        with Image.open(p) as im:
            print(f"{name:34s} {im.size[0]}x{im.size[1]}  {p.stat().st_size / 1024:6.0f} KB  [{field}, expected {size}]")


if __name__ == "__main__":
    main()
