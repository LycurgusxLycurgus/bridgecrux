# BridgeCrux

BridgeCrux phase 1 is a small capability-infrastructure monorepo. It ships two callable services and two packages that are already justified by the current use case:

- `services/bridgecrux-web`: health and fetch routes
- `services/bridgecrux-browser`: health and browser snapshot contract
- `packages/contracts`: shared request/response contracts and validators
- `packages/remote-client`: typed client for downstream cruxes

It does not ship assistant logic, persistence, empty placeholder packages, or a fake browser runtime.

## Workspace map

```text
/
|-- agents/
|   |-- canon.md
|   `-- plan.md
|-- packages/
|   |-- contracts/
|   `-- remote-client/
`-- services/
    |-- bridgecrux-browser/
    `-- bridgecrux-web/
```

## Commands

```bash
npm install
npm run install:browser-runtime
npm run build
npm test
```

For local development:

```bash
npm run dev:web
npm run dev:browser
```

## Environment

BridgeCrux reads environment variables directly from the process. `.env.example` is documentation only.

- `BRIDGECRUX_API_KEYS`: comma-separated API keys for non-health routes
- `BRIDGECRUX_WEB_PORT`: web service port, default `8787`
- `BRIDGECRUX_WEB_FETCH_TIMEOUT_MS`: default fetch timeout, default `10000`
- `BRIDGECRUX_TAVILY_API_KEY`: Tavily Search API key for `POST /v1/search`
- `BRIDGECRUX_TAVILY_BASE_URL`: Tavily Search endpoint override for testing
- `BRIDGECRUX_BROWSER_PORT`: browser service port, default `8788`
- `BRIDGECRUX_BROWSER_DRIVER`: browser driver mode, default `playwright`
- `BRIDGECRUX_BROWSER_ALLOWED_HOSTS`: optional comma-separated host allowlist for browser navigation

## Current HTTP surface

### Web service

- `GET /health`
- `POST /v1/fetch`
- `POST /v1/search`

### Browser service

- `GET /health`
- `POST /v1/browser/snapshot-url`

## Typed client

```ts
import { createBridgeCruxClient } from "@bridgecrux/remote-client";

const client = createBridgeCruxClient({
  apiKey: "dev-bridgecrux-key",
  webBaseUrl: "http://127.0.0.1:8787",
  browserBaseUrl: "http://127.0.0.1:8788"
});

const page = await client.web.fetchPage({ url: "https://example.com" });
```

## Deploy

Default test platform: Cloud Run.

Why:

- Google still documents Cloud Run free usage for low-volume testing
- Cloud Run is a clean fit for stateless HTTP services
- Google documents browser and OS automation workloads on Cloud Run

Build locally first:

```bash
npm install
npm run install:browser-runtime
npm run build
npm test
```

Dockerfiles:

- [services/bridgecrux-web/Dockerfile](C:/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/services/bridgecrux-web/Dockerfile)
- [services/bridgecrux-browser/Dockerfile](C:/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/services/bridgecrux-browser/Dockerfile)

Full Windows PowerShell operator runbook:

- [agents/manual_operator_steps.txt](C:/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/agents/manual_operator_steps.txt)

Standalone crux consumer guide:

- [agents/crux_consumer_guide.md](C:/Users/Baham/Documents/pre-nexuz/memecorp&starfish/bridgeclaw-test/bridgecrux/agents/crux_consumer_guide.md)

## PowerShell Smoke Test

Prefer `Invoke-RestMethod` on Windows PowerShell. `curl` is aliased to `Invoke-WebRequest` and its `-H` flags do not behave like Unix curl.

```powershell
$headers = @{
  "content-type" = "application/json"
  "x-bridgecrux-key" = $env:BRIDGECRUX_SHARED_KEY
}

Invoke-RestMethod -Uri "$env:BRIDGECRUX_WEB_BASE_URL/health"

$body = @{
  query = "openai api docs"
  limit = 3
} | ConvertTo-Json

Invoke-RestMethod -Method POST -Uri "$env:BRIDGECRUX_WEB_BASE_URL/v1/search" -Headers $headers -Body $body
```
