/* Absolverdle bot backend client helpers.
 *
 * The bot backend (Cloudflare Worker + D1) lives in /worker and is optional.
 * Inside Discord, when BOT_API_URL is configured, finished Daily results can be
 * shared to the server the Activity was launched from. Each Discord server has
 * its own results channel (set by an admin with /absolverdle channel #results).
 * Sharing is manual by default; auto-share is an explicit per-server opt-in.
 *
 * This module is pure browser JS with no secrets: the player's Discord OAuth
 * access token is passed in memory as a Bearer token only to verify who they are
 * and which servers they belong to.
 */

export const BOT_UNCONFIGURED_MESSAGE =
  "Server sharing isn't connected yet — the Absolverdle bot backend URL hasn't been set in config.js.";

const SNOWFLAKE_RE = /^\d{5,25}$/;

function cleanUrl(raw, { allowHttp = true } = {}) {
  const text = String(raw || "").trim();
  if (!text) return "";
  if (/REPLACE|YOUR[_-]|example\.com|PLACEHOLDER/i.test(text)) return "";
  let url;
  try {
    url = new URL(text);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:")) return "";
  return url.toString().replace(/\/+$/, "");
}

/** Normalize the public Worker base URL from config.js. */
export function normalizeBotApiUrl(raw) {
  return cleanUrl(raw);
}

/** Install link for adding the Absolverdle bot to another Discord server. */
export function normalizeInstallUrl(raw, clientId) {
  const explicit = cleanUrl(raw);
  if (explicit) return explicit;
  const id = String(clientId || "").trim();
  if (!SNOWFLAKE_RE.test(id)) return "";
  return `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot+applications.commands&permissions=117760`;
}

export function normalizeGuildId(raw) {
  const id = String(raw ?? "").trim();
  return SNOWFLAKE_RE.test(id) ? id : "";
}

export function normalizeDiscordToken(raw) {
  return String(raw || "").trim().replace(/^Bearer\s+/i, "");
}

/** Stable key for one player's Daily result for a word length. */
export function resultShareKey(puzzleNo, length) {
  return `${Number(puzzleNo) || 0}:${Number(length) === 6 ? 6 : 5}`;
}

/**
 * Build the validated request body for POST /api/result from a finished Daily
 * game. Only the guessed words are sent — the server computes tile scores and
 * validates the result against the deterministic Daily answer.
 */
export function buildResultRequest({ guildId, game, difficulty = "normal", cardPngBase64 = "", cardWidth = 0, cardHeight = 0 }) {
  const gid = normalizeGuildId(guildId);
  if (!gid) throw new Error("Server sharing is only available inside a Discord server.");
  if (!game || !game.finished || game.mode !== "daily") {
    throw new Error("Only a finished Daily puzzle can be shared to a server.");
  }
  const length = Number(game.word_length) === 6 ? 6 : 5;
  const puzzleNo = Number(game.puzzle_no);
  if (!Number.isInteger(puzzleNo) || puzzleNo < 1) throw new Error("This Daily puzzle has no puzzle number.");
  const guesses = (Array.isArray(game.guesses) ? game.guesses : [])
    .map((guess) => String((guess && guess.word) || guess || "").trim().toLowerCase())
    .filter(Boolean);
  // The public game DTO has no gave_up flag: a lost round with fewer than six
  // rows was ended with Give up.
  const gaveUp = !game.won && guesses.length < 6;
  const hintLevel = Math.max(0, Math.min(2, Number(game.hint_level) || 0));
  return {
    guild_id: gid,
    length,
    puzzle_no: puzzleNo,
    guesses,
    gave_up: gaveUp,
    difficulty: difficulty === "hard" ? "hard" : "normal",
    hint_level: hintLevel,
    card_png_base64: String(cardPngBase64 || ""),
    card_width: Math.max(0, Math.floor(Number(cardWidth) || 0)),
    card_height: Math.max(0, Math.floor(Number(cardHeight) || 0)),
  };
}

async function botFetch(apiUrl, path, { method = "GET", token = "", body = null } = {}) {
  const base = normalizeBotApiUrl(apiUrl);
  if (!base) {
    const err = new Error(BOT_UNCONFIGURED_MESSAGE);
    err.code = "not_configured_client";
    err.status = 0;
    throw err;
  }
  const headers = { Accept: "application/json" };
  const cleanToken = normalizeDiscordToken(token);
  if (cleanToken) headers.Authorization = `Bearer ${cleanToken}`;
  const init = { method, headers };
  if (body !== null && body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`${base}${path}`, init);
  } catch {
    const err = new Error("Couldn't reach the Absolverdle bot backend. Check your connection and try again.");
    err.code = "network_error";
    err.status = 0;
    throw err;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error((data && (data.error || data.message)) || `Server sharing failed (HTTP ${response.status}).`);
    err.status = response.status;
    err.code = (data && data.code) || "http_error";
    err.payload = data;
    throw err;
  }
  return data;
}

/** Fetch this server's sharing configuration and the player's preferences. */
export function getGuildStatus(apiUrl, guildId, token, length = null) {
  const gid = normalizeGuildId(guildId);
  if (!gid) {
    const err = new Error("Server sharing is only available inside a Discord server.");
    err.code = "not_in_guild";
    err.status = 0;
    return Promise.reject(err);
  }
  const len = Number(length);
  const lengthQuery = len === 5 || len === 6 ? `&length=${len}` : "";
  return botFetch(apiUrl, `/api/guild/status?guild_id=${encodeURIComponent(gid)}${lengthQuery}`, { method: "GET", token });
}

/** Turn this player's auto-share opt-in on/off for the current server. */
export function setServerAutoShare(apiUrl, guildId, token, autoShare) {
  const gid = normalizeGuildId(guildId);
  if (!gid) {
    const err = new Error("Server sharing is only available inside a Discord server.");
    err.code = "not_in_guild";
    err.status = 0;
    return Promise.reject(err);
  }
  return botFetch(apiUrl, "/api/prefs", {
    method: "POST",
    token,
    body: { guild_id: gid, auto_share: Boolean(autoShare) },
  });
}

/** Share a validated Daily result to the current server's results channel. */
export function shareResultToServer(apiUrl, token, payload) {
  return botFetch(apiUrl, "/api/result", { method: "POST", token, body: payload });
}

/** Friendly message for an error thrown by the bot API helpers. */
export function describeShareError(err) {
  const code = err && err.code;
  const status = err && Number(err.status);
  if (code === "not_configured_client") return BOT_UNCONFIGURED_MESSAGE;
  if (code === "not_in_guild") {
    return "You can only share results inside the Discord server you launched Absolverdle from.";
  }
  if (code === "invalid_token" || status === 401) {
    return "Discord sign-in expired — reopen the Activity and try sharing again.";
  }
  if (code === "not_configured" || status === 409) {
    return "This server doesn't have an Absolverdle results channel yet. Ask a server admin to run /absolverdle channel #results.";
  }
  if (code === "puzzle_mismatch") {
    return "That puzzle isn't today's Daily anymore. Open today's Daily and share again.";
  }
  if (code === "invalid_guesses" || code === "invalid_request" || status === 400) {
    return (err && err.message) || "That result couldn't be validated. Finish today's Daily in Absolverdle and try again.";
  }
  if (code === "rate_limited" || status === 429) {
    return "Slow down a moment — Discord is rate limiting sharing. Try again shortly.";
  }
  if (code === "invalid_card") {
    return (err && err.message) || "The result card image couldn't be prepared. Reload Absolverdle and try again.";
  }
  if (code === "discord_error") {
    return "Absolverdle couldn't post to this server's results channel. Ask a server admin to check the bot's channel permissions.";
  }
  if (code === "membership_check_failed" || status === 502) {
    return (err && err.message) || "Discord couldn't verify your server membership. Reopen Absolverdle and try again.";
  }
  if (code === "network_error") {
    return "Couldn't reach the Absolverdle bot backend. Check your connection and try again.";
  }
  return (err && err.message) || "Couldn't share this result to the server. Try again.";
}

/** Human summary of a /api/guild/status response for the Group results dialog. */
export function guildShareSummary(status) {
  if (!status || typeof status !== "object" || status.ok === false) {
    return {
      available: false,
      configured: false,
      channelLabel: "",
      headline: "Checking this server…",
      detail: "Looking up this server's Absolverdle results channel.",
    };
  }
  const configured = Boolean(status.configured && status.channel_id);
  const channelLabel = status.channel_name ? `#${status.channel_name}` : configured ? "the results channel" : "";
  if (configured) {
    return {
      available: true,
      configured: true,
      channelLabel,
      headline: `Sharing to ${channelLabel} is set up`,
      detail: `Results you share from this server appear together in ${channelLabel}. Auto-share is ${status.auto_share ? "on" : "off"} for you — you choose on each result or turn auto-share on below.`,
    };
  }
  return {
    available: true,
    configured: false,
    channelLabel: "",
    headline: "No results channel set up in this server yet",
    detail: "A server admin can run /absolverdle channel #results to pick where Absolverdle posts shared results.",
  };
}

/* --------------------------------------------------- Discord proxy path */

export const BOT_PROXY_PREFIX = "/bot";

/** Resolve the bot backend base URL for the current context. Inside a
 *  Discord Activity iframe (hosted on *.discordsays.com) direct external
 *  requests are blocked by Discord's CSP, so use the same-origin proxy
 *  prefix mapped in the Developer Portal (/bot -> Worker). On the standalone
 *  demo site or local preview, use the configured/meta Worker URL. */
export function resolveBotApiBase({ configuredUrl, metaUrl, hostname, origin, proxyPrefix = BOT_PROXY_PREFIX } = {}) {
  const host = String(hostname || "").toLowerCase();
  const prefix = String(proxyPrefix || BOT_PROXY_PREFIX).replace(/\/+$/, "");
  if (host.endsWith(".discordsays.com")) {
    const proxyOrigin = normalizeBotApiUrl(origin);
    if (proxyOrigin) return `${proxyOrigin}${prefix.startsWith("/") ? prefix : `/${prefix}`}`;
  }
  return normalizeBotApiUrl(configuredUrl) || normalizeBotApiUrl(metaUrl);
}

/** Convert a PNG Blob (canvas.toBlob) into base64 for the Worker upload. */
export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
