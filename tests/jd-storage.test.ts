import { describe, expect, it, vi, beforeEach } from "vitest"

/** Saves keep only the compact digest: the full job description never reaches the database. */
const { rows } = vi.hoisted(() => ({ rows: [] as Record<string, any>[] }))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    application: {
      findUnique: async ({ where }: any) => rows.find((r) => r.externalKey === where.userId_externalKey.externalKey) ?? null,
      create: async ({ data }: any) => {
        const row = { id: `app-${rows.length + 1}`, status: data.status, ...data }
        rows.push(row)
        return row
      },
      update: async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id)!, data),
    },
  },
}))

import { upsertApplication } from "@/lib/services/applications"

const LONG_JD = `${"We are a great company with a great culture. ".repeat(60)}
- 3+ years of experience building React and Node.js apps
- Strong knowledge of PostgreSQL and REST APIs
Remote role, full-time.`

describe("token-light storage", () => {
  beforeEach(() => rows.splice(0))

  it("stores a digest, not the full text", async () => {
    await upsertApplication("u1", { company: "Acme", role: "Full Stack Engineer", url: "https://jobs.acme.dev/1", jobDescription: LONG_JD })
    const row = rows[0]
    expect(row.jobDescription).toBeUndefined()
    expect(row.jdDigest.skills).toEqual(expect.arrayContaining(["React", "Node.js", "SQL", "REST APIs"]))
    expect(row.jdDigest.experience).toBe("3+ yrs")
    expect(row.jdDigest.workMode).toBe("Remote")
    expect(JSON.stringify(row.jdDigest).length).toBeLessThan(LONG_JD.length / 3)
    expect(row.techStack).toContain("React")
  })

  it("accepts a summary written by the AI client and clears legacy text on update", async () => {
    rows.push({ id: "app-1", externalKey: null, status: "APPLIED", notes: null, companyName: "Beta", roleTitle: "Dev", jobDescription: "old full text" })
    const { applicationKey } = await import("@/lib/services/applications")
    rows[0].externalKey = applicationKey({ company: "Beta", role: "Dev" })
    const r = await upsertApplication("u1", { company: "Beta", role: "Dev", jd: { skills: ["Java", "spring"], experience: "1–3 yrs", keyPoints: ["Build Spring Boot services"] } })
    expect(r.action).toBe("updated")
    expect(rows[0].jobDescription).toBeNull()
    expect(rows[0].jdDigest).toMatchObject({ experience: "1–3 yrs", keyPoints: ["Build Spring Boot services"] })
    expect(rows[0].jdDigest.skills).toEqual(expect.arrayContaining(["Java", "Spring Boot"]))
  })

  it("reports unchanged when the same application is sent again", async () => {
    const input = {
      company: "Gamma", role: "Full Stack Programmer", url: "https://jobs.gamma.dev/7", portal: "GulfNaukri",
      location: "Dubai, UAE", salary: "AED 8,500", notes: "Applied by user", jobDescription: LONG_JD,
    }
    expect((await upsertApplication("u1", input)).action).toBe("created")
    // Postgres JSONB returns keys in its own order; that must not count as a change.
    rows[0].jdDigest = Object.fromEntries(Object.entries(rows[0].jdDigest).reverse())
    const again = await upsertApplication("u1", input)
    expect(again.action).toBe("unchanged")
    expect(rows).toHaveLength(1)
    expect((await upsertApplication("u1", { ...input, location: "Abu Dhabi, UAE" })).action).toBe("updated")
    expect(rows[0].location).toBe("Abu Dhabi, UAE")
  })
})
