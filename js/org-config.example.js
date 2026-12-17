/**
 * Wela v1.0.0 — Optional Organization Config Template (org-config.example.js)
 *
 * SECURITY RULE:
 * - Public template repositories MUST keep GAS_API_URL and ORG_NAME empty ("").
 * - Organizations that fork/clone this repository for internal private use MAY
 *   copy these values into `js/org-config.js` so staff don't need to paste a URL.
 * - Alternatively, leave `js/org-config.js` empty and distribute a Magic Link
 *   (`https://<org>.github.io/<repo>/?api=<encoded_gas_exec_url>`) or QR Code.
 */
export const ORG_CONFIG = Object.freeze({
  GAS_API_URL: '',
  ORG_NAME: '',
});
