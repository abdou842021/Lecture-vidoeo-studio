import { NextRequest, NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireBridgeAuth, safeTokenEqual } from "@/lib/bridge-auth";
import { createLectureMcpServer } from "@/lib/mcp-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function configuredKey(): string {
  return (process.env.BRIDGE_API_KEY || process.env.bridge_api_key)?.trim() || "";
}

function baseUrlOf(request: NextRequest): string {
  const proto = request.headers.get("x-forwarded-proto") || "https";
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}

function methodNotAllowed() {
  return NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed: this MCP endpoint is stateless and responds to POST only." }, id: null },
    { status: 405 }
  );
}

export function GET() {
  return methodNotAllowed();
}

export function DELETE() {
  return methodNotAllowed();
}

export async function POST(request: NextRequest) {
  // ChatGPT's MCP connector UI offers OAuth / no-authentication only (no
  // static API-key header), so also accept the bridge key as a `?key=`
  // query parameter embedded in the connector URL. Header auth (used by
  // local MCP clients and tests) keeps working as before.
  const urlKey = request.nextUrl.searchParams.get("key") || "";
  const queryAuthed = urlKey.length >= 16 && safeTokenEqual(urlKey, configuredKey());
  if (!queryAuthed) {
    const authError = requireBridgeAuth(request);
    if (authError) return authError;
  }

  const server = createLectureMcpServer({ baseUrl: baseUrlOf(request), bridgeKey: configuredKey() });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await transport.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}
