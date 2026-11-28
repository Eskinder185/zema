# syntax=docker/dockerfile:1.7
# Static web image (non-root nginx). Build from the repo root:
#   docker build -f infrastructure/docker/web.Dockerfile --build-arg VITE_API_BASE_URL= -t zema-web .
# VITE_API_BASE_URL empty = same-origin API behind the reverse proxy (recommended). For a separately hosted API set
# its https origin; it is also added to the Content-Security-Policy.
FROM node:22-bookworm-slim AS build
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL CI=true
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages packages
COPY content content
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --filter @zema/web...
COPY apps/web apps/web
COPY scripts/gen-web-headers.mjs scripts/gen-web-headers.mjs
RUN pnpm --filter @zema/web build \
    && node scripts/gen-web-headers.mjs "$VITE_API_BASE_URL" > /app/security-headers.conf

FROM nginxinc/nginx-unprivileged:1.27-alpine AS web
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/security-headers.conf /etc/nginx/zema-security-headers.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
