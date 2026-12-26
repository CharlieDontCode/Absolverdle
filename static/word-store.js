/* Absolverdle word manager helpers.
 * Custom words added in studio.html live in localStorage and are merged with the
 * bundled list on game boot, so new words can be tested immediately on the live
 * demo site. The studio can also export a ready-to-commit static/wordlists.js or
 * a CSV for Google Sheets / the workbook workflow.
 */

export const CUSTOM_WORDS_KEY = "absolverdle.customwords.v1";
export const SUPPORTED_WORD_LENGTHS = [5, 6];
export const DESCRIPTION_MIN = 8;
export const DESCRIPTION_MAX = 240;
export const DEFAULT_CUSTOM_CATEGORY = "Community / Culture";

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function loadCustomWords(storage) {
  if (!storage) return [];
  let raw = null;
  try {
    raw = storage.getItem(CUSTOM_WORDS_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const out = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const word = String(item.word || "").trim().toLowerCase();
    if (!/^[a-z]{5,6}$/.test(word) || seen.has(word)) continue;
    seen.add(word);
    out.push({
      word,
      length: word.length,
      category: String(item.category || "").trim() || DEFAULT_CUSTOM_CATEGORY,
      description: String(item.description || "").trim(),
    });
  }
  return out;
}

export function saveCustomWords(list, storage) {
  const clean = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    const word = String(item && item.word ? item.word : "").trim().toLowerCase();
    if (!/^[a-z]{5,6}$/.test(word) || seen.has(word)) continue;
    seen.add(word);
    clean.push({
      word,
      length: word.length,
      category: String(item.category || "").trim() || DEFAULT_CUSTOM_CATEGORY,
      description: String(item.description || "").trim(),
    });
  }
  clean.sort((a, b) => a.word.localeCompare(b.word));
  if (!storage) return false;
  try {
    storage.setItem(CUSTOM_WORDS_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

/** Merge bundled WORDS with custom entries (custom never overrides an existing word). */
export function mergeWordLists(baseWords, customWords = []) {
  const merged = {};
  const seen = new Set();
  for (const length of SUPPORTED_WORD_LENGTHS) {
    merged[String(length)] = [];
  }
  const add = (entry) => {
    const word = String(entry && entry.word ? entry.word : "").trim().toLowerCase();
    const length = word.length;
    if (!SUPPORTED_WORD_LENGTHS.includes(length) || seen.has(word)) return;
    if (!/^[a-z]+$/.test(word)) return;
    seen.add(word);
    merged[String(length)].push({
      word,
      category: String(entry.category || "").trim() || DEFAULT_CUSTOM_CATEGORY,
      description: String(entry.description || "").trim(),
    });
  };
  for (const length of SUPPORTED_WORD_LENGTHS) {
    const list = Array.isArray(baseWords && baseWords[String(length)]) ? baseWords[String(length)] : [];
    list.forEach(add);
  }
  (Array.isArray(customWords) ? customWords : []).forEach(add);
  for (const length of SUPPORTED_WORD_LENGTHS) {
    merged[String(length)].sort((a, b) => a.word.localeCompare(b.word));
  }
  return merged;
}

/** Validate a word-manager form entry against bundled + custom words. */
export function validateWordInput(input, existingWords = []) {
  const errors = [];
  const word = String(input && input.word ? input.word : "").trim().toLowerCase();
  const category = String(input && input.category ? input.category : "").trim();
  const description = String(input && input.description ? input.description : "").trim().replace(/\s+/g, " ");

  if (!word) errors.push("Enter a word.");
  else if (!/^[a-z]+$/.test(word)) errors.push("Words can only contain the letters A-Z.");
  else if (!SUPPORTED_WORD_LENGTHS.includes(word.length)) {
    errors.push("Words must be exactly 5 or 6 letters long.");
  }
  if (word && !errors.length) {
    const existing = new Set((existingWords || []).map((w) => String(w || "").toLowerCase()));
    if (existing.has(word)) errors.push(`"${word}" is already in the word list.`);
  }
  if (!category) errors.push("Choose or type a category.");
  if (description.length < DESCRIPTION_MIN) {
    errors.push(`Description must be at least ${DESCRIPTION_MIN} characters — it is revealed as the final hint.`);
  } else if (description.length > DESCRIPTION_MAX) {
    errors.push(`Description must be ${DESCRIPTION_MAX} characters or fewer.`);
  }
  if (word && description) {
    const pattern = new RegExp(`\\b${escapeRegExp(word)}\\b`, "i");
    if (pattern.test(description)) errors.push("Description must not contain the answer word itself (spoiler).");
  }
  return {
    ok: errors.length === 0,
    errors,
    entry: { word, length: word.length, category, description },
  };
}

export function wordsToCsv(words) {
  const rows = [["Word", "Length", "Category", "Description"]];
  for (const length of SUPPORTED_WORD_LENGTHS) {
    for (const e of (words && words[String(length)]) || []) {
      rows.push([e.word, String(length), e.category, e.description]);
    }
  }
  const cell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  return rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Build a drop-in replacement for static/wordlists.js (includes custom words). */
export function makeWordlistsJs(words, meta = {}) {
  const counts = {
    "5": Array.isArray(words && words["5"]) ? words["5"].length : 0,
    "6": Array.isArray(words && words["6"]) ? words["6"].length : 0,
  };
  const outMeta = {
    title: meta.title || "Absolverdle word lists",
    generated_at: new Date().toISOString(),
    counts,
    note: "Includes words added in the Absolverdle Demo Lab / word manager.",
  };
  const compact = { meta: outMeta, words };
  return [
    "// Absolverdle word lists — generated by the Demo Lab word manager.",
    "// Replace static/wordlists.js with this file and commit it to publish new words for everyone.",
    `export const WORDLIST_META = ${JSON.stringify(outMeta)};`,
    `export const WORDS = ${JSON.stringify(words)};`,
    "",
  ].join("\n");
}
