/* Absolverdle result card renderer for the Cloudflare Worker.
 *
 * Uses Satori (HTML/JSX-like VDOM -> SVG) and @resvg/resvg-wasm (SVG -> PNG)
 * with the same Baloo 2 typeface as the app and the player's current Discord
 * avatar. Fonts and the Resvg WASM binary are generated as inline base64
 * modules by tools/build_worker_card_assets.py so the renderer works both in
 * Workers and in plain Node tests (no Wrangler-only wasm imports).
 */

import satori from "satori";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { BALOO2_700_TTF_BASE64, BALOO2_800_TTF_BASE64 } from "./card-fonts.js";
import { RESVG_WASM_BASE64 } from "./resvg-wasm-data.js";

/* Satori reads process.env.JEST_WORKER_ID while rendering. Workers only expose
 * `process` when nodejs_compat is enabled; keep a tiny fallback so the card
 * renderer also works in runtimes without Node globals (and in unit tests). */
if (typeof globalThis.process === "undefined") {
  globalThis.process = { env: {} };
}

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
  blue: "#5865f2",
};

const FONT_FAMILY = "Baloo 2";
const CARD_GAP = 22;
const CARD_HEIGHT = 342;
const AVATAR_SIZE = 88;
const AVATAR_CACHE_TTL_MS = 30 * 60 * 1000;
const AVATAR_TIMEOUT_MS = 3500;
const AVATAR_MAX_BYTES = 1_500_000;
const AVATAR_CACHE_MAX = 200;

let decodedFonts = null;
let resvgReady = null;
const avatarCache = new Map();

/* --------------------------------------------------------------- base64 */

function decodeBase64(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeBase64(bytes) {
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function getFonts() {
  if (!decodedFonts) {
    decodedFonts = [
      { name: FONT_FAMILY, data: decodeBase64(BALOO2_700_TTF_BASE64), weight: 700, style: "normal" },
      { name: FONT_FAMILY, data: decodeBase64(BALOO2_800_TTF_BASE64), weight: 800, style: "normal" },
    ];
  }
  return decodedFonts;
}

function ensureResvg() {
  if (!resvgReady) {
    resvgReady = initWasm(decodeBase64(RESVG_WASM_BASE64)).catch((err) => {
      resvgReady = null;
      throw err;
    });
  }
  return resvgReady;
}

/* ------------------------------------------------------------- PNG helper */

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
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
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
  const typeBytes = new Uint8Array([...type].map((ch) => ch.charCodeAt(0)));
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(concatBytes([typeBytes, data])), false);
  return chunk;
}

/** Minimal pure-JS RGBA PNG encoder (used by tests/health checks). */
export async function encodePng(width, height, rgba) {
  const w = Math.max(1, Math.floor(Number(width) || 1));
  const h = Math.max(1, Math.floor(Number(height) || 1));
  const pixels = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba || []);
  const rowBytes = w * 4;
  const raw = new Uint8Array((rowBytes + 1) * h);
  for (let y = 0; y < h; y += 1) {
    const outOffset = y * (rowBytes + 1);
    raw[outOffset] = 0;
    const srcOffset = y * rowBytes;
    if (srcOffset < pixels.length) {
      raw.set(pixels.subarray(srcOffset, Math.min(srcOffset + rowBytes, pixels.length)), outOffset + 1);
    }
  }
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  await writer.write(raw);
  await writer.close();
  const compressed = new Uint8Array(await new Response(stream.readable).arrayBuffer());

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, w, false);
  ihdrView.setUint32(4, h, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return concatBytes([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", compressed), pngChunk("IEND", new Uint8Array(0))]);
}

/* --------------------------------------------------------------- avatars */

function avatarUrlForFetch(url) {
  const text = String(url || "").trim();
  if (!text) return "";
  if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(text)) return text;
  if (!/^https?:\/\//i.test(text)) return "";
  return text;
}

function cacheAvatar(key, value) {
  if (avatarCache.size >= AVATAR_CACHE_MAX) {
    const oldest = avatarCache.keys().next().value;
    if (oldest !== undefined) avatarCache.delete(oldest);
  }
  avatarCache.set(key, { value, expires: Date.now() + AVATAR_CACHE_TTL_MS });
}

/**
 * Turn a Discord avatar URL into a data URL the SVG renderer can draw.
 * Returns null when the image is missing/unreachable so callers can fall back
 * to a colored initial badge. Results are cached per isolate.
 */
async function loadAvatarDataUrl(rawUrl) {
  const url = avatarUrlForFetch(rawUrl);
  if (!url) return null;
  if (url.startsWith("data:")) return url;

  const cached = avatarCache.get(url);
  if (cached && cached.expires > Date.now()) return cached.value;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AVATAR_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: "image/png,image/jpeg,image/gif,image/webp,image/*;q=0.8" },
      signal: controller.signal,
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    if (!response || !response.ok) return null;
    const contentType = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const mime = contentType === "image/jpg" ? "image/jpeg" : contentType;
    if (!/^image\/(?:png|jpeg|gif|webp)$/.test(mime)) return null;
    const buffer = await response.arrayBuffer();
    if (!buffer || buffer.byteLength === 0 || buffer.byteLength > AVATAR_MAX_BYTES) return null;
    const dataUrl = `data:${mime};base64,${encodeBase64(new Uint8Array(buffer))}`;
    cacheAvatar(url, dataUrl);
    return dataUrl;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* --------------------------------------------------------------- helpers */

function hashString(value) {
  let hash = 0;
  const text = String(value || "");
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function hslToHex(h, s, l) {
  const sat = s / 100;
  const light = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const channel = (n) => {
    const value = light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return Math.round(255 * value).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function cleanName(value) {
  const text = String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return text || "Player";
}

function truncateName(name, maxChars) {
  const chars = Array.from(name);
  if (chars.length <= maxChars) return name;
  return `${chars.slice(0, Math.max(1, maxChars - 3)).join("").trimEnd()}...`;
}

function initialFor(name) {
  const first = Array.from(name).find((ch) => ch.trim().length > 0);
  return first ? first.toUpperCase() : "?";
}

function h(type, style, children, extra = {}) {
  return { type, props: { ...extra, style, children } };
}

function tileGrid(player, cols, tileGap, tileSize) {
  const rows = Array.isArray(player.rows) ? player.rows : [];
  const grid = [];
  for (let r = 0; r < 6; r += 1) {
    const tiles = [];
    for (let c = 0; c < cols; c += 1) {
      const state = rows[r] && rows[r][c] ? rows[r][c] : null;
      const fill =
        state === "green"
          ? CARD_COLORS.green
          : state === "yellow"
            ? CARD_COLORS.yellow
            : state === "gray"
              ? CARD_COLORS.gray
              : CARD_COLORS.empty;
      tiles.push({
        type: "div",
        props: { style: { width: tileSize, height: tileSize, borderRadius: 5, backgroundColor: fill } },
      });
    }
    grid.push(h("div", { display: "flex", flexDirection: "row", gap: tileGap }, tiles));
  }
  return h("div", { display: "flex", flexDirection: "column", gap: tileGap }, grid);
}

function avatarNode(player, name, avatarDataUrl) {
  if (avatarDataUrl) {
    return h(
      "div",
      {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_SIZE / 2,
        overflow: "hidden",
        border: "2.5px solid rgba(255, 255, 255, 0.16)",
        backgroundColor: CARD_COLORS.empty,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
        marginTop: 20,
        flexShrink: 0,
      },
      [
        {
          type: "img",
          props: {
            src: avatarDataUrl,
            width: AVATAR_SIZE - 5,
            height: AVATAR_SIZE - 5,
            style: {
              width: AVATAR_SIZE - 5,
              height: AVATAR_SIZE - 5,
              borderRadius: "50%",
              objectFit: "cover",
            },
          },
        },
      ]
    );
  }
  const hue = hashString(name) % 360;
  const start = player.palette || hslToHex(hue, 32, 42);
  const end = player.palette || hslToHex((hue + 40) % 360, 36, 26);
  return h(
    "div",
    {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: AVATAR_SIZE / 2,
      border: "2.5px solid rgba(255, 255, 255, 0.16)",
      backgroundImage: `linear-gradient(135deg, ${start}, ${end})`,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "#ffffff",
      fontFamily: FONT_FAMILY,
      fontWeight: 800,
      fontSize: 38,
      lineHeight: 1,
      boxSizing: "border-box",
      marginTop: 20,
      flexShrink: 0,
    },
    initialFor(name)
  );
}

function buildCardElement({ title, players, length, logicalWidth, avatars, count }) {
  const sidePad = count === 1 ? 26 : 34;
  const areaW = logicalWidth - sidePad * 2;
  const cardW = count === 1 ? areaW : Math.min(300, (areaW - CARD_GAP * (count - 1)) / count);

  let cardNodes;
  if (!players.length) {
    cardNodes = [
      h(
        "div",
        {
          width: cardW,
          height: CARD_HEIGHT,
          borderRadius: 20,
          backgroundColor: CARD_COLORS.card,
          border: `1.5px solid ${CARD_COLORS.cardBorder}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          padding: "0 24px",
          boxSizing: "border-box",
        },
        [
          h("div", { display: "flex", color: CARD_COLORS.text, fontFamily: FONT_FAMILY, fontWeight: 800, fontSize: 24 }, "No results yet"),
          h(
            "div",
            {
              display: "flex",
              color: CARD_COLORS.muted,
              fontFamily: FONT_FAMILY,
              fontWeight: 700,
              fontSize: 15,
              textAlign: "center",
              lineHeight: 1.3,
            },
            "Play today's Daily and share to be first!"
          ),
        ]
      ),
    ];
  } else {
    cardNodes = players.map((rawPlayer, index) => {
      const player = rawPlayer || {};
      const name = cleanName(player.name);
      const maxNameChars = Math.max(8, Math.floor((cardW - 38) / 9));
      const displayName = truncateName(name, maxNameChars);
      const rawCols = Number(player.length) || Number(length) || 5;
      const cols = rawCols === 6 ? 6 : 5;
      const gridW = cardW - 44;
      const tileGap = cols >= 6 ? 5 : 6;
      const tileSize = Math.min(cols >= 6 ? 21 : 25, Math.floor((gridW - tileGap * (cols - 1)) / cols));
      return h(
        "div",
        {
          width: cardW,
          height: CARD_HEIGHT,
          borderRadius: 20,
          backgroundColor: CARD_COLORS.card,
          border: `1.5px solid ${CARD_COLORS.cardBorder}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          flexShrink: 0,
          overflow: "hidden",
        },
        [
          avatarNode(player, name, avatars[index]),
          h(
            "div",
            {
              display: "flex",
              marginTop: 13,
              width: cardW - 28,
              height: 22,
              alignItems: "center",
              justifyContent: "center",
              color: CARD_COLORS.text,
              fontFamily: FONT_FAMILY,
              fontWeight: 700,
              fontSize: 17,
              lineHeight: 1,
              whiteSpace: "nowrap",
              overflow: "hidden",
            },
            displayName
          ),
          h("div", { display: "flex", marginTop: 11 }, tileGrid(player, cols, tileGap, tileSize)),
        ]
      );
    });
  }

  return h(
    "div",
    {
      width: logicalWidth,
      height: 432,
      position: "relative",
      display: "flex",
      backgroundColor: CARD_COLORS.bg,
      backgroundImage:
        "linear-gradient(135deg, rgba(106, 170, 100, 0.08) 0%, rgba(0, 0, 0, 0) 50%, rgba(201, 180, 88, 0.06) 100%)",
      fontFamily: FONT_FAMILY,
    },
    [
      h(
        "div",
        {
          position: "absolute",
          top: 0,
          left: 0,
          width: logicalWidth,
          height: 76,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: CARD_COLORS.text,
          fontFamily: FONT_FAMILY,
          fontWeight: 800,
          fontSize: 30,
          lineHeight: 1,
        },
        String(title || "Absolverdle")
      ),
      h(
        "div",
        {
          position: "absolute",
          top: 72,
          left: 0,
          width: logicalWidth,
          display: "flex",
          flexDirection: "row",
          justifyContent: "center",
          gap: CARD_GAP,
        },
        cardNodes
      ),
    ]
  );
}

/* ------------------------------------------------------------------ API */

export function cardDimensions(playerCount = 1) {
  const count = Math.max(1, Math.min(3, Math.floor(Number(playerCount) || 1)));
  const logicalWidth = count === 1 ? 448 : 1000;
  const logicalHeight = 432;
  const scale = 2;
  return {
    width: logicalWidth * scale,
    height: logicalHeight * scale,
    logicalWidth,
    logicalHeight,
    count,
  };
}

/**
 * Render the Absolverdle result card to PNG bytes.
 * Returns { png, width, height } at 2x resolution (896x864 for one player,
 * 2000x864 for two or three players).
 */
export async function renderResultCard({ title = "Absolverdle", players = [], length = 5 } = {}) {
  const list = (Array.isArray(players) ? players : []).filter(Boolean).slice(0, 3);
  const count = Math.max(1, list.length);
  const dims = cardDimensions(count);
  const avatars = await Promise.all(list.map((player) => loadAvatarDataUrl(player && player.avatarUrl)));
  const element = buildCardElement({
    title,
    players: list,
    length,
    logicalWidth: dims.logicalWidth,
    avatars,
    count,
  });

  const svg = await satori(element, {
    width: dims.logicalWidth,
    height: dims.logicalHeight,
    fonts: getFonts(),
  });
  await ensureResvg();
  const resvg = new Resvg(svg, {
    fitTo: { mode: "zoom", value: 2 },
    font: { loadSystemFonts: false },
  });
  const rendered = resvg.render();
  const png = rendered.asPng();
  return {
    png: png instanceof Uint8Array ? png : new Uint8Array(png),
    width: rendered.width,
    height: rendered.height,
  };
}
