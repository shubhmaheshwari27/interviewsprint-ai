import { prisma } from "@/lib/prisma"
import { getAnalytics, getMarket } from "@/lib/analytics-client"

/** Read-only summaries for the AI connector, using the same engines as the dashboard pages. */

export async function analyticsSummary(userId: string, since?: string) {
  const apps = await prisma.application.findMany({
    where: { userId, ...(since ? { applicationDate: { gte: new Date(`${since}T00:00:00Z`) } } : {}) },
    select: { applicationDate: true, status: true, portal: true, channel: true },
  })
  const { summary } = await getAnalytics(
    apps.map((a) => ({ applicationDate: a.applicationDate.toISOString(), status: a.status, portal: a.portal, channel: a.channel }))
  )
  // Keep the payload small for the AI: drop the long per-day series beyond the last 14 days.
  return { ...summary, perDay: summary.perDay.slice(-14) }
}

export async function marketSummary(userId: string, skills: string[]) {
  const signals = await prisma.marketSignal.findMany({
    where: { userId },
    select: { decision: true, blocker: true, expBand: true, skills: true },
  })
  const { summary } = await getMarket({
    userSkills: skills,
    signals: signals.map((s) => ({ decision: s.decision as "APPLIED" | "SKIPPED", blocker: s.blocker, expBand: s.expBand, skills: s.skills })),
  })
  return { ...summary, skillDemand: summary.skillDemand.slice(0, 20), learnNext: summary.learnNext.slice(0, 10) }
}

export async function accountOverview(userId: string) {
  const [byStatus, rounds, signals] = await Promise.all([
    prisma.application.groupBy({ by: ["status"], where: { userId }, _count: true }),
    prisma.interviewRound.count({ where: { application: { userId } } }),
    prisma.marketSignal.count({ where: { userId } }),
  ])
  const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count]))
  return { applicationsByStatus: counts, interviewRounds: rounds, screenedJobs: signals }
}

export async function logActivity(userId: string, client: string, tool: string, summary: string, changed: number) {
  await prisma.mcpActivity
    .create({ data: { userId, client: client.slice(0, 100), tool, summary: summary.slice(0, 300), changed } })
    .catch((e) => console.warn("[mcp] activity log failed:", e?.message ?? e))
}
