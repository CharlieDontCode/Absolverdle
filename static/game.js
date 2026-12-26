/* Absolverdle static game engine.
 * Runs entirely in the browser (no server):
 *  - Wordle scoring with duplicate-letter handling
 *  - 5-letter and 6-letter word pools
 *  - Daily puzzles (deterministic per UTC date), Archive of past daily puzzles, and Free play
 *  - Guess-based hints: category only on guess 3, full description on guess 6
 *  - Per-player localStorage profiles with daily stats / streaks per word length
 */

export const WORD_LENGTH = 5;
export const SUPPORTED_LENGTHS = [5, 6];
export const MAX_GUESSES = 6;
export const CATEGORY_HINT_GUESS = 3;
export const FINAL_HINT_GUESS = 6;
export const DEFAULT_DAILY_START_DATE = "2026-12-01";
export const PROFILE_VERSION = 3;
export const PROFILE_KEY_PREFIX = "absolverdle.profile.v3.";
export const GAME_MODES = ["daily", "free", "archive"];
export const DIFFICULTIES = ["normal", "hard"];
export const DEFAULT_DIFFICULTY = "normal";

export const GREEN = "green";
export const YELLOW = "yellow";
export const GRAY = "gray";

export class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "GameError";
    this.status = status;
  }
}

/* ------------------------------------------------------------------ dates */

const DAY_MS = 86400000;

/** Normalize a Date or date string to "YYYY-MM-DD" (UTC for Date objects). */
export function normalizeDateKey(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function dayNumber(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

/** Puzzle #1 is the start date; each UTC calendar day advances by one. */
export function puzzleNumberForDate(dateKey, startDate = DEFAULT_DAILY_START_DATE) {
  const key = normalizeDateKey(dateKey) || normalizeDateKey(new Date());
  const start = normalizeDateKey(startDate) || DEFAULT_DAILY_START_DATE;
  return Math.max(1, dayNumber(key) - dayNumber(start) + 1);
}

/** UTC date string ("YYYY-MM-DD") for a 1-based puzzle number. */
export function puzzleDateForNumber(puzzleNo, startDate = DEFAULT_DAILY_START_DATE) {
  const n = Math.max(1, Math.floor(Number(puzzleNo) || 1));
  const start = normalizeDateKey(startDate) || DEFAULT_DAILY_START_DATE;
  const date = new Date((dayNumber(start) + n - 1) * DAY_MS);
  return date.toISOString().slice(0, 10);
}

export function formatDateLabel(dateKey) {
  const key = normalizeDateKey(dateKey);
  if (!key) return "";
  const [year, month, day] = key.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[month - 1]} ${day}, ${year}`;
}

/* ----------------------------------------------------------------- scoring */

/** Wordle scoring with two-pass duplicate handling (greens claim letters first). */
export function scoreGuess(guess, answer) {
  const g = String(guess ?? "").toLowerCase();
  const a = String(answer ?? "").toLowerCase();
  if (!a) throw new Error("answer must not be empty");
  if (g.length !== a.length) throw new Error("guess and answer must have the same length");
  const result = new Array(g.length).fill(GRAY);
  const remaining = new Map();
  for (let i = 0; i < g.length; i += 1) {
    if (g[i] === a[i]) result[i] = GREEN;
    else remaining.set(a[i], (remaining.get(a[i]) || 0) + 1);
  }
  for (let i = 0; i < g.length; i += 1) {
    if (result[i] === GREEN) continue;
    const left = remaining.get(g[i]) || 0;
    if (left > 0) {
      result[i] = YELLOW;
      remaining.set(g[i], left - 1);
    }
  }
  return result;
}

export function isWinningGuess(guess, answer) {
  return String(guess ?? "").toLowerCase() === String(answer ?? "").toLowerCase();
}

/* ------------------------------------------------------------------- stats */

export function emptyStats() {
  return {
    played: 0,
    wins: 0,
    current_streak: 0,
    max_streak: 0,
    guess_distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0 },
    last_played: null,
    last_daily_puzzle: 0,
    last_daily_won: false,
  };
}

function toCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function normalizeStats(raw) {
  const stats = emptyStats();
  if (!raw || typeof raw !== "object") return stats;
  stats.played = toCount(raw.played);
  stats.wins = Math.min(toCount(raw.wins), stats.played);
  stats.current_streak = toCount(raw.current_streak);
  stats.max_streak = Math.max(toCount(raw.max_streak), stats.current_streak);
  const rawDist = raw.guess_distribution && typeof raw.guess_distribution === "object" ? raw.guess_distribution : {};
  for (const key of Object.keys(stats.guess_distribution)) {
    stats.guess_distribution[key] = toCount(rawDist[key]);
  }
  stats.last_played = typeof raw.last_played === "string" ? raw.last_played : null;
  stats.last_daily_puzzle = toCount(raw.last_daily_puzzle);
  stats.last_daily_won = Boolean(raw.last_daily_won);
  return stats;
}

export function publicStats(raw) {
  const stats = normalizeStats(raw);
  const winRate = stats.played ? Math.round((stats.wins / stats.played) * 1000) / 10 : 0;
  return {
    played: stats.played,
    wins: stats.wins,
    losses: stats.played - stats.wins,
    win_rate: winRate,
    current_streak: stats.current_streak,
    max_streak: stats.max_streak,
    guess_distribution: { ...stats.guess_distribution },
    last_played: stats.last_played,
  };
}

/* ------------------------------------------------------------------- hints */

function normalizeHintLevel(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n >= 2 ? 2 : 1;
}

/**
 * Which hint (if any) is available now for an internal game record.
 * Guesses are 1-based: "on guess 3" means after two guesses were submitted.
 *   guess 3 -> "category" (category only)
 *   guess 6 -> "final" (category + full description)
 */
export function hintTierFor(game) {
  if (!game || game.status !== "playing") return null;
  const used = Array.isArray(game.guesses) ? game.guesses.length : 0;
  const level = normalizeHintLevel(game.hintLevel);
  if (used >= FINAL_HINT_GUESS - 1) return level >= 2 ? null : "final";
  if (used >= CATEGORY_HINT_GUESS - 1) return level >= 1 ? null : "category";
  return null;
}

/* ------------------------------------------------- deterministic daily order */

function seededRandom(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable shuffled order for each length; puzzle #n picks index (n-1) % count. */
function buildDailyOrder(entries, length) {
  const order = entries.slice().sort((a, b) => a.word.localeCompare(b.word));
  const random = seededRandom(0xa65d1e + length * 7919);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

function normalizeEntry(entry) {
  return {
    word: String(entry && entry.word ? entry.word : "").trim().toLowerCase(),
    category: String(entry && entry.category ? entry.category : "").trim() || "Community / Culture",
    description: String(entry && entry.description ? entry.description : "").trim(),
  };
}

function normalizeViewLength(value, available) {
  const n = Number(value);
  return n === 6 && available.includes(6) ? 6 : 5;
}

function normalizeDifficulty(value) {
  return value === "hard" ? "hard" : DEFAULT_DIFFICULTY;
}

function toWordList(value) {
  if (Array.isArray(value)) return value.map((w) => String(w || "").trim().toLowerCase());
  if (typeof value === "string") return value.split(/\s+/).filter(Boolean);
  return [];
}

/* ------------------------------------------------------------------- store */

export class GameStore {
  constructor({
    words,
    dictionary = null,
    storage = null,
    keyPrefix = PROFILE_KEY_PREFIX,
    rng = Math.random,
    now = () => new Date(),
    dailyStartDate = DEFAULT_DAILY_START_DATE,
  } = {}) {
    this.entries = {};
    this.byWord = {};
    this.dailyOrder = {};
    for (const length of SUPPORTED_LENGTHS) {
      const rawList = Array.isArray(words && words[String(length)]) ? words[String(length)] : [];
      const seen = new Set();
      const entries = [];
      for (const raw of rawList) {
        const entry = normalizeEntry(raw);
        if (entry.word.length !== length || !new RegExp(`^[a-z]{${length}}$`).test(entry.word)) continue;
        if (seen.has(entry.word)) continue;
        seen.add(entry.word);
        entries.push(entry);
      }
      entries.sort((a, b) => a.word.localeCompare(b.word));
      this.entries[length] = entries;
      this.byWord[length] = new Map(entries.map((e) => [e.word, e]));
      this.dailyOrder[length] = buildDailyOrder(entries, length);
    }
    if (!this.entries[5].length) throw new Error("No playable 5-letter words were provided.");
    this.availableLengths = SUPPORTED_LENGTHS.filter((length) => this.entries[length].length > 0);
    // Normal-mode accepted guesses = curated Absolverdle words + dictionary words.
    // Hard Mode accepts only the curated words. Answers are always curated words.
    this.allowed = {};
    for (const length of SUPPORTED_LENGTHS) {
      const allowed = new Set(this.byWord[length].keys());
      for (const raw of toWordList(dictionary && dictionary[String(length)])) {
        if (raw.length === length && new RegExp(`^[a-z]{${length}}$`).test(raw)) allowed.add(raw);
      }
      this.allowed[length] = allowed;
    }
    this.storage = storage;
    this.keyPrefix = keyPrefix;
    this.rng = rng;
    this.now = now;
    this.dailyStartDate = normalizeDateKey(dailyStartDate) || DEFAULT_DAILY_START_DATE;
    this.memory = new Map();
  }

  /* ------------------------------------------------------------- metadata */

  wordCount(length) {
    return (this.entries[length] || []).length;
  }

  todayInfo() {
    const raw = this.now();
    const date = raw instanceof Date ? raw : new Date(raw);
    const todayKey = normalizeDateKey(date) || normalizeDateKey(new Date());
    const start = this.dailyStartDate;
    const puzzleNo = puzzleNumberForDate(todayKey, start);
    const puzzleDate = puzzleDateForNumber(puzzleNo, start);
    return { puzzleNo, date: puzzleDate, today: todayKey, startDate: start };
  }

  /** Deterministic daily answer entry for a length + 1-based puzzle number. */
  dailyEntry(length, puzzleNo) {
    const order = this.dailyOrder[length];
    if (!order || !order.length) throw new GameError(`No playable ${length}-letter words are available.`, 503);
    const n = Math.max(1, Math.floor(Number(puzzleNo) || 1));
    return order[(n - 1) % order.length];
  }

  _isoNow() {
    const value = this.now();
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  }

  _key(uid) {
    return `${this.keyPrefix}${uid}`;
  }

  /* -------------------------------------------------------------- profile */

  _emptyProfile() {
    return {
      games: {},
      stats: { "5": emptyStats(), "6": emptyStats() },
      prefs: { length: 5, mode: "daily", archivePuzzleNo: null, difficulty: DEFAULT_DIFFICULTY },
      freeLast: { "5": null, "6": null },
      nextId: 1,
    };
  }

  _normalizeProfile(raw) {
    const profile = this._emptyProfile();
    if (!raw || typeof raw !== "object") return profile;
    const games = raw.games && typeof raw.games === "object" ? raw.games : {};
    for (const [key, value] of Object.entries(games)) {
      const record = this._normalizeGame(key, value);
      if (record) {
        profile.games[record.key] = record;
        profile.nextId = Math.max(profile.nextId, Number(record.id) + 1 || 1);
      }
    }
    const rawStats = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
    profile.stats["5"] = normalizeStats(rawStats["5"]);
    profile.stats["6"] = normalizeStats(rawStats["6"]);
    const prefs = raw.prefs && typeof raw.prefs === "object" ? raw.prefs : {};
    profile.prefs = {
      length: normalizeViewLength(prefs.length, this.availableLengths),
      mode: GAME_MODES.includes(prefs.mode) ? prefs.mode : "daily",
      archivePuzzleNo: Number.isInteger(Number(prefs.archivePuzzleNo)) && Number(prefs.archivePuzzleNo) > 0 ? Number(prefs.archivePuzzleNo) : null,
      difficulty: normalizeDifficulty(prefs.difficulty),
    };
    const freeLast = raw.freeLast && typeof raw.freeLast === "object" ? raw.freeLast : {};
    profile.freeLast = {
      "5": typeof freeLast["5"] === "string" ? freeLast["5"] : null,
      "6": typeof freeLast["6"] === "string" ? freeLast["6"] : null,
    };
    profile.nextId = Math.max(1, toCount(raw.nextId));
    return profile;
  }

  _read(uid) {
    const key = this._key(uid);
    let raw = this.memory.has(key) ? this.memory.get(key) : null;
    if (raw == null && this.storage) {
      try {
        raw = this.storage.getItem(key);
      } catch {
        raw = null;
      }
    }
    let data = null;
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
    }
    return this._normalizeProfile(data);
  }

  _write(uid, profile) {
    const key = this._key(uid);
    const stored = {
      version: PROFILE_VERSION,
      games: profile.games,
      stats: profile.stats,
      prefs: profile.prefs,
      freeLast: profile.freeLast,
      nextId: profile.nextId,
    };
    const raw = JSON.stringify(stored);
    this.memory.set(key, raw);
    if (this.storage) {
      try {
        this.storage.setItem(key, raw);
      } catch {
        /* Storage can be full or blocked; the in-memory copy still works for this session. */
      }
    }
  }

  /* --------------------------------------------------------------- records */

  _recordKey(mode, length, puzzleNo) {
    return mode === "free" ? `free:${length}` : `daily:${length}:${puzzleNo}`;
  }

  _normalizeGame(key, raw) {
    const match = /^(daily|free):(\d+)(?::(\d+))?$/.exec(String(key || ""));
    if (!match || !raw || typeof raw !== "object") return null;
    const kind = match[1];
    const length = Number(match[2]);
    const puzzleNo = kind === "daily" ? Number(match[3]) : null;
    if (!this.byWord[length]) return null;
    if (kind === "daily" && (!Number.isInteger(puzzleNo) || puzzleNo < 1)) return null;
    const lookup = this.byWord[length];
    const allowed = this.allowed[length] || lookup;
    const answer = String(raw.answer || "").toLowerCase();
    if (!lookup.has(answer)) return null;
    const guesses = [];
    if (Array.isArray(raw.guesses)) {
      for (const item of raw.guesses) {
        const word = String(item || "").toLowerCase();
        // Accepted guesses can include Normal-mode dictionary words, so validate
        // history against the full accepted set (not only curated answers).
        if (word.length === length && allowed.has(word) && !guesses.includes(word)) guesses.push(word);
        if (guesses.length >= MAX_GUESSES) break;
      }
    }
    let status;
    if (guesses.includes(answer)) status = "won";
    else if (raw.status === "lost" || guesses.length >= MAX_GUESSES) status = "lost";
    else status = "playing";
    return {
      key: String(key),
      id: toCount(raw.id),
      mode: kind,
      length,
      puzzleNo,
      answer,
      guesses,
      status,
      hintLevel: normalizeHintLevel(raw.hintLevel),
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    };
  }

  _normalizeView(view, today, available = this.availableLengths) {
    const length = normalizeViewLength(view && view.length, available);
    let mode = GAME_MODES.includes(view && view.mode) ? view.mode : "daily";
    let archivePuzzleNo = null;
    if (mode === "archive") {
      const requested = Number(view && view.archivePuzzleNo);
      if (Number.isInteger(requested) && requested >= 1 && requested < today.puzzleNo) {
        archivePuzzleNo = requested;
      } else if (today.puzzleNo > 1) {
        archivePuzzleNo = today.puzzleNo - 1;
      } else {
        mode = "daily";
      }
    }
    return { length, mode, archivePuzzleNo };
  }

  _keyForView(profile, view, today) {
    if (view.mode === "free") {
      const key = this._recordKey("free", view.length);
      return profile.games[key] ? key : null;
    }
    const puzzleNo = view.mode === "archive" ? view.archivePuzzleNo : today.puzzleNo;
    const key = this._recordKey("daily", view.length, puzzleNo);
    return profile.games[key] ? key : null;
  }

  _createRecord(profile, { mode, length, puzzleNo, entry }) {
    const nowIso = this._isoNow();
    const kind = mode === "free" ? "free" : "daily";
    const key = this._recordKey(kind, length, puzzleNo);
    const record = {
      key,
      id: profile.nextId++,
      mode: kind,
      length,
      puzzleNo: kind === "daily" ? puzzleNo : null,
      answer: entry.word,
      guesses: [],
      status: "playing",
      hintLevel: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    profile.games[key] = record;
    return record;
  }

  _savePrefs(profile, view) {
    profile.prefs = {
      ...profile.prefs,
      length: view.length,
      mode: view.mode,
      archivePuzzleNo: view.mode === "archive" ? view.archivePuzzleNo : null,
    };
  }

  /* ------------------------------------------------------------ public DTO */

  /** Public game shape: never includes the answer while playing, and only includes
   *  the category at hint level 1, adding the description at hint level 2 / finish. */
  publicGame(game) {
    const lookup = this.byWord[game.length];
    const entry = lookup && lookup.get(game.answer);
    if (!entry) throw new Error("Unknown answer word.");
    const tier = hintTierFor(game);
    const finished = game.status !== "playing";
    const level = normalizeHintLevel(game.hintLevel);
    const used = game.guesses.length;
    const payload = {
      id: game.id,
      key: game.key,
      mode: game.mode,
      length: game.length,
      puzzle_no: game.mode === "daily" ? game.puzzleNo : null,
      puzzle_date: game.mode === "daily" ? puzzleDateForNumber(game.puzzleNo, this.dailyStartDate) : null,
      status: game.status,
      finished,
      won: game.status === "won",
      max_guesses: MAX_GUESSES,
      word_length: game.length,
      guesses_used: used,
      guesses_left: Math.max(0, MAX_GUESSES - used),
      hint_level: level,
      category_hinted: level >= 1,
      description_hinted: level >= 2,
      can_hint: tier !== null,
      hint_tier: tier,
      hint_unlock_guesses: { category: CATEGORY_HINT_GUESS, final: FINAL_HINT_GUESS },
      guesses: game.guesses.map((word) => ({ word, score: scoreGuess(word, game.answer) })),
    };
    if (level >= 1 || finished) {
      const hint = { category: entry.category };
      if (level >= 2 || finished) hint.description = entry.description;
      payload.hint = hint;
    }
    if (finished) {
      payload.answer = { word: entry.word, category: entry.category, description: entry.description };
    }
    return payload;
  }

  _stateFor(profile, view, today) {
    const key = this._keyForView(profile, view, today);
    const record = key ? profile.games[key] : null;
    return {
      game: record ? this.publicGame(record) : null,
      stats: publicStats(profile.stats[String(view.length)]),
      view,
      today: {
        puzzleNo: today.puzzleNo,
        date: today.date,
        today: today.today,
        startDate: today.startDate,
        archiveCount: Math.max(0, today.puzzleNo - 1),
      },
    };
  }

  /* -------------------------------------------------------------- public API */

  /** Saved prefs (normalized against today's puzzle info). */
  getPrefs(uid) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    return { ...this._normalizeView(profile.prefs, today), difficulty: normalizeDifficulty(profile.prefs.difficulty) };
  }

  /** Set Normal (Wordle dictionary accepted) or Hard (curated Absolver words only). */
  setDifficulty(uid, value) {
    const profile = this._read(uid);
    profile.prefs.difficulty = normalizeDifficulty(value);
    this._write(uid, profile);
    return { difficulty: profile.prefs.difficulty };
  }

  /** Read-only view of the current record (playing or finished) and daily stats. */
  getState(uid, view = null) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    const normalized = this._normalizeView(view || profile.prefs, today);
    return this._stateFor(profile, normalized, today);
  }

  /** Resume the selected round if it exists; otherwise start it.
   *  Daily reuses the deterministic word for today's puzzle number, Archive uses
   *  the deterministic word for that past puzzle, Free play picks a random word. */
  newGame(uid, view = null) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    const normalized = this._normalizeView(view || profile.prefs, today);
    this._savePrefs(profile, normalized);
    const existingKey = this._keyForView(profile, normalized, today);
    let record = existingKey ? profile.games[existingKey] : null;
    let created = false;
    if (normalized.mode === "free") {
      if (!record || record.status !== "playing") {
        const length = normalized.length;
        const entries = this.entries[length];
        const previous = (record && record.answer) || profile.freeLast[String(length)];
        let index = Math.floor(Number(this.rng()) * entries.length) % entries.length;
        if (!Number.isFinite(index) || index < 0) index = 0;
        if (entries.length > 1 && entries[index].word === previous) index = (index + 1) % entries.length;
        const entry = entries[index];
        profile.freeLast[String(length)] = entry.word;
        record = this._createRecord(profile, { mode: "free", length, puzzleNo: null, entry });
        created = true;
      }
    } else if (!record) {
      const puzzleNo = normalized.mode === "archive" ? normalized.archivePuzzleNo : today.puzzleNo;
      const entry = this.dailyEntry(normalized.length, puzzleNo);
      record = this._createRecord(profile, { mode: "daily", length: normalized.length, puzzleNo, entry });
      created = true;
    }
    this._write(uid, profile);
    const state = this._stateFor(profile, normalized, today);
    return { ...state, created };
  }

  /** Build the current view from an active record for this player. */
  _requireActive(profile, view, today) {
    const normalized = this._normalizeView(view || profile.prefs, today);
    const key = this._keyForView(profile, normalized, today);
    const record = key ? profile.games[key] : null;
    if (!record) throw new GameError("No round in progress. Start a new round to play.", 409);
    if (record.status !== "playing") {
      throw new GameError("This round is already over. Start a new round to play again.", 409);
    }
    return { record, view: normalized };
  }

  /** Validate a guess. Normal mode accepts the curated words plus the dictionary;
   *  Hard Mode accepts only curated Absolverdle words. Answers are always curated. */
  validateGuess(raw, length = 5, difficulty = DEFAULT_DIFFICULTY) {
    const word = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (word.length !== length) {
      throw new GameError(`Guesses must be exactly ${length} letters long.`, 400);
    }
    if (!/^[a-z]+$/.test(word)) {
      throw new GameError("Guesses can only contain the letters A-Z.", 400);
    }
    const hard = normalizeDifficulty(difficulty) === "hard";
    const allowed = hard ? this.byWord[length] : this.allowed[length];
    if (!allowed || !allowed.has(word)) {
      if (hard) {
        throw new GameError(`"${word}" isn't in the Absolverdle ${length}-letter Hard Mode word list. Try another word.`, 400);
      }
      throw new GameError(`"${word}" isn't in the accepted ${length}-letter word list. Try another word.`, 400);
    }
    return word;
  }

  _recordResult(profile, record, today, nowIso) {
    // Only today's Daily puzzle counts toward stats/streak. Archive replays and
    // Free play stay out of the daily record, just like Wordle practice modes.
    if (record.mode !== "daily" || record.puzzleNo !== today.puzzleNo) return;
    const stats = profile.stats[String(record.length)];
    if (!stats || stats.last_daily_puzzle === record.puzzleNo) return;
    const won = record.status === "won";
    stats.played += 1;
    if (won) {
      stats.wins += 1;
      const continues = stats.last_daily_puzzle === record.puzzleNo - 1 && stats.last_daily_won;
      stats.current_streak = continues ? stats.current_streak + 1 : 1;
      stats.max_streak = Math.max(stats.max_streak, stats.current_streak);
      const key = String(Math.min(Math.max(1, record.guesses.length), MAX_GUESSES));
      stats.guess_distribution[key] = (stats.guess_distribution[key] || 0) + 1;
    } else {
      stats.current_streak = 0;
    }
    stats.last_played = nowIso;
    stats.last_daily_puzzle = record.puzzleNo;
    stats.last_daily_won = won;
  }

  submitGuess(uid, raw, view = null) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    const { record, view: normalized } = this._requireActive(profile, view, today);
    const word = this.validateGuess(raw, record.length, profile.prefs.difficulty);
    if (record.guesses.includes(word)) {
      throw new GameError(`You already guessed "${word}" this round. Try a new word.`, 400);
    }
    const score = scoreGuess(word, record.answer);
    record.guesses.push(word);
    let newlyFinished = false;
    if (word === record.answer) {
      record.status = "won";
      newlyFinished = true;
    } else if (record.guesses.length >= MAX_GUESSES) {
      record.status = "lost";
      newlyFinished = true;
    }
    const nowIso = this._isoNow();
    record.updatedAt = nowIso;
    if (newlyFinished) this._recordResult(profile, record, today, nowIso);
    this._write(uid, profile);
    return {
      game: this.publicGame(record),
      outcome: { guess: word, score, completed: newlyFinished },
      stats: publicStats(profile.stats[String(record.length)]),
      view: normalized,
      today: { puzzleNo: today.puzzleNo, date: today.date, today: today.today, archiveCount: Math.max(0, today.puzzleNo - 1) },
    };
  }

  useHint(uid, view = null) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    const { record, view: normalized } = this._requireActive(profile, view, today);
    const tier = hintTierFor(record);
    if (tier === null) {
      if (normalizeHintLevel(record.hintLevel) >= 2) {
        throw new GameError("All hints for this round have been used.", 409);
      }
      if (normalizeHintLevel(record.hintLevel) >= 1) {
        throw new GameError(
          `Category hint used. The final hint (category and full description) unlocks on guess ${FINAL_HINT_GUESS}.`,
          409
        );
      }
      throw new GameError(`The first hint unlocks on guess ${CATEGORY_HINT_GUESS}.`, 409);
    }
    record.hintLevel = tier === "final" ? 2 : 1;
    record.updatedAt = this._isoNow();
    this._write(uid, profile);
    return {
      game: this.publicGame(record),
      stats: publicStats(profile.stats[String(record.length)]),
      view: normalized,
    };
  }

  giveUp(uid, view = null) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    const { record, view: normalized } = this._requireActive(profile, view, today);
    const nowIso = this._isoNow();
    record.status = "lost";
    record.updatedAt = nowIso;
    this._recordResult(profile, record, today, nowIso);
    this._write(uid, profile);
    return {
      game: this.publicGame(record),
      stats: publicStats(profile.stats[String(record.length)]),
      view: normalized,
    };
  }

  /** Past daily puzzles (newest first) for the Archive dialog. */
  archiveList(uid, length = 5) {
    const profile = this._read(uid);
    const today = this.todayInfo();
    const len = normalizeViewLength(length, this.availableLengths);
    const items = [];
    for (let puzzleNo = today.puzzleNo - 1; puzzleNo >= 1; puzzleNo -= 1) {
      const key = this._recordKey("daily", len, puzzleNo);
      const record = profile.games[key] || null;
      items.push({
        puzzle_no: puzzleNo,
        date: puzzleDateForNumber(puzzleNo, this.dailyStartDate),
        status: record ? record.status : "unplayed",
        guesses_used: record ? record.guesses.length : 0,
        won: Boolean(record && record.status === "won"),
      });
    }
    return { length: len, today_puzzle: today.puzzleNo, items };
  }

  /** Static stats-only view for a length (used by the stats modal if needed). */
  getStats(uid, length = 5) {
    const profile = this._read(uid);
    const len = normalizeViewLength(length, this.availableLengths);
    return publicStats(profile.stats[String(len)]);
  }
}
