// Runs `prisma migrate deploy` during the build.
// - P3005: the database was originally created with `prisma db push` (no migration
//   history). The first migration is marked as already applied ("baselined") and the
//   deploy is retried, so only the new migrations run.
// - P3009: an earlier migration failed. If that migration's folder no longer exists in
//   prisma/migrations (it was replaced by a fixed one), it is marked as rolled back and
//   the deploy is retried. A failed migration that is still in the repo is never touched.
import { execSync } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"

const run = (cmd) => execSync(cmd, { stdio: "pipe", encoding: "utf8" })
const output = (error) => `${error.stdout ?? ""}${error.stderr ?? ""}`

if (!process.env.DATABASE_URL) {
  console.log("[migrate] DATABASE_URL not set - skipping migrations.")
  process.exit(0)
}

const MAX_ATTEMPTS = 5
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
  try {
    console.log(run("npx prisma migrate deploy"))
    process.exit(0)
  } catch (error) {
    const out = output(error)
    // Temporary: database asleep (Neon cold start), unreachable for a moment, or the
    // migration lock still held by another build. Wait and try again.
    if (/P1001|P1002|advisory lock/.test(out) && attempt < MAX_ATTEMPTS - 1) {
      const delay = 5000 * (attempt + 1)
      console.log(`[migrate] Database busy or waking up - retrying in ${delay / 1000}s.`)
      wait(delay)
      continue
    }
    if (out.includes("P3005") && attempt === 0) {
      console.log("[migrate] Existing database without migration history - baselining the initial migration.")
      console.log(run("npx prisma migrate resolve --applied 20260507110243_init"))
      continue
    }
    const failed = out.includes("P3009") ? out.match(/`([0-9]{14}_[A-Za-z0-9_]+)`/)?.[1] : null
    if (failed && !existsSync(path.join("prisma", "migrations", failed))) {
      console.log(`[migrate] Failed migration ${failed} was removed from the repo - marking it rolled back.`)
      console.log(run(`npx prisma migrate resolve --rolled-back ${failed}`))
      continue
    }
    console.error(out)
    process.exit(1)
  }
}
console.error(`[migrate] Gave up after ${MAX_ATTEMPTS} attempts.`)
process.exit(1)
