# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build

WORKDIR /app

RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates curl git \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

# Keep the two expensive, lock-pinned downloads in layers that only change when
# their inputs do. The later source copy does not overwrite their gitignored
# output directories.
COPY installables.lock ./
COPY tools/installables/ ./tools/installables/
COPY src/js/nickelmenu/features/additional-fonts/catalogue.js ./src/js/nickelmenu/features/additional-fonts/catalogue.js
RUN npm run setup:installables

COPY tools/kobopatch-wasm/setup.sh ./tools/kobopatch-wasm/setup.sh
RUN npm run setup:wasm

COPY . .

# Coolify supplies SOURCE_COMMIT when "Include Source Commit in Build" is
# enabled. It lets the generated footer link to the exact deployed revision
# even though .git is intentionally excluded from the image context.
ARG SOURCE_COMMIT=""
ARG SOURCE_TAG=""
RUN npm run build:wasm \
    && npm run build -- --gzip-only \
    && npm run validate:dist

RUN node scripts/nginx/prepare.mjs dist /app/nginx-build installables.lock

FROM nginx:1.30-alpine-slim AS runtime

ENV PORT=8888

COPY --from=build /app/dist /app/dist
COPY --from=build /app/nginx-build /app/nginx-build
COPY scripts/nginx/nginx.conf /etc/nginx/nginx.conf
COPY scripts/nginx/start.sh /app/start.sh

USER nginx

EXPOSE 8888

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1

ENTRYPOINT ["/bin/sh", "/app/start.sh"]
