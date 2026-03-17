import { randomUUID } from "node:crypto";
import { setDefaultResultOrder } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import {
  API_KEY_HEADER,
  ContractError,
  REQUEST_ID_HEADER,
  fail,
  ok,
  type FetchRequest,
  type FetchResponse,
  type HealthResponse,
  type SearchRequest,
  type SearchResponse,
  validateFetchRequest,
  validateSearchRequest
} from "@bridgecrux/contracts";

const VERSION = "0.2.0";
const DEFAULT_TAVILY_BASE_URL = "https://api.tavily.com/search";

// Cloud-run-like container runtimes can prefer AAAA answers even when IPv6 egress is unavailable.
setDefaultResultOrder("ipv4first");

export type WebServiceConfig = {
  service: "bridgecrux-web";
  port: number;
  apiKeys: string[];
  fetchTimeoutMs: number;
  tavilyApiKey: string | undefined;
  tavilyBaseUrl: string;
  fetchImpl?: typeof fetch | undefined;
};

export function createWebService(config: WebServiceConfig) {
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

export function readWebServiceConfig(env: NodeJS.ProcessEnv): WebServiceConfig {
  const portValue = env.BRIDGECRUX_WEB_PORT ?? env.PORT;
  return {
    service: "bridgecrux-web",
    port: readInt(portValue, 8787, 1, 65535),
    apiKeys: readApiKeys(env.BRIDGECRUX_API_KEYS),
    fetchTimeoutMs: readInt(env.BRIDGECRUX_WEB_FETCH_TIMEOUT_MS, 10000, 1000, 30000),
    tavilyApiKey: env.BRIDGECRUX_TAVILY_API_KEY?.trim() || undefined,
    tavilyBaseUrl: env.BRIDGECRUX_TAVILY_BASE_URL?.trim() || DEFAULT_TAVILY_BASE_URL
  };
}

async function routeRequest(
  request: IncomingMessage,
  requestId: string,
  config: WebServiceConfig
) {
  const method = request.method ?? "GET";
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;

  if (method === "GET" && path === "/health") {
    const health: HealthResponse = {
      service: config.service,
      version: VERSION,
      status: "ok",
      time: new Date().toISOString(),
      capabilities: { fetch: true, search: Boolean(config.tavilyApiKey), searchProvider: "tavily" }
    };
    return { status: 200, body: ok(requestId, health) };
  }

  enforceApiKey(request, config.apiKeys);

  if (method === "POST" && path === "/v1/fetch") {
    const payload = validateFetchRequest(await readJsonBody(request));
    const body = await fetchPage(payload, config.fetchTimeoutMs, config.fetchImpl);
    return { status: 200, body: ok(requestId, body) };
  }

  if (method === "POST" && path === "/v1/search") {
    const payload = validateSearchRequest(await readJsonBody(request));
    const body = await searchWeb(payload, config, requestId);
    return { status: 200, body: ok(requestId, body) };
  }

  throw new ContractError(404, "NOT_FOUND", "Route not found.");
}

async function fetchPage(
  payload: FetchRequest,
  defaultTimeoutMs: number,
  fetchImpl?: typeof fetch
): Promise<FetchResponse> {
  try {
    const response = fetchImpl
      ? await fetchWithFetchApi(payload, defaultTimeoutMs, fetchImpl)
      : await fetchWithNodeTransport(payload, defaultTimeoutMs);
    const limited = response.body.slice(0, payload.maxBytes);
    const title = extractTitle(limited);
    const text = normalizeWhitespace(stripHtml(limited));
    const content = payload.format === "html" ? limited : text;

    return {
      url: payload.url,
      finalUrl: response.finalUrl,
      status: response.status,
      contentType: response.contentType,
      title,
      content,
      excerpt: content.slice(0, 280),
      fetchedAt: new Date().toISOString(),
      mode: payload.format
    };
  } catch (error) {
    if (isAbortLike(error)) {
      throw new ContractError(504, "UPSTREAM_TIMEOUT", "Upstream fetch timed out.");
    }
    throw new ContractError(502, "UPSTREAM_FETCH_FAILED", "Failed to fetch upstream content.", {
      cause: describeUnknownError(error)
    });
  }
}

async function fetchWithFetchApi(
  payload: FetchRequest,
  defaultTimeoutMs: number,
  fetchImpl: typeof fetch
): Promise<{ finalUrl: string; status: number; contentType: string; body: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), payload.timeoutMs || defaultTimeoutMs);

  try {
    const response = await fetchImpl(payload.url, {
      signal: controller.signal,
      headers: { "user-agent": "bridgecrux-web/0.2.0" }
    });
    return {
      finalUrl: response.url,
      status: response.status,
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
      body: await response.text()
    };
  } finally {
    clearTimeout(timeout);
  }
}

function fetchWithNodeTransport(
  payload: FetchRequest,
  defaultTimeoutMs: number
): Promise<{ finalUrl: string; status: number; contentType: string; body: string }> {
  return requestText(payload.url, payload.timeoutMs || defaultTimeoutMs, 5);
}

function requestText(
  rawUrl: string,
  timeoutMs: number,
  redirectsRemaining: number
): Promise<{ finalUrl: string; status: number; contentType: string; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(rawUrl);
    const requestImpl = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = requestImpl(
      url,
      {
        method: "GET",
        headers: {
          "user-agent": "bridgecrux-web/0.2.0",
          "accept-encoding": "identity"
        }
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location;

        if ([301, 302, 303, 307, 308].includes(status) && location) {
          response.resume();
          if (redirectsRemaining <= 0) {
            reject(new Error("too many redirects"));
            return;
          }
          const nextUrl = new URL(location, url).toString();
          void requestText(nextUrl, timeoutMs, redirectsRemaining - 1).then(resolve, reject);
          return;
        }

        const chunks: Buffer[] = [];
        response.on("data", (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        response.on("end", () => {
          resolve({
            finalUrl: url.toString(),
            status,
            contentType: typeof response.headers["content-type"] === "string"
              ? response.headers["content-type"]
              : "application/octet-stream",
            body: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );

    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error("request timeout"));
    });
    request.on("error", reject);
    request.end();
  });
}

async function searchWeb(
  payload: SearchRequest,
  config: WebServiceConfig,
  requestId: string
): Promise<SearchResponse> {
  if (!config.tavilyApiKey) {
    throw new ContractError(503, "SEARCH_PROVIDER_UNCONFIGURED", "Set BRIDGECRUX_TAVILY_API_KEY to enable search.");
  }

  const fetcher = config.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.fetchTimeoutMs);
  const body = {
    query: payload.query,
    max_results: payload.limit,
    search_depth: "basic",
    topic: payload.freshness === "day" || payload.freshness === "week" ? "news" : "general",
    ...(payload.freshness !== "all" ? { time_range: payload.freshness } : {})
  };

  try {
    const response = await fetcher(config.tavilyBaseUrl, {
      method: "POST",
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${config.tavilyApiKey}`,
        "x-request-id": requestId
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const body = (await response.text()).slice(0, 400);
      throw new ContractError(502, "SEARCH_PROVIDER_ERROR", "Tavily Search returned a non-success response.", {
        status: response.status,
        body
      });
    }

    const raw = (await response.json()) as TavilySearchPayload;
    const results = (raw.results ?? [])
      .map((item) => {
        if (!item.title || !item.url) {
          return null;
        }
        return {
          title: item.title,
          url: item.url,
          snippet: normalizeWhitespace(item.content ?? "")
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      provider: "tavily",
      query: payload.query,
      results,
      searchedAt: new Date().toISOString()
    };
  } catch (error) {
    if (error instanceof ContractError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ContractError(504, "SEARCH_PROVIDER_TIMEOUT", "Tavily Search timed out.");
    }
    throw new ContractError(502, "SEARCH_PROVIDER_FAILED", "Failed to query Tavily Search.", {
      cause: error instanceof Error ? error.message : "unknown"
    });
  } finally {
    clearTimeout(timeout);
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

function extractTitle(value: string): string | null {
  const match = value.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = match?.[1];
  return title ? normalizeWhitespace(stripHtml(title)) : null;
}

function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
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

function isAbortLike(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.message.toLowerCase().includes("timeout"))
  );
}

function describeUnknownError(error: unknown): string {
  if (error instanceof Error) {
    const parts = [error.name, error.message];
    if ("code" in error && typeof error.code === "string") {
      parts.push(error.code);
    }
    return parts.filter(Boolean).join(": ");
  }
  return "unknown";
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

type TavilySearchPayload = {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
  }>;
};

const directPath = process.argv[1] ? new URL(process.argv[1], "file:///").href : "";
const isDirectRun = import.meta.url === directPath;

if (isDirectRun) {
  const config = readWebServiceConfig(process.env);
  const server = createWebService(config);
  server.listen(config.port, () => {
    console.log(JSON.stringify({ level: "info", service: config.service, port: config.port, msg: "listening" }));
  });
}
