/* Absolverdle group results: custom result-card PNG rendering and optional
 * Discord webhook posting for the static demo site.
 *
 * A normal incoming webhook can post a rich snapshot message with a generated
 * image attachment and a link "Play now!" button (with_components=true). It
 * cannot post as an APP-badged bot that auto-updates one shared group message —
 * that needs the backend/bot setup described in docs/DISCORD_SETUP.md.
 */

export const WEBHOOK_STORAGE_KEY = "absolverdle.group.webhook.v1";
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

/* ---------------------------------------------------------------- webhook */

export function parseWebhookUrl(raw) {
  const text = String(raw || "").trim();
  const match = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/(\d+)\/([A-Za-z0-9_\-]+)\/?$/.exec(text);
  if (!match) return null;
  return { id: match[1], token: match[2], base: `https://discord.com/api/webhooks/${match[1]}/${match[2]}` };
}

export function webhookUrlFromConfigOrStorage(config, storage) {
  if (storage) {
    try {
      const saved = storage.getItem(WEBHOOK_STORAGE_KEY);
      if (saved && parseWebhookUrl(saved)) return saved.trim();
    } catch {
      /* ignore */
    }
  }
  const fromConfig = config && typeof config.GROUP_WEBHOOK_URL === "string" ? config.GROUP_WEBHOOK_URL.trim() : "";
  return parseWebhookUrl(fromConfig) ? fromConfig : "";
}

export function buildPlayNowUrl(clientId, siteUrl) {
  const id = String(clientId || "").trim();
  if (/^\d{5,25}$/.test(id)) return `https://discord.com/activities/${id}`;
  const fallback = String(siteUrl || "").trim();
  return fallback || "https://discord.com/activities";
}

/* ---------------------------------------------------------------- players */

/** Convert a finished/playing public game into a result-card player. */
export function playerFromGame({ user, game, stats }) {
  if (!game) return null;
  const length = game.word_length || 5;
  const rows = (game.guesses || []).map((g) => (g.score || []).slice(0, length));
  const used = game.guesses_used || 0;
  const max = game.max_guesses || 6;
  const finished = Boolean(game.finished);
  const won = Boolean(game.won);
  const isDaily = game.mode === "daily";
  return {
    id: user && user.id ? user.id : "player",
    name: (user && user.display_name) || "Player",
    avatarUrl: (user && user.avatar_url) || null,
    streak: isDaily && stats ? Number(stats.current_streak || 0) : 0,
    status: finished ? (won ? "won" : "lost") : "playing",
    won,
    finished,
    scoreLabel: !finished ? "playing" : won ? `${used}/${max}` : `X/${max}`,
    guessesUsed: used,
    rows,
    length,
  };
}

function sampleRows(length, kind) {
  const base = {
    // Visual-only sample grids in the style of Wordle result cards.
    three: [
      ["gray", "gray", "yellow", "gray", "gray", "gray"],
      ["gray", "green", "gray", "gray", "yellow", "gray"],
    ],
    five: [
      ["gray", "yellow", "gray", "gray", "gray", "gray"],
      ["gray", "gray", "yellow", "gray", "gray", "gray"],
      ["gray", "green", "gray", "yellow", "gray", "gray"],
      ["green", "green", "gray", "gray", "yellow", "gray"],
    ],
    lost: [
      ["yellow", "gray", "gray", "yellow", "gray", "gray"],
      ["gray", "yellow", "gray", "gray", "green", "gray"],
      ["gray", "gray", "green", "gray", "gray", "yellow"],
      ["green", "gray", "gray", "yellow", "gray", "gray"],
      ["gray", "green", "yellow", "gray", "gray", "gray"],
      ["yellow", "gray", "gray", "green", "gray", "yellow"],
    ],
  };
  const six = (row) => row.slice(0, length);
  if (kind === "three") {
    return [...base.three.map(six), Array(length).fill("green"), null, null, null];
  }
  if (kind === "five") {
    return [...base.five.map(six), Array(length).fill("green"), null];
  }
  return base.lost.map(six);
}

/** Three sample players for the live demo / preview (3/6, 5/6, X/6). */
export function demoPlayers(length = 5, realPlayer = null) {
  const palette = ["#3f7a3c", "#8a6f2d", "#2f5d57", "#6b4f7a"];
  const samples = [
    {
      id: "demo:prospect",
      name: "Prospect",
      avatarUrl: null,
      palette: palette[0],
      streak: 14,
      status: "won",
      won: true,
      finished: true,
      scoreLabel: "3/6",
      guessesUsed: 3,
      rows: sampleRows(length, "three"),
      length,
    },
    {
      id: "demo:kalista",
      name: "Kallista",
      avatarUrl: null,
      palette: palette[1],
      streak: 6,
      status: "won",
      won: true,
      finished: true,
      scoreLabel: "5/6",
      guessesUsed: 5,
      rows: sampleRows(length, "five"),
      length,
    },
    {
      id: "demo:moros",
      name: "Moros",
      avatarUrl: null,
      palette: palette[2],
      streak: 0,
      status: "lost",
      won: false,
      finished: true,
      scoreLabel: "X/6",
      guessesUsed: 6,
      rows: sampleRows(length, "lost"),
      length,
    },
  ];
  if (realPlayer && realPlayer.finished) {
    return [{ ...realPlayer, palette: palette[3] }, samples[0], samples[2]];
  }
  return samples;
}

/* --------------------------------------------------------------- card PNG */

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth = 1) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function ensureFonts() {
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.all([
        document.fonts.load('800 30px "Baloo 2"'),
        document.fonts.load('700 18px "Baloo 2"'),
      ]);
    }
  } catch {
    /* Canvas falls back to the system font. */
  }
}

function hashString(value) {
  let hash = 0;
  for (let i = 0; i < String(value).length; i += 1) {
    hash = (hash * 31 + String(value).charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Draw the custom Absolverdle result card (like Wordle's result image) on a
 * canvas: dark rounded card, "Absolverdle No. N" title and up to 3 player cards
 * with circular avatars and 6-row colored tile grids.
 */
export async function renderGroupCard(canvas, { title, players = [], length = 5 } = {}) {
  await ensureFonts();
  const list = (Array.isArray(players) ? players : []).slice(0, 3);
  const count = Math.max(1, list.length);
  // A single-player card (automatic result share) uses a narrower canvas so the
  // image reads well in a Discord embed; 2-3 player group cards stay wide.
  const logicalW = count === 1 ? 448 : 1000;
  const logicalH = 432;
  const scale = 2;
  canvas.width = logicalW * scale;
  canvas.height = logicalH * scale;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;

  const colors = CARD_COLORS;
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, logicalW, logicalH);
  // Top brand strip + subtle border like an embedded Discord result image.
  const grad = ctx.createLinearGradient(0, 0, logicalW, logicalH);
  grad.addColorStop(0, "rgba(106, 170, 100, 0.08)");
  grad.addColorStop(0.5, "rgba(0, 0, 0, 0)");
  grad.addColorStop(1, "rgba(201, 180, 88, 0.06)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, logicalW, logicalH);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = colors.text;
  ctx.font = '800 30px "Baloo 2", "Segoe UI", sans-serif';
  ctx.fillText(title || "Absolverdle", logicalW / 2, 38);

  const gap = 22;
  const sidePad = count === 1 ? 26 : 34;
  const areaW = logicalW - sidePad * 2;
  const cardW = count === 1 ? areaW : Math.min(300, (areaW - gap * (count - 1)) / count);
  const cardH = 342;
  const totalW = cardW * count + gap * (count - 1);
  const startX = (logicalW - totalW) / 2;
  const cardY = 72;

  const tiles = list.length
    ? await Promise.all(list.map((p) => loadImage(p.avatarUrl)))
    : [];

  list.forEach((player, index) => {
    const x = startX + index * (cardW + gap);
    fillRoundRect(ctx, x, cardY, cardW, cardH, 20, colors.card, colors.cardBorder, 1.5);

    const cx = x + cardW / 2;
    const avatarR = 44;
    const avatarCy = cardY + 64;
    // Avatar circle (photo if it loaded, otherwise a colored initial badge).
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    const img = tiles[index];
    if (img) {
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, cx - avatarR, avatarCy - avatarR, avatarR * 2, avatarR * 2);
    } else {
      const hue = hashString(player.name || "P") % 360;
      const avGrad = ctx.createLinearGradient(cx - avatarR, avatarCy - avatarR, cx + avatarR, avatarCy + avatarR);
      avGrad.addColorStop(0, player.palette || `hsl(${hue}, 32%, 42%)`);
      avGrad.addColorStop(1, player.palette || `hsl(${(hue + 40) % 360}, 36%, 26%)`);
      ctx.fillStyle = avGrad;
      ctx.fillRect(cx - avatarR, avatarCy - avatarR, avatarR * 2, avatarR * 2);
      ctx.fillStyle = "#ffffff";
      ctx.font = '800 38px "Baloo 2", "Segoe UI", sans-serif';
      const initial = String(player.name || "?").trim().charAt(0).toUpperCase() || "?";
      ctx.fillText(initial, cx, avatarCy + 2);
    }
    ctx.restore();
    // Avatar ring.
    ctx.beginPath();
    ctx.arc(cx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Player name.
    ctx.fillStyle = colors.text;
    ctx.font = '700 17px "Baloo 2", "Segoe UI", sans-serif';
    let name = String(player.name || "Player").trim() || "Player";
    while (ctx.measureText(name).width > cardW - 28 && name.length > 1) name = name.slice(0, -2) + "…";
    ctx.fillText(name, cx, cardY + 132);

    // Tile grid: 6 rows; columns depend on the word length (5 or 6).
    const cols = player.length || length || 5;
    const gridW = cardW - 44;
    const tileGap = cols >= 6 ? 5 : 6;
    const tileSize = Math.min(cols >= 6 ? 21 : 25, Math.floor((gridW - tileGap * (cols - 1)) / cols));
    const gridWpx = tileSize * cols + tileGap * (cols - 1);
    const gridX = x + (cardW - gridWpx) / 2;
    const gridY = cardY + 154;
    const rows = Array.isArray(player.rows) ? player.rows : [];
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const row = rows[r];
        const state = row && row[c] ? row[c] : null;
        const tx = gridX + c * (tileSize + tileGap);
        const ty = gridY + r * (tileSize + tileGap);
        const fill =
          state === "green" ? colors.green : state === "yellow" ? colors.yellow : state === "gray" ? colors.gray : colors.empty;
        fillRoundRect(ctx, tx, ty, tileSize, tileSize, 5, fill, null, 0);
      }
    }
  });
  return canvas;
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the result image."))), "image/png");
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ----------------------------------------------------------- Discord post */

/** Build the webhook message payload (content + attached image + Play now button). */
export function buildGroupMessagePayload({ players, puzzleNo, length, dateLabel, playNowUrl, demo = false, mentionUserId = null }) {
  const list = (Array.isArray(players) ? players : []).filter(Boolean);
  const maxStreak = list.reduce((best, p) => Math.max(best, Number(p.streak || 0)), 0);
  const mention = /^\d{5,25}$/.test(String(mentionUserId || "")) ? String(mentionUserId) : null;
  const lines = [];
  let heading = `**Absolverdle No. ${puzzleNo} · ${length} letters${demo ? " · demo group" : ""}**`;
  if (mention) heading = `<@${mention}> ${heading}`;
  lines.push(heading);
  const one = list.length === 1;
  if (maxStreak > 1 && !one) {
    lines.push(`Your group is on a ${maxStreak} day streak! 🔥 Here are the results${dateLabel ? ` for ${dateLabel}` : ""}:`);
  } else {
    lines.push(`Here ${one ? (mention ? "is your result" : "is the result") : "are the results"}${dateLabel ? ` for ${dateLabel}` : ""}:`);
  }
  for (const player of list) {
    const score = player.scoreLabel || (player.won ? `${player.guessesUsed}/6` : "X/6");
    const prefix = player.won ? "🥳 " : "";
    lines.push(`${prefix}${score}: @${String(player.name || "Player").replace(/@/g, "")}`);
  }
  const url = playNowUrl;
  const payload = {
    content: lines.join("\n").slice(0, 1900),
    embeds: [
      {
        image: { url: "attachment://absolverdle-result.png" },
        color: list.some((p) => p.won) ? 0x6aaa64 : 0x3a3a3c,
      },
    ],
    components: [
      {
        type: 1,
        components: [{ type: 2, style: 5, label: "Play now!", url }],
      },
    ],
    // Mention only the player who shared (for automatic result posts) and never parse @everyone.
    allowed_mentions: mention ? { parse: [], users: [mention] } : { parse: [] },
    attachments: [{ id: 0, filename: "absolverdle-result.png", description: "Absolverdle custom results image" }],
  };
  return payload;
}

async function postWebhookForm({ base, payload, blob, withComponents }) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  if (blob) form.append("files[0]", blob, "absolverdle-result.png");
  const url = `${base}?wait=true${withComponents ? "&with_components=true" : ""}`;
  let response;
  try {
    response = await fetch(url, { method: "POST", body: form });
  } catch {
    throw new Error("Couldn't reach Discord. Check your connection and the webhook URL.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data && (data.message || data.error) ? `${data.message || data.error}` : `HTTP ${response.status}`;
    const error = new Error(`Discord rejected the webhook post: ${detail}`);
    error.status = response.status;
    error.discord = data;
    throw error;
  }
  return data;
}

/**
 * Post a group result snapshot through a Discord incoming webhook.
 * Returns { message, usedFallback }.
 */
export async function postGroupResult({ webhookUrl, payload, blob }) {
  const parsed = parseWebhookUrl(webhookUrl);
  if (!parsed) throw new Error("Enter a valid Discord webhook URL first.");
  try {
    const message = await postWebhookForm({ base: parsed.base, payload, blob, withComponents: true });
    return { message, usedFallback: false };
  } catch (err) {
    // Older Discord API behavior or unusual webhook permissions can reject
    // components; retry as a plain embed + markdown link so the post still lands.
    if (err && err.status === 400 && Array.isArray(payload.components) && payload.components.length) {
      const url = payload.components[0] && payload.components[0].components && payload.components[0].components[0] && payload.components[0].components[0].url;
      const fallbackPayload = { ...payload };
      delete fallbackPayload.components;
      if (url) fallbackPayload.content = `${payload.content}\n\n▶ **[Play now!](${url})**`.slice(0, 2000);
      const message = await postWebhookForm({ base: parsed.base, payload: fallbackPayload, blob, withComponents: false });
      return { message, usedFallback: true };
    }
    throw err;
  }
}
