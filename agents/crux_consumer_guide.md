# BridgeCrux Consumer Guide For Cruxes

This document is the single-source guide for any crux that needs to call BridgeCrux services.

## What BridgeCrux Is

BridgeCrux is a small HTTP service layer that exposes reusable capabilities for cruxes.

Current capabilities:
- `bridgecrux-web`: search and fast page fetch
- `bridgecrux-browser`: real browser page snapshot

Future BridgeCrux services should follow the same calling pattern described here:
- JSON over HTTP
- `x-bridgecrux-key` for non-health routes
- standard success and error envelopes
- request and response ids for traceability

## Current Test Deployment

Use these base URLs unless your operator gives you different ones:

- Web base URL: `https://bridgecrux-web-qsyr7qt6bq-uc.a.run.app`
- Browser base URL: `https://bridgecrux-browser-qsyr7qt6bq-uc.a.run.app`

You also need one shared API key value.
That key must be sent in the `x-bridgecrux-key` header on all non-health routes.

## Global Calling Rules

### 1. Authentication

- `GET /health` does not require an API key.
- All other routes require:
  - header: `x-bridgecrux-key: <shared key>`

### 2. Correlation

You should send your own request id on every call:

- header: `x-request-id: <your-generated-uuid>`

If you do not send one, the service will generate one.

### 3. Content Type

For POST routes send:

- header: `content-type: application/json`
- body: JSON object

### 4. Response Envelope

Every BridgeCrux route returns one of these shapes.

Success:

```json
{
  "ok": true,
  "requestId": "uuid",
  "data": {}
}
```

Error:

```json
{
  "ok": false,
  "error": {
    "status": 502,
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "requestId": "uuid",
    "details": {}
  }
}
```

### 5. Error Handling

Do not parse only HTTP status.
Always parse the JSON envelope too.

Minimum crux error handling rule:
- if `ok !== true`, treat the call as failed
- log `error.code`
- log `error.requestId`
- preserve `error.details` for debugging

## Which Capability To Use

Use `bridgecrux-web` when:
- you need search results
- you need fast fetch of plain page text or raw HTML
- the page does not require a real browser for execution

Use `bridgecrux-browser` when:
- the page depends on JavaScript
- you need the browser-resolved title, final URL, or rendered text
- `web fetch` was insufficient

Default rule:
- try `web search` first for discovery
- use `web fetch` for cheap retrieval
- escalate to `browser snapshot` only when browser behavior is required

## Service Contracts

## Web Service

Base URL:
- `https://bridgecrux-web-qsyr7qt6bq-uc.a.run.app`

### Health

Route:
- `GET /health`

Purpose:
- verify service availability and capabilities

Example response shape:

```json
{
  "ok": true,
  "requestId": "uuid",
  "data": {
    "service": "bridgecrux-web",
    "version": "0.2.0",
    "status": "ok",
    "time": "2026-03-17T00:00:00.000Z",
    "capabilities": {
      "fetch": true,
      "search": true,
      "searchProvider": "tavily"
    }
  }
}
```

### Search

Route:
- `POST /v1/search`

Request body:

```json
{
  "query": "openai api docs",
  "limit": 3,
  "freshness": "all"
}
```

Request fields:
- `query`: string, required
- `limit`: integer, optional, default `5`, min `1`, max `10`
- `freshness`: optional, one of `day`, `week`, `month`, `year`, `all`, default `all`

Success data shape:

```json
{
  "provider": "tavily",
  "query": "openai api docs",
  "results": [
    {
      "title": "OpenAI API",
      "url": "https://...",
      "snippet": "..."
    }
  ],
  "searchedAt": "2026-03-17T00:00:00.000Z"
}
```

### Fetch

Route:
- `POST /v1/fetch`

Request body:

```json
{
  "url": "https://example.com",
  "format": "text",
  "timeoutMs": 10000,
  "maxBytes": 200000
}
```

Request fields:
- `url`: required, must be `http` or `https`
- `format`: optional, `text` or `html`, default `text`
- `timeoutMs`: optional, default `10000`, min `1000`, max `30000`
- `maxBytes`: optional, default `200000`, min `1024`, max `1000000`

Success data shape:

```json
{
  "url": "https://example.com/",
  "finalUrl": "https://example.com/",
  "status": 200,
  "contentType": "text/html",
  "title": "Example Domain",
  "content": "Example Domain ...",
  "excerpt": "Example Domain ...",
  "fetchedAt": "2026-03-17T00:00:00.000Z",
  "mode": "text"
}
```

## Browser Service

Base URL:
- `https://bridgecrux-browser-qsyr7qt6bq-uc.a.run.app`

### Health

Route:
- `GET /health`

Purpose:
- verify browser service availability and driver state

### Snapshot URL

Route:
- `POST /v1/browser/snapshot-url`

Request body:

```json
{
  "url": "https://example.com",
  "timeoutMs": 15000,
  "waitUntil": "load",
  "includeHtml": false,
  "maxBytes": 250000
}
```

Request fields:
- `url`: required, must be `http` or `https`
- `timeoutMs`: optional, default `15000`, min `1000`, max `60000`
- `waitUntil`: optional, one of `load`, `domcontentloaded`, `networkidle`, default `load`
- `includeHtml`: optional, default `false`
- `maxBytes`: optional, default `250000`, min `1024`, max `2000000`

Success data shape:

```json
{
  "url": "https://example.com/",
  "finalUrl": "https://example.com/",
  "title": "Example Domain",
  "text": "Example Domain ...",
  "capturedAt": "2026-03-17T00:00:00.000Z",
  "driver": "playwright"
}
```

If `includeHtml` is `true`, the response may also include:
- `html`

## Minimal Raw HTTP Examples

### Health

```http
GET /health HTTP/1.1
Host: bridgecrux-web-qsyr7qt6bq-uc.a.run.app
```

### Search

```http
POST /v1/search HTTP/1.1
Host: bridgecrux-web-qsyr7qt6bq-uc.a.run.app
Content-Type: application/json
x-bridgecrux-key: <shared key>
x-request-id: <uuid>

{"query":"openai api docs","limit":3}
```

### Fetch

```http
POST /v1/fetch HTTP/1.1
Host: bridgecrux-web-qsyr7qt6bq-uc.a.run.app
Content-Type: application/json
x-bridgecrux-key: <shared key>
x-request-id: <uuid>

{"url":"https://example.com","format":"text"}
```

### Browser Snapshot

```http
POST /v1/browser/snapshot-url HTTP/1.1
Host: bridgecrux-browser-qsyr7qt6bq-uc.a.run.app
Content-Type: application/json
x-bridgecrux-key: <shared key>
x-request-id: <uuid>

{"url":"https://example.com","includeHtml":true}
```

## Minimal JavaScript Client Example

Use raw `fetch` if you do not have the BridgeCrux client package.

```ts
const apiKey = process.env.BRIDGECRUX_API_KEY!;
const requestId = crypto.randomUUID();

const response = await fetch("https://bridgecrux-web-qsyr7qt6bq-uc.a.run.app/v1/search", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-bridgecrux-key": apiKey,
    "x-request-id": requestId
  },
  body: JSON.stringify({
    query: "openai api docs",
    limit: 3
  })
});

const envelope = await response.json();

if (!response.ok || !envelope.ok) {
  throw new Error(JSON.stringify(envelope));
}

console.log(envelope.data.results);
```

## Recommended Crux Adapter Shape

Every crux should wrap BridgeCrux behind its own tiny adapter with these methods:
- `healthWeb()`
- `searchWeb(query, options)`
- `fetchPage(url, options)`
- `snapshotUrl(url, options)`

Adapter rules:
- always set `x-request-id`
- always parse the envelope
- always preserve remote `requestId` in logs
- retry only on transport errors or `5xx`
- do not retry `400`, `401`, `404`, or other contract failures blindly

## Retry Guidance

Safe default:
- first attempt immediately
- one retry on transport failure or `502/503/504`
- no retry on `400` or `401`

Escalation rule:
- if `web fetch` fails on a page that likely needs JavaScript, call `browser snapshot`

## Future BridgeCrux Services

Assume future BridgeCrux services will keep these invariants:
- same auth header: `x-bridgecrux-key`
- same request id header: `x-request-id`
- same JSON envelope shape
- same health-route pattern
- route names that reflect capability directly

That means your crux integration should separate:
- service base URLs
- API key
- envelope parsing
- capability-specific request bodies

## What A Crux Must Store

At minimum, every crux using BridgeCrux needs:
- `BRIDGECRUX_API_KEY`
- `BRIDGECRUX_WEB_BASE_URL`
- `BRIDGECRUX_BROWSER_BASE_URL`

Recommended:
- log every remote `requestId`
- expose a local debug mode that prints full error envelopes

## First Calls To Try

If you are integrating a new crux, test in this order:
1. `GET /health` on web
2. `POST /v1/search` on web
3. `POST /v1/fetch` on web
4. `POST /v1/browser/snapshot-url` on browser

If those four work, the crux is correctly wired to the current BridgeCrux deployment.
