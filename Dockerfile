FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY . .
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
RUN npm ci && npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app /app
ENV PORT=11470 CACHE_DIR=/data/cache NODE_ENV=production
VOLUME /data
EXPOSE 11470
CMD ["node", "apps/server/dist/index.js"]
