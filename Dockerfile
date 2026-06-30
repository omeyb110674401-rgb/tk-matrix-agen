# ---- Build Stage ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
RUN npm run build

# ---- Run Stage ----
FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production

RUN apk add --no-cache --virtual .build-deps make g++ py3-pip \
    && apk add --no-cache ffmpeg python3 \
    && pip3 install --no-cache-dir edge-tts --break-system-packages \
    && npm i -g pm2

COPY package.json package-lock.json ecosystem.config.js ./
RUN npm ci --production && npm cache clean --force \
    && apk del .build-deps

COPY --from=build /app/dist/ ./dist/
COPY skills/ ./skills/
COPY config/ ./config/
COPY .env.example ./

EXPOSE 3099
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://localhost:3099/api/health || exit 1
CMD ["pm2-runtime", "start", "ecosystem.config.js"]
