import assert from "node:assert/strict";
import test from "node:test";
import { allowAiRequest, clientIp } from "../lib/ai-rate-limit.ts";

test("allows up to the limit then blocks within the window", () => {
  const key = `test-limit:${Math.random()}`;
  assert.equal(allowAiRequest(key, 3), true);
  assert.equal(allowAiRequest(key, 3), true);
  assert.equal(allowAiRequest(key, 3), true);
  assert.equal(allowAiRequest(key, 3), false);
  assert.equal(allowAiRequest(key, 3), false);
});

test("limits are independent per key", () => {
  const a = `test-a:${Math.random()}`;
  const b = `test-b:${Math.random()}`;
  assert.equal(allowAiRequest(a, 1), true);
  assert.equal(allowAiRequest(a, 1), false);
  assert.equal(allowAiRequest(b, 1), true);
});

test("expired timestamps free up quota", () => {
  const key = `test-expire:${Math.random()}`;
  assert.equal(allowAiRequest(key, 1, 30), true);
  assert.equal(allowAiRequest(key, 1, 30), false);
  // Window is 30ms; by the next tick the old stamp has expired. This relies
  // on the test runner taking longer than 30ms between calls, so busy-wait
  // briefly to guarantee expiry regardless of scheduling.
  const start = Date.now();
  while (Date.now() - start < 45) { /* spin */ }
  assert.equal(allowAiRequest(key, 1, 30), true);
});

test("clientIp takes the first forwarded address", () => {
  const req = new Request("https://example.com/api", {
    headers: { "x-forwarded-for": "203.0.113.7, 198.51.100.2" }
  });
  assert.equal(clientIp(req), "203.0.113.7");
  const bare = new Request("https://example.com/api");
  assert.equal(clientIp(bare), "unknown");
});
