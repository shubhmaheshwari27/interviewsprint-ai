import { redirect } from "next/navigation"
import { Bot, ShieldCheck } from "lucide-react"
import { getSessionUser } from "@/lib/session-user"
import { prisma } from "@/lib/prisma"
import { validateAuthorizeRequest } from "@/lib/mcp/authorize"
import { buildRedirect, SCOPES } from "@/lib/mcp/oauth"
import { Button } from "@/components/ui/button"
import { decideAuthorization } from "./actions"

export const dynamic = "force-dynamic"
export const metadata = { title: "Connect an AI app · InterviewSprint AI" }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** OAuth consent screen: an AI app (Claude.ai, ChatGPT…) asks to access the user's job hunt. */
export default async function AuthorizePage({ searchParams }: Props) {
  const raw = await searchParams
  const params = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as Record<string, string | undefined>
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]).toString()

  const v = await validateAuthorizeRequest(params)
  if (!v.ok && "redirect" in v) redirect(buildRedirect(v.redirect, { error: v.error, error_description: v.description, state: v.state }))

  // Requests we can't trust are explained right away, without asking the user to sign in first.
  const user = v.ok ? await getSessionUser() : null
  if (v.ok && !user) redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/authorize?${query}`)}`)
  const account = user ? await prisma.user.findUnique({ where: { id: user.id }, select: { email: true, name: true } }) : null

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {!v.ok ? (
          <div className="space-y-3">
            <h1 className="text-xl font-semibold">Can&apos;t connect this app</h1>
            <p className="text-sm text-muted-foreground">{v.display}</p>
          </div>
        ) : (
          <>
            <div className="space-y-2 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Bot className="h-6 w-6 text-primary" />
              </div>
              <h1 className="text-xl font-semibold">
                <span className="text-primary">{v.req.client.name}</span> wants to connect to your InterviewSprint account
              </h1>
              <p className="text-sm text-muted-foreground">Signed in as {account?.email ?? account?.name}</p>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">It will be able to:</p>
              <ul className="space-y-2">
                {v.req.scopes.map((s) => (
                  <li key={s} className="flex items-start gap-2 text-sm">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{SCOPES[s]}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                It can&apos;t delete anything. Every change it makes is listed in Settings → Connected AI apps, where you can disconnect it at any time.
              </p>
            </div>

            {user?.isDemo ? (
              <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                The demo account can&apos;t be connected to AI apps. Create your own account first.
              </p>
            ) : null}

            <form action={decideAuthorization} className="flex gap-3">
              <input type="hidden" name="query" value={query} />
              <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1">
                Cancel
              </Button>
              <Button type="submit" name="decision" value="approve" className="flex-1" disabled={!user || user.isDemo}>
                Allow
              </Button>
            </form>
            <p className="text-center text-xs text-muted-foreground">
              You&apos;ll be sent back to {new URL(v.req.redirectUri).host || v.req.redirectUri}.
            </p>
          </>
        )}
      </div>
    </main>
  )
}
