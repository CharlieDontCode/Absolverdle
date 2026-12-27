# Absolverdle

A Wordle-style **Absolver word game built as a Discord Activity**, with a **100% static frontend on GitHub Pages** and an optional serverless Discord bot backend in [`worker/`](worker/) for per-server result sharing. The game itself has a full visual interface (6-row tile board, on-screen keyboard, hints, stats, Archive, Free play, result cards and group results) and needs no server ? no text commands, no bot token and no client secret in the static site.

- **Play / test demo site:** https://charliedontcode.github.io/Absolverdle/
- **Demo Lab (add words & test tools):** https://charliedontcode.github.io/Absolverdle/studio.html
- **Discord setup, verification & group-bot guide:** [`docs/DISCORD_SETUP.md`](docs/DISCORD_SETUP.md)
- **Repo:** https://github.com/CharlieDontCode/Absolverdle

![Absolverdle desktop](docs/screenshot-desktop.png)

---

## What's in the game

| Feature | Details |
| --- | --- |
| **5- and 6-letter modes** | 110 curated 5-letter + 111 curated 6-letter Absolver words (`bolver` is in the 6-letter list). Switch with the `5 letters / 6 letters` toggle. |
| **Daily puzzles** | One deterministic puzzle per UTC day for each length, the same for every player (`DAILY_START_DATE` in `config.js`, currently `2026-12-01` → Daily #1). Daily stats and streaks are tracked separately per length. |
| **Archive** | Replay any past Daily puzzle from the Archive dialog (25 puzzles at launch, grows one per day). Archive rounds are saved but don't change daily stats or streaks. |
| **Free play (hidden easter egg)** | Hidden by default so Daily + Archive drive retention. While playing, type **`kkkkk`** and press **Enter** to unlock and open Free play (the button then stays available in this browser). Free play rounds never affect daily stats. |
| **Normal mode (default)** | Guesses may be curated Absolverdle words **or** ordinary English words: the **Wordle allowed-guess list** (14,855 five-letter words) and a **6-letter English dictionary** (29,874 words). Answers are always curated Absolverdle words. |
| **Hard Mode** | The original rule set: guesses must be in the curated Absolverdle list for that length. Toggle at any time with the `Normal / Hard Mode` button; saved per player. |
| **Guess-based hints** | Free and optional: at **guess 3** you can reveal the **category only**; at the **final guess (6)** you can reveal the **category + full description**. |
| **Stats tab** | Daily Played, Win %, current streak, max streak and guess distribution per length live in a separate **Stats** tab (top bar), with a 5/6-letter switch, hint schedule and quick guide. No sidebar crowds the game board on desktop or mobile. |
| **Result cards** | Win/loss popup with category + description, **View stats**, **Copy result** emoji grid, and a close **×** button so players can hide the popup and inspect their guessed rows, then reopen it with **View result**. **Save image** (PNG download) is offered on the standalone/demo site only — downloads don’t work inside the Discord Activity iframe, so that button is hidden in Discord. Primary button: View stats (Daily) / Back to today (Archive) / Play again (unlocked Free play). |
| **Per-server result sharing (bot)** | With the optional bot backend (`BOT_API_URL` in `config.js`), Discord players can press **Share to this server** on a finished Daily result, or opt into **Auto-share my Daily result** (off by default, saved per server). Each server has its own admin-configured results channel; the Activity renders a 3-player group card (Canvas, Baloo 2 + current Discord avatars) and uploads it for the bot to post, posts a new results message every time a player shares (old posts stay in the channel), per server/puzzle/length with mentions + **Play now!**, and keeps a per-server streak. Nothing is shared across servers, and Archive/Free play are never shared. |
| **Webhook demo / test fallback** | Guest/demo sessions (or Discord servers without the bot) can still use **Group results** with a saved webhook URL: generated single-player image + **Play now!** button, plus the 3-player preview canvas and PNG download on the demo site. Webhook auto-share is tracked in `localStorage` (`absolverdle.autoshare.*`). |
| **Demo Lab / word manager** | `studio.html`: add custom 5/6-letter words with category and description (validated: length, letters, duplicates, no answer in description), test them immediately in the game, search/filter the full list, delete/reset, peek at today's answers, and export a drop-in `wordlists.js` or CSV. |
| **Discord Activity** | Embedded App SDK + OAuth2 Authorization Code with **PKCE** (S256), exchanged directly with Discord. Set `DISCORD_CLIENT_ID` in `config.js`; no client secret is ever shipped. |

The game runs entirely in the browser, so the static site is free to host on GitHub Pages. The optional `worker/` backend (Cloudflare Worker + D1) handles Discord slash commands and per-server result sharing; without `BOT_API_URL` the site still works as a standalone game with the demo webhook fallback.

> **Sharing architecture:** per-server sharing uses the Absolverdle Discord bot (Cloudflare Worker + D1 in `worker/`). The bot token and Discord public key live only in Worker secrets / GitHub Actions secrets ? never in `config.js` or the static site. Each Discord server admin runs `/absolverdle channel #results` to pick that server's own results channel; players choose **Share to this server** per result or turn on the opt-in auto-share toggle in Group results (default off). Auto-share via incoming webhook remains available only as a demo/test fallback (`GROUP_WEBHOOK_URL` is public ? use a dedicated channel webhook). Full setup and deployment steps are in [`docs/DISCORD_SETUP.md`](docs/DISCORD_SETUP.md).

| Gameplay with hints | Result card | Group results preview |
| --- | --- | --- |
| ![Gameplay](docs/screenshot-gameplay.png) | ![Result](docs/screenshot-result.png) | ![Group results](docs/screenshot-group.png) |

<img src="docs/screenshot-mobile.png" alt="Absolverdle on a phone-sized screen" width="320">

---

## Try it locally (optional)

The site is plain static files; you only need a local web server that serves `.js`/`.mjs` as JavaScript (Windows' built-in `python -m http.server` sometimes serves `.js` as `text/plain`, which breaks ES modules).

```powershell
python tools/preview.py 3000
# open http://localhost:3000/?demo=1            (game)
# open http://localhost:3000/studio.html        (Demo Lab / word manager)
```

The optional Python tooling uses `openpyxl` and `Pillow` (`pip install -r requirements.txt`); Playwright (`pip install -r requirements-dev.txt`) is only needed for the browser tests. Hosting needs **no server at all**.

---

## Demo Lab: adding new words easily

Open **`studio.html`** (flask icon in the game's top bar, link in How to Play, or `/studio.html`):

1. Type a word (5 or 6 letters), choose/type a category and write a description. The form rejects duplicates, wrong lengths, non-letters and descriptions that contain the answer word itself. The description becomes the final-hint text.
2. Click **Add word & use in game**. It is saved in this browser and merged into the playable answers/guesses immediately when you open or reload the game tab (works in both Normal and Hard Mode).
3. **To publish custom words for everyone:** click **Download updated wordlists.js** and replace `static/wordlists.js` in this repo (GitHub web UI → `static/wordlists.js` → edit/upload → commit). GitHub Pages redeploys automatically. **Download CSV** exports all words for Google Sheets or the workbook workflow.

> Adding/removing custom words changes the active list, which can change which word appears for a given Daily number. Bundled words are never modified by the Demo Lab.

For permanent edits to the curated list, the source-of-truth workflow is still the workbook and Google Sheets copy:

- `wordlists/Absolverdle_Word_List.xlsx` — review workbook with Status (Proposed/Approved/Rejected), descriptions, evidence, sources; **Read Me** explains review.
- `wordlists/google_sheets/Absolverdle_Google_Sheets.xlsx` + CSVs — Google Sheets–friendly copy (tabs: All Words, 5 Letter Words, 6 Letter Words, How to Use).
- After editing the workbook: `python tools/export_wordlists.py` → rewrites `wordlists/wordlists.json` and `static/wordlists.js`.

---

## Guess dictionaries (Normal vs Hard Mode)

| Mode | Accepted guesses | Answers |
| --- | --- | --- |
| **Normal** (default) | Curated Absolverdle words + `static/guess-dictionary.js` (Wordle 5-letter allowed guesses + 6-letter English words) + custom words | Curated Absolverdle words + custom words |
| **Hard Mode** | Curated Absolverdle words + custom words only | Curated Absolverdle words + custom words |

- `wordlists/dictionaries/wordle-allowed-5.txt` — 14,855 Wordle allowed guesses ([`tabatkins/wordle-list`](https://github.com/tabatkins/wordle-list)).
- `wordlists/dictionaries/normal-allowed-6.txt` — 29,874 six-letter words filtered from [`dwyl/english-words`](https://github.com/dwyl/english-words) (Wordle has no official 6-letter list).
- Rebuild `static/guess-dictionary.js` with `python tools/build_guess_dictionary.py` (add `--refresh` to re-download sources); see `wordlists/dictionaries/README.md`.

The accepted-guess sets are built in `static/game.js`; `validateGuess()` uses the full dictionary in Normal Mode and only curated words in Hard Mode.

---

## Discord Activity + portal setup (short version)

Full steps, portal copy, verification/Discovery details and the group-bot backend architecture are in **[`docs/DISCORD_SETUP.md`](docs/DISCORD_SETUP.md)**. In short:

1. Create an app **Absolverdle** in the [Discord Developer Portal](https://discord.com/developers/applications); upload the art from `assets/discord/` (also zipped as `Absolverdle_Discord_Art_Assets.zip`):
   - App Icon `app-icon-1024.png` (1024×1024)
   - Cover Image `cover-image-1024x576.png` (1024×576) — plain green + faint triangle texture, with title/icon/tiles on top
   - Banner `banner-680x240.png` (680×240) — plain green + faint triangle texture, with title/icon/tiles on top
   - Activity Cover Art `activity-cover-art-1024x576.png` (1024×576) — plain green + faint triangle texture, with centred title/icon/chips on top
   - Activity Background `activity-background-1024x576.png` (1024×576) — plain green + faint triangle texture only (no text/art)
2. Enable **Guild Install + User Install**; add Redirect URI `https://127.0.0.1`.
3. Put the numeric Application ID in `config.js` as `DISCORD_CLIENT_ID` and push.
4. Enable **Activities** and supported platforms; set **URL Mapping** `/` → `charliedontcode.github.io/Absolverdle/` (no `https://`; capital A in `Absolverdle` matters). Keep the default **Launch** Entry Point.
5. **Rich Presence:** live presence is set automatically inside Discord with `setActivity()` (`details: "Guessing an Absolver word"`, dynamic state like `Daily #26 · 5 letters` or `Archive #24 · 6 letters`; scope `rpc.activities.write`). To make the portal's Rich Presence **Visualizer** preview match, set Activity type `Playing`, Details `Guessing an Absolver word`, and State (optional) e.g. `Daily & free puzzles`.
6. **Per-server bot sharing (optional, recommended):** deploy the Cloudflare Worker + D1 backend in `worker/` and put its URL in `config.js` as `BOT_API_URL` (see [`docs/DISCORD_SETUP.md`](docs/DISCORD_SETUP.md) section 4.2). Add the bot to a server via the install link (`BOT_INSTALL_URL` or the link generated from `DISCORD_CLIENT_ID`), then a server admin runs `/absolverdle channel #results`. Players press **Share to this server** on a result or enable auto-share in **Group results**. If you prefer the zero-server demo fallback, create a webhook in a private channel and set `GROUP_WEBHOOK_URL` (public ? dedicated channel only) or paste it in Group results for local testing.
7. Launch from a voice channel's Activities shelf (Developer Mode on, app owner/team for unpublished builds).
8. For **verification / `✔ APP` badge**: complete the portal's **App Verification** checklist (team owner identity check via Stripe, privacy/ToS URLs, support server, description, art), then use **Discovery → Discovery Status** to enable Discovery. Legal pages: `privacy.html` and `terms.html` (live at `https://charliedontcode.github.io/Absolverdle/privacy.html` and `/terms.html`).
9. The three scopes requested inside the Activity are `identify`, `guilds` and `rpc.activities.write` (documented on the privacy page; OAuth consent shows the updated prompt).

### Automatic result sharing

Inside Discord, Absolverdle can share finished Daily results through its own per-server bot instead of a webhook:

- **Per-server bot sharing (recommended):** an admin adds the Absolverdle bot and runs `/absolverdle channel #results`. On a finished Daily result, the player presses **Share to this server** (or turns on **Auto-share my Daily result** in **Group results**, off by default). The Activity sends the result + in-memory Discord token to the bot API; the Worker verifies the player and server membership, validates the guesses server-side, receives the 3-player Wordle-style PNG group card rendered in the Activity (Canvas, Baloo 2 + current Discord avatars) and posts a **new results message every time a player shares** (older posts stay in the channel), per server, puzzle and length in that server's configured channel (mentions, scores, per-server streak and a blue **Play now!** button). Results never mix between servers. Each Daily (per length) shares once per browser (`absolverdle.bot.share.posted.v1`); the bot token stays only in the Worker. Requires `BOT_API_URL` in `config.js` — see [docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md) section 4.2.
- **Webhook demo/test fallback:** for the standalone demo site, a webhook URL pasted in **Group results** (saved only in that browser) or `GROUP_WEBHOOK_URL` in `config.js` still auto-posts a single-player snapshot with the generated image, mention inside Discord and **Play now!** button. It posts one snapshot per result (`absolverdle.autoshare.posted.v1` / `absolverdle.autoshare.enabled.v1`) and is not a shared server group message.
- Archive/Free play rounds are never auto-shared. Guests on the public demo site only auto-share through a webhook they explicitly saved; signed-in Discord players use the per-server bot when `BOT_API_URL` is configured.

### Group results / Play now! / custom image

- **Client-side:** `static/group-results.js` renders the Canvas PNG preview (2× resolution; 1000×432 logical → 2000×864 for the 3-player card, 448×432 → 896×864 for a single-player card), PNG download (demo site only), and the webhook-fallback poster with **Play now!** (`https://discord.com/activities/<DISCORD_CLIENT_ID>`).
- **Bot backend (implemented in `worker/`):** a Cloudflare Worker + D1 database with per-server settings, results, messages and opt-in preferences. `GET /api/guild/status`, `POST /api/prefs`, `POST /api/result` (validates Discord identity + guild membership, the result and the uploaded PNG, posts a new results message every time a player shares), `POST /interactions` (Ed25519-verified `/absolverdle channel | disable | status | data-delete`), `GET /health`, and a daily Cron cleanup. The **Group results** dialog shows this server's status, an **Add Absolverdle to your server** install link and the per-server auto-share toggle (off by default). Deploy with `.github/workflows/deploy-worker.yml`; full steps are in [docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md) section 4.2.

### Background texture

The site, studio, privacy/terms pages and all the Discord portal images (Cover Image, Banner, Activity Cover Art, Activity Background) use a plain deep green base (`#12231b`) with the same **faint tiled triangle overlay** (`assets/pattern-triangles.webp`, tiled at 560 px, screen-blended at ~8.5% with a subtle glow and vignette) as the Draw a Match site. The background is attached to the root `<html>` canvas, so it fills the entire Discord Activity viewport and continues behind long/scrolling pages and mobile safe areas. The Cover Image, Banner and Activity Cover Art place their texts, BOLV icon and tiles on top; the Activity Background has no text/art so Discord's UI overlays cleanly. `tools/make_discord_art.py` generates all five images.

### Mobile & short-screen compatibility

- On phones and narrow windows (**≤ 900 px**) the bar docks to the **bottom of the screen** as a navigation bar (BOLV icon, **Play / Stats**, user chip, Group results and Help), leaving the top clear of phone status bars / Dynamic Island cutouts. It reserves space for `env(safe-area-inset-bottom)` so it sits above the home indicator, and `.app` pads itself by the bar height so the board and keyboard are never hidden behind it. On wider screens the bar returns to the top.
- Verified at 1180×760, 1170×600 (Discord-like short Activity), 980×680, 800×600, 768×1024, 390×844, 360×740 and 320×568. On short heights the tiles, keys, gaps and bar tighten automatically; the game board, actions and keyboard fit without clipping. Stats content scrolls vertically while the triangle background spans the full page.
- Uses `viewport-fit=cover` and `env(safe-area-inset-*)` padding for notched phones; touch targets are sized for mobile taps.
- Inside Discord, file-download buttons (**Save image**, **Download card PNG**) are hidden because downloads don’t work in the Activity iframe; Copy result and automatic/webhook sharing still work.

---

## Project structure

```text
Absolverdle/
├─ index.html                 Activity page (board, keyboard, modes, dialogs)
├─ studio.html                Demo Lab: word manager + test tools
├─ privacy.html, terms.html   Legal pages for Discord verification
├─ config.js                  Public config: DISCORD_CLIENT_ID, DAILY_START_DATE,
│                             GROUP_WEBHOOK_URL, BOT_API_URL, BOT_INSTALL_URL
├─ static/
│  ├─ app.css                 Theme (deep green + faint triangle overlay), responsive layout
│  ├─ app.js                  Activity UI, PKCE Discord sign-in, Daily/Archive/Free, hints, group dialog
│  ├─ game.js                 Engine: scoring, hints, 5/6 lengths, Daily/Archive/Free, difficulty, stats
│  ├─ guess-dictionary.js     Normal-mode accepted guesses (generated)
│  ├─ wordlists.js            Curated words (generated from the workbook; replaceable from Demo Lab)
│  ├─ word-store.js           Custom-word storage, validation, merge, CSV/wordlists.js export
│  ├─ group-results.js        Result card canvas renderer + webhook posting
│  ├─ pkce.js                 PKCE code verifier/challenge helpers
│  └─ studio.js               Demo Lab logic
├─ vendor/sdk/                Vendored @discord/embedded-app-sdk 2.5.0 ESM (+ LICENSE)
├─ assets/
│  ├─ icon.png                BOLV 2×2 tile app icon (1024×1024)
│  ├─ pattern-triangles.webp  Faint triangle overlay texture (site + art)
│  ├─ fonts/                  Baloo 2 (SIL OFL) + license
│  └─ discord/                Discord portal art (5 PNGs + zip + README + sources)
├─ docs/                      Screenshots + DISCORD_SETUP.md
├─ wordlists/
│  ├─ Absolverdle_Word_List.xlsx        Review workbook
│  ├─ google_sheets/                    Google Sheets copy (xlsx + CSVs)
│  ├─ dictionaries/                     Wordle 5-letter list + 6-letter English list
│  └─ wordlists.json                    Exported machine-readable list
├─ tools/                     extract_locres, wordlist_data, build/export workbook, google sheet,
│                             build_guess_dictionary, make_icon, make_discord_art, preview
└─ tests/                     test_wordlists.py, test_static_site.py (Playwright)
```

### How the static game works

- `GameStore` (in `static/game.js`) keeps a per-player profile in `localStorage` (`absolverdle.profile.v3.<uid>`): records for Daily/Archive (`daily:<length>:<puzzleNo>`) and Free (`free:<length>`), prefs (length, mode, archive puzzle, difficulty), daily stats per length.
- The UI only exposes **Daily** and **Archive** by default. Free play is hidden for retention; typing `kkkkk` + Enter while playing unlocks it (persisted in `absolverdle.freeplay.unlocked.v1`) without touching the current round, and the Free play button then appears in the mode bar.
- Daily answers are deterministic: each length's curated word list is shuffled once with a fixed seed; puzzle #N uses index `(N-1) % count`. Every UTC day increments N; earlier puzzles are the Archive.
- Only **today's Daily** updates stats/streaks (per length). A streak continues only when yesterday's Daily for that length was also won; missing or losing a day resets it. Archive and Free play never affect daily stats.
- Inside Discord, `app.js` uses the vendored Embedded App SDK (`ready → authorize with PKCE → token exchange → authenticate`), gets the user's name/avatar, sets Rich Presence and scopes profiles as `discord:<id>`. Outside Discord (or `?demo=1`) it uses the `guest` profile. Profiles and custom words live in the browser only. For optional per-server bot sharing, the Discord access token stays in page memory and is sent only to the configured bot backend to verify identity and server membership; the bot token never leaves the Worker.

---

## Tests

```powershell
python -m unittest discover -s tests -v
```

- **`tests/test_wordlists.py`** — source data validation, workbook/Google Sheets/JSON/wordlists.js consistency, counts (110 five-letter + 111 six-letter), clues/descriptions don't contain the answer, `bolver` entry, workbook structure and embedded icon.
- **`tests/test_static_site.py`** — static-site checks (relative paths, config has no secrets, PKCE-only, vendored SDK, guess dictionary counts, portal art dimensions/zip, legal pages, docs) plus headless-Chrome Playwright tests:
  - JS engine: scoring/duplicate handling, Normal vs Hard Mode validation (Wordle 5-letter and 6-letter dictionaries), custom words in Hard Mode, 5/6 daily determinism, hint schedule (category at guess 3, description at guess 6), daily streaks across simulated days, per-length stats, Archive status/list without stats changes, Free play, persistence;
  - UI: guest Daily flow with Normal-only guess → Hard rejection → win, Stats tab (5/6 toggle, View stats, Back to game), Save image download, Copy result, closable result popup + View result to review guesses, 6-letter Daily win, Archive modal + archive replay, Back to today, reload persistence, no console errors;
  - Automatic sharing: mocked Discord webhook verifies one automatic POST of the generated PNG + payload + Play now! button on Daily finish, no duplicate after reload, and the auto-share toggle stopping 6-letter sharing;
  - Easter egg: `kkkkk` + Enter opens hidden Free play without consuming a Daily guess, Give up/Play again in Free play works, stats stay untouched, unlock persists after reload;
  - Demo Lab: word validation (duplicate/spoiler), add custom word, custom word accepted in the game in Hard Mode, search/filter, downloads (updated `wordlists.js`, CSV), delete/reset;
  - Group results dialog: canvas renders, PNG download, webhook input enables posting, auto-share toggle present;
  - Responsive layout at 1180×760, 1170×600, 980×680, 800×600, 768×1024, 390×844, 360×740, 320×568 (Play, 6-letter, Archive, Stats tab, background on `<html>`, bar/tabs not overlapping (top bar on desktop; bottom-docked bar with safe-area inset on phones ≤900 px)) and Studio at 390 px.

Playwright is optional for running the static-only checks but required for all tests (`pip install -r requirements-dev.txt`; Chrome/Edge must be installed).

---

### Bot backend tests

```bash
cd worker
node --test test/worker.test.mjs   # or: npm test
```

The worker suite uses Node 22's built-in test runner + `node:sqlite` to exercise the D1 schema in memory and a local mock Discord REST API. It covers the server PNG card, daily-answer parity with `static/game.js`, result validation, per-guild status/preferences/sharing/editing/mentions, permission-error replies, slash-command Ed25519 signatures (`/absolverdle channel`, `disable`, `status`, `data-delete`), fallback payloads and scheduled cleanup. `tests/test_static_site.py` additionally covers `static/bot-api.js` helpers and the Group results server panel.

---

## Credits & licenses

- **Absolver** and its lore are © Sloclap / Devolver Digital. Absolverdle is a free, non-commercial fan project and is not affiliated with or endorsed by them or Discord.
- Embedded App SDK: MIT (Discord) — `vendor/sdk/LICENSE.md`.
- Baloo 2 font: SIL Open Font License — `assets/fonts/OFL.txt`.
- Guess dictionaries: Wordle allowed guesses list from `tabatkins/wordle-list`; 6-letter English words from `dwyl/english-words` (see `wordlists/dictionaries/README.md`).
- BOLV icon and portal art generated for this project (`tools/make_icon.py`, `tools/make_discord_art.py`).
- `@noble/ed25519` 2.3.0 (MIT) for Discord interaction signature verification — license at `worker/vendor/noble-ed25519.LICENSE`.
- Cloudflare Workers, D1 and Cron Triggers for the optional bot backend.
