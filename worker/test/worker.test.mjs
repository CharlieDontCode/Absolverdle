/* Absolverdle bot Worker tests.
 *
 * Runs with the built-in Node test runner and Node 22's node:sqlite (no npm
 * install needed):
 *   node --test worker/test/worker.test.mjs
 *
 * A tiny local HTTP server mimics the Discord REST API, and an in-memory D1
 * adapter wraps node:sqlite with the migration.
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import worker, {
  buildBotMessagePayload,
  fallbackPayloadWithoutComponents,
  isAllowedOrigin,
  verifyDiscordSignature,
  handleFetch,
} from "../src/worker.js";
import { renderResultCard, cardDimensions, encodePng } from "../src/card.js";
import {
  DAILY_START_DATE,
  dailyEntry,
  scoreGuess,
  todayInfo,
  validateDailyResult,
  SUPPORTED_LENGTHS,
  MAX_GUESSES,
} from "../src/words.js";
import { getPublicKeyAsync, signAsync, utils as edUtils } from "../vendor/noble-ed25519.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const MIGRATION = readFileSync(path.join(ROOT, "worker", "migrations", "0001_init.sql"), "utf8");
const BOT_TOKEN = "test-bot-token";
const MOCK_AVATAR_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const CLIENT_ID = "1586276836936261735";

/* --------------------------------------------------------------- D1 adapter */

function d1FromSqlite(sqlite) {
  return {
    prepare(sql) {
      let args = [];
      const api = {
        bind(...next) {
          args = next;
          return api;
        },
        async first() {
          const stmt = sqlite.prepare(sql);
          const row = stmt.get(...args);
          return row === undefined ? null : row;
        },
        async all() {
          const stmt = sqlite.prepare(sql);
          return { success: true, results: stmt.all(...args), meta: {} };
        },
        async run() {
          const stmt = sqlite.prepare(sql);
          const info = stmt.run(...args);
          return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
        },
      };
      return api;
    },
  };
}

function makeDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(MIGRATION);
  return { sqlite, DB: d1FromSqlite(sqlite) };
}

/* ---------------------------------------------------------- Discord mock API */

function parseMultipartPayload(raw, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) return null;
  const boundary = `--${match[1] || match[2]}`;
  const parts = raw.split(boundary).slice(1, -1);
  let payload = null;
  for (const part of parts) {
    const sep = part.indexOf("\r\n\r\n");
    if (sep < 0) continue;
    const headers = part.slice(0, sep);
    const body = part.slice(sep + 4).replace(/\r\n$/, "");
    if (/name="payload_json"/i.test(headers)) {
      payload = JSON.parse(body);
    }
  }
  return payload;
}

async function createDiscordMock() {
  const state = {
    requests: [],
    messages: new Map(),
    nextId: 9000,
    channels: new Map([
      ["333333333333333333", { id: "333333333333333333", guild_id: "111111111111111111", name: "wordle-results", type: 0 }],
      ["444444444444444444", { id: "444444444444444444", guild_id: "111111111111111111", name: "results-2", type: 0 }],
      ["555555555555555555", { id: "555555555555555555", guild_id: "222222222222222222", name: "results", type: 0 }],
      ["666666666666666666", { id: "666666666666666666", guild_id: "111111111111111111", name: "voice", type: 2 }],
    ]),
    failPostStatus: null,
    failPostOnce: false,
    users: new Map([
      ["user-token-1", { id: "100000000000000001", username: "alpha", global_name: "Alpha", avatar: "a_1234567890abcdef" }],
      ["user-token-2", { id: "100000000000000002", username: "bravo", global_name: "Bravo", avatar: null }],
      ["user-token-outsider", { id: "100000000000000003", username: "outsider", global_name: "Outsider", avatar: null }],
    ]),
    memberships: new Map([
      ["user-token-1:111111111111111111", true],
      ["user-token-1:222222222222222222", true],
      ["user-token-2:111111111111111111", true],
      ["user-token-2:222222222222222222", true],
      ["user-token-outsider:111111111111111111", false],
    ]),
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      const url = new URL(req.url, "http://localhost");
      const contentType = req.headers["content-type"] || "";
      let payload = null;
      if (raw.length && contentType.includes("application/json")) {
        try { payload = JSON.parse(raw.toString("utf8")); } catch { payload = null; }
      } else if (raw.length && contentType.includes("multipart/form-data")) {
        payload = parseMultipartPayload(raw.toString("utf8"), contentType);
      }
      const record = {
        method: req.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        headers: req.headers,
        payload,
        rawBytes: raw.length,
      };
      state.requests.push(record);
      const send = (status, body) => {
        res.statusCode = status;
        if (body === undefined) { res.end(); return; }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(body));
      };
      if (url.pathname.startsWith("/cdn/")) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "image/png");
        res.end(MOCK_AVATAR_PNG);
        return;
      }
      const auth = String(req.headers.authorization || "");
      const channelMessages = /^\/api\/v10\/channels\/([^/]+)\/messages(?:\/([^/]+))?$/.exec(url.pathname);
      const userMe = /^\/api\/v10\/users\/@me$/.exec(url.pathname);
      const guildList = /^\/api\/v10\/users\/@me\/guilds$/.exec(url.pathname);
      const channelInfo = /^\/api\/v10\/channels\/([^/]+)$/.exec(url.pathname);

      if (userMe) {
        const token = auth.replace(/^Bearer\s+/i, "");
        const user = state.users.get(token);
        if (!user) return send(401, { message: "401: Unauthorized", code: 0 });
        return send(200, user);
      }
      if (guildList) {
        const token = auth.replace(/^Bearer\s+/i, "");
        if (!state.users.has(token)) return send(401, { message: "401: Unauthorized", code: 0 });
        // Real Discord API: GET /users/@me/guilds returns the user's guild list
        // (supports limit/after pagination). There is no GET /users/@me/guilds/{id}.
        const all = [...state.memberships.entries()]
          .filter(([key, member]) => member && key.startsWith(`${token}:`))
          .map(([key]) => ({ id: key.slice(token.length + 1), name: "Guild" }))
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        const rawLimit = Number(url.searchParams.get("limit") || 200);
        const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.trunc(rawLimit))) : 200;
        const after = url.searchParams.get("after") || "";
        const start = after ? all.findIndex((g) => g.id > after) : 0;
        return send(200, start < 0 ? [] : all.slice(start, start + limit));
      }
      if (channelInfo) {
        if (auth !== `Bot ${BOT_TOKEN}`) return send(401, { message: "401: Unauthorized", code: 0 });
        const channel = state.channels.get(channelInfo[1]);
        if (!channel) return send(404, { message: "Unknown Channel", code: 10003 });
        return send(200, channel);
      }
      if (channelMessages) {
        if (auth !== `Bot ${BOT_TOKEN}`) return send(401, { message: "401: Unauthorized", code: 0 });
        const channelId = channelMessages[1];
        const messageId = channelMessages[2];
        const channel = state.channels.get(channelId);
        if (!channel) return send(404, { message: "Unknown Channel", code: 10003 });
        if (req.method === "POST") {
          if (state.failPostStatus) {
            const status = state.failPostStatus;
            if (state.failPostOnce) state.failPostStatus = null;
            return send(status, { message: "Missing Permissions", code: 50013 });
          }
          const id = String(state.nextId++);
          const message = { id, channel_id: channelId, payload, attachments: [] };
          state.messages.set(id, message);
          return send(200, { id, channel_id: channelId, content: payload && payload.content });
        }
        if (req.method === "PATCH") {
          if (!state.messages.has(messageId)) return send(404, { message: "Unknown Message", code: 10008 });
          const message = state.messages.get(messageId);
          message.payload = payload;
          message.edits = (message.edits || 0) + 1;
          return send(200, { id: messageId, channel_id: channelId, content: payload && payload.content });
        }
        if (req.method === "DELETE") {
          state.messages.delete(messageId);
          return send(204, undefined);
        }
      }
      return send(404, { message: "Not Found", path: url.pathname });
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  state.base = `http://127.0.0.1:${port}/api/v10`;
  state.close = () => new Promise((resolve) => server.close(resolve));
  return state;
}

async function makeEnv(discord) {
  const { sqlite, DB } = makeDb();
  return {
    sqlite,
    env: {
      DB,
      DISCORD_BOT_TOKEN: BOT_TOKEN,
      DISCORD_CLIENT_ID: CLIENT_ID,
      DAILY_START_DATE,
      ACTIVITY_URL: "https://charliedontcode.github.io/Absolverdle/",
      DISCORD_API_BASE: discord.base,
      DISCORD_CDN_BASE: discord.base.replace(/\/api\/v10$/, "") + "/cdn",
      ALLOWED_ORIGINS: "",
    },
  };
}

async function setup() {
  const discord = await createDiscordMock();
  const { env, sqlite } = await makeEnv(discord);
  return { discord, env, sqlite };
}

function jsonRequest(method, url, { body, token, origin = "https://charliedontcode.github.io", headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (body !== undefined) finalHeaders["Content-Type"] = "application/json";
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (origin) finalHeaders.Origin = origin;
  return new Request(url, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function call(env, method, url, opts = {}) {
  const res = await worker.fetch(jsonRequest(method, url, opts), env);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { res, data };
}

async function sendInteraction(env, payload, { privateKey, publicKey } = {}) {
  const raw = JSON.stringify(payload);
  const timestamp = "1766793600";
  const message = new TextEncoder().encode(timestamp + raw);
  const signature = Buffer.from(await signAsync(message, privateKey)).toString("hex");
  const res = await worker.fetch(
    new Request("https://bot.example/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature-Ed25519": signature,
        "X-Signature-Timestamp": timestamp,
      },
      body: raw,
    }),
    env
  );
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { res, data, publicKey };
}

function slashPayload(subcommand, options, { guildId = "111111111111111111", userId = "100000000000000001", permissions = "32" } = {}) {
  return {
    id: "interaction-1",
    type: 2,
    application_id: CLIENT_ID,
    token: "interaction-token",
    guild_id: guildId,
    member: { user: { id: userId, username: "alpha" }, permissions },
    data: {
      id: "cmd-1",
      name: "absolverdle",
      type: 1,
      options: subcommand
        ? [{ name: subcommand, type: 1, options: options || [] }]
        : (options || []),
    },
  };
}

/* ------------------------------------------------------------------ tests */

test("card renderer encodes valid PNGs with expected single and group dimensions", async () => {
  assert.deepEqual(cardDimensions(1), { width: 896, height: 864, logicalWidth: 448, logicalHeight: 432, count: 1 });
  assert.deepEqual(cardDimensions(3), { width: 2000, height: 864, logicalWidth: 1000, logicalHeight: 432, count: 3 });
  const single = await renderResultCard({
    title: "Absolverdle No. 26",
    length: 5,
    players: [{
      id: "1",
      name: "Alpha",
      rows: [["gray", "yellow", "gray", "gray", "green"]],
      won: true,
      guessesUsed: 1,
      streak: 4,
    }],
  });
  assert.equal(single.width, 896);
  assert.equal(single.height, 864);
  assert.ok(single.png.length > 5000, `single PNG too small: ${single.png.length}`);
  assert.deepEqual(Array.from(single.png.slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  // IHDR width/height big-endian at bytes 16..24.
  const view = new DataView(single.png.buffer, single.png.byteOffset, single.png.byteLength);
  assert.equal(view.getUint32(16), 896);
  assert.equal(view.getUint32(20), 864);

  const tiny = await encodePng(2, 2, new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]));
  assert.deepEqual(Array.from(tiny.slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);

  const group = await renderResultCard({
    title: "Absolverdle No. 26",
    length: 6,
    players: [
      { id: "1", name: "A very long display name that gets truncated", rows: Array.from({ length: 6 }, () => Array(6).fill("gray")), won: false, guessesUsed: 6 },
      { id: "2", name: "Bravo", rows: [Array(6).fill("green")], won: true, guessesUsed: 1 },
      { id: "3", name: "Charlie", rows: [Array(6).fill("yellow")], won: true, guessesUsed: 2 },
    ],
  });
  assert.equal(group.width, 2000);
  assert.equal(group.height, 864);
});

test("worker daily words and scoring match the static game engine", async () => {
  // Load the frontend word list and pure game engine without a browser.
  const src = readFileSync(path.join(ROOT, "static", "wordlists.js"), "utf8");
  const match = /export const WORDS = (\{.*\});/s.exec(src);
  assert.ok(match, "WORDS export not found");
  const frontend = JSON.parse(match[1]);
  const { GameStore, scoreGuess: frontendScore } = await import(pathToFileURL(path.join(ROOT, "static", "game.js")).href);
  const store = new GameStore({ words: frontend, dictionary: null, dailyStartDate: DAILY_START_DATE });
  for (const length of SUPPORTED_LENGTHS) {
    for (let n = 1; n <= 240; n += 1) {
      const server = dailyEntry(length, n);
      const client = store.dailyEntry(length, n);
      assert.equal(server.word, client.word, `daily answer mismatch ${length}/${n}`);
      assert.equal(server.category, client.category);
      assert.equal(server.description, client.description);
    }
  }
  // Duplicate-letter scoring must match on a mix of guesses.
  const cases = [["allee", "eagle"], ["sassy", "class"], ["mummy", "amuse"], ["crane", "crane"], ["zzzzz", "pizza"]];
  for (const [guess, answer] of cases) {
    assert.deepEqual(scoreGuess(guess, answer), frontendScore(guess, answer), `${guess} vs ${answer}`);
  }
});

test("dailyEntry and scoring helpers are internally consistent", () => {
  for (const length of SUPPORTED_LENGTHS) {
    const entry = dailyEntry(length, 26);
    assert.equal(entry.word.length, length);
    assert.ok(entry.category.length > 0);
    assert.ok(entry.description.length > 0);
  }
  const v = validateDailyResult({ guesses: ["zzzzz", "aaaaa"], gaveUp: true }, {
    length: 5,
    puzzleNo: 1,
    answer: dailyEntry(5, 1).word,
    gaveUp: true,
  });
  assert.equal(v.ok, true);
  assert.equal(v.won, false);
  assert.equal(v.guessesUsed, 2);
  assert.equal(v.rows.length, 2);
  assert.equal(v.rows[0].length, 5);
  const win = validateDailyResult({ guesses: [dailyEntry(5, 1).word] }, {
    length: 5,
    puzzleNo: 1,
    answer: dailyEntry(5, 1).word,
  });
  assert.equal(win.ok, true);
  assert.equal(win.won, true);
  assert.equal(win.guessesUsed, 1);
  assert.equal(validateDailyResult({ guesses: [] }, { length: 5, puzzleNo: 1, answer: "crane" }).ok, false);
  assert.equal(validateDailyResult({ guesses: Array(MAX_GUESSES + 1).fill("zzzzz") }, { length: 5, puzzleNo: 1, answer: "crane" }).ok, false);
});

test("health endpoint and origin policy", async () => {
  const { discord, env } = await setup();
  try {
    const health = await call(env, "GET", "https://bot.example/health", { origin: null });
    assert.equal(health.res.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.service, "absolverdle-bot");
    assert.equal(health.data.words["5"], 110);
    assert.equal(health.data.words["6"], 111);

    assert.equal(isAllowedOrigin("https://charliedontcode.github.io", env), true);
    assert.equal(isAllowedOrigin("http://localhost:3000", env), true);
    assert.equal(isAllowedOrigin("http://127.0.0.1:8080", env), true);
    assert.equal(isAllowedOrigin("https://abc123.discordsays.com", env), true);
    assert.equal(isAllowedOrigin("https://evil.example", env), false);

    const preflight = await worker.fetch(new Request("https://bot.example/api/result", {
      method: "OPTIONS",
      headers: { Origin: "https://charliedontcode.github.io", "Access-Control-Request-Method": "POST" },
    }), env);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://charliedontcode.github.io");

    // Discord's Activity proxy forwards through the /bot URL mapping (it may
    // strip the prefix or keep it; the Worker must accept both forms).
    const proxyHealth = await call(env, "GET", "https://bot.example/bot/health", { origin: null });
    assert.equal(proxyHealth.res.status, 200);
    assert.equal(proxyHealth.data.service, "absolverdle-bot");

    const proxyOrigin = "https://1586276836936261735.discordsays.com";
    const proxyPreflight = await worker.fetch(new Request("https://bot.example/bot/api/result", {
      method: "OPTIONS",
      headers: { Origin: proxyOrigin, "Access-Control-Request-Method": "POST" },
    }), env);
    assert.equal(proxyPreflight.status, 204);
    assert.equal(proxyPreflight.headers.get("Access-Control-Allow-Origin"), proxyOrigin);

    const proxyApi = await call(env, "GET", "https://bot.example/bot/api/guild/status?guild_id=111111111111111111", { origin: null });
    assert.equal(proxyApi.res.status, 401);

    const blocked = await call(env, "GET", "https://bot.example/api/guild/status?guild_id=111111111111111111", { origin: "https://evil.example" });
    assert.equal(blocked.res.status, 403);
    assert.equal(blocked.data.code, "origin_not_allowed");
  } finally {
    await discord.close();
  }
});

test("guild status, preferences, and result share flow are per guild and idempotent", async () => {
  const { discord, env, sqlite } = await setup();
  try {
    const today = todayInfo(DAILY_START_DATE, new Date());
    const answer5 = dailyEntry(5, today.puzzleNo).word;

    // Not configured yet -> 409 for results, status explains setup.
    const noAuth = await call(env, "GET", "https://bot.example/api/guild/status?guild_id=111111111111111111", { token: "bad-token" });
    assert.equal(noAuth.res.status, 401);
    const status0 = await call(env, "GET", "https://bot.example/api/guild/status?guild_id=111111111111111111", { token: "user-token-1" });
    assert.equal(status0.res.status, 200);
    assert.equal(status0.data.configured, false);
    assert.equal(status0.data.auto_share, false);
    assert.deepEqual(status0.data.today.counts, { 5: 0, 6: 0 });

    const outsider = await call(env, "GET", "https://bot.example/api/guild/status?guild_id=111111111111111111", { token: "user-token-outsider" });
    assert.equal(outsider.res.status, 403);
    assert.equal(outsider.data.code, "not_in_guild");

    const unconfigured = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: [answer5] },
    });
    assert.equal(unconfigured.res.status, 409);
    assert.equal(unconfigured.data.code, "not_configured");

    // Configure two separate servers with their own channels.
    sqlite.prepare("INSERT INTO guild_settings (guild_id, channel_id, channel_name, enabled, configured_by, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
      .run("111111111111111111", "333333333333333333", "wordle-results", "admin-1", new Date().toISOString(), new Date().toISOString());
    sqlite.prepare("INSERT INTO guild_settings (guild_id, channel_id, channel_name, enabled, configured_by, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
      .run("222222222222222222", "555555555555555555", "results", "admin-2", new Date().toISOString(), new Date().toISOString());

    // Opt in to auto-share only in 111111111111111111.
    const pref = await call(env, "POST", "https://bot.example/api/prefs", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", auto_share: true },
    });
    assert.equal(pref.res.status, 200);
    assert.equal(pref.data.auto_share, true);
    assert.equal(pref.data.configured, true);
    assert.equal(pref.data.channel_name, "wordle-results");

    // Alpha shares a winning 5-letter result in 111111111111111111.
    const shared = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: ["zzzzz", answer5], hint_level: 1, difficulty: "normal" },
    });
    assert.equal(shared.res.status, 200, JSON.stringify(shared.data));
    assert.equal(shared.data.shared, true);
    assert.equal(shared.data.channel_id, "333333333333333333");
    assert.equal(shared.data.channel_name, "wordle-results");
    assert.equal(shared.data.edited, false);
    assert.equal(shared.data.players_count, 1);
    assert.equal(shared.data.won, true);
    assert.equal(shared.data.score_label, "2/6");
    assert.equal(shared.data.guild_id, "111111111111111111");
    const firstMessageId = shared.data.message_id;

    const post1 = discord.requests.find((r) => r.method === "POST" && r.path === "/api/v10/channels/333333333333333333/messages");
    assert.ok(post1, "POST message request missing");
    assert.equal(post1.payload.content.startsWith("**Absolverdle No. "), true);
    assert.equal(post1.payload.content.includes("<@100000000000000001>"), true);
    assert.equal(post1.payload.components[0].components[0].label, "Play now!");
    assert.equal(post1.payload.components[0].components[0].url, `https://discord.com/activities/${CLIENT_ID}`);
    assert.deepEqual(post1.payload.allowed_mentions, { parse: [], users: ["100000000000000001"] });
    assert.equal(post1.payload.embeds[0].image.url, "attachment://absolverdle-result.png");
    assert.ok(post1.rawBytes > 5000, "result PNG attachment looks missing");

    // Same player shares again (e.g. after switching lengths/returning) -> edits the same message.
    const again = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-2",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: ["zzzzz", "yyyyy", "xxxxx", "wwwww", "vvvvv", "uuuuu"] },
    });
    assert.equal(again.res.status, 200, JSON.stringify(again.data));
    assert.equal(again.data.edited, true);
    assert.equal(again.data.message_id, firstMessageId);
    assert.equal(again.data.players_count, 2);
    const patch = discord.requests.find((r) => r.method === "PATCH" && r.path === `/api/v10/channels/333333333333333333/messages/${firstMessageId}`);
    assert.ok(patch, "PATCH existing group message missing");
    assert.equal(patch.payload.content.includes("<@100000000000000001>"), true);
    assert.equal(patch.payload.content.includes("<@100000000000000002>"), true);

    // Bravo also finishes 6-letter for the same server -> separate message/board for 6 letters.
    const answer6 = dailyEntry(6, today.puzzleNo).word;
    const six = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-2",
      body: { guild_id: "111111111111111111", length: 6, puzzle_no: today.puzzleNo, guesses: [answer6] },
    });
    assert.equal(six.res.status, 200, JSON.stringify(six.data));
    assert.notEqual(six.data.message_id, firstMessageId);
    assert.equal(six.data.players_count, 1);

    // Guild B gets its own message in 555555555555555555, completely separate from guild A.
    const guildB = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-2",
      body: { guild_id: "222222222222222222", length: 5, puzzle_no: today.puzzleNo, guesses: [answer5] },
    });
    assert.equal(guildB.res.status, 200, JSON.stringify(guildB.data));
    assert.equal(guildB.data.channel_id, "555555555555555555");
    assert.equal(guildB.data.players_count, 1);
    const postB = discord.requests.find((r) => r.method === "POST" && r.path === "/api/v10/channels/555555555555555555/messages");
    assert.ok(postB, "guild B post missing");
    assert.equal(postB.payload.content.includes("<@100000000000000002>"), true);
    assert.equal(postB.payload.content.includes("<@100000000000000001>"), false);

    // Today's counts in guild status reflect shared results per length.
    const status = await call(env, "GET", "https://bot.example/api/guild/status?guild_id=111111111111111111", { token: "user-token-1" });
    assert.equal(status.data.configured, true);
    assert.equal(status.data.channel_name, "wordle-results");
    assert.equal(status.data.auto_share, true);
    assert.deepEqual(status.data.today.counts, { 5: 2, 6: 1 });
    const statusB = await call(env, "GET", "https://bot.example/api/guild/status?guild_id=222222222222222222", { token: "user-token-1" });
    assert.equal(statusB.data.auto_share, false);
    assert.deepEqual(statusB.data.today.counts, { 5: 1, 6: 0 });

    // Opt out of auto-share in 111111111111111111; 222222222222222222 unaffected.
    const off = await call(env, "POST", "https://bot.example/api/prefs", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", auto_share: false },
    });
    assert.equal(off.data.auto_share, false);

    // Client-trusted rows are ignored and invalid payloads are rejected.
    const answerNow = dailyEntry(5, today.puzzleNo).word;
    const invalidGuess = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: ["toolongguess"] },
    });
    assert.equal(invalidGuess.res.status, 400);
    assert.equal(invalidGuess.data.code, "invalid_guesses");
    const wrongPuzzle = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo - 1, guesses: ["zzzzz"] },
    });
    assert.equal(wrongPuzzle.res.status, 400);
    assert.equal(wrongPuzzle.data.code, "puzzle_mismatch");
    const spoofedRows = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-1",
      body: {
        guild_id: "111111111111111111",
        length: 5,
        puzzle_no: today.puzzleNo,
        guesses: ["zzzzz"],
        rows: [["green", "green", "green", "green", "green"]],
        won: true,
      },
    });
    assert.equal(spoofedRows.res.status, 200, JSON.stringify(spoofedRows.data));
    assert.equal(spoofedRows.data.won, false);
    assert.equal(spoofedRows.data.score_label, "X/6");
    // Loss earlier didn't overwrite the win count; same user has one row for the puzzle.
    const row = sqlite.prepare("SELECT COUNT(*) AS n FROM results WHERE guild_id = ? AND user_id = ? AND puzzle_no = ? AND length = ?")
      .get("111111111111111111", "100000000000000001", today.puzzleNo, 5);
    assert.equal(Number(row.n), 1);
    assert.ok(answerNow.length === 5);
  } finally {
    await discord.close();
  }
});

test("Discord permission errors return a friendly 502 with detail", async () => {
  const { discord, env, sqlite } = await setup();
  try {
    const today = todayInfo(DAILY_START_DATE, new Date());
    sqlite.prepare("INSERT INTO guild_settings (guild_id, channel_id, channel_name, enabled, configured_by, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
      .run("111111111111111111", "333333333333333333", "wordle-results", "admin-1", new Date().toISOString(), new Date().toISOString());
    discord.failPostStatus = 403;
    const res = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-1",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: [dailyEntry(5, today.puzzleNo).word] },
    });
    assert.equal(res.res.status, 502);
    assert.equal(res.data.code, "discord_error");
    assert.equal(res.data.discord_status, 403);
    assert.match(res.data.error, /Send Messages, Embed Links and Attach Files/);

    // A failed message edit that hits "Unknown Message" recreates the message.
    discord.failPostStatus = null;
    const again = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-2",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: [dailyEntry(5, today.puzzleNo).word] },
    });
    assert.equal(again.res.status, 200, JSON.stringify(again.data));
    for (const m of discord.messages.values()) discord.messages.delete(m.id);
    const recreated = await call(env, "POST", "https://bot.example/api/result", {
      token: "user-token-2",
      body: { guild_id: "111111111111111111", length: 5, puzzle_no: today.puzzleNo, guesses: ["zzzzz"] },
    });
    assert.equal(recreated.res.status, 200, JSON.stringify(recreated.data));
    assert.equal(recreated.data.edited, false);
  } finally {
    await discord.close();
  }
});

test("fallback payload moves the Play now! button into markdown when components are rejected", () => {
  const payload = buildBotMessagePayload({
    players: [{ user_id: "100000000000000001", display_name: "Alpha", won: true, guesses_used: 3, score_label: "3/6", rows: [["green"]] }],
    puzzleNo: 26,
    length: 5,
    dateLabel: "Dec 26, 2026",
    streak: 1,
    env: { DISCORD_CLIENT_ID: CLIENT_ID },
  });
  assert.equal(payload.components[0].components[0].label, "Play now!");
  const fallback = fallbackPayloadWithoutComponents(payload);
  assert.equal(fallback.components, undefined);
  assert.ok(fallback.content.includes(`[Play now!](https://discord.com/activities/${CLIENT_ID})`));
  assert.equal(payload.components.length, 1, "original payload should not be mutated");
});

test("slash command interactions: signature, PING, admin channel setup, status, disable, data-delete", async () => {
  const { discord, env, sqlite } = await setup();
  try {
    const privateKey = edUtils.randomPrivateKey();
    const publicKey = Buffer.from(await getPublicKeyAsync(privateKey)).toString("hex");
    env.DISCORD_PUBLIC_KEY = publicKey;

    // Unsigned / wrongly signed requests are rejected.
    const unsigned = await worker.fetch(new Request("https://bot.example/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: 1 }),
    }), env);
    assert.equal(unsigned.status, 401);
    assert.equal(await verifyDiscordSignature(new Request("https://bot.example/", {
      method: "POST",
      headers: { "X-Signature-Ed25519": "00".repeat(64), "X-Signature-Timestamp": "1" },
    }), "{}", publicKey), false);

    const ping = await sendInteraction(env, { type: 1 }, { privateKey });
    assert.equal(ping.res.status, 200);
    assert.deepEqual(ping.data, { type: 1 });

    // Non-admin cannot configure a channel.
    const denied = await sendInteraction(env, slashPayload("channel", [{ name: "channel", type: 7, value: "333333333333333333" }], { permissions: "0" }), { privateKey });
    assert.equal(denied.res.status, 200);
    assert.equal(denied.data.type, 4);
    assert.equal(denied.data.data.flags, 64);
    assert.match(denied.data.data.content, /Manage Server|permission/i);

    // Admin tries a voice channel -> rejected with friendly explanation.
    const badChannel = await sendInteraction(env, slashPayload("channel", [{ name: "channel", type: 7, value: "666666666666666666" }]), { privateKey });
    assert.match(badChannel.data.data.content, /regular text|text or announcement/i);

    // Admin configures #wordle-results.
    const configured = await sendInteraction(env, slashPayload("channel", [{ name: "channel", type: 7, value: "333333333333333333" }]), { privateKey });
    assert.equal(configured.res.status, 200);
    assert.equal(configured.data.type, 4);
    assert.equal(configured.data.data.flags, 64);
    assert.match(configured.data.data.content, /<#333333333333333333>/);
    const settings = sqlite.prepare("SELECT * FROM guild_settings WHERE guild_id = ?").get("111111111111111111");
    assert.equal(settings.channel_id, "333333333333333333");
    assert.equal(settings.channel_name, "wordle-results");
    assert.equal(Number(settings.enabled), 1);
    assert.equal(settings.configured_by, "100000000000000001");

    // /absolverdle status (any member) reports the configured channel.
    const status = await sendInteraction(env, slashPayload("status", [], { permissions: "0" }), { privateKey });
    assert.match(status.data.data.content, /<#333333333333333333>/);

    // Wrong guild channel -> rejected.
    const crossGuild = await sendInteraction(env, slashPayload("channel", [{ name: "channel", type: 7, value: "555555555555555555" }]), { privateKey });
    assert.match(crossGuild.data.data.content, /this.*server|only shared inside/i);

    // Simulate some stored data, then /absolverdle disable.
    const today = todayInfo(DAILY_START_DATE, new Date());
    sqlite.prepare("INSERT INTO results (guild_id, user_id, display_name, avatar_url, puzzle_no, length, puzzle_date, rows_json, guesses_json, won, guesses_used, difficulty, hint_level, gave_up, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run("111111111111111111", "100000000000000001", "Alpha", null, today.puzzleNo, 5, today.date, "[]", "[]", 1, 2, "normal", 0, 0, new Date().toISOString(), new Date().toISOString());
    sqlite.prepare("INSERT INTO messages (guild_id, puzzle_no, length, channel_id, message_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("111111111111111111", today.puzzleNo, 5, "333333333333333333", "9000", new Date().toISOString());
    const disabled = await sendInteraction(env, slashPayload("disable", []), { privateKey });
    assert.match(disabled.data.data.content, /disabled/i);
    const afterDisable = sqlite.prepare("SELECT enabled FROM guild_settings WHERE guild_id = ?").get("111111111111111111");
    assert.equal(Number(afterDisable.enabled), 0);

    // Re-enable and run data-delete: removes rows, preferences and tries to delete messages.
    await sendInteraction(env, slashPayload("channel", [{ name: "channel", type: 7, value: "333333333333333333" }]), { privateKey });
    sqlite.prepare("INSERT INTO user_prefs (guild_id, user_id, auto_share, updated_at) VALUES (?, ?, 1, ?)")
      .run("111111111111111111", "100000000000000001", new Date().toISOString());
    const wiped = await sendInteraction(env, slashPayload("data-delete", []), { privateKey });
    assert.equal(wiped.res.status, 200);
    assert.match(wiped.data.data.content, /deleted/i);
    assert.equal(Number(sqlite.prepare("SELECT COUNT(*) AS n FROM results WHERE guild_id = '111111111111111111'").get().n), 0);
    assert.equal(Number(sqlite.prepare("SELECT COUNT(*) AS n FROM messages WHERE guild_id = '111111111111111111'").get().n), 0);
    assert.equal(Number(sqlite.prepare("SELECT COUNT(*) AS n FROM user_prefs WHERE guild_id = '111111111111111111'").get().n), 0);
    assert.equal(Number(sqlite.prepare("SELECT COUNT(*) AS n FROM guild_settings WHERE guild_id = '111111111111111111'").get().n), 0);
  } finally {
    await discord.close();
  }
});

test("scheduled cleanup removes data older than 365 days", async () => {
  const { discord, env, sqlite } = await setup();
  try {
    const old = new Date(Date.now() - 400 * 86400000).toISOString();
    const recent = new Date().toISOString();
    sqlite.prepare("INSERT INTO results (guild_id, user_id, display_name, avatar_url, puzzle_no, length, puzzle_date, rows_json, guesses_json, won, guesses_used, difficulty, hint_level, gave_up, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run("111111111111111111", "u-old", "Old", null, 1, 5, "2026-12-01", "[]", "[]", 1, 2, "normal", 0, 0, old, old);
    sqlite.prepare("INSERT INTO results (guild_id, user_id, display_name, avatar_url, puzzle_no, length, puzzle_date, rows_json, guesses_json, won, guesses_used, difficulty, hint_level, gave_up, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run("111111111111111111", "u-new", "New", null, 26, 5, "2026-12-26", "[]", "[]", 1, 2, "normal", 0, 0, recent, recent);
    sqlite.prepare("INSERT INTO messages (guild_id, puzzle_no, length, channel_id, message_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("111111111111111111", 1, 5, "333333333333333333", "1", old);
    await worker.scheduled({ cron: "17 4 * * *", scheduledTime: Date.now() }, env, { waitUntil() {} });
    const left = sqlite.prepare("SELECT user_id FROM results").all();
    assert.deepEqual(left.map((r) => r.user_id), ["u-new"]);
    assert.equal(Number(sqlite.prepare("SELECT COUNT(*) AS n FROM messages").get().n), 0);
  } finally {
    await discord.close();
  }
});
