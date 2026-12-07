"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Bot, Copy, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

/**
 * Interview prep through the user's connected AI app (Claude, ChatGPT, Codex…):
 * no API key needed. The app can't start a chat in Claude, so we hand the user a
 * ready-made request; the AI writes the guide and saves it with the connector's
 * save_interview_prep tool, and this page refreshes when the user comes back.
 */
export function PrepWithConnectedAI({
  applicationId, company, role, connected, compact = false,
}: { applicationId: string; company: string; role: string; connected: boolean; compact?: boolean }) {
  const router = useRouter()
  const [waiting, setWaiting] = useState(false)
  const [isRefreshing, startRefresh] = useTransition()
  const since = useRef(0)

  const request =
    `Prepare me for my ${role} interview at ${company} using InterviewSprint (application id ${applicationId}). ` +
    `Read it with get_application and my skills with whoami, write the interview prep guide, and save it with save_interview_prep.`

  // When the user comes back from their AI app, look for the saved guide.
  useEffect(() => {
    if (!waiting) return
    const onFocus = () => {
      if (Date.now() - since.current > 3000) startRefresh(() => router.refresh())
    }
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [waiting, router])

  function copy() {
    navigator.clipboard.writeText(request).then(
      () => {
        since.current = Date.now()
        setWaiting(true)
        toast.success("Copied. Paste it into Claude (or your connected AI) with the InterviewSprint connector on.")
      },
      () => toast.error("Couldn't copy. Select the text below instead.")
    )
  }

  if (!connected) {
    return (
      <div className={compact ? "text-xs text-muted-foreground" : "mt-4 max-w-md text-sm text-muted-foreground"}>
        No API key? Connect Claude, ChatGPT or Codex in{" "}
        <Link href="/dashboard/settings#connect-ai" className="font-medium text-primary underline-offset-2 hover:underline">
          Settings → Connect your AI
        </Link>{" "}
        and it can write this guide for you with your existing subscription.
      </div>
    )
  }

  if (compact) {
    return (
      <Button variant="ghost" size="sm" onClick={copy} title="Copy a request for your connected AI">
        <Bot className="mr-2 h-4 w-4" /> Redo with my AI
      </Button>
    )
  }

  return (
    <div className="mt-6 w-full max-w-lg space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex items-center gap-2 font-medium">
        <Bot className="h-4 w-4 text-primary" /> Or let your connected AI write it (no API key)
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Copy the request below.</li>
        <li>Paste it into Claude (or ChatGPT / Codex) with the InterviewSprint connector turned on.</li>
        <li>Come back here: the guide appears once your AI saves it.</li>
      </ol>
      <p className="select-all rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-950 dark:text-slate-300">{request}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={copy}>
          <Copy className="mr-2 h-4 w-4" /> Copy request
        </Button>
        <Button size="sm" variant="outline" loading={isRefreshing} loadingText="Checking…" onClick={() => startRefresh(() => router.refresh())}>
          <RefreshCw className="mr-2 h-4 w-4" /> Check for the guide
        </Button>
      </div>
      {waiting ? <p className="text-xs text-muted-foreground">Waiting for your AI to save the guide… This page checks again when you come back.</p> : null}
    </div>
  )
}
