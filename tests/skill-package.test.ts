import { describe, expect, it } from "vitest"
import { inflateRawSync } from "node:zlib"
import { SKILL_FILES, buildProfile, buildSkillZip, crc32, readSkillFiles } from "@/lib/skill/package"

/** Reads a stored zip back (enough to check our own writer). */
function unzip(buf: Uint8Array): Record<string, string> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const out: Record<string, string> = {}
  let pos = 0
  while (view.getUint32(pos, true) === 0x04034b50) {
    const method = view.getUint16(pos + 8, true)
    const crc = view.getUint32(pos + 14, true)
    const size = view.getUint32(pos + 18, true)
    const nameLen = view.getUint16(pos + 26, true)
    const extra = view.getUint16(pos + 28, true)
    const name = new TextDecoder().decode(buf.slice(pos + 30, pos + 30 + nameLen))
    const raw = buf.slice(pos + 30 + nameLen + extra, pos + 30 + nameLen + extra + size)
    const data = method === 0 ? raw : new Uint8Array(inflateRawSync(raw))
    expect(crc32(data)).toBe(crc)
    out[name] = new TextDecoder().decode(data)
    pos += 30 + nameLen + extra + size
  }
  return out
}

describe("shareable skill", () => {
  it("has a valid SKILL.md with frontmatter and all referenced files", async () => {
    const files = await readSkillFiles()
    const skill = files.find((f) => f.name === "SKILL.md")!.content
    expect(skill).toMatch(/^---\r?\nname: interviewsprint-job-hunt\r?\ndescription: .{50,1024}\r?\n---/)
    for (const ref of skill.match(/references\/[a-z-]+\.md/g) ?? []) expect(SKILL_FILES).toContain(ref)
    // No personal data baked in.
    const all = files.map((f) => f.content).join("\n")
    expect(all).not.toMatch(/Shubh|Cognizant|@gmail\.com|@hotmail\.com|\+91/i)
  })

  it("zips the skill folder, with a pre-filled profile when given", async () => {
    const profile = buildProfile({ name: "Asha", skills: ["React", "Node.js"], topRoles: ["Frontend Developer"], topLocations: ["Pune"], portals: ["Naukri"], appUrl: "https://isp.test" })
    expect(profile).toContain("- Name: Asha")
    expect(profile).toContain("Frontend Developer | React · Node.js")
    expect(profile).toContain("https://isp.test/api/mcp")
    const entries = unzip(await buildSkillZip(profile))
    expect(Object.keys(entries).sort()).toEqual([...SKILL_FILES.map((f) => `interviewsprint-job-hunt/${f}`), "interviewsprint-job-hunt/profile.md"].sort())
    expect(entries["interviewsprint-job-hunt/profile.md"]).toBe(profile)
  })
})
