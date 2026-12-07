import { prisma } from "@/lib/prisma"
import { rateLimited } from "@/lib/api-auth"
import { isAllowedRedirectUri, OPEN_CORS, oauthError, oauthJson, randomToken } from "@/lib/mcp/oauth"

export const dynamic = "force-dynamic"

/**
 * Dynamic client registration (RFC 7591) for AI apps such as Claude.ai and
 * ChatGPT. Public clients only (PKCE, no client secret).
 */
export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  if (rateLimited(`oauth-register:${ip}`)) return oauthError("slow_down", "Too many registrations. Try again in a minute.", 429)

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object") return oauthError("invalid_client_metadata", "Send client metadata as JSON.")

  const uris: unknown = (body as Record<string, unknown>).redirect_uris
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every((u) => typeof u === "string" && u.length <= 500)) {
    return oauthError("invalid_redirect_uri", "redirect_uris must be a list of 1–10 URLs.")
  }
  const bad = (uris as string[]).find((u) => !isAllowedRedirectUri(u))
  if (bad) return oauthError("invalid_redirect_uri", `Redirect URI not allowed: ${bad}`)

  const authMethod = (body as Record<string, unknown>).token_endpoint_auth_method
  if (authMethod !== undefined && authMethod !== "none") {
    return oauthError("invalid_client_metadata", "Only public clients (token_endpoint_auth_method \"none\") with PKCE are supported.")
  }

  const rawName = (body as Record<string, unknown>).client_name
  const name = (typeof rawName === "string" && rawName.trim() ? rawName.trim() : "AI app").slice(0, 100)
  const clientId = randomToken("ispc_", 18)
  const created = await prisma.oAuthClient.create({ data: { clientId, name, redirectUris: uris as string[] } })

  return oauthJson(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(created.createdAt.getTime() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201
  )
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS })
}
