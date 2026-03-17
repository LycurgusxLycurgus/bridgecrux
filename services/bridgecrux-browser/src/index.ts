import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { chromium } from "playwright";

import {
  API_KEY_HEADER,
  ContractError,
  REQUEST_ID_HEADER,
  fail,
  ok,
  type BrowserSnapshotRequest,
  type BrowserSnapshotResponse,
  type HealthResponse,
  validateBrowserSnapshotRequest
} from "@bridgecrux/contracts";

const VERSION = "0.2.0";

export type BrowserServiceConfig = {
  service: "bridgecrux-browser";
  port: number;
  apiKeys: string[];
  driver: "playwright" | "stub";
  allowedHosts: string[];
};

export function createBrowserService(config: BrowserServiceConfig) {
  return createServer(async (request, response) => {
    const startedAt = Date.now();
    const requestId = getRequestId(request);

    try {
      const result = await routeRequest(request, requestId, config);
      writeJson(response, result.status, result.body);
      log("info", config.service, requestId, request.method ?? "UNKNOWN", request.url ?? "", result.status, startedAt);
    } catch (error) {
      const handled = asHandledError(error);
      writeJson(response, handled.status, fail(requestId, handled.status, handled.code, handled.message, handled.details));
      log("error", config.service, requestId, request.method ?? "UNKNOWN", request.url ?? "", handled.status, startedAt, handled.code);
    }
  });
}

export function readBrowserServiceConfig(env: NodeJS.ProcessEnv): BrowserServiceConfig {
  const driver = (env.BRIDGECRUX_BROWSER_DRIVER ?? "playwright").trim();
  const portValue = env.BRIDGECRUX_BROWSER_PORT ?? env.PORT;
  if (driver !== "playwright" && driver !== "stub") {
    throw new Error(`Unsupported BRIDGECRUX_BROWSER_DRIVER value: ${driver}`);
  }

  return {
    service: "bridgecrux-browser",
    port: readInt(portValue, 8788, 1, 65535),
    apiKeys: readApiKeys(env.BRIDGECRUX_API_KEYS),
    driver,
    allowedHosts: readApiKeys(env.BRIDGECRUX_BROWSER_ALLOWED_HOSTS)
  };
}

async function routeRequest(
  request: IncomingMessage,
  requestId: string,
  config: BrowserServiceConfig
) {
  const method = request.method ?? "GET";
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;

  if (method === "GET" && path === "/health") {
    const health: HealthResponse = {
      service: config.service,
      version: VERSION,
      status: "ok",
      time: new Date().toISOString(),
      capabilities: { snapshot: config.driver === "playwright", driver: config.driver }
    };
    return { status: 200, body: ok(requestId, health) };
  }

  enforceApiKey(request, config.apiKeys);

  if (method === "POST" && path === "/v1/browser/snapshot-url") {
    const payload = validateBrowserSnapshotRequest(await readJsonBody(request));
    enforceAllowedHost(payload.url, config.allowedHosts);

    if (config.driver === "stub") {
      throw new ContractError(501, "BROWSER_DRIVER_UNAVAILABLE", "Switch BRIDGECRUX_BROWSER_DRIVER=playwright to enable snapshots.");
    }

    const body = await captureSnapshot(payload);
    return { status: 200, body: ok(requestId, body) };
  }

  throw new ContractError(404, "NOT_FOUND", "Route not found.");
}

async function captureSnapshot(payload: BrowserSnapshotRequest): Promise<BrowserSnapshotResponse> {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
  });

  try {
    const page = await browser.newPage();
    await page.goto(payload.url, { waitUntil: payload.waitUntil, timeout: payload.timeoutMs });
    const [finalUrl, title, html, text] = await Promise.all([
      page.url(),
      page.title(),
      page.content(),
      page.locator("body").innerText().catch(() => "")
    ]);

    const limitedHtml = payload.includeHtml ? html.slice(0, payload.maxBytes) : undefined;
    const limitedText = normalizeWhitespace(text).slice(0, payload.maxBytes);

    return {
      url: payload.url,
      finalUrl,
      title: title || null,
      ...(limitedHtml ? { html: limitedHtml } : {}),
      text: limitedText,
      capturedAt: new Date().toISOString(),
      driver: "playwright"
    };
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ContractError(504, "BROWSER_TIMEOUT", "Browser navigation timed out.");
    }
    throw new ContractError(502, "BROWSER_NAVIGATION_FAILED", "Browser snapshot failed.", {
      cause: error instanceof Error ? error.message : "unknown"
    });
  } finally {
    await browser.close();
  }
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ContractError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}

function enforceAllowedHost(rawUrl: string, allowedHosts: string[]) {
  if (allowedHosts.length === 0) {
    return;
  }
  const host = new URL(rawUrl).host;
  if (!allowedHosts.includes(host)) {
    throw new ContractError(403, "BROWSER_HOST_FORBIDDEN", "Requested host is not in BRIDGECRUX_BROWSER_ALLOWED_HOSTS.", {
      host
    });
  }
}

function enforceApiKey(request: IncomingMessage, apiKeys: string[]) {
  if (apiKeys.length === 0) {
    return;
  }
  const apiKey = request.headers[API_KEY_HEADER];
  const candidate = Array.isArray(apiKey) ? apiKey[0] : apiKey;
  if (!candidate || !apiKeys.includes(candidate)) {
    throw new ContractError(401, "UNAUTHORIZED", "Missing or invalid BridgeCrux API key.");
  }
}

function writeJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function getRequestId(request: IncomingMessage): string {
  const value = request.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && candidate.trim().length > 0 ? candidate : randomUUID();
}

function readApiKeys(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function readInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid numeric configuration value: ${raw}`);
  }
  return parsed;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function asHandledError(error: unknown) {
  if (error instanceof ContractError) {
    return error;
  }
  return new ContractError(500, "INTERNAL_ERROR", "Unexpected internal error.", {
    cause: error instanceof Error ? error.message : "unknown"
  });
}

function log(
  level: "info" | "error",
  service: string,
  requestId: string,
  method: string,
  path: string,
  status: number,
  startedAt: number,
  code?: string
) {
  console.log(
    JSON.stringify({
      level,
      service,
      requestId,
      method,
      path,
      status,
      durationMs: Date.now() - startedAt,
      ...(code ? { code } : {}),
      msg: "request_complete"
    })
  );
}

const directPath = process.argv[1] ? new URL(process.argv[1], "file:///").href : "";
const isDirectRun = import.meta.url === directPath;

if (isDirectRun) {
  const config = readBrowserServiceConfig(process.env);
  const server = createBrowserService(config);
  server.listen(config.port, () => {
    console.log(JSON.stringify({ level: "info", service: config.service, port: config.port, msg: "listening" }));
  });
}
