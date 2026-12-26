/* Absolverdle public configuration.
 *
 * DISCORD_CLIENT_ID is the public Application ID of your Absolverdle app in the
 * Discord Developer Portal (General Information -> Application ID). It is safe
 * to commit this ID; never put a Discord client secret in this static site.
 *
 * Leave it empty to run the standalone guest Demo only. Absolverdle signs in
 * inside Discord with OAuth2 Authorization Code + PKCE, so no server or secret
 * is required.
 */
window.ABSOLDERDLE_CONFIG = {
  DISCORD_CLIENT_ID: ""
};
