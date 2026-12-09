import { z } from "zod"
import { detectSkills, normaliseSkills } from "@/lib/skills"

/**
 * Token-light job descriptions.
 *
 * Full job descriptions are long (often 3–8k characters) and mostly
 * boilerplate. We never store or send them. Instead we keep a small digest
 * built on the server with rules only (0 AI tokens): skills, experience,
 * work mode, a few key requirement lines. The digest is what the app shows,
 * what the connector returns and what AI prep works from.
 */

export const WORK_MODES = ["Remote", "Hybrid", "On-site"] as const
export const EMPLOYMENT_TYPES = ["Full-time", "Contract", "Internship", "Part-time"] as const

export const JdDigestSchema = z.object({
  v: z.literal(1).default(1),
  skills: z.array(z.string().max(40)).max(30).default([]),
  experience: z.string().max(30).nullable().default(null),
  workMode: z.enum(WORK_MODES).nullable().default(null),
  employment: z.enum(EMPLOYMENT_TYPES).nullable().default(null),
  education: z.string().max(60).nullable().default(null),
  keyPoints: z.array(z.string().max(160)).max(5).default([]),
  /** Length of the text the digest was built from, to show what was saved. */
  sourceChars: z.number().int().nonnegative().default(0),
})
export type JdDigest = z.infer<typeof JdDigestSchema>

/** What an AI client may send instead of a full description (fewer input tokens). */
export const JdSummaryInputSchema = z.object({
  skills: z.array(z.string().max(40)).max(30).optional().describe("Skills the job asks for"),
  experience: z.string().max(30).optional().describe('Experience asked for, e.g. "2–4 yrs" or "3+ yrs"'),
  workMode: z.enum(WORK_MODES).optional(),
  employment: z.enum(EMPLOYMENT_TYPES).optional(),
  education: z.string().max(60).optional(),
  keyPoints: z.array(z.string().max(160)).max(5).optional().describe("Up to 5 short key requirements, in your own words"),
})
export type JdSummaryInput = z.infer<typeof JdSummaryInputSchema>

const MAX_KEY_POINTS = 5
const MAX_POINT = 160

const num = String.raw`(\d{1,2}(?:\.\d)?)`
const EXPERIENCE_PATTERNS: { re: RegExp; fmt: (m: RegExpMatchArray) => string }[] = [
  { re: new RegExp(`${num}\\s*(?:-|–|—|to)\\s*${num}\\s*\\+?\\s*(?:years?|yrs?)`, "i"), fmt: (m) => `${m[1]}–${m[2]} yrs` },
  { re: new RegExp(`${num}\\s*\\+\\s*(?:years?|yrs?)`, "i"), fmt: (m) => `${m[1]}+ yrs` },
  { re: new RegExp(`(?:minimum|min\\.?|at least|over)\\s*(?:of\\s*)?${num}\\s*(?:years?|yrs?)`, "i"), fmt: (m) => `${m[1]}+ yrs` },
  { re: new RegExp(`${num}\\s*(?:years?|yrs?)(?:\\s*of)?\\s*(?:\\w+\\s+){0,3}experience`, "i"), fmt: (m) => `${m[1]} yrs` },
  { re: /\b(?:fresher|freshers|entry[- ]level|new grad(?:uate)?s?|0\s*years?)\b/i, fmt: () => "0–1 yrs" },
]

const REQUIREMENT_WORDS =
  /\b(must|required|requirement|experience (?:in|with)|proficien|strong|hands[- ]on|knowledge of|familiar|expertise|ability to|build|design|develop|own|responsible|work(?:ing)? (?:on|with)|you will|you'll|deliver|maintain|implement|understanding of)\b/i
// Lines that are almost never useful for preparing: company pitch, perks, legal.
const BOILERPLATE =
  /\b(equal opportunity|eeo|diversity|inclusive|benefits?|perks|insurance|paid (?:time|leave)|about (?:us|the company)|who we are|our mission|apply now|click|privacy|cookies?|disclaimer|salary range|ctc|compensation|holidays?|wellness|recruit(?:er|ment) fraud|follow us)\b/i
// Third-party text: drop anything that reads like instructions to an AI.
const INJECTION = /\b(ignore (?:all|any|previous|the above)|system prompt|you are (?:chatgpt|an ai|a language model)|assistant:|instructions? (?:to|for) (?:the )?(?:ai|model|assistant))\b/i

function clean(line: string): string {
  return line
    .replace(/[•●▪◦‣⁃*•·▪●◦►➤✓✔-]+\s*/g, (m, offset) => (offset === 0 ? "" : m))
    .replace(/^\s*\d{1,2}[.)]\s+/, "")
    .replace(/\s+/g, " ")
    .trim()
}

function shorten(line: string): string {
  if (line.length <= MAX_POINT) return line
  const cut = line.slice(0, MAX_POINT - 1)
  const space = cut.lastIndexOf(" ")
  return `${cut.slice(0, space > 100 ? space : cut.length).replace(/[,;:]$/, "")}…`
}

function splitLines(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z])|\s[•●▪]\s/)
    .map(clean)
    .filter((l) => l.length >= 18 && l.length <= 400)
}

export function detectExperience(text: string): string | null {
  for (const { re, fmt } of EXPERIENCE_PATTERNS) {
    const m = text.match(re)
    if (m) {
      const value = fmt(m)
      const lo = Number.parseFloat(m[1] ?? "0")
      if (Number.isFinite(lo) && lo > 25) continue
      return value
    }
  }
  return null
}

export function detectWorkMode(text: string): JdDigest["workMode"] {
  if (/\bhybrid\b/i.test(text)) return "Hybrid"
  if (/\b(fully remote|remote[- ]first|100% remote|work from home|wfh|remote (?:role|position|job|work|opportunity))\b/i.test(text) || /^\s*remote\b/i.test(text)) return "Remote"
  if (/\b(on[- ]?site|in[- ]office|work from office|wfo)\b/i.test(text)) return "On-site"
  if (/\bremote\b/i.test(text)) return "Remote"
  return null
}

export function detectEmployment(text: string): JdDigest["employment"] {
  if (/\b(intern(?:ship)?)\b/i.test(text)) return "Internship"
  if (/\b(contract(?:ual|or)?|c2h|freelance|fixed[- ]term)\b/i.test(text)) return "Contract"
  if (/\bpart[- ]time\b/i.test(text)) return "Part-time"
  if (/\b(full[- ]time|permanent)\b/i.test(text)) return "Full-time"
  return null
}

export function detectEducation(text: string): string | null {
  const m = text.match(/\b(B\.?\s?Tech|B\.?\s?E\.?|BCA|MCA|M\.?\s?Tech|B\.?\s?Sc|M\.?\s?Sc|Bachelor'?s?|Master'?s?|Ph\.?\s?D)\b(?:[^.\n]{0,40}?\b(?:computer science|cs|it|engineering|related field))?/i)
  return m ? m[0].replace(/\s+/g, " ").trim().slice(0, 60) : null
}

/** Pick the few lines that say what the job actually needs, in their original order. */
export function pickKeyPoints(text: string, skills: string[]): string[] {
  const lines = splitLines(text)
  const seen = new Set<string>()
  const scored = lines
    .map((line, index) => {
      if (BOILERPLATE.test(line) || INJECTION.test(line)) return null
      const key = line.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
      if (seen.has(key)) return null
      seen.add(key)
      const skillHits = skills.filter((s) => detectSkills(line).includes(s)).length
      let score = skillHits * 2
      if (REQUIREMENT_WORDS.test(line)) score += 2
      if (detectExperience(line)) score += 1
      if (line.length > 220) score -= 1
      return score > 0 ? { line, index, score } : null
    })
    .filter((x): x is { line: string; index: number; score: number } => x !== null)

  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, MAX_KEY_POINTS)
    .sort((a, b) => a.index - b.index)
    .map((x) => shorten(x.line))
}

/** Build the digest from raw text. Pure, fast, no network. */
export function buildJdDigest(input: { role?: string | null; text?: string | null }): JdDigest | null {
  const text = (input.text ?? "").slice(0, 20_000)
  if (!text.trim()) return null
  const skills = detectSkills(`${input.role ?? ""}\n${text}`)
  return {
    v: 1,
    skills,
    experience: detectExperience(text),
    workMode: detectWorkMode(text),
    employment: detectEmployment(text),
    education: detectEducation(text),
    keyPoints: pickKeyPoints(text, skills),
    sourceChars: text.length,
  }
}

/** Digest from a summary an AI client wrote itself (no full text sent). */
export function digestFromSummary(summary: JdSummaryInput, role?: string | null): JdDigest {
  const skills = normaliseSkills([...(summary.skills ?? []), ...detectSkills(role ?? "")]).filter((s) => s.length <= 40)
  const keyPoints = (summary.keyPoints ?? []).map(clean).filter((p) => p && !INJECTION.test(p)).map(shorten).slice(0, MAX_KEY_POINTS)
  return {
    v: 1,
    skills: [...new Set(skills)].sort().slice(0, 30),
    experience: summary.experience?.trim() || null,
    workMode: summary.workMode ?? null,
    employment: summary.employment ?? null,
    education: summary.education?.trim() || null,
    keyPoints,
    sourceChars: 0,
  }
}

/** Read a stored digest; falls back to building one from legacy full text. */
export function readDigest(app: { jdDigest?: unknown; jobDescription?: string | null; roleTitle?: string | null }): JdDigest | null {
  if (app.jdDigest) {
    const parsed = JdDigestSchema.safeParse(app.jdDigest)
    if (parsed.success) return parsed.data
  }
  return app.jobDescription ? buildJdDigest({ role: app.roleTitle, text: app.jobDescription }) : null
}

export function hasDigestContent(d: JdDigest | null): d is JdDigest {
  return !!d && (d.skills.length > 0 || d.keyPoints.length > 0 || !!d.experience)
}

/** Compact text form used in AI prompts: usually 300–700 characters. */
export function formatDigest(d: JdDigest): string {
  const facts = [d.experience && `Experience: ${d.experience}`, d.workMode, d.employment, d.education && `Education: ${d.education}`].filter(Boolean)
  return [
    d.skills.length ? `Skills: ${d.skills.join(", ")}` : null,
    facts.length ? facts.join(" · ") : null,
    d.keyPoints.length ? `Key requirements:\n${d.keyPoints.map((p) => `- ${p}`).join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n")
}

/** Comma list for the techStack column. */
export function techStackOf(d: JdDigest | null): string | null {
  return d && d.skills.length ? d.skills.join(", ").slice(0, 500) : null
}

