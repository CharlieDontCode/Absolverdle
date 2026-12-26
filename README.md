# Absolverdle

A Wordle-style **Absolver word game built as a Discord Activity**, running as a **100% static, zero-server website** on GitHub Pages. It has a full visual interface (6-row tile board, on-screen keyboard, hints, stats, Archive, Free play, result cards and group results) — no text commands, no bot token, no client secret.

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
| **Free play** | Unlimited random rounds for either length; not counted in daily stats. |
| **Normal mode (default)** | Guesses may be curated Absolverdle words **or** ordinary English words: the **Wordle allowed-guess list** (14,855 five-letter words) and a **6-letter English dictionary** (29,874 words). Answers are always curated Absolverdle words. |
| **Hard Mode** | The original rule set: guesses must be in the curated Absolverdle list for that length. Toggle at any time with the `Normal / Hard Mode` button; saved per player. |
| **Guess-based hints** | Free and optional: at **guess 3** you can reveal the **category only**; at the **final guess (6)** you can reveal the **category + full description**. |
| **Stats** | Daily Played, Win %, current streak, max streak and guess distribution per length, stored in the browser's `localStorage`. |
| **Result cards** | Win/loss overlay with category + description, **Copy result** emoji grid, **Save image** custom PNG card, and a context-aware primary button (Free play / Play again / Back to today). |
| **Group results (static demo)** | Wordle-style custom result image with three player cards (you + sample players), downloadable PNG, and optional posting to a Discord channel via an incoming webhook with a blue **Play now!** link button. |
| **Demo Lab / word manager** | `studio.html`: add custom 5/6-letter words with category and description (validated: length, letters, duplicates, no answer in description), test them immediately in the game, search/filter the full list, delete/reset, peek at today's answers, and export a drop-in `wordlists.js` or CSV. |
| **Discord Activity** | Embedded App SDK + OAuth2 Authorization Code with **PKCE** (S256), exchanged directly with Discord. Set `DISCORD_CLIENT_ID` in `config.js`; no client secret is ever shipped. |

The earlier bot/slash-command interface is gone. Everything runs in the browser, so hosting is free on GitHub Pages.

> **Group-results honesty:** a static site cannot post as a verified `✔ APP` bot or auto-update one shared group message with mentions/daily streaks. The **Group results** dialog posts a one-time snapshot via a webhook (configured with your own webhook URL, stored only in your browser) and generates the custom image client-side. The full Wordle-style setup — bot/backend, shared storage, daily cron, server image rendering, Play now! entry point and Discord verification — is documented step by step in [`docs/DISCORD_SETUP.md`](docs/DISCORD_SETUP.md).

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
5. **Rich Presence:** live presence is set automatically inside Discord with `setActivity()` (`details: "Guessing an Absolver word"`, dynamic state like `Daily #26 · 5 letters`; scope `rpc.activities.write`). To make the portal's Rich Presence **Visualizer** preview match, set Activity type `Playing`, Details `Guessing an Absolver word`, and State (optional) e.g. `Daily & free puzzles`.
6. Launch from a voice channel's Activities shelf (Developer Mode on, app owner/team for unpublished builds).
6. For **verification / `✔ APP` badge**: complete the portal's **App Verification** checklist (team owner identity check via Stripe, privacy/ToS URLs, support server, description, art), then use **Discovery → Discovery Status** to enable Discovery. Legal pages: `privacy.html` and `terms.html` (live at `https://charliedontcode.github.io/Absolverdle/privacy.html` and `/terms.html`).
7. Note the three scopes requested inside the Activity are now `identify`, `guilds` and `rpc.activities.write` (update the privacy page wording if you want it listed there; OAuth consent will show the updated permission prompt).

### Group results / Play now! / custom image

- **Implemented statically:** `static/group-results.js` — Canvas PNG generator (2× resolution, 1000×432 logical layout → 2000×864 output, 3 player cards with circular avatars/initials and colored 6-row grids), download, Discord-style preview modal, and incoming-webhook posting with generated image + link button **Play now!** (`https://discord.com/activities/<DISCORD_CLIENT_ID>`).
- **Needs a backend/bot:** application-owned sender with `✔ APP`, live “N others are playing”, mentions, group streaks, one shared auto-updating message, scheduled daily summary, server-rendered images, interactive buttons. See section 4 of `docs/DISCORD_SETUP.md` for the data model, endpoints, free hosting options (e.g. Supabase Edge Functions + `pg_cron`, Cloudflare Workers + D1 + Cron) and checklist.

### Background texture

The site body, studio, privacy/terms pages and all the Discord portal images (Cover Image, Banner, Activity Cover Art, Activity Background) use a plain deep green base (`#12231b`) with the same **faint tiled triangle overlay** (`assets/pattern-triangles.webp`, tiled at 560 px, screen-blended at ~8.5% with a subtle glow and vignette) as the Draw a Match site. The Cover Image, Banner and Activity Cover Art place their texts, BOLV icon and tiles on top; the Activity Background has no text/art so Discord's UI overlays cleanly. `tools/make_discord_art.py` generates the 1024×576 Activity background with the same treatment.

---

## Project structure

```text
Absolverdle/
├─ index.html                 Activity page (board, keyboard, modes, dialogs)
├─ studio.html                Demo Lab: word manager + test tools
├─ privacy.html, terms.html   Legal pages for Discord verification
├─ config.js                  Public config: DISCORD_CLIENT_ID, DAILY_START_DATE, GROUP_WEBHOOK_URL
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
- Daily answers are deterministic: each length's curated word list is shuffled once with a fixed seed; puzzle #N uses index `(N-1) % count`. Every UTC day increments N; earlier puzzles are the Archive.
- Only **today's Daily** updates stats/streaks (per length). A streak continues only when yesterday's Daily for that length was also won; missing or losing a day resets it. Archive and Free play never affect daily stats.
- Inside Discord, `app.js` uses the vendored Embedded App SDK (`ready → authorize with PKCE → token exchange → authenticate`), gets the user's name/avatar, and scopes profiles as `discord:<id>`. Outside Discord (or `?demo=1`) it uses the `guest` profile. Profiles and custom words live in the browser only.

---

## Tests

```powershell
python -m unittest discover -s tests -v
```

- **`tests/test_wordlists.py`** — source data validation, workbook/Google Sheets/JSON/wordlists.js consistency, counts (110 five-letter + 111 six-letter), clues/descriptions don't contain the answer, `bolver` entry, workbook structure and embedded icon.
- **`tests/test_static_site.py`** — static-site checks (relative paths, config has no secrets, PKCE-only, vendored SDK, guess dictionary counts, portal art dimensions/zip, legal pages, docs) plus headless-Chrome Playwright tests:
  - JS engine: scoring/duplicate handling, Normal vs Hard Mode validation (Wordle 5-letter and 6-letter dictionaries), custom words in Hard Mode, 5/6 daily determinism, hint schedule (category at guess 3, description at guess 6), daily streaks across simulated days, per-length stats, Archive status/list without stats changes, Free play, persistence;
  - UI: guest Daily flow with Normal-only guess → Hard rejection → win, Save image download, Copy result, Free play, 6-letter Daily win, Archive modal + archive replay, Back to today, reload persistence, no console errors;
  - Demo Lab: word validation (duplicate/spoiler), add custom word, custom word accepted in the game in Hard Mode, search/filter, downloads (updated `wordlists.js`, CSV), delete/reset;
  - Group results dialog: canvas renders, PNG download, webhook input enables posting;
  - Responsive layout at 1180×760, 980×680, 1024×600, 800×600, 498×746, 390×844, 360×740 (initial, 6-letter and Archive states) and Studio at 390 px.

Playwright is optional for running the static-only checks but required for all tests (`pip install -r requirements-dev.txt`; Chrome/Edge must be installed).

---

## Credits & licenses

- **Absolver** and its lore are © Sloclap / Devolver Digital. Absolverdle is a free, non-commercial fan project and is not affiliated with or endorsed by them or Discord.
- Embedded App SDK: MIT (Discord) — `vendor/sdk/LICENSE.md`.
- Baloo 2 font: SIL Open Font License — `assets/fonts/OFL.txt`.
- Guess dictionaries: Wordle allowed guesses list from `tabatkins/wordle-list`; 6-letter English words from `dwyl/english-words` (see `wordlists/dictionaries/README.md`).
- BOLV icon and portal art generated for this project (`tools/make_icon.py`, `tools/make_discord_art.py`).
