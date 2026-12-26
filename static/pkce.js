/* PKCE (RFC 7636) helpers for the static Absolverdle Discord Activity.
 * The code verifier stays in the browser; only its SHA-256 challenge is sent
 * to Discord through the Embedded App SDK. No client secret is ever needed.
 */

export function base64UrlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < arr.length; i += 1) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** Random 43-character code_verifier (32 random bytes, base64url). */
export function createCodeVerifier(byteLength = 32) {
  if (!(globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function")) {
    throw new Error("Secure random numbers are not available in this browser.");
  }
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/** S256 code_challenge = base64url(SHA-256(ASCII(code_verifier))). */
export async function createCodeChallenge(verifier) {
  if (!(globalThis.crypto && globalThis.crypto.subtle)) {
    throw new Error("Web Crypto (PKCE) is not available in this browser.");
  }
  const data = new TextEncoder().encode(String(verifier));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(digest));
}
