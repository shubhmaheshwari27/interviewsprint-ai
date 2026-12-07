import { prisma } from "@/lib/prisma"
import { sha256 } from "@/lib/crypto"
import { rateLimited } from "@/lib/api-auth"
import { hashToken, mcpResource, OPEN_CORS, type Scope } from "@/lib/mcp/oauth"

/** Who is calling the MCP endpoint, and what they may do. */
export type McpCaller = {
  user: { id: string; name: string | null; skills: string[]; isDemo: boolean }
  scopes: Scope[]
  /** Shown in the activity log: the token name or the OAuth client name. */
  client: string
  kind: "token" | "oauth"
}

export type AuthFailure = { status: 401 | 403 | 429; error: string }

/**
 * Accepts either a personal access token (isp_…, created in Settings) or an
 * OAuth access token (ispo_…, issued to Claude.ai / ChatGPT / other apps).
 */
export async function authenticateMcp(request: Request): Promise<McpCaller | AuthFailure> {
  const header = request.headers.get("authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : ""
  if (!token) return { status: 401, error: "Sign in required." }

  if (rateLimited(`mcp:${sha256(token)}`)) return { status: 429, error: "Too many requests. Please wait a minute." }

  if (token.startsWith("isp_")) {
    const row = await prisma.apiToken.findUnique({
      where: { tokenHash: sha256(token) },
      select: { id: true, name: true, scopes: true, revokedAt: true, lastUsedAt: true, user: { select: { id: true, name: true, skills: true, isDemo: true } } },
    })
    if (!row || row.revokedAt) return { status: 401, error: "This token was revoked or does not exist." }
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
      await prisma.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {})
    }
    return { user: row.user, scopes: row.scopes as Scope[], client: row.name, kind: "token" }
  }

  if (token.startsWith("ispo_")) {
    const row = await prisma.oAuthToken.findUnique({
      where: { accessHash: hashToken(token) },
      select: {
        id: true, scopes: true, revokedAt: true, accessExpiresAt: true, lastUsedAt: true,
        client: { select: { name: true } },
        user: { select: { id: true, name: true, skills: true, isDemo: true } },
      },
    })
    if (!row || row.revokedAt) return { status: 401, error: "This connection was revoked. Reconnect the app." }
    if (row.accessExpiresAt.getTime() < Date.now()) return { status: 401, error: "Access token expired." }
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
      await prisma.oAuthToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {})
    }
    return { user: row.user, scopes: row.scopes as Scope[], client: row.client.name, kind: "oauth" }
  }

  return { status: 401, error: "Unrecognised token." }
}

/** 401/403/429 response that also tells OAuth clients where to sign in (RFC 9728). */
export function mcpAuthError(origin: string, failure: AuthFailure): Response {
  const headers: Record<string, string> = { ...(OPEN_CORS as Record<string, string>), "Content-Type": "application/json" }
  if (failure.status === 401) {
    headers["WWW-Authenticate"] =
      `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", error="invalid_token", error_description="${failure.error.replace(/"/g, "'")}"`
  }
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: failure.error }, id: null, resource: mcpResource(origin) }),
    { status: failure.status, headers }
  )
}
