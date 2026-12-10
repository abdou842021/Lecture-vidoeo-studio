import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 3100;
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  env: { ...process.env, PORT: String(port) },
  stdio: "ignore"
});

async function waitForServer() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Next.js exited before becoming ready (code ${server.exitCode}).`);
    try {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch {
      // The production server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("Next.js production server did not become ready within 30 seconds.");
}

async function postAnalyze(headers) {
  return fetch(`${baseUrl}/api/documents/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ text: "x" }),
    signal: AbortSignal.timeout(5000)
  });
}

try {
  await waitForServer();

  const crossOrigin = await postAnalyze({ Origin: "https://attacker.example", "x-real-ip": "203.0.113.20" });
  assert.equal(crossOrigin.status, 403, "Cross-origin AI requests must be rejected.");

  const validOrigin = await postAnalyze({ Origin: baseUrl, "x-real-ip": "203.0.113.21" });
  assert.equal(validOrigin.status, 400, "Same-origin requests must pass the guard and reach input validation.");

  const rateHeaders = { Origin: baseUrl, "x-real-ip": "203.0.113.22" };
  for (let i = 0; i < 30; i += 1) {
    const response = await postAnalyze(rateHeaders);
    assert.equal(response.status, 400, `Request ${i + 1} should reach validation before the budget is exhausted.`);
  }
  const limited = await postAnalyze(rateHeaders);
  assert.equal(limited.status, 429, "The request budget must reject the first request above the configured limit.");
  assert.ok(Number(limited.headers.get("retry-after")) > 0, "Rate-limit responses must include Retry-After.");

  console.log("API guard verification passed: same-origin enforcement, normal validation flow, and 30/hour rate limit.");
} finally {
  server.kill("SIGTERM");
}
