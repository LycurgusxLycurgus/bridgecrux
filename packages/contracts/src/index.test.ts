import test from "node:test";
import assert from "node:assert/strict";

import {
  ContractError,
  validateBrowserSnapshotRequest,
  validateFetchRequest,
  validateSearchRequest
} from "./index.js";

test("validateFetchRequest applies defaults", () => {
  const parsed = validateFetchRequest({ url: "https://example.com/docs" });

  assert.deepEqual(parsed, {
    url: "https://example.com/docs",
    format: "text",
    timeoutMs: 10000,
    maxBytes: 200000
  });
});

test("validateFetchRequest rejects non-http urls", () => {
  assert.throws(
    () => validateFetchRequest({ url: "file:///tmp/demo.txt" }),
    (error: unknown) =>
      error instanceof ContractError &&
      error.code === "INVALID_REQUEST" &&
      error.message.includes("http or https")
  );
});

test("validateSearchRequest constrains limit", () => {
  const parsed = validateSearchRequest({ query: "bridgecrux", limit: 3 });

  assert.equal(parsed.limit, 3);
  assert.equal(parsed.freshness, "all");
});

test("validateBrowserSnapshotRequest applies defaults", () => {
  const parsed = validateBrowserSnapshotRequest({ url: "https://example.com" });

  assert.deepEqual(parsed, {
    url: "https://example.com/",
    timeoutMs: 15000,
    waitUntil: "load",
    includeHtml: false,
    maxBytes: 250000
  });
});
