import { z } from "zod"

/** Feedback board rules, kept free of database calls so they are easy to test. */

export const FEEDBACK_CATEGORIES = {
  FEATURE: "Feature request",
  IMPROVEMENT: "Improvement",
  BUG: "Bug",
  IDEA: "Idea",
  FEEDBACK: "General feedback",
} as const
export type FeedbackCategory = keyof typeof FEEDBACK_CATEGORIES

export const FEEDBACK_STATUSES = {
  OPEN: "Open",
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  DONE: "Done",
  DECLINED: "Not planned",
} as const
export type FeedbackStatus = keyof typeof FEEDBACK_STATUSES

/** Submissions allowed per user in 24 hours. */
export const DAILY_FEEDBACK_LIMIT = 5

const optional = (schema: z.ZodString) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional())

export const FeedbackInputSchema = z.object({
  category: z.enum(Object.keys(FEEDBACK_CATEGORIES) as [FeedbackCategory, ...FeedbackCategory[]], {
    error: "Pick a category.",
  }),
  title: z.string().trim().min(5, "Give it a short title (at least 5 characters).").max(120, "Keep the title under 120 characters."),
  description: z
    .string()
    .trim()
    .min(10, "Describe it in a sentence or two (at least 10 characters).")
    .max(2000, "Keep the description under 2,000 characters."),
  link: optional(
    z.string().trim().max(500).url("The link must be a full URL, e.g. https://…").refine((u) => /^https?:\/\//i.test(u), "Only http(s) links.")
  ),
  contactEmail: optional(z.string().trim().max(200).email("That email address doesn't look right.")),
  page: optional(z.string().trim().max(200)),
})
export type FeedbackInput = z.infer<typeof FeedbackInputSchema>

export const FeedbackStatusSchema = z.enum(Object.keys(FEEDBACK_STATUSES) as [FeedbackStatus, ...FeedbackStatus[]])

/** Site owners: comma-separated ADMIN_EMAILS. No roles table; this is the only elevated permission. */
export function isFeedbackAdmin(email: string | null | undefined, adminEmails = process.env.ADMIN_EMAILS ?? ""): boolean {
  if (!email) return false
  const admins = adminEmails
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return admins.includes(email.trim().toLowerCase())
}

/** Only keep a same-site path for "page", never a full URL with query strings. */
export function cleanPagePath(page: string | undefined): string | undefined {
  if (!page || !page.startsWith("/") || page.startsWith("//")) return undefined
  return page.split(/[?#]/)[0].slice(0, 200)
}
