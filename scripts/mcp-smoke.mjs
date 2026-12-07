// Smoke test for the InterviewSprint MCP connector against a running deployment.
// Usage: MCP_URL=https://interviewsprint-ai.vercel.app/api/mcp MCP_TOKEN=isp_... node scripts/mcp-smoke.mjs [--write]
// Without --write it only reads. With --write it creates one clearly-labelled test application
// ("MCP smoke test"), updates it, adds a note and a round, then leaves it for you to delete in the app.
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"

const url = process.env.MCP_URL
const token = process.env.MCP_TOKEN
const write = process.argv.includes("--write")
if (!url || !token) {
  console.error("Set MCP_URL and MCP_TOKEN.")
  process.exit(2)
}

const transport = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
const client = new Client({ name: "interviewsprint-smoke", version: "1.0.0" })
let failures = 0
const step = async (name, fn) => {
  try {
    const out = await fn()
    console.log(`✓ ${name}${out ? `: ${out}` : ""}`)
  } catch (e) {
    failures++
    console.log(`✗ ${name}: ${e?.message ?? e}`)
  }
}
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args })
  const text = r.content.map((c) => c.text).join("\n")
  if (r.isError) throw new Error(text)
  return text
}
const first = (t) => t.split("\n")[0]

await step("connect", async () => { await client.connect(transport); return client.getServerVersion()?.name })
await step("tools/list", async () => `${(await client.listTools()).tools.length} tools`)
await step("prompts/list", async () => `${(await client.listPrompts()).prompts.length} prompts`)
await step("guide resource", async () => ((await client.readResource({ uri: "interviewsprint://guide" })).contents[0].text.length > 100 ? "ok" : "short"))
await step("whoami", async () => first(await call("whoami")))
await step("list_applications", async () => first(await call("list_applications", { limit: 3 })))
await step("get_upcoming", async () => first(await call("get_upcoming", { days: 14 })))
await step("get_analytics", async () => first(await call("get_analytics")))
await step("get_market_gap", async () => first(await call("get_market_gap")))
await step("sync dry run (nothing saved)", async () => first(await call("sync_applications", { dryRun: true, applications: [{ company: "MCP smoke test", role: "Dry run only" }] })))

if (write) {
  const company = "MCP smoke test"
  await step("upsert (create)", async () => first(await call("upsert_application", { company, role: "Connector check", status: "APPLIED", portal: "Other", notes: "Created by scripts/mcp-smoke.mjs; safe to delete." })))
  await step("upsert again (idempotent)", async () => first(await call("upsert_application", { company, role: "Connector check" })))
  await step("update_status forward", async () => first(await call("update_status", { company, role: "Connector check", status: "SCREENING", note: "smoke test" })))
  await step("update_status backwards is refused", async () => {
    try { await call("update_status", { company, role: "Connector check", status: "APPLIED" }); throw new Error("was allowed") }
    catch (e) { if (String(e.message).includes("force=true")) return "refused as expected"; throw e }
  })
  await step("add_note", async () => first(await call("add_note", { company, role: "Connector check", note: "Note from smoke test" })))
  await step("add_interview_round", async () => first(await call("add_interview_round", { company, role: "Connector check", round: { name: "Smoke round", type: "PHONE", scheduledAt: new Date(Date.now() + 86_400_000).toISOString() } })))
}

await client.close()
console.log(failures ? `\n${failures} step(s) failed.` : "\nAll steps passed.")
process.exit(failures ? 1 : 0)
