/* Absolverdle server-side result card renderer (pure JS, no native deps).
 *
 * Produces the same Wordle-style card layout as the in-browser canvas preview
 * (static/group-results.js): dark rounded card, brand title, up to 3 player
 * cards with circular initial avatars and 6-row colored tile grids. Rendered
 * at 2x: 896x864 for one player, 2000x864 for two or three players.
 *
 * PNG encoding uses CompressionStream('deflate') + CRC32, so it runs in
 * Cloudflare Workers and Node 22+ without any packages.
 */

export const CARD_COLORS = {
  bg: "#0e1713",
  card: "#18241e",
  cardBorder: "#2c3d33",
  text: "#f4f1e8",
  muted: "#93a69a",
  green: "#6aaa64",
  yellow: "#c9b458",
  gray: "#3a3a3c",
  empty: "#222d27",
};

const SCALE = 2;

function clamp(value, min = 0, max = 1) {
  return value < min ? min : value > max ? max : value;
}

function hexToRgb(hex) {
  const text = String(hex || "").replace("#", "");
  const full = text.length === 3 ? text.split("").map((c) => c + c).join("") : text.padEnd(6, "0");
  return [parseInt(full.slice(0, 2), 16) || 0, parseInt(full.slice(2, 4), 16) || 0, parseInt(full.slice(4, 6), 16) || 0];
}

function hashString(value) {
  let hash = 0;
  const text = String(value);
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

function hslToRgb(h, s, l) {
  const hue = ((h % 360) + 360) % 360 / 360;
  const sat = s / 100;
  const light = l / 100;
  if (sat === 0) {
    const v = Math.round(light * 255);
    return [v, v, v];
  }
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const channel = (t) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [Math.round(channel(hue + 1 / 3) * 255), Math.round(channel(hue) * 255), Math.round(channel(hue - 1 / 3) * 255)];
}

/* ------------------------------------------------------------- 5x7 font */

const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "10001", "11001", "10101", "10011", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "/": ["00001", "00001", "00010", "00100", "01000", "10000", "10000"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
};

function glyphFor(ch) {
  return FONT[ch] || FONT["?"];
}

/* ---------------------------------------------------------------- raster */

class Raster {
  constructor(logicalW, logicalH) {
    this.scale = SCALE;
    this.W = logicalW * SCALE;
    this.H = logicalH * SCALE;
    this.data = new Uint8Array(this.W * this.H * 4);
  }

  _blendDevicePixel(ix, iy, rgb, alpha) {
    if (ix < 0 || iy < 0 || ix >= this.W || iy >= this.H || alpha <= 0) return;
    const a = clamp(alpha, 0, 1);
    const i = (iy * this.W + ix) * 4;
    const inv = 1 - a;
    this.data[i] = Math.round(rgb[0] * a + this.data[i] * inv);
    this.data[i + 1] = Math.round(rgb[1] * a + this.data[i + 1] * inv);
    this.data[i + 2] = Math.round(rgb[2] * a + this.data[i + 2] * inv);
    this.data[i + 3] = Math.round(255 * a + this.data[i + 3] * inv);
  }

  fill(color) {
    const [r, g, b] = hexToRgb(color);
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = r;
      this.data[i + 1] = g;
      this.data[i + 2] = b;
      this.data[i + 3] = 255;
    }
  }

  /** Subtle diagonal brand wash like the browser card. */
  brandWash() {
    const stops = [
      { t: 0, rgb: [106, 170, 100], a: 0.08 },
      { t: 0.5, rgb: [0, 0, 0], a: 0 },
      { t: 1, rgb: [201, 180, 88], a: 0.06 },
    ];
    for (let y = 0; y < this.H; y += 1) {
      for (let x = 0; x < this.W; x += 1) {
        const t = (x / this.W + y / this.H) / 2;
        let a = 0;
        let rgb = [0, 0, 0];
        if (t <= 0.5) {
          const k = t / 0.5;
          rgb = stops[0].rgb;
          a = stops[0].a * (1 - k) + stops[1].a * k;
        } else {
          const k = (t - 0.5) / 0.5;
          rgb = stops[2].rgb;
          a = stops[1].a * (1 - k) + stops[2].a * k;
        }
        if (a > 0) this._blendDevicePixel(x, y, rgb, a);
      }
    }
  }

  roundedRect(x, y, w, h, r, fill, stroke = null, strokeWidth = 1) {
    const S = this.scale;
    const radius = Math.min(r, w / 2, h / 2);
    const halfW = w / 2;
    const halfH = h / 2;
    const cx = x + halfW;
    const cy = y + halfH;
    const pad = 2;
    const x0 = Math.max(0, Math.floor((x - pad) * S));
    const x1 = Math.min(this.W - 1, Math.ceil((x + w + pad) * S));
    const y0 = Math.max(0, Math.floor((y - pad) * S));
    const y1 = Math.min(this.H - 1, Math.ceil((y + h + pad) * S));
    const fillRgb = fill ? hexToRgb(fill) : null;
    const strokeRgb = stroke ? hexToRgb(stroke) : null;
    const hw = strokeWidth / 2;
    for (let iy = y0; iy <= y1; iy += 1) {
      const py = (iy + 0.5) / S - cy;
      for (let ix = x0; ix <= x1; ix += 1) {
        const px = (ix + 0.5) / S - cx;
        const qx = Math.max(Math.abs(px) - (halfW - radius), 0);
        const qy = Math.max(Math.abs(py) - (halfH - radius), 0);
        const dist = Math.hypot(qx, qy) - radius;
        if (fillRgb) {
          const cov = clamp(0.5 - dist * S);
          if (cov > 0) this._blendDevicePixel(ix, iy, fillRgb, cov);
        }
        if (strokeRgb) {
          const cov = clamp(0.5 + hw * S - Math.abs(dist) * S);
          if (cov > 0) this._blendDevicePixel(ix, iy, strokeRgb, cov);
        }
      }
    }
  }

  avatar(cx, cy, r, player) {
    const S = this.scale;
    const hue = hashString(player.name || "P") % 360;
    const c1 = player.palette ? hexToRgb(player.palette) : hslToRgb(hue, 32, 42);
    const c2 = player.palette ? c1.map((v) => Math.round(v * 0.62)) : hslToRgb((hue + 40) % 360, 36, 26);
    const pad = 2;
    const x0 = Math.max(0, Math.floor((cx - r - pad) * S));
    const x1 = Math.min(this.W - 1, Math.ceil((cx + r + pad) * S));
    const y0 = Math.max(0, Math.floor((cy - r - pad) * S));
    const y1 = Math.min(this.H - 1, Math.ceil((cy + r + pad) * S));
    for (let iy = y0; iy <= y1; iy += 1) {
      const py = (iy + 0.5) / S;
      for (let ix = x0; ix <= x1; ix += 1) {
        const px = (ix + 0.5) / S;
        const dist = Math.hypot(px - cx, py - cy);
        const cov = clamp(0.5 - (dist - r) * S);
        if (cov > 0) {
          const t = clamp(((px - (cx - r)) + (py - (cy - r))) / (4 * r));
          const rgb = [
            Math.round(c1[0] + (c2[0] - c1[0]) * t),
            Math.round(c1[1] + (c2[1] - c1[1]) * t),
            Math.round(c1[2] + (c2[2] - c1[2]) * t),
          ];
          this._blendDevicePixel(ix, iy, rgb, cov);
        }
        const ring = clamp(0.5 + 1.25 * S - Math.abs(dist - r) * S);
        if (ring > 0) this._blendDevicePixel(ix, iy, [255, 255, 255], ring * 0.16);
      }
    }
    const initial = String(player.name || "?").trim().charAt(0).toUpperCase() || "?";
    this.text(initial, cx, cy + 1, 38, "#ffffff", r * 2 + 20);
  }

  /** Draw bitmap text centered vertically on cy; x is center or left depending on align. */
  text(raw, x, cy, size, color, maxWidthLogical, align = "center") {
    const S = this.scale;
    const rgb = hexToRgb(color);
    let text = String(raw ?? "").toUpperCase();
    const maxPx = Math.max(1, Math.floor(maxWidthLogical * S));
    const naturalP = Math.max(1, Math.floor((size * S) / 7));
    const widthFor = (len, p) => Math.max(0, len * 6 * p - p);
    let p = Math.min(naturalP, Math.max(1, Math.floor(maxPx / Math.max(1, (text.length * 6 - 1)))));
    if (widthFor(text.length, p) > maxPx && p >= 3) {
      // Prefer shrinking slightly before truncating, but never below 3 device px.
      let shrunk = naturalP;
      while (shrunk > 3 && widthFor(text.length, shrunk) > maxPx) shrunk -= 1;
      p = shrunk;
    }
    if (widthFor(text.length, p) > maxPx) {
      const unit = 6 * p;
      const maxChars = Math.max(1, Math.floor((maxPx + p) / unit));
      if (maxChars <= 3) {
        text = text.slice(0, maxChars);
      } else {
        text = `${text.slice(0, maxChars - 3).trimEnd()}...`;
      }
    }
    const glyphW = 5 * p;
    const gap = p;
    const totalW = widthFor(text.length, p);
    let startX = align === "center" ? Math.round(x * S - totalW / 2) : Math.round(x * S);
    const topY = Math.round(cy * S - (7 * p) / 2);
    for (const ch of text) {
      const glyph = glyphFor(ch);
      for (let row = 0; row < 7; row += 1) {
        const line = glyph[row];
        for (let col = 0; col < 5; col += 1) {
          if (line[col] !== "1") continue;
          const bx = startX + col * p;
          const by = topY + row * p;
          for (let dy = 0; dy < p; dy += 1) {
            for (let dx = 0; dx < p; dx += 1) {
              const ix = bx + dx;
              const iy = by + dy;
              if (ix >= 0 && ix < this.W && iy >= 0 && iy < this.H) {
                const i = (iy * this.W + ix) * 4;
                this.data[i] = rgb[0];
                this.data[i + 1] = rgb[1];
                this.data[i + 2] = rgb[2];
                this.data[i + 3] = 255;
              }
            }
          }
        }
      }
      startX += glyphW + gap;
    }
  }
}

/* -------------------------------------------------------------- PNG output */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u32(value) {
  return new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

function ascii(text) {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function pngChunk(type, data) {
  const typeBytes = ascii(type);
  const body = concatBytes([typeBytes, data]);
  return concatBytes([u32(data.length), body, u32(crc32(body))]);
}

async function deflateBytes(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Encode RGBA pixels as a PNG (color type 6, 8-bit). */
export async function encodePng(width, height, rgba) {
  if (rgba.length < width * height * 4) throw new Error("RGBA buffer is too small for the PNG dimensions.");
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = concatBytes([u32(width), u32(height), new Uint8Array([8, 6, 0, 0, 0])]);
  const idat = await deflateBytes(raw);
  return concatBytes([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

/* ------------------------------------------------------------------- card */

export function cardDimensions(playerCount = 1) {
  const count = Math.max(1, Math.min(3, Number(playerCount) || 1));
  const logicalW = count === 1 ? 448 : 1000;
  return { width: logicalW * SCALE, height: 432 * SCALE, logicalWidth: logicalW, logicalHeight: 432, count };
}

/**
 * Render a result card PNG. `players` items: { name, rows: [["green",...]], length?, palette? }.
 * Returns { png: Uint8Array, width, height }.
 */
export async function renderResultCard({ title = "Absolverdle", players = [], length = 5 } = {}) {
  const list = (Array.isArray(players) ? players : []).filter(Boolean).slice(0, 3);
  const dims = cardDimensions(list.length);
  const { logicalWidth: logicalW, logicalHeight: logicalH, count } = dims;
  const r = new Raster(logicalW, logicalH);
  r.fill(CARD_COLORS.bg);
  r.brandWash();

  // Title.
  r.text(title || "Absolverdle", logicalW / 2, 38, 30, CARD_COLORS.text, logicalW - 36);

  const gap = 22;
  const sidePad = count === 1 ? 26 : 34;
  const areaW = logicalW - sidePad * 2;
  const cardW = count === 1 ? areaW : Math.min(300, (areaW - gap * (count - 1)) / count);
  const cardH = 342;
  const totalW = cardW * count + gap * (count - 1);
  const startX = (logicalW - totalW) / 2;
  const cardY = 72;

  if (!list.length) {
    // Placeholder preview when nobody has shared yet.
    r.roundedRect(startX, cardY, cardW, cardH, 20, CARD_COLORS.card, CARD_COLORS.cardBorder, 1.5);
    r.text("No results yet", logicalW / 2, cardY + 150, 24, CARD_COLORS.muted, cardW - 40);
    r.text("Play today's Daily and share to be first!", logicalW / 2, cardY + 192, 14, CARD_COLORS.muted, cardW - 40);
    const png = await encodePng(dims.width, dims.height, r.data);
    return { png, width: dims.width, height: dims.height };
  }

  list.forEach((player, index) => {
    const x = startX + index * (cardW + gap);
    r.roundedRect(x, cardY, cardW, cardH, 20, CARD_COLORS.card, CARD_COLORS.cardBorder, 1.5);
    const cx = x + cardW / 2;
    r.avatar(cx, cardY + 64, 44, player);
    r.text(player.name || "Player", cx, cardY + 132, 17, CARD_COLORS.text, cardW - 28);

    const cols = Number(player.length) === 6 || Number(player.length) === 5 ? Number(player.length) : Number(length) === 6 ? 6 : 5;
    const gridW = cardW - 44;
    const tileGap = cols >= 6 ? 5 : 6;
    const tileSize = Math.min(cols >= 6 ? 21 : 25, Math.floor((gridW - tileGap * (cols - 1)) / cols));
    const gridWpx = tileSize * cols + tileGap * (cols - 1);
    const gridX = x + (cardW - gridWpx) / 2;
    const gridY = cardY + 154;
    const rows = Array.isArray(player.rows) ? player.rows : [];
    for (let rowIndex = 0; rowIndex < 6; rowIndex += 1) {
      for (let c = 0; c < cols; c += 1) {
        const row = rows[rowIndex];
        const state = row && row[c] ? row[c] : null;
        const fill =
          state === "green" ? CARD_COLORS.green : state === "yellow" ? CARD_COLORS.yellow : state === "gray" ? CARD_COLORS.gray : CARD_COLORS.empty;
        r.roundedRect(gridX + c * (tileSize + tileGap), gridY + rowIndex * (tileSize + tileGap), tileSize, tileSize, 5, fill);
      }
    }
  });

  const png = await encodePng(dims.width, dims.height, r.data);
  return { png, width: dims.width, height: dims.height };
}
