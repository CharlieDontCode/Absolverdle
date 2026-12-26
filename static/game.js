/* Absolverdle static game engine.
 * Pure Wordle scoring, the guess-based hint schedule, local player profiles,
 * validation and stats. Everything runs in the browser; no server is needed.
 * Mirrors the former Python service: hint on guess 3 = category only;
 * final hint on guess 6 = category + full description.
 */

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;
export const CATEGORY_HINT_GUESS = 3;
export const FINAL_HINT_GUESS = 6;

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

/* ---------------------------------------------------------------- scoring */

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

/* ------------------------------------------------------------------ stats */

export function emptyStats() {
  return {
    played: 0,
    wins: 0,
    current_streak: 0,
    max_streak: 0,
    guess_distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0 },
    last_played: null,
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

function applyResult(stats, won, guessCount, playedAt) {
  stats.played += 1;
  if (won) {
    stats.wins += 1;
    stats.current_streak += 1;
    stats.max_streak = Math.max(stats.max_streak, stats.current_streak);
    const key = String(Math.min(Math.max(1, Math.floor(guessCount)), MAX_GUESSES));
    stats.guess_distribution[key] = (stats.guess_distribution[key] || 0) + 1;
  } else {
    stats.current_streak = 0;
  }
  stats.last_played = playedAt;
}

/* ------------------------------------------------------------------ hints */

function normalizeHintLevel(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n >= 2 ? 2 : 1;
}

/**
 * Which hint (if any) is available right now for an internal game record.
 * Guesses are 1-based: "on guess 3" means after two guesses were submitted.
 *   guess 3 -> "category" (reveals the category only)
 *   guess 6 -> "final" (reveals the category and the full description)
 */
export function hintTierFor(game) {
  if (!game || game.status !== "playing") return null;
  const used = Array.isArray(game.guesses) ? game.guesses.length : 0;
  const level = normalizeHintLevel(game.hintLevel);
  if (used >= FINAL_HINT_GUESS - 1) return level >= 2 ? null : "final";
  if (used >= CATEGORY_HINT_GUESS - 1) return level >= 1 ? null : "category";
  return null;
}

/* ------------------------------------------------------------------ store */

export class GameStore {
  constructor({ words, storage = null, keyPrefix = "absolverdle.profile.v2.", rng = Math.random, now = () => new Date() } = {}) {
    const entries5 = Array.isArray(words && words["5"]) ? words["5"] : [];
    this.entries5 = entries5
      .map((e) => ({ word: String(e.word || "").toLowerCase(), category: String(e.category || ""), description: String(e.description || "") }))
      .filter((e) => /^[a-z]{5}$/.test(e.word));
    this.byWord5 = new Map(this.entries5.map((e) => [e.word, e]));
    if (!this.entries5.length) throw new Error("No playable 5-letter words were provided.");
    this.storage = storage;
    this.keyPrefix = keyPrefix;
    this.rng = rng;
    this.now = now;
    this.memory = new Map();
  }

  _key(uid) {
    return `${this.keyPrefix}${uid}`;
  }

  _isoNow() {
    const value = this.now();
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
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
    return { game: this._normalizeGame(data && data.game), stats: normalizeStats(data && data.stats) };
  }

  _write(uid, profile) {
    const key = this._key(uid);
    const raw = JSON.stringify({ version: 1, game: profile.game, stats: profile.stats });
    this.memory.set(key, raw);
    if (this.storage) {
      try {
        this.storage.setItem(key, raw);
      } catch {
        /* Storage can be full or blocked; the in-memory copy still works for this session. */
      }
    }
  }

  _normalizeGame(raw) {
    if (!raw || typeof raw !== "object") return null;
    const answer = String(raw.answer || "").toLowerCase();
    if (!this.byWord5.has(answer)) return null;
    const guesses = [];
    if (Array.isArray(raw.guesses)) {
      for (const item of raw.guesses) {
        const word = String(item || "").toLowerCase();
        if (/^[a-z]{5}$/.test(word) && this.byWord5.has(word) && !guesses.includes(word)) guesses.push(word);
        if (guesses.length >= MAX_GUESSES) break;
      }
    }
    let status;
    if (guesses.includes(answer)) status = "won";
    else if (raw.status === "lost" || guesses.length >= MAX_GUESSES) status = "lost";
    else status = "playing";
    const id = Number.isFinite(Number(raw.id)) ? Number(raw.id) : 0;
    return {
      id,
      answer,
      guesses,
      status,
      hintLevel: normalizeHintLevel(raw.hintLevel),
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
    };
  }

  _requireActive(profile) {
    if (!profile.game || profile.game.status !== "playing") {
      throw new GameError("No round in progress. Start a new round to play.", 409);
    }
    return profile.game;
  }

  /** Public game shape: never includes the answer while playing, and only includes
   *  the category at hint level 1, adding the description at hint level 2 / finish. */
  publicGame(game) {
    const entry = this.byWord5.get(game.answer);
    if (!entry) throw new Error("Unknown answer word.");
    const tier = hintTierFor(game);
    const finished = game.status !== "playing";
    const level = normalizeHintLevel(game.hintLevel);
    const used = game.guesses.length;
    const payload = {
      id: game.id,
      status: game.status,
      finished,
      won: game.status === "won",
      max_guesses: MAX_GUESSES,
      word_length: WORD_LENGTH,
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

  /** Active round (or null) plus public stats for a player id. */
  getState(uid) {
    const profile = this._read(uid);
    const active = profile.game && profile.game.status === "playing" ? profile.game : null;
    return {
      game: active ? this.publicGame(active) : null,
      stats: publicStats(profile.stats),
    };
  }

  /** Resume the active round if there is one, otherwise start a new random one. */
  newGame(uid) {
    const profile = this._read(uid);
    if (profile.game && profile.game.status === "playing") {
      return { game: this.publicGame(profile.game), stats: publicStats(profile.stats), created: false };
    }
    const previousAnswer = profile.game ? profile.game.answer : null;
    let index = Math.floor(this.rng() * this.entries5.length) % this.entries5.length;
    if (!Number.isFinite(index) || index < 0) index = 0;
    if (this.entries5.length > 1 && this.entries5[index].word === previousAnswer) {
      index = (index + 1) % this.entries5.length;
    }
    const entry = this.entries5[index];
    const nowIso = this._isoNow();
    const id = ((profile.game && Number(profile.game.id)) || 0) + 1;
    const game = {
      id,
      answer: entry.word,
      guesses: [],
      status: "playing",
      hintLevel: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    profile.game = game;
    this._write(uid, profile);
    return { game: this.publicGame(game), stats: publicStats(profile.stats), created: true };
  }

  validateGuess(raw) {
    const word = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (word.length !== WORD_LENGTH) {
      throw new GameError(`Guesses must be exactly ${WORD_LENGTH} letters long.`, 400);
    }
    if (!/^[a-z]+$/.test(word)) {
      throw new GameError("Guesses can only contain the letters A-Z.", 400);
    }
    if (!this.byWord5.has(word)) {
      throw new GameError(`"${word}" isn't in the Absolverdle 5-letter word list. Try another word.`, 400);
    }
    return word;
  }

  submitGuess(uid, raw) {
    const profile = this._read(uid);
    const game = this._requireActive(profile);
    const word = this.validateGuess(raw);
    if (game.guesses.includes(word)) {
      throw new GameError(`You already guessed "${word}" this round. Try a new word.`, 400);
    }
    const score = scoreGuess(word, game.answer);
    game.guesses.push(word);
    let newlyFinished = false;
    if (word === game.answer) {
      game.status = "won";
      newlyFinished = true;
    } else if (game.guesses.length >= MAX_GUESSES) {
      game.status = "lost";
      newlyFinished = true;
    }
    const nowIso = this._isoNow();
    game.updatedAt = nowIso;
    if (newlyFinished) applyResult(profile.stats, game.status === "won", game.guesses.length, nowIso);
    profile.game = game;
    this._write(uid, profile);
    return {
      game: this.publicGame(game),
      outcome: { guess: word, score, completed: newlyFinished },
      stats: publicStats(profile.stats),
    };
  }

  useHint(uid) {
    const profile = this._read(uid);
    const game = this._requireActive(profile);
    const tier = hintTierFor(game);
    if (tier === null) {
      if (normalizeHintLevel(game.hintLevel) >= 2) {
        throw new GameError("All hints for this round have been used.", 409);
      }
      if (normalizeHintLevel(game.hintLevel) >= 1) {
        throw new GameError(
          `Category hint used. The final hint (category and full description) unlocks on guess ${FINAL_HINT_GUESS}.`,
          409
        );
      }
      throw new GameError(`The first hint unlocks on guess ${CATEGORY_HINT_GUESS}.`, 409);
    }
    game.hintLevel = tier === "final" ? 2 : 1;
    game.updatedAt = this._isoNow();
    profile.game = game;
    this._write(uid, profile);
    return { game: this.publicGame(game), stats: publicStats(profile.stats) };
  }

  giveUp(uid) {
    const profile = this._read(uid);
    const game = this._requireActive(profile);
    const nowIso = this._isoNow();
    game.status = "lost";
    game.updatedAt = nowIso;
    applyResult(profile.stats, false, game.guesses.length, nowIso);
    profile.game = game;
    this._write(uid, profile);
    return { game: this.publicGame(game), stats: publicStats(profile.stats) };
  }
}
