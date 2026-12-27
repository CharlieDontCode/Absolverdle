# Absolverdle — Discord Developer Portal setup & verification guide

Last checked against Discord's docs on **December 26, 2026**. Discord moves portal
labels around occasionally; if a menu name differs, look for the same section
(General Information, Installation, OAuth2, Activities, App Verification,
Discovery).

Live testing/demo site: **https://charliedontcode.github.io/Absolverdle/**
Demo Lab / word manager: **https://charliedontcode.github.io/Absolverdle/studio.html**
Repo: **https://github.com/CharlieDontCode/Absolverdle**

---

## 1. What the static site already does (free, GitHub Pages)

| Feature | Status on the static site |
| --- | --- |
| Visual Activity interface (board, keyboard, hints, stats, dialogs) | ✅ Static HTML/CSS/JS |
| Normal mode (Wordle allowed-guess dictionary + curated words) | ✅ 14,855 five-letter Wordle guesses; 29,874 six-letter English words; answers stay Absolverdle words |
| Hard Mode (only curated Absolverdle words accepted) | ✅ Toggle in the game bar; saved per player |
| 5-letter and 6-letter modes | ✅ 110 five-letter + 111 six-letter curated words |
| Daily puzzles | ✅ One deterministic puzzle per UTC day for each length (`DAILY_START_DATE` in `config.js`) |
| Archive (replay previous days) | ✅ Archive dialog; archive rounds don't affect daily stats/streaks |
| Free play (easter egg) | ✅ Hidden by default; type `kkkkk` + Enter while playing to unlock/open Free play (persisted per browser) |
| Guess-based hints | ✅ Guess 3 reveals category only; guess 6 reveals category + full description |
| Local player stats & streaks | ✅ Separate **Stats** tab (5/6-letter switch); saved in browser localStorage |
| Add words easily | ✅ `studio.html` Demo Lab → add/test words, export updated `wordlists.js` or CSV |
| Custom result image | ✅ Canvas-generated PNG: single-player auto-share card (896×864) and 3-player demo card; **Save image**/download buttons appear on the standalone demo only (hidden in Discord, where downloads don't work) |
| Automatic result sharing | ✅ With a webhook URL (`GROUP_WEBHOOK_URL` or saved locally), finishing today's Daily auto-posts the player mention + score + generated PNG + **Play now!** link button (once per Daily, toggle in Group results) |
| “Play now!” button + group result post | ⚠️ Static webhook snapshot: posts a generated PNG + link button; toggle off with **Auto-share my Daily result** |
| Per-server `✔ APP` bot group message | ✅ Serverless bot backend in `worker/` (Cloudflare Worker + D1) — `/absolverdle channel #results`, manual **Share to this server** + opt-in auto-share (default off), a new results message every time a player shares, with uploaded PNG, mentions and server streak; see section 4.2 |

### Live demo site vs. Discord Activity

- A normal browser tab at the GitHub Pages URL runs in **guest Demo mode**
  (profiles are local to that browser). This is the testing site.
- Inside Discord the same page signs in with **OAuth2 Authorization Code + PKCE**
  (`static/pkce.js`). No client secret is stored in the static site.
- Set `DISCORD_CLIENT_ID` in `config.js` to your numeric Application ID when you
  are ready to launch inside Discord.

---

## 2. Portal setup checklist

### 2.1 Create the app

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → name it **Absolverdle**.
2. **General Information → Application ID**: copy the numeric ID into `config.js`:
   ```js
   window.ABSOLDERDLE_CONFIG = {
     DISCORD_CLIENT_ID: "123456789012345678",
     DAILY_START_DATE: "2026-12-01",
     GROUP_WEBHOOK_URL: ""
   };
   ```
3. Description / tags (suggested):
   - **Short description:** *A Wordle-style Absolver word game with daily 5- and 6-letter puzzles, an archive, hints and group results.*
   - **Tags:** Games, Puzzle, Word, Absolver, Activity.
   - **Category:** Games / Word puzzle.

### 2.2 Art & metadata assets (all generated in `assets/discord/`)

Regenerate at any time with `python tools/make_discord_art.py`. A ready-to-upload
pack is at **`assets/discord/Absolverdle_Discord_Art_Assets.zip`**.

| Portal field | File | Size / spec |
| --- | --- | --- |
| General Information → **App Icon** | `app-icon-1024.png` | 1024×1024 PNG, 1:1, ≤10 MB (the BOLV tile icon) |
| General Information → **Cover Image** | `cover-image-1024x576.png` | 1024×576 PNG, 16:9, ≤10 MB — plain green + faint triangle texture with title, icon and tiles on top |
| General Information → **Banner** | `banner-680x240.png` | 680×240 PNG, 17:6, ≤10 MB — plain green + faint triangle texture with title, icon and BOLV tiles on top |
| Activities → Assets → **Cover Art** | `activity-cover-art-1024x576.png` | 1024×576 PNG, 16:9, ≤10 MB — plain green + faint triangle texture with centred title, icon and chips on top |
| Activities → Assets → **Background** | `activity-background-1024x576.png` | 1024×576 PNG, 16:9 — plain Absolverdle green with the same faint tiled triangle texture as the site and Draw a Match |
| Activities → Assets → **Video Preview** (optional) | not included | 640×360 MP4, ≤0.5 MB, ≤10 seconds; record a short clip of the Activity if desired |

The Activity background intentionally has **no text, icon or hero art baked in** —
just the plain colour + faint triangle overlay — so Discord's grid-view UI stays
readable on top. The other three images use the same background with the brand
texts, BOLV icon and decorative tiles layered on top.

### 2.3 Installation & OAuth2

1. **Installation**: enable both **Guild Install** and **User Install** (Guild Install alone is enough for server-only use).
2. **OAuth2 → Redirects**: add `https://127.0.0.1` as the placeholder Redirect URI and save. The Activity SDK handles redirects itself; PKCE means no client secret is needed in the browser.
3. Copy **Client ID** only if you ever add a confidential backend; for this static site only the public Client ID goes into `config.js`.

### 2.4 Activities

1. **Activities → Settings**: tick **Enable Activities**; tick supported platforms (Desktop/Web; add iOS/Android if you want mobile). Leave the auto-created default **Entry Point** command (“Launch”) enabled — it opens the Activity.
2. **Activities → URL Mappings**: add **two** mappings — the bot/API proxy first, then the static site:
   | PREFIX | TARGET |
   | --- | --- |
   | `/bot` | `absolverdle-bot.minecraft7758258.workers.dev` |
   | `/` | `charliedontcode.github.io/Absolverdle/` |

   - **Why `/bot`:** Discord Activities run in a sandboxed iframe with a strict Content-Security-Policy. Direct `fetch()` calls from the Activity to external domains such as `*.workers.dev` are blocked by that CSP, even though the Worker's CORS headers are valid. Inside Discord (hostname `*.discordsays.com`) the frontend therefore calls same-origin `/bot/api/...`; Discord's proxy forwards `/bot/...` to the Worker. Outside Discord (demo site/local preview) it calls `BOT_API_URL` directly.
   - **Order matters:** when mappings share a prefix, the longer prefix must come first. Put `/bot` **above** `/`. If your portal adds new rows at the bottom, drag `/bot` above `/` (or delete and re-add `/` after `/bot`).
   - `/bot` target must omit the protocol and point to the Worker host (`absolverdle-bot.minecraft7758258.workers.dev`). If you deploy under a different Worker name/subdomain, use that host here; the prefix stays `/bot`.
   - Target rules: no `https://`; point to the directory root. All HTML, JS, SDK, font, icon and CSS are relative under `/`, so the single `/` mapping covers the site.
   - If your portal version rejects a subpath target for `/`, serve the same repo from a root host (custom domain or `charliedontcode.github.io` user site) and map `/` to that host. Do not put `/Absolverdle/index.html` as the target.
   - If URL mappings are edited later, wait for GitHub Pages/Discord proxy caches to refresh (or fully close and relaunch the Activity) so the new mappings are picked up.
3. **Launching for testing:** enable **Developer Mode** in Discord → join a voice channel → click the **rocket / Activities** icon in the voice panel → choose **Absolverdle**. Only the app owner/team can launch an unpublished build. The first launch asks to authorize `identify`, `guilds` and `rpc.activities.write` (used for your name/avatar, voice-channel name and Rich Presence).
4. **Rich Presence preview (optional):** in the portal, open **Rich Presence → Visualizer** and set **Activity type = Playing**, **Details = `Guessing an Absolver word`**, and optionally **State = `Daily & free puzzles`** (or leave State empty). That makes the preview card read “Playing · Absolverdle · Guessing an Absolver word”. The Code panel there generates snippets for the native Social SDK; this Activity sets the same presence at runtime via the Embedded App SDK `setActivity()` command (`static/app.js` → `buildRichPresence()`): `type: 0` (Playing), `details: "Guessing an Absolver word"`, and a dynamic state line such as `Daily #26 · 5 letters`, `Free play · 6 letters` or `Archive #24 · 5 letters`. No Rich Presence art assets are required — the app icon is used automatically unless you add an image under Rich Presence → Art Assets.

### 2.5 URLs for verification & Discovery

Host the legal pages already in the repo:

- Privacy Policy: `https://charliedontcode.github.io/Absolverdle/privacy.html`
- Terms of Service: `https://charliedontcode.github.io/Absolverdle/terms.html`
- Support server: create a small Discord server (or use your community server) and put its invite link in the portal where requested. Keep the invite permanent.
- Contact email in both legal pages: `minecraft7758258@gmail.com` (edit both HTML files if you prefer another address).

---

## 3. App verification and the `✔ APP` badge

Verification is free and is reviewed by Discord. The exact live checklist is in
the Developer Portal: **your app → App Verification** (referred to in Discord's
docs as `.../verification-onboarding`). Typical requirements:

1. **App owner identity check** — the owner of the development team that owns the
   app verifies their legal identity through **Stripe** (Stripe is used for the
   identity check only).
2. **Complete the App Verification checklist** in the portal: all required
   fields, description, tags, icon/cover art, install link, **Privacy Policy URL**,
   **Terms of Service URL**, support server, and any security/contact details it
   asks for. Make sure the policies match what the app actually does:
   - this static build stores gameplay data in the browser's `localStorage`;
   - inside Discord it receives your basic Discord profile (`identify`) and guild
     list (`guilds`) via OAuth2 + PKCE;
   - the optional webhook feature sends the message/image you explicitly post to
     the webhook URL you supply;
   - no ads, no sale of data, no analytics.
3. **Submit for verification** and respond to Discord's review team if they ask
   questions.
4. **Why verify?** Without verification, an app is limited to small usage
   (Discord's current threshold is tied to user/server counts rather than a flat
   100-server rule; check the portal for your app's live limit). Verification is
   also required to enable Discovery, monetize, or scale past the unverified
   limit. The `✔ APP` tag comes from Discord's verified application status.

### Enabling Discovery (App Directory listing)

From Discord's “Enabling Discovery” docs:

1. Verify the app first (above).
2. Portal → **Discovery → Discovery Status**: work through the criteria list
   (name, description, tags, install link, privacy/ToS, support server, art,
   etc.). **Discovery Settings** holds the store metadata/images.
3. Click **Enable Discovery** when available. Discord notes it can take up to 24
   hours for the app to appear in the App Directory.
4. Follow the **App Directory Inclusion Guidelines** (Oct 9, 2025): follow the
   Developer Policy & ToS, meet every portal requirement, no graphic/sexual
   content, and respect intellectual property.

> **Absolver IP note:** Absolverdle is a non-commercial fan word game. The icon,
> portal backgrounds/text layouts, UI and code in this repo were created for this
> project (the optional `source-hero.webp` key art is original AI-generated art
> kept as a source asset, but it is not used in the final portal images), while the words and lore references come from
> Absolver (© Sloclap / Devolver Digital). The privacy/terms pages state it is
> fan-made and not affiliated with or endorsed by Sloclap, Devolver Digital or
> Discord. Be transparent if Discord's review asks about the IP; if you plan a
> large public listing, consider a name/skin that does not rely on the Absolver
> trademark or obtain permission.

> **Activity review:** Activities with broad distribution can receive extra
> review for quality, safety, content and metadata. This is separate from the
> identity/basic verification checklist and only blocks scaling/listing, not
> private testing by you.

---

## 4. What you need for Wordle-style group messages (the screenshot)

The reference message has **five different pieces**, and only the last two are
possible from a static site:

| Piece in the screenshot | How Wordle does it | Static site? |
| --- | --- | --- |
| `Wordle ✔ APP` sender + app avatar | **Application-owned webhook** or bot user belonging to the verified app | ❌ Needs backend/bot token |
| “CHARLIE and 2 others are playing” / “Your group is on a 14 day streak! 🔥 Here are yesterday's results:” | Bot reads shared group state (who is in the group, daily streak) from a database and edits one shared message | ❌ Needs backend + database + daily job |
| `🥳 3/6: @CHARLIE` mentions | Bot/webhook content with user IDs; bot can mention group members | ❌ Needs backend/bot (webhooks can't safely read group membership) |
| Custom results image (3 player cards, avatars, colored grids, “Wordle No. 2015”) | Activity renders PNG per group (Canvas, Baloo 2 + current Discord avatars) and uploads it; the Worker posts it as an attachment (`attachment://...`) | ✅ Client-side Canvas generator here for one player (`Save image`) and a 3-player demo card (`Group results`) |
| Blue **“Play now!”** button | Link button component or Entry Point button that sends `LAUNCH_ACTIVITY` | ✅ Link button to `https://discord.com/activities/<Application ID>` via webhook works for a static snapshot; interactive launch buttons need an Interactions Endpoint |

### 4.1 What is already working in this repo

- **Automatic sharing:** with a webhook URL available, finishing today's Daily
  (5- or 6-letter) automatically posts a snapshot for that player: mention (inside
  Discord), result line, a **single-player** generated image (448×432 logical →
  896×864 PNG) and the **Play now!** link button. The result card shows “Result
  shared to Discord automatically ✓”. A posted-results record prevents duplicates
  on reload; the **Auto-share my Daily result** switch disables it. Inside Discord
  the webhook comes from a URL saved in the browser or `GROUP_WEBHOOK_URL` in
  `config.js`; guest/demo sessions auto-share only when a webhook was saved
  locally in the Group results dialog. Archive/Free play rounds never auto-share.
- **Group results** icon (top bar, people icon) opens a dialog with a
  Wordle-style **custom image** preview (3 player cards: you, if you finished
  today's Daily, plus two sample players), auto-share toggle, webhook input and
  demo posting. **Download card PNG** is hidden inside Discord (downloads don't
  work in the Activity iframe) and available on the standalone demo site.
- Result popups have a close **×** button so players can hide the card and review
  their guessed rows; **View result** brings the card back. The primary button is
  **View stats** for Daily, **Back to today** for Archive and **Play again** for
  the unlocked Free play mode.
- **Download card PNG** / **Save image** render images on a `<canvas>` at 2×
  resolution with the app's dark theme, circular avatars (or colored initials as
  fallback) and colored tile grids.
- Paste a Discord **incoming webhook URL** into Group results and click **Post
  demo to Discord**. The browser sends `POST https://discord.com/api/webhooks/...`
  with:
  - a text summary (`🥳 3/6: @Player`, etc.);
  - the generated PNG as an attachment embed (`attachment://absolverdle-result.png`);
  - a blue **Play now!** link button (`https://discord.com/activities/<clientId>`
    when `DISCORD_CLIENT_ID` is set, otherwise the site URL), using
    `?with_components=true`; if Discord rejects components the code retries with a
    markdown **Play now!** link.
  - CORS preflight for webhook `POST`/`PATCH` from GitHub Pages is allowed by
    Discord (verified).
- **Limitations of this webhook approach:** each message is a snapshot posted
  through the webhook's configured name/avatar (no `✔ APP` badge unless the
  webhook is owned by the app), it doesn't know who else is currently playing,
  and it doesn't merge players into one auto-updating group card. Auto-share
  posts once per player per Daily result. `GROUP_WEBHOOK_URL` in public
  `config.js` is readable by anyone — use a dedicated channel webhook; for a
  full Wordle-style group card see section 4.2.

### 4.2 Per-server Absolverdle bot (included in `worker/`)

This repo now includes the bot backend for **per-server results**. Each Discord
server picks its own results channel; players in that server choose to share a
Daily result (or opt into auto-share, which is **off by default**). Server A's
results never appear in Server B, and every server owns its own channel,
message, players and streak.

#### What it does

- `/absolverdle channel #results` (**Manage Server** permission) saves that
  server's results channel in D1. `/absolverdle status` shows the setup and
  today's shared counts, `/absolverdle disable` stops sharing, and
  `/absolverdle data-delete` removes the server's configuration/results and
  tries to delete its posted messages. No privileged intents are needed.
- Inside a configured server, a finished Daily result shows **Share to this
  server**. **Group results** shows that server's status, an **Add Absolverdle
  to your server** button, and **Auto-share my Daily result in this server**
  (default off, saved on the backend). Archive and Free play rounds never share.
- The Activity sends its in-memory Discord OAuth access token to the Worker only
  for `/users/@me` and guild-membership verification. The Worker never stores
  the token and never logs it.
- The Worker validates today's Daily puzzle (5 or 6 letters) and scores the
  guesses server-side against the same deterministic daily answer order as
  `static/game.js` (regenerate `worker/src/word-data.js` with
  `python tools/build_worker_data.py` if you edit the curated word list).
- It stores each player's latest Daily result in D1. The Activity renders the
  3-player Wordle-style PNG group card locally with the app's own Canvas renderer
  (Baloo 2 font + current Discord avatars) and uploads it with the result. The
  Worker validates the PNG signature and size, then posts a **new results message every time a player shares** in that
  server's configured channel with the bot token (older result posts stay in the
  channel). Only sharing players are mentioned; `allowed_mentions.parse` stays empty.
  No image rendering runs on the Worker, so it stays comfortably within the
  Cloudflare Workers Free plan's CPU limit.
- No bot token or client secret is in the static site. Only `DISCORD_BOT_TOKEN` is a Worker/GitHub Actions secret. The Discord **Public Key** (`DISCORD_PUBLIC_KEY`) and **D1 database ID** are committed in `worker/wrangler.toml` (both are public identifiers, not secrets). `config.js` holds only the public Worker URL (`BOT_API_URL`) and optional install URL (`BOT_INSTALL_URL`).

#### Files

- `worker/src/worker.js` — fetch API, Discord HTTP interactions with Ed25519
  signature verification, `/health`, `/api/guild/status`, `/api/prefs`,
  `/api/result`, and scheduled cleanup.
- `worker/src/words.js`, `worker/src/word-data.js` — puzzle dates, daily order,
  scoring, result validation and curated answers.
- `worker/migrations/0001_init.sql` — D1 tables `guild_settings`, `results`,
  `messages`, `user_prefs`.
- `worker/test/worker.test.mjs` — Node test suite (result upload validation, word parity with the
  browser game, API/interaction flows using a local SQLite D1 adapter and a mock
  Discord REST server). Run `cd worker && npm test` (or `node --test test/worker.test.mjs`).
- `.github/workflows/deploy-worker.yml` and
  `tools/register_discord_commands.py` — deploy, migrate and register commands.

#### One-time setup

1. **Developer Portal → Bot**: add/reset the bot token, then store it as GitHub secret `DISCORD_BOT_TOKEN` (never paste it into `config.js`, the repo, or chat). The **General Information → Public Key** is already committed in `worker/wrangler.toml` as `DISCORD_PUBLIC_KEY = "abce770d1f715427eadf324345c34f0de09fa0be2e7a49635388f9fc9b3c4cee"`. If you rotate the key, update that line (or set a Worker secret named `DISCORD_PUBLIC_KEY`, which overrides the committed variable).
2. **Installation**: keep Guild Install enabled. The install link needs scopes `bot` + `applications.commands` and permissions **Send Messages, Embed Links, Attach Files** (no Administrator, no privileged intents). When `BOT_INSTALL_URL` is blank the site derives this link from `DISCORD_CLIENT_ID`; set `BOT_INSTALL_URL` only if you use a custom link.
3. **Cloudflare**: the D1 binding is already configured in `worker/wrangler.toml` (`binding = "DB"`, `database_name = "absolverdle-bot"`, `database_id = "7af86daf-b804-44ed-9e79-c16b95c3f80d"`). If your database has a different name, update `database_name` and keep the real `database_id`; migrations always target the `DB` binding. For the GitHub Actions deploy, add these in GitHub → Settings → Secrets and variables → Actions:
   - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DISCORD_BOT_TOKEN`; optional `DISCORD_GUILD_ID` for instant command registration in your test server.
   - Variable: `BOT_PUBLIC_URL`, e.g. `https://absolverdle-bot.<your-subdomain>.workers.dev`.
   - **Using Cloudflare's GitHub connection (Workers Builds) instead?** Set the Worker build root directory to `worker/`, use `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` as the deploy command, and add `DISCORD_BOT_TOKEN` under the Worker's Variables and Secrets. The GitHub Actions workflow is then optional and safely skips without the Cloudflare secrets.
4. **Deploy**: run **Actions → Deploy Absolverdle bot → Run workflow** (or push changes under `worker/**`). The workflow runs worker tests, applies D1 migrations to the `DB` binding, uploads only the `DISCORD_BOT_TOKEN` Worker secret, deploys with Wrangler, checks `/health`, and registers the `/absolverdle` commands. Global commands can take up to an hour to appear; setting `DISCORD_GUILD_ID` registers them instantly in that server. Without the three required secrets the workflow safely skips deploy. If you use Workers Builds, run the deploy command above and register commands with `python tools/register_discord_commands.py` (or let the workflow do it once its secrets are present).
5. **Interactions Endpoint URL**: in the portal → **General Information**, set `https://<your-worker-url>/interactions` (for example `https://absolverdle-bot.<your-subdomain>.workers.dev/interactions`). Discord sends a signed PING which the Worker verifies and answers; slash commands and their replies come through this endpoint (no gateway bot process needed).
6. **Static config**: put the Worker URL in `config.js` (`BOT_API_URL: "https://absolverdle-bot.<your-subdomain>.workers.dev"`) and leave `BOT_INSTALL_URL: ""` unless needed. Commit/push so GitHub Pages updates.
   - **Discord proxy note:** inside Discord, Activity fetches to `BOT_API_URL` are blocked by Discord's Activity CSP. The frontend automatically calls `/bot/api/...` from the Activity origin, so make sure the `/bot` URL mapping from section 2.4 exists and is listed above `/`. Outside Discord (demo site) it uses `BOT_API_URL` directly.

7. **Use it**: add the bot to a server with the install link, run
   `/absolverdle channel #absolverdle-results` as a server admin, launch the
   Activity from that server, finish today's Daily, and press **Share to this
   server**. Other players sharing the same puzzle update the same message/card.
   Turning on **Auto-share my Daily result in this server** in Group results is
   optional and off by default.

#### Privacy and operations

- D1 stores only what the bot needs: server ID, results channel ID/name and who
  configured it; per-player display name, avatar URL, puzzle number/date/length,
  score rows, won, guesses used, difficulty, hint level, gave-up flag and
  timestamps; per-server auto-share preferences; and message IDs. The scheduled
  job deletes results/messages/preferences older than 365 days.
  `/absolverdle data-delete` clears a server's configuration and rows and
  deletes tracked messages (best effort).
- The legacy webhook flow below remains for the standalone demo/test site and as
  a fallback when `BOT_API_URL` is blank. Inside Discord with `BOT_API_URL` set,
  the per-server bot is used and `GROUP_WEBHOOK_URL` is ignored. Remove
  `GROUP_WEBHOOK_URL` from `config.js` once the bot is live.

---

## 5. Testing checklist for you

On the live demo site (`https://charliedontcode.github.io/Absolverdle/`):

1. **Normal vs Hard:** make a guess with a common Wordle word that isn't an
   Absolver term (e.g. `adieu`). Normal accepts it; switch the Normal/Hard button
   in the game bar to **Hard Mode** and try `audio` — it should be rejected with
   a Hard Mode message. Switch back anytime.
2. **5 vs 6 letters:** use the `5 letters / 6 letters` segment. The 6-letter board
   has six columns; dictionaries differ (Wordle 5-letter list vs 6-letter English
   list).
3. **Daily / Archive (and hidden Free play):** finish today's Daily for 5 and 6
   letters; Archive lists previous puzzles (25 at launch, grows by one each UTC
   day); Archive wins don't change daily stats/streaks. Free play is hidden by
   default — type `kkkkk` and press Enter while playing to unlock/open it; the
   button then stays available in that browser.
4. **Stats tab:** top bar **Stats** tab → switch 5/6 letters; game board is hidden
   while on the tab, typing doesn't affect the board, **Back to game** returns.
5. **Hints:** guess 1–2 → no hint; guess 3 → **Category hint** reveals category
   only; guess 6 → **Final hint** reveals category + full description.
6. **Result popup:** after finishing, check **View stats** / **Back to today**,
   **Copy result**, **Save image** (demo site only — hidden inside Discord). Press
   the **×** close button: the popup hides and your guessed rows are visible; press
   **View result** to reopen it.
7. **Automatic result sharing:** create a webhook in a private test channel
   (Channel Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL),
   open **Group results** (top-bar people icon), paste it and close the dialog.
   Finish today's Daily: it should automatically post your name mention, score,
   generated image and **Play now!** button, and the result card should say
   “Result shared to Discord automatically ✓”. Reloading must not post again; turn
   off **Auto-share my Daily result** to stop sharing. For all Discord players,
   put the webhook URL in `GROUP_WEBHOOK_URL` in `config.js` (public — dedicated
   channel only).
8. **Group results demo:** people icon → preview canvas → **Download card PNG**
   (demo site) / **Post demo to Discord**.
9. **Demo Lab:** top-bar flask icon (or help link / `studio.html`) → add a test word like
   `Zarvox` (6 letters, category `Creature / Flora`, description without the word
   itself) → open/reload the game in another tab → Hard Mode → 6 letters → type
   `zarvox`; it is accepted because custom words are merged into the curated
   list. Download the updated `wordlists.js` to publish it.
10. **Portal:** after setting `DISCORD_CLIENT_ID` and the `/` URL mapping, launch
    from a voice channel. If it fails, re-check the URL mapping path/case
    (`Absolverdle` with a capital A) and that the Pages deployment finished.

### Bot sharing checklist (after deploying `worker/`)

11. **Deploy:** the **Deploy Absolverdle bot** workflow succeeds, `GET <BOT_PUBLIC_URL>/health` returns `{"ok":true,"service":"absolverdle-bot",...}`, and `BOT_API_URL` in `config.js` matches that URL.
12. **Slash commands:** in a test server run `/absolverdle channel #absolverdle-results`; pick a regular text/announcement channel, never a voice channel. `/absolverdle status` shows the channel; a non-admin gets a permission error; `/absolverdle disable` turns sharing off.
13. **Per-server share:** launch Absolverdle from Server A, finish today's Daily, press **Share to this server**. A new results message with the bot's `APP` identity, rendered PNG, mention and **Play now!** button should appear in Server A's configured channel. A second share (another player or pressing **Share again**) posts another new message at the bottom of the channel in Server A without editing the previous message. Server B's channel must stay untouched.
14. **Own accord / opt-in:** **Share to this server** works without enabling auto-share. Auto-share is off by default; when enabled in Group results, finishing today's Daily shares automatically, and turning it off stops automatic sharing. Auto-share posts once per Daily per browser; pressing **Share again** always posts a new message.
15. **Unconfigured server / DM:** pressing **Share to this server** in a server with no configured channel explains that an admin must run `/absolverdle channel #results`; launching outside a server (DM) doesn't show server sharing; `/absolverdle data-delete` clears the server's data and its tracked messages.
