FROM node:22-bookworm-slim

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && update-ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY services ./services

RUN npm ci
RUN npm run build --workspace @bridgecrux/contracts
RUN npm run build --workspace @bridgecrux/service-web

ENV NODE_ENV=production
ENV NODE_OPTIONS=--use-openssl-ca
ENV BRIDGECRUX_WEB_PORT=8080

EXPOSE 8080

CMD ["node", "services/bridgecrux-web/dist/index.js"]
