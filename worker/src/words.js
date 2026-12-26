/* Curated word data + deterministic Daily rules shared by the bot backend.
 * The algorithm mirrors static/game.js exactly so the server can validate a
 * player's guesses against the same answer the browser used.
 */

import { WORD_DATA } from "./word-data.js";

export const DAILY_START_DATE = "2026-12-01";
export const MAX_GUESSES = 6;
export const SUPPORTED_LENGTHS = [5, 6];

const DAY_MS = 86400000;

/* ------------------------------------------------------------------ dates */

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

export function dayNumber(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function puzzleNumberForDate(dateKey, startDate = DAILY_START_DATE) {
  const key = normalizeDateKey(dateKey) || normalizeDateKey(new Date());
  const start = normalizeDateKey(startDate) || DAILY_START_DATE;
  return Math.max(1, dayNumber(key) - dayNumber(start) + 1);
}

export function puzzleDateForNumber(puzzleNo, startDate = DAILY_START_DATE) {
  const n = Math.max(1, Math.floor(Number(puzzleNo) || 1));
  const start = normalizeDateKey(startDate) || DAILY_START_DATE;
  return new Date((dayNumber(start) + n - 1) * DAY_MS).toISOString().slice(0, 10);
}

export function formatDateLabel(dateKey) {
  const key = normalizeDateKey(dateKey);
  if (!key) return "";
  const [year, month, day] = key.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[month - 1]} ${day}, ${year}`;
}

export function todayInfo(startDate = DAILY_START_DATE, now = new Date()) {
  const date = normalizeDateKey(now) || new Date().toISOString().slice(0, 10);
  const start = normalizeDateKey(startDate) || DAILY_START_DATE;
  const puzzleNo = puzzleNumberForDate(date, start);
  return {
    puzzleNo,
    date: puzzleDateForNumber(puzzleNo, start),
    today: date,
    startDate: start,
  };
}

/* ------------------------------------------------------- deterministic order */

function seededRandom(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function buildDailyOrder(entries, length) {
  const order = entries.slice().sort((a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
  const random = seededRandom(0xa65d1e + length * 7919);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const ENTRIES = {};
const DAILY_ORDER = {};
const BY_WORD = {};
for (const length of SUPPORTED_LENGTHS) {
  const seen = new Set();
  const entries = [];
  for (const raw of WORD_DATA[String(length)] || []) {
    const word = String(raw.word || "").trim().toLowerCase();
    if (word.length !== length || !new RegExp(`^[a-z]{${length}}$`).test(word)) continue;
    if (seen.has(word)) continue;
    seen.add(word);
    entries.push({
      word,
      category: String(raw.category || "").trim() || "Community / Culture",
      description: String(raw.description || "").trim(),
    });
  }
  entries.sort((a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
  ENTRIES[length] = entries;
  BY_WORD[length] = new Map(entries.map((entry) => [entry.word, entry]));
  DAILY_ORDER[length] = buildDailyOrder(entries, length);
}

export function wordCount(length) {
  return (ENTRIES[length] || []).length;
}

/** Deterministic Daily answer for a length + 1-based puzzle number. */
export function dailyEntry(length, puzzleNo) {
  const order = DAILY_ORDER[length];
  if (!order || !order.length) throw new Error(`No playable ${length}-letter words are available.`);
  const n = Math.max(1, Math.floor(Number(puzzleNo) || 1));
  return order[(n - 1) % order.length];
}

export function isCuratedWord(length, word) {
  return Boolean(BY_WORD[length] && BY_WORD[length].has(String(word || "").toLowerCase()));
}

/* ----------------------------------------------------------------- scoring */

/** Wordle scoring with duplicate-letter handling (greens claim letters first). */
export function scoreGuess(guess, answer) {
  const g = String(guess ?? "").toLowerCase();
  const a = String(answer ?? "").toLowerCase();
  if (!a) throw new Error("answer must not be empty");
  if (g.length !== a.length) throw new Error("guess and answer must have the same length");
  const result = new Array(g.length).fill("gray");
  const remaining = new Map();
  for (let i = 0; i < g.length; i += 1) {
    if (g[i] === a[i]) result[i] = "green";
    else remaining.set(a[i], (remaining.get(a[i]) || 0) + 1);
  }
  for (let i = 0; i < g.length; i += 1) {
    if (result[i] === "green") continue;
    const left = remaining.get(g[i]) || 0;
    if (left > 0) {
      result[i] = "yellow";
      remaining.set(g[i], left - 1);
    }
  }
  return result;
}

/**
 * Validate a finished Daily result sent by the Activity. Guesses are scored
 * server-side against the deterministic Daily answer; no client-supplied rows
 * or display data are trusted.
 *
 * Returns { ok: true, guesses, rows, won, guessesUsed } or { ok: false, error }.
 */
export function validateDailyResult(input, { length, puzzleNo, answer, gaveUp = false }) {
  const raw = input && Array.isArray(input.guesses) ? input.guesses : null;
  if (!raw) return { ok: false, error: "Missing guesses list." };
  if (raw.length > MAX_GUESSES) return { ok: false, error: "Too many guesses for one round." };
  const pattern = new RegExp(`^[a-z]{${length}}$`);
  const guesses = [];
  for (const value of raw) {
    const word = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (!pattern.test(word)) return { ok: false, error: `Each guess must be a ${length}-letter word.` };
    guesses.push(word);
  }
  const answerWord = String(answer || "").toLowerCase();
  if (!answerWord) return { ok: false, error: "Daily answer unavailable." };
  const firstWin = guesses.indexOf(answerWord);
  const won = guesses.length > 0 && guesses[guesses.length - 1] === answerWord;
  if (firstWin !== -1 && firstWin !== guesses.length - 1) {
    return { ok: false, error: "The round should have ended on the winning guess." };
  }
  if (won && gaveUp) return { ok: false, error: "A given-up round cannot be a win." };
  if (guesses.length === 0 && !gaveUp) {
    return { ok: false, error: "At least one guess is required unless the player gave up." };
  }
  if (!won && guesses.length === MAX_GUESSES && guesses.includes(answerWord)) {
    return { ok: false, error: "Invalid losing round." };
  }
  const rows = guesses.map((word) => scoreGuess(word, answerWord));
  // Never surface the hidden answer word when the player gave up with zero rows;
  // rows only carry colors, so nothing here leaks letters.
  void puzzleNo;
  return {
    ok: true,
    guesses,
    rows,
    won,
    guessesUsed: guesses.length,
  };
}
