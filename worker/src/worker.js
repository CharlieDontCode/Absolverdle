/* Absolverdle Discord bot backend — Cloudflare Worker + D1 + HTTP interactions.
 *
 * Per-server sharing: a server admin runs `/absolverdle channel #results`, which
 * stores that guild's channel in D1. Players then choose in the Activity to share
 * their Daily result to their own server; the Worker validates the result,
 * renders the result card PNG and posts/edits ONE group message per server,
 * puzzle and word length using the bot token. Nothing is global and results
 * never mix between servers.
 *
 * Bindings / secrets (see wrangler.toml and docs/DISCORD_SETUP.md):
 *   DB                  D1 database (migrations in ../migrations)
 *   DISCORD_BOT_TOKEN   secret — bot token, backend only
 *   DISCORD_PUBLIC_KEY  secret — app public key (hex) for interaction signatures
 *   DISCORD_CLIENT_ID   var — public Application ID for Play now! links
 *   DAILY_START_DATE    var — UTC date of Daily #1 (default 2026-12-01)
 *   ACTIVITY_URL        var — fallback link when no numeric client id is set
 *   ALLOWED_ORIGINS     var — optional comma-separated extra browser origins
 *   DISCORD_API_BASE    var — test override for the Discord REST base URL
 */

import { verifyAsync } from "../vendor/noble-ed25519.js";
import {
  DAILY_START_DATE,
  SUPPORTED_LENGTHS,
  normalizeDateKey,
  todayInfo,
  dailyEntry,
  validateDailyResult,
  formatDateLabel,
  wordCount,
} from "./words.js";

const MANAGE_GUILD_BIT = 1n << 5n; // MANAGE_GUILD (Manage Server) = 32
const EPHEMERAL = 64;
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const MAX_CARD_BYTES = 2 * 1024 * 1024;
const MAX_LISTED_PLAYERS = 15;

/* --------------------------------------------------------------- errors/http */

class HttpError extends Error {
  constructor(status, message, code = "error", extra = {}) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

class DiscordPostError extends Error {
  constructor(status, detail) {
    super(detail || `Discord API error (${status})`);
    this.name = "DiscordPostError";
    this.status = status;
    this.detail = detail || "";
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

function normalizeSnowflake(value) {
  const text = String(value ?? "").trim();
  return /^\d{5,25}$/.test(text) ? text : null;
}

function dailyStart(env) {
  return normalizeDateKey(env && env.DAILY_START_DATE) || DAILY_START_DATE;
}

/* ---------------------------------------------------------------------- CORS */

function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  const extra = String((env && env.ALLOWED_ORIGINS) || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(origin)) return true;
  if (/^https:\/\/charliedontcode\.github\.io$/.test(origin)) return true;
  if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.discordsays\.com$/.test(origin)) return true;
  return false;
}

function corsHeadersFor(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return {};
  if (!isAllowedOrigin(origin, env)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/* -------------------------------------------------------------- Discord REST */

function discordApiBase(env) {
  return String((env && env.DISCORD_API_BASE) || "https://discord.com/api/v10").replace(/\/+$/, "");
}

async function discordFetch(env, path, { method = "GET", auth = "bot", token = null, body, headers = {} } = {}) {
  const h = new Headers(headers);
  const credential = token || (auth === "bot" ? env.DISCORD_BOT_TOKEN : null);
  if (credential) h.set("Authorization", auth === "bot" ? `Bot ${credential}` : `Bearer ${credential}`);
  let payload = body;
  if (body !== undefined && body !== null && !(body instanceof FormData) && typeof body !== "string") {
    if (!h.has("Content-Type")) h.set("Content-Type", "application/json");
    payload = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`${discordApiBase(env)}${path}`, { method, headers: h, body: payload });
  } catch (err) {
    throw new DiscordPostError(0, `Could not reach Discord: ${err && err.message ? err.message : err}`);
  }
  const text = await response.text().catch(() => "");
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 300) };
    }
  }
  return { ok: response.ok, status: response.status, data };
}

function avatarUrlFor(user, env) {
  if (!user || !user.id) return null;
  const base = String((env && env.DISCORD_CDN_BASE) || "https://cdn.discordapp.com").replace(/\/+$/, "");
  if (user.avatar) {
    const ext = String(user.avatar).startsWith("a_") ? "gif" : "png";
    return `${base}/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  let index = 0;
  try {
    index = Number((BigInt(String(user.id)) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `${base}/embed/avatars/${index}.png`;
}

async function verifyUserToken(env, request) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(header.trim());
  if (!match) return { ok: false, status: 401, error: "Sign in with Discord first." };
  const token = match[1];
  const res = await discordFetch(env, "/users/@me", { auth: "user", token });
  if (!res.ok || !res.data || !res.data.id) {
    return { ok: false, status: 401, error: "Discord sign-in has expired. Reopen Absolverdle and try again." };
  }
  const u = res.data;
  return {
    ok: true,
    token,
    user: {
      id: String(u.id),
      username: String(u.username || "Player"),
      displayName: String(u.global_name || u.username || "Player").trim().slice(0, 80) || "Player",
      avatarUrl: avatarUrlFor(u, env),
    },
  };
}

async function isGuildMember(env, userToken, guildId) {
  const target = String(guildId);
  let after = null;
  for (let page = 0; page < 10; page += 1) {
    const query = `limit=200${after ? `&after=${encodeURIComponent(after)}` : ""}`;
    const res = await discordFetch(env, `/users/@me/guilds?${query}`, { auth: "user", token: userToken });
    if (!res.ok || !Array.isArray(res.data)) {
      throw new HttpError(
        502,
        "Discord couldn't verify your server membership. Reopen Absolverdle and try again.",
        "membership_check_failed"
      );
    }
    if (res.data.some((g) => g && String(g.id) === target)) return true;
    if (res.data.length < 200) return false;
    const last = res.data[res.data.length - 1];
    if (!last || !last.id || String(last.id) === String(after || "")) return false;
    after = String(last.id);
  }
  return false;
}

/* ---------------------------------------------------------------- data access */

async function loadGuild(env, guildId) {
  return env.DB.prepare("SELECT * FROM guild_settings WHERE guild_id = ?").bind(guildId).first();
}

async function loadAutoShare(env, guildId, userId) {
  const row = await env.DB.prepare("SELECT auto_share FROM user_prefs WHERE guild_id = ? AND user_id = ?")
    .bind(guildId, userId)
    .first();
  return Boolean(row && Number(row.auto_share) === 1);
}

async function computeGuildStreak(env, guildId, length, todayPuzzleNo) {
  const res = await env.DB.prepare(
    "SELECT DISTINCT puzzle_no FROM results WHERE guild_id = ? AND length = ? AND won = 1 AND puzzle_no <= ? ORDER BY puzzle_no DESC"
  )
    .bind(guildId, length, todayPuzzleNo)
    .all();
  const won = new Set((res.results || []).map((r) => Number(r.puzzle_no)));
  let cursor = won.has(todayPuzzleNo) ? todayPuzzleNo : todayPuzzleNo - 1;
  let streak = 0;
  while (cursor > 0 && won.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

function safeJsonArray(text) {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/* ----------------------------------------------------------- message payload */

function playNowUrl(env) {
  const id = normalizeSnowflake(env && env.DISCORD_CLIENT_ID);
  if (id) return `https://discord.com/activities/${id}`;
  return String((env && env.ACTIVITY_URL) || "https://charliedontcode.github.io/Absolverdle/");
}

function scoreLabelFor(row) {
  return Number(row.won) === 1 ? `${Number(row.guesses_used)}/6` : "X/6";
}

function buildBotMessagePayload({ players, puzzleNo, length, dateLabel, streak, env }) {
  const list = (Array.isArray(players) ? players : []).filter(Boolean);
  const heading = `**Absolverdle No. ${puzzleNo} · ${length} letters**`;
  const lines = [heading];
  if (streak > 1) {
    lines.push(`🔥 Your server is on a ${streak} day streak! Here are the results for ${dateLabel}:`);
  } else if (list.length === 1) {
    lines.push(`Here is the result for ${dateLabel}:`);
  } else {
    lines.push(`Here are the results for ${dateLabel}:`);
  }
  const shown = list.slice(0, MAX_LISTED_PLAYERS);
  for (const row of shown) {
    const mention = `<@${row.user_id}>`;
    lines.push(`${Number(row.won) === 1 ? "🥳 " : ""}${scoreLabelFor(row)}: ${mention}`);
  }
  if (list.length > shown.length) lines.push(`…and ${list.length - shown.length} more player${list.length - shown.length === 1 ? "" : "s"}`);
  let content = lines.join("\n");
  if (content.length > 1950) content = `${content.slice(0, 1947)}…`;

  const mentionIds = [...new Set(list.map((r) => String(r.user_id)).filter((id) => /^\d{5,25}$/.test(id)))];
  return {
    content,
    embeds: [
      {
        image: { url: "attachment://absolverdle-result.png" },
        color: list.some((r) => Number(r.won) === 1) ? 0x6aaa64 : 0x3a3a3c,
      },
    ],
    components: [
      {
        type: 1,
        components: [{ type: 2, style: 5, label: "Play now!", url: playNowUrl(env) }],
      },
    ],
    allowed_mentions: { parse: [], users: mentionIds },
    attachments: [{ id: 0, filename: "absolverdle-result.png", description: "Absolverdle group results image" }],
  };
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function decodeBase64Bytes(value) {
  const clean = String(value || "")
    .replace(/^data:image\/png;base64,/i, "")
    .replace(/\s+/g, "");
  if (!clean || clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  try {
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function decodeCardPng(body) {
  const bytes = decodeBase64Bytes(body && body.card_png_base64);
  if (!bytes || bytes.length < 64 || bytes.length > MAX_CARD_BYTES) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  return bytes;
}

function buildMessageForm(payload, png) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  form.append("files[0]", new Blob([png], { type: "image/png" }), "absolverdle-result.png");
  return form;
}

function fallbackPayloadWithoutComponents(payload) {
  const fallback = { ...payload };
  const url =
    payload.components &&
    payload.components[0] &&
    payload.components[0].components &&
    payload.components[0].components[0] &&
    payload.components[0].components[0].url;
  delete fallback.components;
  if (url) fallback.content = `${payload.content}\n\n▶ **[Play now!](${url})**`.slice(0, 2000);
  return fallback;
}

function discordErrorFrom(res, fallback) {
  const data = res && res.data;
  const detail = data && (data.message || data.error) ? String(data.message || data.error) : `HTTP ${res ? res.status : "?"}`;
  return new DiscordPostError(res ? res.status : 0, detail || fallback);
}

async function sendOrEditMessage(env, { method, channelId, messageId = null, payload, png }) {
  const path =
    method === "PATCH"
      ? `/channels/${channelId}/messages/${messageId}`
      : `/channels/${channelId}/messages`;
  let res = await discordFetch(env, path, { method, auth: "bot", body: buildMessageForm(payload, png) });
  // Some API variants reject components on non-webhook messages; retry once as a plain link.
  if (!res.ok && res.status === 400 && Array.isArray(payload.components) && payload.components.length) {
    const fallback = fallbackPayloadWithoutComponents(payload);
    res = await discordFetch(env, path, { method, auth: "bot", body: buildMessageForm(fallback, png) });
  }
  return res;
}

function isUnknownMessage(res) {
  if (!res) return false;
  if (res.status === 404) return true;
  return Boolean(res.data && Number(res.data.code) === 10008);
}

/**
 * Store one player's validated Daily result and post/edit the single shared
 * group message for that server + puzzle + word length.
 */
async function shareResultToDiscord(env, { guild, user, today, length, validated, difficulty, hintLevel, gaveUp, now, cardPng, cardWidth, cardHeight }) {
  const nowIso = now.toISOString();
  await env.DB.prepare(
    `INSERT INTO results
       (guild_id, user_id, display_name, avatar_url, puzzle_no, length, puzzle_date, rows_json, guesses_json,
        won, guesses_used, difficulty, hint_level, gave_up, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id, puzzle_no, length) DO UPDATE SET
       display_name = excluded.display_name,
       avatar_url = excluded.avatar_url,
       puzzle_date = excluded.puzzle_date,
       rows_json = excluded.rows_json,
       guesses_json = excluded.guesses_json,
       won = excluded.won,
       guesses_used = excluded.guesses_used,
       difficulty = excluded.difficulty,
       hint_level = excluded.hint_level,
       gave_up = excluded.gave_up,
       updated_at = excluded.updated_at`
  )
    .bind(
      guild.guild_id,
      user.id,
      user.displayName,
      user.avatarUrl,
      today.puzzleNo,
      length,
      today.date,
      JSON.stringify(validated.rows),
      JSON.stringify(validated.guesses),
      validated.won ? 1 : 0,
      validated.guessesUsed,
      difficulty,
      hintLevel,
      gaveUp ? 1 : 0,
      nowIso,
      nowIso
    )
    .run();

  const allRes = await env.DB.prepare(
    `SELECT * FROM results WHERE guild_id = ? AND puzzle_no = ? AND length = ?
     ORDER BY won DESC, guesses_used ASC, updated_at ASC, user_id ASC`
  )
    .bind(guild.guild_id, today.puzzleNo, length)
    .all();
  const players = allRes.results || [];
  if (!players.length) throw new Error("No results were stored for this round.");

  const streak = await computeGuildStreak(env, guild.guild_id, length, today.puzzleNo);
  const payload = buildBotMessagePayload({
    players,
    puzzleNo: today.puzzleNo,
    length,
    dateLabel: formatDateLabel(today.date),
    streak,
    env,
  });

  const existing = await env.DB.prepare("SELECT * FROM messages WHERE guild_id = ? AND puzzle_no = ? AND length = ?")
    .bind(guild.guild_id, today.puzzleNo, length)
    .first();

  let messageId = null;
  let edited = false;
  if (existing && String(existing.channel_id) === String(guild.channel_id)) {
    const res = await sendOrEditMessage(env, {
      method: "PATCH",
      channelId: guild.channel_id,
      messageId: existing.message_id,
      payload,
      png: cardPng,
    });
    if (res.ok && res.data && res.data.id) {
      messageId = String(res.data.id);
      edited = true;
    } else if (!isUnknownMessage(res)) {
      throw discordErrorFrom(res, "Could not update the results message.");
    } else {
      messageId = null;
    }
  } else if (existing) {
    // The admin moved the results channel. Remove the stale message best-effort.
    try {
      await discordFetch(env, `/channels/${existing.channel_id}/messages/${existing.message_id}`, { method: "DELETE", auth: "bot" });
    } catch {
      /* deleting the old message is best-effort; a missing message must not block sharing */
    }
  }

  if (!messageId) {
    const res = await sendOrEditMessage(env, {
      method: "POST",
      channelId: guild.channel_id,
      payload,
      png: cardPng,
    });
    if (!res.ok || !res.data || !res.data.id) throw discordErrorFrom(res, "Could not post the results message.");
    messageId = String(res.data.id);
    edited = false;
  }

  await env.DB.prepare(
    `INSERT INTO messages (guild_id, puzzle_no, length, channel_id, message_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, puzzle_no, length) DO UPDATE SET
       channel_id = excluded.channel_id,
       message_id = excluded.message_id,
       updated_at = excluded.updated_at`
  )
    .bind(guild.guild_id, today.puzzleNo, length, guild.channel_id, messageId, nowIso)
    .run();

  return {
    messageId,
    edited,
    playersCount: players.length,
    streak,
    won: validated.won,
    guessesUsed: validated.guessesUsed,
    scoreLabel: validated.won ? `${validated.guessesUsed}/6` : "X/6",
    cardWidth,
    cardHeight,
  };
}

/* ------------------------------------------------------------- HTTP API routes */

async function readJsonBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "Request body is too large.", "too_large");
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value;
  } catch {
    throw new HttpError(400, "Body must be a JSON object.", "bad_json");
  }
}

async function apiGuildStatus(request, env, url) {
  const guildId = normalizeSnowflake(url.searchParams.get("guild_id"));
  if (!guildId) throw new HttpError(400, "Missing or invalid guild_id.", "bad_request");
  const auth = await verifyUserToken(env, request);
  if (!auth.ok) throw new HttpError(auth.status, auth.error, "unauthorized");
  if (!(await isGuildMember(env, auth.token, guildId))) {
    throw new HttpError(403, "You are not a member of that Discord server.", "not_in_guild");
  }
  const lengthParam = Number(url.searchParams.get("length"));
  const length = SUPPORTED_LENGTHS.includes(lengthParam) ? lengthParam : null;
  const row = await loadGuild(env, guildId);
  const configured = Boolean(row && Number(row.enabled) === 1 && row.channel_id);
  const pref = await loadAutoShare(env, guildId, auth.user.id);
  const today = todayInfo(dailyStart(env), new Date());
  const countRes = await env.DB.prepare(
    "SELECT length, COUNT(*) AS count FROM results WHERE guild_id = ? AND puzzle_no = ? GROUP BY length"
  )
    .bind(guildId, today.puzzleNo)
    .all();
  const counts = { "5": 0, "6": 0 };
  for (const r of countRes.results || []) {
    if (r.length === 5 || r.length === 6) counts[String(r.length)] = Number(r.count) || 0;
  }
  let players = [];
  if (length) {
    const listRes = await env.DB.prepare(
      "SELECT user_id, display_name, avatar_url, rows_json, won, guesses_used, length " +
        "FROM results WHERE guild_id = ? AND puzzle_no = ? AND length = ? " +
        "ORDER BY won DESC, guesses_used ASC, updated_at ASC, user_id ASC LIMIT 20"
    )
      .bind(guildId, today.puzzleNo, length)
      .all();
    players = (listRes.results || []).map((r) => ({
      user_id: r.user_id,
      name: r.display_name || "Player",
      avatar_url: r.avatar_url || null,
      rows: safeJsonArray(r.rows_json),
      won: Number(r.won) === 1,
      guesses_used: Number(r.guesses_used) || 0,
      length: Number(r.length) === 6 ? 6 : 5,
    }));
  }
  return json({
    ok: true,
    guild_id: guildId,
    in_guild: true,
    configured,
    channel_id: configured ? row.channel_id : null,
    channel_name: configured ? row.channel_name || null : null,
    auto_share: pref,
    length,
    players,
    today: { puzzle_no: today.puzzleNo, date: today.date, counts },
  });
}

async function apiPrefs(request, env) {
  const body = await readJsonBody(request);
  const guildId = normalizeSnowflake(body.guild_id);
  if (!guildId) throw new HttpError(400, "Missing or invalid guild_id.", "bad_request");
  const auth = await verifyUserToken(env, request);
  if (!auth.ok) throw new HttpError(auth.status, auth.error, "unauthorized");
  if (!(await isGuildMember(env, auth.token, guildId))) {
    throw new HttpError(403, "You are not a member of that Discord server.", "not_in_guild");
  }
  const autoShare = Boolean(body.auto_share);
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO user_prefs (guild_id, user_id, auto_share, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET auto_share = excluded.auto_share, updated_at = excluded.updated_at`
  )
    .bind(guildId, auth.user.id, autoShare ? 1 : 0, nowIso)
    .run();
  const row = await loadGuild(env, guildId);
  return json({
    ok: true,
    guild_id: guildId,
    auto_share: autoShare,
    configured: Boolean(row && Number(row.enabled) === 1 && row.channel_id),
    channel_id: row && Number(row.enabled) === 1 ? row.channel_id : null,
    channel_name: row && Number(row.enabled) === 1 ? row.channel_name || null : null,
  });
}

async function apiResult(request, env) {
  const body = await readJsonBody(request);
  const guildId = normalizeSnowflake(body.guild_id);
  if (!guildId) throw new HttpError(400, "Missing or invalid guild_id.", "bad_request");
  const auth = await verifyUserToken(env, request);
  if (!auth.ok) throw new HttpError(auth.status, auth.error, "unauthorized");
  if (!(await isGuildMember(env, auth.token, guildId))) {
    throw new HttpError(403, "You are not a member of that Discord server.", "not_in_guild");
  }
  const guild = await loadGuild(env, guildId);
  if (!guild || Number(guild.enabled) !== 1 || !guild.channel_id) {
    throw new HttpError(
      409,
      "Result sharing isn't set up for this server yet. Ask a server admin to run /absolverdle channel #results in Discord.",
      "not_configured"
    );
  }

  const length = Number(body.length);
  if (!SUPPORTED_LENGTHS.includes(length)) throw new HttpError(400, "Word length must be 5 or 6.", "bad_length");
  const today = todayInfo(dailyStart(env), new Date());
  const puzzleNo = Number(body.puzzle_no);
  if (!Number.isInteger(puzzleNo) || puzzleNo !== today.puzzleNo) {
    throw new HttpError(400, "Only today's Daily puzzle can be shared to your server.", "puzzle_mismatch");
  }
  const answer = dailyEntry(length, today.puzzleNo);
  const validated = validateDailyResult(
    { guesses: body.guesses, gaveUp: Boolean(body.gave_up) },
    { length, puzzleNo: today.puzzleNo, answer: answer.word, gaveUp: Boolean(body.gave_up) }
  );
  if (!validated.ok) throw new HttpError(400, validated.error || "That result could not be validated.", "invalid_guesses");

  const difficulty = body.difficulty === "hard" ? "hard" : "normal";
  const hintLevel = Math.max(0, Math.min(2, Math.floor(Number(body.hint_level) || 0)));
  const cardPng = decodeCardPng(body);
  if (!cardPng) {
    throw new HttpError(400, "The result card image is missing or invalid. Reload Absolverdle and try again.", "invalid_card");
  }
  const cardWidth = Math.max(0, Math.floor(Number(body.card_width) || 0)) || null;
  const cardHeight = Math.max(0, Math.floor(Number(body.card_height) || 0)) || null;
  let share;
  try {
    share = await shareResultToDiscord(env, {
      guild,
      user: auth.user,
      today,
      length,
      validated,
      difficulty,
      hintLevel,
      gaveUp: Boolean(body.gave_up),
      now: new Date(),
      cardPng,
      cardWidth,
      cardHeight,
    });
  } catch (err) {
    if (err instanceof DiscordPostError) {
      throw new HttpError(
        502,
        `Discord couldn't post to #${guild.channel_name || "results"}. Ask a server admin to check the bot's Send Messages, Embed Links and Attach Files permissions for that channel.`,
        "discord_error",
        { detail: err.detail, discord_status: err.status }
      );
    }
    throw err;
  }

  return json({
    ok: true,
    shared: true,
    guild_id: guildId,
    channel_id: guild.channel_id,
    channel_name: guild.channel_name || null,
    message_id: share.messageId,
    edited: share.edited,
    puzzle_no: today.puzzleNo,
    length,
    won: share.won,
    guesses_used: share.guessesUsed,
    score_label: share.scoreLabel,
    players_count: share.playersCount,
    streak: share.streak,
  });
}

/* ----------------------------------------------------------- HTTP interactions */

function hexToBytes(hex) {
  const clean = String(hex || "").trim().replace(/^0x/i, "");
  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2 !== 0) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function verifyDiscordSignature(request, rawBody, publicKeyHex) {
  const signature = (request.headers.get("X-Signature-Ed25519") || "").trim();
  const timestamp = (request.headers.get("X-Signature-Timestamp") || "").trim();
  if (!/^[0-9a-f]{128}$/i.test(signature) || !timestamp) return false;
  const publicKey = hexToBytes(publicKeyHex);
  const sig = hexToBytes(signature);
  if (!publicKey || !sig) return false;
  try {
    return await verifyAsync(sig, new TextEncoder().encode(timestamp + rawBody), publicKey);
  } catch {
    return false;
  }
}

function ephemeral(content) {
  return {
    type: 4,
    data: { content: String(content).slice(0, 1900), flags: EPHEMERAL, allowed_mentions: { parse: [] } },
  };
}

function commandHasAdmin(payload) {
  try {
    const raw = payload && payload.member && payload.member.permissions;
    if (raw === undefined || raw === null) return false;
    return (BigInt(raw) & MANAGE_GUILD_BIT) === MANAGE_GUILD_BIT;
  } catch {
    return false;
  }
}

function subcommandOf(data) {
  const options = Array.isArray(data && data.options) ? data.options : [];
  const sub = options.find((o) => o && o.type === 1) || options[0];
  return {
    name: String((sub && sub.name) || ""),
    options: Array.isArray(sub && sub.options) ? sub.options : [],
  };
}

async function handleChannelCommand(env, payload, sub) {
  const guildId = normalizeSnowflake(payload.guild_id);
  const channelId = normalizeSnowflake((sub.options.find((o) => o.name === "channel") || {}).value);
  if (!channelId) return ephemeral("Pick a text channel: `/absolverdle channel #results`.");
  const res = await discordFetch(env, `/channels/${channelId}`, { auth: "bot" });
  if (!res.ok || !res.data) {
    return ephemeral("I can't access that channel. Make sure Absolverdle is installed in this server and try again.");
  }
  const channel = res.data;
  if (String(channel.guild_id || "") !== guildId) {
    return ephemeral("Pick a channel from **this** server — results are only shared inside the server that configured them.");
  }
  if (![0, 5].includes(Number(channel.type))) {
    return ephemeral("Pick a regular text or announcement channel for Absolverdle results.");
  }
  const nowIso = new Date().toISOString();
  const actor = payload.member && payload.member.user ? String(payload.member.user.id) : null;
  await env.DB.prepare(
    `INSERT INTO guild_settings (guild_id, channel_id, channel_name, enabled, configured_by, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?)
     ON CONFLICT(guild_id) DO UPDATE SET
       channel_id = excluded.channel_id,
       channel_name = excluded.channel_name,
       enabled = 1,
       configured_by = excluded.configured_by,
       updated_at = excluded.updated_at`
  )
    .bind(guildId, channelId, String(channel.name || "results").slice(0, 100), actor, nowIso, nowIso)
    .run();
  return ephemeral(
    `✅ Absolverdle Daily results will be shared in <#${channelId}>.\nPlayers choose in the Activity whether to share each result — or turn on auto-share for themselves. Nothing is posted until a player shares.`
  );
}

async function handleDisableCommand(env, payload) {
  const guildId = normalizeSnowflake(payload.guild_id);
  const row = await loadGuild(env, guildId);
  if (!row) return ephemeral("Absolverdle isn't configured for this server yet. Run `/absolverdle channel #results` first.");
  await env.DB.prepare("UPDATE guild_settings SET enabled = 0, updated_at = ? WHERE guild_id = ?")
    .bind(new Date().toISOString(), guildId)
    .run();
  return ephemeral("✅ Result sharing is disabled for this server. Existing data is kept; run `/absolverdle data-delete` to remove it, or `/absolverdle channel #results` to turn sharing back on.");
}

async function handleStatusCommand(env, payload) {
  const guildId = normalizeSnowflake(payload.guild_id);
  const row = await loadGuild(env, guildId);
  const today = todayInfo(dailyStart(env), new Date());
  const countRes = await env.DB.prepare(
    "SELECT length, COUNT(*) AS count FROM results WHERE guild_id = ? AND puzzle_no = ? GROUP BY length"
  )
    .bind(guildId, today.puzzleNo)
    .all();
  const counts = { "5": 0, "6": 0 };
  for (const r of countRes.results || []) counts[String(r.length)] = Number(r.count) || 0;
  const configured = Boolean(row && Number(row.enabled) === 1 && row.channel_id);
  const channelLine = configured
    ? `Results channel: <#${row.channel_id}>`
    : row
      ? "Sharing is currently **disabled**."
      : "Sharing is **not set up** yet.";
  const hint = configured
    ? "Players choose in the Activity to share (or opt into auto-share)."
    : "A server admin can run `/absolverdle channel #results` to set it up.";
  return ephemeral(
    `**Absolverdle · this server**\n${channelLine}\nToday (Daily #${today.puzzleNo} · ${formatDateLabel(today.date)}): ${counts["5"]} shared for 5 letters, ${counts["6"]} shared for 6 letters.\n${hint}`
  );
}

async function handleDataDeleteCommand(env, payload) {
  const guildId = normalizeSnowflake(payload.guild_id);
  const messages = await env.DB.prepare("SELECT channel_id, message_id FROM messages WHERE guild_id = ?")
    .bind(guildId)
    .all();
  let removedMessages = 0;
  await Promise.all(
    (messages.results || []).slice(0, 25).map(async (m) => {
      try {
        const res = await discordFetch(env, `/channels/${m.channel_id}/messages/${m.message_id}`, { method: "DELETE", auth: "bot" });
        if (res.ok || res.status === 404) removedMessages += 1;
      } catch {
        /* best-effort cleanup of posted messages */
      }
    })
  );
  for (const table of ["results", "user_prefs", "messages", "guild_settings"]) {
    await env.DB.prepare(`DELETE FROM ${table} WHERE guild_id = ?`).bind(guildId).run();
  }
  return ephemeral(
    `🧹 Deleted this server's Absolverdle data (stored results, sharing preferences, message links and channel setup).${(messages.results || []).length ? " Any posted result messages were removed where Discord allowed." : ""} The bot is still installed — you can remove it in Server Settings → Integrations if you no longer want it.`
  );
}

async function handleApplicationCommand(env, payload) {
  const data = payload.data || {};
  if (String(data.name || "") !== "absolverdle") return ephemeral("Unknown Absolverdle command.");
  const guildId = normalizeSnowflake(payload.guild_id);
  if (!guildId) return ephemeral("Use `/absolverdle` inside a Discord server. Results are shared only in the server that set up its own results channel.");
  const sub = subcommandOf(data);
  switch (sub.name) {
    case "status":
      return handleStatusCommand(env, payload);
    case "channel":
      if (!commandHasAdmin(payload)) return ephemeral("You need the **Manage Server** permission to choose the results channel.");
      return handleChannelCommand(env, payload, sub);
    case "disable":
      if (!commandHasAdmin(payload)) return ephemeral("You need the **Manage Server** permission to disable result sharing.");
      return handleDisableCommand(env, payload);
    case "data-delete":
      if (!commandHasAdmin(payload)) return ephemeral("You need the **Manage Server** permission to delete this server's Absolverdle data.");
      return handleDataDeleteCommand(env, payload);
    default:
      return ephemeral("Unknown subcommand. Try `/absolverdle status` or ask an admin to run `/absolverdle channel #results`.");
  }
}

async function handleInteraction(request, env) {
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) return json({ error: "Request body is too large." }, 413);
  const valid = await verifyDiscordSignature(request, rawBody, env.DISCORD_PUBLIC_KEY);
  if (!valid) return json({ error: "Invalid request signature." }, 401);
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (!payload || typeof payload !== "object") return json({ error: "Invalid interaction." }, 400);
  if (payload.type === 1) return json({ type: 1 });
  if (payload.type === 2) {
    try {
      const response = await handleApplicationCommand(env, payload);
      return json(response);
    } catch (err) {
      console.error("Interaction handling failed:", err);
      return json(ephemeral("Something went wrong while handling that command. Try again in a moment."));
    }
  }
  return json(ephemeral("Unsupported interaction type."));
}

/* ------------------------------------------------------------- worker entry */

async function handleFetch(request, env) {
  const url = new URL(request.url);
  let path = url.pathname.replace(/\/+$/, "") || "/";
  // Discord's Activity proxy forwards URL-mapped traffic (the /bot prefix)
  // to this Worker; accept it whether the proxy strips or keeps the prefix.
  if (path === "/bot") path = "/";
  else if (path.startsWith("/bot/")) path = path.slice(4);
  if (request.method === "OPTIONS") {
    const cors = corsHeadersFor(request, env);
    if (!cors) return json({ ok: false, error: "Origin not allowed.", code: "origin_not_allowed" }, 403);
    return new Response(null, { status: 204, headers: cors });
  }
  if (path === "/health" && request.method === "GET") {
    return json({ ok: true, service: "absolverdle-bot", version: 1, words: { "5": wordCount(5), "6": wordCount(6) } });
  }
  if (path === "/interactions" && request.method === "POST") {
    return handleInteraction(request, env);
  }
  const apiRoute =
    (path === "/api/guild/status" && request.method === "GET") ||
    (path === "/api/prefs" && request.method === "POST") ||
    (path === "/api/result" && request.method === "POST");
  if (apiRoute) {
    const cors = corsHeadersFor(request, env);
    if (!cors) return json({ ok: false, error: "Origin not allowed.", code: "origin_not_allowed" }, 403);
    try {
      let response;
      if (path === "/api/guild/status") response = await apiGuildStatus(request, env, url);
      else if (path === "/api/prefs") response = await apiPrefs(request, env);
      else response = await apiResult(request, env);
      const headers = new Headers(response.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      return new Response(response.body, { status: response.status, headers });
    } catch (err) {
      if (err instanceof HttpError) {
        const extra = err.extra || {};
        return json({ ok: false, error: err.message, code: err.code, ...extra }, err.status, cors);
      }
      console.error("API request failed:", err);
      return json({ ok: false, error: "Unexpected server error. Try again in a moment.", code: "server_error" }, 500, cors);
    }
  }
  return json({ ok: false, error: "Not found.", code: "not_found" }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await handleFetch(request, env);
    } catch (err) {
      console.error("Unhandled worker error:", err);
      return json({ ok: false, error: "Unexpected server error.", code: "server_error" }, 500);
    }
  },

  /** Daily cleanup of old per-server records (keeps D1 small). */
  async scheduled(event, env) {
    const now = event && event.scheduledTime ? new Date(event.scheduledTime) : new Date();
    const cutoff = new Date(now.getTime() - 365 * 86400000).toISOString();
    await env.DB.prepare("DELETE FROM results WHERE created_at < ?").bind(cutoff).run();
    await env.DB.prepare("DELETE FROM messages WHERE updated_at < ?").bind(cutoff).run();
    await env.DB.prepare("DELETE FROM user_prefs WHERE updated_at < ?").bind(cutoff).run();
  },
};

export {
  buildBotMessagePayload,
  isAllowedOrigin,
  verifyDiscordSignature,
  fallbackPayloadWithoutComponents,
  handleFetch,
};
