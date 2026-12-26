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
 * GROUP_WEBHOOK_URL is optional and only used by the demo Group Results
 * feature (custom result image + Play now! link button). Incoming webhooks
 * cannot post with an APP badge or auto-update a shared group message — see
 * docs/DISCORD_SETUP.md for the full Wordle-style bot setup. Because anything
 * in this file is public, leave it empty on a public site and paste a webhook
 * URL in the Group Results dialog for local testing instead.
 */
window.ABSOLDERDLE_CONFIG = {
  DISCORD_CLIENT_ID: "1586276836936261735",
  DAILY_START_DATE: "2026-12-01",
  GROUP_WEBHOOK_URL: ""
};
