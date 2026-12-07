import { authorizationServerMetadata, OPEN_CORS, publicOrigin } from "@/lib/mcp/oauth"

export const dynamic = "force-dynamic"

/** Some clients look here instead of oauth-authorization-server; same metadata. */
export function GET(request: Request) {
  return Response.json(authorizationServerMetadata(publicOrigin(request)), { headers: OPEN_CORS })
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS })
}
