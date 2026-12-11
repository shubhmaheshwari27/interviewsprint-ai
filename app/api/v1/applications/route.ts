import { z } from "zod"
import { corsHeaders, json } from "@/lib/api-auth"
import { authenticateMcp } from "@/lib/mcp/auth"
import type { Scope } from "@/lib/mcp/oauth"
import {
  ApplicationInputSchema,
  ListFilterSchema,
  MAX_SYNC,
  StatusSchema,
  listApplications,
  syncApplications,
} from "@/lib/services/applications"
import { logActivity } from "@/lib/services/insights"

export const dynamic = "force-dynamic"

/**
 * Plain REST access for scripts and tools that can't use MCP (Python, n8n,
 * Zapier, cron jobs). Authenticated exactly like the connector: a personal
 * token (isp_…, Settings → Connect your AI) or an OAuth token, with the same
 * scopes. Uses the same service functions, so de-duplication and status rules
 * are identical.
 *
 *   GET  /api/v1/applications?status=APPLIED,SCREENING&search=&since=&until=&limit=&offset=
 *   POST /api/v1/applications  { "applications": [...], "dryRun": true }
 */

const SyncBodySchema = z.object({
  applications: z.array(ApplicationInputSchema).min(1).max(MAX_SYNC),
  dryRun: z.boolean().optional(),
})

async function authorize(request: Request, scope: Scope, write: boolean) {
  const caller = await authenticateMcp(request)
  if ("error" in caller) return { response: json(request, { error: caller.error }, caller.status) }
  if (!caller.scopes.includes(scope)) return { response: json(request, { error: `This token doesn't have the "${scope}" permission.` }, 403) }
  if (write && caller.user.isDemo) return { response: json(request, { error: "The demo account is read-only." }, 403) }
  return { caller }
}

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) })
}

export async function GET(request: Request) {
  const auth = await authorize(request, "applications:read", false)
  if (!auth.caller) return auth.response

  const q = new URL(request.url).searchParams
  const num = (k: string) => (q.get(k) ? Number(q.get(k)) : undefined)
  const statuses = q.get("status")?.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
  const parsed = ListFilterSchema.safeParse({
    status: statuses?.length ? statuses : undefined,
    portal: q.get("portal") || undefined,
    search: q.get("search") || undefined,
    since: q.get("since") || undefined,
    until: q.get("until") || undefined,
    limit: num("limit"),
    offset: num("offset"),
  })
  if (!parsed.success) {
    return json(request, { error: "Invalid query", details: z.flattenError(parsed.error).fieldErrors, statuses: StatusSchema.options }, 400)
  }
  return json(request, await listApplications(auth.caller.user.id, parsed.data))
}

export async function POST(request: Request) {
  const auth = await authorize(request, "applications:write", true)
  if (!auth.caller) return auth.response

  const parsed = SyncBodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return json(request, { error: `Send {"applications": [...]} with 1 to ${MAX_SYNC} items.`, details: z.flattenError(parsed.error) }, 400)
  }
  const result = await syncApplications(auth.caller.user.id, parsed.data.applications, { who: auth.caller.client || "REST API", dryRun: parsed.data.dryRun, source: "API" })
  const changed = result.created + result.updated
  if (!result.dryRun && changed > 0) {
    await logActivity(auth.caller.user.id, `${auth.caller.client} (REST)`, "sync_applications", `Created ${result.created}, updated ${result.updated}`, changed)
  }
  return json(request, result)
}
