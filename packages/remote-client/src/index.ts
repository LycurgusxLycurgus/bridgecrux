import { randomUUID } from "node:crypto";

import {
  API_KEY_HEADER,
  type BrowserSnapshotRequest,
  type BrowserSnapshotResponse,
  type FetchRequest,
  type FetchResponse,
  type HealthResponse,
  type ResponseEnvelope,
  type SearchRequest,
  type SearchResponse
} from "@bridgecrux/contracts";

type ClientOptions = {
  baseUrl: string;
  apiKey?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
};

type BridgeCruxClientOptions = {
  webBaseUrl: string;
  browserBaseUrl: string;
  apiKey?: string | undefined;
  fetchImpl?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
};

export class BridgeCruxRemoteError extends Error {
  status: number;
  code: string;
  requestId: string;
  details: Record<string, unknown> | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "BridgeCruxRemoteError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

export function createWebClient(options: ClientOptions) {
  return {
    health: () => request<HealthResponse>(options, "GET", "/health"),
    fetchPage: (payload: FetchRequest) => request<FetchResponse>(options, "POST", "/v1/fetch", payload),
    search: (payload: SearchRequest) => request<SearchResponse>(options, "POST", "/v1/search", payload)
  };
}

export function createBrowserClient(options: ClientOptions) {
  return {
    health: () => request<HealthResponse>(options, "GET", "/health"),
    snapshotUrl: (payload: BrowserSnapshotRequest) =>
      request<BrowserSnapshotResponse>(options, "POST", "/v1/browser/snapshot-url", payload)
  };
}

export function createBridgeCruxClient(options: BridgeCruxClientOptions) {
  return {
    web: createWebClient({
      baseUrl: options.webBaseUrl,
      apiKey: options.apiKey,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs
    }),
    browser: createBrowserClient({
      baseUrl: options.browserBaseUrl,
      apiKey: options.apiKey,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs
    })
  };
}

async function request<TResponse>(
  options: ClientOptions,
  method: "GET" | "POST",
  path: string,
  payload?: unknown
): Promise<TResponse> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 10000);
  const headers = new Headers();
  headers.set("accept", "application/json");
  headers.set("x-request-id", randomUUID());
  if (options.apiKey) {
    headers.set(API_KEY_HEADER, options.apiKey);
  }
  if (payload !== undefined) {
    headers.set("content-type", "application/json");
  }

  try {
    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal
    };
    if (payload !== undefined) {
      init.body = JSON.stringify(payload);
    }

    const response = await fetchImpl(new URL(path, normalizeBaseUrl(options.baseUrl)), init);

    const envelope = (await response.json()) as ResponseEnvelope<TResponse>;
    if (!response.ok || !envelope.ok) {
      const error = envelope.ok
        ? {
            status: response.status,
            code: "REMOTE_ERROR",
            message: `Unexpected ${response.status} response.`,
            requestId: headers.get("x-request-id") ?? "unknown",
            details: undefined
          }
        : envelope.error;

      throw new BridgeCruxRemoteError(
        error.status,
        error.code,
        error.message,
        error.requestId,
        error.details
      );
    }

    return envelope.data;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeBaseUrl(value: string): string {
  return value.endsWith("/") ? value : `${value}/`;
}
