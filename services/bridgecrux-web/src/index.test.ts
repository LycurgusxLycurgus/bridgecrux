import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { API_KEY_HEADER } from "@bridgecrux/contracts";

import { createWebService } from "./index.js";

test("web health route exposes current capabilities", async () => {
  const server = createWebService({
    service: "bridgecrux-web",
    port: 0,
    apiKeys: ["demo-key"],
    fetchTimeoutMs: 10000,
    tavilyApiKey: undefined,
    tavilyBaseUrl: "https://example.invalid/search"
  });

  await listen(server);
  const port = getPort(server);
  const response = await fetch(`http://127.0.0.1:${port}/health`);
  const body = (await response.json()) as { ok: boolean; data: { capabilities: Record<string, boolean> } };

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.capabilities.fetch, true);
  assert.equal(body.data.capabilities.search, false);

  await close(server);
});

test("web service rejects unauthorized fetch requests", async () => {
  const server = createWebService({
    service: "bridgecrux-web",
    port: 0,
    apiKeys: ["demo-key"],
    fetchTimeoutMs: 10000,
    tavilyApiKey: undefined,
    tavilyBaseUrl: "https://example.invalid/search"
  });

  await listen(server);
  const port = getPort(server);
  const response = await fetch(`http://127.0.0.1:${port}/v1/fetch`, {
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

test("web fetch normalizes upstream html", async () => {
  const upstream = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<html><head><title>BridgeCrux Doc</title></head><body><main>Hello web slice</main></body></html>");
  });
  await listen(upstream);
  const upstreamPort = getPort(upstream);

  const server = createWebService({
    service: "bridgecrux-web",
    port: 0,
    apiKeys: ["demo-key"],
    fetchTimeoutMs: 10000,
    tavilyApiKey: undefined,
    tavilyBaseUrl: "https://example.invalid/search"
  });
  await listen(server);
  const port = getPort(server);

  const response = await fetch(`http://127.0.0.1:${port}/v1/fetch`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [API_KEY_HEADER]: "demo-key"
    },
    body: JSON.stringify({
      url: `http://127.0.0.1:${upstreamPort}/doc`,
      format: "text"
    })
  });
  const body = (await response.json()) as {
    ok: boolean;
    data: { title: string | null; content: string; mode: string };
  };

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.title, "BridgeCrux Doc");
  assert.match(body.data.content, /Hello web slice/);
  assert.equal(body.data.mode, "text");

  await close(server);
  await close(upstream);
});

test("web search proxies tavily-style responses", async () => {
  const provider = createServer((request, response) => {
    assert.equal(request.headers.authorization, "Bearer tavily-test-key");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        results: [
          {
            title: "BridgeCrux Docs",
            url: "https://example.com/docs",
            content: "Capability docs"
          }
        ]
      })
    );
  });
  await listen(provider);
  const providerPort = getPort(provider);

  const server = createWebService({
    service: "bridgecrux-web",
    port: 0,
    apiKeys: ["demo-key"],
    fetchTimeoutMs: 10000,
    tavilyApiKey: "tavily-test-key",
    tavilyBaseUrl: `http://127.0.0.1:${providerPort}/search`
  });
  await listen(server);
  const port = getPort(server);

  const response = await fetch(`http://127.0.0.1:${port}/v1/search`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [API_KEY_HEADER]: "demo-key"
    },
    body: JSON.stringify({ query: "bridgecrux", limit: 3 })
  });
  const body = (await response.json()) as {
    ok: boolean;
    data: { provider: string; results: Array<{ title: string; url: string }> };
  };

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.provider, "tavily");
  assert.equal(body.data.results[0]?.title, "BridgeCrux Docs");

  await close(server);
  await close(provider);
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
