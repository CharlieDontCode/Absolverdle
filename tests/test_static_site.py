"""Static-site checks plus optional in-browser tests for the game engine and UI.

The browser tests need Playwright (`pip install playwright`) and an installed
Chrome/Edge; they are skipped automatically when either is unavailable.
"""

import functools
import http.server
import json
import os
import re
import sys
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

try:
    from playwright.sync_api import sync_playwright

    HAS_PLAYWRIGHT = True
except Exception:  # pragma: no cover - optional dependency
    sync_playwright = None
    HAS_PLAYWRIGHT = False


def find_browser():
    candidates = [
        os.environ.get("CHROME_PATH"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return candidate
    return None


BROWSER = find_browser() if HAS_PLAYWRIGHT else None
BROWSER_REASON = "Playwright and Chrome/Edge are required for in-browser tests"
if HAS_PLAYWRIGHT and not BROWSER:
    BROWSER_REASON = "Chrome/Edge was not found for in-browser tests"


class StaticSiteFilesTests(unittest.TestCase):
    def test_site_files_exist_and_are_static(self):
        for rel in (
            "index.html",
            "config.js",
            "static/app.css",
            "static/app.js",
            "static/game.js",
            "static/pkce.js",
            "static/wordlists.js",
            "vendor/sdk/output/index.mjs",
            "vendor/sdk/output/Discord.mjs",
            "vendor/sdk/LICENSE.md",
            "assets/icon.png",
            "assets/fonts/Baloo2.ttf",
            "assets/fonts/OFL.txt",
        ):
            path = ROOT / rel
            self.assertTrue(path.exists(), f"Missing static site file: {rel}")
            self.assertGreater(path.stat().st_size, 0, f"Empty static site file: {rel}")
        # .nojekyll is an empty marker that tells GitHub Pages to serve files as-is.
        self.assertTrue((ROOT / ".nojekyll").exists())

    def test_index_uses_relative_github_pages_safe_paths(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for needle in (
            'href="./static/app.css"',
            'src="./config.js"',
            'type="module" src="./static/app.js"',
            'href="./assets/icon.png"',
            'src="./assets/icon.png"',
        ):
            self.assertIn(needle, html)
        # GitHub Pages project sites live under /<repo>/ — no root-absolute asset URLs.
        self.assertIsNone(re.search(r'(?:src|href)="/[^/]', html))
        self.assertNotIn("http://", html)
        self.assertNotIn("https://", html)
        lowered = html.lower()
        self.assertIn("guess 3", lowered)
        self.assertIn("final guess (6)", lowered)
        self.assertIn("full description", lowered)
        self.assertNotIn("reveals the word's category and a clue", lowered)

    def test_css_fonts_are_relative(self):
        css = (ROOT / "static" / "app.css").read_text(encoding="utf-8")
        self.assertIn('url("../assets/fonts/Baloo2.ttf")', css)
        self.assertNotIn('url("/', css)
        self.assertNotIn("https://", css)
        self.assertNotIn("http://", css)

    def test_config_is_public_and_has_no_secrets(self):
        config = (ROOT / "config.js").read_text(encoding="utf-8")
        self.assertIn("window.ABSOLDERDLE_CONFIG", config)
        self.assertRegex(config, r"DISCORD_CLIENT_ID\s*:\s*['\"](?:\d{5,25})?['\"]")
        lowered = config.lower()
        self.assertNotIn("client_secret", lowered.replace("client secret", ""))
        self.assertNotIn("service_role", lowered)
        self.assertNotIn("supabase", lowered)

    def test_frontend_is_self_contained_with_pkce_only(self):
        app_js = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
        game_js = (ROOT / "static" / "game.js").read_text(encoding="utf-8")
        pkce_js = (ROOT / "static" / "pkce.js").read_text(encoding="utf-8")

        self.assertIn('from "../vendor/sdk/output/index.mjs"', app_js)
        self.assertIn('from "./game.js"', app_js)
        self.assertIn('from "./wordlists.js"', app_js)
        self.assertIn('from "./pkce.js"', app_js)
        # PKCE public-client login: challenge sent, verifier exchanged directly with Discord.
        for needle in (
            "code_challenge: challenge",
            'code_challenge_method: "S256"',
            "code_verifier: verifier",
            "https://discord.com/api/oauth2/token",
        ):
            self.assertIn(needle, app_js)
        self.assertNotIn("client_secret", app_js + pkce_js + game_js)
        # Only network call is Discord's token endpoint; there is no backend API fetch left.
        self.assertEqual(app_js.count("fetch("), 1)
        self.assertNotIn("/api/token", app_js)
        self.assertNotIn("/api/config", app_js)
        self.assertNotIn("discord.py", app_js.lower())
        # Game engine and PKCE helpers make no network requests.
        self.assertNotIn("fetch(", game_js)
        self.assertNotIn("XMLHttpRequest", game_js)
        self.assertNotIn("fetch(", pkce_js)
        # Hint schedule constants and UI labels are present.
        self.assertIn("CATEGORY_HINT_GUESS = 3", game_js)
        self.assertIn("FINAL_HINT_GUESS = 6", game_js)
        for label in ("Hint at guess", "Category hint", "Final hint at guess", "Final hint", "All hints used"):
            self.assertIn(label, app_js)
        self.assertIn("base64UrlEncode", pkce_js)
        self.assertIn("crypto.subtle.digest", pkce_js)

    def test_python_server_is_not_needed_for_runtime(self):
        for removed in ("absolverdle", "main.py", ".env.example"):
            self.assertFalse((ROOT / removed).exists(), f"{removed} should not be part of the static runtime")

    def test_preview_helper_mime_types_and_readme(self):
        sys.path.insert(0, str(ROOT / "tools"))
        import preview  # noqa: E402

        self.assertIn("javascript", preview.PreviewHandler.extensions_map[".js"])
        self.assertIn("javascript", preview.PreviewHandler.extensions_map[".mjs"])
        self.assertIn("text/css", preview.PreviewHandler.extensions_map[".css"])
        self.assertIn("font/ttf", preview.PreviewHandler.extensions_map[".ttf"])
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("python tools/preview.py", readme)
        self.assertIn("GitHub Pages", readme)


class _QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".png": "image/png",
        ".ttf": "font/ttf",
    }

    def log_message(self, fmt, *args):  # noqa: A003
        pass


JS_ENGINE_TESTS = r"""
async () => {
  const errors = [];
  const check = (cond, msg) => { if (!cond) errors.push(msg); };
  const eq = (a, b, msg) => check(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
  const expectError = (fn, status, text, msg) => {
    try { fn(); errors.push(`${msg}: no error thrown`); }
    catch (err) { check(err.status === status, `${msg}: status ${err.status} != ${status} (${err.message})`); check(String(err.message).includes(text), `${msg}: message ${JSON.stringify(err.message)} does not include ${JSON.stringify(text)}`); }
  };

  const mod = await import("./static/game.js");
  const { WORDS } = await import("./static/wordlists.js");
  const pkce = await import("./static/pkce.js");

  // --- scoring (including duplicate-letter edge cases) ---
  eq(mod.scoreGuess("adeal", "adeal"), ["green", "green", "green", "green", "green"], "exact");
  eq(mod.scoreGuess("CRANE", "SlAtE"), ["gray", "gray", "green", "gray", "green"], "case-insensitive mix");
  eq(mod.scoreGuess("crane", "adeal"), ["gray", "gray", "yellow", "gray", "yellow"], "known mix");
  eq(mod.scoreGuess("geese", "eagle"), ["yellow", "yellow", "gray", "gray", "green"], "geese/eagle");
  eq(mod.scoreGuess("babes", "abbey"), ["yellow", "yellow", "green", "green", "gray"], "babes/abbey");
  eq(mod.scoreGuess("eerie", "abide"), ["gray", "gray", "gray", "yellow", "green"], "eerie/abide");
  eq(mod.scoreGuess("array", "crane"), ["yellow", "green", "gray", "gray", "gray"], "array/crane");
  check(mod.isWinningGuess("ADEAL", "adeal") && !mod.isWinningGuess("adeae", "adeal"), "isWinningGuess");
  try { mod.scoreGuess("adeal", "adealx"); errors.push("mismatched scoring length should throw"); } catch (e) { /* expected */ }

  // --- PKCE helpers (RFC 7636 Appendix B vector) ---
  eq(await pkce.createCodeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", "PKCE RFC vector");
  const v1 = pkce.createCodeVerifier(); const v2 = pkce.createCodeVerifier();
  check(/^[A-Za-z0-9_-]{43}$/.test(v1), `code_verifier format: ${v1}`);
  check(v1 !== v2, "two code verifiers should differ");
  eq(pkce.base64UrlEncode(new TextEncoder().encode("hello")), "aGVsbG8", "base64url encoding");

  // --- word data basics ---
  check(Array.isArray(WORDS["5"]) && WORDS["5"].length === 110, "5-letter words count");
  check(Array.isArray(WORDS["6"]) && WORDS["6"].length === 111, "6-letter words count");
  const words5 = WORDS["5"];
  const answer = "adeal";
  const entry = words5.find((e) => e.word === answer);
  const wrong = words5.map((e) => e.word).filter((w) => w !== answer);
  check(Boolean(entry && wrong.length >= 8), "test words available");

  const makeStorage = () => {
    const data = new Map();
    return { data, getItem(k) { return data.has(k) ? data.get(k) : null; }, setItem(k, v) { data.set(k, String(v)); }, removeItem(k) { data.delete(k); } };
  };
  const makeRng = (word) => { const idx = words5.findIndex((e) => e.word === word); return () => (idx + 0.5) / words5.length; };
  const makeStore = (storage, word = answer) => new mod.GameStore({ words: WORDS, storage, rng: makeRng(word) });

  // --- hint schedule + win on guess 6 ---
  const storage = makeStorage();
  const store = makeStore(storage);
  const created = store.newGame("u:flow");
  eq([created.created, created.game.can_hint, created.game.hint_tier, created.game.hint_level, created.game.guesses_left], [true, false, null, 0, 6], "new game public view");
  check(!("answer" in created.game) && !("hint" in created.game), "new game must not include answer or hint");
  check(!JSON.stringify(created.game).includes(answer) && !JSON.stringify(created.game).includes(entry.description), "new game leaks answer or description");
  const resumed = store.newGame("u:flow");
  eq([resumed.created, resumed.game.id], [false, created.game.id], "resume active round");
  expectError(() => store.useHint("u:flow"), 409, "guess 3", "hint locked before guess 3");
  store.submitGuess("u:flow", wrong[0]);
  expectError(() => store.useHint("u:flow"), 409, "guess 3", "hint still locked on guess 2");
  const afterTwo = store.submitGuess("u:flow", wrong[1]);
  eq([afterTwo.game.hint_tier, afterTwo.game.can_hint], ["category", true], "hint unlocks on guess 3");
  const hint1 = store.useHint("u:flow");
  eq([hint1.game.hint_level, hint1.game.category_hinted, hint1.game.description_hinted, hint1.game.can_hint, hint1.game.hint_tier], [1, true, false, false, null], "category hint state");
  eq(hint1.game.hint, { category: entry.category }, "category hint reveals category only");
  check(!("description" in hint1.game.hint) && !("answer" in hint1.game), "category hint leaks description or answer");
  check(!JSON.stringify(hint1.game).includes(entry.description) && !JSON.stringify(hint1.game).includes(answer), "category hint serialized leak");
  eq([hint1.stats.played, hint1.stats.wins, hint1.stats.current_streak], [0, 0, 0], "hint is free");
  expectError(() => store.useHint("u:flow"), 409, "guess 6", "category hint cannot be reused");
  store.submitGuess("u:flow", wrong[2]);
  store.submitGuess("u:flow", wrong[3]);
  const beforeFinal = store.getState("u:flow");
  eq([beforeFinal.game.guesses_used, beforeFinal.game.can_hint, beforeFinal.game.hint_tier], [4, false, null], "no hint on guess 5");
  expectError(() => store.useHint("u:flow"), 409, "guess 6", "final hint locked on guess 5");
  const afterFive = store.submitGuess("u:flow", wrong[4]);
  eq([afterFive.game.guesses_used, afterFive.game.can_hint, afterFive.game.hint_tier], [5, true, "final"], "final hint unlocks on guess 6");
  const hint2 = store.useHint("u:flow");
  eq([hint2.game.hint_level, hint2.game.description_hinted, hint2.game.can_hint, hint2.game.hint_tier], [2, true, false, null], "final hint state");
  eq(hint2.game.hint, { category: entry.category, description: entry.description }, "final hint reveals category + description");
  check(!("answer" in hint2.game) && !JSON.stringify(hint2.game).includes(answer), "final hint still hides answer word");
  expectError(() => store.useHint("u:flow"), 409, "All hints", "no hint after final hint");
  const win6 = store.submitGuess("u:flow", answer);
  eq([win6.game.status, win6.game.finished, win6.game.won, win6.game.guesses_used, win6.outcome.completed], ["won", true, true, 6, true], "win on guess 6");
  eq(win6.game.answer, { word: answer, category: entry.category, description: entry.description }, "finished view answer");
  eq(win6.game.hint, { category: entry.category, description: entry.description }, "finished view hint");
  eq([win6.stats.played, win6.stats.wins, win6.stats.losses, win6.stats.win_rate, win6.stats.current_streak, win6.stats.max_streak], [1, 1, 0, 100, 1, 1], "win stats");
  eq(win6.stats.guess_distribution, { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 1 }, "win distribution");
  eq(store.getState("u:flow").game, null, "finished round is no longer active");
  expectError(() => store.submitGuess("u:flow", wrong[0]), 409, "No round in progress", "no guesses after finish");
  expectError(() => store.useHint("u:flow"), 409, "No round in progress", "no hints after finish");

  // --- skipping the category hint: final hint reveals everything ---
  const storeSkip = makeStore(makeStorage());
  storeSkip.newGame("u:skip");
  for (let i = 0; i < 5; i++) storeSkip.submitGuess("u:skip", wrong[i]);
  const skipState = storeSkip.getState("u:skip");
  eq([skipState.game.hint_tier, skipState.game.category_hinted], ["final", false], "skip category hint available at guess 6");
  const skipHint = storeSkip.useHint("u:skip");
  eq([skipHint.game.hint_level, skipHint.game.category_hinted, skipHint.game.description_hinted], [2, true, true], "final hint fills both");
  eq(skipHint.game.hint, { category: entry.category, description: entry.description }, "final hint after skipping category");

  // --- validation, duplicates, wins, streaks and give up ---
  const statsStorage = makeStorage();
  const storeStats = makeStore(statsStorage);
  storeStats.newGame("u:stats");
  const g = storeStats.getState("u:stats").game;
  eq(g.id, 1, "first game id");
  expectError(() => storeStats.submitGuess("u:stats", "abc"), 400, "exactly 5", "short guess");
  expectError(() => storeStats.submitGuess("u:stats", "abcdef"), 400, "exactly 5", "long guess");
  expectError(() => storeStats.submitGuess("u:stats", "abcd1"), 400, "letters A-Z", "non-letter guess");
  expectError(() => storeStats.submitGuess("u:stats", "abcd\u00e9"), 400, "letters A-Z", "non-ascii guess");
  expectError(() => storeStats.submitGuess("u:stats", "zzzzz"), 400, "isn't in the Absolverdle 5-letter word list", "word not in list");
  eq(storeStats.getState("u:stats").stats.played, 0, "invalid guesses do not count");
  storeStats.submitGuess("u:stats", wrong[0]);
  expectError(() => storeStats.submitGuess("u:stats", wrong[0]), 400, "already guessed", "duplicate guess");
  expectError(() => storeStats.submitGuess("u:stats", ` ${wrong[0].toUpperCase()} `), 400, "already guessed", "duplicate normalized guess");
  const winStats = storeStats.submitGuess("u:stats", ` ${answer.toUpperCase()} `);
  eq([winStats.game.won, winStats.outcome.completed, winStats.stats.guess_distribution["2"]], [true, true, 1], "win with normalized answer");
  const second = storeStats.newGame("u:stats");
  check(second.created && second.game.id === 2 && second.game.answer !== undefined === false, "new round after win");
  const secondAnswer = JSON.parse(statsStorage.getItem("absolverdle.profile.v2.u:stats")).game.answer;
  storeStats.submitGuess("u:stats", secondAnswer);
  const third = storeStats.newGame("u:stats");
  const thirdAnswer = JSON.parse(statsStorage.getItem("absolverdle.profile.v2.u:stats")).game.answer;
  storeStats.submitGuess("u:stats", wrong.find((w) => w !== thirdAnswer));
  const gaveUp = storeStats.giveUp("u:stats");
  eq([gaveUp.game.status, gaveUp.game.won, gaveUp.game.finished, gaveUp.game.answer.word], ["lost", false, true, thirdAnswer], "give up result");
  eq([gaveUp.stats.played, gaveUp.stats.wins, gaveUp.stats.losses, gaveUp.stats.win_rate, gaveUp.stats.current_streak, gaveUp.stats.max_streak], [3, 2, 1, 66.7, 0, 2], "stats after win, win, loss");
  eq(gaveUp.stats.guess_distribution, { "1": 1, "2": 1, "3": 0, "4": 0, "5": 0, "6": 0 }, "distribution after mixed rounds");
  expectError(() => storeStats.giveUp("u:stats"), 409, "No round in progress", "double give up");
  const fourth = storeStats.newGame("u:stats");
  const fourthAnswer = JSON.parse(statsStorage.getItem("absolverdle.profile.v2.u:stats")).game.answer;
  const fourWrong = wrong.filter((w) => w !== fourthAnswer).slice(0, 6);
  let lastLoss = null;
  for (let i = 0; i < 6; i++) lastLoss = storeStats.submitGuess("u:stats", fourWrong[i]);
  eq([lastLoss.game.status, lastLoss.game.guesses_used, lastLoss.stats.current_streak, lastLoss.stats.max_streak], ["lost", 6, 0, 2], "six wrong guesses lose");
  eq(lastLoss.stats.played, 4, "loss counted once");

  // --- persistence across store instances (page reload simulation) ---
  const persistedStorage = makeStorage();
  const p1 = makeStore(persistedStorage);
  const pGame = p1.newGame("u:persist").game;
  p1.submitGuess("u:persist", wrong[0]);
  p1.submitGuess("u:persist", wrong[1]);
  p1.useHint("u:persist");
  const p2 = makeStore(persistedStorage);
  const reloaded = p2.getState("u:persist").game;
  eq([reloaded.id, reloaded.guesses_used, reloaded.guesses.length, reloaded.hint_level, reloaded.category_hinted, reloaded.description_hinted], [pGame.id, 2, 2, 1, true, false], "round resumes after reload");
  eq(reloaded.hint, { category: entry.category }, "hint state persists after reload");
  check(!("description" in reloaded.hint), "reloaded category hint hides description");
  const pWin = p2.submitGuess("u:persist", answer);
  eq([pWin.game.won, pWin.stats.played, pWin.stats.wins, pWin.stats.guess_distribution["3"]], [true, 1, 1, 1], "finish after reload");
  const p3 = makeStore(persistedStorage);
  const persistedStats = p3.getState("u:persist").stats;
  eq([persistedStats.played, persistedStats.wins, persistedStats.current_streak, persistedStats.max_streak], [1, 1, 1, 1], "stats persist after reload");

  // --- corrupted storage does not crash; finished round gives new answer ---
  const brokenStorage = { getItem() { return "{not json"; }, setItem() { throw new Error("quota"); }, removeItem() {} };
  const broken = makeStore(brokenStorage);
  const brokenGame = broken.newGame("u:broken");
  check(brokenGame.created && brokenGame.game.guesses.length === 0, "corrupted storage recovers");
  broken.submitGuess("u:broken", wrong[0]);
  eq(broken.getState("u:broken").game.guesses_used, 1, "quota failure falls back to memory");

  return { errors };
}
"""


@unittest.skipUnless(BROWSER, BROWSER_REASON)
class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(_QuietStaticHandler, directory=str(ROOT))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        cls.thread.start()
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=BROWSER, headless=True)

    @classmethod
    def tearDownClass(cls):
        try:
            cls.browser.close()
        finally:
            cls.pw.stop()
            cls.server.shutdown()
            cls.server.server_close()
            cls.thread.join(timeout=5)

    def open_page(self, viewport=None, permissions=None, url_path="/index.html"):
        context = self.browser.new_context(
            viewport=viewport or {"width": 1180, "height": 760},
            device_scale_factor=1,
            permissions=permissions or [],
        )
        page = context.new_page()
        messages = []
        page.on("console", lambda msg: messages.append(f"console.{msg.type}: {msg.text}") if msg.type == "error" else None)
        page.on("pageerror", lambda err: messages.append(f"pageerror: {err}"))
        page.goto(self.base_url + url_path, wait_until="networkidle")
        page.wait_for_selector("#app:not(.hidden)", timeout=8000)
        page.wait_for_timeout(150)
        self.addCleanup(context.close)
        return page, messages

    def wait_unlocked(self, page):
        page.wait_for_timeout(80)
        page.wait_for_function("() => !document.querySelector('#keyboard').classList.contains('is-locked')", timeout=5000)
        page.wait_for_timeout(80)

    def type_guess(self, page, word):
        page.keyboard.type(word, delay=8)
        page.keyboard.press("Enter")
        self.wait_unlocked(page)

    def test_js_engine_scoring_hint_schedule_stats_and_persistence(self):
        page, messages = self.open_page()
        # Force guest/demo mode in case this test runs in an environment with a parent frame.
        result = page.evaluate(JS_ENGINE_TESTS)
        self.assertEqual(result["errors"], [])
        self.assertEqual(messages, [])

    def test_ui_guest_hint_schedule_result_and_give_up(self):
        page, messages = self.open_page(viewport={"width": 1180, "height": 760}, permissions=["clipboard-read", "clipboard-write"])
        words = page.evaluate("async () => (await import('./static/wordlists.js')).WORDS['5']")
        by_word = {entry["word"]: entry for entry in words}
        profile = json.loads(page.evaluate("localStorage.getItem('absolverdle.profile.v2.guest')"))
        answer = profile["game"]["answer"]
        entry = by_word[answer]
        wrong = [w for w in by_word if w != answer][:5]

        # Initial state: hint locked until guess 3.
        self.assertTrue(page.locator("#hintBtn").is_disabled())
        self.assertIn("Hint at guess 3", page.inner_text("#hintBtn"))
        self.assertIn("Guess 1 of 6", page.inner_text("#messageBar"))
        sidebar = page.inner_text("#sideHint").lower()
        self.assertIn("category", sidebar)
        self.assertIn("guess 3", sidebar)
        self.assertIn("guess 6", sidebar)
        self.assertFalse(page.locator("#resultPanel").is_visible())

        # Guess 1: hint is still locked.
        self.type_guess(page, wrong[0])
        self.assertTrue(page.locator("#hintBtn").is_disabled())
        self.assertIn("Hint at guess 3", page.inner_text("#hintBtn"))

        # Guess 2 -> guess 3: category hint becomes available.
        self.type_guess(page, wrong[1])
        self.assertFalse(page.locator("#hintBtn").is_disabled())
        self.assertIn("Category hint", page.inner_text("#hintBtn"))
        self.assertFalse(page.locator("#sideHint [data-action='hint']").is_disabled())

        page.click("#hintBtn")
        page.wait_for_selector("#hintBanner:not(.hidden)", timeout=3000)
        page.wait_for_timeout(150)
        banner = page.inner_text("#hintBanner")
        self.assertIn(entry["category"], banner)
        self.assertNotIn(entry["description"], banner)
        self.assertNotIn(entry["description"], page.inner_text("#sideHint"))
        self.assertNotIn(entry["description"], page.inner_text("body"))
        self.assertIn("guess 6", banner.lower())
        self.assertIn("full description unlocks on guess 6", page.inner_text("#messageBar").lower())
        self.assertTrue(page.locator("#hintBtn").is_disabled())
        self.assertIn("Final hint at guess 6", page.inner_text("#hintBtn"))
        self.assertFalse(page.locator("#sideHint [data-action='hint']").count())

        # Guesses 3 and 4: still waiting for guess 6.
        self.type_guess(page, wrong[2])
        self.type_guess(page, wrong[3])
        self.assertTrue(page.locator("#hintBtn").is_disabled())
        self.assertIn("Final hint at guess 6", page.inner_text("#hintBtn"))

        # Guess 5 -> guess 6: final hint unlocks the full description.
        self.type_guess(page, wrong[4])
        self.assertFalse(page.locator("#hintBtn").is_disabled())
        self.assertIn("Final hint", page.inner_text("#hintBtn"))
        self.assertNotIn("at guess", page.inner_text("#hintBtn"))
        page.click("#hintBtn")
        page.wait_for_function(
            "(desc) => document.querySelector('#hintBanner').innerText.includes(desc)",
            arg=entry["description"],
            timeout=3000,
        )
        self.assertIn(entry["description"], page.inner_text("#hintBanner"))
        self.assertIn(entry["description"], page.inner_text("#sideHint"))
        self.assertIn("Final hint revealed", page.inner_text("#messageBar"))
        self.assertTrue(page.locator("#hintBtn").is_disabled())
        self.assertIn("All hints used", page.inner_text("#hintBtn"))
        self.assertFalse(page.locator("#resultPanel").is_visible())

        # Guess 6: solve the round.
        self.type_guess(page, answer)
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=4000)
        page.wait_for_timeout(200)
        self.assertEqual(page.inner_text(".result-title"), "Solved in 6 of 6!")
        self.assertEqual("".join(page.locator(".result-answer .answer-tile").all_inner_texts()), answer.upper())
        clue_text = page.inner_text(".result-clue")
        self.assertIn(entry["category"], clue_text)
        self.assertIn(entry["description"], clue_text)
        self.assertTrue(page.locator("#actionsRow").is_hidden())
        self.assertTrue(page.locator("#keyboard.is-disabled").is_visible())
        self.assertTrue(page.locator(".key").first.is_disabled())
        stat_values = page.locator("#sideStats .stat-value").all_inner_texts()
        self.assertEqual(stat_values, ["1", "100", "1", "1"])
        self.assertEqual(page.locator("#sideStats .dist-row.current .dist-count").inner_text(), "1")

        # Copy result uses the emoji grid.
        page.click("#copyBtn")
        page.wait_for_timeout(150)
        self.assertIn("Copied", page.inner_text("#copyBtn"))
        clip = page.evaluate("navigator.clipboard.readText()")
        self.assertIn("Absolverdle", clip)
        self.assertIn("6/6", clip)
        self.assertEqual(clip.count("\n🟩🟩🟩🟩🟩"), 1)

        # Play again resets the board and keeps stats.
        page.click("#playAgainBtn")
        page.wait_for_selector("#resultPanel.hidden", state="attached", timeout=3000)
        page.wait_for_timeout(200)
        self.assertIn("Guess 1 of 6", page.inner_text("#messageBar"))
        self.assertTrue(page.locator("#hintBtn").is_disabled())
        self.assertIn("Hint at guess 3", page.inner_text("#hintBtn"))
        self.assertEqual(page.locator(".tile").filter(has_text=re.compile(r"\w")).count(), 0)
        self.assertEqual(page.locator("#sideStats .stat-value").first.inner_text(), "1")
        profile2 = json.loads(page.evaluate("localStorage.getItem('absolverdle.profile.v2.guest')"))
        answer2 = profile2["game"]["answer"]

        # Give up: cancel keeps the round; confirm reveals the answer and counts a loss.
        page.click("#giveUpBtn")
        page.wait_for_selector("#confirmDialog[open]", timeout=2000)
        self.assertIn("Give up this round?", page.inner_text("#confirmDialogTitle"))
        page.click("#confirmCancelBtn")
        page.wait_for_selector("#confirmDialog[open]", state="detached", timeout=2000)
        self.assertFalse(page.locator("#resultPanel").is_visible())
        page.click("#giveUpBtn")
        page.wait_for_selector("#confirmDialog[open]", timeout=2000)
        page.click("#confirmGiveUpBtn")
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=3000)
        page.wait_for_timeout(200)
        self.assertEqual(page.inner_text(".result-title"), "The answer was…")
        self.assertEqual("".join(page.locator(".result-answer .answer-tile").all_inner_texts()), answer2.upper())
        self.assertIn("ROUND OVER", page.inner_text(".result-kicker").upper())
        stats = page.locator("#sideStats .stat-value").all_inner_texts()
        self.assertEqual(stats, ["2", "50", "0", "1"])

        # Header dialogs work and return focus to the board.
        page.click("#statsBtn")
        page.wait_for_selector("#statsDialog[open]", timeout=2000)
        stats_dialog = page.inner_text("#statsModalBody").lower()
        self.assertIn("played", stats_dialog)
        self.assertIn("this browser", stats_dialog)
        page.keyboard.press("Escape")
        page.wait_for_selector("#statsDialog[open]", state="detached", timeout=2000)
        page.wait_for_function("() => document.activeElement && document.activeElement.id === 'board'", timeout=1500)
        self.assertEqual(page.evaluate("document.activeElement.id"), "board")
        page.click("#helpBtn")
        page.wait_for_selector("#helpDialog[open]", timeout=2000)
        help_text = page.inner_text("#helpDialog").lower()
        self.assertIn("guess 3", help_text)
        self.assertIn("final guess (6)", help_text)
        self.assertIn("full description", help_text)
        page.click("#helpDialog [data-close-dialog].btn")
        page.wait_for_selector("#helpDialog[open]", state="detached", timeout=2000)

        self.assertEqual(messages, [])

    def test_ui_reload_resume_sidebar_hint_and_mobile_layout(self):
        # Desktop: sidebar hint button, typed tiles, reload/resume.
        page, messages = self.open_page()
        words = page.evaluate("async () => (await import('./static/wordlists.js')).WORDS['5']")
        by_word = {e["word"]: e for e in words}
        profile = json.loads(page.evaluate("localStorage.getItem('absolverdle.profile.v2.guest')"))
        answer = profile["game"]["answer"]
        entry = by_word[answer]
        wrong = [w for w in by_word if w != answer][:3]
        # Typed-but-not-submitted letters appear on the board, then Backspace removes them.
        page.keyboard.type("abc")
        row = page.locator(".board-row.row-active .tile").all_inner_texts()
        self.assertEqual(row, ["A", "B", "C", "", ""])
        page.keyboard.press("Backspace")
        row = page.locator(".board-row.row-active .tile").all_inner_texts()
        self.assertEqual(row, ["A", "B", "", "", ""])
        page.keyboard.press("Enter")
        page.wait_for_timeout(150)
        self.assertIn("not enough letters", page.inner_text("#messageBar").lower())
        for _ in range(2):
            page.keyboard.press("Backspace")
        self.type_guess(page, wrong[0])
        self.type_guess(page, wrong[1])
        # Use the sidebar's Reveal category button this time.
        page.click("#sideHint [data-action='hint']")
        page.wait_for_selector("#hintBanner:not(.hidden)", timeout=3000)
        self.assertIn(entry["category"], page.inner_text("#hintBanner"))
        self.assertNotIn(entry["description"], page.inner_text("#hintBanner"))
        # Reload: active round and hint progress persist in localStorage.
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#app:not(.hidden)", timeout=8000)
        page.wait_for_timeout(200)
        self.assertIn("Guess 3 of 6", page.inner_text("#messageBar"))
        self.assertEqual(page.locator(".tile[data-state='filled']").count(), 0)
        filled = page.locator(".tile").filter(has_text=re.compile(r"[A-Z]")).count()
        self.assertEqual(filled, 10)
        self.assertIn(entry["category"], page.inner_text("#hintBanner"))
        self.assertNotIn(entry["description"], page.inner_text("#hintBanner"))
        self.assertIn("Final hint at guess 6", page.inner_text("#hintBtn"))
        self.assertEqual(messages, [])
        page.context.close()

        # Mobile: no horizontal overflow, sidebar hidden, core controls fit.
        mobile, mobile_messages = self.open_page(viewport={"width": 390, "height": 844})
        info = mobile.evaluate(
            """() => ({
                scrollW: document.documentElement.scrollWidth,
                scrollH: document.documentElement.scrollHeight,
                sideDisplay: getComputedStyle(document.querySelector('.side-panel')).display,
                kbBottom: Math.round(document.querySelector('#keyboard').getBoundingClientRect().bottom),
                hintLabel: document.querySelector('#hintBtn').innerText.trim(),
                tile: Math.round(document.querySelector('.tile').getBoundingClientRect().width)
            })"""
        )
        self.assertEqual(info["scrollW"], 390)
        self.assertEqual(info["scrollH"], 844)
        self.assertEqual(info["sideDisplay"], "none")
        self.assertLessEqual(info["kbBottom"], 844)
        self.assertEqual(info["hintLabel"], "Hint at guess 3")
        self.assertGreaterEqual(info["tile"], 44)
        mobile.click("#helpBtn")
        mobile.wait_for_selector("#helpDialog[open]", timeout=2000)
        self.assertIn("guess 3", mobile.inner_text("#helpDialog").lower())
        mobile.click("#helpDialog [data-close-dialog].btn")
        mobile.wait_for_selector("#helpDialog[open]", state="detached", timeout=2000)
        mobile.click("#statsBtn")
        mobile.wait_for_selector("#statsDialog[open]", timeout=2000)
        self.assertIn("this browser", mobile.inner_text("#statsModalBody").lower())
        self.assertEqual(mobile_messages, [])
        mobile.context.close()


if __name__ == "__main__":
    unittest.main()
