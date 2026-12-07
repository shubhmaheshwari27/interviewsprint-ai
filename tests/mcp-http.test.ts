import { describe, expect, it, vi, beforeEach } from "vitest"
import { createHash, randomBytes } from "node:crypto"

/**
 * End-to-end over HTTP with an in-memory database: dynamic registration →
 * consent (authorization code) → PKCE token exchange → MCP calls → refresh
 * rotation → reuse detection → revocation. Also personal-token access.
 */

type Row = Record<string, any>
const { db, model } = vi.hoisted(() => {
  const db: Record<string, Row[]> = { oAuthClient: [], oAuthCode: [], oAuthToken: [], apiToken: [] }
let seq = 0
const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([k, v]) => {
    if (k === "OR") return (v as Row[]).some((w) => matches(row, w))
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("gte" in v) return row[k] >= v.gte
      if ("gt" in v) return row[k] > v.gt
      return matches(row[k] ?? {}, v)
    }
    return row[k] === v
  })
const model = (name: string) => ({
  create: async ({ data }: { data: Row }) => {
    const row = { id: `${name}-${++seq}`, createdAt: new Date(), revokedAt: null, usedAt: null, lastUsedAt: null, ...data }
    db[name].push(row)
    return row
  },
  findUnique: async ({ where, select }: { where: Row; select?: Row }) => {
    const row = db[name].find((r) => matches(r, where))
    if (!row) return null
    if (select?.user) return { ...row, user: { id: row.userId, name: "Shubh", skills: ["React"], isDemo: false }, client: { name: db.oAuthClient.find((c) => c.id === row.clientId)?.name } }
    if (select?.client) return { ...row, client: { name: db.oAuthClient.find((c) => c.id === row.clientId)?.name } }
    return row
  },
  updateMany: async ({ where, data }: { where: Row; data: Row }) => {
    const rows = db[name].filter((r) => matches(r, where))
    rows.forEach((r) => Object.assign(r, data))
    return { count: rows.length }
  },
  update: async ({ where, data }: { where: Row; data: Row }) => {
    const row = db[name].find((r) => matches(r, where))!
    return Object.assign(row, data)
  },
})
  return { db, model }
})

vi.mock("@/lib/prisma", () => ({
  prisma: {
    oAuthClient: model("oAuthClient"),
    oAuthCode: model("oAuthCode"),
    oAuthToken: model("oAuthToken"),
    apiToken: model("apiToken"),
    mcpActivity: { create: async () => ({}) },
  },
}))

import { POST as register } from "@/app/api/oauth/register/route"
import { POST as token } from "@/app/api/oauth/token/route"
import { POST as revoke } from "@/app/api/oauth/revoke/route"
import { POST as mcp } from "@/app/api/mcp/route"
import { GET as resourceMeta } from "@/app/.well-known/oauth-protected-resource/[[...path]]/route"
import { GET as asMeta } from "@/app/.well-known/oauth-authorization-server/[[...path]]/route"
import { issueAuthorizationCode, validateAuthorizeRequest } from "@/lib/mcp/authorize"
import { sha256 } from "@/lib/crypto"

const ORIGIN = "https://isp.test"
const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
const form = (p: Record<string, string>) =>
  new Request(`${ORIGIN}/api/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(p).toString() })
const rpc = (bearer: string | null, method: string, params: Row = {}, id = 1) =>
  new Request(`${ORIGIN}/api/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  })
const init = (bearer: string) => rpc(bearer, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })

beforeEach(() => {
  for (const k of Object.keys(db)) db[k].length = 0
})

describe("MCP over HTTP", () => {
  it("asks for sign-in with RFC 9728 metadata when no token is sent", async () => {
    const res = await mcp(rpc(null, "tools/list"))
    expect(res.status).toBe(401)
    expect(res.headers.get("www-authenticate")).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`)
    const meta = await (await resourceMeta(new Request(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`))).json()
    expect(meta.resource).toBe(`${ORIGIN}/api/mcp`)
    const as = await (await asMeta(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`))).json()
    expect(as.authorization_endpoint).toBe(`${ORIGIN}/oauth/authorize`)
  })

  it("works with a personal access token and refuses revoked ones", async () => {
    db.apiToken.push({ id: "t1", tokenHash: sha256("isp_test_token"), name: "Claude Code", scopes: ["applications:read"], revokedAt: null, lastUsedAt: new Date(), userId: "u1" })
    const res = await mcp(init("isp_test_token"))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.result.serverInfo.name).toBe("interviewsprint")

    const list = await (await mcp(rpc("isp_test_token", "tools/list"))).json()
    expect(list.result.tools.length).toBe(15)

    db.apiToken[0].revokedAt = new Date()
    expect((await mcp(rpc("isp_test_token", "tools/list"))).status).toBe(401)
    expect((await mcp(rpc("isp_unknown", "tools/list"))).status).toBe(401)
  })

  it("runs the full OAuth flow: register → consent → PKCE → MCP → refresh → revoke", async () => {
    // 1. Dynamic client registration
    const regRes = await register(new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], token_endpoint_auth_method: "none" }),
    }))
    expect(regRes.status).toBe(201)
    const client = await regRes.json()
    expect(client.client_id).toMatch(/^ispc_/)

    // 2. Authorization request validated and approved by the user
    const verifier = b64url(randomBytes(32))
    const challenge = b64url(createHash("sha256").update(verifier).digest())
    const v = await validateAuthorizeRequest({
      response_type: "code", client_id: client.client_id, redirect_uri: "https://claude.ai/api/mcp/auth_callback",
      code_challenge: challenge, code_challenge_method: "S256", scope: "applications:read applications:write", state: "xyz",
    })
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.req.scopes).toEqual(["applications:read", "applications:write"])
    const code = await issueAuthorizationCode("u1", v.req)

    // 3. Wrong verifier fails; right one gets tokens
    const bad = await token(form({ grant_type: "authorization_code", client_id: client.client_id, code, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_verifier: b64url(randomBytes(32)) }))
    expect(bad.status).toBe(400)
    const good = await token(form({ grant_type: "authorization_code", client_id: client.client_id, code, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_verifier: verifier }))
    expect(good.status).toBe(200)
    expect(good.headers.get("cache-control")).toBe("no-store")
    const t1 = await good.json()
    expect(t1.token_type).toBe("Bearer")
    expect(t1.access_token).toMatch(/^ispo_/)
    expect(t1.scope).toBe("applications:read applications:write")

    // 4. The access token works on /api/mcp
    const initRes = await mcp(init(t1.access_token))
    expect(initRes.status).toBe(200)

    // 5. Refresh rotates; the old refresh token stops working
    const r2 = await token(form({ grant_type: "refresh_token", client_id: client.client_id, refresh_token: t1.refresh_token }))
    expect(r2.status).toBe(200)
    const t2 = await r2.json()
    expect(t2.access_token).not.toBe(t1.access_token)
    expect((await token(form({ grant_type: "refresh_token", client_id: client.client_id, refresh_token: t1.refresh_token }))).status).toBe(400)
    expect((await mcp(init(t1.access_token))).status).toBe(401)
    expect((await mcp(init(t2.access_token))).status).toBe(200)

    // 6. Re-using the authorization code is refused and revokes what it issued
    const reuse = await token(form({ grant_type: "authorization_code", client_id: client.client_id, code, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_verifier: verifier }))
    expect(reuse.status).toBe(400)
    expect((await mcp(init(t2.access_token))).status).toBe(401)
  })

  it("revokes tokens on request", async () => {
    const reg = await (await register(new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"] }),
    }))).json()
    const verifier = b64url(randomBytes(32))
    const v = await validateAuthorizeRequest({ response_type: "code", client_id: reg.client_id, code_challenge: b64url(createHash("sha256").update(verifier).digest()), code_challenge_method: "S256" })
    if (!v.ok) throw new Error("invalid")
    const code = await issueAuthorizationCode("u1", v.req)
    const t = await (await token(form({ grant_type: "authorization_code", client_id: reg.client_id, code, code_verifier: verifier }))).json()
    expect((await mcp(init(t.access_token))).status).toBe(200)
    const rv = await revoke(new Request(`${ORIGIN}/api/oauth/revoke`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `token=${t.refresh_token}` }))
    expect(rv.status).toBe(200)
    expect((await mcp(init(t.access_token))).status).toBe(401)
  })

  it("rejects unsafe registrations and bad authorize requests", async () => {
    const evil = await register(new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "x", redirect_uris: ["http://evil.example.com/cb"] }),
    }))
    expect(evil.status).toBe(400)
    const secret = await register(new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["https://ok.example/cb"], token_endpoint_auth_method: "client_secret_basic" }),
    }))
    expect(secret.status).toBe(400)

    const reg = await (await register(new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: ["https://ok.example/cb"] }),
    }))).json()
    expect(reg.client_name).toBe("AI app")
    // Unknown client → shown on page, never redirected
    expect(await validateAuthorizeRequest({ client_id: "nope" })).toMatchObject({ ok: false, display: expect.any(String) })
    // Mismatched redirect → shown on page
    expect(await validateAuthorizeRequest({ client_id: reg.client_id, redirect_uri: "https://other.example/cb" })).toMatchObject({ ok: false, display: expect.any(String) })
    // No PKCE → error sent back to the client
    expect(await validateAuthorizeRequest({ client_id: reg.client_id, response_type: "code" })).toMatchObject({ ok: false, redirect: "https://ok.example/cb", error: "invalid_request" })
    // Expired code
    const verifier = b64url(randomBytes(32))
    const v = await validateAuthorizeRequest({ client_id: reg.client_id, response_type: "code", code_challenge: b64url(createHash("sha256").update(verifier).digest()), code_challenge_method: "S256" })
    if (!v.ok) throw new Error("invalid")
    const code = await issueAuthorizationCode("u1", v.req)
    db.oAuthCode[0].expiresAt = new Date(Date.now() - 1000)
    const expired = await token(form({ grant_type: "authorization_code", client_id: reg.client_id, code, code_verifier: verifier }))
    expect(expired.status).toBe(400)
    expect((await expired.json()).error_description).toContain("expired")
  })
})
