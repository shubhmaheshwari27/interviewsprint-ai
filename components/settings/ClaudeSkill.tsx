"use client"

import { useState } from "react"
import { Download } from "lucide-react"
import { Button } from "@/components/ui/button"

export const SKILL_DOWNLOADED_KEY = "isp:skill-downloaded"

const TABS = {
  code: {
    label: "Claude Code / desktop app",
    steps: [
      "Download the zip below and unzip it.",
      "Move the interviewsprint-job-hunt folder into ~/.claude/skills/ (on Windows: C:\\Users\\<you>\\.claude\\skills\\).",
      "Connect InterviewSprint first (the card above), then say: \"run my job hunt\". The first run asks a few setup questions.",
    ],
  },
  web: {
    label: "claude.ai",
    steps: [
      "Download the zip below (keep it zipped).",
      "In claude.ai open Settings → Capabilities → Skills → Upload skill, and choose the zip.",
      "Add InterviewSprint as a custom connector (card above), then say: \"run my job hunt\".",
    ],
  },
} as const

/** Download the shareable Claude skill, pre-filled from this account. */
export function ClaudeSkill({ demo }: { demo: boolean }) {
  const [tab, setTab] = useState<keyof typeof TABS>("code")
  const [clicked, setClicked] = useState(false)

  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted-foreground">
        The same routine we use every day: searches portals in Claude in Chrome, applies to jobs that fit with an honest
        tailored resume, sends recruiter emails and LinkedIn invites within safe limits, checks replies, writes interview
        prep and logs it all here. It never signs in, pays, or invents experience for you.
      </p>
      <div className="flex gap-2" role="tablist">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) => (
          <Button key={k} size="sm" variant={tab === k ? "default" : "outline"} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {TABS[k].label}
          </Button>
        ))}
      </div>
      <ol className="list-decimal pl-5 space-y-1.5">
        {TABS[tab].steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild>
          <a
            href={demo ? "/api/skill?generic=1" : "/api/skill"}
            download="interviewsprint-job-hunt.zip"
            onClick={() => {
              setClicked(true)
              try { localStorage.setItem(SKILL_DOWNLOADED_KEY, new Date().toISOString()) } catch {}
            }}
          >
            <Download className="mr-2 h-4 w-4" /> {demo ? "Download the skill" : "Download my skill"}
          </a>
        </Button>
        <span className="text-xs text-muted-foreground">
          {clicked
            ? "Downloading… unzip it and follow the steps above."
            : demo
              ? "Generic version (sign in with your own account to get it pre-filled)."
              : "Includes a profile.md pre-filled with your name, skills, roles and cities. Never your email or tokens."}
        </span>
      </div>
    </div>
  )
}
