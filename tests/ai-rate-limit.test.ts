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

function busyWait(ms: number) {
  const start = Date.now();
  while (Date.now() - start < ms) { /* spin */ }
}

test("a zero limit blocks every request immediately", () => {
  const key = `test-zero:${Math.random()}`;
  assert.equal(allowAiRequest(key, 0), false);
  assert.equal(allowAiRequest(key, 0), false);
  // The blocked calls must not consume quota for a later positive limit.
  assert.equal(allowAiRequest(key, 1), true);
  assert.equal(allowAiRequest(key, 1), false);
});

test("only the oldest timestamps expire out of a multi-request window", () => {
  const key = `test-partial-expiry:${Math.random()}`;
  assert.equal(allowAiRequest(key, 2, 300), true);
  busyWait(180);
  assert.equal(allowAiRequest(key, 2, 300), true);
  // ~180ms later the first stamp (age ~360ms) has left the 300ms window,
  // but the second (age ~180ms) has not: exactly one slot frees up.
  busyWait(180);
  assert.equal(allowAiRequest(key, 2, 300), true);
  assert.equal(allowAiRequest(key, 2, 300), false);
});

test("the window is per-call: a shorter window expires stamps a longer one still counts", () => {
  const key = `test-per-call-window:${Math.random()}`;
  assert.equal(allowAiRequest(key, 1, 60_000), true);
  assert.equal(allowAiRequest(key, 1, 60_000), false);
  busyWait(5);
  // Same bucket, 1ms window: the stamp above is already expired here.
  assert.equal(allowAiRequest(key, 1, 1), true);
  // ...while the default minute window still sees both stamps and blocks.
  assert.equal(allowAiRequest(key, 1, 60_000), false);
});

test("an empty key is a single shared bucket", () => {
  // Callers always pass a namespaced key, but pin the degenerate case so a
  // future refactor cannot silently turn "" into unlimited allowance.
  assert.equal(allowAiRequest("", 1), true);
  assert.equal(allowAiRequest("", 1), false);
});

test("clientIp handles a single address and a blank header", () => {
  const single = new Request("https://example.com/api", {
    headers: { "x-forwarded-for": "198.51.100.9" }
  });
  assert.equal(clientIp(single), "198.51.100.9");
  const blank = new Request("https://example.com/api", {
    headers: { "x-forwarded-for": "   " }
  });
  assert.equal(clientIp(blank), "unknown");
});

test("clientIp takes the first forwarded address", () => {
  const req = new Request("https://example.com/api", {
    headers: { "x-forwarded-for": "203.0.113.7, 198.51.100.2" }
  });
  assert.equal(clientIp(req), "203.0.113.7");
  const bare = new Request("https://example.com/api");
  assert.equal(clientIp(bare), "unknown");
});
