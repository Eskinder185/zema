# Troubleshooting

## For learners

| Symptom | Likely cause / fix |
| --- | --- |
| "Microphone blocked" | The browser or OS denied access. Click the lock icon in the address bar → allow microphone → reload. On phones also check *Settings → Privacy → Microphone* for the browser. |
| No microphone found / busy | Plug in or select another input in *Settings → Audio*; close apps that hold the microphone (video calls). |
| "Audio is not available in this browser" | The browser lacks Web Audio/AudioWorklet (some older or Linux/Windows WebKit builds). Use a current Chrome, Edge, Firefox or Safari. Practice without a microphone still works. |
| iPhone: nothing happens | iOS only starts audio after a tap. Tap *Start microphone* (not an automatic start); turn off silent mode for playback. |
| Readings jumpy / "not enough clear sound" | Move closer, reduce noise, avoid speaker playback while recording (use headphones: the app warns about leakage), sing/play a steady note. The app refuses to score when the sound is unclear — that is intended. |
| Everything late (Bluetooth) | Bluetooth adds 100–250 ms. Use wired headphones or run *Calibrate latency* in *Settings → Audio*. |
| "Your session has expired" | Sign in again; unsynced practice results are kept and sync afterwards. |
| An import is "failed" | Unsupported/corrupt file, too long, or the worker is down. Try WAV/MP3/M4A/OGG/FLAC under 50 MB and 15 minutes; the message names the cause; administrators see worker status. |
| App shows old version | Close all tabs of the app and reopen (service worker updates on next load) or *Settings → Offline use and storage → Clear*. |

## For developers

| Symptom | Fix |
| --- | --- |
| `pnpm db:local start` fails / API says database unreachable | The local cluster stops when the machine sleeps or reboots: `pnpm db:local start`; check `pnpm db:local status`. |
| `permission denied` / RLS errors in integration tests | The application role must not be a superuser or have BYPASSRLS. Use the role `pnpm db:local` creates; tests need `ZEMA_TEST_DATABASE_URL` on a scratch DB. |
| Alembic "Target database is not up to date" | `pnpm db:migrate` (head is **0005**). `alembic check` must report no drift after model changes — add a revision; never edit released ones. |
| 401 in the browser during development | The *development identity* is off unless `ZEMA_ENV` is development/test and `ZEMA_AUTH_DEV_ENABLED=true`; set an identity on the Account page. |
| 429 during local scripting | Rate limits apply (default 900 requests/min per principal/IP, stricter on uploads, AI, export). For tests set `ZEMA_RATE_LIMIT_ENABLED=false`; never in production. 20 failed logins in 5 minutes lock the source for the window. |
| 413 on a POST | Non-upload JSON bodies are limited to `ZEMA_MAX_JSON_BODY_KB` (default 1024). |
| Playwright: port 4273 already in use | A previous preview server is still running: find it (`Get-NetTCPConnection -LocalPort 4273`) and `Stop-Process -Id <pid>`. |
| Playwright Firefox/WebKit tests skipped | Set `ZEMA_BROWSER_MATRIX=1` and run `pnpm exec playwright install firefox webkit`. Windows WebKit has no Web Audio — only the graceful-failure test is meaningful there. |
| Playwright: microphone tests fail | Chromium-only: needs the Chrome channel (`pnpm exec playwright install chrome`). They use a fake capture device with a synthetic tone. |
| `pnpm audit` shows "content" advisories | False positives from a workspace folder named `content`; use `pnpm audit:deps`, which filters them and explains. |
| Python file edits via Windows shell break regexes | Use the editor tools or `sed`; shell heredocs mangle backslash escapes. |
| Vite shows blank page, CSP console error | In development no CSP is applied; in preview the CSP is real. A new third-party origin must be added in `apps/web/security-headers.mjs` (and only if justified). |

## For operators

| Symptom | First step |
| --- | --- |
| `/api/health/ready` returns 503 | Database unreachable or migrations not at head: `docker compose ... logs api migrate`. |
| Imports stay "queued" | Operations page shows *no-live-worker* or backlog: `docker compose ... ps worker`, logs; restart. |
| Users get 429 | Legitimate heavy use or abuse: check the Operations *auth-abuse* alert and logs by `request_id`; raise limits only deliberately (`ratelimit.py`). Behind a proxy set `ZEMA_TRUSTED_PROXY=true`, otherwise everyone shares the proxy's address. |
| CORS errors in the browser | `ZEMA_CORS_ORIGINS` must contain the exact web origin (scheme + host + port), no wildcard. |
| Media will not play | Signed link expired (reload), storage unreachable (Operations storage status), or `ZEMA_MEDIA_SIGNING_KEY` changed. |
| API refuses to start in production | By design: dev auth enabled, empty secrets, or wildcard CORS in staging/production. Read the startup error. |

Include the `X-Request-ID` value (response header / error body) when reporting a server problem; logs are keyed by it. Never paste
tokens, recordings or lyrics into bug reports.
