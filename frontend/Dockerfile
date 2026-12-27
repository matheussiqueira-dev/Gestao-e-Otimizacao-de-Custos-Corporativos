FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT_STANDALONE=1
# NEXT_PUBLIC_* values are inlined at build time.
ARG NEXT_PUBLIC_SUPERSET_EMBED_URL
ENV NEXT_PUBLIC_SUPERSET_EMBED_URL=$NEXT_PUBLIC_SUPERSET_EMBED_URL
# Static pages (the demo banner) are rendered at build time with this data source.
ARG COSTINTEL_DATA_SOURCE=api
ENV COSTINTEL_DATA_SOURCE=$COSTINTEL_DATA_SOURCE
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# The base image can lag behind Alpine's security fixes (e.g. BusyBox CVE-2026-124747).
RUN apk upgrade --no-cache
# The runtime only executes `node server.js`: drop the package managers bundled
# with the base image (their dependencies are the image's only HIGH CVEs).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null || exit 1
CMD ["node", "server.js"]
