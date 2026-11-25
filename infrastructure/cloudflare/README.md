# Cloudflare adapters

## Frontend — Cloudflare Pages (static only)

Pages serves the built SPA; it **cannot** run the Python API or worker.

| Setting | Value |
| --- | --- |
| Build command | `corepack enable && pnpm install --frozen-lockfile && pnpm build` |
| Output directory | `apps/web/dist` |
| Node version | `22` (`NODE_VERSION=22`) |
| Build env | `VITE_API_BASE_URL=https://api.<your-domain>` |

`apps/web/public/_redirects` provides SPA fallback; `_headers` sets security
headers including `Permissions-Policy: microphone=(self)`. Microphone capture
requires HTTPS, which Pages provides.

`wrangler.toml` in this folder is a template for `wrangler pages deploy`;
deployment is never automatic and needs explicit authorisation (DEPLOYMENT.md).

## Media — Cloudflare R2

R2 is S3-compatible. Configure the API/worker with:

```
ZEMA_STORAGE_BACKEND=s3
ZEMA_S3_BUCKET=zema-media-<env>
ZEMA_S3_ENDPOINT_URL=https://<account-id>.r2.cloudflarestorage.com
ZEMA_S3_REGION=auto
ZEMA_S3_ACCESS_KEY_ID=<from secret manager>
ZEMA_S3_SECRET_ACCESS_KEY=<from secret manager>
```

and install the optional extra: `uv sync --extra s3` (adds boto3). Buckets stay
private; the API issues short-lived presigned URLs. **Status: adapter
implemented, not yet exercised against a real R2 bucket** (see CHECKPOINT.md).
