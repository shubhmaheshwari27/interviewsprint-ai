"use client"

import { useState, useTransition } from "react"
import { updateApplicationStatus } from "@/actions/applications"
import { statusConfig } from "@/lib/utils"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { ChevronDown, Loader2 } from "lucide-react"
import { ApplicationStatusBadge } from "./ApplicationStatusBadge"

interface StatusUpdateDropdownProps {
  applicationId: string
  currentStatus: string
}

export function StatusUpdateDropdown({ applicationId, currentStatus }: StatusUpdateDropdownProps) {
  const [isPending, startTransition] = useTransition()
  // Show the chosen status straight away while it saves.
  const [pendingStatus, setPendingStatus] = useState<string | null>(null)

  async function handleUpdate(status: string) {
    if (status === currentStatus) return

    setPendingStatus(status)
    startTransition(async () => {
      const result = await updateApplicationStatus(applicationId, status)
      setPendingStatus(null)
      if (result.success) {
        toast.success(`Status updated to ${statusConfig[status as keyof typeof statusConfig].label}`)
      } else {
        toast.error(result.error)
      }
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-auto p-0 hover:bg-transparent" disabled={isPending} aria-busy={isPending || undefined}>
          <ApplicationStatusBadge status={(pendingStatus ?? currentStatus) as any} />
          {isPending ? (
            <Loader2 className="ml-1 h-3 w-3 animate-spin text-muted-foreground" aria-label="Saving status" />
          ) : (
            <ChevronDown className="ml-1 h-3 w-3 text-muted-foreground" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {Object.entries(statusConfig).map(([key, config]) => (
          <DropdownMenuItem 
            key={key} 
            onClick={() => handleUpdate(key)}
            className="flex items-center gap-2 cursor-pointer"
          >
            <div className={`w-2 h-2 rounded-full ${config.color}`} />
            {config.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
