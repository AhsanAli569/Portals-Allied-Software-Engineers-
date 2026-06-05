# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Multi-stage Dockerfile for the @portals/web (Next.js 14) app.
#
# Layers:
#   1. base    -- pnpm + Node LTS
#   2. deps    -- pnpm workspace install (cached on lockfile)
#   3. build   -- shared package build + next build (standalone output)
#   4. runner  -- minimal runtime: server.js + static + public
#
# Build from the REPO ROOT:
#   docker build -f apps/web/Dockerfile -t portals-web .
#
# At runtime, `NEXT_PUBLIC_API_URL` must point at the API service (including
# the /api/v1 prefix — e.g. https://api.example.com/api/v1). Note
# that NEXT_PUBLIC_* values are baked at build time, so set them as build args
# if they differ between environments.
# ---------------------------------------------------------------------------

ARG NODE_VERSION=20-alpine

############################## base ##############################
FROM node:${NODE_VERSION} AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate \
 && apk add --no-cache libc6-compat tini
WORKDIR /app

############################## deps ##############################
FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

############################## build ##############################
FROM deps AS build
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_TELEMETRY_DISABLED=1

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @portals/shared build \
 && pnpm --filter @portals/web build

############################## runner ##############################
FROM node:${NODE_VERSION} AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN apk add --no-cache libc6-compat tini \
 && addgroup -S app && adduser -S app -G app
WORKDIR /app

# next.config.mjs has `output: "standalone"`, so Next emits a self-contained
# server bundle under apps/web/.next/standalone — copy it verbatim along with
# the static assets and public/ directory.
COPY --from=build /app/apps/web/public ./apps/web/public
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static

USER app
EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "apps/web/server.js"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null 2>&1 || exit 1
