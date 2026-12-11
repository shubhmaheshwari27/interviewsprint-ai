import { beforeEach, describe, expect, it, vi } from "vitest"
import { FeedbackInputSchema, cleanPagePath, isFeedbackAdmin } from "@/lib/feedback"

describe("feedback rules", () => {
  it("validates input and drops empty optional fields", () => {
    const ok = FeedbackInputSchema.safeParse({
      category: "BUG", title: "Export button fails", description: "Clicking export shows an error.", link: "", contactEmail: " ",
    })
    expect(ok.success).toBe(true)
    if (ok.success) {
      expect(ok.data.link).toBeUndefined()
      expect(ok.data.contactEmail).toBeUndefined()
    }
    expect(FeedbackInputSchema.safeParse({ category: "SPAM", title: "Hello there", description: "Long enough text" }).success).toBe(false)
    expect(FeedbackInputSchema.safeParse({ category: "IDEA", title: "Hi", description: "Long enough text" }).success).toBe(false)
    expect(FeedbackInputSchema.safeParse({ category: "IDEA", title: "Dark mode", description: "Long enough", link: "javascript:alert(1)" }).success).toBe(false)
    expect(FeedbackInputSchema.safeParse({ category: "IDEA", title: "Dark mode", description: "Long enough", contactEmail: "nope" }).success).toBe(false)
  })

  it("recognises admins from ADMIN_EMAILS, case-insensitively", () => {
    expect(isFeedbackAdmin("Owner@Example.com", "a@b.c, owner@example.com")).toBe(true)
    expect(isFeedbackAdmin("someone@example.com", "owner@example.com")).toBe(false)
    expect(isFeedbackAdmin("owner@example.com", "")).toBe(false)
    expect(isFeedbackAdmin(null, "owner@example.com")).toBe(false)
  })

  it("keeps only a same-site path for the page", () => {
    expect(cleanPagePath("/dashboard/applications?q=secret#x")).toBe("/dashboard/applications")
    expect(cleanPagePath("https://evil.example/")).toBeUndefined()
    expect(cleanPagePath("//evil.example/")).toBeUndefined()
  })
})

// ─── Server actions with an in-memory database ──────────────────────────────
const db = vi.hoisted(() => ({
  user: { id: "u1", isDemo: false } as { id: string; isDemo: boolean } | null,
  email: "user@example.com" as string | null,
  feedback: [] as any[],
  votes: [] as { feedbackId: string; userId: string }[],
}))

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/auth", () => ({ auth: async () => (db.email ? { user: { email: db.email } } : null) }))
vi.mock("@/lib/session-user", () => ({
  requireWritableUser: async () =>
    !db.user ? { error: "Unauthorized" } : db.user.isDemo ? { error: "Demo is read-only" } : { id: db.user.id },
}))
vi.mock("@/lib/prisma", () => {
  const voteKey = (w: any) => w.feedbackId_userId
  const feedback = {
    count: async ({ where }: any) => db.feedback.filter((f) => f.userId === where.userId && f.createdAt >= where.createdAt.gte).length,
    create: async ({ data }: any) => {
      const row = { id: `f${db.feedback.length + 1}`, createdAt: new Date(), status: "OPEN", ...data, votes: undefined }
      db.feedback.push(row)
      if (data.votes?.create) db.votes.push({ feedbackId: row.id, userId: data.votes.create.userId })
      return { id: row.id }
    },
    findUnique: async ({ where }: any) => db.feedback.find((f) => f.id === where.id) ?? null,
    update: async ({ where, data }: any) => {
      const row = db.feedback.find((f) => f.id === where.id)
      if (!row) throw new Error("not found")
      if (data.voteCount?.increment) row.voteCount += data.voteCount.increment
      if (data.status) row.status = data.status
      return row
    },
  }
  const feedbackVote = {
    findUnique: async ({ where }: any) => db.votes.find((v) => v.feedbackId === voteKey(where).feedbackId && v.userId === voteKey(where).userId) ?? null,
    create: async ({ data }: any) => void db.votes.push(data),
    delete: async ({ where }: any) => {
      const k = voteKey(where)
      db.votes.splice(db.votes.findIndex((v) => v.feedbackId === k.feedbackId && v.userId === k.userId), 1)
    },
  }
  const prisma = { feedback, feedbackVote, $transaction: async (fn: any) => fn({ feedback, feedbackVote }) }
  return { prisma }
})

import { setFeedbackStatus, submitFeedback, toggleFeedbackVote } from "@/actions/feedback"

const form = (o: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(o)) f.set(k, v)
  return f
}
const valid = { category: "FEATURE", title: "Export to Excel", description: "Let me export all applications to a spreadsheet." }

describe("feedback actions", () => {
  beforeEach(() => {
    db.user = { id: "u1", isDemo: false }
    db.email = "user@example.com"
    db.feedback.length = 0
    db.votes.length = 0
    delete process.env.ADMIN_EMAILS
  })

  it("creates an item with the author's vote", async () => {
    const r = await submitFeedback(form({ ...valid, page: "/dashboard/analytics?x=1" }))
    expect(r.success).toBe(true)
    expect(db.feedback[0]).toMatchObject({ title: "Export to Excel", voteCount: 1, page: "/dashboard/analytics", link: null })
    expect(db.votes).toEqual([{ feedbackId: "f1", userId: "u1" }])
  })

  it("refuses the demo account and invalid input", async () => {
    db.user = { id: "demo", isDemo: true }
    expect((await submitFeedback(form(valid))).success).toBe(false)
    db.user = { id: "u1", isDemo: false }
    const bad = await submitFeedback(form({ ...valid, title: "Hi" }))
    expect(bad.success).toBe(false)
    expect(db.feedback).toHaveLength(0)
  })

  it("limits submissions to 5 a day", async () => {
    for (let i = 0; i < 5; i++) expect((await submitFeedback(form(valid))).success).toBe(true)
    const sixth = await submitFeedback(form(valid))
    expect(sixth.success).toBe(false)
    expect(db.feedback).toHaveLength(5)
  })

  it("toggles a vote on and off, one per user", async () => {
    await submitFeedback(form(valid))
    db.user = { id: "u2", isDemo: false }
    const on = await toggleFeedbackVote("f1")
    expect(on).toEqual({ success: true, data: { voted: true, voteCount: 2 } })
    const off = await toggleFeedbackVote("f1")
    expect(off).toEqual({ success: true, data: { voted: false, voteCount: 1 } })
    expect(db.votes).toHaveLength(1)
    expect((await toggleFeedbackVote("missing")).success).toBe(false)
  })

  it("lets only admins change the status", async () => {
    await submitFeedback(form(valid))
    expect((await setFeedbackStatus("f1", "PLANNED")).success).toBe(false)
    process.env.ADMIN_EMAILS = "owner@example.com"
    db.email = "owner@example.com"
    expect((await setFeedbackStatus("f1", "PLANNED")).success).toBe(true)
    expect(db.feedback[0].status).toBe("PLANNED")
    expect((await setFeedbackStatus("f1", "SHIPPED")).success).toBe(false)
  })
})
