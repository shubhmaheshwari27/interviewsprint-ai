"use server"

import { requireWritableUser } from "@/lib/session-user"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ActionResult } from "@/types/actions"
import type { Application } from "@prisma/client"

import { CreateApplicationSchema, ApplicationStatusEnum } from "@/lib/schemas"
import { buildJdDigest, techStackOf } from "@/lib/jd-digest"

/**
 * Token-light job descriptions: pasted text is reduced to a compact digest and
 * the full text is not stored. Tech stack is filled from the digest when empty.
 */
function digestFields(role: string, text: string | undefined, techStack: string | undefined) {
  const digest = text?.trim() ? buildJdDigest({ role, text }) : null
  if (!digest) return {}
  return {
    jdDigest: digest,
    jobDescription: null,
    ...(techStack?.trim() ? {} : { techStack: techStackOf(digest) }),
  }
}

// ─── Actions ──────────────────────────────────────────────────────────────────

export async function createApplication(
  formData: FormData
): Promise<ActionResult<Application>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }
  const session = { user: { id: writable.id } }

  const parsed = CreateApplicationSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }

  try {
    const { jobDescription, ...rest } = parsed.data
    const application = await prisma.application.create({
      data: {
        ...rest,
        ...digestFields(rest.roleTitle, jobDescription, rest.techStack),
        applicationDate: new Date(parsed.data.applicationDate),
        userId: session.user.id,
      },
    })
    revalidatePath("/dashboard/applications")
    return { success: true, data: application }
  } catch (error) {
    console.error("Create application error:", error)
    return { success: false, error: "Failed to create application." }
  }
}

// ─── Dedicated Status Update (partial, safe) ─────────────────────────────────

export async function updateApplicationStatus(
  id: string,
  status: string
): Promise<ActionResult<Application>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }
  const session = { user: { id: writable.id } }

  const parsed = ApplicationStatusEnum.safeParse(status)
  if (!parsed.success) {
    return { success: false, error: "Invalid status value." }
  }

  try {
    const result = await prisma.application.updateMany({
      where: { id, userId: session.user.id },
      data: { status: parsed.data },
    })

    if (result.count === 0) {
      return { success: false, error: "Application not found." }
    }

    const updated = await prisma.application.findUniqueOrThrow({ where: { id } })
    revalidatePath(`/dashboard/applications/${id}`)
    revalidatePath("/dashboard/applications")
    return { success: true, data: updated }
  } catch (error) {
    console.error("Update application status error:", error)
    return { success: false, error: "Failed to update status." }
  }
}

// ─── Full Application Update (form-based, safe partial) ──────────────────────

export async function updateApplication(
  id: string,
  formData: FormData
): Promise<ActionResult<Application>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }
  const session = { user: { id: writable.id } }

  const UpdateSchema = CreateApplicationSchema.partial()
  const raw = Object.fromEntries(formData)
  const parsed = UpdateSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }

  try {
    // CRITICAL FIX: Only include fields that were actually submitted in the FormData.
    // This prevents Zod's .default("") from overwriting existing DB values with empty strings
    // when a field was not included in the form submission.
    const submittedKeys = new Set(formData.keys())
    const data: Record<string, unknown> = {}

    for (const key of submittedKeys) {
      if (key in parsed.data) {
        if (key === "applicationDate") {
          const dateVal = (parsed.data as Record<string, unknown>)[key]
          if (dateVal) {
            data[key] = new Date(dateVal as string)
          }
        } else if (key === "jobDescription") {
          // Pasted text becomes a digest; an empty box keeps the summary we already have.
          const text = parsed.data.jobDescription
          if (text?.trim()) {
            const role = parsed.data.roleTitle ?? (await prisma.application.findFirst({ where: { id, userId: session.user.id }, select: { roleTitle: true } }))?.roleTitle
            Object.assign(data, digestFields(role ?? "", text, submittedKeys.has("techStack") ? parsed.data.techStack : undefined))
          }
        } else {
          data[key] = (parsed.data as Record<string, unknown>)[key]
        }
      }
    }
    if (data.jdDigest && !String(data.techStack ?? "").trim()) {
      data.techStack = techStackOf(data.jdDigest as Parameters<typeof techStackOf>[0])
    }

    if (Object.keys(data).length === 0) {
      return { success: false, error: "No fields to update." }
    }

    const result = await prisma.application.updateMany({
      where: { id, userId: session.user.id },
      data,
    })

    if (result.count === 0) {
      return { success: false, error: "Application not found." }
    }

    const updated = await prisma.application.findUniqueOrThrow({ where: { id } })
    revalidatePath(`/dashboard/applications/${id}`)
    revalidatePath("/dashboard/applications")
    return { success: true, data: updated }
  } catch (error) {
    console.error("Update application error:", error)
    return { success: false, error: "Failed to update application." }
  }
}

export async function deleteApplication(
  id: string
): Promise<ActionResult<void>> {
  const writable = await requireWritableUser()
  if ("error" in writable) return { success: false, error: writable.error }
  const session = { user: { id: writable.id } }

  try {
    const result = await prisma.application.deleteMany({
      where: { id, userId: session.user.id },
    })

    if (result.count === 0) {
      return { success: false, error: "Application not found." }
    }

    revalidatePath("/dashboard/applications")
    return { success: true }
  } catch (error) {
    console.error("Delete application error:", error)
    return { success: false, error: "Failed to delete application." }
  }
}
