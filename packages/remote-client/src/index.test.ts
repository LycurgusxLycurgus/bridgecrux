import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { ok } from "@bridgecrux/contracts";

import { BridgeCruxRemoteError, createWebClient } from "./index.js";

test("createWebClient sends api key and returns typed data", async () => {
  const server = createServer((request, response) => {
    assert.equal(request.headers["x-bridgecrux-key"], "demo-key");
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify(
        ok("test-request", {
          service: "bridgecrux-web",
          version: "0.1.0",
          status: "ok",
          time: new Date().toISOString(),
          capabilities: { fetch: true }
        })
      )
    );
  });

  await listen(server);
  const address = server.address();
  assert(address && typeof address === "object");

  const client = createWebClient({
    baseUrl: `http://127.0.0.1:${address.port}`,
    apiKey: "demo-key"
  });

  const health = await client.health();
  assert.equal(health.service, "bridgecrux-web");

  await close(server);
});

test("createWebClient throws BridgeCruxRemoteError on envelope errors", async () => {
  const server = createServer((request, response) => {
    response.writeHead(401, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        ok: false,
        error: {
          status: 401,
          code: "UNAUTHORIZED",
          message: "bad key",
          requestId: "req-1"
        }
      })
    );
  });

  await listen(server);
  const address = server.address();
  assert(address && typeof address === "object");

  const client = createWebClient({
    baseUrl: `http://127.0.0.1:${address.port}`,
    apiKey: "bad-key"
  });

  await assert.rejects(
    () => client.health(),
    (error: unknown) =>
      error instanceof BridgeCruxRemoteError &&
      error.status === 401 &&
      error.code === "UNAUTHORIZED"
  );

  await close(server);
});

function listen(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
}

function close(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
}
