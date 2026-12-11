"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { setFeedbackStatus } from "@/actions/feedback"
import { FEEDBACK_STATUSES } from "@/lib/feedback"

/** Shown only to the site owner (ADMIN_EMAILS). */
export function StatusSelect({ id, status }: { id: string; status: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <select
      aria-label="Change status"
      defaultValue={status}
      disabled={isPending}
      onChange={(e) => {
        const next = e.target.value
        startTransition(async () => {
          const result = await setFeedbackStatus(id, next)
          if (result.success) {
            toast.success(`Marked as ${FEEDBACK_STATUSES[next as keyof typeof FEEDBACK_STATUSES]}.`)
            router.refresh()
          } else toast.error(result.error)
        })
      }}
      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
    >
      {Object.entries(FEEDBACK_STATUSES).map(([value, label]) => (
        <option key={value} value={value}>{label}</option>
      ))}
    </select>
  )
}
