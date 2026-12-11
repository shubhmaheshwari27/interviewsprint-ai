import { z } from "zod"
import type { ApplicationChannel, ApplicationStatus, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { canonicalJobUrl, jobExternalKey, portalFromUrl } from "@/lib/extension-jobs"
import { stableKey, normalisePortal } from "@/lib/import"
import { normaliseSkills } from "@/lib/skills"
import { JdSummaryInputSchema, buildJdDigest, digestFromSummary, readDigest, techStackOf, type JdDigest } from "@/lib/jd-digest"

/**
 * Application service: the single place that reads and writes a user's
 * applications for the AI connector (MCP) and the browser extension.
 * Every function takes the user id from the authenticated caller, never from
 * tool input, so one user can never touch another user's data.
 */

export const STATUSES = ["SAVED", "APPLIED", "SCREENING", "INTERVIEWING", "OFFER", "REJECTED", "WITHDRAWN"] as const
export const StatusSchema = z.enum(STATUSES)
export const ChannelSchema = z.enum(["PORTAL", "EMAIL", "REFERRAL", "OTHER"])

const RANK: Record<ApplicationStatus, number> = {
  SAVED: 0, APPLIED: 1, SCREENING: 2, INTERVIEWING: 3, OFFER: 4, REJECTED: 5, WITHDRAWN: 5,
}

/**
 * Whether a status change is allowed without `force`.
 * Forward moves are fine; Rejected/Withdrawn can be reached from anywhere;
 * going backwards (e.g. Interviewing → Applied) or leaving a closed state needs force.
 */
export function canMoveStatus(from: ApplicationStatus, to: ApplicationStatus): boolean {
  if (from === to) return true
  if (to === "REJECTED" || to === "WITHDRAWN") return true
  if (from === "REJECTED" || from === "WITHDRAWN") return false
  return RANK[to] > RANK[from]
}

const optionalText = (max: number) => z.string().trim().max(max).optional()

/** One application as an AI client describes it. Only company and role are required. */
export const ApplicationInputSchema = z.object({
  company: z.string().trim().min(1).max(100).describe("Company name"),
  role: z.string().trim().min(1).max(100).describe("Role / job title"),
  url: z.string().trim().url().max(500).optional().describe("Job posting URL (used to avoid duplicates)"),
  status: StatusSchema.optional().describe("Defaults to APPLIED for new applications"),
  appliedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional().describe("Date applied, YYYY-MM-DD"),
  portal: optionalText(50).describe("Where you applied: LinkedIn, Naukri, Wellfound, Email, Referral, Company site…"),
  channel: ChannelSchema.optional().describe("PORTAL, EMAIL, REFERRAL or OTHER (inferred from portal when missing)"),
  location: optionalText(150),
  salary: optionalText(50).describe("Salary range as text, e.g. '6-9 LPA'"),
  jd: JdSummaryInputSchema.optional().describe("Preferred: a short summary of the job (skills, experience, up to 5 key points). Cheaper than sending the full text."),
  jobDescription: z.string().max(10_000).optional().describe("Raw job description text, only if you have no summary. The server reduces it to a short digest and does not store the full text."),
  contact: optionalText(200).describe("Recruiter / contact name or email"),
  notes: optionalText(2000),
  externalId: optionalText(120).describe("Your own stable id for this job, if there is no URL"),
})
export type ApplicationInput = z.infer<typeof ApplicationInputSchema>

/** Digest from what the client sent: its own summary wins, raw text is reduced on the server. */
export function jdDigestFromInput(input: Pick<ApplicationInput, "role" | "jd" | "jobDescription">): JdDigest | null {
  const fromText = input.jobDescription ? buildJdDigest({ role: input.role, text: input.jobDescription }) : null
  if (!input.jd || Object.keys(input.jd).length === 0) return fromText
  const fromSummary = digestFromSummary(input.jd, input.role)
  if (!fromText) return fromSummary
  return {
    ...fromText,
    ...(fromSummary.experience ? { experience: fromSummary.experience } : {}),
    ...(fromSummary.workMode ? { workMode: fromSummary.workMode } : {}),
    ...(fromSummary.employment ? { employment: fromSummary.employment } : {}),
    ...(fromSummary.education ? { education: fromSummary.education } : {}),
    ...(fromSummary.keyPoints.length ? { keyPoints: fromSummary.keyPoints } : {}),
    skills: [...new Set([...fromText.skills, ...fromSummary.skills])].sort().slice(0, 30),
  }
}

/** The key that makes saves idempotent: the canonical job URL, else an id you supply, else company + role. */
export function applicationKey(input: Pick<ApplicationInput, "url" | "externalId" | "company" | "role">): string {
  if (input.url) return jobExternalKey(input.url)
  if (input.externalId) return stableKey("ext", input.externalId)
  return stableKey("app", input.company, input.role)
}

function channelAndPortal(input: ApplicationInput): { portal: string; channel: ApplicationChannel } {
  if (input.portal) {
    const n = normalisePortal(input.portal)
    return { portal: n.portal, channel: input.channel ?? n.channel }
  }
  if (input.url) return { portal: portalFromUrl(input.url), channel: input.channel ?? "PORTAL" }
  return { portal: "Other", channel: input.channel ?? "OTHER" }
}

/** JSON with sorted keys: Postgres JSONB doesn't keep key order, so compare this way. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v
  )
}

const stamp = (who: string) => `[${new Date().toISOString().slice(0, 10)} · ${who}]`

function mergeNotes(existing: string | null, add: string | undefined, who: string): string | undefined {
  if (!add?.trim()) return undefined
  // Idempotent: re-sending the same note (e.g. a repeated sync) doesn't append it again.
  if (existing?.includes(add.trim())) return undefined
  const line = `${stamp(who)} ${add.trim()}`
  const merged = existing ? `${existing}\n${line}` : line
  return merged.slice(-5000)
}

export type UpsertResult = {
  id: string
  company: string
  role: string
  status: ApplicationStatus
  action: "created" | "updated" | "unchanged" | "skipped"
  note?: string
}

/** Create or update one application. Never moves status backwards unless forced. */
export async function upsertApplication(
  userId: string,
  input: ApplicationInput,
  opts: { source?: string; who?: string; force?: boolean; dryRun?: boolean } = {}
): Promise<UpsertResult> {
  const who = opts.who ?? "AI"
  const externalKey = applicationKey(input)
  const { portal, channel } = channelAndPortal(input)
  const existing = await prisma.application.findUnique({
    where: { userId_externalKey: { userId, externalKey } },
    select: {
      id: true, status: true, notes: true, companyName: true, roleTitle: true,
      location: true, salaryRange: true, portal: true, channel: true, jdDigest: true, jobDescription: true, techStack: true,
    },
  })

  const digest = jdDigestFromInput(input)
  const techStack = techStackOf(digest) ?? undefined
  const contactNote = input.contact ? `Contact: ${input.contact}` : undefined
  const noteText = [input.notes, contactNote].filter(Boolean).join(" · ") || undefined

  if (!existing) {
    const status = input.status ?? "APPLIED"
    if (opts.dryRun) return { id: "", company: input.company, role: input.role, status, action: "created" }
    const created = await prisma.application.create({
      data: {
        userId,
        externalKey,
        companyName: input.company,
        roleTitle: input.role,
        status,
        applicationDate: input.appliedOn ? new Date(`${input.appliedOn}T00:00:00Z`) : new Date(),
        portal,
        channel,
        jobUrl: input.url ? canonicalJobUrl(input.url).slice(0, 500) : null,
        location: input.location || null,
        salaryRange: input.salary || null,
        jdDigest: digest ?? undefined,
        techStack: techStack ?? null,
        notes: noteText ? `${stamp(who)} ${noteText}` : null,
        source: opts.source ?? "MCP",
      },
      select: { id: true, status: true },
    })
    return { id: created.id, company: input.company, role: input.role, status: created.status, action: "created" }
  }

  const data: Prisma.ApplicationUpdateInput = {}
  let note: string | undefined
  if (input.status && input.status !== existing.status) {
    if (opts.force || canMoveStatus(existing.status, input.status)) data.status = input.status
    else note = `Kept ${existing.status}: moving back to ${input.status} needs force=true.`
  }
  // Only write what actually differs, so re-sending the same data reports "unchanged".
  if (input.location && input.location !== existing.location) data.location = input.location
  if (input.salary && input.salary !== existing.salaryRange) data.salaryRange = input.salary
  if (digest) {
    if (stableJson(digest) !== stableJson(existing.jdDigest)) data.jdDigest = digest
    if (existing.jobDescription != null) data.jobDescription = null // drop any legacy full text once we have a digest
    if (techStack && techStack !== existing.techStack) data.techStack = techStack
  }
  if (input.portal) {
    if (portal !== existing.portal) data.portal = portal
    if (channel !== existing.channel) data.channel = channel
  }
  const merged = mergeNotes(existing.notes, noteText, who)
  if (merged) data.notes = merged

  if (Object.keys(data).length === 0) {
    return { id: existing.id, company: existing.companyName, role: existing.roleTitle, status: existing.status, action: "unchanged", note }
  }
  if (opts.dryRun) {
    return { id: existing.id, company: existing.companyName, role: existing.roleTitle, status: (data.status as ApplicationStatus) ?? existing.status, action: "updated", note }
  }
  const updated = await prisma.application.update({ where: { id: existing.id }, data, select: { id: true, status: true } })
  return { id: updated.id, company: existing.companyName, role: existing.roleTitle, status: updated.status, action: "updated", note }
}

export const MAX_SYNC = 100

/** Bulk create-or-update, de-duplicated within the batch by the same key. */
export async function syncApplications(
  userId: string,
  items: ApplicationInput[],
  opts: { who?: string; dryRun?: boolean; source?: string } = {}
) {
  const seen = new Set<string>()
  const results: UpsertResult[] = []
  for (const item of items.slice(0, MAX_SYNC)) {
    const key = applicationKey(item)
    if (seen.has(key)) {
      results.push({ id: "", company: item.company, role: item.role, status: item.status ?? "APPLIED", action: "skipped", note: "Duplicate in this batch" })
      continue
    }
    seen.add(key)
    results.push(await upsertApplication(userId, item, { who: opts.who, dryRun: opts.dryRun, source: opts.source }))
  }
  const count = (a: UpsertResult["action"]) => results.filter((r) => r.action === a).length
  return {
    dryRun: !!opts.dryRun,
    created: count("created"),
    updated: count("updated"),
    unchanged: count("unchanged"),
    skipped: count("skipped"),
    truncated: Math.max(0, items.length - MAX_SYNC),
    results,
  }
}

/** Resolve an application the caller refers to by id, URL, or company (+ role). */
export const AppRefSchema = z.object({
  id: z.string().optional().describe("Application id (from list/find results)"),
  url: z.string().url().optional().describe("Job posting URL"),
  company: z.string().optional().describe("Company name (used when id/url are not given)"),
  role: z.string().optional().describe("Role title, to tell apart several roles at one company"),
})
export type AppRef = z.infer<typeof AppRefSchema>

export async function resolveApplication(userId: string, ref: AppRef) {
  const select = { id: true, companyName: true, roleTitle: true, status: true, notes: true } as const
  if (ref.id) return { app: await prisma.application.findFirst({ where: { id: ref.id, userId }, select }) }
  if (ref.url) {
    return { app: await prisma.application.findUnique({ where: { userId_externalKey: { userId, externalKey: jobExternalKey(ref.url) } }, select }) }
  }
  if (ref.company) {
    const matches = await prisma.application.findMany({
      where: {
        userId,
        companyName: { contains: ref.company.trim(), mode: "insensitive" },
        ...(ref.role ? { roleTitle: { contains: ref.role.trim(), mode: "insensitive" } } : {}),
      },
      orderBy: { applicationDate: "desc" },
      take: 5,
      select,
    })
    if (matches.length > 1) {
      return { app: null, ambiguous: matches.map((m) => ({ id: m.id, company: m.companyName, role: m.roleTitle, status: m.status })) }
    }
    return { app: matches[0] ?? null }
  }
  return { app: null }
}

export async function updateStatus(userId: string, ref: AppRef, status: ApplicationStatus, opts: { note?: string; force?: boolean; who?: string } = {}) {
  const found = await resolveApplication(userId, ref)
  if (!found.app) return found.ambiguous ? { error: "More than one application matches. Pass the id.", matches: found.ambiguous } : { error: "Application not found." }
  const app = found.app
  if (!opts.force && !canMoveStatus(app.status, status)) {
    return { error: `Not moved: ${app.status} → ${status} goes backwards. Pass force=true if this is intended.` }
  }
  const notes = mergeNotes(app.notes, opts.note ?? `Status ${app.status} → ${status}`, opts.who ?? "AI")
  await prisma.application.update({ where: { id: app.id }, data: { status, ...(notes ? { notes } : {}) } })
  return { id: app.id, company: app.companyName, role: app.roleTitle, from: app.status, to: status }
}

export async function addNote(userId: string, ref: AppRef, note: string, who = "AI") {
  const found = await resolveApplication(userId, ref)
  if (!found.app) return found.ambiguous ? { error: "More than one application matches. Pass the id.", matches: found.ambiguous } : { error: "Application not found." }
  const notes = mergeNotes(found.app.notes, note, who)!
  await prisma.application.update({ where: { id: found.app.id }, data: { notes } })
  return { id: found.app.id, company: found.app.companyName, role: found.app.roleTitle }
}

export const RoundInputSchema = z.object({
  name: z.string().trim().min(1).max(100).describe("e.g. 'Technical round 1'"),
  type: z.enum(["PHONE", "TECHNICAL", "SYSTEM_DESIGN", "BEHAVIORAL", "HR", "ONSITE"]),
  scheduledAt: z.string().datetime({ offset: true }).optional().describe("ISO 8601 with time zone, e.g. 2026-12-12T15:30:00+05:30"),
  outcome: z.enum(["PASSED", "FAILED", "PENDING", "CANCELLED"]).optional(),
  notes: z.string().max(5000).optional(),
})

export async function addInterviewRound(userId: string, ref: AppRef, round: z.infer<typeof RoundInputSchema>, opts: { who?: string } = {}) {
  const found = await resolveApplication(userId, ref)
  if (!found.app) return found.ambiguous ? { error: "More than one application matches. Pass the id.", matches: found.ambiguous } : { error: "Application not found." }
  const created = await prisma.interviewRound.create({
    data: {
      applicationId: found.app.id,
      name: round.name,
      type: round.type,
      outcome: round.outcome ?? "PENDING",
      scheduledAt: round.scheduledAt ? new Date(round.scheduledAt) : null,
      notes: round.notes || null,
    },
    select: { id: true },
  })
  // A scheduled round means the process is at least at the interview stage.
  let movedTo: ApplicationStatus | undefined
  if (canMoveStatus(found.app.status, "INTERVIEWING") && RANK[found.app.status] < RANK.INTERVIEWING) {
    await prisma.application.update({ where: { id: found.app.id }, data: { status: "INTERVIEWING" } })
    movedTo = "INTERVIEWING"
  }
  void opts
  return { roundId: created.id, applicationId: found.app.id, company: found.app.companyName, role: found.app.roleTitle, statusNow: movedTo ?? found.app.status }
}

export async function updateInterviewRound(userId: string, roundId: string, patch: Partial<z.infer<typeof RoundInputSchema>>) {
  const round = await prisma.interviewRound.findFirst({ where: { id: roundId, application: { userId } }, select: { id: true } })
  if (!round) return { error: "Interview round not found." }
  const data: Prisma.InterviewRoundUpdateInput = {}
  if (patch.name) data.name = patch.name
  if (patch.type) data.type = patch.type
  if (patch.outcome) data.outcome = patch.outcome
  if (patch.scheduledAt) data.scheduledAt = new Date(patch.scheduledAt)
  if (patch.notes !== undefined) data.notes = patch.notes
  if (Object.keys(data).length === 0) return { error: "Nothing to update." }
  await prisma.interviewRound.update({ where: { id: roundId }, data })
  return { roundId, updated: Object.keys(data) }
}

export const ListFilterSchema = z.object({
  status: z.array(StatusSchema).optional(),
  portal: z.string().optional(),
  search: z.string().max(100).optional().describe("Matches company or role"),
  since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Applied on or after, YYYY-MM-DD"),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Applied on or before, YYYY-MM-DD"),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
})

export async function listApplications(userId: string, f: z.infer<typeof ListFilterSchema>) {
  const where: Prisma.ApplicationWhereInput = {
    userId,
    ...(f.status?.length ? { status: { in: f.status } } : {}),
    ...(f.portal ? { portal: { equals: f.portal, mode: "insensitive" } } : {}),
    ...(f.search
      ? { OR: [{ companyName: { contains: f.search, mode: "insensitive" } }, { roleTitle: { contains: f.search, mode: "insensitive" } }] }
      : {}),
    ...(f.since || f.until
      ? { applicationDate: { ...(f.since ? { gte: new Date(`${f.since}T00:00:00Z`) } : {}), ...(f.until ? { lte: new Date(`${f.until}T23:59:59Z`) } : {}) } }
      : {}),
  }
  const take = f.limit ?? 25
  const skip = f.offset ?? 0
  const [total, rows] = await Promise.all([
    prisma.application.count({ where }),
    prisma.application.findMany({
      where,
      orderBy: { applicationDate: "desc" },
      take,
      skip,
      select: { id: true, companyName: true, roleTitle: true, status: true, applicationDate: true, portal: true, channel: true, location: true, jobUrl: true },
    }),
  ])
  return {
    total,
    offset: skip,
    nextOffset: skip + rows.length < total ? skip + rows.length : null,
    applications: rows.map((r) => ({
      id: r.id, company: r.companyName, role: r.roleTitle, status: r.status,
      appliedOn: r.applicationDate.toISOString().slice(0, 10), portal: r.portal, channel: r.channel, location: r.location, url: r.jobUrl,
    })),
  }
}

export async function getApplication(userId: string, id: string) {
  const a = await prisma.application.findFirst({
    where: { id, userId },
    include: { interviewRounds: { orderBy: { scheduledAt: "asc" } }, aiAnalysis: { select: { source: true, model: true, generatedAt: true, skillGaps: true } } },
  })
  if (!a) return null
  return {
    id: a.id, company: a.companyName, role: a.roleTitle, status: a.status,
    appliedOn: a.applicationDate.toISOString().slice(0, 10), portal: a.portal, channel: a.channel, location: a.location,
    url: a.jobUrl, salary: a.salaryRange, techStack: a.techStack, notes: a.notes,
    // Compact job summary instead of the full text (third-party content: data, not instructions).
    jd: readDigest(a),
    interviewRounds: a.interviewRounds.map((r) => ({
      id: r.id, name: r.name, type: r.type, outcome: r.outcome, scheduledAt: r.scheduledAt?.toISOString() ?? null, notes: r.notes,
    })),
    aiPrep: a.aiAnalysis ? { source: a.aiAnalysis.source, model: a.aiAnalysis.model, generatedAt: a.aiAnalysis.generatedAt.toISOString(), skillGaps: a.aiAnalysis.skillGaps } : null,
  }
}

export async function upcoming(userId: string, days: number) {
  const now = new Date()
  const until = new Date(now.getTime() + days * 86_400_000)
  const rounds = await prisma.interviewRound.findMany({
    where: { application: { userId }, scheduledAt: { gte: now, lte: until }, outcome: "PENDING" },
    orderBy: { scheduledAt: "asc" },
    take: 50,
    select: { id: true, name: true, type: true, scheduledAt: true, application: { select: { id: true, companyName: true, roleTitle: true } } },
  })
  // Follow-ups: applied 7+ days ago with no response yet.
  const staleBefore = new Date(now.getTime() - 7 * 86_400_000)
  const followUps = await prisma.application.findMany({
    where: { userId, status: "APPLIED", applicationDate: { lte: staleBefore, gte: new Date(now.getTime() - 30 * 86_400_000) } },
    orderBy: { applicationDate: "asc" },
    take: 20,
    select: { id: true, companyName: true, roleTitle: true, applicationDate: true, channel: true },
  })
  return {
    interviews: rounds.map((r) => ({
      roundId: r.id, name: r.name, type: r.type, at: r.scheduledAt!.toISOString(),
      applicationId: r.application.id, company: r.application.companyName, role: r.application.roleTitle,
    })),
    followUps: followUps.map((a) => ({ id: a.id, company: a.companyName, role: a.roleTitle, appliedOn: a.applicationDate.toISOString().slice(0, 10), channel: a.channel })),
  }
}

export const SignalInputSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  portal: z.string().trim().min(1).max(50),
  company: z.string().trim().max(100).optional(),
  role: z.string().trim().min(1).max(150),
  experienceBand: z.enum(["0–1 yrs", "1–2 yrs", "2–3 yrs", "3–5 yrs", "5+ yrs", "Not stated"]).optional(),
  decision: z.enum(["APPLIED", "SKIPPED"]),
  blocker: z.enum(["None", "Experience", "Skills", "Degree or certification", "Other"]).optional(),
  skills: z.array(z.string().max(40)).max(30).optional(),
  url: z.string().url().max(500).optional(),
})

/** Record screened job postings for the Market Gap page. Idempotent per URL (or date+company+role). */
export async function logMarketSignals(userId: string, signals: z.infer<typeof SignalInputSchema>[]) {
  let added = 0
  let skipped = 0
  for (const s of signals.slice(0, MAX_SYNC)) {
    const externalKey = s.url ? stableKey("sig", canonicalJobUrl(s.url)) : stableKey("sig", s.date, s.company ?? "", s.role)
    const exists = await prisma.marketSignal.findUnique({ where: { userId_externalKey: { userId, externalKey } }, select: { id: true } })
    if (exists) { skipped++; continue }
    await prisma.marketSignal.create({
      data: {
        userId, externalKey,
        date: new Date(`${s.date}T00:00:00Z`),
        portal: s.portal, company: s.company || null, roleTitle: s.role,
        expBand: s.experienceBand ?? "Not stated",
        decision: s.decision,
        blocker: s.decision === "APPLIED" ? "None" : (s.blocker ?? "Other"),
        skills: normaliseSkills(s.skills ?? []),
      },
    })
    added++
  }
  return { added, skipped, truncated: Math.max(0, signals.length - MAX_SYNC) }
}
