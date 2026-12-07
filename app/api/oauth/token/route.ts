import { prisma } from "@/lib/prisma"
import {
  ACCESS_TOKEN_TTL_S, REFRESH_TOKEN_TTL_S, OPEN_CORS, hashToken, oauthError, oauthJson, parseScopes, randomToken, redirectMatches, verifyPkce,
} from "@/lib/mcp/oauth"

export const dynamic = "force-dynamic"

async function readParams(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get("content-type") ?? ""
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    return new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)]))
  }
  return new URLSearchParams(await request.text())
}

function issue(scopes: string[]) {
  const access = randomToken("ispo_")
  const refresh = randomToken("ispr_")
  const now = Date.now()
  return {
    access, refresh,
    data: {
      accessHash: hashToken(access),
      refreshHash: hashToken(refresh),
      accessExpiresAt: new Date(now + ACCESS_TOKEN_TTL_S * 1000),
      refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_S * 1000),
      scopes,
    },
  }
}

const tokenResponse = (access: string, refresh: string, scopes: string[]) =>
  oauthJson({ access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope: scopes.join(" ") })

/** OAuth 2.1 token endpoint: authorization_code (PKCE) and refresh_token (rotated). */
export async function POST(request: Request) {
  const p = await readParams(request)
  const grant = p.get("grant_type")
  const clientIdParam = p.get("client_id") ?? ""
  const client = clientIdParam ? await prisma.oAuthClient.findUnique({ where: { clientId: clientIdParam } }) : null
  if (!client) return oauthError("invalid_client", "Unknown client_id.", 401)

  if (grant === "authorization_code") {
    const code = p.get("code") ?? ""
    const verifier = p.get("code_verifier") ?? ""
    const redirectUri = p.get("redirect_uri") ?? ""
    const row = code ? await prisma.oAuthCode.findUnique({ where: { codeHash: hashToken(code) } }) : null
    if (!row || row.clientId !== client.id) return oauthError("invalid_grant", "Invalid authorization code.")
    if (row.usedAt) {
      // A code used twice may have been stolen: revoke what it issued.
      await prisma.oAuthToken.updateMany({ where: { userId: row.userId, clientId: client.id, createdAt: { gte: row.createdAt }, revokedAt: null }, data: { revokedAt: new Date() } })
      return oauthError("invalid_grant", "Authorization code already used.")
    }
    if (row.expiresAt.getTime() < Date.now()) return oauthError("invalid_grant", "Authorization code expired.")
    if (redirectUri && !redirectMatches([row.redirectUri], redirectUri)) return oauthError("invalid_grant", "redirect_uri does not match.")
    if (!verifyPkce(verifier, row.codeChallenge)) return oauthError("invalid_grant", "PKCE verification failed.")

    const claimed = await prisma.oAuthCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })
    if (claimed.count !== 1) return oauthError("invalid_grant", "Authorization code already used.")

    const t = issue(row.scopes)
    await prisma.oAuthToken.create({ data: { ...t.data, clientId: client.id, userId: row.userId } })
    return tokenResponse(t.access, t.refresh, row.scopes)
  }

  if (grant === "refresh_token") {
    const refresh = p.get("refresh_token") ?? ""
    const row = refresh ? await prisma.oAuthToken.findUnique({ where: { refreshHash: hashToken(refresh) } }) : null
    if (!row || row.clientId !== client.id || row.revokedAt) return oauthError("invalid_grant", "Invalid refresh token.")
    if (row.refreshExpiresAt.getTime() < Date.now()) return oauthError("invalid_grant", "Refresh token expired. Reconnect the app.")
    // Optional narrowing of scopes; never widening.
    const requested = p.get("scope")
    const scopes = requested ? parseScopes(requested).filter((s) => row.scopes.includes(s)) : row.scopes
    const t = issue(scopes)
    const rotated = await prisma.oAuthToken.updateMany({ where: { id: row.id, refreshHash: row.refreshHash, revokedAt: null }, data: t.data })
    if (rotated.count !== 1) return oauthError("invalid_grant", "Refresh token already used.")
    return tokenResponse(t.access, t.refresh, scopes)
  }

  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.")
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS })
}
