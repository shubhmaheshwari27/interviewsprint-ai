"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Circle, X } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { SKILL_DOWNLOADED_KEY } from "@/components/settings/ClaudeSkill"

export type SetupStep = { id: string; title: string; text: string; href: string; done: boolean; optional?: boolean }

const DISMISS_KEY = "isp:setup-dismissed"

/** "Get set up" card: each step checks itself from real data; hides when done or dismissed. */
export function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const [skillDone, setSkillDone] = useState(false)
  const [dismissed, setDismissed] = useState(true) // avoid a flash before localStorage is read

  useEffect(() => {
    try {
      setSkillDone(!!localStorage.getItem(SKILL_DOWNLOADED_KEY))
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1")
    } catch {
      setDismissed(false)
    }
  }, [])

  const all = steps.map((s) => (s.id === "skill" ? { ...s, done: s.done || skillDone } : s))
  const required = all.filter((s) => !s.optional)
  const doneCount = all.filter((s) => s.done).length
  if (dismissed || required.every((s) => s.done)) return null

  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="text-lg">Get set up ({doneCount}/{all.length})</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            About 5 minutes. <Link href="/guide" className="underline underline-offset-2">Read the full guide</Link>
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Hide setup checklist"
          onClick={() => {
            setDismissed(true)
            try { localStorage.setItem(DISMISS_KEY, "1") } catch {}
          }}
        >
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 mb-4" aria-hidden>
          <div className="h-1.5 rounded-full bg-primary transition-all" style={{ width: `${(doneCount / all.length) * 100}%` }} />
        </div>
        <ol className="grid gap-3 sm:grid-cols-2">
          {all.map((s) => (
            <li key={s.id}>
              <Link href={s.href} className="flex gap-3 rounded-lg p-2 -m-2 hover:bg-white/60 dark:hover:bg-slate-900/60">
                {s.done ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Done" />
                ) : (
                  <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-label="Not done" />
                )}
                <span>
                  <span className={`font-medium ${s.done ? "line-through text-muted-foreground" : ""}`}>
                    {s.title}
                    {s.optional ? <span className="ml-1 text-xs font-normal text-muted-foreground">(optional)</span> : null}
                  </span>
                  <span className="block text-xs text-muted-foreground">{s.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
