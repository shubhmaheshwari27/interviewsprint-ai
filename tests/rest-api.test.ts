import { beforeEach, describe, expect, it, vi } from "vitest"

/** REST endpoint for scripts: token auth, validation, and the same sync service as the connector. */
const { calls, authResult } = vi.hoisted(() => ({
  calls: { sync: [] as any[], list: [] as any[], log: [] as any[] },
  authResult: { value: null as any },
}))

const caller = (over: any = {}) => ({
  user: { id: "u1", name: "Test", skills: [], isDemo: false },
  scopes: ["applications:read", "applications:write", "ai:run"],
  client: "My script",
  kind: "token",
  ...over,
})

vi.mock("@/lib/mcp/auth", () => ({ authenticateMcp: async () => authResult.value }))

vi.mock("@/lib/api-auth", () => ({
  corsHeaders: () => ({}),
  json: (_req: Request, body: unknown, status = 200) => Response.json(body, { status }),
}))

vi.mock("@/lib/services/insights", () => ({
  logActivity: async (...args: any[]) => void calls.log.push(args),
}))

vi.mock("@/lib/services/applications", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/applications")>()
  return {
    ...real,
    syncApplications: async (userId: string, items: any[], opts: any) => {
      calls.sync.push({ userId, items, opts })
      return { dryRun: !!opts.dryRun, created: items.length, updated: 0, unchanged: 0, skipped: 0, truncated: 0, results: [] }
    },
    listApplications: async (userId: string, filter: any) => {
      calls.list.push({ userId, filter })
      return { total: 0, offset: 0, nextOffset: null, applications: [] }
    },
  }
})

import { GET, POST } from "@/app/api/v1/applications/route"

const post = (body: unknown) =>
  POST(new Request("https://x.test/api/v1/applications", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }))

describe("REST /api/v1/applications", () => {
  beforeEach(() => {
    calls.sync.length = 0
    calls.list.length = 0
    calls.log.length = 0
    authResult.value = caller()
  })

  it("rejects requests without a valid token", async () => {
    authResult.value = { error: "Missing or invalid token.", status: 401 }
    const res = await post({ applications: [{ company: "A", role: "B" }] })
    expect(res.status).toBe(401)
    expect(calls.sync).toHaveLength(0)
  })

  it("needs the write permission, and refuses the demo account", async () => {
    authResult.value = caller({ scopes: ["applications:read"] })
    expect((await post({ applications: [{ company: "A", role: "B" }] })).status).toBe(403)
    authResult.value = caller({ user: { id: "demo", name: "Demo", skills: [], isDemo: true } })
    expect((await post({ applications: [{ company: "A", role: "B" }] })).status).toBe(403)
    expect(calls.sync).toHaveLength(0)
    // Reading is fine for the demo account.
    expect((await GET(new Request("https://x.test/api/v1/applications"))).status).toBe(200)
  })

  it("syncs applications and logs the change", async () => {
    const res = await post({ applications: [{ company: "Acme", role: "Full Stack Developer", url: "https://jobs.acme.dev/1" }] })
    expect(res.status).toBe(200)
    expect((await res.json()).created).toBe(1)
    expect(calls.sync[0]).toMatchObject({ userId: "u1", opts: { who: "My script", source: "API" } })
    expect(calls.log).toHaveLength(1)
  })

  it("does not log a dry run", async () => {
    const res = await post({ applications: [{ company: "Acme", role: "Dev" }], dryRun: true })
    expect((await res.json()).dryRun).toBe(true)
    expect(calls.log).toHaveLength(0)
  })

  it("validates the body", async () => {
    expect((await post({})).status).toBe(400)
    expect((await post({ applications: [{ company: "", role: "Dev" }] })).status).toBe(400)
    expect((await post({ applications: Array.from({ length: 101 }, (_, i) => ({ company: `C${i}`, role: "Dev" })) })).status).toBe(400)
    expect(calls.sync).toHaveLength(0)
  })

  it("lists with filters from the query string", async () => {
    const res = await GET(new Request("https://x.test/api/v1/applications?status=applied,screening&search=acme&limit=10"))
    expect(res.status).toBe(200)
    expect(calls.list[0].filter).toMatchObject({ status: ["APPLIED", "SCREENING"], search: "acme", limit: 10 })
  })

  it("rejects an unknown status", async () => {
    const res = await GET(new Request("https://x.test/api/v1/applications?status=HIRED"))
    expect(res.status).toBe(400)
  })
})
