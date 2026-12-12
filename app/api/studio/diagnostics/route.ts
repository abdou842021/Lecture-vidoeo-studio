import { NextResponse } from "next/server";
import { inspectServerConfiguration } from "@/lib/studio-diagnostics";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const checks = inspectServerConfiguration();
  const readyCount = checks.filter(item => item.state === "ready").length;
  return NextResponse.json({
    status: checks.some(item => item.state === "error" || item.state === "blocked") ? "attention" : readyCount === checks.length ? "ready" : "partial",
    checkedAt: new Date().toISOString(),
    checks
  }, { headers: { "Cache-Control": "no-store" } });
}
