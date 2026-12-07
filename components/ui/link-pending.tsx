"use client"

import { useLinkStatus } from "next/link"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Place inside a next/link <Link>: shows a small spinner on that link while
 * the page it points to is loading.
 */
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus()
  return pending ? <Loader2 aria-label="Loading" className={cn("h-4 w-4 shrink-0 animate-spin", className)} /> : null
}
