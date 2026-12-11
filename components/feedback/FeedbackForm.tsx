"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { submitFeedback } from "@/actions/feedback"
import { FEEDBACK_CATEGORIES } from "@/lib/feedback"

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"

export function FeedbackForm({ disabled, fromPage }: { disabled?: boolean; fromPage?: string }) {
  const formRef = useRef<HTMLFormElement>(null)
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (fromPage) data.set("page", fromPage)
    setError(null)
    startTransition(async () => {
      const result = await submitFeedback(data)
      if (result.success) {
        formRef.current?.reset()
        toast.success("Thanks! Your feedback is on the board.")
        router.refresh()
      } else {
        setError(result.error)
        toast.error(result.error)
      }
    })
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" aria-describedby={error ? "feedback-error" : undefined}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="fb-category">Type</Label>
          <select id="fb-category" name="category" required defaultValue="FEATURE" className={selectClass} disabled={disabled}>
            {Object.entries(FEEDBACK_CATEGORIES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="fb-title">Title</Label>
          <Input id="fb-title" name="title" required minLength={5} maxLength={120} placeholder="e.g. Export applications to Excel" disabled={disabled} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="fb-description">Details</Label>
        <Textarea
          id="fb-description"
          name="description"
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          placeholder="What would you like, or what went wrong? For a bug: what you did, what you expected, what happened."
          disabled={disabled}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="fb-link">Screenshot or link <span className="text-muted-foreground font-normal">(optional)</span></Label>
          <Input id="fb-link" name="link" type="url" maxLength={500} placeholder="https://… (e.g. a shared image link)" disabled={disabled} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="fb-contact">Contact email <span className="text-muted-foreground font-normal">(optional, only the owner sees it)</span></Label>
          <Input id="fb-contact" name="contactEmail" type="email" maxLength={200} placeholder="If you'd like a reply" disabled={disabled} />
        </div>
      </div>
      {error && <p id="feedback-error" role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" loading={isPending} loadingText="Sending…" disabled={disabled}>Send feedback</Button>
        <p className="text-xs text-muted-foreground">Other signed-in users can see and upvote it. Don't include passwords or personal data.</p>
      </div>
    </form>
  )
}
