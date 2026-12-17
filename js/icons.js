/**
 * Wela v1.0.0 — Brand Marks & Zero-Emoji Inline Duotone SVG Registry
 * Palette: "ศิลาดล & แสงเช้า" (Celadon Mint-Teal H~175° + Warm Coral-Peach H~38°)
 * Optical keyline: 24×24 viewBox, stroke-width 1.75, round caps/joins, theme-adaptive CSS vars.
 */

const LOGO_MARK_INNER = `
  <rect x="1.25" y="1.25" width="45.5" height="45.5" rx="12" fill="var(--brand-soft, #E6F6F1)" stroke="var(--brand, #2A9D8F)" stroke-opacity="0.22" stroke-width="1.25"/>
  <circle cx="24" cy="24" r="18.6" fill="var(--surface-2, var(--bg-elevated, #FFFFFF))" fill-opacity="0.62" stroke="var(--brand, #2A9D8F)" stroke-opacity="0.26" stroke-width="1.15"/>
  <line x1="24" y1="7.1" x2="24" y2="8.5" stroke="var(--leave, #E78A68)" stroke-width="1.55" stroke-linecap="round"/>
  <line x1="39.5" y1="24" x2="40.9" y2="24" stroke="var(--brand, #2A9D8F)" stroke-opacity="0.56" stroke-width="1.45" stroke-linecap="round"/>
  <line x1="24" y1="39.5" x2="24" y2="40.9" stroke="var(--brand, #2A9D8F)" stroke-opacity="0.56" stroke-width="1.45" stroke-linecap="round"/>
  <line x1="7.1" y1="24" x2="8.5" y2="24" stroke="var(--brand, #2A9D8F)" stroke-opacity="0.56" stroke-width="1.45" stroke-linecap="round"/>
  <path d="M 11.40 19.00 L 14.72 30.62 A 2.60 2.60 0 0 0 19.56 31.03 L 22.20 25.55 A 2.00 2.00 0 0 1 25.80 25.55 L 28.44 31.03 A 2.60 2.60 0 0 0 33.28 30.62 L 36.60 19.00" stroke="var(--brand, #2A9D8F)" stroke-width="3.85" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="24" cy="24.55" r="2.05" fill="var(--brand, #2A9D8F)"/>
  <circle cx="24" cy="24.55" r="0.98" fill="var(--surface-2, var(--bg-elevated, #F7FCFA))"/>
  <path d="M 24 11.3 C 25.4 13.05 26.2 14.9 26.2 16.55 C 26.2 18.2 25.15 19.6 24 20.55 C 22.85 19.6 21.8 18.2 21.8 16.55 C 21.8 14.9 22.6 13.05 24 11.3 Z" fill="var(--leave, #E78A68)"/>
`.trim();

/**
 * Geometric Clock-Petal "W" brand mark (48×48).
 * Adapts automatically to Light & Dark mode via OKLCH CSS variables with safe hex fallbacks.
 */
export const WELA_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" class="wela-logo-mark" aria-hidden="true" focusable="false">${LOGO_MARK_INNER}</svg>`;

/**
 * Thai-Modern horizontal brand lockup combining Clock-Petal "W" + "Wela · เวลา".
 * Preserves generous vertical headroom for Thai glyphs and zero positive Thai letter-spacing.
 */
export const WELA_WORDMARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 48" fill="none" class="wela-wordmark" role="img" aria-label="Wela · เวลา"><g>${LOGO_MARK_INNER}</g><text x="58" y="31.5" fill="var(--text-primary, var(--ink-1, #193734))" font-family="'Anuphan', 'IBM Plex Sans Thai', system-ui, sans-serif" font-size="22" font-weight="700" letter-spacing="-0.02em">Wela</text><circle cx="119.5" cy="24.5" r="2.6" fill="var(--leave, #E78A68)"/><text x="129" y="31.5" fill="var(--brand, #2A9D8F)" font-family="'Anuphan', 'IBM Plex Sans Thai', system-ui, sans-serif" font-size="21" font-weight="600" letter-spacing="0">เวลา</text></svg>`;

/**
 * Unified 24×24 Duotone inline SVG icon definitions.
 * `.ico-fill` elements carry subtle default presentation opacity (0.15) that CSS tokens can override.
 */
const ICONS = Object.freeze({
  calendar:
    '<rect class="ico-fill" x="3" y="4.5" width="18" height="5" rx="2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/>' +
    '<path d="M8 2.5v4M16 2.5v4M3 9.5h18"/>' +
    '<path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',

  clock:
    '<circle class="ico-fill" cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="M12 7v5l3.2 2"/>',

  sun:
    '<circle class="ico-fill" cx="12" cy="12" r="4.25" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<circle cx="12" cy="12" r="4.25"/>' +
    '<path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',

  moon:
    '<path class="ico-fill" d="M20.4 14.2A8.5 8.5 0 0 1 9.8 3.6a8.5 8.5 0 1 0 10.6 10.6Z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path d="M20.4 14.2A8.5 8.5 0 0 1 9.8 3.6a8.5 8.5 0 1 0 10.6 10.6Z"/>',

  bell:
    '<path class="ico-fill" d="M18 9a6 6 0 1 0-12 0c0 5-2 6.8-2 6.8h16S18 14 18 9Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M18 9a6 6 0 1 0-12 0c0 5-2 6.8-2 6.8h16S18 14 18 9Z"/>' +
    '<path d="M10.3 19.5a2 2 0 0 0 3.4 0"/>',

  users:
    '<circle class="ico-fill" cx="9" cy="8" r="3.5" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path class="ico-fill" d="M2.5 20a6.5 6.5 0 0 1 13 0Z" fill="currentColor" fill-opacity="0.12" stroke="none"/>' +
    '<circle cx="9" cy="8" r="3.5"/>' +
    '<path d="M2.5 20a6.5 6.5 0 0 1 13 0"/>' +
    '<path d="M16 5.2a3.2 3.2 0 0 1 0 5.8"/>' +
    '<path d="M17.5 14.2a5.5 5.5 0 0 1 4 5.8"/>',

  user:
    '<circle class="ico-fill" cx="12" cy="8" r="4" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path class="ico-fill" d="M4.5 20.5a7.5 7.5 0 0 1 15 0Z" fill="currentColor" fill-opacity="0.12" stroke="none"/>' +
    '<circle cx="12" cy="8" r="4"/>' +
    '<path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',

  shield:
    '<path class="ico-fill" d="M12 2.8 4.5 6v5.7c0 4.7 3.2 8.2 7.5 9.6 4.3-1.4 7.5-4.9 7.5-9.6V6L12 2.8Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M12 2.8 4.5 6v5.7c0 4.7 3.2 8.2 7.5 9.6 4.3-1.4 7.5-4.9 7.5-9.6V6L12 2.8Z"/>' +
    '<path d="m9.2 12.2 1.9 1.9 3.8-4"/>',

  settings:
    '<circle class="ico-fill" cx="12" cy="12" r="3.2" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<circle cx="12" cy="12" r="3.2"/>' +
    '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 .92-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51.92H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',

  chart:
    '<rect class="ico-fill" x="4.5" y="13" width="3.5" height="7" rx="1" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect class="ico-fill" x="10.25" y="9" width="3.5" height="11" rx="1" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect class="ico-fill" x="16" y="4.5" width="3.5" height="15.5" rx="1" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path d="M3 20h18"/>' +
    '<rect x="4.5" y="13" width="3.5" height="7" rx="1"/>' +
    '<rect x="10.25" y="9" width="3.5" height="11" rx="1"/>' +
    '<rect x="16" y="4.5" width="3.5" height="15.5" rx="1"/>',

  filter:
    '<path class="ico-fill" d="M3.5 5h17l-6.5 7.6V19l-4 1.8v-8.2L3.5 5Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M3.5 5h17l-6.5 7.6V19l-4 1.8v-8.2L3.5 5Z"/>',

  search:
    '<circle class="ico-fill" cx="10.75" cy="10.75" r="6.75" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<circle cx="10.75" cy="10.75" r="6.75"/>' +
    '<path d="m20 20-4.3-4.3"/>',

  plus:
    '<circle class="ico-fill" cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.10" stroke="none"/>' +
    '<path d="M12 5v14M5 12h14"/>',

  edit:
    '<path class="ico-fill" d="m14.2 5.2 4.6 4.6-8.9 8.9-4.7.6.6-4.7 8.4-9.4Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M12 20h8.5"/>' +
    '<path d="M16.2 3.8a2.12 2.12 0 1 1 3 3L8.8 17.2l-4.3 1.1 1.1-4.3L16.2 3.8Z"/>',

  trash:
    '<path class="ico-fill" d="M6.5 7h11l-.9 12.2a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8L6.5 7Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M4 7h16"/>' +
    '<path d="M9.5 7V4.5a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5V7"/>' +
    '<path d="M6.5 7l.9 12.2a2 2 0 0 0 2 1.8h5.2a2 2 0 0 0 2-1.8L17.5 7"/>' +
    '<path d="M10.2 11.2v5.6M13.8 11.2v5.6"/>',

  check:
    '<circle class="ico-fill" cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.10" stroke="none"/>' +
    '<path d="m5 12.5 4.5 4.5L19 7.5"/>',

  x:
    '<circle class="ico-fill" cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.10" stroke="none"/>' +
    '<path d="M18 6 6 18M6 6l12 12"/>',

  alert:
    '<path class="ico-fill" d="M10.3 4.3a2 2 0 0 1 3.4 0l7.4 12.8A2 2 0 0 1 19.4 20H4.6a2 2 0 0 1-1.7-2.9l7.4-12.8Z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.4 12.8A2 2 0 0 1 19.4 20H4.6a2 2 0 0 1-1.7-2.9l7.4-12.8Z"/>' +
    '<path d="M12 9.2v4.3M12 16.8h.01"/>',

  info:
    '<circle class="ico-fill" cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="M12 11v5.2M12 8h.01"/>',

  copy:
    '<rect class="ico-fill" x="9" y="9" width="11.5" height="11.5" rx="2.2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<rect x="9" y="9" width="11.5" height="11.5" rx="2.2"/>' +
    '<path d="M15 9V5.7A2.2 2.2 0 0 0 12.8 3.5H5.7A2.2 2.2 0 0 0 3.5 5.7v7.1A2.2 2.2 0 0 0 5.7 15H9"/>',

  download:
    '<path class="ico-fill" d="M4 16.5h16v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M12 3.5v11.5"/>' +
    '<path d="m7.5 10.8 4.5 4.5 4.5-4.5"/>' +
    '<path d="M4 16.5v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',

  printer:
    '<rect class="ico-fill" x="3.5" y="9" width="17" height="8" rx="2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M7 9V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v5"/>' +
    '<path d="M7 17H5.5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H17"/>' +
    '<rect x="7" y="14" width="10" height="7" rx="1"/>' +
    '<path d="M17 12h.01"/>',

  refresh:
    '<circle class="ico-fill" cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.10" stroke="none"/>' +
    '<path d="M20 11a8 8 0 0 0-14.2-4.8L3.5 8.5"/>' +
    '<path d="M3.5 4.5v4h4"/>' +
    '<path d="M4 13a8 8 0 0 0 14.2 4.8l2.3-2.3"/>' +
    '<path d="M20.5 19.5v-4h-4"/>',

  logout:
    '<path class="ico-fill" d="M4 5.5A2 2 0 0 1 6 3.5h5v17H6a2 2 0 0 1-2-2v-13Z" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M10 3.5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h4"/>' +
    '<path d="m15.5 16.5 4.5-4.5-4.5-4.5"/>' +
    '<path d="M20 12H9.5"/>',

  login:
    '<path class="ico-fill" d="M13 3.5h5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-5v-17Z" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M14 3.5h4a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-4"/>' +
    '<path d="m10.5 16.5 4.5-4.5-4.5-4.5"/>' +
    '<path d="M15 12H4"/>',

  key:
    '<circle class="ico-fill" cx="8" cy="15.5" r="4.2" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<circle cx="8" cy="15.5" r="4.2"/>' +
    '<path d="m11.1 12.4 7.7-7.7a1 1 0 0 1 1.4 0l.8.8"/>' +
    '<path d="m16.2 7.3 2 2"/>',

  mail:
    '<rect class="ico-fill" x="3" y="5" width="18" height="14" rx="2.5" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<rect x="3" y="5" width="18" height="14" rx="2.5"/>' +
    '<path d="m4 7 7.1 5.1a1.5 1.5 0 0 0 1.8 0L20 7"/>',

  qr:
    '<rect class="ico-fill" x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect class="ico-fill" x="14" y="3.5" width="6.5" height="6.5" rx="1.2" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect class="ico-fill" x="3.5" y="14" width="6.5" height="6.5" rx="1.2" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2"/>' +
    '<rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2"/>' +
    '<rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2"/>' +
    '<path d="M14 14h2.5v2.5H14zM19.5 14h1M14 19.5h2.5M19.5 17.5v3h-1"/>',

  camera:
    '<path class="ico-fill" d="M3 8.5A2.2 2.2 0 0 1 5.2 6.3h2.1l1.4-2h6.6l1.4 2h2.1A2.2 2.2 0 0 1 21 8.5v9.3a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8V8.5Z" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M3 8.5A2.2 2.2 0 0 1 5.2 6.3h2.1l1.4-2h6.6l1.4 2h2.1A2.2 2.2 0 0 1 21 8.5v9.3a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8V8.5Z"/>' +
    '<circle cx="12" cy="13" r="3.4"/>',

  building:
    '<rect class="ico-fill" x="4.5" y="3.5" width="15" height="17" rx="2" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M4.5 20.5V5.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v15"/>' +
    '<path d="M2.5 20.5h19"/>' +
    '<path d="M9 7.5h1M14 7.5h1M9 11.5h1M14 11.5h1M10 20.5v-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v4"/>',

  list:
    '<rect class="ico-fill" x="3.5" y="5" width="17" height="14" rx="2" fill="currentColor" fill-opacity="0.09" stroke="none"/>' +
    '<path d="M8.5 6.5h11.5M8.5 12h11.5M8.5 17.5h11.5"/>' +
    '<path d="M4.2 6.5h.01M4.2 12h.01M4.2 17.5h.01"/>',

  grid:
    '<rect class="ico-fill" x="3.5" y="3.5" width="7" height="7" rx="1.6" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect class="ico-fill" x="13.5" y="13.5" width="7" height="7" rx="1.6" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/>' +
    '<rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/>' +
    '<rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/>' +
    '<rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',

  chevronLeft:
    '<path d="m14.8 6-6 6 6 6"/>',

  chevronRight:
    '<path d="m9.2 6 6 6-6 6"/>',

  sparkles:
    '<path class="ico-fill" d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/>' +
    '<path d="M18.5 15.5v3M17 17h3M5.5 4.5v2.5M4.25 5.75h2.5"/>',

  wifiOff:
    '<circle class="ico-fill" cx="12" cy="18.2" r="1.4" fill="currentColor" fill-opacity="0.22" stroke="none"/>' +
    '<path d="M3 3 21 21"/>' +
    '<path d="M8.5 16a5.2 5.2 0 0 1 7 0"/>' +
    '<path d="M5.2 12.6a9.6 9.6 0 0 1 5.1-2.4M15.8 10.6a9.6 9.6 0 0 1 3 2"/>' +
    '<path d="M2.5 9.1a14 14 0 0 1 4.4-2.5M10.9 5.8A14 14 0 0 1 21.5 9.1"/>' +
    '<circle cx="12" cy="18.5" r="1"/>',

  clipboard:
    '<rect class="ico-fill" x="5" y="5" width="14" height="16" rx="2.2" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>' +
    '<rect x="9" y="3" width="6" height="4" rx="1.2"/>' +
    '<path d="M9 12h6M9 16h4"/>',

  briefcase:
    '<rect class="ico-fill" x="3" y="7.5" width="18" height="12.5" rx="2.2" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<rect x="3" y="7.5" width="18" height="12.5" rx="2.2"/>' +
    '<path d="M8.5 7.5V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5v2"/>' +
    '<path d="M3 12.8h18"/>',

  heart:
    '<path class="ico-fill" d="M12 20.2S4 15.2 4 9.5A4.6 4.6 0 0 1 8.6 4.9c1.5 0 2.7.7 3.4 1.8.7-1.1 1.9-1.8 3.4-1.8A4.6 4.6 0 0 1 20 9.5c0 5.7-8 10.7-8 10.7Z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path d="M12 20.2S4 15.2 4 9.5A4.6 4.6 0 0 1 8.6 4.9c1.5 0 2.7.7 3.4 1.8.7-1.1 1.9-1.8 3.4-1.8A4.6 4.6 0 0 1 20 9.5c0 5.7-8 10.7-8 10.7Z"/>',

  sliders:
    '<circle class="ico-fill" cx="8.5" cy="7" r="2.2" fill="currentColor" fill-opacity="0.2" stroke="none"/>' +
    '<circle class="ico-fill" cx="15.5" cy="12" r="2.2" fill="currentColor" fill-opacity="0.2" stroke="none"/>' +
    '<circle class="ico-fill" cx="10.5" cy="17" r="2.2" fill="currentColor" fill-opacity="0.2" stroke="none"/>' +
    '<path d="M3.5 7h2.8M10.7 7h9.8M3.5 12h9.8M17.7 12h2.8M3.5 17h4.8M12.7 17h7.8"/>' +
    '<circle cx="8.5" cy="7" r="2.2"/>' +
    '<circle cx="15.5" cy="12" r="2.2"/>' +
    '<circle cx="10.5" cy="17" r="2.2"/>',

  history:
    '<circle class="ico-fill" cx="12.5" cy="12" r="8.2" fill="currentColor" fill-opacity="0.13" stroke="none"/>' +
    '<path d="M3.8 11.5a8.5 8.5 0 1 1 2.2 6.2"/>' +
    '<path d="M3.5 6.8v4.7h4.7"/>' +
    '<path d="M12.5 7.8v4.5l3 1.8"/>',

  send:
    '<path class="ico-fill" d="m20.5 3.5-6.6 17-2.9-6.6-6.6-2.9 16.1-7.5Z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path d="m20.5 3.5-6.6 17-2.9-6.6-6.6-2.9 16.1-7.5Z"/>' +
    '<path d="M20.5 3.5 11 13.9"/>',

  externalLink:
    '<rect class="ico-fill" x="4" y="6.5" width="13.5" height="13.5" rx="2.2" fill="currentColor" fill-opacity="0.13" stroke="none"/>' +
    '<path d="M14.5 4H20v5.5"/>' +
    '<path d="M11 13 20 4"/>' +
    '<path d="M17.5 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2h4.5"/>',

  helpCircle:
    '<circle class="ico-fill" cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="M9.4 9.3a2.7 2.7 0 0 1 5.1.9c0 1.8-2.5 2.2-2.5 3.6"/>' +
    '<path d="M12 17h.01"/>',

  checkCircle:
    '<circle class="ico-fill" cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="m8.6 12.2 2.3 2.3 4.6-4.8"/>',

  xCircle:
    '<circle class="ico-fill" cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<circle cx="12" cy="12" r="9"/>' +
    '<path d="m15 9-6 6M9 9l6 6"/>',

  arrowUp:
    '<path d="M12 19V5"/>' +
    '<path d="m6.5 10.5 5.5-5.5 5.5 5.5"/>',

  lock:
    '<rect class="ico-fill" x="4.5" y="10.5" width="15" height="10" rx="2.2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/>' +
    '<path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>' +
    '<circle cx="12" cy="15.5" r="1"/>',

  unlock:
    '<rect class="ico-fill" x="4.5" y="10.5" width="15" height="10" rx="2.2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/>' +
    '<path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/>' +
    '<circle cx="12" cy="15.5" r="1"/>',

  menu:
    '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',

  moreVertical:
    '<circle cx="12" cy="5.5" r="1.2" fill="currentColor"/>' +
    '<circle cx="12" cy="12" r="1.2" fill="currentColor"/>' +
    '<circle cx="12" cy="18.5" r="1.2" fill="currentColor"/>',

  share:
    '<circle class="ico-fill" cx="17.5" cy="5.5" r="2.6" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<circle class="ico-fill" cx="6.5" cy="12" r="2.6" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<circle class="ico-fill" cx="17.5" cy="18.5" r="2.6" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<circle cx="17.5" cy="5.5" r="2.6"/>' +
    '<circle cx="6.5" cy="12" r="2.6"/>' +
    '<circle cx="17.5" cy="18.5" r="2.6"/>' +
    '<path d="m8.8 10.6 6.4-3.7M8.8 13.4l6.4 3.7"/>',

  star:
    '<path class="ico-fill" d="m12 3.2 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3.2Z" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<path d="m12 3.2 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3.2Z"/>',

  tag:
    '<path class="ico-fill" d="M12.2 3.5H5.5a2 2 0 0 0-2 2v6.7a2 2 0 0 0 .6 1.4l6.8 6.8a2 2 0 0 0 2.8 0l6.7-6.7a2 2 0 0 0 0-2.8l-6.8-6.8a2 2 0 0 0-1.4-.6Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M12.2 3.5H5.5a2 2 0 0 0-2 2v6.7a2 2 0 0 0 .6 1.4l6.8 6.8a2 2 0 0 0 2.8 0l6.7-6.7a2 2 0 0 0 0-2.8l-6.8-6.8a2 2 0 0 0-1.4-.6Z"/>' +
    '<circle cx="8" cy="8" r="1"/>',

  layers:
    '<path class="ico-fill" d="M12 3.5 3 8l9 4.5L21 8l-9-4.5Z" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<path d="M12 3.5 3 8l9 4.5L21 8l-9-4.5Z"/>' +
    '<path d="m3 12.2 9 4.5 9-4.5"/>' +
    '<path d="m3 16.4 9 4.5 9-4.5"/>',

  checkSquare:
    '<rect class="ico-fill" x="3.5" y="3.5" width="17" height="17" rx="3" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/>' +
    '<path d="m8.3 12.3 2.5 2.5 5-5.2"/>',

  calendarPlus:
    '<rect class="ico-fill" x="3" y="4.5" width="18" height="5" rx="2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M8 2.5v4M16 2.5v4M3 9.5h18"/>' +
    '<path d="M21 12V7a2.5 2.5 0 0 0-2.5-2.5h-13A2.5 2.5 0 0 0 3 7v11.5A2.5 2.5 0 0 0 5.5 21H12"/>' +
    '<path d="M17.5 14.5v6M14.5 17.5h6"/>',

  userPlus:
    '<circle class="ico-fill" cx="9.5" cy="8" r="3.6" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<circle cx="9.5" cy="8" r="3.6"/>' +
    '<path d="M3 20a6.5 6.5 0 0 1 11.5-4.1"/>' +
    '<path d="M18 13v6M15 16h6"/>',

  userCheck:
    '<circle class="ico-fill" cx="9.5" cy="8" r="3.6" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<circle cx="9.5" cy="8" r="3.6"/>' +
    '<path d="M3 20a6.5 6.5 0 0 1 11-4.6"/>' +
    '<path d="m15.2 16.5 2 2 3.8-4"/>',

  userX:
    '<circle class="ico-fill" cx="9.5" cy="8" r="3.6" fill="currentColor" fill-opacity="0.16" stroke="none"/>' +
    '<circle cx="9.5" cy="8" r="3.6"/>' +
    '<path d="M3 20a6.5 6.5 0 0 1 11-4.6"/>' +
    '<path d="m16 14.5 4.5 4.5M20.5 14.5 16 19"/>',

  smartphone:
    '<rect class="ico-fill" x="6" y="2.8" width="12" height="18.4" rx="2.4" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<rect x="6" y="2.8" width="12" height="18.4" rx="2.4"/>' +
    '<path d="M11 17.8h2"/>',

  database:
    '<ellipse class="ico-fill" cx="12" cy="6" rx="7.5" ry="3" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<path class="ico-fill" d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" fill="currentColor" fill-opacity="0.10" stroke="none"/>' +
    '<ellipse cx="12" cy="6" rx="7.5" ry="3"/>' +
    '<path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/>' +
    '<path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>',

  // Useful supplementary UI icons for dropdowns, password visibility, and navigation
  chevronDown:
    '<path d="m6 9.2 6 6 6-6"/>',

  chevronUp:
    '<path d="m6 14.8 6-6 6 6"/>',

  arrowLeft:
    '<path d="M19 12H5"/>' +
    '<path d="m10.5 6.5-5.5 5.5 5.5 5.5"/>',

  arrowRight:
    '<path d="M5 12h14"/>' +
    '<path d="m13.5 6.5 5.5 5.5-5.5 5.5"/>',

  upload:
    '<path class="ico-fill" d="M4 16.5h16v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M12 15.5V4"/>' +
    '<path d="m7.5 8.2 4.5-4.5 4.5 4.5"/>' +
    '<path d="M4 16.5v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',

  eye:
    '<circle class="ico-fill" cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.18" stroke="none"/>' +
    '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5-9.5-6.5-9.5-6.5Z"/>' +
    '<circle cx="12" cy="12" r="3"/>',

  eyeOff:
    '<path d="M3 3 21 21"/>' +
    '<path d="M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8"/>' +
    '<path d="M6.8 6.8C4.3 8.5 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.8 0 3.4-.5 4.8-1.2"/>' +
    '<path d="M10.2 5.7c.6-.1 1.2-.2 1.8-.2 6 0 9.5 6.5 9.5 6.5a16.8 16.8 0 0 1-2.5 3.3"/>',

  wifi:
    '<circle class="ico-fill" cx="12" cy="18.2" r="1.4" fill="currentColor" fill-opacity="0.22" stroke="none"/>' +
    '<path d="M8.5 16a5.2 5.2 0 0 1 7 0"/>' +
    '<path d="M5.2 12.6a9.6 9.6 0 0 1 13.6 0"/>' +
    '<path d="M2.5 9.1a14 14 0 0 1 19 0"/>' +
    '<circle cx="12" cy="18.5" r="1"/>',

  fileText:
    '<path class="ico-fill" d="M6 3.5h8.2L18.5 7.8V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5Z" fill="currentColor" fill-opacity="0.14" stroke="none"/>' +
    '<path d="M14 3.5H6.5A2 2 0 0 0 4.5 5.5v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V9l-5.5-5.5Z"/>' +
    '<path d="M14 3.5V9h5.5"/>' +
    '<path d="M8.5 13h7M8.5 16.5h4.5"/>',

  calendarCheck:
    '<rect class="ico-fill" x="3" y="4.5" width="18" height="5" rx="2" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/>' +
    '<path d="M8 2.5v4M16 2.5v4M3 9.5h18"/>' +
    '<path d="m9 15 2 2 4-4"/>',

  inbox:
    '<path class="ico-fill" d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-4.5Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
    '<path d="M5.4 5.2A2 2 0 0 1 7.3 4h9.4a2 2 0 0 1 1.9 1.2l1.9 8.3V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-4.5l1.9-8.3Z"/>' +
    '<path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5"/>'
});

/**
 * Frozen list of all registered icon keys.
 */
export const ICON_NAMES = Object.freeze(Object.keys(ICONS));

/**
 * Return an inline Duotone SVG string for the requested icon key.
 * Falls back safely to `info` if an unregistered name is supplied.
 *
 * @param {string} name
 * @param {string} [className='wela-ico']
 * @returns {string}
 */
export function getIcon(name, className = 'wela-ico') {
  const safeClass = String(className || 'wela-ico').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'wela-ico';
  const body = Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : ICONS.info;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="${safeClass}" aria-hidden="true" focusable="false">${body}</svg>`;
}
