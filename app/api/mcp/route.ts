import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { authenticateMcp, mcpAuthError } from "@/lib/mcp/auth"
import { createMcpServer } from "@/lib/mcp/server"
import { OPEN_CORS, publicOrigin } from "@/lib/mcp/oauth"

export const dynamic = "force-dynamic"
export const maxDuration = 60 // interview prep calls an AI provider

/**
 * MCP endpoint (Streamable HTTP, stateless). Each request is authenticated,
 * gets its own server bound to the caller, and is answered with JSON.
 */
async function handle(request: Request): Promise<Response> {
  const origin = publicOrigin(request)
  const caller = await authenticateMcp(request)
  if ("error" in caller) return mcpAuthError(origin, caller)

  const server = createMcpServer(caller)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  try {
    const response = await transport.handleRequest(request)
    const headers = new Headers(response.headers)
    for (const [k, v] of Object.entries(OPEN_CORS)) headers.set(k, v)
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  } finally {
    // Stateless: nothing to keep between requests.
    void transport.close().catch(() => {})
    void server.close().catch(() => {})
  }
}

export const POST = handle
export const GET = handle
export const DELETE = handle

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS })
}
