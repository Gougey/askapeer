# Build context: repo root (npm workspaces monorepo).
# Deployed to Fly as askapeer-web. Uses Next.js standalone output.
FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
# Every workspace in the lockfile must have its manifest present for `npm ci` to resolve,
# including ones the web app depends on.
COPY packages/design-tokens/package.json packages/design-tokens/package.json
RUN npm ci
# The tokens are imported by the web build (manifest colours, theme-color), so the package
# itself has to be in the image, not just its manifest.
COPY packages/design-tokens packages/design-tokens
COPY apps/web apps/web
# The release notes page is built from the changelog (next.config.mjs).
COPY docs/CHANGELOG.md docs/CHANGELOG.md
RUN npm run build -w apps/web

FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Stamped by the deploy workflow, so the running app can say exactly what it is running.
ARG GIT_SHA=local
ARG BUILD_DATE=
ENV GIT_SHA=$GIT_SHA BUILD_DATE=$BUILD_DATE
# Next standalone output (monorepo-aware: server at apps/web/server.js).
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
# Static assets (brand logos, self-hosted fonts) — standalone does NOT include public/.
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
