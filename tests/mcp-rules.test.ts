import { describe, expect, it, vi } from "vitest"
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
import { applicationKey, canMoveStatus, ApplicationInputSchema } from "@/lib/services/applications"

describe("status rules", () => {
  it("allows forward moves and closing, blocks going backwards", () => {
    expect(canMoveStatus("SAVED", "APPLIED")).toBe(true)
    expect(canMoveStatus("APPLIED", "INTERVIEWING")).toBe(true)
    expect(canMoveStatus("INTERVIEWING", "OFFER")).toBe(true)
    expect(canMoveStatus("INTERVIEWING", "REJECTED")).toBe(true)
    expect(canMoveStatus("APPLIED", "WITHDRAWN")).toBe(true)
    expect(canMoveStatus("INTERVIEWING", "APPLIED")).toBe(false)
    expect(canMoveStatus("OFFER", "SCREENING")).toBe(false)
    expect(canMoveStatus("REJECTED", "INTERVIEWING")).toBe(false)
    expect(canMoveStatus("APPLIED", "APPLIED")).toBe(true)
  })
})

describe("application keys (duplicate protection)", () => {
  it("gives the same key to the same job with tracking parameters", () => {
    const a = applicationKey({ company: "Acme", role: "Dev", url: "https://www.linkedin.com/jobs/view/42/?refId=x&trackingId=y" })
    const b = applicationKey({ company: "ACME Inc", role: "Developer", url: "https://www.linkedin.com/jobs/view/42" })
    expect(a).toBe(b)
  })
  it("falls back to externalId, then company + role (case-insensitive)", () => {
    expect(applicationKey({ company: "A", role: "B", externalId: "row-7" })).toBe(applicationKey({ company: "X", role: "Y", externalId: "row-7" }))
    expect(applicationKey({ company: "Erasmith", role: "React Developer" })).toBe(applicationKey({ company: "erasmith", role: "react developer" }))
    expect(applicationKey({ company: "Erasmith", role: "React Developer" })).not.toBe(applicationKey({ company: "Erasmith", role: "Java Developer" }))
  })
  it("validates application input", () => {
    expect(ApplicationInputSchema.safeParse({ company: "A", role: "B" }).success).toBe(true)
    expect(ApplicationInputSchema.safeParse({ company: "", role: "B" }).success).toBe(false)
    expect(ApplicationInputSchema.safeParse({ company: "A", role: "B", appliedOn: "28/11/2026" }).success).toBe(false)
    expect(ApplicationInputSchema.safeParse({ company: "A", role: "B", status: "HIRED" }).success).toBe(false)
  })
})

describe("data hygiene", () => {
  it("drops junk skills like command-line flags", async () => {
    const { normaliseSkills, isPlausibleSkill } = await import("@/lib/skills")
    expect(isPlausibleSkill("--decision")).toBe(false)
    expect(isPlausibleSkill("React")).toBe(true)
    expect(normaliseSkills(["React", "--decision", "  ", "-", "Node.js"])).toEqual(expect.arrayContaining(["React", "Node.js"]))
    expect(normaliseSkills(["--decision"])).toEqual([])
  })

  it("ignores junk skills already stored in market data", async () => {
    const { computeMarket } = await import("@/lib/market")
    const m = computeMarket({ userSkills: ["React"], signals: [
      { decision: "SKIPPED", blocker: "Skills", expBand: "1–2 yrs", skills: ["--decision"] },
      { decision: "SKIPPED", blocker: "Skills", expBand: "1–2 yrs", skills: ["Python", "React"] },
    ] })
    expect(m.skillDemand.map((s) => s.skill)).not.toContain("--decision")
    expect(m.learnNext.map((s) => s.skill)).not.toContain("--decision")
  })
})
