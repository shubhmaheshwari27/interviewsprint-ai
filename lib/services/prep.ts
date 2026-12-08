import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { AnalysisSchema } from "@/lib/ai/analysis"

/**
 * Interview prep written by the user's connected AI app (Claude, ChatGPT,
 * Codex…) through the connector. No API key is needed: the AI app uses the
 * user's own subscription to write the guide and saves it here.
 */

export const PrepInputSchema = z.object({
  interviewQuestions: z
    .array(z.object({ category: z.string().trim().min(1).max(60), question: z.string().trim().min(1).max(600) }))
    .min(3).max(40)
    .describe("Likely interview questions with a category (e.g. React, JavaScript, Behavioral, Project)"),
  skillGaps: z
    .array(z.object({ skill: z.string().trim().min(1).max(60), importance: z.enum(["High", "Medium", "Low"]), reason: z.string().trim().max(400) }))
    .max(20)
    .describe("Skills the job asks for that the candidate should strengthen"),
  resumeTips: z.array(z.string().trim().min(1).max(400)).max(15).describe("Concrete resume / talking-point tips for this job"),
  preparationRoadmap: z
    .array(z.object({ week: z.number().int().min(1).max(12), focus: z.string().trim().min(1).max(200), resources: z.array(z.string().trim().max(200)).max(8) }))
    .max(12)
    .describe("Short plan; use week 1 for 'before the interview' when the interview is soon"),
})
export type PrepInput = z.infer<typeof PrepInputSchema>

export const CONNECTOR_SOURCE = "CONNECTOR"

export async function saveInterviewPrep(userId: string, applicationId: string, input: PrepInput, client: string) {
  const app = await prisma.application.findFirst({ where: { id: applicationId, userId }, select: { id: true, companyName: true, roleTitle: true } })
  if (!app) return { error: "Application not found." as const }
  const analysis = AnalysisSchema.parse(input)
  const data = {
    interviewQuestions: analysis.interviewQuestions,
    skillGaps: analysis.skillGaps,
    resumeTips: analysis.resumeTips,
    preparationRoadmap: analysis.preparationRoadmap,
    source: CONNECTOR_SOURCE,
    model: client.slice(0, 80),
    tokensUsed: null,
  }
  await prisma.aIAnalysis.upsert({ where: { applicationId: app.id }, create: { applicationId: app.id, ...data }, update: data })
  return { applicationId: app.id, company: app.companyName, role: app.roleTitle, questions: analysis.interviewQuestions.length }
}
