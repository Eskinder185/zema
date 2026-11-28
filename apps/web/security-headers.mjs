/**
 * Single source of truth for the web app's HTTP security headers.
 * Used by: the Vite build (emits `_headers` for Cloudflare Pages / Netlify), `vite preview`, and the nginx image
 * (`scripts/gen-web-headers.mjs`). See docs/SECURITY_ARCHITECTURE.md for the reasoning behind each directive.
 */
export function contentSecurityPolicy(apiOrigin = '') {
  const api = apiOrigin.trim();
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    // Radix UI injects <style> elements at runtime and React sets style attributes; scripts remain strictly 'self'.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'media-src': ["'self'", 'blob:', ...(api ? [api] : [])],
    // The API origin, plus loopback model servers the learner may configure for the optional local-AI helper.
    'connect-src': ["'self'", ...(api ? [api] : []), 'http://localhost:*', 'http://127.0.0.1:*'],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
}

export function securityHeaders(apiOrigin = '') {
  return {
    'Content-Security-Policy': contentSecurityPolicy(apiOrigin),
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

/** Cloudflare Pages / Netlify `_headers` file contents. */
export function headersFile(apiOrigin = '') {
  const lines = ['/*', ...Object.entries(securityHeaders(apiOrigin)).map(([k, v]) => `  ${k}: ${v}`)];
  lines.push('', '/assets/*', '  Cache-Control: public, max-age=31536000, immutable');
  lines.push('', '/sw.js', '  Cache-Control: no-cache', '', '/precache-manifest.json', '  Cache-Control: no-cache', '', '/manifest.webmanifest', '  Cache-Control: no-cache');
  return `${lines.join('\n')}\n`;
}
