"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { requireWritableUser } from "@/lib/session-user"
import type { ActionResult } from "@/types/actions"

/** Disconnect an AI app that connected with OAuth: revokes every token it holds for this user. */
export async function disconnectAiApp(oauthClientId: string): Promise<ActionResult<{ revoked: number }>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }
  const res = await prisma.oAuthToken.updateMany({
    where: { userId: writable.id, clientId: oauthClientId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
  revalidatePath("/dashboard/settings")
  return { success: true, data: { revoked: res.count } }
}
