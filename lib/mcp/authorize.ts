import { prisma } from "@/lib/prisma"
import { CODE_TTL_S, hashToken, parseScopes, randomToken, redirectMatches, type Scope } from "@/lib/mcp/oauth"

/** The parameters of an /oauth/authorize request, after validation. */
export type AuthorizeRequest = {
  client: { id: string; clientId: string; name: string }
  redirectUri: string
  codeChallenge: string
  state?: string
  scopes: Scope[]
  resource?: string
}

/**
 * Validate an authorization request. Errors that happen before the client and
 * redirect URI are trusted are shown on the page ("display"); later errors are
 * sent back to the client ("redirect"), as OAuth requires.
 */
export async function validateAuthorizeRequest(
  q: Record<string, string | undefined>
): Promise<{ ok: true; req: AuthorizeRequest } | { ok: false; display: string } | { ok: false; redirect: string; error: string; description: string; state?: string }> {
  const clientId = q.client_id ?? ""
  const client = clientId ? await prisma.oAuthClient.findUnique({ where: { clientId } }) : null
  if (!client) return { ok: false, display: "This app isn't registered with InterviewSprint. Try connecting again from the app." }

  const redirectUri = q.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : "")
  if (!redirectUri || !redirectMatches(client.redirectUris, redirectUri)) {
    return { ok: false, display: "The app sent a redirect address that doesn't match its registration, so the connection was stopped for your safety." }
  }

  const back = (error: string, description: string) => ({ ok: false as const, redirect: redirectUri, error, description, state: q.state })
  if (q.response_type !== "code") return back("unsupported_response_type", "Only response_type=code is supported.")
  if (!q.code_challenge || (q.code_challenge_method ?? "plain") !== "S256") return back("invalid_request", "PKCE with code_challenge_method=S256 is required.")
  if (!/^[A-Za-z0-9\-_]{43,128}$/.test(q.code_challenge)) return back("invalid_request", "Malformed code_challenge.")
  const scopes = parseScopes(q.scope)
  if (scopes.length === 0) return back("invalid_scope", "None of the requested scopes are supported.")

  return {
    ok: true,
    req: {
      client: { id: client.id, clientId: client.clientId, name: client.name },
      redirectUri,
      codeChallenge: q.code_challenge,
      state: q.state,
      scopes,
      resource: q.resource,
    },
  }
}

/** Issue a one-time authorization code for an approved request. */
export async function issueAuthorizationCode(userId: string, req: AuthorizeRequest): Promise<string> {
  const code = randomToken("ispa_")
  await prisma.oAuthCode.create({
    data: {
      codeHash: hashToken(code),
      clientId: req.client.id,
      userId,
      redirectUri: req.redirectUri,
      codeChallenge: req.codeChallenge,
      scopes: req.scopes,
      resource: req.resource?.slice(0, 500) ?? null,
      expiresAt: new Date(Date.now() + CODE_TTL_S * 1000),
    },
  })
  return code
}
