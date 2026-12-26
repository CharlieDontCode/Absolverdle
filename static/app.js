import { DiscordSDK } from "../vendor/sdk/output/index.mjs";
import { GameStore, GameError, WORD_LENGTH, MAX_GUESSES, CATEGORY_HINT_GUESS, FINAL_HINT_GUESS } from "./game.js";
import { WORDS } from "./wordlists.js";
import { createCodeVerifier, createCodeChallenge } from "./pkce.js";

/* Absolverdle Discord Activity frontend ? fully static, zero-server.
 * - Inside Discord: Embedded App SDK + OAuth2 PKCE; the authorization code is
 *   exchanged directly with Discord using a one-time code_verifier. No client
 *   secret and no backend are needed.
 * - Standalone browser / ?demo=1: guest Demo mode.
 * - Game rules, answers, validation, profiles and stats run locally in the
 *   browser (static/game.js); profiles are saved in localStorage per player.
 */

const REVEAL_STAGGER_MS = 130;
const REVEAL_TILE_MS = 380;

const ICONS = {
  chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4.9 1 .9 1.7V16h5.2v-.4c0-.7.3-1.3.9-1.7A6 6 0 0 0 12 3Z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2.2 4L16 12H5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  voice: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6M8 6v12M12 4v16M16 7v10M20 10v4"/></svg>',
  backspace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z"/><path d="m12 9.5 5 5M17 9.5l-5 5"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></svg>',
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

function loadConfig() {
  const raw = window.ABSOLDERDLE_CONFIG && typeof window.ABSOLDERDLE_CONFIG === "object" ? window.ABSOLDERDLE_CONFIG : {};
  const rawId = String(raw.DISCORD_CLIENT_ID || "").trim();
  const clientId = /^\d{5,25}$/.test(rawId) ? rawId : "";
  if (rawId && !clientId) {
    console.warn("Ignoring DISCORD_CLIENT_ID in config.js: it must be the numeric Application ID from the Discord Developer Portal.");
  }
  return {
    client_id: clientId,
    guest_enabled: true,
    word_length: WORD_LENGTH,
    max_guesses: MAX_GUESSES,
    category_hint_guess: CATEGORY_HINT_GUESS,
    final_hint_guess: FINAL_HINT_GUESS,
    playable_words: Array.isArray(WORDS["5"]) ? WORDS["5"].length : 0,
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

/* ----------------------------------------------------------- local backend */

/** In-browser stand-in for the former HTTP API. Mirrors the same /api/* actions. */
async function api(path, { body } = {}) {
  const uid = state.user && state.user.id;
  if (!uid || !state.store) throw new GameError("Not signed in.", 401);
  switch (path) {
    case "/api/state": {
      const res = state.store.getState(uid);
      return { user: state.user, mode: state.mode, ...res };
    }
    case "/api/game/new": {
      const res = state.store.newGame(uid);
      return { user: state.user, ...res };
    }
    case "/api/game/guess": {
      if (!body || typeof body.guess !== "string") throw new GameError("Missing guess.", 400);
      return state.store.submitGuess(uid, body.guess);
    }
    case "/api/game/hint":
      return state.store.useHint(uid);
    case "/api/game/giveup":
      return state.store.giveUp(uid);
    default:
      throw new GameError("Not found.", 404);
  }
}

/* ------------------------------------------------------------------- auth */

/** Discord Activity sign-in via OAuth2 Authorization Code + PKCE (S256).
 *  PKCE lets any Discord application exchange the SDK's code without a client secret. */
async function connectDiscord() {
  const clientId = state.config.client_id;
  const sdk = new DiscordSDK(clientId);
  await withTimeout(sdk.ready(), 15000, "Discord did not respond in time. Close and reopen the Activity.");
  setLoadingText("Waiting for Discord authorization?");

  const verifier = createCodeVerifier();
  const challenge = await createCodeChallenge(verifier);
  const authz = await sdk.commands.authorize({
    client_id: clientId,
    response_type: "code",
    state: "",
    prompt: "none",
    scope: ["identify", "guilds"],
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (!authz || !authz.code) throw new Error("Discord authorization was cancelled.");

  setLoadingText("Finishing sign-in?");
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

  // Best-effort: show the voice channel name from the SDK.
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
}

async function loadInitialState() {
  const res = state.store.getState(state.user.id);
  state.stats = res.stats;
  state.game = res.game;
  if (!state.game) {
    const created = state.store.newGame(state.user.id);
    state.game = created.game;
    state.stats = created.stats;
  }
}

/* ------------------------------------------------------------- boot / fatal */

async function boot() {
  bindEvents();
  buildKeyboard();
  renderLegend();

  state.config = loadConfig();
  try {
    state.store = new GameStore({ words: WORDS, storage: browserStorage() });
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
      setLoadingText("Signing in with Discord?");
      try {
        await connectDiscord();
      } catch (err) {
        console.warn("Discord sign-in failed, falling back to demo mode:", err);
        state.fallbackNotice = "Discord sign-in is unavailable right now ? playing in demo mode.";
        setLoadingText("Starting demo mode?");
        connectGuest();
      }
    } else {
      if (inDiscord && !forcedDemo && !state.config.client_id) {
        state.fallbackNotice = "Discord sign-in isn't configured yet ? playing in demo mode.";
      }
      setLoadingText("Preparing your board?");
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

/* ------------------------------------------------------------------ render */

function isLocked() {
  return state.requestInFlight || state.revealing;
}

function isResultVisible() {
  return Boolean(state.game && state.game.finished && !state.revealing);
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

function renderAll({ animateRow = null, popCol = null } = {}) {
  renderHeader();
  renderBoard({ animateRow, popCol });
  renderHintBanner();
  renderResult();
  renderMessage();
  renderActions();
  renderKeyboard();
  renderSidePanel();
  renderStatsModal();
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

function renderBoard({ animateRow = null, popCol = null } = {}) {
  const game = state.game;
  const board = $("#board");
  if (!game || !board) return;
  const length = game.word_length || WORD_LENGTH;
  const totalRows = game.max_guesses || MAX_GUESSES;
  const showingResult = isResultVisible();
  const fragment = document.createDocumentFragment();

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

function renderResult() {
  const panel = $("#resultPanel");
  if (!panel) return;
  const game = state.game;
  if (!game || !game.finished || state.revealing) {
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

  panel.innerHTML = `
    <div class="result-card" data-result="${won ? "won" : "lost"}">
      <span class="result-kicker">${won ? ICONS.check : ICONS.flag}<span>${esc(kicker)}</span></span>
      <h2 class="result-title">${esc(title)}</h2>
      <div class="result-answer" role="img" aria-label="Answer: ${esc(upperAnswer)}">${tiles}</div>
      <p class="result-clue">
        <span class="category-chip">${esc(answer.category)}</span>
        <span>${esc(answer.description)}</span>
      </p>
      <div class="result-actions">
        <button class="btn btn-primary" type="button" id="playAgainBtn">${ICONS.refresh}<span>Play again</span></button>
        <button class="btn btn-secondary" type="button" id="copyBtn">${ICONS.copy}<span>Copy result</span></button>
      </div>
    </div>`;
  panel.classList.remove("hidden");

  const againBtn = panel.querySelector("#playAgainBtn");
  const copyBtn = panel.querySelector("#copyBtn");
  if (againBtn) againBtn.addEventListener("click", playAgain);
  if (copyBtn) copyBtn.addEventListener("click", copyResult);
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
  if (!game || state.revealing || game.finished) {
    bar.textContent = "";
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
    row.innerHTML = "";
    row.classList.add("hidden");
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
    "Rounds finished",
    "Percentage of rounds won",
    "Current win streak",
    "Best win streak",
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
  const currentRow = game && game.finished && game.won ? game.guesses_used : null;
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

function renderSidePanel() {
  const stats = state.stats || emptyStats();
  const game = state.game;
  const sideStats = $("#sideStats");
  if (sideStats) {
    const note = stats.played
      ? "Your wins grouped by how many guesses they took."
      : "Win a round to start filling your distribution.";
    sideStats.innerHTML = `
      <h2 class="card-title">${ICONS.chart}<span>Your stats</span></h2>
      ${statGridHtml(stats)}
      ${distributionHtml(stats, game)}
      <p class="dist-note">${note}</p>`;
  }

  const sideHint = $("#sideHint");
  if (sideHint) {
    const categoryGuess = hintUnlockGuess("category");
    const finalGuess = hintUnlockGuess("final");
    const busy = state.busyAction === "hint" ? "Revealing…" : null;
    let inner = `<h2 class="card-title">${ICONS.bulb}<span>Hint</span></h2>`;
    if (game && game.finished && !state.revealing) {
      inner += `<p class="side-hint-text">This round is complete. Press <strong>Play again</strong> on the board for a fresh word.</p>`;
    } else if (game && game.hint_level >= 2 && game.hint && game.hint.description) {
      inner += `
        <div class="side-hint-revealed">
          <span class="category-chip">${esc(game.hint.category)}</span>
          <p class="hint-clue">${esc(game.hint.description)}</p>
        </div>`;
    } else if (game && game.category_hinted && game.hint) {
      inner += `
        <div class="side-hint-revealed">
          <span class="category-chip">${esc(game.hint.category)}</span>
          <p class="side-hint-note">Category revealed. The full description unlocks on guess ${finalGuess}.</p>
        </div>`;
    } else if (game && game.can_hint && game.hint_tier === "final") {
      inner += `
        <p class="side-hint-text">Last guess! Reveal the category and the full description.</p>
        <button class="btn btn-secondary btn-block" type="button" data-action="hint" ${isLocked() ? "disabled" : ""}>
          ${ICONS.sparkle}<span>${busy || "Reveal final hint"}</span>
        </button>`;
    } else if (game && game.can_hint && game.hint_tier === "category") {
      inner += `
        <p class="side-hint-text">Reveal the word's category now. The full description unlocks with the final hint on guess ${finalGuess}.</p>
        <button class="btn btn-secondary btn-block" type="button" data-action="hint" ${isLocked() ? "disabled" : ""}>
          ${ICONS.bulb}<span>${busy || "Reveal category"}</span>
        </button>`;
    } else {
      inner += `
        <p class="side-hint-text">Hints unlock with your guesses: the <strong>category</strong> on guess ${categoryGuess}, then the <strong>full description</strong> on guess ${finalGuess}. Both are free and optional.</p>
        <button class="btn btn-secondary btn-block" type="button" disabled>
          ${ICONS.bulb}<span>Unlocks on guess ${categoryGuess}</span>
        </button>`;
    }
    sideHint.innerHTML = inner;
  }
  renderLegend();
}

function renderLegend() {
  const legend = $("#sideLegend");
  if (!legend) return;
  legend.innerHTML = `
    <h2 class="card-title">${ICONS.sparkle}<span>Quick guide</span></h2>
    <ul class="legend-list">
      <li class="legend-row"><span class="mini-tile sm" data-state="green">B</span><span>Right letter, right spot</span></li>
      <li class="legend-row"><span class="mini-tile sm" data-state="yellow">O</span><span>Right letter, wrong spot</span></li>
      <li class="legend-row"><span class="mini-tile sm" data-state="gray">Z</span><span>Not in the word</span></li>
    </ul>
    <p class="legend-foot">6 guesses · 5 letters · curated Absolver words</p>`;
}

function renderStatsModal() {
  const body = $("#statsModalBody");
  if (!body) return;
  const stats = state.stats || emptyStats();
  const note = stats.played
    ? "Your wins grouped by how many guesses they took."
    : "Win a round to start filling your distribution.";
  const storageNote =
    state.mode === "guest"
      ? "Demo stats are saved in this browser on this device."
      : "Stats are saved in this browser for your Discord profile on this device.";
  body.innerHTML = `
    ${statGridHtml(stats)}
    ${distributionHtml(stats, state.game)}
    <p class="dist-note">${note}</p>
    <p class="modal-note">${storageNote}</p>`;
}

/* ------------------------------------------------------------------ input */

function handleLetter(raw) {
  if (isLocked() || !state.game || state.game.finished) return;
  const letter = String(raw || "").toLowerCase();
  if (!/^[a-z]$/.test(letter)) return;
  if (state.typed.length >= WORD_LENGTH) return;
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
  if (key === "ENTER") {
    submitGuess();
  } else if (key === "BACKSPACE") {
    handleBackspace();
  } else {
    handleLetter(key);
  }
}

function onPhysicalKeyDown(event) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!state.booted) return;
  if (document.querySelector("dialog[open]")) return;
  const active = document.activeElement;
  const tag = active && active.tagName ? active.tagName : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (active && active.isContentEditable)) return;

  if (event.key === "Enter") {
    // Let a focused button or link do its own thing (Tab navigation / screen readers).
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
  // Force a reflow so repeated invalid submissions replay the shake animation.
  void row.offsetWidth;
  tiles.forEach((tile) => tile.classList.add("shake"));
  window.setTimeout(() => tiles.forEach((tile) => tile.classList.remove("shake")), 460);
}

/* ---------------------------------------------------------------- actions */

async function submitGuess() {
  if (!state.game || state.game.finished || isLocked()) return;
  if (state.typed.length < WORD_LENGTH) {
    state.feedback = {
      text: `Not enough letters — guesses are ${WORD_LENGTH} letters.`,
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

  if (prefersReducedMotion()) {
    state.revealing = false;
    state.animatedRow = null;
    renderAll();
    return;
  }

  state.revealing = true;
  state.animatedRow = { gameId: res.game.id, index: rowIndex };
  renderAll({ animateRow: rowIndex });
  const wordLen = res.game.word_length || WORD_LENGTH;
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
  renderSidePanel();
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

async function playAgain() {
  if (isLocked() || state.busyAction) return;
  state.requestInFlight = true;
  state.busyAction = "new";
  state.feedback = null;
  const btn = $("#playAgainBtn");
  if (btn) {
    btn.disabled = true;
    const label = btn.querySelector("span");
    if (label) label.textContent = "Starting…";
  }
  try {
    const res = await api("/api/game/new", { method: "POST" });
    state.requestInFlight = false;
    state.busyAction = null;
    state.game = res.game;
    state.stats = res.stats;
    if (res.user) state.user = res.user;
    state.typed = "";
    state.feedback = null;
    state.revealing = false;
    state.animatedRow = null;
    window.clearTimeout(state.revealTimer);
    renderAll();
  } catch (err) {
    state.requestInFlight = false;
    state.busyAction = null;
    if (err && err.status === 401) {
      handleSessionLost();
      return;
    }
    state.feedback = { text: (err && err.message) || "Could not start a new round.", tone: "error" };
    if (btn) {
      btn.disabled = false;
      const label = btn.querySelector("span");
      if (label) label.textContent = "Play again";
    }
    renderMessage();
  }
}

function buildShareText(game) {
  const rows = game.guesses
    .map((guess) => (guess.score || []).map((score) => SCORE_EMOJI[score] || "⬛").join(""))
    .join("\n");
  const scoreLabel = game.won ? `${game.guesses_used}/${game.max_guesses}` : `X/${game.max_guesses}`;
  return `Absolverdle · 5 letters · ${scoreLabel}\n${rows}`;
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
  // Return keyboard control to the board (so Enter submits a guess rather than
  // re-activating the header button that opened the dialog). Defer a tick because
  // the browser restores focus to the invoking button as the dialog finishes closing.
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
  }, 0);
}

function bindEvents() {
  const statsBtn = $("#statsBtn");
  if (statsBtn) {
    statsBtn.addEventListener("click", () => {
      renderStatsModal();
      openModal($("#statsDialog"));
    });
  }
  const helpBtn = $("#helpBtn");
  if (helpBtn) helpBtn.addEventListener("click", () => openModal($("#helpDialog")));
  const retryBtn = $("#retryBtn");
  if (retryBtn) retryBtn.addEventListener("click", () => window.location.reload());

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
    });
  }

  const sideHint = $("#sideHint");
  if (sideHint) {
    sideHint.addEventListener("click", (event) => {
      const btn = event.target.closest('[data-action="hint"]');
      if (btn) useHint();
    });
  }

  window.addEventListener("keydown", onPhysicalKeyDown);
}

boot().catch((err) => {
  console.error("Unexpected Absolverdle startup error:", err);
  showFatal("Something went wrong while starting Absolverdle. Press Try again.", false);
});
