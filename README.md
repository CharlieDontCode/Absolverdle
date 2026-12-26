# Absolverdle

A Wordle-style **Discord Activity** built on Absolver vocabulary — and a normal static website at the same time. Players get a full visual game interface inside Discord (6×5 tile board, on-screen keyboard, guess-based hints, give-up confirmation, result card, stats and help dialogs) instead of typing text to a bot.

**No server, database, tunnel or paid hosting is needed.** The whole app is static files: host it free on GitHub Pages (or any static host / Cloudflare Pages / Netlify). Discord sign-in uses OAuth2 Authorization Code + **PKCE**, so the browser exchanges the login code directly with Discord and no client secret is ever stored or needed.

The app is named **Absolverdle** and its icon is a 2×2 Wordle-tile grid spelling **BOLV** (short for *bolver*, a community name for an Absolver). **Bolver** is also in the 6-letter word list for the future 6-letter mode.

![Absolverdle desktop interface](docs/screenshot-desktop.png)

| Category hint (guess 3) | Final hint (guess 6) | Round result |
| --- | --- | --- |
| ![Category hint](docs/screenshot-gameplay.png) | ![Final hint](docs/screenshot-final-hint.png) | ![Result card](docs/screenshot-result.png) |

<img src="docs/screenshot-mobile.png" alt="Absolverdle on a phone-sized screen" width="300">

---

## Hosting: free and server-less

| Question | Answer |
| --- | --- |
| Do I need to set up a server? | **No.** It is static HTML/CSS/JS. GitHub Pages serves it for free, just like the other Absolver websites. |
| Do I need a Discord client secret? | **No.** Sign-in uses PKCE; `config.js` only holds the public Application ID. |
| Do I need Supabase or a database? | **No, not for this MVP.** Rounds and stats are saved in the browser's `localStorage`, per device/player. (A free Supabase project like Match Draw's could be added later if you want cross-device stats, a daily archive or shared group results.) |
| What does it cost? | Nothing: GitHub Pages + a Discord application are free. Public launch of a Discord Activity outside your test server/testers requires Discord's normal app review, which is also free. |
| What do I need to configure? | A Discord application (to get its public **Application ID** and enable the Activity URL mapping) and a GitHub repo with Pages enabled. |

Because everything runs in the browser, stats and the active round live in `localStorage` and do not sync between devices. The word list and answers are delivered to the browser (there is no hidden server-side answer), which is normal for a casual static Wordle game.

---

## Current status: MVP (5-letter free play)

- **Interface:** tile board with flip reveals, shake on invalid guesses, on-screen QWERTY keyboard plus physical keyboard support, hint banner, give-up confirm dialog, win/loss result card, copy-result share text, stats panel/distribution, help dialog. Responsive from phone width (390 px) to wide desktop; fits without page scroll at tested Activity sizes.
- **Game rules:** guess a random 5-letter Absolver word in six tries. Standard Wordle scoring with correct duplicate-letter handling.
- **Validation:** every guess must be in the curated 5-letter list. Invalid or repeated guesses do not consume a try.
- **Hints (updated):** hints unlock automatically as you guess; each is optional and free, and using a hint never changes stats.
  - **Guess 3 — Category hint:** available once you are on your third guess (two guesses submitted). Reveals **only the category**, never the description.
  - **Guess 6 — Final hint:** available on your sixth and final guess (five guesses submitted). Reveals the **category and the full description**. If you skipped the guess-3 hint, the final hint reveals both at once.
  - Hints cannot be used early or repeated; the buttons stay disabled with a clear label until each tier unlocks.
- **Give up:** asks for confirmation, reveals the word **and** its full description + category, and counts as a loss.
- **Stats:** Played, Win %, current Streak, Max streak and guess distribution, saved locally for the guest demo and for each Discord profile on that browser.
- **No slash-command UX / no bot token:** the only Discord-side surface is the Activity iframe. No bot, no privileged intents, no text commands.

### Deferred features (awaiting your request — not implemented yet)

As agreed, these four features were **not** built in the MVP:

1. **5-letter and 6-letter modes** — only 5-letter gameplay is live. The 6-letter list (111 words, including `bolver`) is researched, in the workbooks/Google Sheets copy and exported in `static/wordlists.js`, ready for a future mode.
2. **Automatic daily word-list updates** — every round draws a fresh random word; there is no daily scheduler or daily word.
3. **Archive mode** — there is no puzzle-of-the-day history/archive UI; finished rounds update local stats only.
4. **Group-results embed** — the game is solo. There is no group tracking, room state, or result message/embed showing who is playing or everyone's grids. The "Copy result" button only copies a personal emoji grid to the clipboard.

---

## Try it locally

Because the app uses ES modules, browsers require it to be served over HTTP(S) rather than opened as a `file://` path. A tiny preview helper (with correct JavaScript MIME types, which Windows' plain `python -m http.server` can get wrong) is included — this is only for local preview, not hosting, and the live GitHub Pages site needs none of it:

```powershell
cd C:\Users\user\Absolverdle
python tools/preview.py
```

Open **http://localhost:3000/** — in a normal browser tab Absolverdle starts in guest **Demo** mode automatically (or use `?demo=1` to force Demo inside a Discord iframe). No Python packages are needed to run the preview.

---

## Put it online free (GitHub Pages)

1. Create a public GitHub repository named **`absolverdle`** under `CharlieDontCode` (or any account) and push this folder to `main`:
   ```powershell
   git init
   git add .
   git commit -m "Absolverdle static Discord Activity"
   git branch -M main
   git remote add origin https://github.com/CharlieDontCode/absolverdle.git
   git push -u origin main
   ```
2. In the repo: **Settings → Pages → Build and deployment → Deploy from a branch → `main` → `/ (root)` → Save**. The empty `.nojekyll` file is already included so every file is served as-is. No build step is needed.
3. The site will be live at **`https://charliedontcode.github.io/absolverdle/`** (replace the account name if you use a different one). All paths in the site are relative (`./static/...`, `./assets/...`), so the `/absolverdle/` project subpath works.
4. Edit `config.js` with your Discord Application ID (next section) and push the change.

The same folder works unchanged on Cloudflare Pages, Netlify, Vercel static hosting, or any static host — no server code.

---

## Turn it on as a Discord Activity

You need a Discord application so Discord knows where to load the Activity from. No client secret or bot token is involved.

1. **Create the app:** In the [Discord Developer Portal](https://discord.com/developers/applications), create an application named `Absolverdle`. On **General Information**, upload `assets/icon.png` as the app icon and copy the **Application ID**.
2. **Set the public Application ID:** In `config.js`, set:
   ```js
   window.ABSOLDERDLE_CONFIG = {
     DISCORD_CLIENT_ID: "123456789012345678"
   };
   ```
   This ID is public and safe to commit. Never put a Discord client secret in this repository.
3. **OAuth2:** Add `https://127.0.0.1` as a Redirect URI and save. **Public Client** can be enabled (recommended for PKCE-only apps) but is not required for the authorization-code exchange — Discord accepts `none` authentication with an S256 PKCE `code_verifier` for any application. A client secret is **not** needed.
4. **Installation:** Select both **Guild Install** and **User Install** (Discord's recommended Activity setup; Guild Install alone is enough for server-only use).
5. **Activities → Settings:** Enable **Enable Activities** and tick the supported platforms (Desktop/Web at minimum; add mobile if you want). Leave the automatically created default **Entry Point** command ("Launch") in place.
6. **Activities → URL Mappings:** Add one mapping (shortest prefix last):
   | PREFIX | TARGET |
   | --- | --- |
   | `/` | `charliedontcode.github.io/absolverdle/` |

   Rules: no `https://` in the target, and the target is a directory/host path (not a filename). If you use a custom domain or Cloudflare Pages, use that host/path instead. No extra API mapping is needed: the game is fully local and Discord's Activity CSP explicitly allows direct requests to `https://discord.com/api/` for the PKCE token exchange.
7. **Launch it:** Enable **Developer Mode** in Discord (User Settings → Advanced), join a voice channel, click the **rocket / Activities icon** in the voice channel panel or call controls, choose **Absolverdle**, and approve the OAuth consent prompt (`identify`, `guilds`). You can also launch via the **Launch** entry-point command.

In-development Activities can be launched by the app owner, team members and App Testers. Launching to everyone outside test servers requires Discord's standard app review/publishing. If Discord sign-in cannot complete for any reason, the app falls back to a guest **Demo** session and shows a notice; if `config.js` has no Application ID, it does the same.

### How the server-less login works

1. `static/app.js` imports the vendored Embedded App SDK (`@discord/embedded-app-sdk` 2.5.0) and calls `discordSdk.ready()`.
2. It generates a random PKCE `code_verifier` in the browser (`static/pkce.js`) and its S256 `code_challenge`.
3. `discordSdk.commands.authorize({ scope: ["identify", "guilds"], code_challenge, code_challenge_method: "S256", ... })` returns a one-time authorization `code`.
4. The browser posts `{ client_id, grant_type: "authorization_code", code, code_verifier }` as `application/x-www-form-urlencoded` directly to `https://discord.com/api/oauth2/token`. **No client secret is sent or needed.** The access token stays in page memory.
5. `discordSdk.commands.authenticate({ access_token })` returns the Discord user, used for the header chip, avatar and the local profile id (`discord:<id>`). `getChannel` is used, best-effort, to show the voice channel name.
6. All game actions run locally through `static/game.js`; nothing is sent to any backend. Your Discord access token is never stored in `localStorage`.

If you ever want server-side secret answers, cross-device stats, daily archives or shared group results, you can add a free backend later (for example a Supabase Edge Function like Match Draw's, or a serverless function). That is intentionally not required for this MVP.

---

## Word lists and Google Sheets

### Google Sheets copy (for reading / review)

Import-ready files are in **`wordlists/google_sheets/`**. I cannot create a live Google Sheet in your Google account from here, so these files are made to open directly in Google Sheets:

| File | What it is |
| --- | --- |
| `Absolverdle_Google_Sheets.xlsx` | Multi-tab workbook: **All Words** (221), **5 Letter Words** (110), **6 Letter Words** (111), **How to Use**. Columns: `Word`, `Length`, `Category`, `Description`. Colored category cells, frozen header/word/length columns and filters. |
| `Absolverdle_All_Words.csv` | All 221 words, sorted by length then alphabetically, same four columns. |
| `Absolverdle_5_Letter_Words.csv` | The 110 five-letter words (the live MVP list). |
| `Absolverdle_6_Letter_Words.csv` | The 111 six-letter words (including `bolver`, reserved for the future 6-letter mode). |

**To open in Google Sheets:**

- **Multi-tab version:** Upload `Absolverdle_Google_Sheets.xlsx` to Google Drive, then right-click → Open with → Google Sheets (or in Google Sheets: File → Open → Upload). Tabs, colors and column widths are preserved.
- **CSV version:** Open a blank Google Sheet → File → Import → Upload → choose a CSV → Replace spreadsheet / Insert new sheet.

Every list has exactly the three things you asked to review: **word**, **category** and **description**. The description is the full text shown by the final hint on guess 6 and on the result card. Additional evidence/sources/status review columns remain in the master approval workbook below.

Regenerate the Google Sheets copy from the word data with:

```powershell
python tools/build_google_sheet.py
```

### Master approval workbook and workflow

The full research workbook is **`wordlists/Absolverdle_Word_List.xlsx`**:

| Sheet | Contents |
| --- | --- |
| **Read Me** | DRAFT FOR APPROVAL banner, counts, MVP vs deferred scope, hint schedule, approval steps, reviewer checklist, category counts, BOLV icon |
| **5-Letter Words** | 110 curated 5-letter candidates: word, length, category, **Description**, evidence/source context, source keys, Status, Reviewer Notes |
| **6-Letter Words** | 111 curated 6-letter candidates (including `bolver`), same columns |
| **Excluded Candidates** | 385 rejected/parked candidates with reasons |
| **Sources & Method** | Source keys with links, extraction steps, limitations |

All rows start with Status = **Proposed**; use the dropdown to mark **Proposed / Approved / Rejected** and add notes. To update the game after reviewing:

1. Edit `wordlists/Absolverdle_Word_List.xlsx` (or the word data), save and close Excel.
2. Run:
   ```powershell
   python tools/export_wordlists.py
   ```
   This reads the workbook, keeps `Proposed` + `Approved` rows (so the MVP works before review is finished), skips `Rejected`/blank/invalid/duplicate rows with warnings, and writes both `wordlists/wordlists.json` (full metadata) and **`static/wordlists.js`** (the compact list the browser imports: word, category, description).
3. Commit/push the updated `static/wordlists.js` (GitHub Pages refreshes automatically), or refresh your local preview.

Current counts: **110 five-letter** and **111 six-letter** playable/exported words (all Proposed as generated). The live MVP uses only the 5-letter list. Once approved, only Approved rows can be enforced by changing `INCLUDED_STATUSES` in `tools/export_wordlists.py` to `{"approved"}`.

> `tools/build_workbook.py` regenerates the Excel workbook from `tools/wordlist_data.py` and resets manual Status edits. Use it only when rebuilding from source. Normal review is: edit workbook → `export_wordlists.py` → commit. After source data changes you can also run `python tools/build_google_sheet.py` to refresh the Google Sheets copy. `python tools/wordlist_data.py` validates the source data (length, duplicates, description never containing the answer, sources).

### Sources

Sources are recorded per row in the master workbook (keys match `Sources & Method`):

- **Game files (primary):** `ThePlaines.locres` English localization strings from the extracted Absolver content, and the Absolver 3.1 moves list JSON from the modding workspace (`absolver-redux-3.1-moves.json`). `tools/extract_locres.py` produced `research/locres_en_strings.txt`.
- **Absolver Wiki (Fextralife):** Lore, Bosses, NPCs, Locations, Weapons, Attacks pages.
- **Official / store pages:** `absolvergame.com`, `sloclap.com`, Steam store page, and the game's own UI/localization text.
- **Community:** `bolver` (BOLV) from the community name for an Absolver provided by the project owner.

Descriptions are written so they never contain the answer as a word; Absolver-specific evidence is attached to every row.

---

## Icon

- `assets/icon.png` — 1024×1024 app icon: BOLV in a 2×2 Wordle-tile grid (B green, O yellow, L gray, V green) on deep Absolverdle green, rounded tiles, bold Baloo 2 letters. `assets/icon_256.png` is a small preview.
- Regenerate with `python tools/make_icon.py` (Pillow). Font: Baloo 2 (SIL OFL) in `assets/fonts/`; license in `assets/fonts/OFL.txt`.
- Upload `assets/icon.png` as the Discord application icon and Activity asset.

---

## Project structure

```text
Absolverdle/                       ← static site root (GitHub Pages "main / root")
├─ index.html                     Activity page (board, keyboard, dialogs)
├─ config.js                      PUBLIC config: DISCORD_CLIENT_ID only (no secrets)
├─ .nojekyll                      serve files as-is on GitHub Pages
├─ static/
│  ├─ app.css                     Absolverdle theme, responsive layout, animations
│  ├─ app.js                      UI + Discord SDK PKCE sign-in + local API adapter
│  ├─ game.js                     Wordle scoring, hint schedule, validation, profiles, stats
│  ├─ pkce.js                     PKCE verifier / S256 challenge helpers
│  └─ wordlists.js                generated browser word list (Word, Category, Description)
├─ vendor/sdk/                    vendored @discord/embedded-app-sdk 2.5.0 ESM (+ LICENSE)
├─ assets/                        BOLV icon + Baloo 2 font + OFL license
├─ wordlists/
│  ├─ Absolverdle_Word_List.xlsx  master approval workbook (evidence, sources, status)
│  ├─ wordlists.json              full exported metadata (for reference/tooling)
│  └─ google_sheets/              Google Sheets-ready xlsx + CSV copies
├─ tools/
│  ├─ preview.py                  Local static preview only (not needed for hosting)
│  ├─ extract_locres.py           Localization extraction research helper
│  ├─ wordlist_data.py            Single source of truth for word data
│  ├─ build_workbook.py           Builds master Excel review workbook
│  ├─ export_wordlists.py         Workbook → wordlists.json + static/wordlists.js
│  ├─ build_google_sheet.py       Builds Google Sheets xlsx + CSVs
│  └─ make_icon.py                Generates the BOLV icon
├─ tests/
│  ├─ test_wordlists.py           Word data, workbook, Google Sheets and export integrity
│  └─ test_static_site.py         Static-site checks + Playwright engine/UI tests
├─ docs/                          README screenshots
├─ research/                      Extracted localization research artifacts
├─ requirements.txt               Tooling deps (openpyxl, Pillow); site itself needs none
└─ requirements-dev.txt           Adds Playwright for optional browser tests
```

There is no runtime backend, no `main.py`, no `.env` and no database.

---

## Tests

```powershell
python -m unittest discover -s tests -v
```

**21 tests** (18 pure-Python checks + 3 browser tests; browser tests skip automatically if Playwright or Chrome/Edge is missing — install `requirements-dev.txt` to run them):

- **`tests/test_wordlists.py`** — source data validation (lengths, duplicates, categories/sources, description never contains the answer), JSON/workbook consistency (110/111), `bolver` community entry, workbook structure/Description column/data validation/draft text/icon, Google Sheets `.xlsx` + all three CSVs (headers, counts, ordering, category fills), and `static/wordlists.js` matching the workbook export.
- **`tests/test_static_site.py`** — static file/hosting checks (relative paths for GitHub Pages subpaths, no backend/server files, no secrets in `config.js`, PKCE-only single network call to Discord, no network calls in game engine, hint labels), plus in-browser tests:
  - **JS engine:** duplicate-aware scoring edge cases, PKCE RFC 7636 vector, hint schedule (locked before guess 3 → category only on guess 3 → locked on guesses 4–5 → category + description on guess 6; skipping category still reveals both), no answer/description leaks in public views, validation/duplicate rejection, free hints, win on 6th try, six-wrong-guesses loss, give-up, streaks/distribution/win rate, localStorage reload persistence, corrupted-storage fallback.
  - **UI (headless Chrome):** guest flow through guesses 1–6 and both hints, verifying the description never appears in the DOM after the category hint and does appear after the final hint; win overlay, copy result, play again; give-up cancel/confirm; stats/help dialogs and focus return; reload/resume; sidebar hint button; mobile 390×844 layout with no overflow or console errors.

The static site was additionally run from a **`/absolverdle/` subpath** (simulating GitHub Pages project hosting) in headless Chrome, including during screenshot capture, with fonts, icons, modules, OAuth SDK import, hint flow and result card all loading correctly.

The Discord PKCE sign-in path cannot be exercised end-to-end without your real Discord application, but it follows Discord's documented PKCE public-client flow (SDK `authorize` with `code_challenge` → direct token exchange with `code_verifier` → SDK `authenticate`), and the token endpoint's CORS preflight for a GitHub Pages origin was verified. If sign-in fails, the app falls back to the guest Demo session.

---

## Configuration reference

Everything configurable is in **`config.js`**:

| Setting | Default | Notes |
| --- | --- | --- |
| `DISCORD_CLIENT_ID` | `""` (empty) | Public numeric Application ID from the Discord Developer Portal. Empty or invalid → guest Demo mode only. |

Browser storage keys (per device):

- `absolverdle.profile.v2.guest` — guest Demo active round + stats.
- `absolverdle.profile.v2.discord:<discord_user_id>` — active round + stats for a Discord user on this browser.

No tokens, cookies or secrets are stored.

---

## Troubleshooting

- **Inside Discord it says "playing in demo mode"** — `config.js` has no valid `DISCORD_CLIENT_ID`, or Discord sign-in was cancelled/unavailable. Set the numeric Application ID and push, then fully close and reopen the Activity.
- **Discord rejects sign-in** — confirm `https://127.0.0.1` is saved under OAuth2 → Redirects for the same application whose Application ID is in `config.js`. If you enabled Public Client, keep PKCE enabled (the site already uses S256 PKCE). Check the console logs forwarded to Discord if you need the exact error.
- **Activity shows 404 / blank / missing styles** — make sure GitHub Pages is enabled for `main` `/ (root)`, the site is reachable at `https://<user>.github.io/absolverdle/` in a browser (guest demo should load there), and the URL mapping target is `<user>.github.io/absolverdle/` with no `https://` and a trailing slash. GitHub Pages can take a minute to publish after the first deploy or push.
- **Activity doesn't appear in the shelf** — Developer Mode must be on, the app must be enabled under Activities → Settings with your platform ticked, and only the app owner/team/testers can launch an unpublished build.
- **Word list edits don't show up** — run `python tools/export_wordlists.py` (updates `static/wordlists.js`), commit and push. Do not run `tools/build_workbook.py` after editing the workbook by hand; it rebuilds from `tools/wordlist_data.py` and resets Statuses.
- **Stats disappeared** — stats are local to the browser profile/device and are cleared if site data is cleared or a different browser/device is used. Cross-device sync would need an optional backend later.
