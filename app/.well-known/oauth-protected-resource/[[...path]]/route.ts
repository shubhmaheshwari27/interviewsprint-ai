import { OPEN_CORS, protectedResourceMetadata, publicOrigin } from "@/lib/mcp/oauth"

export const dynamic = "force-dynamic"

/** RFC 9728: tells AI apps which authorization server protects /api/mcp. */
export function GET(request: Request) {
  return Response.json(protectedResourceMetadata(publicOrigin(request)), { headers: OPEN_CORS })
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS })
}
