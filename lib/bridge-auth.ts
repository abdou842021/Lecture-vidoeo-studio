import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const bridgeRate = new Map<string, number[]>();

export function safeTokenEqual(provided: string | null | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function requireBridgeAuth(request: NextRequest): NextResponse | null {
  // Accept the lowercase spelling too: some dashboards (Vercel included)
  // normalize environment variable names to lowercase on entry.
  const configuredKey = (process.env.BRIDGE_API_KEY || process.env.bridge_api_key)?.trim() || "";
  if (configuredKey.length < 16) {
    return NextResponse.json(
      { error: "Secure AI Bridge is disabled. Set BRIDGE_API_KEY (at least 16 characters) in server environment variables." },
      { status: 503 }
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const recent = (bridgeRate.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 60) {
    return NextResponse.json({ error: "Bridge rate limit reached. Try again in a minute." }, { status: 429 });
  }
  recent.push(now);
  bridgeRate.set(ip, recent);

  const authHeader = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match || !safeTokenEqual(match[1].trim(), configuredKey)) {
    return NextResponse.json({ error: "Unauthorized. Provide a valid Bearer BRIDGE_API_KEY token." }, { status: 401 });
  }

  return null;
}
