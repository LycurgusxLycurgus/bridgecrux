import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { API_KEY_HEADER } from "@bridgecrux/contracts";

import { createBrowserService } from "./index.js";

test("browser health route reports playwright capability", async () => {
  const server = createBrowserService({
    service: "bridgecrux-browser",
    port: 0,
    apiKeys: ["demo-key"],
    driver: "playwright",
    allowedHosts: []
  });

  await listen(server);
  const port = getPort(server);
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  const body = (await response.json()) as { ok: boolean; data: { capabilities: Record<string, string | boolean> } };

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.capabilities.snapshot, true);
  assert.equal(body.data.capabilities.driver, "playwright");

  await close(server);
});

test("browser service rejects unauthorized snapshot requests", async () => {
  const server = createBrowserService({
    service: "bridgecrux-browser",
    port: 0,
    apiKeys: ["demo-key"],
    driver: "playwright",
    allowedHosts: []
  });

  await listen(server);
  const port = getPort(server);
  const response = await fetch(`http://127.0.0.1:${port}/v1/browser/snapshot-url`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://example.com" })
  });
  const body = (await response.json()) as { ok: boolean; error: { code: string } };

  assert.equal(response.status, 401);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "UNAUTHORIZED");

  await close(server);
});

test("browser service captures a real page snapshot", async () => {
  const upstream = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<html><head><title>Browser Slice</title></head><body><main>Playwright bridgecrux snapshot</main></body></html>");
  });
  await listen(upstream);
  const upstreamPort = getPort(upstream);

  const server = createBrowserService({
    service: "bridgecrux-browser",
    port: 0,
    apiKeys: ["demo-key"],
    driver: "playwright",
    allowedHosts: [`127.0.0.1:${upstreamPort}`]
  });

  await listen(server);
  const port = getPort(server);
  const response = await fetch(`http://127.0.0.1:${port}/v1/browser/snapshot-url`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [API_KEY_HEADER]: "demo-key"
    },
    body: JSON.stringify({ url: `http://127.0.0.1:${upstreamPort}/page`, includeHtml: true })
  });
  const body = (await response.json()) as {
    ok: boolean;
    data: { title: string | null; text: string; html?: string; driver: string };
  };

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.driver, "playwright");
  assert.equal(body.data.title, "Browser Slice");
  assert.match(body.data.text, /Playwright bridgecrux snapshot/);
  assert.match(body.data.html ?? "", /Browser Slice/);

  await close(server);
  await close(upstream);
});

function listen(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
}

function close(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}

function getPort(server: ReturnType<typeof createServer>): number {
  const address = server.address();
  assert(address && typeof address === "object");
  return address.port;
}
