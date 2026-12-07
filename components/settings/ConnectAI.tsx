"use client"

import { useState, useTransition } from "react"
import { Copy, Plus, Unplug } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { createApiToken } from "@/actions/api-tokens"
import { disconnectAiApp } from "@/actions/connected-apps"

export type ConnectedApp = { clientId: string; name: string; scopes: string[]; connectedAt: string; lastUsedAt: string | null }
export type ActivityRow = { id: string; client: string; tool: string; summary: string; createdAt: string }

function CopyBlock({ text }: { text: string }) {
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 pr-12 text-xs leading-relaxed text-slate-100 whitespace-pre-wrap break-all">{text}</pre>
      <Button
        size="icon"
        variant="secondary"
        className="absolute right-2 top-2 h-7 w-7"
        onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied."), () => toast.error("Couldn't copy; select the text instead."))}
        title="Copy"
      >
        <Copy className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}

export function ConnectAI({
  mcpUrl, apps, activity, disabled,
}: { mcpUrl: string; apps: ConnectedApp[]; activity: ActivityRow[]; disabled?: boolean }) {
  const [isPending, startTransition] = useTransition()
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const shown = token ?? "YOUR_TOKEN"

  function createToken(name: string) {
    const data = new FormData()
    data.set("name", name)
    setBusy("create")
    startTransition(async () => {
      const r = await createApiToken(data).finally(() => setBusy(null))
      if (r.success) {
        setToken(r.data.token)
        toast.success("Token created and added to the commands below. Copy it now: it won't be shown again.")
      } else toast.error(r.error)
    })
  }

  const tokenButton = (name: string) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" onClick={() => createToken(name)} disabled={disabled || isPending} loading={busy === "create"} loadingText="Creating token…">
        <Plus className="mr-2 h-4 w-4" /> {token ? "Create another token" : "Create a token"}
      </Button>
      {token ? <span className="text-xs text-amber-700 dark:text-amber-300">Shown once. It&apos;s already filled in below.</span> : <span className="text-xs text-muted-foreground">Then copy the command below.</span>}
    </div>
  )

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Let your AI assistant read and update your job hunt for you. Tell it &quot;I applied to these 5 jobs&quot; or &quot;mark Erasmith as
          interviewing on Friday 3:30 PM&quot; and your account updates. No copy-paste. Free, using the open Model Context Protocol (MCP).
        </p>
        <p className="text-sm font-medium">Connector URL</p>
        <CopyBlock text={mcpUrl} />
      </div>

      <Tabs defaultValue="claude-ai" className="w-full">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="claude-ai">Claude.ai / app</TabsTrigger>
          <TabsTrigger value="chatgpt">ChatGPT</TabsTrigger>
          <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
          <TabsTrigger value="codex">Codex</TabsTrigger>
          <TabsTrigger value="cursor">Cursor / VS Code</TabsTrigger>
        </TabsList>

        <TabsContent value="claude-ai" className="space-y-3 pt-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</li>
            <li>Name it <b>InterviewSprint</b> and paste the connector URL above.</li>
            <li>Click <b>Connect</b>, sign in here if asked, and press <b>Allow</b>.</li>
            <li>In a chat, enable the connector and ask: &quot;What are my upcoming interviews?&quot;</li>
          </ol>
          <p className="text-xs text-muted-foreground">No token needed: you sign in with your InterviewSprint account. Custom connector availability depends on your Claude plan.</p>
        </TabsContent>

        <TabsContent value="chatgpt" className="space-y-3 pt-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>In ChatGPT, open <b>Settings → Apps &amp; Connectors</b> (turn on <b>Developer mode</b> under Advanced if you don&apos;t see the option to add one).</li>
            <li>Create a connector, paste the connector URL above, and choose <b>OAuth</b> authentication.</li>
            <li>Sign in here when asked and press <b>Allow</b>. Then pick the connector in a chat.</li>
          </ol>
          <p className="text-xs text-muted-foreground">Custom connector availability depends on your ChatGPT plan.</p>
        </TabsContent>

        <TabsContent value="claude-code" className="space-y-3 pt-3 text-sm">
          {tokenButton("Claude Code")}
          <p className="text-muted-foreground">Run this once in a terminal:</p>
          <CopyBlock text={`claude mcp add --transport http --scope user interviewsprint ${mcpUrl} --header "Authorization: Bearer ${shown}"`} />
          <p className="text-xs text-muted-foreground">Or skip the token and run <code>claude mcp add --transport http --scope user interviewsprint {mcpUrl}</code>, then sign in from <code>/mcp</code>.</p>
        </TabsContent>

        <TabsContent value="codex" className="space-y-3 pt-3 text-sm">
          {tokenButton("Codex")}
          <p className="text-muted-foreground">Add to <code>~/.codex/config.toml</code>:</p>
          <CopyBlock text={`[mcp_servers.interviewsprint]\nurl = "${mcpUrl}"\nbearer_token_env_var = "INTERVIEWSPRINT_TOKEN"`} />
          <p className="text-muted-foreground">Then set the token in your shell profile:</p>
          <CopyBlock text={`export INTERVIEWSPRINT_TOKEN="${shown}"`} />
        </TabsContent>

        <TabsContent value="cursor" className="space-y-3 pt-3 text-sm">
          {tokenButton("Cursor / VS Code")}
          <p className="text-muted-foreground">Add to <code>~/.cursor/mcp.json</code> (VS Code: <code>.vscode/mcp.json</code>, key <code>servers</code>):</p>
          <CopyBlock text={JSON.stringify({ mcpServers: { interviewsprint: { url: mcpUrl, headers: { Authorization: `Bearer ${shown}` } } } }, null, 2)} />
        </TabsContent>
      </Tabs>

      <div className="space-y-2">
        <p className="text-sm font-medium">Connected AI apps</p>
        {apps.length === 0 ? (
          <p className="text-sm text-muted-foreground">No apps connected with sign-in yet. Apps connected with a token (Claude Code, Codex, Cursor) appear in the token list under Browser extension below.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {apps.map((a) => (
              <li key={a.clientId} className="flex items-center gap-3 p-3 text-sm">
                <div className="flex-1">
                  <p className="font-medium">{a.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.scopes.join(", ")} · connected {new Date(a.connectedAt).toLocaleDateString()} ·{" "}
                    {a.lastUsedAt ? `last used ${new Date(a.lastUsedAt).toLocaleString()}` : "not used yet"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled || isPending}
                  loading={busy === a.clientId}
                  loadingText="Disconnecting…"
                  onClick={() => {
                    setBusy(a.clientId)
                    startTransition(async () => {
                      const r = await disconnectAiApp(a.clientId).finally(() => setBusy(null))
                      r.success ? toast.success(`${a.name} disconnected.`) : toast.error(r.error)
                    })
                  }}
                >
                  <Unplug className="mr-1 h-4 w-4 text-red-500" /> Disconnect
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Recent changes made by AI apps</p>
        {activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet. Every change an AI app makes will be listed here.</p>
        ) : (
          <ul className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
            {activity.map((a) => (
              <li key={a.id} className="flex gap-2">
                <span className="shrink-0 text-muted-foreground">{new Date(a.createdAt).toLocaleString()}</span>
                <span className="shrink-0 font-medium">{a.client}</span>
                <span className="min-w-0 break-words">{a.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
