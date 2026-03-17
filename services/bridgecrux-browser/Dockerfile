FROM mcr.microsoft.com/playwright:v1.56.1-jammy

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY services ./services

RUN npm ci
RUN npm run build --workspace @bridgecrux/contracts
RUN npm run build --workspace @bridgecrux/service-browser

ENV NODE_ENV=production
ENV BRIDGECRUX_BROWSER_PORT=8080
ENV BRIDGECRUX_BROWSER_DRIVER=playwright

EXPOSE 8080

CMD ["node", "services/bridgecrux-browser/dist/index.js"]
