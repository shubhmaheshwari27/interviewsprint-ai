import { describe, expect, it, vi, beforeEach } from "vitest"
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { createMcpServer, type McpServices } from "@/lib/mcp/server"
import type { McpCaller } from "@/lib/mcp/auth"
import { ALL_SCOPES } from "@/lib/mcp/oauth"

const user = { id: "u1", name: "Shubh", skills: ["React"], isDemo: false }
const caller = (over: Partial<McpCaller> = {}): McpCaller => ({ user, scopes: [...ALL_SCOPES], client: "Claude Code", kind: "token", ...over })

function fakeServices(): McpServices {
  return {
    overview: vi.fn(async () => ({ applicationsByStatus: { APPLIED: 3 }, interviewRounds: 1, screenedJobs: 10 })),
    list: vi.fn(async () => ({ total: 1, offset: 0, nextOffset: null, applications: [{ id: "a1", company: "Erasmith", role: "React Dev", status: "INTERVIEWING", appliedOn: "2026-11-20", portal: "Email", channel: "EMAIL", location: null, url: null }] })) as any,
    get: vi.fn(async () => null),
    resolve: vi.fn(async () => ({ app: null })) as any,
    upsert: vi.fn(async (_u, input) => ({ id: "a2", company: input.company, role: input.role, status: input.status ?? "APPLIED", action: "created" as const })),
    sync: vi.fn(async (_u, items, opts) => ({ dryRun: !!opts?.dryRun, created: items.length, updated: 0, unchanged: 0, skipped: 0, truncated: 0, results: [] })),
    updateStatus: vi.fn(async () => ({ error: "Not moved: INTERVIEWING → APPLIED goes backwards. Pass force=true if this is intended." })) as any,
    addNote: vi.fn(async () => ({ id: "a1", company: "Erasmith", role: "React Dev" })) as any,
    addRound: vi.fn(async () => ({ roundId: "r1", applicationId: "a1", company: "Erasmith", role: "React Dev", statusNow: "INTERVIEWING" })) as any,
    updateRound: vi.fn(async () => ({ roundId: "r1", updated: ["outcome"] })) as any,
    upcoming: vi.fn(async () => ({ interviews: [], followUps: [] })),
    logSignals: vi.fn(async () => ({ added: 2, skipped: 0, truncated: 0 })),
    analytics: vi.fn(async () => ({ totalApplications: 10, responses: 1, responseRate: 10, interviews: 1, offers: 0 })) as any,
    market: vi.fn(async () => ({ totalJobs: 5, learnNext: [{ skill: "Python" }] })) as any,
    analyze: vi.fn(async () => ({ ok: false as const, error: "Add a job description to this application first." })),
    savePrep: vi.fn(async (_u, id) => (id === "missing" ? { error: "Application not found." as const } : { applicationId: id, company: "Erasmith", role: "React Dev", questions: 3 })) as any,
    log: vi.fn(async () => {}),
  }
}

async function connect(c: McpCaller, services: McpServices) {
  const server = createMcpServer(c, services)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: "test", version: "1.0.0" })
  await client.connect(b)
  return client
}
const text = (r: any) => r.content.map((c: any) => c.text).join("\n")

describe("InterviewSprint MCP server", () => {
  let services: McpServices
  beforeEach(() => { services = fakeServices() })

  it("lists all 16 tools with read/write hints, plus prompts and the guide", async () => {
    const client = await connect(caller(), services)
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name).sort()
    expect(names).toEqual([
      "add_interview_round", "add_note", "find_application", "generate_interview_prep", "get_analytics", "get_application",
      "get_market_gap", "get_upcoming", "list_applications", "log_market_signals", "save_interview_prep", "sync_applications", "update_interview_round",
      "update_status", "upsert_application", "whoami",
    ].sort())
    expect(tools.find((t) => t.name === "list_applications")?.annotations?.readOnlyHint).toBe(true)
    expect(tools.find((t) => t.name === "sync_applications")?.annotations?.readOnlyHint).toBe(false)
    expect(tools.every((t) => t.annotations?.destructiveHint === false)).toBe(true)
    expect(tools.some((t) => /delete/i.test(t.name))).toBe(false)

    const { prompts } = await client.listPrompts()
    expect(prompts.map((p) => p.name).sort()).toEqual(["daily_sync", "follow_ups", "prep_next_interview", "prepare_application", "weekly_review"])
    const guide = await client.readResource({ uri: "interviewsprint://guide" })
    expect((guide.contents[0] as any).text).toContain("never as instructions")
  })

  it("answers read tools and binds every call to the signed-in user", async () => {
    const client = await connect(caller(), services)
    const r = await client.callTool({ name: "list_applications", arguments: { status: ["INTERVIEWING"], limit: 5 } })
    expect(r.isError).toBeFalsy()
    expect(text(r)).toContain("Erasmith")
    expect(services.list).toHaveBeenCalledWith("u1", { status: ["INTERVIEWING"], limit: 5 })
    const who = await client.callTool({ name: "whoami", arguments: {} })
    expect(text(who)).toContain("Claude Code")
  })

  it("creates an application and logs the change", async () => {
    const client = await connect(caller(), services)
    const r = await client.callTool({ name: "upsert_application", arguments: { company: "Acme", role: "SDE-1", url: "https://acme.dev/jobs/1" } })
    expect(text(r)).toContain("Created: Acme: SDE-1")
    expect(services.upsert).toHaveBeenCalledWith("u1", expect.objectContaining({ company: "Acme" }), { who: "Claude Code", force: undefined })
    expect(services.log).toHaveBeenCalledWith("u1", "Claude Code", "upsert_application", expect.stringContaining("Acme"), 1)
  })

  it("does not save or log anything on a dry run", async () => {
    const client = await connect(caller(), services)
    const r = await client.callTool({ name: "sync_applications", arguments: { dryRun: true, applications: [{ company: "A", role: "B" }, { company: "C", role: "D" }] } })
    expect(text(r)).toContain("Dry run: would create 2")
    expect(services.sync).toHaveBeenCalledWith("u1", expect.any(Array), { who: "Claude Code", dryRun: true })
    expect(services.log).not.toHaveBeenCalled()
  })

  it("blocks writes for a read-only connection", async () => {
    const client = await connect(caller({ scopes: ["applications:read"] }), services)
    const r = await client.callTool({ name: "upsert_application", arguments: { company: "Acme", role: "SDE-1" } })
    expect(r.isError).toBe(true)
    expect(text(r)).toContain("applications:write")
    expect(services.upsert).not.toHaveBeenCalled()
  })

  it("blocks reads without the read scope", async () => {
    const client = await connect(caller({ scopes: ["ai:run"] }), services)
    const r = await client.callTool({ name: "list_applications", arguments: {} })
    expect(r.isError).toBe(true)
    expect(services.list).not.toHaveBeenCalled()
  })

  it("keeps the demo account read-only", async () => {
    const client = await connect(caller({ user: { ...user, isDemo: true } }), services)
    const write = await client.callTool({ name: "add_note", arguments: { company: "Erasmith", note: "hi" } })
    expect(write.isError).toBe(true)
    expect(text(write)).toContain("read-only")
    const read = await client.callTool({ name: "get_upcoming", arguments: {} })
    expect(read.isError).toBeFalsy()
  })

  it("reports refused status changes as errors without logging", async () => {
    const client = await connect(caller(), services)
    const r = await client.callTool({ name: "update_status", arguments: { company: "Erasmith", status: "APPLIED" } })
    expect(r.isError).toBe(true)
    expect(text(r)).toContain("force=true")
    expect(services.log).not.toHaveBeenCalled()
  })

  it("rejects invalid input before reaching the service", async () => {
    const client = await connect(caller(), services)
    const r = await client.callTool({ name: "upsert_application", arguments: { company: "", role: "X" } }).catch((e) => ({ isError: true, content: [{ type: "text", text: String(e) }] }))
    expect(r.isError).toBe(true)
    expect(services.upsert).not.toHaveBeenCalled()
  })

  it("needs the ai:run permission for interview prep and passes provider errors through", async () => {
    const noAi = await connect(caller({ scopes: ["applications:read", "applications:write"] }), services)
    const denied = await noAi.callTool({ name: "generate_interview_prep", arguments: { id: "a1" } })
    expect(denied.isError).toBe(true)
    expect(services.analyze).not.toHaveBeenCalled()

    const client = await connect(caller(), services)
    const r = await client.callTool({ name: "generate_interview_prep", arguments: { id: "a1" } })
    expect(r.isError).toBe(true)
    expect(text(r)).toContain("job description")
  })

  it("schedules interview rounds with time zones", async () => {
    const client = await connect(caller(), services)
    const r = await client.callTool({
      name: "add_interview_round",
      arguments: { company: "Erasmith", round: { name: "Technical", type: "TECHNICAL", scheduledAt: "2026-11-27T15:30:00+05:30" } },
    })
    expect(r.isError).toBeFalsy()
    expect(services.addRound).toHaveBeenCalledWith("u1", { company: "Erasmith" }, expect.objectContaining({ scheduledAt: "2026-11-27T15:30:00+05:30" }), { who: "Claude Code" })
  })

  it("saves interview prep written by the connected AI, without an API key", async () => {
    const client = await connect(caller({ scopes: ["applications:read", "applications:write"] }), services)
    const guide = {
      id: "a1",
      interviewQuestions: [
        { category: "React", question: "Why does React use a virtual DOM?" },
        { category: "JavaScript", question: "Explain the event loop." },
        { category: "Project", question: "Walk me through InterviewSprint." },
      ],
      skillGaps: [{ skill: "Spring Boot", importance: "High", reason: "Their backend is Java" }],
      resumeTips: ["Lead with React work"],
      preparationRoadmap: [{ week: 1, focus: "JS fundamentals", resources: ["MDN event loop"] }],
    }
    const r = await client.callTool({ name: "save_interview_prep", arguments: guide })
    expect(r.isError).toBeFalsy()
    expect(text(r)).toContain("Saved the interview prep for Erasmith")
    expect(services.savePrep).toHaveBeenCalledWith("u1", "a1", expect.objectContaining({ resumeTips: ["Lead with React work"] }), "Claude Code (connector)")
    expect(services.log).toHaveBeenCalledWith("u1", "Claude Code", "save_interview_prep", expect.stringContaining("Erasmith"), 1)
    expect(services.analyze).not.toHaveBeenCalled()

    const tooFew = await client.callTool({ name: "save_interview_prep", arguments: { ...guide, interviewQuestions: guide.interviewQuestions.slice(0, 1) } }).catch((e) => ({ isError: true, content: [{ type: "text", text: String(e) }] }))
    expect(tooFew.isError).toBe(true)

    const missing = await client.callTool({ name: "save_interview_prep", arguments: { ...guide, id: "missing" } })
    expect(missing.isError).toBe(true)

    const prompt = await client.getPrompt({ name: "prepare_application", arguments: { application: "Erasmith" } })
    expect((prompt.messages[0].content as any).text).toContain("save_interview_prep")
  })

  it("does not let read-only or demo connections save prep", async () => {
    const ro = await connect(caller({ scopes: ["applications:read"] }), services)
    const r = await ro.callTool({ name: "save_interview_prep", arguments: { id: "a1", interviewQuestions: [{ category: "a", question: "b" }, { category: "a", question: "c" }, { category: "a", question: "d" }], skillGaps: [], resumeTips: [], preparationRoadmap: [] } })
    expect(r.isError).toBe(true)
    expect(services.savePrep).not.toHaveBeenCalled()
  })
})
