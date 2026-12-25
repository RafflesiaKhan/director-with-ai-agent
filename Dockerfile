FROM oven/bun:1.2.18 AS bun
FROM node:22-bookworm-slim AS base
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV NEXT_TELEMETRY_DISABLED=1 OPENCUT_LOCAL=1 NEXT_PUBLIC_OPENCUT_LOCAL=1
WORKDIR /app

FROM base AS build
COPY apps/classic/package.json apps/classic/bun.lock apps/classic/bunfig.toml ./
RUN bun install --frozen-lockfile
COPY apps/classic/ ./
RUN bun run build && rm -rf .next/cache

FROM base AS runtime
ENV NODE_ENV=production HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium \
    PUPPETEER_SKIP_DOWNLOAD=true PATH="/opt/yt/bin:${PATH}"
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates chromium ffmpeg fonts-inter fonts-noto-core fonts-noto-color-emoji python3-venv \
    && python3 -m venv /opt/yt \
    && pip install --no-cache-dir 'yt-dlp[default]==2026.03.17' \
    && echo '--js-runtimes node' > /etc/yt-dlp.conf \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir /workspace && chown node:node /workspace /app
USER node
RUN npx --yes hyperframes@0.10.2 --version
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/src/hyperframes/skills ./src/hyperframes/skills
COPY --from=build /app/src/hyperframes/overlay-blocks ./src/hyperframes/overlay-blocks
COPY --from=build /app/src/style-library/styles ./src/style-library/styles
COPY --from=build /app/src/openfilm-library/pages ./src/openfilm-library/pages
COPY --from=build --chown=node:node /app/.next ./.next
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
