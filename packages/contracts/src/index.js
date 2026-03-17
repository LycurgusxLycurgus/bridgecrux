export const API_KEY_HEADER = "x-bridgecrux-key";
export const REQUEST_ID_HEADER = "x-request-id";
export class ContractError extends Error {
    status;
    code;
    details;
    constructor(status, code, message, details) {
        super(message);
        this.name = "ContractError";
        this.status = status;
        this.code = code;
        this.details = details;
    }
}
export function ok(requestId, data) {
    return { ok: true, requestId, data };
}
export function fail(requestId, status, code, message, details) {
    return {
        ok: false,
        error: { status, code, message, requestId, ...(details ? { details } : {}) }
    };
}
export function validateFetchRequest(input) {
    const value = asObject(input, "FetchRequest");
    return {
        url: asHttpUrl(value.url, "url"),
        format: asEnum(value.format, "format", ["text", "html"], "text"),
        timeoutMs: asInteger(value.timeoutMs, "timeoutMs", 1000, 30000, 10000),
        maxBytes: asInteger(value.maxBytes, "maxBytes", 1024, 1000000, 200000)
    };
}
export function validateSearchRequest(input) {
    const value = asObject(input, "SearchRequest");
    return {
        query: asString(value.query, "query", 1, 500),
        limit: asInteger(value.limit, "limit", 1, 10, 5)
    };
}
export function validateBrowserSnapshotRequest(input) {
    const value = asObject(input, "BrowserSnapshotRequest");
    return {
        url: asHttpUrl(value.url, "url"),
        timeoutMs: asInteger(value.timeoutMs, "timeoutMs", 1000, 60000, 15000),
        waitUntil: asEnum(value.waitUntil, "waitUntil", ["load", "domcontentloaded", "networkidle"], "load")
    };
}
function asObject(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new ContractError(400, "INVALID_REQUEST", `${label} must be an object.`);
    }
    return value;
}
function asString(value, field, minLength, maxLength) {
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
function asHttpUrl(value, field) {
    const raw = asString(value, field, 1, 2048);
    let url;
    try {
        url = new URL(raw);
    }
    catch {
        throw new ContractError(400, "INVALID_REQUEST", `${field} must be a valid URL.`);
    }
    if (!["http:", "https:"].includes(url.protocol)) {
        throw new ContractError(400, "INVALID_REQUEST", `${field} must use http or https.`);
    }
    return url.toString();
}
function asInteger(value, field, min, max, fallback) {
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
function asEnum(value, field, allowed, fallback) {
    if (value === undefined) {
        return fallback;
    }
    if (typeof value !== "string" || !allowed.includes(value)) {
        throw new ContractError(400, "INVALID_REQUEST", `${field} must be one of ${allowed.join(", ")}.`);
    }
    return value;
}
//# sourceMappingURL=index.js.map