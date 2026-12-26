import { WORDS, WORDLIST_META } from "./wordlists.js";
import { GUESS_WORDS } from "./guess-dictionary.js";
import { GameStore, formatDateLabel, DEFAULT_DAILY_START_DATE, normalizeDateKey } from "./game.js";
import {
  CUSTOM_WORDS_KEY,
  DEFAULT_CUSTOM_CATEGORY,
  loadCustomWords,
  saveCustomWords,
  mergeWordLists,
  validateWordInput,
  wordsToCsv,
  makeWordlistsJs,
} from "./word-store.js";
import { WEBHOOK_STORAGE_KEY, downloadBlob } from "./group-results.js";

const PROFILE_PREFIX = "absolverdle.profile.v3.";

const $ = (selector, root = document) => root.querySelector(selector);
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

function storage() {
  try {
    const s = window.localStorage;
    const probe = "absolverdle.lab.probe";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const store = storage();
const lab = {
  custom: [],
  merged: { "5": [], "6": [] },
  customSet: new Set(),
  gameStore: null,
  config: {},
  filters: { search: "", length: "all", source: "all" },
};

let toastTimer = null;
function toast(text) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("hidden");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add("hidden"), 2600);
}

function readConfig() {
  const raw = window.ABSOLDERDLE_CONFIG && typeof window.ABSOLDERDLE_CONFIG === "object" ? window.ABSOLDERDLE_CONFIG : {};
  return {
    daily_start_date: normalizeDateKey(String(raw.DAILY_START_DATE || "").trim()) || DEFAULT_DAILY_START_DATE,
  };
}

function rebuild() {
  lab.custom = loadCustomWords(store);
  lab.customSet = new Set(lab.custom.map((w) => w.word));
  lab.merged = mergeWordLists(WORDS, lab.custom);
  lab.gameStore = new GameStore({
    words: lab.merged,
    dictionary: GUESS_WORDS,
    storage: store,
    dailyStartDate: lab.config.daily_start_date,
  });
  refreshAll();
}

function allWords() {
  return [...lab.merged["5"], ...lab.merged["6"]];
}

function setFormError(errors) {
  const box = $("#wordErrors");
  if (!box) return;
  if (!errors || !errors.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `<strong>Please fix:</strong><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
  box.classList.remove("hidden");
}

function setFormStatus(text, tone = "info") {
  const el = $("#wordStatus");
  if (!el) return;
  el.textContent = text || "";
  el.dataset.tone = tone;
  el.classList.toggle("hidden", !text);
}

function setExportStatus(text, tone = "info") {
  const el = $("#exportStatus");
  if (!el) return;
  el.textContent = text || "";
  el.dataset.tone = tone;
  el.classList.toggle("hidden", !text);
}

function refreshCounts() {
  const counts = $("#wordCounts");
  if (counts) {
    counts.textContent = `${lab.merged["5"].length + lab.merged["6"].length} words · ${lab.custom.length} custom`;
  }
}

function refreshCategories() {
  const list = $("#categoryOptions");
  if (!list) return;
  const cats = new Set();
  for (const w of allWords()) if (w.category) cats.add(w.category);
  cats.add(DEFAULT_CUSTOM_CATEGORY);
  list.innerHTML = [...cats].sort((a, b) => a.localeCompare(b)).map((c) => `<option value="${esc(c)}"></option>`).join("");
  const input = $("#newCategory");
  if (input && !input.value.trim()) input.value = cats.has(DEFAULT_CUSTOM_CATEGORY) ? DEFAULT_CUSTOM_CATEGORY : [...cats][0] || "";
}

function refreshWordTable() {
  const body = $("#wordTableBody");
  if (!body) return;
  const q = lab.filters.search.trim().toLowerCase();
  const rows = [];
  for (const length of [5, 6]) {
    for (const entry of lab.merged[String(length)]) {
      const isCustom = lab.customSet.has(entry.word);
      if (lab.filters.length !== "all" && Number(lab.filters.length) !== length) continue;
      if (lab.filters.source === "custom" && !isCustom) continue;
      if (lab.filters.source === "bundled" && isCustom) continue;
      if (q && !`${entry.word} ${entry.category} ${entry.description}`.toLowerCase().includes(q)) continue;
      rows.push({ ...entry, length, isCustom });
    }
  }
  const total = lab.merged["5"].length + lab.merged["6"].length;
  const countEl = $("#wordListCount");
  if (countEl) countEl.textContent = `Showing ${rows.length} of ${total} words.`;
  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="5" class="word-table-empty">No words match those filters.</td></tr>`;
    return;
  }
  body.innerHTML = rows
    .map(
      (row) => `
      <tr class="${row.isCustom ? "is-custom" : ""}">
        <td class="word-cell"><span class="mono">${esc(row.word)}</span></td>
        <td><span class="len-badge" data-len="${row.length}">${row.length}</span></td>
        <td class="cat-cell">${esc(row.category)}</td>
        <td class="desc-cell">${esc(row.description)}</td>
        <td class="source-cell">
          <span class="source-badge ${row.isCustom ? "custom" : "bundled"}">${row.isCustom ? "Custom" : "Bundled"}</span>
          ${row.isCustom ? `<button type="button" class="link-btn danger-text" data-delete-word="${esc(row.word)}">Delete</button>` : ""}
        </td>
      </tr>`
    )
    .join("");
}

function refreshTestTools() {
  const now = lab.gameStore.todayInfo();
  const a5 = lab.gameStore.dailyEntry(5, now.puzzleNo).word;
  const a6 = lab.gameStore.dailyEntry(6, now.puzzleNo).word;
  const set = (id, text) => {
    const el = $(id);
    if (el) el.textContent = text;
  };
  set("#labTodayDate", `${formatDateLabel(now.today)} (${now.today})`);
  set("#labTodayPuzzle", `#${now.puzzleNo} · 5 & 6 letters`);
  const archiveCount = Math.max(0, now.puzzleNo - 1);
  set("#labArchiveSize", `${archiveCount} past puzzle${archiveCount === 1 ? "" : "s"}`);
  set("#labStartDate", formatDateLabel(now.startDate));
  set("#labAnswer5", a5);
  set("#labAnswer6", a6);
}

function refreshProfileSummary() {
  const box = $("#profileSummary");
  if (!box) return;
  let profiles = 0;
  let games = 0;
  let dailyWins5 = 0;
  let dailyWins6 = 0;
  let webhook = false;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(PROFILE_PREFIX)) continue;
      try {
        const data = JSON.parse(window.localStorage.getItem(key) || "null");
        if (!data || typeof data !== "object") continue;
        profiles += 1;
        games += data.games && typeof data.games === "object" ? Object.keys(data.games).length : 0;
        dailyWins5 += Number(data.stats && data.stats["5"] && data.stats["5"].wins) || 0;
        dailyWins6 += Number(data.stats && data.stats["6"] && data.stats["6"].wins) || 0;
      } catch {
        /* ignore broken profile */
      }
    }
    webhook = Boolean(window.localStorage.getItem(WEBHOOK_STORAGE_KEY));
  } catch {
    /* ignore */
  }
  box.innerHTML = `
    <div class="lab-info-row"><span>Player profiles</span><strong>${profiles} saved</strong></div>
    <div class="lab-info-row"><span>Rounds stored</span><strong>${games}</strong></div>
    <div class="lab-info-row"><span>Daily wins</span><strong>${dailyWins5} (5L) · ${dailyWins6} (6L)</strong></div>
    <div class="lab-info-row"><span>Custom words</span><strong>${lab.custom.length}</strong></div>
    <div class="lab-info-row"><span>Saved webhook</span><strong>${webhook ? "Yes (this browser)" : "No"}</strong></div>`;
}

function refreshAll() {
  refreshCounts();
  refreshCategories();
  refreshWordTable();
  refreshTestTools();
  refreshProfileSummary();
}

function updateLengthPreview() {
  const word = ($("#newWord").value || "").trim().toLowerCase();
  const field = $("#newLength");
  if (!field) return;
  if (/^[a-z]{5}$/.test(word)) field.value = "5 letters";
  else if (/^[a-z]{6}$/.test(word)) field.value = "6 letters";
  else if (!word) field.value = "Auto";
  else field.value = "5 or 6 only";
}

function resetForm({ keepCategory = true } = {}) {
  const wordInput = $("#newWord");
  const desc = $("#newDescription");
  const cat = $("#newCategory");
  if (wordInput) wordInput.value = "";
  if (desc) desc.value = "";
  if (!keepCategory && cat) cat.value = "";
  updateLengthPreview();
  setFormError([]);
}

function copyText(text) {
  return new Promise((resolve) => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => resolve(true)).catch(() => resolve(false));
      return;
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      resolve(ok);
    } catch {
      resolve(false);
    }
  });
}

function bindEvents() {
  const form = $("#wordForm");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = {
        word: $("#newWord").value,
        category: $("#newCategory").value,
        description: $("#newDescription").value,
      };
      const result = validateWordInput(input, allWords().map((w) => w.word));
      if (!result.ok) {
        setFormError(result.errors);
        setFormStatus("");
        return;
      }
      if (!store) {
        setFormError(["This browser's storage is blocked, so custom words can't be saved."]);
        return;
      }
      const next = [...lab.custom, result.entry];
      if (!saveCustomWords(next, store)) {
        setFormError(["Could not save the word — browser storage may be full."]);
        return;
      }
      rebuild();
      resetForm({ keepCategory: true });
      setFormError([]);
      setFormStatus(`Added "${result.entry.word}" (${result.entry.length} letters). Open or reload the game tab to play with it.`, "success");
      toast(`Added "${result.entry.word}"`);
      const search = $("#wordSearch");
      if (search) {
        lab.filters.search = "";
        search.value = "";
        renderFiltersFromInputs();
        refreshWordTable();
      }
    });
  }

  const wordInput = $("#newWord");
  if (wordInput) wordInput.addEventListener("input", updateLengthPreview);
  const clearBtn = $("#clearFormBtn");
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      resetForm({ keepCategory: true });
      setFormStatus("");
    });
  }

  const search = $("#wordSearch");
  if (search) search.addEventListener("input", () => { lab.filters.search = search.value; refreshWordTable(); });
  const filterLen = $("#wordFilterLength");
  if (filterLen) filterLen.addEventListener("change", () => { lab.filters.length = filterLen.value; refreshWordTable(); });
  const filterSrc = $("#wordFilterSource");
  if (filterSrc) filterSrc.addEventListener("change", () => { lab.filters.source = filterSrc.value; refreshWordTable(); });

  const tableBody = $("#wordTableBody");
  if (tableBody) {
    tableBody.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-delete-word]");
      if (!btn) return;
      const word = btn.dataset.deleteWord;
      if (!window.confirm(`Delete custom word "${word}"?`)) return;
      const next = lab.custom.filter((w) => w.word !== word);
      saveCustomWords(next, store);
      rebuild();
      setFormStatus(`Removed "${word}" from your custom words.`, "info");
      toast(`Removed "${word}"`);
    });
  }

  const exportJs = $("#exportJsBtn");
  if (exportJs) {
    exportJs.addEventListener("click", () => {
      const js = makeWordlistsJs(lab.merged, WORDLIST_META);
      downloadBlob(new Blob([js], { type: "text/javascript;charset=utf-8" }), "wordlists.js");
      setExportStatus("Downloaded wordlists.js. Replace static/wordlists.js in the repo to publish your custom words.", "success");
    });
  }
  const exportCsv = $("#exportCsvBtn");
  if (exportCsv) {
    exportCsv.addEventListener("click", () => {
      const csv = wordsToCsv(lab.merged);
      downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "absolverdle-words.csv");
      setExportStatus("Downloaded absolverdle-words.csv.", "success");
    });
  }
  const copyCsv = $("#copyCsvBtn");
  if (copyCsv) {
    copyCsv.addEventListener("click", async () => {
      const ok = await copyText(wordsToCsv(lab.merged));
      setExportStatus(ok ? "CSV copied to clipboard." : "Couldn't copy automatically. Use Download CSV instead.", ok ? "success" : "error");
    });
  }
  const resetCustom = $("#resetCustomBtn");
  if (resetCustom) {
    resetCustom.addEventListener("click", () => {
      if (!lab.custom.length) {
        setExportStatus("There are no custom words to reset.", "info");
        return;
      }
      if (!window.confirm("Remove all custom words from this browser? Bundled Absolverdle words are not affected.")) return;
      try { window.localStorage.removeItem(CUSTOM_WORDS_KEY); } catch { /* ignore */ }
      rebuild();
      setExportStatus("Custom words reset. Bundled words are unchanged.", "info");
      toast("Custom words reset");
    });
  }

  const reloadBtn = $("#reloadLabBtn");
  if (reloadBtn) {
    reloadBtn.addEventListener("click", () => {
      rebuild();
      toast("Lab data refreshed");
    });
  }
  const resetProgress = $("#resetProgressBtn");
  if (resetProgress) {
    resetProgress.addEventListener("click", () => {
      if (!window.confirm("Reset player progress in this browser? Daily stats, streaks and saved rounds will be cleared. Custom words are kept.")) return;
      try {
        const keys = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith(PROFILE_PREFIX)) keys.push(key);
        }
        keys.forEach((k) => window.localStorage.removeItem(k));
      } catch { /* ignore */ }
      rebuild();
      toast("Player progress reset");
    });
  }
  const resetEverything = $("#resetEverythingBtn");
  if (resetEverything) {
    resetEverything.addEventListener("click", () => {
      if (!window.confirm("Reset EVERYTHING stored by Absolverdle in this browser (player progress, custom words and saved webhook URL)?")) return;
      try {
        const keys = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key && (key.startsWith(PROFILE_PREFIX) || key === CUSTOM_WORDS_KEY || key === WEBHOOK_STORAGE_KEY)) keys.push(key);
        }
        keys.forEach((k) => window.localStorage.removeItem(k));
      } catch { /* ignore */ }
      rebuild();
      setFormStatus("Everything stored by Absolverdle in this browser was reset.", "info");
      toast("Local test data reset");
    });
  }

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      const ok = await copyText(target ? target.textContent : "");
      toast(ok ? "Copied to clipboard" : "Couldn't copy");
    });
  });

  window.addEventListener("storage", (event) => {
    if (event.key === CUSTOM_WORDS_KEY || (event.key && event.key.startsWith(PROFILE_PREFIX))) {
      rebuild();
    }
  });
}

function renderFiltersFromInputs() {
  const search = $("#wordSearch");
  const filterLen = $("#wordFilterLength");
  const filterSrc = $("#wordFilterSource");
  lab.filters.search = search ? search.value : "";
  lab.filters.length = filterLen ? filterLen.value : "all";
  lab.filters.source = filterSrc ? filterSrc.value : "all";
}

function init() {
  lab.config = readConfig();
  bindEvents();
  rebuild();
  if (!store) toast("Browser storage is blocked — changes won't persist.");
}

init();
