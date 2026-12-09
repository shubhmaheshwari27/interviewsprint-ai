import { readFile } from "node:fs/promises"
import path from "node:path"

/**
 * The shareable Claude skill (skill/interviewsprint-job-hunt) packaged as a
 * zip, optionally with a profile.md pre-filled from the user's account so the
 * first-run setup only asks what the app doesn't know.
 */

export const SKILL_NAME = "interviewsprint-job-hunt"
export const SKILL_FILES = [
  "SKILL.md",
  "profile.template.md",
  "references/daily-run.md",
  "references/inbox-check.md",
  "references/interview-prep.md",
  "references/scheduling.md",
] as const

const SKILL_DIR = path.join(process.cwd(), "skill", SKILL_NAME)

export async function readSkillFiles(): Promise<{ name: string; content: string }[]> {
  return Promise.all(SKILL_FILES.map(async (name) => ({ name, content: await readFile(path.join(SKILL_DIR, name), "utf8") })))
}

export type ProfileSeed = {
  name?: string | null
  skills: string[]
  topRoles: string[]
  topLocations: string[]
  portals: string[]
  appUrl: string
}

const line = (label: string, value?: string | null) => `- ${label}: ${value?.trim() ? value.trim() : ""}`

/** profile.md from what InterviewSprint already knows. Never includes email, tokens or keys. */
export function buildProfile(seed: ProfileSeed): string {
  return `# Job-hunt profile

Pre-filled from your InterviewSprint account. Fill in the blanks (or let the skill ask you on its first run).
Everything the routine may say about you comes from this file. It never adds facts that aren't here.

## About me
${line("Name", seed.name)}
${line("Headline", seed.topRoles[0] && seed.skills.length ? `${seed.topRoles[0]} | ${seed.skills.slice(0, 5).join(" · ")}` : "")}
${line("Skills", seed.skills.join(", "))}
- Total experience:
- Current pay:
- Expected pay:
- Notice period:
- Current location:
- Willing to relocate:
- Work authorization:
- Links: LinkedIn, GitHub, portfolio
- Resume file:

## What I'm looking for
${line("Target roles", seed.topRoles.join(", "))}
${line("Must-have stack", seed.skills.slice(0, 8).join(", "))}
- Skip stacks:
- Max years of experience asked:
${line("Preferred cities, in order", seed.topLocations.join(", "))}
- Remote: ; remote abroad:

## Limits (per day)
- Applications: 10
- LinkedIn invites: 10
- Recruiter emails: 10
${line("Portals I use", seed.portals.length ? seed.portals.join(", ") : "LinkedIn, Naukri, Instahyre, Wellfound, Cutshort, Hirist, Foundit, Indeed, company career pages")}
- Send emails from:

## Never contact
- (your current employer, and anyone else)

## Screening answers I'm happy to reuse
| Question | Answer |
|---|---|
| Years of any skill not on my resume | 0 |
| Dropdown with no matching option | leave for me |

## Resume facts (reword or reorder only)
Paste your resume text here.

## InterviewSprint
- App: ${seed.appUrl}
- Connector: ${seed.appUrl}/api/mcp
`
}

// ─── Minimal zip writer (stored, no compression: the files are tiny) ─────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zip(files: { name: string; content: string }[], date = new Date()): Uint8Array {
  const enc = new TextEncoder()
  const dosTime = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff
  const dosDate = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const f of files) {
    const name = enc.encode(f.name)
    const data = enc.encode(f.content)
    const crc = crc32(data)

    const local = new Uint8Array(30 + name.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // UTF-8 names
    lv.setUint16(8, 0, true) // stored
    lv.setUint16(10, dosTime, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(data, 30 + name.length)
    locals.push(local)

    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, dosTime, true)
    cv.setUint16(14, dosDate, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)
    centrals.push(central)
    offset += local.length
  }

  const centralSize = centrals.reduce((n, c) => n + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const out = new Uint8Array(offset + centralSize + end.length)
  let pos = 0
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

/** The skill folder as a zip, with profile.md when a profile is given. */
export async function buildSkillZip(profile?: string): Promise<Uint8Array> {
  const files = await readSkillFiles()
  const entries = files.map((f) => ({ name: `${SKILL_NAME}/${f.name}`, content: f.content }))
  if (profile) entries.push({ name: `${SKILL_NAME}/profile.md`, content: profile })
  return zip(entries)
}
