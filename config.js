/* Absolverdle public configuration.
 *
 * DISCORD_CLIENT_ID is the public Application ID of your Absolverdle app in the
 * Discord Developer Portal (General Information -> Application ID). It is safe
 * to commit this ID; never put a Discord client secret in this static site.
 *
 * Leave it empty to run the standalone guest Demo only. Absolverdle signs in
 * inside Discord with OAuth2 Authorization Code + PKCE, so no server or secret
 * is required.
 *
 * DAILY_START_DATE is the UTC date of Daily puzzle #1. Every UTC day advances
 * the puzzle number by one; earlier puzzles become the Archive automatically.
 *
 * GROUP_WEBHOOK_URL is optional and used for automatic result sharing: when
 * set, signed-in Discord players automatically post their generated result
 * image + "Play now!" button when they finish today's Daily. In the standalone
 * demo, paste a webhook URL in the Group results dialog instead (saved only in
 * that browser). Anything in this file is public — anyone can read this webhook
 * URL, so use a dedicated channel webhook and never commit a bot token. For the
 * full Wordle-style group bot, see docs/DISCORD_SETUP.md.
 *
 * BOT_API_URL is the optional HTTPS URL of the Absolverdle bot backend (the
 * Cloudflare Worker in worker/). When set, players inside Discord can share
 * finished Daily results to their own server's configured results channel —
 * manually with "Share to this server" or by opting into auto-share per server.
 * Leave it empty to keep the site purely static; the optional demo webhook
 * below still works on the standalone site. See docs/DISCORD_SETUP.md.
 *
 * BOT_INSTALL_URL is the optional "Add Absolverdle to your server" install
 * link. When empty it is generated from DISCORD_CLIENT_ID (bot +
 * applications.commands scopes).
 */
window.ABSOLDERDLE_CONFIG = {
  DISCORD_CLIENT_ID: "1586276836936261735",
  DAILY_START_DATE: "2026-12-01",
  GROUP_WEBHOOK_URL: "",
  BOT_API_URL: "https://absolverdle-bot.minecraft7758258.workers.dev",
  BOT_INSTALL_URL: ""
};
