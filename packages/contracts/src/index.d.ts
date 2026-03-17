export declare const API_KEY_HEADER = "x-bridgecrux-key";
export declare const REQUEST_ID_HEADER = "x-request-id";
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
};
export type SearchResponse = {
    provider: string;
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
};
export type BrowserSnapshotResponse = {
    url: string;
    driver: string;
    capturedAt: string;
    note: string;
};
export declare class ContractError extends Error {
    status: number;
    code: string;
    details?: Record<string, unknown>;
    constructor(status: number, code: string, message: string, details?: Record<string, unknown>);
}
export declare function ok<T>(requestId: string, data: T): SuccessEnvelope<T>;
export declare function fail(requestId: string, status: number, code: string, message: string, details?: Record<string, unknown>): ErrorEnvelope;
export declare function validateFetchRequest(input: unknown): FetchRequest;
export declare function validateSearchRequest(input: unknown): SearchRequest;
export declare function validateBrowserSnapshotRequest(input: unknown): BrowserSnapshotRequest;
//# sourceMappingURL=index.d.ts.map