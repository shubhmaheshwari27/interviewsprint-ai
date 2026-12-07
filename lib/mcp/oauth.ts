import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * Small, pure OAuth 2.1 helpers for the AI connector. Kept free of database
 * calls so they are easy to unit test.
 */

export const SCOPES = {
  "applications:read": "See your applications, interviews and analytics",
  "applications:write": "Add and update applications, interview rounds and notes",
  "ai:run": "Generate interview prep with your own AI provider key",
} as const
export type Scope = keyof typeof SCOPES
export const ALL_SCOPES = Object.keys(SCOPES) as Scope[]

export const ACCESS_TOKEN_TTL_S = 60 * 60 // 1 hour
export const REFRESH_TOKEN_TTL_S = 30 * 24 * 60 * 60 // 30 days
export const CODE_TTL_S = 10 * 60 // 10 minutes

/** Parse a space-separated scope string; unknown scopes are dropped. Empty → all scopes. */
export function parseScopes(raw: string | null | undefined): Scope[] {
  const wanted = (raw ?? "").split(/\s+/).filter(Boolean)
  if (wanted.length === 0) return [...ALL_SCOPES]
  return ALL_SCOPES.filter((s) => wanted.includes(s))
}

const b64url = (buf: Buffer) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")

export const randomToken = (prefix: string, bytes = 32) => `${prefix}${b64url(randomBytes(bytes))}`
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

/** PKCE S256: base64url(sha256(verifier)) must equal the stored challenge. */
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false
  const computed = Buffer.from(b64url(createHash("sha256").update(verifier).digest()))
  const expected = Buffer.from(challenge)
  return computed.length === expected.length && timingSafeEqual(computed, expected)
}

/**
 * Redirect URIs a client may register: https anywhere, or http only on the
 * local machine (for desktop/CLI clients). No fragments, no wildcards.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri)
    if (u.hash) return false
    if (u.protocol === "https:") return true
    if (u.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
    // Custom schemes used by native apps (e.g. cursor://, vscode://), but never script-capable ones.
    return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol) && !["javascript:", "data:", "file:", "vbscript:"].includes(u.protocol)
  } catch {
    return false
  }
}

/** Exact-match redirect URI check, with the loopback port exception from RFC 8252. */
export function redirectMatches(registered: string[], requested: string): boolean {
  if (registered.includes(requested)) return true
  try {
    const r = new URL(requested)
    if (r.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(r.hostname)) return false
    return registered.some((reg) => {
      const g = new URL(reg)
      return g.protocol === "http:" && g.hostname === r.hostname && g.pathname === r.pathname
    })
  } catch {
    return false
  }
}

/** Build the redirect back to the client with the given params (code/state or error). */
export function buildRedirect(redirectUri: string, params: Record<string, string | undefined>): string {
  const u = new URL(redirectUri)
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v)
  return u.toString()
}

/** Public origin of this deployment (honours a configured canonical URL). */
export function publicOrigin(request: Request): string {
  const configured = process.env.PUBLIC_APP_URL?.replace(/\/$/, "")
  if (configured) return configured
  const url = new URL(request.url)
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")
  const host = request.headers.get("x-forwarded-host") ?? url.host
  return `${proto}://${host}`
}

export const mcpResource = (origin: string) => `${origin}/api/mcp`

export function protectedResourceMetadata(origin: string) {
  return {
    resource: mcpResource(origin),
    authorization_servers: [origin],
    scopes_supported: ALL_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "InterviewSprint AI",
    resource_documentation: `${origin}/dashboard/settings#connect-ai`,
  }
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ALL_SCOPES,
    service_documentation: `${origin}/dashboard/settings#connect-ai`,
  }
}

/** CORS for the OAuth/metadata endpoints: they hold no cookies and are meant to be called cross-origin. */
export const OPEN_CORS: HeadersInit = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, mcp-protocol-version",
  "Access-Control-Max-Age": "600",
}

export function oauthJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { ...OPEN_CORS, "Cache-Control": "no-store", Pragma: "no-cache" } })
}

export function oauthError(error: string, description: string, status = 400): Response {
  return oauthJson({ error, error_description: description }, status)
}
