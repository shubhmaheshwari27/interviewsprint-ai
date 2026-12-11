"use client"

import { useState, useTransition } from "react"
import { ChevronUp } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { toggleFeedbackVote } from "@/actions/feedback"

export function VoteButton({ id, voted, count, disabled }: { id: string; voted: boolean; count: number; disabled?: boolean }) {
  const [state, setState] = useState({ voted, count })
  const [isPending, startTransition] = useTransition()

  function onClick() {
    const before = state
    // Optimistic: show the change at once, roll back on error.
    setState({ voted: !before.voted, count: before.count + (before.voted ? -1 : 1) })
    startTransition(async () => {
      const result = await toggleFeedbackVote(id)
      if (result.success) setState({ voted: result.data.voted, count: result.data.voteCount })
      else {
        setState(before)
        toast.error(result.error)
      }
    })
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || isPending}
      aria-pressed={state.voted}
      aria-label={`${state.voted ? "Remove your upvote" : "Upvote"} (${state.count} vote${state.count === 1 ? "" : "s"})`}
      className={cn(
        "flex w-14 shrink-0 flex-col items-center rounded-lg border px-2 py-1.5 text-sm font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
        state.voted
          ? "border-primary bg-primary/10 text-primary"
          : "border-slate-200 text-slate-600 hover:border-primary/60 hover:text-primary dark:border-slate-700 dark:text-slate-300"
      )}
    >
      <ChevronUp className="h-4 w-4" aria-hidden />
      {state.count}
    </button>
  )
}
