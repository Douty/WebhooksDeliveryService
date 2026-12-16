# Build context is the repo root (see compose.yaml).

# ---------- build ----------
FROM node:24-alpine AS build
WORKDIR /src

COPY src/Webhooks.Web/package.json src/Webhooks.Web/package-lock.json ./
RUN npm ci

COPY src/Webhooks.Web/ ./
RUN npm run build

# ---------- runtime ----------
FROM nginxinc/nginx-unprivileged:alpine AS final
COPY src/Webhooks.Web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/webhooks-web/browser /usr/share/nginx/html

EXPOSE 8080
