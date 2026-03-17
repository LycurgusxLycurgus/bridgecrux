export const API_KEY_HEADER = "x-bridgecrux-key";
export const REQUEST_ID_HEADER = "x-request-id";

export type ErrorEnvelope = {
  ok: false;
  error: {
    status: number;
    code: string;
    message: string;
    requestId: string;
    details?: Record<string, unknown>;
  };
};

export type SuccessEnvelope<T> = {
  ok: true;
  requestId: string;
  data: T;
};

export type ResponseEnvelope<T> = SuccessEnvelope<T> | ErrorEnvelope;

export type HealthResponse = {
  service: string;
  version: string;
  status: "ok";
  time: string;
  capabilities: Record<string, boolean | string>;
};

export type FetchRequest = {
  url: string;
  format: "text" | "html";
  timeoutMs: number;
  maxBytes: number;
};

export type FetchResponse = {
  url: string;
  finalUrl: string;
  status: number;
  contentType: string;
  title: string | null;
  content: string;
  excerpt: string;
  fetchedAt: string;
  mode: "text" | "html";
};

export type SearchRequest = {
  query: string;
  limit: number;
  freshness: "day" | "week" | "month" | "year" | "all";
};

export type SearchResponse = {
  provider: "tavily";
  query: string;
  results: Array<{
    title: string;
    url: string;
    snippet: string;
  }>;
  searchedAt: string;
};

export type BrowserSnapshotRequest = {
  url: string;
  timeoutMs: number;
  waitUntil: "load" | "domcontentloaded" | "networkidle";
  includeHtml: boolean;
  maxBytes: number;
};

export type BrowserSnapshotResponse = {
  url: string;
  finalUrl: string;
  title: string | null;
  html?: string;
  text: string;
  capturedAt: string;
  driver: string;
};

export class ContractError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown> | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ContractError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function ok<T>(requestId: string, data: T): SuccessEnvelope<T> {
  return { ok: true, requestId, data };
}

export function fail(
  requestId: string,
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>
): ErrorEnvelope {
  return {
    ok: false,
    error: { status, code, message, requestId, ...(details ? { details } : {}) }
  };
}

export function validateFetchRequest(input: unknown): FetchRequest {
  const value = asObject(input, "FetchRequest");
  return {
    url: asHttpUrl(value.url, "url"),
    format: asEnum(value.format, "format", ["text", "html"], "text"),
    timeoutMs: asInteger(value.timeoutMs, "timeoutMs", 1000, 30000, 10000),
    maxBytes: asInteger(value.maxBytes, "maxBytes", 1024, 1000000, 200000)
  };
}

export function validateSearchRequest(input: unknown): SearchRequest {
  const value = asObject(input, "SearchRequest");
  return {
    query: asString(value.query, "query", 1, 500),
    limit: asInteger(value.limit, "limit", 1, 10, 5),
    freshness: asEnum(value.freshness, "freshness", ["day", "week", "month", "year", "all"], "all")
  };
}

export function validateBrowserSnapshotRequest(input: unknown): BrowserSnapshotRequest {
  const value = asObject(input, "BrowserSnapshotRequest");
  return {
    url: asHttpUrl(value.url, "url"),
    timeoutMs: asInteger(value.timeoutMs, "timeoutMs", 1000, 60000, 15000),
    waitUntil: asEnum(
      value.waitUntil,
      "waitUntil",
      ["load", "domcontentloaded", "networkidle"],
      "load"
    ),
    includeHtml: asBoolean(value.includeHtml, "includeHtml", false),
    maxBytes: asInteger(value.maxBytes, "maxBytes", 1024, 2000000, 250000)
  };
}

function asObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ContractError(400, "INVALID_REQUEST", `${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function asString(
  value: unknown,
  field: string,
  minLength: number,
  maxLength: number
): string {
  if (typeof value !== "string") {
    throw new ContractError(400, "INVALID_REQUEST", `${field} must be a string.`);
  }

  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new ContractError(400, "INVALID_REQUEST", `${field} length is invalid.`, {
      minLength,
      maxLength
    });
  }
  return trimmed;
}

function asHttpUrl(value: unknown, field: string): string {
  const raw = asString(value, field, 1, 2048);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ContractError(400, "INVALID_REQUEST", `${field} must be a valid URL.`);
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new ContractError(400, "INVALID_REQUEST", `${field} must use http or https.`);
  }
  return url.toString();
}

function asInteger(
  value: unknown,
  field: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new ContractError(400, "INVALID_REQUEST", `${field} must be an integer.`);
  }
  if (value < min || value > max) {
    throw new ContractError(400, "INVALID_REQUEST", `${field} is out of range.`, {
      min,
      max
    });
  }
  return value;
}

function asEnum<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
  fallback: T
): T {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ContractError(400, "INVALID_REQUEST", `${field} must be one of ${allowed.join(", ")}.`);
  }
  return value as T;
}

function asBoolean(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "boolean") {
    throw new ContractError(400, "INVALID_REQUEST", `${field} must be a boolean.`);
  }
  return value;
}
