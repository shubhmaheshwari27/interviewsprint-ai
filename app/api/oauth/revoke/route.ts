import { prisma } from "@/lib/prisma"
import { OPEN_CORS, hashToken } from "@/lib/mcp/oauth"

export const dynamic = "force-dynamic"

/** RFC 7009 token revocation. Always answers 200, per the spec. */
export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? ""
  const token = type.includes("application/json")
    ? String(((await request.json().catch(() => ({}))) as Record<string, unknown>).token ?? "")
    : new URLSearchParams(await request.text()).get("token") ?? ""
  if (token) {
    const h = hashToken(token)
    await prisma.oAuthToken.updateMany({ where: { OR: [{ accessHash: h }, { refreshHash: h }], revokedAt: null }, data: { revokedAt: new Date() } })
  }
  return new Response(null, { status: 200, headers: OPEN_CORS })
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: OPEN_CORS })
}
