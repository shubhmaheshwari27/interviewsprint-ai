import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { publicOrigin } from "@/lib/mcp/oauth"
import { SKILL_NAME, buildProfile, buildSkillZip } from "@/lib/skill/package"

export const dynamic = "force-dynamic"

function top(values: (string | null)[], n: number): string[] {
  const counts = new Map<string, number>()
  for (const v of values) {
    const key = v?.trim()
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k)
}

/**
 * GET /api/skill → the Claude skill as a zip.
 * Signed in (not demo): includes profile.md pre-filled from the account (name, skills,
 * most common roles, locations and portals). Never includes email, tokens or keys.
 * ?generic=1 → the plain skill without a profile.
 */
export async function GET(request: Request) {
  const generic = new URL(request.url).searchParams.get("generic") === "1"
  const session = generic ? null : await auth()
  let profile: string | undefined

  if (session?.user?.id) {
    const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { name: true, skills: true, isDemo: true } })
    if (user && !user.isDemo) {
      const apps = await prisma.application.findMany({
        where: { userId: session.user.id },
        select: { roleTitle: true, location: true, portal: true },
        orderBy: { applicationDate: "desc" },
        take: 300,
      })
      profile = buildProfile({
        name: user.name,
        skills: user.skills,
        topRoles: top(apps.map((a) => a.roleTitle), 4),
        topLocations: top(apps.map((a) => a.location?.split(/[,(]/)[0] ?? null), 5),
        portals: top(apps.map((a) => a.portal), 8),
        appUrl: publicOrigin(request),
      })
    }
  }

  const body = await buildSkillZip(profile)
  return new Response(body as unknown as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${SKILL_NAME}.zip"`,
      "cache-control": "private, no-store",
    },
  })
}
