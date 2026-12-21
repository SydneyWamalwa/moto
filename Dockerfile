FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY . .
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
# (the desktop app bundles its own ffmpeg; this image installs ffmpeg below, so drop the bundled copy)
RUN npm ci && npm run build && npm prune --omit=dev \
 && rm -rf node_modules/ffmpeg-static node_modules/@ffprobe-installer

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app /app
ENV PORT=11470 CACHE_DIR=/data/cache NODE_ENV=production
VOLUME /data
EXPOSE 11470
CMD ["node", "apps/server/dist/index.js"]
