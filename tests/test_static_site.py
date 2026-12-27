"""Static-site checks plus optional in-browser tests for Absolverdle.

Browser tests need Playwright (`pip install -r requirements-dev.txt`) and an installed
Chrome/Edge; they are skipped automatically when either is unavailable.
"""

from __future__ import annotations

import json
import os
import re
import sys
import threading
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT / "tools") not in sys.path:
    sys.path.insert(0, str(ROOT / "tools"))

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
            "studio.html",
            "privacy.html",
            "terms.html",
            "README.md",
            "docs/DISCORD_SETUP.md",
            "static/app.css",
            "static/app.js",
            "static/game.js",
            "static/pkce.js",
            "static/wordlists.js",
            "static/word-store.js",
            "static/group-results.js",
            "static/guess-dictionary.js",
            "static/studio.js",
            "vendor/sdk/output/index.mjs",
            "vendor/sdk/output/Discord.mjs",
            "vendor/sdk/LICENSE.md",
            "assets/icon.png",
            "assets/pattern-triangles.webp",
            "assets/fonts/Baloo2.ttf",
            "assets/fonts/OFL.txt",
            "wordlists/dictionaries/wordle-allowed-5.txt",
            "wordlists/dictionaries/normal-allowed-6.txt",
            "wordlists/dictionaries/README.md",
            "tools/build_guess_dictionary.py",
            "tools/make_discord_art.py",
        ):
            path = ROOT / rel
            self.assertTrue(path.exists(), f"Missing static site file: {rel}")
            self.assertGreater(path.stat().st_size, 0, f"Empty static site file: {rel}")
        self.assertTrue((ROOT / ".nojekyll").exists())
        # No server runtime is required for hosting.
        self.assertFalse((ROOT / "main.py").exists())
        self.assertFalse((ROOT / "absolverdle").exists())

    def test_index_uses_relative_github_pages_safe_paths(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for needle in (
            'href="./static/app.css?v=20261226-bot6"',
            'src="./config.js?v=20261226-bot6"',
            'type="module" src="./static/app.js?v=20261226-bot6"',
            'name="absolverdle-bot-api"',
            'href="./assets/icon.png"',
            'href="./studio.html"',
            'id="lengthToggle"',
            'id="modeToggle"',
            'id="difficultyBtn"',
            'id="archiveDialog"',
            'id="groupDialog"',
            'id="autoShareToggle"',
            'id="freeModeBtn"',
        ):
            if needle == 'id="playAgainBtn"':
                self.assertNotIn(needle, html)  # rendered dynamically in the result overlay
            else:
                self.assertIn(needle, html)
        self.assertIsNone(re.search(r'(?:src|href)="/[^/]', html))
        self.assertNotIn("http://", html)
        # Only the GitHub docs link is external in index.html.
        external = re.findall(r'href="(https://[^"]+)"', html)
        self.assertTrue(all("github.com/CharlieDontCode/Absolverdle" in url for url in external), external)
        lowered = html.lower()
        self.assertIn("guess 3", lowered)
        self.assertIn("final guess (6)", lowered)
        self.assertIn("full description", lowered)
        self.assertIn("hard mode", lowered)
        self.assertIn("wordle", lowered)
        studio = (ROOT / "studio.html").read_text(encoding="utf-8")
        for needle in ('src="./config.js"', 'type="module" src="./static/studio.js"', 'id="wordForm"', 'id="wordTableBody"'):
            self.assertIn(needle, studio)
        self.assertIsNone(re.search(r'(?:src|href)="/[^/]', studio))

    def test_css_texture_font_and_board_columns_are_relative(self):
        css = (ROOT / "static" / "app.css").read_text(encoding="utf-8")
        self.assertIn('url("../assets/fonts/Baloo2.ttf")', css)
        self.assertIn('url("../assets/pattern-triangles.webp")', css)
        self.assertIn("background-size: auto, auto, auto, 560px 560px", css)
        self.assertIn("repeat(var(--cols, 5), var(--tile))", css)
        self.assertNotIn('url("/', css)
        self.assertNotIn("https://", css)
        self.assertNotIn("http://", css)
        # Phone layouts move the top bar to a fixed bottom bar clear of notches /
        # Dynamic Island, reserving height plus the home-indicator safe area.
        self.assertIn("height: calc(52px + env(safe-area-inset-bottom, 0px));", css)
        self.assertIn("padding-bottom: calc(52px + env(safe-area-inset-bottom, 0px));", css)
        self.assertRegex(css, r"@media \(max-width: 900px\) \{\s*\.topbar \{\s*position: fixed;\s*top: auto;\s*left: 0;\s*right: 0;\s*bottom: 0;")
        for page in ("privacy.html", "terms.html"):
            html = (ROOT / page).read_text(encoding="utf-8")
            self.assertIn('url("./assets/pattern-triangles.webp")', html)
            self.assertIn("minecraft7758258@gmail.com", html)
            self.assertNotIn("minecraft7758258258", html)
        privacy = (ROOT / "privacy.html").read_text(encoding="utf-8")
        self.assertIn("localStorage", privacy)
        self.assertIn("PKCE", privacy)
        terms = (ROOT / "terms.html").read_text(encoding="utf-8").lower()
        self.assertIn("not affiliated", terms)

    def test_config_is_public_and_has_no_secrets(self):
        config = (ROOT / "config.js").read_text(encoding="utf-8")
        self.assertIn("window.ABSOLDERDLE_CONFIG", config)
        self.assertRegex(config, r"DISCORD_CLIENT_ID\s*:\s*['\"](?:\d{5,25})?['\"]")
        self.assertIn("DAILY_START_DATE", config)
        self.assertIn("GROUP_WEBHOOK_URL", config)
        self.assertRegex(config, r'GROUP_WEBHOOK_URL\s*:\s*["\']{2}')
        # Only comments mention "secret"; there is no secret value/key in the config.
        stripped = re.sub(r"/\*.*?\*/", "", config, flags=re.S)
        self.assertNotIn("client_secret", stripped.lower())
        self.assertNotIn("token", stripped.lower())
        self.assertNotIn("service_role", stripped.lower())
        self.assertNotIn("supabase", stripped.lower())

    def test_frontend_is_self_contained_pkce_only(self):
        app_js = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
        game_js = (ROOT / "static" / "game.js").read_text(encoding="utf-8")
        for needle in (
            'from "../vendor/sdk/output/index.mjs"',
            'from "./game.js"',
            'from "./wordlists.js"',
            'from "./pkce.js"',
            'from "./guess-dictionary.js"',
            'from "./word-store.js"',
            'from "./group-results.js"',
            "code_challenge_method: \"S256\"",
            "grant_type: \"authorization_code\"",
            "code_verifier: verifier",
            "https://discord.com/api/oauth2/token",
            "DiscordSDK(clientId)",
            '"rpc.activities.write"',
            'const RICH_PRESENCE_DETAILS = "Guessing an Absolver word"',
            "sdk.commands.setActivity({ activity })",
            'const canSaveImage = state.mode !== "discord"',
            "downloadBtn.classList.toggle(\"hidden\", state.mode === \"discord\")",
            "FREE_PLAY_UNLOCKED_KEY",
            "freeplay.unlocked.v1",
            'state.typed.toLowerCase() === "kkkkk"',
            "closeResultBtn",
            "autoShareToggle",
            "maybeAutoShareCurrentResult",
        ):
            self.assertIn(needle, app_js)
        self.assertNotIn("client_secret", app_js.replace("client secret", "").lower())
        self.assertNotIn("DISCORD_BOT_TOKEN", app_js)
        self.assertNotIn("api/token", app_js)
        self.assertNotIn("fetch(\"/api", app_js)
        self.assertNotIn("fetch('/api", app_js)
        self.assertNotIn("http://", app_js.replace("http://www.w3.org", ""))
        for needle in (
            "CATEGORY_HINT_GUESS = 3",
            "FINAL_HINT_GUESS = 6",
            "SUPPORTED_LENGTHS = [5, 6]",
            "DIFFICULTIES = [\"normal\", \"hard\"]",
            "DAILY_START_DATE",
            "setDifficulty",
            "archiveList",
            "Hard Mode word list",
        ):
            self.assertIn(needle, game_js)
        for label in ("Hint at guess", "Category hint", "Final hint at guess", "Final hint", "All hints used"):
            self.assertIn(label, app_js)
        group_js = (ROOT / "static" / "group-results.js").read_text(encoding="utf-8")
        self.assertIn("with_components=true", group_js)
        self.assertIn("https://discord.com/activities/", group_js)
        self.assertIn("attachment://absolverdle-result.png", group_js)
        self.assertIn("Play now!", group_js)
        # No secrets or server-only credentials anywhere in the shipped static JS.
        for path in (ROOT / "static").glob("*.js"):
            text = path.read_text(encoding="utf-8").lower()
            self.assertNotIn("service_role", text, path.name)
            self.assertNotIn("bot_token", text, path.name)

    def test_guess_dictionaries(self):
        dict_js = (ROOT / "static" / "guess-dictionary.js").read_text(encoding="utf-8")
        five = (ROOT / "wordlists" / "dictionaries" / "wordle-allowed-5.txt").read_text(encoding="utf-8").split()
        six = (ROOT / "wordlists" / "dictionaries" / "normal-allowed-6.txt").read_text(encoding="utf-8").split()
        self.assertEqual(len(five), 14855)
        self.assertEqual(len(six), 29874)
        self.assertEqual(len(set(five)), len(five))
        self.assertEqual(len(set(six)), len(six))
        self.assertTrue(all(re.fullmatch(r"[a-z]{5}", w) for w in five))
        self.assertTrue(all(re.fullmatch(r"[a-z]{6}", w) for w in six))
        for word in ("adieu", "audio", "crane", "slate"):
            self.assertIn(word, five)
        for word in ("abacus", "abduct", "tribes"):
            self.assertIn(word, six)
        self.assertNotIn("zzzzz", five)
        self.assertNotIn("zzzzzz", six)
        match = re.search(r"export const GUESS_WORDS = (\{.*\});", dict_js)
        self.assertIsNotNone(match)
        parsed = json.loads(match.group(1))
        self.assertEqual(len(parsed["5"].split()), 14855)
        self.assertEqual(len(parsed["6"].split()), 29874)
        self.assertIn("14,855", dict_js + (ROOT / "wordlists" / "dictionaries" / "README.md").read_text(encoding="utf-8"))

    def test_portal_art_assets(self):
        from PIL import Image

        art_dir = ROOT / "assets" / "discord"
        expected = {
            "app-icon-1024.png": (1024, 1024),
            "cover-image-1024x576.png": (1024, 576),
            "banner-680x240.png": (680, 240),
            "activity-cover-art-1024x576.png": (1024, 576),
            "activity-background-1024x576.png": (1024, 576),
        }
        for name, size in expected.items():
            path = art_dir / name
            self.assertTrue(path.exists(), name)
            self.assertLess(path.stat().st_size, 10 * 1024 * 1024)
            with Image.open(path) as im:
                self.assertEqual(im.size, size, name)
        zip_path = art_dir / "Absolverdle_Discord_Art_Assets.zip"
        with zipfile.ZipFile(zip_path) as zf:
            names = set(zf.namelist())
            for name in expected:
                self.assertIn(name, names)
            self.assertIn("README.txt", names)
        readme = (art_dir / "README.txt").read_text(encoding="utf-8")
        self.assertIn("plain", readme.lower())
        self.assertIn("triangle texture", readme.lower())
        self.assertTrue((art_dir / "source-texture.webp").exists())
        self.assertTrue((art_dir / "source-hero.webp").exists())
        # The site texture is the same overlay asset used by the portal background generator.
        self.assertEqual((art_dir / "source-texture.webp").read_bytes(), (ROOT / "assets" / "pattern-triangles.webp").read_bytes())
        # Background should be plain (dark, low variance at low resolution) rather than busy hero art.
        with Image.open(art_dir / "activity-background-1024x576.png") as im:
            small = im.convert("L").resize((32, 18))
            pixels = list(small.getdata())
            mean = sum(pixels) / len(pixels)
            spread = max(pixels) - min(pixels)
            self.assertLess(mean, 70)
            self.assertLess(spread, 60)
            bg_corner = im.convert("RGB").getpixel((8, 8))
        # Cover, Banner and Activity Cover Art share the exact same plain textured background
        # (corner pixel matches) with their texts/icons/tiles layered on top.
        for name in ("cover-image-1024x576.png", "banner-680x240.png", "activity-cover-art-1024x576.png"):
            with Image.open(art_dir / name) as im:
                self.assertEqual(im.convert("RGB").getpixel((8, 8)), bg_corner, f"{name} does not share the plain background")

    def test_bot_backend_files_and_configuration(self):
        for rel in (
            "static/bot-api.js",
            "worker/src/worker.js",
            "worker/src/words.js",
            "worker/src/word-data.js",
            "worker/migrations/0001_init.sql",
            "worker/wrangler.toml",
            "worker/package.json",
            "worker/test/worker.test.mjs",
            "worker/vendor/noble-ed25519.js",
            "worker/vendor/noble-ed25519.LICENSE",
            ".github/workflows/deploy-worker.yml",
            "tools/build_worker_data.py",
            "tools/register_discord_commands.py",
        ):
            path = ROOT / rel
            self.assertTrue(path.exists(), f"Missing bot backend file: {rel}")
            self.assertGreater(path.stat().st_size, 0, f"Empty bot backend file: {rel}")

        config = (ROOT / "config.js").read_text(encoding="utf-8")
        self.assertRegex(config, r'BOT_API_URL\s*:\s*["\'](?:https://[^"\']+)?["\']')
        self.assertRegex(config, r'BOT_INSTALL_URL\s*:\s*["\']{2}')
        stripped = re.sub(r"/\*.*?\*/", "", config, flags=re.S)
        for forbidden in ("client_secret", "DISCORD_BOT_TOKEN", "service_role", "discord.com/api/webhooks"):
            self.assertNotIn(forbidden.lower(), stripped.lower())

        bot_js = (ROOT / "static" / "bot-api.js").read_text(encoding="utf-8")
        for needle in (
            "normalizeBotApiUrl",
            "blobToBase64",
            "BOT_PROXY_PREFIX",
            "resolveBotApiBase",
            "normalizeInstallUrl",
            "buildResultRequest",
            "shareResultToServer",
            "getGuildStatus",
            "setServerAutoShare",
            "guildShareSummary",
            "describeShareError",
            "discord.com/oauth2/authorize",
        ):
            self.assertIn(needle, bot_js)

        app_js = (ROOT / "static" / "app.js").read_text(encoding="utf-8")
        for needle in (
            'from "./bot-api.js?',
            "resolveBotApiBase",
            "botConfigured",
            "shareCurrentResultToServer",
            "sharedCardPlayersFor",
            "cardPngBase64",
            "refreshGuildStatus",
            "updateServerPanel",
            "onServerAutoShareChange",
            "serverAutoShareToggle",
            "installBotLink",
            "BOT_SHARE_POSTED_KEY",
        ):
            self.assertIn(needle, app_js)
        self.assertNotIn("DISCORD_BOT_TOKEN", app_js)

        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for element_id in (
            "serverSharePanel",
            "serverShareTitle",
            "serverShareDetail",
            "installBotLink",
            "serverAutoShareRow",
            "serverAutoShareToggle",
            "serverAutoShareChannel",
            "serverStatus",
            "webhookTools",
        ):
            self.assertIn(f'id="{element_id}"', html)

        worker_js = (ROOT / "worker" / "src" / "worker.js").read_text(encoding="utf-8")
        for needle in (
            "verifyDiscordSignature",
            "verifyAsync",
            'startsWith("/bot/")',
            "/api/guild/status",
            "/api/prefs",
            "/api/result",
            "/interactions",
            "/absolverdle channel",
            "allowed_mentions",
            "buildMessageForm",
            "shareResultToDiscord",
            "decodeCardPng",
            "card_png_base64",
        ):
            self.assertIn(needle, worker_js)
        # The bot token is read only from Worker secrets and never appears in the static frontend.
        self.assertIn("env.DISCORD_BOT_TOKEN", worker_js)

    def test_worker_config_has_committed_d1_and_public_key(self):
        wrangler = (ROOT / "worker" / "wrangler.toml").read_text(encoding="utf-8")
        self.assertIn('database_id = "7af86daf-b804-44ed-9e79-c16b95c3f80d"', wrangler)
        self.assertIn(
            'DISCORD_PUBLIC_KEY = "abce770d1f715427eadf324345c34f0de09fa0be2e7a49635388f9fc9b3c4cee"',
            wrangler,
        )
        self.assertNotIn("REPLACE_WITH_D1_DATABASE_ID", wrangler)
        workflow = (ROOT / ".github" / "workflows" / "deploy-worker.yml").read_text(encoding="utf-8")
        for name in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "DISCORD_BOT_TOKEN"):
            self.assertIn(name, workflow)
        self.assertIn("d1 migrations apply DB --remote", workflow)
        self.assertNotIn("secret put DISCORD_PUBLIC_KEY", workflow)
        self.assertNotIn("D1_DATABASE_ID", workflow)
        docs = (ROOT / "docs" / "DISCORD_SETUP.md").read_text(encoding="utf-8")
        self.assertIn("wrangler.toml", docs)
        self.assertIn("Workers Builds", docs)
        self.assertNotIn("D1_DATABASE_ID", docs)
        self.assertIn("DISCORD_BOT_TOKEN", docs)

    def test_docs_cover_setup_verification_and_group_results(self):
        setup = (ROOT / "docs" / "DISCORD_SETUP.md").read_text(encoding="utf-8")
        for phrase in (
            "charliedontcode.github.io/Absolverdle/",
            "DAILY_START_DATE",
            "App Verification",
            "Stripe",
            "Discovery Status",
            "privacy.html",
            "terms.html",
            "incoming webhook",
            "Application-owned webhook",
            "Cloudflare Worker",
            "D1",
            "/absolverdle channel",
            "BOT_API_URL",
            "per-server",
            "/interactions",
            "LAUNCH_ACTIVITY",
            "Play now!",
        ):
            self.assertIn(phrase, setup)
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("https://charliedontcode.github.io/Absolverdle/", readme)
        self.assertNotIn("charliedontcode.github.io/absolverdle/", readme)
        self.assertIn("docs/DISCORD_SETUP.md", readme)


JS_ENGINE_TESTS = r"""
async () => {
  const errors = [];
  const results = {};
  const check = (cond, label) => { if (!cond) errors.push(label); };
  const eq = (a, b, label) => { if (JSON.stringify(a) !== JSON.stringify(b)) errors.push(`${label}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
  const expectError = (fn, status, fragment, label) => {
    try { fn(); errors.push(`${label}: expected error`); }
    catch (e) { if (status && e.status !== status) errors.push(`${label}: status ${e.status} !== ${status}`); if (fragment && !String(e.message).includes(fragment)) errors.push(`${label}: "${e.message}" missing "${fragment}"`); }
  };
  try {
    const game = await import('/static/game.js');
    const { WORDS } = await import('/static/wordlists.js');
    const { GUESS_WORDS } = await import('/static/guess-dictionary.js');
    const ws = await import('/static/word-store.js');
    const gr = await import('/static/group-results.js');
    const start = '2026-12-01';
    const mkStorage = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k,v) => m.set(k,String(v)), removeItem: k => m.delete(k), _map: m }; };
    const entries = { '5': WORDS['5'], '6': WORDS['6'] };
    const allCurated = new Set([...WORDS['5'], ...WORDS['6']].map(w => w.word));
    check(!allCurated.has('adieu') && !allCurated.has('audio'), 'adieu/audio should not be curated 5-letter words');
    check(!allCurated.has('abacus') && !allCurated.has('abduct'), 'abacus/abduct should not be curated 6-letter words');

    // --- scoring (duplicates)
    eq(game.scoreGuess('crane', 'slate'), ['gray','gray','green','gray','green'], 'crane/slate');
    eq(game.scoreGuess('geese', 'eagle'), ['yellow','yellow','gray','gray','green'], 'geese/eagle duplicates');
    eq(game.scoreGuess('array', 'crane'), ['yellow','green','gray','gray','gray'], 'array/crane duplicates');
    eq(game.scoreGuess('eerie', 'abide'), ['gray','gray','gray','yellow','green'], 'eerie/abide');

    // --- dates and deterministic daily answers
    let now = new Date('2026-12-26T12:00:00Z');
    const storeA = new game.GameStore({ words: WORDS, dictionary: GUESS_WORDS, storage: mkStorage(), now: () => now, dailyStartDate: start, rng: (() => { let x = 0.13; return () => { x = (x * 9301 + 49297) % 233280 / 233280; return x; }; })() });
    const storeB = new game.GameStore({ words: WORDS, dictionary: GUESS_WORDS, storage: mkStorage(), now: () => now, dailyStartDate: start });
    const today = storeA.todayInfo();
    eq([today.puzzleNo, today.date, today.today], [26, '2026-12-26', '2026-12-26'], 'today info');
    eq(game.puzzleNumberForDate('2026-12-01', start), 1, 'puzzle #1');
    eq(game.puzzleDateForNumber(26, start), '2026-12-26', 'puzzle date');
    eq(game.puzzleNumberForDate('2026-11-20', start), 1, 'before start clamps to #1');
    eq([game.normalizeDateKey('2026-02-30'), game.normalizeDateKey('2026-12-26T00:00:00Z')], [null, '2026-12-26'], 'date normalization');
    eq(storeA.wordCount(5), 110, '5-letter count'); eq(storeA.wordCount(6), 111, '6-letter count');
    const a5 = storeA.dailyEntry(5, 26).word, a6 = storeA.dailyEntry(6, 26).word;
    eq([storeB.dailyEntry(5, 26).word, storeB.dailyEntry(6, 26).word], [a5, a6], 'daily answers deterministic');
    check(a5 !== storeA.dailyEntry(5, 27).word, 'next day answer differs');

    // --- Normal default: accepts Wordle dictionary words, rejects non-words
    const st1 = mkStorage();
    const store = new game.GameStore({ words: WORDS, dictionary: GUESS_WORDS, storage: st1, now: () => now, dailyStartDate: start });
    eq(store.getPrefs('u1').difficulty, 'normal', 'default difficulty normal');
    const g5 = store.newGame('u1', { length: 5, mode: 'daily' });
    eq([g5.game.word_length, g5.game.puzzle_no, g5.game.mode, g5.created], [5, 26, 'daily', true], 'daily 5 game');
    check(!('answer' in g5.game) && !('hint' in g5.game), 'no answer/hint leak in new daily game');
    check(!JSON.stringify(g5.game).includes(a5), 'daily answer not serialized while playing');
    const rAdieu = store.submitGuess('u1', 'adieu', { length: 5, mode: 'daily' });
    eq([rAdieu.game.guesses_used, rAdieu.game.guesses.length, rAdieu.stats.played], [1, 1, 0], 'Normal accepts adieu');
    eq(store.dailyEntry(5, 26).word, a5, 'archive/daily answer still deterministic');
    expectError(() => store.submitGuess('u1', 'zzzzz', { length: 5, mode: 'daily' }), 400, "isn't in the accepted 5-letter word list", 'normal rejects zzzzz');
    expectError(() => store.submitGuess('u1', 'abcd1', { length: 5, mode: 'daily' }), 400, 'letters A-Z', 'rejects digits');
    expectError(() => store.submitGuess('u1', 'abc', { length: 5, mode: 'daily' }), 400, 'exactly 5 letters', 'rejects short');
    expectError(() => store.submitGuess('u1', 'adieu', { length: 5, mode: 'daily' }), 400, 'already guessed', 'duplicate rejected');
    eq(store.getState('u1', { length: 5, mode: 'daily' }).game.guesses_used, 1, 'errors do not consume guesses');
    // Toggling difficulty keeps guesses (Normal-only words survive profile normalization).
    store.setDifficulty('u1', 'hard');
    eq(store.getPrefs('u1').difficulty, 'hard', 'difficulty saved');
    eq(store.getState('u1', { length: 5, mode: 'daily' }).game.guesses.map(g => g.word), ['adieu'], 'hard toggle keeps normal guess');
    expectError(() => store.submitGuess('u1', 'audio', { length: 5, mode: 'daily' }), 400, "Absolverdle 5-letter Hard Mode word list", 'Hard rejects audio');
    eq(store.getState('u1', { length: 5, mode: 'daily' }).game.guesses_used, 1, 'hard rejection does not add guess');
    const storeReloaded = new game.GameStore({ words: WORDS, dictionary: GUESS_WORDS, storage: st1, now: () => now, dailyStartDate: start });
    eq(storeReloaded.getPrefs('u1').difficulty, 'hard', 'difficulty persists across store reload');
    eq(storeReloaded.getState('u1', { length: 5, mode: 'daily' }).game.guesses.map(g => g.word), ['adieu'], 'normal guess persists in hard mode');
    storeReloaded.setDifficulty('u1', 'normal');
    // Hints: guess 3 category only, guess 6 category + description; answer never leaks before finish.
    const wrong = WORDS['5'].map(w => w.word).filter(w => w !== a5 && w !== 'adieu');
    expectError(() => storeReloaded.useHint('u1', { length: 5, mode: 'daily' }), 409, 'guess 3', 'hint locked at guess 2');
    storeReloaded.submitGuess('u1', wrong[0], { length: 5, mode: 'daily' });
    let st = storeReloaded.getState('u1', { length: 5, mode: 'daily' });
    eq([st.game.guesses_used, st.game.hint_tier, st.game.can_hint], [2, 'category', true], 'category hint unlocks on guess 3');
    let h = storeReloaded.useHint('u1', { length: 5, mode: 'daily' });
    eq([h.game.hint_level, h.game.hint_tier], [1, null], 'category hint state');
    eq(h.game.hint, { category: storeReloaded.byWord[5].get(a5).category }, 'category hint reveals category only');
    check(!('description' in h.game.hint) && !('answer' in h.game) && !JSON.stringify(h.game).includes(a5), 'category hint does not leak answer/description');
    expectError(() => storeReloaded.useHint('u1', { length: 5, mode: 'daily' }), 409, 'guess 6', 'category hint cannot be reused');
    storeReloaded.submitGuess('u1', wrong[1], { length: 5, mode: 'daily' });
    storeReloaded.submitGuess('u1', wrong[2], { length: 5, mode: 'daily' });
    st = storeReloaded.getState('u1', { length: 5, mode: 'daily' });
    eq([st.game.guesses_used, st.game.hint_tier, st.game.can_hint], [4, null, false], 'no hint on guess 5');
    storeReloaded.submitGuess('u1', wrong[3], { length: 5, mode: 'daily' });
    st = storeReloaded.getState('u1', { length: 5, mode: 'daily' });
    eq([st.game.guesses_used, st.game.hint_tier, st.game.can_hint], [5, 'final', true], 'final hint unlocks on guess 6');
    h = storeReloaded.useHint('u1', { length: 5, mode: 'daily' });
    const entry = storeReloaded.byWord[5].get(a5);
    eq(h.game.hint, { category: entry.category, description: entry.description }, 'final hint reveals category + description');
    check(!('answer' in h.game) && !JSON.stringify(h.game).includes(a5), 'final hint still hides answer');
    expectError(() => storeReloaded.useHint('u1', { length: 5, mode: 'daily' }), 409, 'All hints', 'no more hints');
    const win = storeReloaded.submitGuess('u1', a5, { length: 5, mode: 'daily' });
    eq([win.game.status, win.game.won, win.game.finished, win.game.answer.word], ['won', true, true, a5], 'won on guess 6');
    eq(win.stats.played, 1, 'daily stats played incremented'); eq(win.stats.guess_distribution['6'], 1, 'guess distribution 6');
    expectError(() => storeReloaded.submitGuess('u1', a5, { length: 5, mode: 'daily' }), 409, 'already over', 'cannot guess after finish');
    // Repeated newGame on today's Daily returns the finished record (no replay).
    const revisited = storeReloaded.newGame('u1', { length: 5, mode: 'daily' });
    eq([revisited.created, revisited.game.finished, revisited.game.guesses_used], [false, true, 6], 'finished daily is not reset');

    // --- 6-letter mode + dictionaries
    const g6 = storeReloaded.newGame('u1', { length: 6, mode: 'daily' });
    eq([g6.game.word_length, g6.game.puzzle_no, g6.game.guesses.length], [6, 26, 0], '6L daily separate from 5L');
    const rAbacus = storeReloaded.submitGuess('u1', 'abacus', { length: 6, mode: 'daily' });
    eq(rAbacus.game.guesses_used, 1, 'Normal accepts 6L dictionary word abacus');
    storeReloaded.setDifficulty('u1', 'hard');
    expectError(() => storeReloaded.submitGuess('u1', 'abduct', { length: 6, mode: 'daily' }), 400, 'Hard Mode word list', 'Hard rejects 6L dictionary word abduct');
    storeReloaded.setDifficulty('u1', 'normal');
    const wrong6 = WORDS['6'].map(w => w.word).filter(w => w !== a6 && w !== 'abacus');
    storeReloaded.submitGuess('u1', wrong6[0], { length: 6, mode: 'daily' });
    const win6 = storeReloaded.submitGuess('u1', a6, { length: 6, mode: 'daily' });
    eq([win6.game.won, win6.game.guesses_used, win6.game.answer.word, win6.stats.played], [true, 3, a6, 1], '6L daily win');
    eq(win6.stats.guess_distribution['3'], 1, '6L distribution');
    eq(storeReloaded.getStats('u1', 5).played, 1, '5L stats independent from 6L');
    eq(storeReloaded.archiveList('u1', 6).items.length, 25, 'archive count for 6L');

    // --- streaks across simulated days (5-letter)
    const st2 = mkStorage();
    let clock = new Date('2026-12-20T12:00:00Z');
    const streakStore = new game.GameStore({ words: WORDS, dictionary: GUESS_WORDS, storage: st2, now: () => clock, dailyStartDate: start });
    const playDaily = (uid, len, winIt = true) => {
      streakStore.newGame(uid, { length: len, mode: 'daily' });
      const ans = streakStore.dailyEntry(len, streakStore.todayInfo().puzzleNo).word;
      if (winIt) return streakStore.submitGuess(uid, ans, { length: len, mode: 'daily' }).stats;
      return streakStore.giveUp(uid, { length: len, mode: 'daily' }).stats;
    };
    const d1 = playDaily('s', 5);
    clock = new Date('2026-12-21T12:00:00Z');
    const d2 = playDaily('s', 5);
    clock = new Date('2026-12-23T12:00:00Z'); // skip 12-22 -> streak resets to 1
    const d3 = playDaily('s', 5);
    clock = new Date('2026-12-24T12:00:00Z');
    const d4 = playDaily('s', 5, false); // loss resets streak to 0, keeps max
    clock = new Date('2026-12-25T12:00:00Z');
    const d5 = playDaily('s', 5);
    clock = new Date('2026-12-26T12:00:00Z');
    const d6 = playDaily('s', 5);
    eq([d1.current_streak, d2.current_streak, d3.current_streak, d4.current_streak, d5.current_streak, d6.current_streak], [1, 2, 1, 0, 1, 2], 'daily streak across wins, gap and loss');
    eq([d3.played, d4.max_streak, d6.played, d6.max_streak], [3, 2, 6, 2], 'streak played/max totals');
    // Archive play & Free play do NOT change daily stats.
    const statsBefore = JSON.stringify(streakStore.getStats('s', 5));
    const arch = streakStore.newGame('s', { length: 5, mode: 'archive', archivePuzzleNo: 3 });
    eq([arch.game.puzzle_no, arch.game.puzzle_date, arch.created], [3, '2026-12-03', true], 'archive game #3');
    const archWin = streakStore.submitGuess('s', streakStore.dailyEntry(5, 3).word, { length: 5, mode: 'archive', archivePuzzleNo: 3 });
    eq(archWin.game.won, true, 'archive can be won'); eq(archWin.stats.played, 6, 'archive win not counted in daily stats');
    eq(JSON.stringify(streakStore.getStats('s', 5)), statsBefore, 'archive leaves stats identical');
    const archiveList = streakStore.archiveList('s', 5);
    eq(archiveList.items[0].puzzle_no, 25, 'archive newest is yesterday');
    const item3 = archiveList.items.find(i => i.puzzle_no === 3);
    eq([item3.status, item3.won, item3.guesses_used], ['won', true, 1], 'archive list shows won #3');
    eq(archiveList.items.find(i => i.puzzle_no === 1).status, 'unplayed', 'archive unplayed');
    // archive win visible again with same record
    const archAgain = streakStore.newGame('s', { length: 5, mode: 'archive', archivePuzzleNo: 3 });
    eq([archAgain.created, archAgain.game.finished, archAgain.game.won], [false, true, true], 'archive resumes finished record');
    // Free play: active resumes, after finish starts a new random game, stats untouched.
    const free1 = streakStore.newGame('s', { length: 5, mode: 'free' });
    eq([free1.game.mode, free1.game.puzzle_no, free1.created], ['free', null, true], 'free game created');
    const freeSame = streakStore.newGame('s', { length: 5, mode: 'free' });
    eq([freeSame.created, freeSame.game.id], [false, free1.game.id], 'free active resumes');
    const freeLost = streakStore.giveUp('s', { length: 5, mode: 'free' });
    eq([freeLost.game.status, freeLost.stats.played], ['lost', 6], 'free give-up not counted');
    const free2 = streakStore.newGame('s', { length: 5, mode: 'free' });
    eq([free2.created, free2.game.status === 'playing'], [true, true], 'free finished starts new random round');
    check(free2.game.id !== free1.game.id && free2.game.answer === undefined, 'new free round id differs and answer hidden');
    eq(streakStore.getPrefs('s'), { length: 5, mode: 'free', archivePuzzleNo: null, difficulty: 'normal' }, 'prefs saved per player');

    // --- custom words (merged) are accepted in Hard Mode and Normal Mode
    const custom = [{ word: 'zarvox', length: 6, category: 'Creature / Flora', description: 'Lab-made test creature.' }];
    const merged = ws.mergeWordLists(WORDS, custom);
    eq([merged['5'].length, merged['6'].length], [110, 112], 'merge adds custom word');
    const st3 = mkStorage();
    const customStore = new game.GameStore({ words: merged, dictionary: GUESS_WORDS, storage: st3, now: () => new Date('2026-12-26T12:00:00Z'), dailyStartDate: start });
    customStore.setDifficulty('u:c', 'hard');
    customStore.newGame('u:c', { length: 6, mode: 'daily' });
    eq(customStore.submitGuess('u:c', 'zarvox', { length: 6, mode: 'daily' }).game.guesses_used, 1, 'custom word accepted in Hard Mode');

    // --- word manager helpers
    const existing = [...WORDS['5'], ...WORDS['6']].map(w => w.word);
    check(!ws.validateWordInput({ word: 'cross', category: 'x', description: 'A valid description here.' }, existing).ok, 'duplicate rejected');
    check(ws.validateWordInput({ word: 'ab', category: 'x', description: 'A valid description here.' }, existing).errors.some(e => e.includes('5 or 6')), 'short rejected');
    check(ws.validateWordInput({ word: 'abc1d', category: 'x', description: 'A valid description here.' }, existing).errors.some(e => e.includes('A-Z')), 'digits rejected');
    check(ws.validateWordInput({ word: 'Zarvox', category: 'Creature / Flora', description: 'Zarvox is a lab creature.' }, existing).errors.some(e => e.includes('must not contain')), 'spoiler description rejected');
    check(ws.validateWordInput({ word: 'Zarvox', category: '', description: 'A lab-made test creature.' }, existing).errors.some(e => e.includes('category')), 'category required');
    const good = ws.validateWordInput({ word: ' Zarvox ', category: 'Creature / Flora', description: 'A lab-made test creature.' }, existing);
    ok_check: {
      if (!good.ok || good.entry.word !== 'zarvox' || good.entry.length !== 6) errors.push('valid custom word entry');
    }
    const jsExport = ws.makeWordlistsJs(merged, { title: 'Test' });
    check(jsExport.includes('export const WORDS =') && jsExport.includes('"zarvox"'), 'wordlists.js export contains custom word');
    const csv = ws.wordsToCsv(merged);
    check(csv.startsWith('"Word","Length","Category","Description"') && csv.includes('"zarvox","6","Creature / Flora"'), 'CSV export contains custom word');
    results.csvLines = csv.split('\r\n').length - 1;
    // Load/save custom words via storage
    const cs = mkStorage();
    ws.saveCustomWords(custom, cs);
    eq(ws.loadCustomWords(cs), custom, 'custom words persist in storage');
    ws.saveCustomWords([], cs);
    eq(ws.loadCustomWords(cs), [], 'custom words can be cleared');

    // --- group-results helpers (no network)
    eq(gr.parseWebhookUrl('https://discord.com/api/webhooks/123456789012345678/abc-DEF_123'), { id: '123456789012345678', token: 'abc-DEF_123', base: 'https://discord.com/api/webhooks/123456789012345678/abc-DEF_123' }, 'valid webhook url parsed');
    eq([gr.parseWebhookUrl('https://example.com/hook'), gr.parseWebhookUrl('http://discord.com/api/webhooks/1/a'), gr.parseWebhookUrl('')], [null, null, null], 'invalid webhook urls rejected');
    eq(gr.buildPlayNowUrl('123456789012345678', 'https://site.example/'), 'https://discord.com/activities/123456789012345678', 'Play now activity deep link');
    eq(gr.buildPlayNowUrl('', 'https://charliedontcode.github.io/Absolverdle/'), 'https://charliedontcode.github.io/Absolverdle/', 'Play now site fallback');
    const demo = gr.demoPlayers(5, null);
    eq([demo.length, demo[0].scoreLabel, demo[1].scoreLabel, demo[2].scoreLabel], [3, '3/6', '5/6', 'X/6'], 'demo players 3/6, 5/6, X/6');
    eq([demo[0].rows.length, demo[0].rows[2].length, demo[2].rows[5].length], [6, 5, 5], 'demo grids have six 5-wide rows');
    const demo6 = gr.demoPlayers(6, null);
    eq([demo6[0].rows[0].length, demo6[1].rows[4].length], [6, 6], 'demo 6L grids are six wide');
    const realPlayer = gr.playerFromGame({ user: { id: 'discord:1', display_name: 'Tester', avatar_url: null }, game: { finished: true, won: true, mode: 'daily', puzzle_no: 26, word_length: 6, guesses_used: 2, max_guesses: 6, guesses: [{ word: 'abacus', score: ['gray','gray','gray','gray','gray','gray'] }, { word: a6, score: ['green','green','green','green','green','green'] }] }, stats: { current_streak: 4 } });
    eq([realPlayer.name, realPlayer.streak, realPlayer.scoreLabel, realPlayer.won, realPlayer.rows.length, realPlayer.rows[1].length], ['Tester', 4, '2/6', true, 2, 6], 'playerFromGame');
    const withReal = gr.demoPlayers(6, realPlayer);
    eq([withReal.length, withReal[0].name, withReal[1].scoreLabel, withReal[2].scoreLabel], [3, 'Tester', '3/6', 'X/6'], 'demo players use real player when finished');
    const payload = gr.buildGroupMessagePayload({ players: demo, puzzleNo: 26, length: 5, dateLabel: 'Dec 26, 2026', playNowUrl: 'https://discord.com/activities/123456789012345678', demo: true });
    check(payload.content.includes('Absolverdle No. 26 · 5 letters') && payload.content.includes('🥳 3/6: @Prospect') && payload.content.includes('X/6: @Moros'), 'payload content summary');
    check(payload.content.includes('14 day streak'), 'payload mentions group streak');
    eq(payload.components[0].components[0], { type: 2, style: 5, label: 'Play now!', url: 'https://discord.com/activities/123456789012345678' }, 'link button component');
    eq(payload.embeds[0].image.url, 'attachment://absolverdle-result.png', 'image attachment embed');
    eq(payload.attachments[0].filename, 'absolverdle-result.png', 'attachment descriptor');
    const autoPayload = gr.buildGroupMessagePayload({ players: [realPlayer], puzzleNo: 26, length: 6, dateLabel: 'Dec 26, 2026', playNowUrl: 'https://discord.com/activities/1586276836936261735', mentionUserId: '123456789012345678' });
    check(autoPayload.content.startsWith('<@123456789012345678> **Absolverdle No. 26 · 6 letters**'), 'auto-share mention prefix');
    check(autoPayload.content.includes('Here is your result for Dec 26, 2026:') && autoPayload.content.includes('🥳 2/6: @Tester'), 'auto-share content');
    eq(autoPayload.allowed_mentions, { parse: [], users: ['123456789012345678'] }, 'auto-share mentions only the player');
    check(!JSON.stringify(autoPayload).includes('demo group'), 'auto-share payload is not labelled demo');

    // --- canvas result card renders (3-player and 1-player)
    const canvas = document.createElement('canvas');
    await gr.renderGroupCard(canvas, { title: 'Absolverdle No. 26', players: withReal, length: 6 });
    eq([canvas.width, canvas.height], [2000, 864], 'group canvas 2x resolution');
    const singleCanvas = document.createElement('canvas');
    await gr.renderGroupCard(singleCanvas, { title: 'Absolverdle No. 26', players: [realPlayer], length: 6 });
    eq([singleCanvas.width, singleCanvas.height], [896, 864], 'single-player auto-share canvas is narrower');
    check(singleCanvas.toDataURL('image/png').startsWith('data:image/png;base64,'), 'single-player card exportable');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let nonBg = 0; for (let i = 0; i < data.length; i += 4 * 101) { if (data[i] > 40 || data[i+1] > 60 || data[i+2] > 50) nonBg++; }
    check(nonBg > 0, 'canvas card is not blank');
    results.canvasBytes = canvas.toDataURL('image/png').length;
    const blob = await gr.canvasToBlob(canvas);
    eq([blob.type, blob.size > 20000], ['image/png', true], 'canvas PNG blob');
    // avatar that fails to load falls back to initials and does not taint the canvas
    const canvas2 = document.createElement('canvas');
    await gr.renderGroupCard(canvas2, { title: 'Absolverdle No. 26', players: demo, length: 5 });
    const url2 = canvas2.toDataURL('image/png'); check(url2.startsWith('data:image/png;base64,'), 'card with failed avatar still exportable');

    results.today = today; results.a5 = a5; results.a6 = a6;
    results.errors = errors;
    return results;
  } catch (e) {
    errors.push('EXCEPTION: ' + (e && e.stack ? e.stack : e));
    results.errors = errors;
    return results;
  }
}
"""


@unittest.skipUnless(HAS_PLAYWRIGHT and BROWSER, BROWSER_REASON)
class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from preview import make_server

        cls.server = make_server(0, "127.0.0.1")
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

    def open_page(self, viewport=None, permissions=None, url_path="/index.html", accept_downloads=True):
        context = self.browser.new_context(
            viewport=viewport or {"width": 1180, "height": 760},
            device_scale_factor=1,
            permissions=permissions or [],
            accept_downloads=accept_downloads,
        )
        page = context.new_page()
        messages = []
        page.on("console", lambda msg: messages.append(f"console.{msg.type}: {msg.text}") if msg.type == "error" else None)
        page.on("pageerror", lambda err: messages.append(f"pageerror: {err}"))
        page.on("dialog", lambda dialog: dialog.accept())
        page.goto(self.base_url + url_path, wait_until="networkidle")
        if "studio.html" in url_path:
            page.wait_for_selector("#wordForm", state="attached", timeout=8000)
        else:
            page.wait_for_selector("#app:not(.hidden)", timeout=8000)
        page.wait_for_timeout(200)
        self.addCleanup(context.close)
        return page, messages

    def wait_unlocked(self, page, timeout=5000):
        page.wait_for_timeout(80)
        page.wait_for_function("() => !document.querySelector('#keyboard').classList.contains('is-locked')", timeout=timeout)
        page.wait_for_timeout(100)

    def stats_values(self, page):
        """Open the Stats tab, read headline/values/distribution, then return to Play."""
        page.click("#tabStatsBtn")
        page.wait_for_timeout(220)
        data = {
            "title": page.inner_text("#statsBody .card-title"),
            "values": [page.locator("#statsBody .stat-value").nth(i).inner_text() for i in range(4)],
            "dist": [page.locator("#statsBody .dist-count").nth(i).inner_text() for i in range(6)],
            "visible": page.locator("#statsTab").is_visible(),
            "playHidden": page.locator("#playPanel").evaluate("el => el.classList.contains('hidden')"),
        }
        page.click("#tabPlayBtn")
        page.wait_for_timeout(250)
        return data

    def type_guess(self, page, word):
        page.keyboard.type(word, delay=8)
        page.keyboard.press("Enter")
        page.wait_for_timeout(120)
        self.wait_unlocked(page)

    def answers(self, page):
        return page.evaluate(
            """async () => {
              const g = await import('/static/game.js'); const { WORDS } = await import('/static/wordlists.js');
              const cfg = (window.ABSOLDERDLE_CONFIG || {});
              const s = new g.GameStore({ words: WORDS, dailyStartDate: cfg.DAILY_START_DATE || g.DEFAULT_DAILY_START_DATE });
              const t = s.todayInfo();
              return { puzzleNo: t.puzzleNo, today: t.today, a5: s.dailyEntry(5, t.puzzleNo).word, a6: s.dailyEntry(6, t.puzzleNo).word,
                arch25_5: s.dailyEntry(5, Math.max(1, t.puzzleNo - 1)).word, arch24_6: s.dailyEntry(6, Math.max(1, t.puzzleNo - 2)).word };
            }"""
        )

    def test_js_engine_difficulties_modes_daily_archive_custom_words_and_group_card(self):
        page, messages = self.open_page()
        result = page.evaluate(JS_ENGINE_TESTS)
        self.assertEqual(result["errors"], [])
        self.assertEqual(messages, [])
        self.assertEqual(result["today"]["puzzleNo"], 26)

    def test_ui_daily_normal_vs_hard_six_letters_archive_and_persistence(self):
        page, messages = self.open_page(permissions=["clipboard-read", "clipboard-write"])
        info = self.answers(page)
        a5, a6 = info["a5"], info["a6"]
        # Default state: Daily 5 letters, Normal mode, 30 tiles. Free play is hidden.
        self.assertEqual(page.locator(".tile").count(), 30)
        self.assertIn("Normal", page.inner_text("#difficultyBtn"))
        self.assertIn(f"Daily #{info['puzzleNo']}", page.inner_text("#dailyModeBtn"))
        self.assertEqual(" ".join(page.locator("#lengthToggle .seg-btn.active").inner_text().split()), "5 letters")
        # The old sidebar stats panel is gone: Play is the default tab and Stats lives in its own tab.
        self.assertTrue(page.locator("#playPanel").is_visible())
        self.assertFalse(page.locator("#statsTab").is_visible())
        self.assertEqual(page.locator(".side-panel").count(), 0)
        self.assertEqual(page.locator("#statsDialog").count(), 0)
        # Free play mode button is hidden by default (easter egg only).
        self.assertIn("hidden", page.locator("#freeModeBtn").get_attribute("class"))
        self.assertFalse(page.locator("#freeModeBtn").is_visible())
        self.assertEqual(page.locator("#modeToggle .seg-btn:visible").count(), 2)  # Daily + Archive only
        # Normal accepts a Wordle-only word.
        self.type_guess(page, "adieu")
        self.assertEqual(page.locator(".row-active").count(), 1)
        self.assertEqual(page.locator(".tile").count(), 30)
        self.assertEqual(page.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 5)
        self.assertIn("Guess 2 of 6", page.inner_text("#messageBar"))
        # Hard Mode rejects a second Wordle-only word.
        page.click("#difficultyBtn")
        page.wait_for_timeout(150)
        self.assertIn("Hard Mode", " ".join(page.inner_text("#difficultyBtn").split()))
        page.keyboard.type("audio", delay=5)
        page.keyboard.press("Enter")
        page.wait_for_timeout(250)
        self.assertIn("Hard Mode word list", page.inner_text("#messageBar"))
        profile = page.evaluate("JSON.parse(localStorage.getItem('absolverdle.profile.v3.guest'))")
        self.assertEqual(profile["games"][f"daily:5:{info['puzzleNo']}"]["guesses"], ["adieu"])
        self.assertEqual(profile["prefs"]["difficulty"], "hard")
        for _ in range(5):
            page.keyboard.press("Backspace")
        # Back to Normal, win the Daily.
        page.click("#difficultyBtn")
        page.wait_for_timeout(150)
        self.assertIn("Normal", page.inner_text("#difficultyBtn"))
        self.type_guess(page, a5)
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=5000)
        page.wait_for_timeout(350)
        self.assertIn("2 of 6", page.inner_text(".result-title"))
        self.assertIn(f"daily #{info['puzzleNo']}", page.inner_text(".result-kicker").lower())
        # Guest demo still has Save image; primary action is View stats now that Free play is hidden.
        self.assertEqual([b.strip() for b in page.locator("#resultPanel .result-actions button").all_inner_texts()], ["View stats", "Copy result", "Save image"])
        self.assertEqual(page.locator("#closeResultBtn").count(), 1)
        # On a short Discord-like Activity viewport the result card fits without any scrollbar.
        page.set_viewport_size({"width": 1170, "height": 600})
        page.wait_for_timeout(250)
        fit = page.evaluate(
            """() => { const o = document.querySelector('#resultPanel'); const c = document.querySelector('.result-card');
              const or = o.getBoundingClientRect(); const cr = c.getBoundingClientRect();
              return { overflowY: getComputedStyle(o).overflowY, scroll: o.scrollHeight, client: o.clientHeight,
                cardTop: cr.top, cardBottom: cr.bottom, overlayTop: or.top, overlayBottom: or.bottom, pageScroll: document.documentElement.scrollHeight }; }"""
        )
        self.assertNotIn(fit["overflowY"], ("auto", "scroll"), fit)
        self.assertLessEqual(fit["scroll"], fit["client"] + 1, fit)
        self.assertGreaterEqual(fit["cardTop"], fit["overlayTop"] - 1, fit)
        self.assertLessEqual(fit["cardBottom"], fit["overlayBottom"] + 1, fit)
        self.assertLessEqual(fit["pageScroll"], 600, fit)
        page.set_viewport_size({"width": 1180, "height": 760})
        page.wait_for_timeout(250)
        # Stats live in their own tab.
        stats5 = self.stats_values(page)
        self.assertEqual(" ".join(stats5["title"].split()), "Daily stats · 5 letters")
        self.assertTrue(stats5["visible"] and stats5["playHidden"])
        self.assertEqual(stats5["values"], ["1", "100", "1", "1"])
        self.assertEqual(stats5["dist"], ["0", "1", "0", "0", "0", "0"])
        # Switching the stats length inside the tab is independent from the game (still 5-letter Daily).
        page.click("#tabStatsBtn")
        page.wait_for_timeout(180)
        page.click('#statsLengthToggle button[data-stats-length="6"]')
        page.wait_for_timeout(180)
        self.assertEqual(" ".join(page.inner_text("#statsBody .card-title").split()), "Daily stats · 6 letters")
        self.assertEqual(page.locator("#statsBody .stat-value").first.inner_text(), "0")
        page.click("#statsBackBtn")
        page.wait_for_timeout(200)
        self.assertTrue(page.locator("#playPanel").is_visible())
        self.assertFalse(page.locator("#statsTab").is_visible())
        self.assertEqual(page.locator("#tabPlayBtn").get_attribute("aria-selected"), "true")
        # Copy result (emoji grid with puzzle number + length).
        page.click("#copyBtn")
        page.wait_for_timeout(150)
        clip = page.evaluate("navigator.clipboard.readText()").replace("\r\n", "\n")
        self.assertTrue(clip.startswith(f"Absolverdle #{info['puzzleNo']} · 5 letters · 2/6\n"), repr(clip[:60]))
        self.assertEqual(len(clip.split("\n")), 3)
        # Save image downloads a custom result PNG (demo site only; hidden inside Discord).
        with page.expect_download(timeout=8000) as dl:
            page.click("#saveImageBtn")
        self.assertEqual(dl.value.suggested_filename, f"absolverdle-{info['puzzleNo']}-5letters.png")
        page.wait_for_timeout(250)
        # Closing the result popup lets the player review the board/guesses; View result reopens it.
        page.click("#closeResultBtn")
        page.wait_for_timeout(300)
        self.assertIn("hidden", page.locator("#resultPanel").get_attribute("class"))
        self.assertEqual(page.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 10)  # two 5-letter rows
        self.assertEqual(page.locator(".row-active").count(), 0)
        self.assertTrue(page.locator("#showResultBtn").is_visible())
        self.assertIn("Result hidden", page.inner_text("#messageBar"))
        page.keyboard.type("xx")
        page.wait_for_timeout(100)
        self.assertEqual(page.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 10)
        page.click("#showResultBtn")
        page.wait_for_timeout(300)
        self.assertIn("result-overlay", page.locator("#resultPanel").get_attribute("class"))
        self.assertNotIn("hidden", page.locator("#resultPanel").get_attribute("class"))
        # Primary action on a finished Daily opens the Stats tab.
        page.click("#playAgainBtn")
        page.wait_for_timeout(250)
        self.assertTrue(page.locator("#statsTab").is_visible())
        self.assertTrue(page.locator("#tabStatsBtn").evaluate("el => el.classList.contains('active')"))
        page.click("#statsBackBtn")
        page.wait_for_timeout(250)
        # Switch to 6 letters from the finished 5-letter Daily: fresh 6-letter Daily.
        page.click('#lengthToggle button[data-length="6"]')
        page.wait_for_timeout(450)
        self.assertEqual(page.locator(".tile").count(), 36)
        self.assertIn("Daily #", page.inner_text("#dailyModeBtn"))
        self.assertIn("hidden", page.locator("#resultPanel").get_attribute("class"))
        stats6 = self.stats_values(page)
        self.assertEqual(" ".join(stats6["title"].split()), "Daily stats · 6 letters")
        self.assertEqual(stats6["values"], ["0", "0", "0", "0"])
        page.keyboard.type("abduct", delay=5)
        page.keyboard.press("Enter")
        page.wait_for_selector(".keyboard:not(.is-locked)", timeout=4000)
        self.type_guess(page, a6)
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=5000)
        page.wait_for_timeout(300)
        self.assertIn(f"daily #{info['puzzleNo']}", page.inner_text(".result-kicker").lower())
        self.assertIn("6 letters", page.inner_text(".result-kicker").lower())
        stats6win = self.stats_values(page)
        self.assertEqual(stats6win["values"], ["1", "100", "1", "1"])
        self.assertEqual(stats6win["dist"], ["0", "1", "0", "0", "0", "0"])  # abduct + answer = 2 guesses
        # Archive dialog: 25 past puzzles (newest first), switch length tab, play an older 6L puzzle.
        page.click("#archiveModeBtn")
        page.wait_for_selector("#archiveDialog[open]", timeout=3000)
        page.wait_for_timeout(200)
        rows = page.locator("#archiveBody .archive-row")
        self.assertEqual(rows.count(), info["puzzleNo"] - 1)
        self.assertIn(f"#{info['puzzleNo'] - 1}", rows.first.inner_text())
        self.assertIn(f"Daily #{info['puzzleNo']}", page.inner_text("#archiveBody"))
        page.click('[data-archive-length-tab="6"]')
        page.wait_for_timeout(200)
        self.assertEqual(" ".join(page.locator("#archiveBody .seg-btn.active").inner_text().split()), "6 letters")
        page.click(f'#archiveBody .archive-row[data-archive-puzzle="{info["puzzleNo"] - 2}"]')
        page.wait_for_timeout(600)
        self.assertFalse(page.evaluate("document.querySelector('#archiveDialog').open"))
        self.assertTrue(page.locator("#archiveModeBtn").evaluate("el => el.classList.contains('active')"))
        banner = page.inner_text("#archiveBanner").lower()
        self.assertIn("archive", banner)
        self.assertIn(f"#{info['puzzleNo'] - 2}", banner)
        self.assertIn("6 letters", banner)
        self.assertEqual(page.locator(".tile").count(), 36)
        self.type_guess(page, info["arch24_6"])
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=5000)
        page.wait_for_timeout(300)
        self.assertIn("archive #", page.inner_text(".result-kicker").lower())
        self.assertEqual(page.locator("#playAgainBtn").inner_text().strip(), "Back to today")
        # Archive win must not change daily 6-letter stats.
        stats6after = self.stats_values(page)
        self.assertEqual(stats6after["values"], ["1", "100", "1", "1"])
        self.assertEqual(stats6after["dist"], ["0", "1", "0", "0", "0", "0"])
        # Back to today -> today's 6L Daily result overlay again.
        page.click("#playAgainBtn")
        page.wait_for_timeout(500)
        self.assertTrue(page.locator("#dailyModeBtn").evaluate("el => el.classList.contains('active')"))
        self.assertNotIn("hidden", page.locator("#resultPanel").get_attribute("class"))
        self.assertIn(f"daily #{info['puzzleNo']}", page.inner_text(".result-kicker").lower())
        # Reload: prefs + stats + records persist (view = daily 6L finished result visible again).
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#app:not(.hidden)", timeout=8000)
        page.wait_for_timeout(500)
        self.assertEqual(page.locator(".tile").count(), 36)
        self.assertTrue(page.locator("#dailyModeBtn").evaluate("el => el.classList.contains('active')"))
        self.assertIn("Normal", page.inner_text("#difficultyBtn"))
        self.assertIn("hidden", page.locator("#freeModeBtn").get_attribute("class"))
        self.assertIn(f"daily #{info['puzzleNo']}", page.inner_text(".result-kicker").lower())
        profile = page.evaluate("JSON.parse(localStorage.getItem('absolverdle.profile.v3.guest'))")
        self.assertEqual(profile["games"][f"daily:5:{info['puzzleNo']}"]["guesses"], ["adieu", a5])
        self.assertEqual(profile["games"][f"daily:6:{info['puzzleNo']-2}"]["status"], "won")
        self.assertEqual(profile["stats"]["5"]["wins"], 1)
        self.assertEqual(profile["stats"]["6"]["wins"], 1)
        self.assertEqual(messages, [])

    def test_free_play_easter_egg_kkkkk(self):
        page, messages = self.open_page()
        info = self.answers(page)
        self.assertFalse(page.locator("#freeModeBtn").is_visible())
        self.assertIn("hidden", page.locator("#freeModeBtn").get_attribute("class"))
        # Type KKKKK and press Enter: unlocks and opens Free play without using a guess.
        page.keyboard.type("kkkkk", delay=8)
        self.assertEqual([t for t in page.locator(".row-active .tile").all_inner_texts()], ["K", "K", "K", "K", "K"])
        page.keyboard.press("Enter")
        page.wait_for_timeout(700)
        self.assertIn("Easter egg", page.inner_text("#messageBar"))
        self.assertTrue(page.locator("#freeModeBtn").is_visible())
        self.assertTrue(page.locator("#freeModeBtn").evaluate("el => el.classList.contains('active')"))
        self.assertEqual(page.evaluate("localStorage.getItem('absolverdle.freeplay.unlocked.v1')"), "1")
        self.assertIn("hidden", page.locator("#resultPanel").get_attribute("class"))
        self.assertEqual(page.locator(".tile").count(), 30)
        self.assertEqual(page.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 0)
        profile = page.evaluate("JSON.parse(localStorage.getItem('absolverdle.profile.v3.guest'))")
        daily_key = f"daily:5:{info['puzzleNo']}"
        self.assertEqual(profile["games"][daily_key]["guesses"], [])  # kkkkk was not submitted as a guess
        self.assertEqual(profile["games"]["free:5"]["status"], "playing")
        self.assertEqual(profile["prefs"]["mode"], "free")
        self.assertEqual(profile["stats"]["5"]["played"], 0)
        # Free play round: give up -> Play again starts a fresh random Free play round.
        page.click("#giveUpBtn")
        page.wait_for_selector("#confirmDialog[open]", timeout=2000)
        page.click("#confirmGiveUpBtn")
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=3000)
        page.wait_for_timeout(250)
        self.assertIn("free", page.inner_text(".result-kicker").lower())
        self.assertEqual(page.locator("#playAgainBtn").inner_text().strip(), "Play again")
        page.click("#playAgainBtn")
        page.wait_for_timeout(500)
        self.assertIn("hidden", page.locator("#resultPanel").get_attribute("class"))
        self.assertIn("Guess 1 of 6", page.inner_text("#messageBar"))
        self.assertTrue(page.locator("#freeModeBtn").evaluate("el => el.classList.contains('active')"))
        profile = page.evaluate("JSON.parse(localStorage.getItem('absolverdle.profile.v3.guest'))")
        self.assertEqual(profile["games"]["free:5"]["status"], "playing")
        self.assertEqual(profile["stats"]["5"]["played"], 0)  # free play never affects daily stats
        # Back to Daily: the original Daily round is untouched (no guesses used).
        page.click("#dailyModeBtn")
        page.wait_for_timeout(450)
        self.assertIn("Guess 1 of 6", page.inner_text("#messageBar"))
        self.assertEqual(page.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 0)
        self.assertEqual(page.locator("#dailyModeBtn").get_attribute("class").split(), ["seg-btn", "active"])
        # Unlock persists across reloads; Free play button stays visible.
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#app:not(.hidden)", timeout=8000)
        page.wait_for_timeout(350)
        self.assertTrue(page.locator("#freeModeBtn").is_visible())
        self.assertTrue(page.locator("#dailyModeBtn").evaluate("el => el.classList.contains('active')"))
        self.assertEqual(page.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 0)
        page.click("#freeModeBtn")
        page.wait_for_timeout(450)
        self.assertTrue(page.locator("#freeModeBtn").evaluate("el => el.classList.contains('active')"))
        self.assertEqual(page.locator(".tile").count(), 30)
        self.assertIn("Guess 1 of 6", page.inner_text("#messageBar"))
        self.assertEqual(messages, [])

    def test_ui_group_results_dialog_and_studio_word_manager(self):
        page, messages = self.open_page(viewport={"width": 1280, "height": 900}, url_path="/studio.html")
        self.assertIn("Demo Lab", page.title())
        archive_label = page.locator("#labArchiveSize").inner_text()
        self.assertRegex(archive_label, r"^\d+ past puzzles$")
        self.assertGreaterEqual(int(archive_label.split()[0]), 25)
        self.assertEqual(page.locator("#wordTableBody tr").count(), 221)
        # Validation errors: duplicate + spoiler.
        page.fill("#newWord", "cross")
        page.fill("#newCategory", "Combat Move")
        page.fill("#newDescription", "A duplicate word description that should fail validation.")
        page.click("#wordForm button[type=submit]")
        page.wait_for_timeout(150)
        self.assertIn("already in the word list", page.inner_text("#wordErrors"))
        page.fill("#newWord", "Zarvox")
        page.fill("#newCategory", "Creature / Flora")
        self.assertEqual(page.input_value("#newLength"), "6 letters")
        page.fill("#newDescription", "Zarvox is a test creature from the lab.")
        page.click("#wordForm button[type=submit]")
        page.wait_for_timeout(150)
        self.assertIn("must not contain the answer word", page.inner_text("#wordErrors"))
        # Valid custom word.
        page.fill("#newDescription", "A test creature added from the Demo Lab word manager.")
        page.click("#wordForm button[type=submit]")
        page.wait_for_timeout(300)
        self.assertIn("222 words", page.inner_text("#wordCounts"))
        self.assertIn("1 custom", page.inner_text("#wordCounts"))
        self.assertIn("zarvox", page.inner_text("#wordStatus").lower())
        page.fill("#wordSearch", "zarvox")
        page.wait_for_timeout(150)
        row_text = page.locator("#wordTableBody tr").first.inner_text()
        self.assertIn("zarvox", row_text)
        self.assertIn("Custom", row_text)
        page.select_option("#wordFilterLength", "6")
        page.select_option("#wordFilterSource", "custom")
        page.wait_for_timeout(150)
        self.assertEqual(page.locator("#wordTableBody tr").count(), 1)
        # Download exports.
        with page.expect_download() as dl:
            page.click("#exportJsBtn")
        js = Path(dl.value.path()).read_text(encoding="utf-8")
        self.assertEqual(dl.value.suggested_filename, "wordlists.js")
        self.assertIn("export const WORDS =", js)
        self.assertIn('"zarvox"', js)
        with page.expect_download() as dl2:
            page.click("#exportCsvBtn")
        csv = Path(dl2.value.path()).read_text(encoding="utf-8-sig")
        self.assertEqual(dl2.value.suggested_filename, "absolverdle-words.csv")
        self.assertIn('"zarvox","6","Creature / Flora"', csv)
        self.assertEqual(len(csv.splitlines()), 223)  # header + 222 words
        # Same browser context: custom word is merged into the game and accepted even in Hard Mode.
        game = page.context.new_page()
        game_errors = []
        game.on("pageerror", lambda err: game_errors.append(str(err)))
        game.goto(self.base_url + "/index.html?demo=1", wait_until="networkidle")
        game.wait_for_selector("#app:not(.hidden)", timeout=8000)
        game.wait_for_timeout(250)
        game.click("#difficultyBtn")
        game.wait_for_timeout(150)
        game.click('#lengthToggle button[data-length="6"]')
        game.wait_for_timeout(450)
        game.keyboard.type("zarvox", delay=8)
        game.keyboard.press("Enter")
        game.wait_for_timeout(1400)
        self.assertIn("Hard Mode", " ".join(game.inner_text("#difficultyBtn").split()))
        self.assertEqual(game.evaluate("[...document.querySelectorAll('.tile')].filter(t => t.textContent).length"), 6)
        self.assertEqual(game.evaluate("JSON.parse(localStorage.getItem('absolverdle.profile.v3.guest')).games[Object.keys(JSON.parse(localStorage.getItem('absolverdle.profile.v3.guest')).games).find(k => k.startsWith('daily:6:'))].guesses"), ["zarvox"])
        # Group results dialog in the same game tab.
        game.click("#groupBtn")
        game.wait_for_selector("#groupDialog[open]", timeout=3000)
        game.wait_for_timeout(900)
        data_len = game.evaluate("document.querySelector('#groupCanvas').toDataURL('image/png').length")
        self.assertGreater(data_len, 100000)
        self.assertTrue(game.locator("#postGroupBtn").is_disabled())
        with game.expect_download(timeout=8000) as gdl:
            game.click("#downloadGroupBtn")
        self.assertTrue(gdl.value.suggested_filename.startswith("absolverdle-group-"))
        self.assertIn("downloaded", game.inner_text("#groupStatus").lower())
        game.fill("#webhookInput", "https://discord.com/api/webhooks/123456789012345678/fake-token-for-test")
        self.assertFalse(game.locator("#postGroupBtn").is_disabled())
        game.fill("#webhookInput", "not a webhook")
        self.assertTrue(game.locator("#postGroupBtn").is_disabled())
        game.click("#groupDialog [data-close-dialog]")
        game.wait_for_timeout(200)
        game.close()
        # Back in studio: delete custom word, verify removal, reset data.
        page.select_option("#wordFilterSource", "all")
        page.select_option("#wordFilterLength", "all")
        page.fill("#wordSearch", "zarvox")
        page.wait_for_timeout(150)
        page.click('[data-delete-word="zarvox"]')
        page.wait_for_timeout(300)
        self.assertIn("221 words", page.inner_text("#wordCounts"))
        page.fill("#wordSearch", "")
        page.click("#resetProgressBtn")
        page.wait_for_timeout(250)
        self.assertEqual(page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('absolverdle.profile.')).length"), 0)
        self.assertEqual(page.evaluate("localStorage.getItem('absolverdle.customwords.v1')"), "[]")
        self.assertEqual(game_errors, [])
        self.assertEqual(messages, [])

    def test_auto_share_posts_generated_result_once(self):
        page, messages = self.open_page(permissions=["clipboard-read", "clipboard-write"])
        webhook = "https://discord.com/api/webhooks/123456789012345678/faketoken"
        posts = []

        def handle_webhook(route):
            request = route.request
            posts.append({"url": request.url, "method": request.method, "body": request.post_data_buffer or b""})
            route.fulfill(status=200, content_type="application/json", body=json.dumps({"id": "999", "channel_id": "1"}))

        page.route("https://discord.com/api/webhooks/**", handle_webhook)
        info = self.answers(page)
        # A locally saved webhook allows the auto-share flow to be tested from the demo site.
        page.evaluate("(url) => localStorage.setItem('absolverdle.group.webhook.v1', url)", webhook)
        page.wait_for_timeout(300)
        self.assertEqual(len(posts), 0)
        # Auto-share is on by default in the Group results dialog.
        page.click("#groupBtn")
        page.wait_for_selector("#groupDialog[open]", timeout=3000)
        self.assertTrue(page.locator("#autoShareToggle").is_checked())
        page.click("#groupDialog [data-close-dialog]")
        page.wait_for_timeout(200)
        # Finish today's 5-letter Daily: one wrong curated guess + the answer.
        wrong = page.evaluate(
            """async (ans) => { const { WORDS } = await import('/static/wordlists.js'); return WORDS['5'].map(w => w.word).find(w => w !== ans); }""",
            info["a5"],
        )
        self.type_guess(page, wrong)
        self.assertEqual(len(posts), 0)
        self.type_guess(page, info["a5"])
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=5000)
        page.wait_for_function("() => document.querySelector('#resultShareNote') && !document.querySelector('#resultShareNote').classList.contains('hidden')", timeout=8000)
        page.wait_for_timeout(250)
        self.assertEqual(len(posts), 1)
        post = posts[0]
        self.assertEqual(post["method"], "POST")
        self.assertIn("wait=true", post["url"])
        self.assertIn("with_components=true", post["url"])
        raw_bytes = post["body"]
        raw = raw_bytes.decode("latin-1")
        match = re.search(rb'name="payload_json"\r\n\r\n(\{.*?\})\r\n--', raw_bytes, re.S)
        self.assertIsNotNone(match, raw[:400])
        payload = json.loads(match.group(1).decode("utf-8"))
        self.assertIn("**Absolverdle No. ", payload["content"])
        self.assertIn("5 letters**", payload["content"])
        self.assertIn("🥳 2/6: @Guest", payload["content"])
        self.assertEqual(payload["embeds"][0]["image"]["url"], "attachment://absolverdle-result.png")
        self.assertEqual(payload["components"][0]["components"][0]["label"], "Play now!")
        self.assertEqual(payload["components"][0]["components"][0]["url"], "https://discord.com/activities/1586276836936261735")
        self.assertEqual(payload["allowed_mentions"], {"parse": []})
        self.assertIn('name="files[0]"', raw)
        self.assertIn('filename="absolverdle-result.png"', raw)
        self.assertTrue(post["body"].startswith(b"--") and b"\x89PNG\r\n\x1a\n" in post["body"])
        self.assertIn("shared to discord automatically", page.inner_text("#resultShareNote").lower())
        posted_key = f"daily:5:{info['puzzleNo']}"
        self.assertIn(posted_key, json.loads(page.evaluate("localStorage.getItem('absolverdle.autoshare.posted.v1')")))
        # Reloading the finished Daily must not post the result a second time.
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#app:not(.hidden)", timeout=8000)
        page.wait_for_timeout(1700)
        self.assertEqual(len(posts), 1)
        # Turning auto-share off prevents the 6-letter Daily from posting too.
        page.click("#groupBtn")
        page.wait_for_selector("#groupDialog[open]", timeout=3000)
        page.wait_for_timeout(200)
        page.uncheck("#autoShareToggle")
        page.wait_for_timeout(120)
        self.assertEqual(page.evaluate("localStorage.getItem('absolverdle.autoshare.enabled.v1')"), "0")
        page.click("#groupDialog [data-close-dialog]")
        page.wait_for_timeout(200)
        page.click('#lengthToggle button[data-length="6"]')
        page.wait_for_timeout(450)
        self.type_guess(page, info["a6"])
        page.wait_for_selector("#resultPanel:not(.hidden)", timeout=5000)
        page.wait_for_timeout(1500)
        self.assertEqual(len(posts), 1)
        self.assertTrue(page.locator("#resultShareNote").evaluate("el => el.classList.contains('hidden')"))
        self.assertEqual(messages, [])

    def test_responsive_layouts(self):
        for width, height in ((1180, 760), (1170, 600), (980, 680), (800, 600), (768, 1024), (390, 844), (360, 740), (320, 568)):
            with self.subTest(size=f"{width}x{height}"):
                page, messages = self.open_page(viewport={"width": width, "height": height})
                def metrics():
                    return page.evaluate(
                        """() => {
                          const kb = document.querySelector('#keyboard').getBoundingClientRect();
                          const htmlBg = getComputedStyle(document.documentElement).backgroundImage;
                          const tabs = document.querySelector('.view-tabs').getBoundingClientRect();
                          const brand = document.querySelector('.brand').getBoundingClientRect();
                          const right = document.querySelector('.topbar-right').getBoundingClientRect();
                          const barEl = document.querySelector('.topbar');
                          const bar = barEl.getBoundingClientRect();
                          const barStyle = getComputedStyle(barEl);
                          const appStyle = getComputedStyle(document.querySelector('#app'));
                          return { iw: innerWidth, ih: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
                            kbBottom: Math.round(kb.bottom), tiles: document.querySelectorAll('.tile').length,
                            barPosition: barStyle.position, barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom),
                            barHeight: Math.round(bar.height), barInViewport: bar.left >= -1 && bar.right <= innerWidth + 1,
                            appPadBottom: Math.round(parseFloat(appStyle.paddingBottom)),
                            tabsInTopbar: tabs.top >= bar.top - 1 && tabs.bottom <= bar.bottom + 1 && tabs.left >= bar.left - 1 && tabs.right <= bar.right + 1,
                            tabsGapL: Math.round(tabs.left - brand.right), tabsGapR: Math.round(right.left - tabs.right),
                            htmlTexture: htmlBg.includes('pattern-triangles.webp'), bodyBg: getComputedStyle(document.body).backgroundColor,
                            playVisible: !!document.querySelector('#playPanel') && !document.querySelector('#playPanel').classList.contains('hidden'),
                            statsHidden: document.querySelector('#statsTab').classList.contains('hidden'),
                            modeButtons: [...document.querySelectorAll('.mode-bar button')].map(b => b.textContent.trim()) };
                        }"""
                    )
                m = metrics()
                self.assertTrue(m["htmlTexture"], m)
                self.assertEqual(m["bodyBg"], "rgba(0, 0, 0, 0)", m)
                self.assertTrue(m["barInViewport"], m)
                self.assertTrue(m["tabsInTopbar"], m)
                self.assertGreaterEqual(m["tabsGapL"], 0, m)
                self.assertGreaterEqual(m["tabsGapR"], 0, m)
                if width <= 900:
                    # Phones/tablets: the bar is a fixed bottom navigation bar, clear of
                    # the Dynamic Island at the top, with padding reserved for it.
                    self.assertEqual(m["barPosition"], "fixed", m)
                    self.assertLessEqual(abs(m["barBottom"] - height), 1, m)
                    self.assertGreater(m["barTop"], height * 0.8, m)
                    self.assertGreaterEqual(m["appPadBottom"], m["barHeight"] - 1, m)
                    self.assertLessEqual(m["kbBottom"], m["barTop"] + 1, m)
                else:
                    self.assertEqual(m["barPosition"], "relative", m)
                    self.assertLessEqual(abs(m["barTop"]), 1, m)
                    self.assertLessEqual(m["kbBottom"], m["ih"], m)
                self.assertTrue(m["playVisible"] and m["statsHidden"], m)
                self.assertLessEqual(m["sw"], m["iw"], m)
                self.assertLessEqual(m["sh"], m["ih"] + 1, m)
                self.assertEqual(m["tiles"], 30)
                for label in ("5", "6", "Daily", "Archive", "Normal"):
                    self.assertTrue(any(label in text for text in m["modeButtons"]), (label, m["modeButtons"]))
                self.assertIn("hidden", page.locator("#freeModeBtn").get_attribute("class"))  # Free play is easter-egg only
                # 6-letter mode fits too.
                page.click('#lengthToggle button[data-length="6"]')
                page.wait_for_timeout(400)
                m6 = metrics()
                self.assertEqual(m6["tiles"], 36)
                self.assertLessEqual(m6["sw"], m6["iw"], m6)
                self.assertLessEqual(m6["sh"], m6["ih"] + 1, m6)
                self.assertTrue(m6["tabsInTopbar"], m6)
                if width <= 900:
                    self.assertEqual(m6["barPosition"], "fixed", m6)
                    self.assertLessEqual(abs(m6["barBottom"] - height), 1, m6)
                    self.assertLessEqual(m6["kbBottom"], m6["barTop"] + 1, m6)
                else:
                    self.assertLessEqual(m6["kbBottom"], m6["ih"], m6)
                # Archive view (uses compact tile/key sizes at short heights on wider screens).
                if height <= 700 and width >= 800:
                    page.click("#archiveModeBtn")
                    page.wait_for_selector("#archiveDialog[open]", timeout=3000)
                    page.wait_for_timeout(200)
                    page.click(f'#archiveBody .archive-row[data-archive-puzzle="{self.answers(page)["puzzleNo"] - 1}"]')
                    page.wait_for_timeout(500)
                    ma = metrics()
                    self.assertLessEqual(ma["sh"], ma["ih"], ma)
                    self.assertLessEqual(ma["sw"], ma["iw"], ma)
                # Stats tab: board is hidden, stats are readable, nothing overflows horizontally,
                # and typing on the Stats tab does not reach the hidden board.
                page.click("#tabStatsBtn")
                page.wait_for_timeout(250)
                st = page.evaluate(
                    """() => { const htmlBg = getComputedStyle(document.documentElement).backgroundImage;
                      return { statsVisible: !document.querySelector('#statsTab').classList.contains('hidden'),
                        playHidden: document.querySelector('#playPanel').classList.contains('hidden'),
                        sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight,
                        statValues: document.querySelectorAll('#statsBody .stat-value').length,
                        title: document.querySelector('#statsBody .card-title').innerText.replace(/\\n/g, ' '),
                        htmlTexture: htmlBg.includes('pattern-triangles.webp') }; }"""
                )
                self.assertTrue(st["statsVisible"] and st["playHidden"] and st["htmlTexture"], st)
                self.assertEqual(st["statValues"], 4)
                self.assertIn("6 letters", st["title"])
                self.assertLessEqual(st["sw"], st["iw"], st)
                page.keyboard.type("zz")
                page.wait_for_timeout(100)
                self.assertEqual(page.evaluate("document.querySelector('#board').querySelectorAll('.tile[data-state=\"filled\"]').length"), 0)
                page.click("#statsBackBtn")
                page.wait_for_timeout(250)
                self.assertTrue(page.locator("#playPanel").is_visible())
                self.assertEqual(messages, [])
        # Studio at phone width must not overflow horizontally.
        page, messages = self.open_page(viewport={"width": 390, "height": 844}, url_path="/studio.html")
        archive_label = page.locator("#labArchiveSize").inner_text()
        self.assertRegex(archive_label, r"^\d+ past puzzles$")
        self.assertGreaterEqual(int(archive_label.split()[0]), 25)
        self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 390)
        self.assertIn("pattern-triangles.webp", page.evaluate("getComputedStyle(document.documentElement).backgroundImage"))
        self.assertEqual(messages, [])

    def test_bot_api_helpers_and_server_panel_in_guest_demo(self):
        page, messages = self.open_page(viewport={"width": 390, "height": 844})
        res = page.evaluate(
            """async () => {
              const bot = await import('/static/bot-api.js');
              const api = bot.normalizeBotApiUrl('https://absolverdle-bot.workers.dev///');
              const bad = bot.normalizeBotApiUrl('not a url');
              const install = bot.normalizeInstallUrl('', '1586276836936261735');
              const game = {
                finished: true, mode: 'daily', won: false, puzzle_no: 26, word_length: 6, guesses_used: 3,
                max_guesses: 6, hint_level: 9,
                guesses: [
                  { word: 'ABACUS', score: ['gray','gray','gray','gray','gray','gray'] },
                  { word: 'Abduct', score: ['gray','yellow','gray','gray','gray','gray'] },
                  { word: 'tribes', score: ['gray','gray','gray','gray','gray','gray'] },
                ],
              };
              const payload = bot.buildResultRequest({ guildId: '123456789012345678', game, difficulty: 'hard' });
              let threw = '';
              try { bot.buildResultRequest({ guildId: '', game }); } catch (err) { threw = err.message; }
              let notDaily = '';
              try { bot.buildResultRequest({ guildId: '123456789012345678', game: { ...game, mode: 'free' } }); } catch (err) { notDaily = err.message; }
              const configErr = bot.describeShareError(Object.assign(new Error('x'), { code: 'not_configured' }));
              const summaryOk = bot.guildShareSummary({ configured: true, channel_id: '333333333333333333', channel_name: 'results', auto_share: false });
              const summaryNo = bot.guildShareSummary({ configured: false });
              const summaryNone = bot.guildShareSummary(null);
              return { api, bad, install, payload, threw, notDaily, configErr, summaryOk, summaryNo, summaryNone };
            }"""
        )
        self.assertEqual(res["api"], "https://absolverdle-bot.workers.dev")
        self.assertEqual(res["bad"], "")
        self.assertEqual(
            res["install"],
            "https://discord.com/oauth2/authorize?client_id=1586276836936261735&scope=bot+applications.commands&permissions=117760",
        )
        payload = res["payload"]
        self.assertEqual(payload["guild_id"], "123456789012345678")
        self.assertEqual(payload["length"], 6)
        self.assertEqual(payload["puzzle_no"], 26)
        self.assertEqual(payload["guesses"], ["abacus", "abduct", "tribes"])
        self.assertTrue(payload["gave_up"])
        self.assertEqual(payload["difficulty"], "hard")
        self.assertEqual(payload["hint_level"], 2)
        self.assertIn("discord server", res["threw"].lower())
        self.assertIn("daily", res["notDaily"].lower())
        self.assertIn("/absolverdle channel", res["configErr"])
        self.assertTrue(res["summaryOk"]["configured"])
        self.assertIn("results", res["summaryOk"]["headline"])
        self.assertFalse(res["summaryNo"]["configured"])
        self.assertIn("/absolverdle channel", res["summaryNo"]["detail"])
        self.assertIn("Checking", res["summaryNone"]["headline"])

        page.click("#groupBtn")
        page.wait_for_selector("#groupDialog[open]", timeout=5000)
        page.wait_for_timeout(450)
        self.assertTrue(page.locator("#serverSharePanel").is_visible())
        self.assertIn("server", page.inner_text("#serverShareTitle").lower())
        install_href = page.get_attribute("#installBotLink", "href")
        self.assertTrue(install_href.startswith("https://discord.com/oauth2/authorize?client_id=1586276836936261735"))
        self.assertTrue(page.locator("#installBotLink").is_visible())
        self.assertTrue(page.locator("#webhookTools").is_visible())
        self.assertTrue(page.locator("#webhookInput").is_visible())
        self.assertFalse(page.locator("#serverAutoShareRow").is_visible())
        self.assertEqual(messages, [])

if __name__ == "__main__":
    unittest.main()
