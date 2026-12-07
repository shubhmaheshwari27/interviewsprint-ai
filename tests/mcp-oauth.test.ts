import { describe, expect, it } from "vitest"
import {
  ALL_SCOPES, authorizationServerMetadata, buildRedirect, isAllowedRedirectUri, parseScopes,
  protectedResourceMetadata, redirectMatches, verifyPkce, randomToken, hashToken,
} from "@/lib/mcp/oauth"

describe("OAuth helpers", () => {
  it("verifies PKCE S256 with the RFC 7636 test vector", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
    expect(verifyPkce(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true)
    expect(verifyPkce(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cX")).toBe(false)
    expect(verifyPkce("too-short", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(false)
  })

  it("parses scopes, dropping unknown ones and defaulting to all", () => {
    expect(parseScopes("")).toEqual(ALL_SCOPES)
    expect(parseScopes(undefined)).toEqual(ALL_SCOPES)
    expect(parseScopes("applications:read admin:everything")).toEqual(["applications:read"])
    expect(parseScopes("nope")).toEqual([])
  })

  it("only allows safe redirect URIs", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true)
    expect(isAllowedRedirectUri("http://localhost:6274/oauth/callback")).toBe(true)
    expect(isAllowedRedirectUri("http://127.0.0.1:33418/callback")).toBe(true)
    expect(isAllowedRedirectUri("cursor://anysphere.cursor-mcp/oauth/callback")).toBe(true)
    expect(isAllowedRedirectUri("http://evil.example.com/cb")).toBe(false)
    expect(isAllowedRedirectUri("javascript:alert(1)")).toBe(false)
    expect(isAllowedRedirectUri("https://example.com/cb#frag")).toBe(false)
    expect(isAllowedRedirectUri("not a url")).toBe(false)
  })

  it("matches redirect URIs exactly, allowing any loopback port", () => {
    const reg = ["https://chatgpt.com/connector_platform_oauth_redirect", "http://127.0.0.1:1234/callback"]
    expect(redirectMatches(reg, "https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true)
    expect(redirectMatches(reg, "https://chatgpt.com/connector_platform_oauth_redirect/x")).toBe(false)
    expect(redirectMatches(reg, "http://127.0.0.1:5555/callback")).toBe(true)
    expect(redirectMatches(reg, "http://127.0.0.1:5555/other")).toBe(false)
  })

  it("builds redirects with encoded params and skips undefined", () => {
    const url = buildRedirect("https://app.example/cb?x=1", { code: "a b", state: undefined })
    expect(url).toBe("https://app.example/cb?x=1&code=a+b")
  })

  it("publishes consistent metadata", () => {
    const o = "https://isp.example"
    const pr = protectedResourceMetadata(o)
    const as = authorizationServerMetadata(o)
    expect(pr.resource).toBe("https://isp.example/api/mcp")
    expect(pr.authorization_servers).toEqual([o])
    expect(as.issuer).toBe(o)
    expect(as.code_challenge_methods_supported).toEqual(["S256"])
    expect(as.token_endpoint).toBe("https://isp.example/api/oauth/token")
    expect(as.registration_endpoint).toBe("https://isp.example/api/oauth/register")
  })

  it("makes prefixed random tokens and stable hashes", () => {
    const t = randomToken("ispo_")
    expect(t).toMatch(/^ispo_[A-Za-z0-9_-]{43}$/)
    expect(randomToken("ispo_")).not.toBe(t)
    expect(hashToken("x")).toHaveLength(64)
  })
})
