# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Multi-stage Dockerfile for the @portals/api service.
#
# Layers:
#   1. base    -- pnpm + Node LTS, no app code
#   2. deps    -- workspace install (cached on lockfile)
#   3. build   -- prisma generate + tsc to dist/
#   4. runner  -- minimal production image (no devDeps, no source)
#
# Build from the REPO ROOT, not this directory, so pnpm workspace files are
# in context:
#   docker build -f apps/api/Dockerfile -t portals-api .
# ---------------------------------------------------------------------------

ARG NODE_VERSION=20-alpine

############################## base ##############################
FROM node:${NODE_VERSION} AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
WORKDIR /app
# OpenSSL is required by Prisma's query engine on alpine.
RUN apk add --no-cache openssl libc6-compat tini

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
COPY packages/shared packages/shared
COPY apps/api apps/api
# Build shared first, then generate Prisma client + compile API.
RUN pnpm --filter @portals/shared build \
 && pnpm --filter @portals/api prisma:generate \
 && pnpm --filter @portals/api build

############################## runner ##############################
FROM node:${NODE_VERSION} AS runner
ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate \
 && apk add --no-cache openssl libc6-compat tini \
 && addgroup -S app && adduser -S app -G app
WORKDIR /app

# Bring over only what's needed to run.
COPY --from=build /app/pnpm-workspace.yaml /app/package.json /app/pnpm-lock.yaml* ./
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/prisma apps/api/prisma
# node_modules with prod-only resolution.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile

USER app
EXPOSE 4000
# tini reaps zombies and forwards SIGTERM so our graceful-shutdown path runs.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "apps/api/dist/apps/api/src/index.js"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/healthz || exit 1
