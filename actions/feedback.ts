"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { requireWritableUser } from "@/lib/session-user"
import {
  DAILY_FEEDBACK_LIMIT,
  FeedbackInputSchema,
  FeedbackStatusSchema,
  cleanPagePath,
  isFeedbackAdmin,
} from "@/lib/feedback"
import type { ActionResult } from "@/types/actions"

const BOARD = "/dashboard/feedback"

export async function submitFeedback(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }

  const parsed = FeedbackInputSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const recent = await prisma.feedback.count({ where: { userId: writable.id, createdAt: { gte: since } } })
  if (recent >= DAILY_FEEDBACK_LIMIT) {
    return { success: false, error: `You can send ${DAILY_FEEDBACK_LIMIT} items a day. Thanks for all the feedback! Try again tomorrow.` }
  }

  const { category, title, description, link, contactEmail, page } = parsed.data
  try {
    // The author's own item starts with their vote.
    const item = await prisma.feedback.create({
      data: {
        userId: writable.id,
        category,
        title,
        description,
        link: link ?? null,
        contactEmail: contactEmail ?? null,
        page: cleanPagePath(page) ?? null,
        voteCount: 1,
        votes: { create: { userId: writable.id } },
      },
      select: { id: true },
    })
    revalidatePath(BOARD)
    return { success: true, data: item }
  } catch (error) {
    console.error("Submit feedback error:", error)
    return { success: false, error: "Couldn't send your feedback. Please try again." }
  }
}

/** Add or remove the current user's upvote. */
export async function toggleFeedbackVote(feedbackId: string): Promise<ActionResult<{ voted: boolean; voteCount: number }>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }

  const exists = await prisma.feedback.findUnique({ where: { id: feedbackId }, select: { id: true } })
  if (!exists) return { success: false, error: "That item no longer exists." }

  const key = { feedbackId_userId: { feedbackId, userId: writable.id } }
  try {
    const voted = !(await prisma.feedbackVote.findUnique({ where: key, select: { id: true } }))
    const updated = await prisma.$transaction(async (tx) => {
      if (voted) await tx.feedbackVote.create({ data: { feedbackId, userId: writable.id } })
      else await tx.feedbackVote.delete({ where: key })
      return tx.feedback.update({
        where: { id: feedbackId },
        data: { voteCount: { increment: voted ? 1 : -1 } },
        select: { voteCount: true },
      })
    })
    revalidatePath(BOARD)
    return { success: true, data: { voted, voteCount: updated.voteCount } }
  } catch (error) {
    // A double click can race: the unique index stops a second vote.
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2025")) {
      const voteCount = (await prisma.feedback.findUnique({ where: { id: feedbackId }, select: { voteCount: true } }))?.voteCount ?? 0
      const voted = !!(await prisma.feedbackVote.findUnique({ where: key, select: { id: true } }))
      return { success: true, data: { voted, voteCount } }
    }
    console.error("Vote error:", error)
    return { success: false, error: "Couldn't save your vote. Please try again." }
  }
}

/** Site owner only (ADMIN_EMAILS). */
export async function setFeedbackStatus(feedbackId: string, status: string): Promise<ActionResult> {
  const session = await auth()
  if (!isFeedbackAdmin(session?.user?.email)) return { success: false, error: "Only the site owner can change the status." }

  const parsed = FeedbackStatusSchema.safeParse(status)
  if (!parsed.success) return { success: false, error: "Unknown status." }

  try {
    await prisma.feedback.update({ where: { id: feedbackId }, data: { status: parsed.data } })
    revalidatePath(BOARD)
    return { success: true }
  } catch {
    return { success: false, error: "That item no longer exists." }
  }
}
