/* global document */
// Applies stored theme/accessibility attributes before first paint (no flash). External so the CSP can forbid inline scripts.
try {
  var s = JSON.parse(localStorage.getItem('zema.preferences') || '{}').state || {};
  var r = document.documentElement;
  if (s.theme === 'light' || s.theme === 'dark') r.setAttribute('data-theme', s.theme);
  if (s.highContrast) r.setAttribute('data-contrast', 'high');
  if (s.reducedMotion) r.setAttribute('data-motion', 'reduced');
  if (s.largeText) r.setAttribute('data-text-size', 'large');
  if (s.language === 'am') r.setAttribute('lang', 'am');
} catch {
  /* storage unavailable: defaults apply */
}
