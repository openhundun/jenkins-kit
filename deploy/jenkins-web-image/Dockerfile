FROM --platform=$BUILDPLATFORM docker.io/oven/bun:alpine AS builder
WORKDIR /app
COPY source/jenkins-web/package.json package.json
COPY source/jenkins-web/tsconfig.json tsconfig.json
COPY source/jenkins-web/vite.config.ts vite.config.ts
RUN bun install
COPY source/jenkins-web/index.html index.html
COPY source/jenkins-web/src src
RUN bun run build

FROM docker.io/library/nginx:stable-alpine AS runtime
ENV TZ="Asia/Shanghai"
COPY --from=builder /app/dist /usr/share/nginx/html
COPY deploy/jenkins-web-image/entrypoint.sh /docker-entrypoint.d/30-default-config.sh
