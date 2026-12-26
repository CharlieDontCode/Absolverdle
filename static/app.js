import { DiscordSDK } from "../vendor/sdk/output/index.mjs";
import {
  GameStore,
  GameError,
  WORD_LENGTH,
  MAX_GUESSES,
  CATEGORY_HINT_GUESS,
  FINAL_HINT_GUESS,
  DEFAULT_DAILY_START_DATE,
  normalizeDateKey,
  formatDateLabel,
} from "./game.js";
import { WORDS, WORDLIST_META } from "./wordlists.js";
import { createCodeVerifier, createCodeChallenge } from "./pkce.js";
import { loadCustomWords, mergeWordLists, CUSTOM_WORDS_KEY } from "./word-store.js";
import { GUESS_WORDS } from "./guess-dictionary.js";
import {
  renderGroupCard,
  canvasToBlob,
  downloadBlob,
  demoPlayers,
  playerFromGame,
  buildGroupMessagePayload,
  buildPlayNowUrl,
  postGroupResult,
  parseWebhookUrl,
  webhookUrlFromConfigOrStorage,
  WEBHOOK_STORAGE_KEY,
} from "./group-results.js";
import {
  normalizeBotApiUrl,
  normalizeInstallUrl,
  normalizeGuildId,
  normalizeDiscordToken,
  resultShareKey,
  buildResultRequest,
  blobToBase64,
  getGuildStatus,
  setServerAutoShare,
  shareResultToServer,
  describeShareError,
  guildShareSummary,
  BOT_UNCONFIGURED_MESSAGE,
} from "./bot-api.js?v=20261226-bot5";

/* Absolverdle Discord Activity frontend - fully static, zero-server.
 * - Inside Discord: Embedded App SDK + OAuth2 PKCE; the authorization code is
 *   exchanged directly with Discord using a one-time code_verifier. No client
 *   secret and no backend are needed.
 * - Standalone browser / ?demo=1: guest Demo mode.
 * - Game rules, answers, validation, profiles, daily/archive selection and stats
 *   run locally in the browser (static/game.js); profiles are saved in
 *   localStorage per player. Custom words from studio.html are merged in.
 */

const REVEAL_STAGGER_MS = 130;
const REVEAL_TILE_MS = 380;
const AUTO_SHARE_ENABLED_KEY = "absolverdle.autoshare.enabled.v1";
const AUTO_SHARE_POSTED_KEY = "absolverdle.autoshare.posted.v1";
const BOT_SHARE_POSTED_KEY = "absolverdle.bot.share.posted.v1";
const FREE_PLAY_UNLOCKED_KEY = "absolverdle.freeplay.unlocked.v1";

const ICONS = {
  chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4.9 1 .9 1.7V16h5.2v-.4c0-.7.3-1.3.9-1.7A6 6 0 0 0 12 3Z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2.2 4L16 12H5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  image: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="m21 16-5-5-8 8"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  voice: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6M8 6v12M12 4v16M16 7v10M20 10v4"/></svg>',
  backspace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z"/><path d="m12 9.5 5 5M17 9.5l-5 5"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z"/></svg>',
};

const KEY_ROWS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["ENTER", "z", "x", "c", "v", "b", "n", "m", "BACKSPACE"],
];

const SCORE_LABELS = {
  green: "correct spot",
  yellow: "wrong spot",
  gray: "not in the word",
};

const SCORE_EMOJI = { green: "🟩", yellow: "🟨", gray: "⬛" };

const state = {
  config: null,
  store: null,
  mode: null, // "discord" | "guest"
  user: null,
  game: null,
  stats: null,
  view: { length: 5, mode: "daily", archivePuzzleNo: null },
  difficulty: "normal", // "normal" = curated + Wordle dictionary guesses; "hard" = curated only
  today: { puzzleNo: 1, date: "", today: "", archiveCount: 0 },
  typed: "",
  feedback: null, // { text, tone: "info" | "error" | "success" | "hint" }
  requestInFlight: false,
  revealing: false,
  revealTimer: null,
  animatedRow: null,
  busyAction: null, // "hint" | "giveup" | "new" | "guess" | null
  channelName: null,
  fallbackNotice: null,
  booted: false,
  customWordCount: 0,
  archiveModalLength: 5,
  groupPosting: false,
  groupPreviewPlayers: [],
  shareNote: null, // { text, tone } shown inside the result card (auto-share status)
  autoSharing: false,
  autoShareKey: null,
  autoShareFailedKey: null,
  // Per-server bot sharing (Cloudflare Worker; see docs/DISCORD_SETUP.md).
  discordToken: null, // kept in memory only and sent to the bot API for verification
  guildId: null, // the Discord server the Activity was launched from
  channelId: null,
  guildStatus: null, // { configured, channel_name, auto_share, ... } from the bot API
  guildStatusLoading: false,
  guildStatusError: null,
  botSharing: false,
  botShareKey: null,
  botAutoFailedKey: null,
  freePlayUnlocked: false, // hidden mode; unlocked by the KKKKK easter egg
  resultDismissed: false, // true after closing the result popup so guesses can be reviewed
  activeTab: "play", // "play" | "stats"
  statsLength: 5, // word length currently shown in the Stats tab
};

let keyButtons = new Map();
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const prefersReducedMotion = () => motionQuery.matches;

/* ------------------------------------------------------------------ utils */

const $ = (selector, root = document) => root.querySelector(selector);

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function emptyStats() {
  return {
    played: 0,
    wins: 0,
    losses: 0,
    win_rate: 0,
    current_streak: 0,
    max_streak: 0,
    guess_distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0 },
    last_played: null,
  };
}

function browserStorage() {
  try {
    const storage = window.localStorage;
    const probe = "absolverdle.storage.probe";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timer));
}

function setLoadingText(text) {
  const el = $("#loadingText");
  if (el) el.textContent = text;
}

function siteUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

/* Inside Discord the Activity runs behind a sandboxed proxy (strict CSP), so
 * direct requests to *.workers.dev are blocked. The bot API is reached through
 * the same-origin "/bot" proxy mapping instead; outside Discord (demo/local)
 * use the public Worker URL from config.js / the meta fallback. */
function resolveBotApiBase({ configuredUrl, metaUrl, hostname, origin, proxyPrefix = "/bot" } = {}) {
  if (/\.discordsays\.com$/i.test(String(hostname || ""))) {
    const proxyOrigin = normalizeBotApiUrl(origin);
    if (proxyOrigin) return `${proxyOrigin}${proxyPrefix}`;
  }
  return normalizeBotApiUrl(configuredUrl) || normalizeBotApiUrl(metaUrl);
}

function loadConfig() {
  const raw = window.ABSOLDERDLE_CONFIG && typeof window.ABSOLDERDLE_CONFIG === "object" ? window.ABSOLDERDLE_CONFIG : {};
  const rawId = String(raw.DISCORD_CLIENT_ID || "").trim();
  const clientId = /^\d{5,25}$/.test(rawId) ? rawId : "";
  if (rawId && !clientId) {
    console.warn("Ignoring DISCORD_CLIENT_ID in config.js: it must be the numeric Application ID from the Discord Developer Portal.");
  }
  const dailyStart = normalizeDateKey(String(raw.DAILY_START_DATE || "").trim()) || DEFAULT_DAILY_START_DATE;
  const webhook = String(raw.GROUP_WEBHOOK_URL || "").trim();
  const botApiMeta = document.querySelector('meta[name="absolverdle-bot-api"]');
  const botApiUrl = resolveBotApiBase({
    configuredUrl: raw.BOT_API_URL,
    metaUrl: botApiMeta && botApiMeta.content,
    hostname: window.location.hostname,
    origin: window.location.origin,
  });
  const botInstallUrl = normalizeInstallUrl(raw.BOT_INSTALL_URL, clientId);
  return {
    client_id: clientId,
    guest_enabled: true,
    word_length: WORD_LENGTH,
    max_guesses: MAX_GUESSES,
    category_hint_guess: CATEGORY_HINT_GUESS,
    final_hint_guess: FINAL_HINT_GUESS,
    playable_words: Array.isArray(WORDS["5"]) ? WORDS["5"].length : 0,
    playable_words_6: Array.isArray(WORDS["6"]) ? WORDS["6"].length : 0,
    daily_start_date: dailyStart,
    group_webhook_url: parseWebhookUrl(webhook) ? webhook : "",
    bot_api_url: botApiUrl,
    bot_install_url: botInstallUrl,
  };
}

function isDiscordActivityContext() {
  const params = new URLSearchParams(window.location.search);
  return (
    /\.discordsays\.com$/i.test(window.location.hostname) ||
    params.has("frame_id") ||
    params.has("instance_id") ||
    params.has("launch_id") ||
    window.parent !== window
  );
}

function normalizeClientView(view) {
  const length = Number(view && view.length) === 6 ? 6 : 5;
  // Free play is hidden by default (Daily + Archive only, for retention) and is
  // unlocked by the KKKKK easter egg.
  const rawMode = view && view.mode;
  const freeAllowed = rawMode === "free" && state.freePlayUnlocked;
  const mode = freeAllowed ? "free" : rawMode === "archive" ? "archive" : "daily";
  const n = Number(view && view.archivePuzzleNo);
  return { length, mode, archivePuzzleNo: mode === "archive" && Number.isInteger(n) && n > 0 ? n : null };
}

/* ----------------------------------------------------------- local backend */

/** In-browser stand-in for the former HTTP API, backed by GameStore. */
async function api(path, { body } = {}) {
  const uid = state.user && state.user.id;
  if (!uid || !state.store) throw new GameError("Not signed in.", 401);
  const absorb = (res) => {
    if (res && res.view) state.view = res.view;
    if (res && res.today) state.today = { ...state.today, ...res.today };
    return res;
  };
  switch (path) {
    case "/api/state": {
      const res = absorb(state.store.getState(uid, state.view));
      return { user: state.user, mode: state.mode, ...res };
    }
    case "/api/game/new": {
      const res = absorb(state.store.newGame(uid, state.view));
      return { user: state.user, ...res };
    }
    case "/api/game/guess": {
      if (!body || typeof body.guess !== "string") throw new GameError("Missing guess.", 400);
      return absorb(state.store.submitGuess(uid, body.guess, state.view));
    }
    case "/api/game/hint":
      return absorb(state.store.useHint(uid, state.view));
    case "/api/game/giveup":
      return absorb(state.store.giveUp(uid, state.view));
    case "/api/difficulty": {
      const res = state.store.setDifficulty(uid, body && body.difficulty);
      state.difficulty = res.difficulty;
      return res;
    }
    default:
      throw new GameError("Not found.", 404);
  }
}

/* ------------------------------------------------------------------- auth */

/** Discord Activity sign-in via OAuth2 Authorization Code + PKCE (S256). */
async function connectDiscord() {
  const clientId = state.config.client_id;
  const sdk = new DiscordSDK(clientId);
  await withTimeout(sdk.ready(), 15000, "Discord did not respond in time. Close and reopen the Activity.");
  setLoadingText("Waiting for Discord authorization…");

  const verifier = createCodeVerifier();
  const challenge = await createCodeChallenge(verifier);
  const authz = await sdk.commands.authorize({
    client_id: clientId,
    response_type: "code",
    state: "",
    prompt: "none",
    scope: ["identify", "guilds", "rpc.activities.write"],
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (!authz || !authz.code) throw new Error("Discord authorization was cancelled.");

  setLoadingText("Finishing sign-in…");
  let response;
  let tokenData = null;
  try {
    response = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: "authorization_code",
        code: authz.code,
        code_verifier: verifier,
      }),
    });
    tokenData = await response.json().catch(() => null);
  } catch {
    throw new Error("Could not reach Discord to finish sign-in.");
  }
  if (!response.ok || !tokenData || !tokenData.access_token) {
    console.debug("Discord PKCE token exchange failed:", response && response.status, tokenData);
    throw new Error("Discord rejected the sign-in. Reopen the Activity and try again.");
  }

  const auth = await sdk.commands.authenticate({ access_token: tokenData.access_token });
  const du = auth && auth.user;
  if (!du || !du.id) throw new Error("Discord authentication failed.");
  const displayName = String(du.global_name || du.username || "Player").trim().slice(0, 80) || "Player";
  let avatarUrl = null;
  if (du.avatar) {
    const ext = String(du.avatar).startsWith("a_") ? "gif" : "png";
    avatarUrl = `https://cdn.discordapp.com/avatars/${du.id}/${du.avatar}.${ext}?size=128`;
  }

  state.sdk = sdk;
  state.mode = "discord";
  state.user = { id: `discord:${du.id}`, display_name: displayName, avatar_url: avatarUrl, mode: "discord" };
  state.channelName = null;
  // The OAuth access token stays in page memory only. It is sent as a Bearer
  // token to the Absolverdle bot backend so the backend can verify the Discord
  // user and their membership in the server the Activity was launched from.
  state.discordToken = normalizeDiscordToken(tokenData.access_token);
  state.guildId = normalizeGuildId(sdk.guildId);
  state.channelId = sdk.channelId || null;
  state.guildStatus = null;
  state.guildStatusError = null;

  if (sdk.channelId && sdk.guildId) {
    try {
      const channel = await withTimeout(
        sdk.commands.getChannel({ channel_id: sdk.channelId }),
        4000,
        "channel lookup timed out"
      );
      if (channel && channel.name) state.channelName = channel.name;
    } catch (err) {
      console.debug("Channel name unavailable:", err);
    }
  }
}

function connectGuest() {
  state.mode = "guest";
  state.user = { id: "guest", display_name: "Guest", avatar_url: null, mode: "guest" };
  state.channelName = null;
  state.discordToken = null;
  state.guildId = null;
  state.channelId = null;
  state.guildStatus = null;
  state.guildStatusError = null;
}

/** Load a view: Daily/Archive show the current record (even if finished); Free play
 *  always resumes an active free round or starts a fresh random one. */
async function loadView(view) {
  state.view = normalizeClientView(view);
  state.typed = "";
  state.feedback = null;
  state.revealing = false;
  state.animatedRow = null;
  state.shareNote = null;
  state.autoShareFailedKey = null;
  state.resultDismissed = false;
  window.clearTimeout(state.revealTimer);
  const res = await api("/api/game/new", { method: "POST" });
  state.game = res.game;
  state.stats = res.stats;
  if (res.view) state.view = res.view;
  if (res.today) state.today = { ...state.today, ...res.today };
}

async function loadInitialState() {
  state.freePlayUnlocked = freePlayUnlockedFromStorage();
  let prefs = state.store.getPrefs(state.user.id);
  if (prefs.mode === "free" && !state.freePlayUnlocked) prefs = { ...prefs, mode: "daily", archivePuzzleNo: null };
  state.difficulty = prefs.difficulty === "hard" ? "hard" : "normal";
  await loadView(prefs);
}

/* ------------------------------------------------------------- boot / fatal */

async function boot() {
  bindEvents();
  buildKeyboard();

  state.config = loadConfig();
  try {
    const storage = browserStorage();
    const custom = loadCustomWords(storage);
    const merged = mergeWordLists(WORDS, custom);
    state.customWordCount = custom.length;
    state.store = new GameStore({
      words: merged,
      dictionary: GUESS_WORDS,
      storage,
      dailyStartDate: state.config.daily_start_date,
    });
  } catch (err) {
    console.error("Could not initialise Absolverdle:", err);
    showFatal("The word list could not be loaded. Reload the page to try again.", false);
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const forcedDemo = params.has("demo") || params.get("mode") === "guest";
  const inDiscord = isDiscordActivityContext();

  try {
    if (inDiscord && !forcedDemo && state.config.client_id) {
      setLoadingText("Signing in with Discord…");
      try {
        await connectDiscord();
      } catch (err) {
        console.warn("Discord sign-in failed, falling back to demo mode:", err);
        state.fallbackNotice = "Discord sign-in is unavailable right now — playing in demo mode.";
        setLoadingText("Starting demo mode…");
        connectGuest();
      }
    } else {
      if (inDiscord && !forcedDemo && !state.config.client_id) {
        state.fallbackNotice = "Discord sign-in isn't configured yet — playing in demo mode.";
      }
      setLoadingText("Preparing your board…");
      connectGuest();
    }
    await loadInitialState();
  } catch (err) {
    console.error("Could not start Absolverdle:", err);
    showFatal((err && err.message) || "Something went wrong while starting the game.", false);
    return;
  }

  state.booted = true;
  $("#loading").classList.add("hidden");
  $("#app").classList.remove("hidden");
  renderAll();
  if (state.fallbackNotice) {
    state.feedback = { text: state.fallbackNotice, tone: "hint" };
    renderMessage();
  }
  // Inside a Discord server, look up that server's own results channel and
  // auto-share preference from the bot backend (if it has been configured).
  if (botConfigured()) refreshGuildStatus();
  // Refresh the Daily puzzle automatically if the page stays open past UTC midnight.
  window.setInterval(() => {
    if (!state.booted || !state.store || document.querySelector("dialog[open]")) return;
    const nowToday = state.store.todayInfo().puzzleNo;
    if (state.today.puzzleNo !== nowToday) {
      if (state.view.mode === "daily") {
        switchView({ mode: "daily", archivePuzzleNo: null }).catch(() => {});
      } else {
        state.today = { ...state.today, ...state.store.todayInfo() };
        renderModeBar();
      }
    }
  }, 60000);
}

function showFatal(message, demoAvailable) {
  $("#loading").classList.add("hidden");
  $("#app").classList.add("hidden");
  $("#fatal").classList.remove("hidden");
  $("#fatalText").textContent = message || "Something went wrong.";
  $("#demoLink").classList.toggle("hidden", !demoAvailable);
}

function handleSessionLost() {
  window.clearTimeout(state.revealTimer);
  state.requestInFlight = false;
  state.revealing = false;
  state.busyAction = null;
  showFatal("Something went wrong. Press Try again to reload Absolverdle.", false);
}

/* ----------------------------------------------------------- view helpers */

function currentLength() {
  const fromGame = state.game && Number(state.game.word_length);
  if (fromGame === 5 || fromGame === 6) return fromGame;
  return Number(state.view.length) === 6 ? 6 : 5;
}

function isLocked() {
  return state.requestInFlight || state.revealing;
}

function isResultVisible() {
  return Boolean(state.game && state.game.finished && !state.revealing && !state.resultDismissed);
}

function isTodayDaily(game = state.game) {
  return Boolean(game && game.mode === "daily" && state.view.mode === "daily" && game.puzzle_no === state.today.puzzleNo);
}

/** What the primary button on the result card should do next. */
function primaryActionFor(game = state.game) {
  if (state.view.mode === "archive") return { type: "today", label: "Back to today" };
  if (state.view.mode === "free") return { type: "free-new", label: "Play again" };
  return { type: "stats", label: "View stats" };
}

/* ------------------------------------------------------ free play easter egg */

function freePlayUnlockedFromStorage() {
  try {
    return window.localStorage.getItem(FREE_PLAY_UNLOCKED_KEY) === "1";
  } catch {
    return false;
  }
}

function unlockFreePlay() {
  state.freePlayUnlocked = true;
  try {
    window.localStorage.setItem(FREE_PLAY_UNLOCKED_KEY, "1");
  } catch {
    /* ignore storage errors; unlock still works for this session */
  }
}

/** KKKKK + Enter easter egg: unlocks and opens the hidden Free play mode without
 *  touching the current Daily/Archive round. */
async function openFreePlayEasterEgg() {
  unlockFreePlay();
  state.eggNotice = true;
  await switchView({ ...state.view, mode: "free", archivePuzzleNo: null });
  if (state.eggNotice) {
    state.eggNotice = false;
    state.feedback = { text: "🥚 Easter egg unlocked — Free play mode opened!", tone: "success" };
    renderAll();
  }
}

function hintUnlockGuess(tier) {
  const fallback = tier === "final" ? 6 : 3;
  if (!state.config) return fallback;
  const value = tier === "final" ? state.config.final_hint_guess : state.config.category_hint_guess;
  return Number(value) || fallback;
}

/** Button state for the hint tiers: category on guess 3, full description on guess 6. */
function hintButtonInfo(game) {
  const categoryGuess = hintUnlockGuess("category");
  const finalGuess = hintUnlockGuess("final");
  if (!game) return { label: "Hint", enabled: false, icon: ICONS.bulb };
  if (game.can_hint && game.hint_tier === "final") {
    return {
      label: "Final hint",
      enabled: true,
      icon: ICONS.sparkle,
      title: `Reveals the category and full description (guess ${finalGuess}).`,
    };
  }
  if (game.can_hint && game.hint_tier === "category") {
    return {
      label: "Category hint",
      enabled: true,
      icon: ICONS.bulb,
      title: `Reveals the category only (unlocked on guess ${categoryGuess}).`,
    };
  }
  if (game.description_hinted) {
    return { label: "All hints used", enabled: false, icon: ICONS.check };
  }
  if (game.category_hinted) {
    return {
      label: `Final hint at guess ${finalGuess}`,
      enabled: false,
      icon: ICONS.sparkle,
      title: `Category revealed. The full description unlocks on guess ${finalGuess}.`,
    };
  }
  return {
    label: `Hint at guess ${categoryGuess}`,
    enabled: false,
    icon: ICONS.bulb,
    title: `The category hint unlocks on guess ${categoryGuess}.`,
  };
}

/* ---------------------------------------------------------- rich presence */

// Live Discord Rich Presence for the Activity (requires the rpc.activities.write
// scope). The "Details" line is the constant activity description; "State"
// reflects the current mode/length so friends can see what is being played.
const RICH_PRESENCE_DETAILS = "Guessing an Absolver word";
let presenceTimer = null;
let presenceLastKey = "";

function buildRichPresence() {
  const length = currentLength();
  const mode = state.view.mode || "daily";
  let stateLine;
  if (mode === "archive" && state.view.archivePuzzleNo) {
    stateLine = `Archive #${state.view.archivePuzzleNo} · ${length} letters`;
  } else if (mode === "free") {
    stateLine = `Free play · ${length} letters`;
  } else {
    stateLine = `Daily #${state.today.puzzleNo ?? "…"} · ${length} letters`;
  }
  return { type: 0, details: RICH_PRESENCE_DETAILS, state: stateLine };
}

async function updateRichPresence() {
  if (state.mode !== "discord" || !state.sdk || !state.sdk.commands) return;
  if (typeof state.sdk.commands.setActivity !== "function") return;
  const activity = buildRichPresence();
  const key = JSON.stringify(activity);
  if (key === presenceLastKey) return;
  try {
    await state.sdk.commands.setActivity({ activity });
    presenceLastKey = key;
  } catch (err) {
    // Presence is cosmetic: never interrupt the game if Discord rejects the update.
    console.debug("Rich Presence update skipped:", err);
  }
}

function scheduleRichPresenceUpdate() {
  if (state.mode !== "discord" || !state.sdk) return;
  window.clearTimeout(presenceTimer);
  presenceTimer = window.setTimeout(() => {
    updateRichPresence();
  }, 350);
}

/* ------------------------------------------------------------------ render */

function renderAll({ animateRow = null, popCol = null } = {}) {
  renderHeader();
  renderModeBar();
  renderBoard({ animateRow, popCol });
  renderHintBanner();
  renderResult();
  renderMessage();
  renderActions();
  renderKeyboard();
  if (state.activeTab === "stats") renderStatsTab();
  scheduleRichPresenceUpdate();
  maybeAutoShareCurrentResult();
}

function renderHeader() {
  const user = state.user;
  const chip = $("#userChip");
  if (!chip) return;
  const displayName = (user && user.display_name) || "Player";
  const initial = displayName.trim().charAt(0).toUpperCase() || "P";
  const avatar = user && user.avatar_url
    ? `<img src="${esc(user.avatar_url)}" alt="" referrerpolicy="no-referrer" data-avatar-img>`
    : "";
  chip.innerHTML = `<span class="user-avatar" aria-hidden="true">${esc(initial)}${avatar}</span><span class="user-name">${esc(displayName)}</span>`;
  chip.title = `Playing as ${displayName}`;
  chip.setAttribute("aria-label", `Player: ${displayName}`);
  const img = chip.querySelector("img");
  if (img) img.addEventListener("error", () => img.remove(), { once: true });

  const isGuest = state.mode === "guest";
  const modePill = $("#modePill");
  if (modePill) modePill.classList.toggle("hidden", !isGuest);

  const channelPill = $("#channelPill");
  if (channelPill) {
    if (state.channelName) {
      channelPill.innerHTML = `${ICONS.voice}<span>${esc(state.channelName)}</span>`;
      channelPill.title = `Voice channel: ${state.channelName}`;
      channelPill.classList.remove("hidden");
    } else {
      channelPill.classList.add("hidden");
    }
  }
}

function renderModeBar() {
  const length = currentLength();
  const mode = state.view.mode || "daily";
  const locked = isLocked();
  document.querySelectorAll("#lengthToggle .seg-btn").forEach((btn) => {
    const active = Number(btn.dataset.length) === length;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.disabled = locked;
  });
  document.querySelectorAll("#modeToggle .seg-btn").forEach((btn) => {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.disabled = locked;
  });
  const dailyBtn = $("#dailyModeBtn");
  if (dailyBtn) dailyBtn.textContent = `Daily #${state.today.puzzleNo ?? "…"}`;
  const freeBtn = $("#freeModeBtn");
  if (freeBtn) {
    freeBtn.classList.toggle("hidden", !state.freePlayUnlocked);
    freeBtn.innerHTML = `Free<span class="seg-long"> play</span>`;
  }
  const diffBtn = $("#difficultyBtn");
  if (diffBtn) {
    const hard = state.difficulty === "hard";
    diffBtn.dataset.mode = hard ? "hard" : "normal";
    diffBtn.innerHTML = hard ? 'Hard<span class="seg-long"> Mode</span>' : "Normal";
    diffBtn.setAttribute("aria-pressed", hard ? "true" : "false");
    diffBtn.title = hard
      ? "Guess mode: Hard Mode — only curated Absolverdle words are accepted. Click for Normal mode."
      : "Guess mode: Normal — Wordle dictionary words are accepted. Click for Hard Mode (Absolverdle words only).";
    diffBtn.setAttribute("aria-label", hard ? "Guess mode: Hard Mode. Switch to Normal mode." : "Guess mode: Normal. Switch to Hard Mode.");
    diffBtn.disabled = locked;
  }
  const archiveVisible = Boolean(mode === "archive" && state.view.archivePuzzleNo && state.game && state.game.puzzle_no);
  const appEl = $("#app");
  if (appEl) appEl.classList.toggle("has-subbar", archiveVisible);
  const banner = $("#archiveBanner");
  if (banner) {
    if (archiveVisible) {
      banner.innerHTML = `
        <span class="archive-kicker">Archive</span>
        <span class="archive-info">Puzzle #${state.game.puzzle_no} · ${esc(formatDateLabel(state.game.puzzle_date))} · ${length} letters</span>
        <button type="button" class="archive-back" id="backToTodayBtn" ${locked ? "disabled" : ""}>Back to today</button>`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
      banner.innerHTML = "";
    }
  }
}

function renderBoard({ animateRow = null, popCol = null } = {}) {
  const game = state.game;
  const board = $("#board");
  if (!game || !board) return;
  const length = game.word_length || currentLength();
  const totalRows = game.max_guesses || MAX_GUESSES;
  const showingResult = isResultVisible();
  const fragment = document.createDocumentFragment();
  board.style.setProperty("--cols", String(length));
  board.dataset.length = String(length);

  for (let r = 0; r < totalRows; r += 1) {
    const rowEl = document.createElement("div");
    rowEl.className = "board-row";
    rowEl.setAttribute("role", "row");
    const guess = game.guesses[r];
    const isCurrent = !game.finished && r === game.guesses_used;
    const isAnimatedRow = animateRow === r;
    const isWinningRow = showingResult && game.won && r === game.guesses.length - 1;
    if (isCurrent) rowEl.classList.add("row-active");

    for (let c = 0; c < length; c += 1) {
      const tile = document.createElement("div");
      tile.className = "tile";
      tile.setAttribute("role", "gridcell");
      let letter = "";
      let tileState = "empty";

      if (guess) {
        letter = (guess.word[c] || "").toUpperCase();
        tileState = guess.score[c] || "gray";
      } else if (isCurrent && state.typed[c]) {
        letter = state.typed[c].toUpperCase();
        tileState = "filled";
      }
      tile.dataset.state = tileState;
      if (letter) tile.textContent = letter;

      if (popCol === c && isCurrent && letter) tile.classList.add("pop");
      if (isCurrent && !letter && c === state.typed.length) tile.classList.add("cursor");
      if (isAnimatedRow) {
        tile.classList.add("reveal");
        tile.style.setProperty("--col", String(c));
      }
      if (isWinningRow) {
        tile.classList.add("bounce");
        tile.style.setProperty("--col", String(c));
      }

      let label;
      if (guess) label = `${letter}, ${SCORE_LABELS[tileState] || tileState}`;
      else if (letter) label = `${letter}, typed`;
      else label = "empty";
      tile.setAttribute("aria-label", `Row ${r + 1}, column ${c + 1}: ${label}`);
      rowEl.appendChild(tile);
    }
    fragment.appendChild(rowEl);
  }
  board.replaceChildren(fragment);
  board.setAttribute("aria-busy", state.requestInFlight ? "true" : "false");
}

function renderHintBanner() {
  const el = $("#hintBanner");
  if (!el) return;
  const game = state.game;
  const show = Boolean(game && game.hint && game.category_hinted && !game.finished);
  const app = $("#app");
  if (app) app.classList.toggle("has-hint", show);
  if (!show) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }
  const finalGuess = hintUnlockGuess("final");
  const fullDescription = Boolean(game.hint_level >= 2 && game.hint.description);
  const kicker = fullDescription ? "Final hint" : "Category hint";
  const body = fullDescription
    ? `<p class="hint-clue">${esc(game.hint.description)}</p>`
    : `<p class="hint-clue">Category revealed. The full description unlocks on guess ${finalGuess}.</p>`;
  el.innerHTML = `
    <span class="hint-icon">${fullDescription ? ICONS.sparkle : ICONS.bulb}</span>
    <div class="hint-content">
      <div class="hint-label-row">
        <span class="hint-kicker">${esc(kicker)}</span>
        <span class="category-chip">${esc(game.hint.category)}</span>
      </div>
      ${body}
    </div>`;
  el.classList.remove("hidden");
}

function resultContextLine() {
  const game = state.game;
  if (!game) return "";
  const length = game.word_length || 5;
  if (game.mode === "daily" && game.puzzle_no) {
    const label = state.view.mode === "archive" ? "Archive" : "Daily";
    return `${label} #${game.puzzle_no} · ${length} letters · ${formatDateLabel(game.puzzle_date)}`;
  }
  return `Free play · ${length} letters`;
}

function renderResult() {
  const panel = $("#resultPanel");
  if (!panel) return;
  const game = state.game;
  if (!game || !game.finished || state.revealing || state.resultDismissed) {
    panel.classList.add("hidden");
    panel.innerHTML = "";
    return;
  }
  const answer = game.answer || {
    word: "",
    category: (game.hint && game.hint.category) || "",
    description: (game.hint && game.hint.description) || "",
  };
  const won = Boolean(game.won);
  const used = game.guesses_used;
  const max = game.max_guesses || MAX_GUESSES;
  const kicker = won ? `Round won · ${used}/${max}` : "Round over";
  const title = won
    ? used === 1
      ? "Flawless! 1 of 6"
      : `Solved in ${used} of 6!`
    : "The answer was…";
  const tiles = String(answer.word || "")
    .split("")
    .map((ch) => `<span class="answer-tile">${esc(ch.toUpperCase())}</span>`)
    .join("");
  const upperAnswer = String(answer.word || "").toUpperCase();
  const primary = primaryActionFor(game);
  const shareNote = state.shareNote;
  // Downloading a file doesn't work inside the Discord Activity iframe, so the
  // Save image option is only offered on the standalone/demo site.
  const canSaveImage = state.mode !== "discord";
  const saveImageButton = canSaveImage
    ? `<button class="btn btn-secondary" type="button" id="saveImageBtn">${ICONS.image}<span>Save image</span></button>`
    : "";
  // Inside a Discord server with the Absolverdle bot backend configured, players
  // can choose to share today's Daily result to that server's own results channel.
  const serverShareKey = botConfigured() && isTodayDaily(game) ? botShareKeyFor(game) : "";
  const serverAlreadyShared = Boolean(serverShareKey && botSharePosted()[serverShareKey]);
  const shareServerButton = serverShareKey
    ? `<button class="btn btn-secondary" type="button" id="shareServerBtn"${state.botSharing ? " disabled" : ""}>${serverAlreadyShared ? ICONS.refresh : ICONS.share}<span>${state.botSharing ? "Sharing…" : serverAlreadyShared ? "Update shared result" : "Share to this server"}</span></button>`
    : "";

  panel.innerHTML = `
    <div class="result-card" data-result="${won ? "won" : "lost"}">
      <button class="result-close" type="button" id="closeResultBtn" aria-label="Close result and view your guesses" title="Close and view your guesses">${ICONS.close}</button>
      <span class="result-kicker">${won ? ICONS.check : ICONS.flag}<span>${esc(resultContextLine())}</span></span>
      <h2 class="result-title">${esc(title)}</h2>
      <div class="result-answer" role="img" aria-label="Answer: ${esc(upperAnswer)}">${tiles}</div>
      <p class="result-clue">
        <span class="category-chip">${esc(answer.category)}</span>
        <span>${esc(answer.description)}</span>
      </p>
      <p id="resultShareNote" class="result-share-note${shareNote ? "" : " hidden"}" data-tone="${esc((shareNote && shareNote.tone) || "info")}" aria-live="polite">${shareNote ? esc(shareNote.text) : ""}</p>
      <div class="result-actions">
        <button class="btn btn-primary" type="button" id="playAgainBtn">${ICONS.refresh}<span>${esc(primary.label)}</span></button>
        ${shareServerButton}
        <button class="btn btn-secondary" type="button" id="copyBtn">${ICONS.copy}<span>Copy result</span></button>
        ${saveImageButton}
      </div>
    </div>`;
  panel.classList.remove("hidden");

  const againBtn = panel.querySelector("#playAgainBtn");
  const shareBtn = panel.querySelector("#shareServerBtn");
  const copyBtn = panel.querySelector("#copyBtn");
  const imageBtn = panel.querySelector("#saveImageBtn");
  const closeBtn = panel.querySelector("#closeResultBtn");
  if (againBtn) againBtn.addEventListener("click", playAgain);
  if (shareBtn) shareBtn.addEventListener("click", () => { shareCurrentResultToServer({ automatic: false }); });
  if (copyBtn) copyBtn.addEventListener("click", copyResult);
  if (imageBtn) imageBtn.addEventListener("click", downloadMyResultImage);
  if (closeBtn) closeBtn.addEventListener("click", dismissResult);
}

/** Close the result popup so the finished board/guesses can be reviewed. */
function dismissResult() {
  state.resultDismissed = true;
  state.feedback = null;
  renderAll();
}

function renderMessage() {
  const bar = $("#messageBar");
  if (!bar) return;
  const game = state.game;
  if (state.feedback) {
    bar.dataset.tone = state.feedback.tone || "info";
    bar.textContent = state.feedback.text;
    return;
  }
  bar.dataset.tone = "info";
  if (!game || state.revealing) {
    bar.textContent = "";
    return;
  }
  if (game.finished) {
    bar.textContent = state.resultDismissed ? "Result hidden — your guesses are shown above. Press View result to reopen the card." : "";
    return;
  }
  const used = game.guesses_used;
  const left = game.guesses_left;
  bar.textContent = `Guess ${used + 1} of ${game.max_guesses} · ${left} ${left === 1 ? "try" : "tries"} left`;
}

function renderActions() {
  const row = $("#actionsRow");
  if (!row) return;
  const game = state.game;
  if (!game) {
    row.innerHTML = "";
    row.classList.add("hidden");
    return;
  }
  const showFinished = game.finished && !state.revealing;
  if (showFinished) {
    row.classList.remove("hidden");
    if (state.resultDismissed) {
      row.innerHTML = `<button class="btn btn-primary" type="button" id="showResultBtn">${ICONS.check}<span>View result</span></button>`;
    } else {
      row.innerHTML = "";
      row.classList.add("hidden");
    }
    return;
  }
  row.classList.remove("hidden");
  const locked = isLocked();
  const hint = hintButtonInfo(game);
  const hintLabel = state.busyAction === "hint" ? "Revealing…" : hint.label;
  const hintDisabled = locked || !hint.enabled;
  row.innerHTML = `
    <button class="btn btn-secondary hint-btn${hint.enabled ? " hint-ready" : ""}" type="button" id="hintBtn"
      ${hintDisabled ? "disabled" : ""}${hint.title ? ` title="${esc(hint.title)}"` : ""}>
      ${hint.icon}<span>${esc(hintLabel)}</span>
    </button>
    <button class="btn btn-ghost giveup-btn" type="button" id="giveUpBtn" ${locked ? "disabled" : ""}>
      ${ICONS.flag}<span>Give up</span>
    </button>`;
}

function renderKeyboard() {
  const kb = $("#keyboard");
  if (!kb) return;
  const game = state.game;
  const locked = isLocked();
  const finished = Boolean(game && game.finished);
  const keysDisabled = finished && !state.revealing;
  kb.classList.toggle("is-locked", locked);
  kb.classList.toggle("is-disabled", keysDisabled);
  kb.setAttribute("aria-disabled", keysDisabled ? "true" : "false");

  const ranks = { gray: 1, yellow: 2, green: 3 };
  const rankNames = { 1: "gray", 2: "yellow", 3: "green" };
  const letterStates = {};
  if (game) {
    for (const guess of game.guesses) {
      const letters = String(guess.word || "").split("");
      for (let i = 0; i < letters.length; i += 1) {
        const rank = ranks[guess.score[i]] || 0;
        if (rank > (letterStates[letters[i]] || 0)) letterStates[letters[i]] = rank;
      }
    }
  }
  for (const [key, btn] of keyButtons) {
    btn.disabled = keysDisabled;
    if (key === "ENTER" || key === "BACKSPACE") {
      btn.dataset.state = "idle";
      continue;
    }
    btn.dataset.state = letterStates[key] ? rankNames[letterStates[key]] : "idle";
  }
}

function statGridHtml(stats) {
  const labels = ["Played", "Win %", "Streak", "Max"];
  const titles = [
    "Daily rounds finished",
    "Percentage of daily rounds won",
    "Current daily win streak",
    "Best daily win streak",
  ];
  const values = [
    Number(stats.played || 0),
    Math.round(Number(stats.win_rate || 0)),
    Number(stats.current_streak || 0),
    Number(stats.max_streak || 0),
  ];
  return `<div class="stat-grid">${values
    .map(
      (value, index) =>
        `<div class="stat" title="${titles[index]}"><div class="stat-value">${esc(value)}</div><div class="stat-label">${labels[index]}</div></div>`
    )
    .join("")}</div>`;
}

function distributionHtml(stats, game) {
  const dist = stats.guess_distribution || {};
  const counts = [1, 2, 3, 4, 5, 6].map((guess) => Number(dist[String(guess)] || 0));
  const maxCount = Math.max(1, ...counts);
  const currentRow = game && game.finished && game.won && isTodayDaily(game) ? game.guesses_used : null;
  const rows = counts
    .map((count, index) => {
      const guessNo = index + 1;
      const width = count > 0 ? Math.max(8, Math.round((count / maxCount) * 100)) : 0;
      const label = `${count} ${count === 1 ? "win" : "wins"} in ${guessNo} ${guessNo === 1 ? "guess" : "guesses"}`;
      return `
        <div class="dist-row${currentRow === guessNo ? " current" : ""}" data-count="${count}">
          <span class="dist-guess">${guessNo}</span>
          <div class="dist-bar" role="img" aria-label="${esc(label)}"><div class="dist-fill" style="width:${width}%"></div></div>
          <span class="dist-count">${count}</span>
        </div>`;
    })
    .join("");
  return `<div class="dist-title"><span>Guess distribution</span></div>${rows}`;
}

function statsHintHtml(categoryGuess, finalGuess) {
  return `
    <h2 class="card-title">${ICONS.bulb}<span>Hints</span></h2>
    <ul class="stats-info-list">
      <li><strong>Guess 3</strong> unlocks the <strong>category only</strong> hint.</li>
      <li><strong>Final guess (6)</strong> unlocks the <strong>category + full description</strong> hint.</li>
      <li>Hints are free and optional. Neither hint reveals the answer word before the round ends.</li>
    </ul>
    <p class="legend-foot">Current schedule: category at guess ${categoryGuess} · full description at guess ${finalGuess}</p>`;
}

function statsLegendHtml() {
  return `
    <h2 class="card-title">${ICONS.sparkle}<span>Quick guide</span></h2>
    <ul class="legend-list">
      <li class="legend-row"><span class="mini-tile sm" data-state="green">B</span><span>Right letter, right spot</span></li>
      <li class="legend-row"><span class="mini-tile sm" data-state="yellow">O</span><span>Right letter, wrong spot</span></li>
      <li class="legend-row"><span class="mini-tile sm" data-state="gray">Z</span><span>Not in the word</span></li>
    </ul>
    <p class="legend-foot">6 guesses · 5 &amp; 6 letters · Daily, Archive &amp; Free play</p>`;
}

/** Fill the Stats tab for the selected word length (read-only view). */
function renderStatsTab() {
  const length = state.statsLength === 6 ? 6 : 5;
  const body = $("#statsBody");
  if (!body) return;
  let stats = emptyStats();
  let todayGame = null;
  if (state.store && state.user) {
    try {
      stats = state.store.getStats(state.user.id, length);
      const daily = state.store.getState(state.user.id, { length, mode: "daily", archivePuzzleNo: null });
      todayGame = daily && daily.game ? daily.game : null;
    } catch {
      stats = emptyStats();
    }
  }
  const note = stats.played
    ? "Only today's Daily puzzles add to stats and streaks; Archive and Free play stay out of the record."
    : "Finish today's Daily puzzle to start your stats and streak.";
  const storageNote =
    state.mode === "guest"
      ? "Demo stats are saved in this browser on this device."
      : "Stats are saved in this browser for your Discord profile on this device.";
  const customNote = state.customWordCount
    ? ` ${state.customWordCount} custom word${state.customWordCount === 1 ? "" : "s"} from the Demo Lab are active.`
    : "";
  body.innerHTML = `
    <h3 class="card-title">${ICONS.chart}<span>Daily stats · ${length} letters</span></h3>
    ${statGridHtml(stats)}
    ${distributionHtml(stats, todayGame)}
    <p class="dist-note">${note}</p>
    <p class="modal-note">${storageNote}${esc(customNote)}</p>`;

  document.querySelectorAll("#statsLengthToggle .seg-btn").forEach((btn) => {
    const active = Number(btn.dataset.statsLength) === length;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  const hintBox = $("#statsHint");
  if (hintBox) hintBox.innerHTML = statsHintHtml(hintUnlockGuess("category"), hintUnlockGuess("final"));
  const legendBox = $("#statsLegend");
  if (legendBox) legendBox.innerHTML = statsLegendHtml();
}

/** Switch between the Play tab (board/keyboard) and the Stats tab. */
function setActiveTab(tab) {
  const next = tab === "stats" ? "stats" : "play";
  state.activeTab = next;
  const playPanel = $("#playPanel");
  const statsPanel = $("#statsTab");
  const playBtn = $("#tabPlayBtn");
  const statsBtn = $("#tabStatsBtn");
  if (playPanel) playPanel.classList.toggle("hidden", next !== "play");
  if (statsPanel) statsPanel.classList.toggle("hidden", next !== "stats");
  if (playBtn) {
    playBtn.classList.toggle("active", next === "play");
    playBtn.setAttribute("aria-selected", next === "play" ? "true" : "false");
  }
  if (statsBtn) {
    statsBtn.classList.toggle("active", next === "stats");
    statsBtn.setAttribute("aria-selected", next === "stats" ? "true" : "false");
  }
  if (next === "stats") {
    state.statsLength = currentLength();
    renderStatsTab();
  } else {
    const board = $("#board");
    if (board) {
      try {
        board.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }
  }
}

/* ------------------------------------------------------------------ input */

function handleLetter(raw) {
  if (isLocked() || !state.game || state.game.finished) return;
  const letter = String(raw || "").toLowerCase();
  if (!/^[a-z]$/.test(letter)) return;
  const length = currentLength();
  if (state.typed.length >= length) return;
  state.typed += letter;
  state.feedback = null;
  renderBoard({ popCol: state.typed.length - 1 });
  renderMessage();
}

function handleBackspace() {
  if (isLocked() || !state.game || state.game.finished) return;
  if (!state.typed.length) return;
  state.typed = state.typed.slice(0, -1);
  state.feedback = null;
  renderBoard();
  renderMessage();
}

function handleVirtualKey(key) {
  if (key === "ENTER") submitGuess();
  else if (key === "BACKSPACE") handleBackspace();
  else handleLetter(key);
}

function onPhysicalKeyDown(event) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!state.booted) return;
  if (document.querySelector("dialog[open]")) return;
  const active = document.activeElement;
  const tag = active && active.tagName ? active.tagName : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (active && active.isContentEditable)) return;
  if (state.activeTab !== "play") return; // Stats tab: do not type into the hidden board

  if (event.key === "Enter") {
    if (tag === "BUTTON" || tag === "A") return;
    event.preventDefault();
    submitGuess();
    return;
  }
  if (event.key === "Backspace") {
    event.preventDefault();
    handleBackspace();
    return;
  }
  if (event.key.length === 1 && /^[a-zA-Z]$/.test(event.key)) {
    event.preventDefault();
    handleLetter(event.key);
  }
}

function buildKeyboard() {
  const kb = $("#keyboard");
  if (!kb) return;
  kb.innerHTML = "";
  keyButtons = new Map();
  for (const row of KEY_ROWS) {
    const rowEl = document.createElement("div");
    rowEl.className = "key-row";
    for (const key of row) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "key";
      btn.dataset.key = key;
      btn.dataset.state = "idle";
      if (key === "ENTER") {
        btn.classList.add("wide");
        btn.textContent = "Enter";
        btn.setAttribute("aria-label", "Enter — submit guess");
      } else if (key === "BACKSPACE") {
        btn.classList.add("wide");
        btn.innerHTML = ICONS.backspace;
        btn.setAttribute("aria-label", "Backspace — delete letter");
      } else {
        btn.textContent = key.toUpperCase();
        btn.setAttribute("aria-label", `Letter ${key.toUpperCase()}`);
      }
      btn.addEventListener("click", (event) => {
        handleVirtualKey(key);
        if (event.currentTarget && typeof event.currentTarget.blur === "function") {
          event.currentTarget.blur();
        }
      });
      keyButtons.set(key, btn);
      rowEl.appendChild(btn);
    }
    kb.appendChild(rowEl);
  }
}

function shakeCurrentRow() {
  const row = $(".board-row.row-active");
  if (!row) return;
  const tiles = Array.from(row.querySelectorAll(".tile"));
  tiles.forEach((tile) => tile.classList.remove("shake"));
  void row.offsetWidth;
  tiles.forEach((tile) => tile.classList.add("shake"));
  window.setTimeout(() => tiles.forEach((tile) => tile.classList.remove("shake")), 460);
}

/* ---------------------------------------------------------------- actions */

async function submitGuess() {
  if (!state.game || state.game.finished || isLocked()) return;
  // Easter egg: typing KKKKK and pressing Enter unlocks and opens Free play
  // without using a guess or changing the current Daily/Archive round.
  if (state.typed.toLowerCase() === "kkkkk") {
    state.typed = "";
    state.feedback = null;
    renderBoard();
    openFreePlayEasterEgg();
    return;
  }
  const length = currentLength();
  if (state.typed.length < length) {
    state.feedback = {
      text: `Not enough letters — guesses are ${length} letters.`,
      tone: "error",
    };
    renderMessage();
    shakeCurrentRow();
    return;
  }
  const guess = state.typed;
  state.requestInFlight = true;
  state.busyAction = "guess";
  state.feedback = null;
  renderActions();
  renderKeyboard();

  let res;
  try {
    res = await api("/api/game/guess", { method: "POST", body: { guess } });
  } catch (err) {
    state.requestInFlight = false;
    state.busyAction = null;
    if (err && err.status === 401) {
      handleSessionLost();
      return;
    }
    state.feedback = { text: (err && err.message) || "Could not submit that guess. Try again.", tone: "error" };
    renderAll();
    shakeCurrentRow();
    return;
  }

  state.requestInFlight = false;
  state.busyAction = null;
  const rowIndex = res.game.guesses_used - 1;
  state.typed = "";
  state.game = res.game;
  state.stats = res.stats;
  if (res.view) state.view = res.view;
  if (res.outcome && res.outcome.completed) state.resultDismissed = false;

  if (prefersReducedMotion()) {
    state.revealing = false;
    state.animatedRow = null;
    renderAll();
    return;
  }

  state.revealing = true;
  state.animatedRow = { gameId: res.game.id, index: rowIndex };
  renderAll({ animateRow: rowIndex });
  const wordLen = res.game.word_length || length;
  const delay = REVEAL_STAGGER_MS * (wordLen - 1) + REVEAL_TILE_MS + 60;
  window.clearTimeout(state.revealTimer);
  state.revealTimer = window.setTimeout(finishReveal, delay);
}

function finishReveal() {
  state.revealTimer = null;
  state.revealing = false;
  state.animatedRow = null;
  renderAll();
}

async function useHint() {
  if (!state.game || state.game.finished || !state.game.can_hint || isLocked()) return;
  state.requestInFlight = true;
  state.busyAction = "hint";
  renderActions();
  try {
    const res = await api("/api/game/hint", { method: "POST" });
    state.requestInFlight = false;
    state.busyAction = null;
    state.game = res.game;
    state.stats = res.stats;
    const finalGuess = hintUnlockGuess("final");
    state.feedback = res.game.hint_level >= 2
      ? { text: "Final hint revealed — category and full description unlocked.", tone: "hint" }
      : { text: `Category hint revealed — the full description unlocks on guess ${finalGuess}.`, tone: "hint" };
    renderAll();
  } catch (err) {
    state.requestInFlight = false;
    state.busyAction = null;
    if (err && err.status === 401) {
      handleSessionLost();
      return;
    }
    state.feedback = { text: (err && err.message) || "Could not reveal a hint.", tone: "error" };
    renderAll();
  }
}

function openConfirmGiveUp() {
  if (!state.game || state.game.finished || isLocked()) return;
  const textEl = $("#confirmText");
  if (textEl) {
    textEl.textContent = isTodayDaily()
      ? "The answer will be revealed and this Daily round counts as a loss on your stats."
      : "The answer will be revealed. Archive and Free play rounds don't affect your daily stats.";
  }
  openModal($("#confirmDialog"), $("#confirmCancelBtn"));
}

async function performGiveUp() {
  if (!state.game || state.game.finished || isLocked()) return;
  state.requestInFlight = true;
  state.busyAction = "giveup";
  state.feedback = null;
  renderActions();
  try {
    const res = await api("/api/game/giveup", { method: "POST" });
    state.requestInFlight = false;
    state.busyAction = null;
    state.game = res.game;
    state.stats = res.stats;
    state.typed = "";
    state.feedback = null;
    state.resultDismissed = false;
    renderAll();
  } catch (err) {
    state.requestInFlight = false;
    state.busyAction = null;
    if (err && err.status === 401) {
      handleSessionLost();
      return;
    }
    state.feedback = { text: (err && err.message) || "Could not end the round.", tone: "error" };
    renderAll();
  }
}

/** Switch Daily / Free play / Archive or 5 / 6 letters. */
async function switchView(patch = {}) {
  if (isLocked() || state.busyAction) return;
  const next = { ...state.view, ...patch };
  state.requestInFlight = true;
  state.busyAction = "new";
  state.feedback = null;
  state.typed = "";
  renderModeBar();
  renderActions();
  try {
    await loadView(next);
    state.requestInFlight = false;
    state.busyAction = null;
    renderAll();
  } catch (err) {
    state.requestInFlight = false;
    state.busyAction = null;
    if (err && err.status === 401) {
      handleSessionLost();
      return;
    }
    state.feedback = { text: (err && err.message) || "Could not change game mode.", tone: "error" };
    renderAll();
  }
}

async function playAgain() {
  if (isLocked() || state.busyAction) return;
  const action = primaryActionFor();
  if (action.type === "stats") {
    setActiveTab("stats");
    return;
  }
  const btn = $("#playAgainBtn");
  if (btn) {
    btn.disabled = true;
    const label = btn.querySelector("span");
    if (label) label.textContent = "Starting…";
  }
  const nextView = action.type === "free-new"
    ? { ...state.view, mode: "free", archivePuzzleNo: null }
    : { ...state.view, mode: "daily", archivePuzzleNo: null };

  state.requestInFlight = true;
  state.busyAction = "new";
  state.feedback = null;
  renderModeBar();
  renderActions();
  try {
    await loadView(nextView);
    state.requestInFlight = false;
    state.busyAction = null;
    renderAll();
  } catch (err) {
    state.requestInFlight = false;
    state.busyAction = null;
    if (err && err.status === 401) {
      handleSessionLost();
      return;
    }
    state.feedback = { text: (err && err.message) || "Could not start a new round.", tone: "error" };
    if (btn && btn.isConnected) {
      btn.disabled = false;
      const label = btn.querySelector("span");
      if (label) label.textContent = action.label;
    }
    renderMessage();
  }
}

/** Toggle Normal (Wordle dictionary accepted) <-> Hard Mode (Absolverdle words only). */
async function toggleDifficulty() {
  if (isLocked() || state.busyAction) return;
  const next = state.difficulty === "hard" ? "normal" : "hard";
  try {
    const res = await api("/api/difficulty", { method: "POST", body: { difficulty: next } });
    state.difficulty = res.difficulty === "hard" ? "hard" : "normal";
    state.feedback = state.difficulty === "hard"
      ? { text: "Hard Mode on — guesses must be Absolverdle list words.", tone: "hint" }
      : { text: "Normal mode on — Wordle dictionary words are accepted too.", tone: "info" };
  } catch (err) {
    state.feedback = { text: (err && err.message) || "Could not change guess mode.", tone: "error" };
  }
  renderAll();
}

/* ----------------------------------------------------------------- archive */

function renderArchiveModal(length = state.view.length) {
  const body = $("#archiveBody");
  if (!body || !state.store) return;
  state.archiveModalLength = length === 6 ? 6 : 5;
  const data = state.store.archiveList(state.user.id, state.archiveModalLength);
  const isArchiveView = state.view.mode === "archive";
  const rows = data.items
    .map((item) => {
      const active = isArchiveView && state.view.archivePuzzleNo === item.puzzle_no && state.view.length === data.length;
      let statusLabel = "Not played";
      let cta = "Play";
      if (item.status === "won") {
        statusLabel = `Solved ${item.guesses_used}/6`;
        cta = "View";
      } else if (item.status === "lost") {
        statusLabel = "Lost";
        cta = "View";
      } else if (item.status === "playing") {
        statusLabel = `In progress · ${item.guesses_used}/6`;
        cta = "Resume";
      }
      return `
        <button class="archive-row${active ? " active" : ""}" type="button" data-archive-puzzle="${item.puzzle_no}" data-archive-length="${data.length}">
          <span class="archive-no">#${item.puzzle_no}</span>
          <span class="archive-date">${esc(formatDateLabel(item.date))}</span>
          <span class="archive-status" data-status="${esc(item.status)}">${esc(statusLabel)}</span>
          <span class="archive-cta">${cta}</span>
        </button>`;
    })
    .join("");

  body.innerHTML = `
    <div class="archive-tabs segmented" role="group" aria-label="Archive word length">
      <button class="seg-btn${data.length === 5 ? " active" : ""}" type="button" data-archive-length-tab="5" aria-pressed="${data.length === 5}">5<span class="seg-long"> letters</span></button>
      <button class="seg-btn${data.length === 6 ? " active" : ""}" type="button" data-archive-length-tab="6" aria-pressed="${data.length === 6}">6<span class="seg-long"> letters</span></button>
    </div>
    <p class="archive-intro">Replay past Daily puzzles. Archive rounds are saved here, but they don't change your daily stats or streak. Today's puzzle is <strong>Daily #${data.today_puzzle}</strong>.</p>
    ${data.items.length
      ? `<div class="archive-list" role="list">${rows}</div>`
      : `<div class="archive-empty"><strong>No archived puzzles yet.</strong><span>The Archive fills up one puzzle per day after Daily #${data.today_puzzle}. Come back tomorrow!</span></div>`}
  `;
}

function openArchiveDialog() {
  if (isLocked() || state.busyAction) return;
  renderArchiveModal(state.view.length);
  openModal($("#archiveDialog"), $("#archiveDialog [data-close-dialog]"));
}

async function chooseArchivePuzzle(puzzleNo, length) {
  const dialog = $("#archiveDialog");
  closeModal(dialog);
  await switchView({ length: Number(length) === 6 ? 6 : 5, mode: "archive", archivePuzzleNo: Number(puzzleNo) });
}

/* ------------------------------------------------------------ auto-share */

function autoShareEnabled() {
  try {
    const value = window.localStorage.getItem(AUTO_SHARE_ENABLED_KEY);
    if (value === null) return true;
    return !(value === "0" || value === "false");
  } catch {
    return true;
  }
}

function setAutoShareEnabled(enabled) {
  try {
    window.localStorage.setItem(AUTO_SHARE_ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore storage errors */
  }
}

function autoSharePosted() {
  try {
    const raw = window.localStorage.getItem(AUTO_SHARE_POSTED_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function markAutoSharePosted(key) {
  try {
    const posted = autoSharePosted();
    posted[key] = new Date().toISOString();
    const keys = Object.keys(posted).sort();
    while (keys.length > 200) {
      const oldest = keys.shift();
      delete posted[oldest];
    }
    window.localStorage.setItem(AUTO_SHARE_POSTED_KEY, JSON.stringify(posted));
  } catch {
    /* ignore storage errors */
  }
}

function storedWebhookUrl() {
  try {
    const raw = window.localStorage.getItem(WEBHOOK_STORAGE_KEY);
    return raw && parseWebhookUrl(raw) ? raw.trim() : "";
  } catch {
    return "";
  }
}

/** Webhook used for automatic result sharing. Signed-in Discord players can
 *  use GROUP_WEBHOOK_URL from config.js; guests can test once they have saved a
 *  webhook in the Group results dialog (so a public demo site cannot be spammed
 *  by anonymous visitors when config.js contains a channel webhook). */
function autoShareWebhookUrl() {
  const stored = storedWebhookUrl();
  if (stored) return stored;
  if (state.mode === "discord" && state.config && state.config.group_webhook_url) {
    return state.config.group_webhook_url;
  }
  return "";
}

function setShareNote(text, tone = "info") {
  state.shareNote = text ? { text, tone } : null;
  const el = $("#resultShareNote");
  if (!el) return;
  el.textContent = text || "";
  el.dataset.tone = tone;
  el.classList.toggle("hidden", !text);
}

/* ------------------------------------------------------- server bot panel */

function botInstallUrl() {
  if (!state.config) return "";
  return state.config.bot_install_url || normalizeInstallUrl("", state.config.client_id);
}

/** Update the Group results dialog's per-server bot panel (and hide the demo
 *  webhook controls when the bot backend is handling server sharing). */
function updateServerPanel() {
  const title = $("#serverShareTitle");
  const detail = $("#serverShareDetail");
  const statusEl = $("#serverStatus");
  const toggleRow = $("#serverAutoShareRow");
  const toggle = $("#serverAutoShareToggle");
  const channel = $("#serverAutoShareChannel");
  const install = $("#installBotLink");
  const webhookTools = $("#webhookTools");
  const url = botInstallUrl();
  if (install) {
    install.classList.toggle("hidden", !url);
    if (url) install.href = url;
  }
  if (webhookTools) webhookTools.classList.toggle("hidden", botConfigured());
  const setText = (headline, body, status = "", tone = "info") => {
    if (title) title.textContent = headline;
    if (detail) detail.textContent = body;
    if (statusEl) {
      statusEl.textContent = status;
      statusEl.dataset.tone = tone;
    }
  };
  const hideToggle = () => {
    if (toggleRow) toggleRow.classList.add("hidden");
    if (toggle) {
      toggle.checked = false;
      toggle.disabled = true;
    }
  };

  if (!state.config || !state.config.bot_api_url) {
    hideToggle();
    setText(
      "Server results with the Absolverdle bot",
      "Server sharing turns on once the bot backend is connected. Each Discord server then gets its own results channel, and players choose whether to share each Daily result.",
      state.mode === "guest" ? "This demo page can still use the optional webhook below for testing." : ""
    );
    return;
  }
  if (state.mode !== "discord") {
    hideToggle();
    setText(
      "Server results share inside Discord",
      "Add Absolverdle to a Discord server and launch it there. Each server has its own results channel, and players choose whether to share each Daily result.",
      "This demo page can still use the optional webhook below for testing."
    );
    return;
  }
  if (!state.guildId) {
    hideToggle();
    setText(
      "Launch from a server to share results",
      "You're playing outside a Discord server, so there's no server results channel to post to. Open Absolverdle from a server where the bot is installed."
    );
    return;
  }
  if (!state.guildStatus) {
    if (state.guildStatusError) {
      hideToggle();
      setText("Couldn't check this server's sharing settings", state.guildStatusError, state.guildStatusError, "error");
    } else {
      hideToggle();
      setText(
        "Checking this server…",
        "Looking up this server's Absolverdle results channel.",
        "Checking…"
      );
    }
    return;
  }
  const summary = guildShareSummary(state.guildStatus);
  if (title) title.textContent = summary.headline;
  if (detail) detail.textContent = summary.detail;
  if (toggleRow) toggleRow.classList.toggle("hidden", !summary.configured);
  if (toggle) {
    toggle.disabled = Boolean(state.guildStatusLoading) || !summary.configured;
    toggle.checked = Boolean(state.guildStatus.auto_share);
  }
  if (channel) channel.textContent = summary.channelLabel || "this server's results channel";
  if (statusEl) {
    statusEl.textContent = state.guildStatusLoading ? "Refreshing server status…" : state.guildStatusError || "";
    statusEl.dataset.tone = state.guildStatusError ? "error" : "info";
  }
}

/** Save the player's own auto-share opt-in for this server (default is off). */
async function onServerAutoShareChange() {
  const toggle = $("#serverAutoShareToggle");
  if (!toggle || !botConfigured()) return;
  const wanted = toggle.checked;
  const statusEl = $("#serverStatus");
  toggle.disabled = true;
  if (statusEl) {
    statusEl.textContent = wanted ? "Turning on auto-share for this server…" : "Turning off auto-share for this server…";
    statusEl.dataset.tone = "info";
  }
  try {
    const res = await setServerAutoShare(state.config.bot_api_url, state.guildId, state.discordToken, wanted);
    state.guildStatus = { ...(state.guildStatus || {}), ...res, auto_share: Boolean(res.auto_share) };
    state.guildStatusError = null;
    if (res.auto_share) state.botAutoFailedKey = null;
    updateServerPanel();
    if (statusEl) {
      statusEl.textContent = res.auto_share
        ? "Auto-share is on for you in this server."
        : "Auto-share is off. You can still use Share to this server on each Daily result.";
      statusEl.dataset.tone = res.auto_share ? "success" : "info";
    }
    if (res.auto_share) maybeAutoShareCurrentResult();
  } catch (err) {
    toggle.checked = !wanted;
    state.guildStatusError = describeShareError(err);
    updateServerPanel();
    if (statusEl) {
      statusEl.textContent = state.guildStatusError;
      statusEl.dataset.tone = "error";
    }
  } finally {
    const current = $("#serverAutoShareToggle");
    if (current) current.disabled = Boolean(state.guildStatusLoading) || !state.guildStatus || !state.guildStatus.configured;
  }
}

/* ------------------------------------------------------------ bot server sharing */

function botConfigured() {
  return Boolean(
    state.mode === "discord" &&
    state.config &&
    state.config.bot_api_url &&
    state.discordToken &&
    state.guildId &&
    state.user &&
    String(state.user.id).startsWith("discord:")
  );
}

function botShareKeyFor(game) {
  if (!game || game.mode !== "daily" || !game.puzzle_no) return "";
  return `${state.guildId || "guild"}:${resultShareKey(game.puzzle_no, game.word_length || 5)}`;
}

function botSharePosted() {
  try {
    const raw = window.localStorage.getItem(BOT_SHARE_POSTED_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function markBotSharePosted(key) {
  try {
    const posted = botSharePosted();
    posted[key] = new Date().toISOString();
    const keys = Object.keys(posted).sort();
    while (keys.length > 200) {
      const oldest = keys.shift();
      delete posted[oldest];
    }
    window.localStorage.setItem(BOT_SHARE_POSTED_KEY, JSON.stringify(posted));
  } catch {
    /* ignore storage errors */
  }
}

/** Fetch this server's Absolverdle results-channel status (per-guild). */
async function refreshGuildStatus() {
  if (!botConfigured()) {
    state.guildStatus = null;
    state.guildStatusError = null;
    updateServerPanel();
    return null;
  }
  if (state.guildStatusLoading) return state.guildStatus;
  state.guildStatusLoading = true;
  updateServerPanel();
  try {
    const status = await getGuildStatus(state.config.bot_api_url, state.guildId, state.discordToken, currentLength());
    state.guildStatus = status;
    state.guildStatusError = null;
  } catch (err) {
    console.warn("Could not load server sharing status:", err);
    state.guildStatusError = describeShareError(err);
  } finally {
    state.guildStatusLoading = false;
    updateServerPanel();
    maybeAutoShareCurrentResult();
  }
  return state.guildStatus;
}

/** Build up to three player cards for this server's result image from the
 *  stored Daily results plus the current player's fresh result. */
function sharedCardPlayersFor(game, existingPlayers = []) {
  const current = playerFromGame({ user: state.user, game, stats: state.stats });
  const discordId = state.mode === "discord" && state.user && String(state.user.id).startsWith("discord:")
    ? String(state.user.id).slice("discord:".length)
    : String(current.id);
  const length = Number(game.word_length) === 6 ? 6 : 5;
  const byId = new Map();
  for (const row of Array.isArray(existingPlayers) ? existingPlayers : []) {
    if (!row || !row.user_id) continue;
    const id = String(row.user_id);
    const guesses = Number(row.guesses_used) || 0;
    const won = Boolean(row.won);
    byId.set(id, {
      id,
      name: row.name || "Player",
      avatarUrl: row.avatar_url || null,
      streak: 0,
      status: won ? "won" : "lost",
      won,
      finished: true,
      scoreLabel: won ? `${guesses}/6` : "X/6",
      guessesUsed: guesses,
      rows: Array.isArray(row.rows) ? row.rows : [],
      length: Number(row.length) === 6 ? 6 : 5,
    });
  }
  byId.set(discordId, { ...current, id: discordId, length });
  return Array.from(byId.values())
    .sort((a, b) => (Number(b.won) - Number(a.won)) || (a.guessesUsed - b.guessesUsed) || String(a.name).localeCompare(String(b.name)))
    .slice(0, 3);
}

/** Share the finished Daily result to the results channel of the Discord server
 *  the Activity was launched from. Manual shares are always allowed when the
 *  server is configured; automatic shares require the player's backend-stored
 *  opt-in (off by default). */
async function shareCurrentResultToServer({ automatic = false } = {}) {
  if (!state.booted || state.revealing || state.botSharing || !state.store) return false;
  if (!botConfigured()) return false;
  const game = state.game;
  if (!game || !game.finished || state.revealing) return false;
  if (state.view.mode !== "daily" || game.mode !== "daily" || game.puzzle_no !== state.today.puzzleNo) return false;
  const key = botShareKeyFor(game);
  if (!key || state.botShareKey === key) return false;
  if (automatic) {
    if (!state.guildStatus || !state.guildStatus.configured || !state.guildStatus.auto_share) return false;
    if (state.botAutoFailedKey === key) return false;
    if (botSharePosted()[key]) return false;
  }

  state.botShareKey = key;
  state.botSharing = true;
  if (automatic) {
    setShareNote("Sharing your result to this server automatically…", "info");
  } else {
    state.botAutoFailedKey = null;
    setShareNote("Sharing your result to this server…", "info");
  }
  renderResult();
  try {
    const status = await getGuildStatus(state.config.bot_api_url, state.guildId, state.discordToken, game.word_length);
    state.guildStatus = status;
    state.guildStatusError = null;
    updateServerPanel();
    if (automatic && (!status || !status.configured || !status.auto_share)) {
      state.botAutoFailedKey = key;
      return false;
    }
    const players = sharedCardPlayersFor(game, status && status.players);
    const canvas = document.createElement("canvas");
    await renderGroupCard(canvas, {
      title: `Absolverdle No. ${game.puzzle_no}`,
      players,
      length: game.word_length,
    });
    const blob = await canvasToBlob(canvas);
    const cardPngBase64 = await blobToBase64(blob);
    const payload = buildResultRequest({
      guildId: state.guildId,
      game,
      difficulty: state.difficulty,
      cardPngBase64,
      cardWidth: canvas.width,
      cardHeight: canvas.height,
    });
    const res = await shareResultToServer(state.config.bot_api_url, state.discordToken, payload);
    markBotSharePosted(key);
    state.botAutoFailedKey = null;
    if (state.game && botShareKeyFor(state.game) === key) {
      setShareNote(
        res && res.edited
          ? "Result updated in this server's results ✓"
          : automatic
            ? "Result shared to this server automatically ✓"
            : "Result shared to this server ✓",
        "success"
      );
    }
    // Refresh counts/status in the background; posted-map dedupe stops any loop.
    refreshGuildStatus();
    return true;
  } catch (err) {
    console.warn("Server share failed:", err);
    const message = describeShareError(err);
    if (automatic) state.botAutoFailedKey = key;
    if (state.game && botShareKeyFor(state.game) === key) setShareNote(message, "error");
    return false;
  } finally {
    state.botSharing = false;
    state.botShareKey = null;
    if (state.game) renderResult();
  }
}

/** Automatically post a finished today's-Daily result (with generated card) to
 *  Discord: through the server bot backend when configured, otherwise via the
 *  legacy webhook snapshot (demo/testing). Fires once per completed Daily
 *  puzzle/length and never for archive or free-play rounds. */
async function maybeAutoShareCurrentResult() {
  if (!state.booted || state.revealing || state.autoSharing || !state.store) return;
  const game = state.game;
  if (!game || !game.finished || state.revealing) return;
  if (state.view.mode !== "daily" || game.mode !== "daily" || game.puzzle_no !== state.today.puzzleNo) return;

  if (botConfigured()) {
    if (state.guildStatusLoading) return;
    if (!state.guildStatus) {
      if (!state.guildStatusError) refreshGuildStatus();
      return;
    }
    if (!state.guildStatus.configured || !state.guildStatus.auto_share) return;
    if (state.botSharing || state.botShareKey) return;
    const key = botShareKeyFor(game);
    if (!key || state.botAutoFailedKey === key || botSharePosted()[key]) return;
    await shareCurrentResultToServer({ automatic: true });
    return;
  }

  if (!autoShareEnabled()) return;
  if (state.autoShareFailedKey === game.key) return;
  const webhook = autoShareWebhookUrl();
  if (!webhook) return;
  if (autoSharePosted()[game.key]) return;
  if (state.autoShareKey === game.key) return;

  state.autoShareKey = game.key;
  state.autoSharing = true;
  setShareNote("Sharing your result to Discord…", "info");
  try {
    const player = playerFromGame({ user: state.user, game, stats: state.stats });
    const canvas = document.createElement("canvas");
    await renderGroupCard(canvas, {
      title: `Absolverdle No. ${game.puzzle_no}`,
      players: [player],
      length: game.word_length,
    });
    const blob = await canvasToBlob(canvas);
    const discordId = state.mode === "discord" && state.user && String(state.user.id).startsWith("discord:")
      ? String(state.user.id).slice("discord:".length)
      : null;
    const payload = buildGroupMessagePayload({
      players: [player],
      puzzleNo: game.puzzle_no,
      length: game.word_length,
      dateLabel: formatDateLabel(game.puzzle_date),
      playNowUrl: buildPlayNowUrl(state.config.client_id, siteUrl()),
      demo: false,
      mentionUserId: discordId,
    });
    await postGroupResult({ webhookUrl: webhook, payload, blob });
    markAutoSharePosted(game.key);
    if (state.game && state.game.key === game.key) {
      setShareNote("Result shared to Discord automatically ✓", "success");
    }
  } catch (err) {
    console.warn("Auto-share failed:", err);
    state.autoShareFailedKey = game.key;
    if (state.game && state.game.key === game.key) {
      setShareNote("Couldn't auto-share to Discord — open Group results to check the webhook.", "error");
    }
  } finally {
    state.autoSharing = false;
    state.autoShareKey = null;
  }
}

/* ------------------------------------------------------------ group results */

function setGroupStatus(text, tone = "info") {
  const el = $("#groupStatus");
  if (!el) return;
  el.textContent = text || "";
  el.dataset.tone = tone;
}

function updateGroupButtons() {
  const input = $("#webhookInput");
  const valid = Boolean(parseWebhookUrl(input ? input.value : ""));
  const postBtn = $("#postGroupBtn");
  const downloadBtn = $("#downloadGroupBtn");
  const refreshBtn = $("#refreshGroupBtn");
  if (postBtn) {
    postBtn.disabled = state.groupPosting || !valid;
    postBtn.title = valid ? "Post this demo group snapshot to your Discord webhook" : "Paste a valid Discord webhook URL first";
  }
  if (downloadBtn) downloadBtn.disabled = state.groupPosting || !state.groupPreviewPlayers.length;
  if (refreshBtn) refreshBtn.disabled = state.groupPosting;
}

function groupPlayersForPreview() {
  const length = currentLength();
  const today = state.store.todayInfo();
  // Read-only: getState never writes prefs, so previewing does not change the player's current mode.
  const daily = state.store.getState(state.user.id, { length, mode: "daily", archivePuzzleNo: null });
  const realPlayer = daily.game && daily.game.finished
    ? playerFromGame({ user: state.user, game: daily.game, stats: daily.stats })
    : null;
  return { length, today, players: demoPlayers(length, realPlayer), realPlayer };
}

async function refreshGroupPreview() {
  const canvas = $("#groupCanvas");
  if (!canvas) return;
  const ctx = groupPlayersForPreview();
  state.groupPreviewPlayers = ctx.players;
  await renderGroupCard(canvas, {
    title: `Absolverdle No. ${ctx.today.puzzleNo}`,
    players: ctx.players,
    length: ctx.length,
  });
  updateGroupButtons();
  return ctx;
}

async function openGroupDialog() {
  const dialog = $("#groupDialog");
  if (!dialog) return;
  const input = $("#webhookInput");
  if (input && !input.value.trim()) {
    input.value = webhookUrlFromConfigOrStorage(state.config, browserStorage());
  }
  const autoToggle = $("#autoShareToggle");
  if (autoToggle) autoToggle.checked = autoShareEnabled();
  updateServerPanel();
  if (botConfigured()) refreshGuildStatus();
  // File downloads are unavailable inside the Discord Activity iframe.
  const downloadBtn = $("#downloadGroupBtn");
  if (downloadBtn) downloadBtn.classList.toggle("hidden", state.mode === "discord");
  setGroupStatus("");
  openModal(dialog, dialog.querySelector("[data-close-dialog]"));
  try {
    await refreshGroupPreview();
  } catch (err) {
    console.warn("Could not render group preview:", err);
    setGroupStatus("Could not render the result card preview in this browser.", "error");
    updateGroupButtons();
  }
}

async function downloadGroupCard() {
  if (state.groupPosting) return;
  try {
    if (!state.groupPreviewPlayers.length) await refreshGroupPreview();
    const canvas = $("#groupCanvas");
    const blob = await canvasToBlob(canvas);
    downloadBlob(blob, `absolverdle-group-${state.store.todayInfo().puzzleNo}.png`);
    setGroupStatus("Result card image downloaded.", "success");
  } catch (err) {
    setGroupStatus(err.message || "Could not create the result image.", "error");
  }
}

async function postGroupToDiscord() {
  if (state.groupPosting) return;
  const input = $("#webhookInput");
  const raw = input ? input.value.trim() : "";
  if (!parseWebhookUrl(raw)) {
    setGroupStatus("Enter a valid Discord webhook URL first (https://discord.com/api/webhooks/...).", "error");
    return;
  }
  state.groupPosting = true;
  updateGroupButtons();
  setGroupStatus("Rendering the result card and posting to Discord…", "info");
  try {
    try {
      window.localStorage.setItem(WEBHOOK_STORAGE_KEY, raw);
    } catch {
      /* ignore storage errors */
    }
    const ctx = await refreshGroupPreview();
    const blob = await canvasToBlob($("#groupCanvas"));
    const payload = buildGroupMessagePayload({
      players: ctx.players,
      puzzleNo: ctx.today.puzzleNo,
      length: ctx.length,
      dateLabel: formatDateLabel(ctx.today.date),
      playNowUrl: buildPlayNowUrl(state.config.client_id, siteUrl()),
      demo: true,
    });
    const result = await postGroupResult({ webhookUrl: raw, payload, blob });
    setGroupStatus(
      result.usedFallback
        ? "Posted to Discord using a plain link fallback. Check your channel!"
        : "Posted to Discord! Check your channel for the demo group result and Play now! button.",
      "success"
    );
  } catch (err) {
    console.error("Group webhook post failed:", err);
    setGroupStatus((err && err.message) || "Could not post to Discord. Check the webhook URL and try again.", "error");
  } finally {
    state.groupPosting = false;
    updateGroupButtons();
  }
}

async function downloadMyResultImage(event) {
  const game = state.game;
  if (!game || !game.finished) return;
  const btn = event && event.currentTarget;
  if (btn) btn.disabled = true;
  try {
    const player = playerFromGame({ user: state.user, game, stats: state.stats });
    const canvas = document.createElement("canvas");
    const title = game.mode === "daily" ? `Absolverdle No. ${game.puzzle_no}` : "Absolverdle Free Play";
    await renderGroupCard(canvas, { title, players: [player], length: game.word_length });
    const blob = await canvasToBlob(canvas);
    const filename = game.mode === "daily"
      ? `absolverdle-${game.puzzle_no}-${game.word_length}letters.png`
      : `absolverdle-free-${game.word_length}letters.png`;
    downloadBlob(blob, filename);
    state.feedback = { text: "Result image downloaded!", tone: "success" };
  } catch (err) {
    console.error("Result image failed:", err);
    state.feedback = { text: "Couldn't create the result image. Try again.", tone: "error" };
  } finally {
    if (btn && btn.isConnected) btn.disabled = false;
    renderMessage();
  }
}

/* --------------------------------------------------------------- share/copy */

function buildShareText(game) {
  const rows = game.guesses
    .map((guess) => (guess.score || []).map((score) => SCORE_EMOJI[score] || "⬛").join(""))
    .join("\n");
  const scoreLabel = game.won ? `${game.guesses_used}/${game.max_guesses}` : `X/${game.max_guesses}`;
  const length = game.word_length || 5;
  let title;
  if (game.mode === "daily" && game.puzzle_no) {
    title = state.view.mode === "archive"
      ? `Absolverdle Archive #${game.puzzle_no} · ${length} letters`
      : `Absolverdle #${game.puzzle_no} · ${length} letters`;
  } else {
    title = `Absolverdle Free Play · ${length} letters`;
  }
  return `${title} · ${scoreLabel}\n${rows}`;
}

function legacyCopy(text) {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyResult(event) {
  const game = state.game;
  if (!game || !game.finished) return;
  const text = buildShareText(game);
  let copied = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) copied = legacyCopy(text);
  const btn = (event && event.currentTarget) || $("#copyBtn");
  if (copied) {
    state.feedback = { text: "Result copied — paste it in chat!", tone: "success" };
    if (btn) {
      const label = btn.querySelector("span");
      if (label) label.textContent = "Copied!";
      btn.disabled = true;
      window.setTimeout(() => {
        if (!btn.isConnected) return;
        const current = btn.querySelector("span");
        if (current) current.textContent = "Copy result";
        btn.disabled = false;
      }, 2200);
    }
  } else {
    state.feedback = { text: "Couldn't copy automatically. Try again.", tone: "error" };
  }
  renderMessage();
}

/* ----------------------------------------------------------------- modals */

function openModal(dialog, focusTarget) {
  if (!dialog) return;
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
  const target = focusTarget || dialog.querySelector("[data-close-dialog]");
  if (target) {
    window.setTimeout(() => {
      try {
        target.focus();
      } catch {
        /* ignore */
      }
    }, 30);
  }
}

function closeModal(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === "function" && dialog.open) dialog.close();
  else dialog.removeAttribute("open");
}

function onDialogClosed() {
  // Return keyboard control to the board after the browser restores focus to
  // the button that opened the dialog.
  window.setTimeout(() => {
    if (document.querySelector("dialog[open]")) return;
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === "function") active.blur();
    const board = $("#board");
    if (board && state.booted) {
      try {
        board.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }
    // If the player just saved/enabled a webhook while a finished Daily result is
    // showing, share it now (guarded so it only ever posts once).
    maybeAutoShareCurrentResult();
  }, 0);
}

function bindEvents() {
  const tabPlayBtn = $("#tabPlayBtn");
  if (tabPlayBtn) tabPlayBtn.addEventListener("click", () => setActiveTab("play"));
  const tabStatsBtn = $("#tabStatsBtn");
  if (tabStatsBtn) tabStatsBtn.addEventListener("click", () => setActiveTab("stats"));
  const statsBackBtn = $("#statsBackBtn");
  if (statsBackBtn) statsBackBtn.addEventListener("click", () => setActiveTab("play"));
  const statsLengthToggle = $("#statsLengthToggle");
  if (statsLengthToggle) {
    statsLengthToggle.addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-stats-length]");
      if (!btn) return;
      btn.blur();
      state.statsLength = Number(btn.dataset.statsLength) === 6 ? 6 : 5;
      renderStatsTab();
    });
  }
  const helpBtn = $("#helpBtn");
  if (helpBtn) helpBtn.addEventListener("click", () => openModal($("#helpDialog")));
  const groupBtn = $("#groupBtn");
  if (groupBtn) groupBtn.addEventListener("click", openGroupDialog);
  const retryBtn = $("#retryBtn");
  if (retryBtn) retryBtn.addEventListener("click", () => window.location.reload());

  const lengthToggle = $("#lengthToggle");
  if (lengthToggle) {
    lengthToggle.addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-length]");
      if (!btn || btn.disabled) return;
      const length = Number(btn.dataset.length) === 6 ? 6 : 5;
      btn.blur();
      if (length === currentLength() && state.view.mode !== "archive") return;
      switchView({ ...state.view, length });
    });
  }
  const difficultyBtn = $("#difficultyBtn");
  if (difficultyBtn) {
    difficultyBtn.addEventListener("click", () => {
      difficultyBtn.blur();
      toggleDifficulty();
    });
  }
  const modeToggle = $("#modeToggle");
  if (modeToggle) {
    modeToggle.addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-mode]");
      if (!btn || btn.disabled) return;
      const mode = btn.dataset.mode;
      btn.blur();
      if (mode === "archive") {
        openArchiveDialog();
        return;
      }
      if (mode === "free") {
        switchView({ ...state.view, mode: "free", archivePuzzleNo: null });
        return;
      }
      switchView({ ...state.view, mode: "daily", archivePuzzleNo: null });
    });
  }
  const archiveBanner = $("#archiveBanner");
  if (archiveBanner) {
    archiveBanner.addEventListener("click", (event) => {
      const btn = event.target.closest("#backToTodayBtn");
      if (btn) {
        btn.blur();
        switchView({ ...state.view, mode: "daily", archivePuzzleNo: null });
      }
    });
  }
  const archiveBody = $("#archiveBody");
  if (archiveBody) {
    archiveBody.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-archive-length-tab]");
      if (tab) {
        renderArchiveModal(Number(tab.dataset.archiveLengthTab) === 6 ? 6 : 5);
        return;
      }
      const row = event.target.closest("[data-archive-puzzle]");
      if (row) chooseArchivePuzzle(row.dataset.archivePuzzle, row.dataset.archiveLength);
    });
  }

  const confirmGiveUpBtn = $("#confirmGiveUpBtn");
  if (confirmGiveUpBtn) {
    confirmGiveUpBtn.addEventListener("click", () => {
      const dialog = $("#confirmDialog");
      closeModal(dialog);
      performGiveUp();
    });
  }

  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.closest("dialog")));
  });

  document.querySelectorAll("dialog.modal").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeModal(dialog);
    });
    dialog.addEventListener("close", onDialogClosed);
  });

  const actionsRow = $("#actionsRow");
  if (actionsRow) {
    actionsRow.addEventListener("click", (event) => {
      const btn = event.target.closest("button");
      if (!btn) return;
      if (btn.id === "hintBtn") useHint();
      else if (btn.id === "giveUpBtn") openConfirmGiveUp();
      else if (btn.id === "showResultBtn") {
        state.resultDismissed = false;
        renderAll();
      }
    });
  }

  const webhookInput = $("#webhookInput");
  if (webhookInput) {
    webhookInput.addEventListener("input", () => {
      updateGroupButtons();
      if ($("#groupStatus").dataset.tone === "error") setGroupStatus("");
    });
    webhookInput.addEventListener("change", () => {
      const raw = webhookInput.value.trim();
      try {
        if (parseWebhookUrl(raw)) {
          window.localStorage.setItem(WEBHOOK_STORAGE_KEY, raw);
          state.autoShareFailedKey = null;
        } else if (!raw) {
          window.localStorage.removeItem(WEBHOOK_STORAGE_KEY);
        }
      } catch {
        /* ignore storage errors */
      }
      updateGroupButtons();
      maybeAutoShareCurrentResult();
    });
  }
  const autoShareToggle = $("#autoShareToggle");
  if (autoShareToggle) {
    autoShareToggle.addEventListener("change", () => {
      setAutoShareEnabled(autoShareToggle.checked);
      if (autoShareToggle.checked) {
        state.autoShareFailedKey = null;
        maybeAutoShareCurrentResult();
      }
    });
  }
  const serverAutoShareToggle = $("#serverAutoShareToggle");
  if (serverAutoShareToggle) {
    serverAutoShareToggle.addEventListener("change", onServerAutoShareChange);
  }
  const installBotLink = $("#installBotLink");
  if (installBotLink) {
    installBotLink.addEventListener("click", async (event) => {
      if (state.mode !== "discord" || !state.sdk || !state.sdk.commands || typeof state.sdk.commands.openExternalLink !== "function") return;
      const url = installBotLink.href;
      if (!url || url === "#") return;
      event.preventDefault();
      try {
        await state.sdk.commands.openExternalLink({ url });
      } catch {
        window.open(url, "_blank", "noopener");
      }
    });
  }
  const postGroupBtn = $("#postGroupBtn");
  if (postGroupBtn) postGroupBtn.addEventListener("click", postGroupToDiscord);
  const downloadGroupBtn = $("#downloadGroupBtn");
  if (downloadGroupBtn) downloadGroupBtn.addEventListener("click", downloadGroupCard);
  const refreshGroupBtn = $("#refreshGroupBtn");
  if (refreshGroupBtn) {
    refreshGroupBtn.addEventListener("click", async () => {
      if (state.groupPosting) return;
      try {
        await refreshGroupPreview();
        setGroupStatus("Preview refreshed.", "success");
      } catch (err) {
        setGroupStatus("Could not refresh the preview.", "error");
      }
    });
  }

  window.addEventListener("keydown", onPhysicalKeyDown);
  window.addEventListener("storage", (event) => {
    if (event.key === CUSTOM_WORDS_KEY) {
      state.feedback = { text: "Custom words changed in the Demo Lab. Reload the page to apply them.", tone: "hint" };
      renderMessage();
    }
  });
}

boot().catch((err) => {
  console.error("Unexpected Absolverdle startup error:", err);
  showFatal("Something went wrong while starting Absolverdle. Press Try again.", false);
});
