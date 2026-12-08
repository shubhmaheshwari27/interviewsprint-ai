"use client"

import { useFormStatus } from "react-dom"
import { Button } from "@/components/ui/button"

/** Allow / Cancel for the consent form, with a spinner on the one that was pressed. */
export function ConsentButtons({ disabled }: { disabled?: boolean }) {
  const { pending, data } = useFormStatus()
  const choice = pending ? data?.get("decision") : null
  return (
    <>
      <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1" disabled={pending} loading={choice === "deny"} loadingText="Cancelling…">
        Cancel
      </Button>
      <Button type="submit" name="decision" value="approve" className="flex-1" disabled={disabled || pending} loading={choice === "approve"} loadingText="Connecting…">
        Allow
      </Button>
    </>
  )
}
