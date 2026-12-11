# Engineering story

What was built, why, what went wrong and how it was fixed. Everything here can be checked against
`git log`, the code, or the tests. For how the parts fit together, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Numbers you can verify

| Fact | Value | How to check |
|---|---|---|
| Commits | 66, from 2026-05-08 to 2026-12-11 | `git log --oneline \| wc -l` |
| Commits made with Claude Code | 41 of 66 carry a `Co-Authored-By: Claude` line | `git log --format=%B \| grep -c "Co-Authored-By: Claude"` |
| Automated tests | 89 Vitest cases in 15 files, plus 10 JUnit tests in the Java service | `tests/`, `analytics-service/src/test` |
| Database migrations | 6 | `prisma/migrations/` |
| MCP tools | 16, plus 5 prompts and 1 resource | `lib/mcp/server.ts` |
| Counted on | 2026-12-11 | Re-run the commands above before quoting them |
| Real usage | The author's own job hunt: 369 applications tracked by 2026-12-10 | `/dashboard/analytics` on the author's account |

Numbers not to claim: response times (never measured), user counts (not tracked), uptime.

## How it was built

### Phase 1: the first version (May 2026)

A job-application tracker with Next.js 16 server actions, Prisma, Postgres and Auth.js (Google and
email/password). AI prep went through Gemini at first and moved to OpenAI (`gpt-4.1-mini`) within the first day
(commit e564a48). The same day, 19 early planning documents (API spec, schema, roadmap and so on) were removed
from the repository.

### Phase 2: making it a real tool (25–26 Nov 2026)

The author was running a daily, partly automated job hunt and logging it to CSV files. This phase turned the app
into the place where that data lives:

- **Failure-safe AI (ee4e96e).** The OpenAI client was created when the module loaded, so the app crashed with
  no key. It became lazy, with a 20 s timeout, Zod validation, a rule-based fallback and a 60 s cooldown after a
  failure.
- **CSV import and a read-only public demo (9145c2b, 1521339).** The demo first showed made-up sample data;
  that seed was removed so the demo shows only real, anonymised imported data.
- **Analytics and market gap pages (dab8ebf).** Pure functions, so they are easy to test.
- **Spring Boot service (4fc35e0).** The same analytics in Java 17, called with a 2 s timeout, with the TypeScript
  version as automatic fallback. It is tested in CI but not deployed: the honest reason it exists is to show the
  same logic in Java and the fallback pattern, not because the app needed it.
- **Bring your own AI key (efe22d3).** Users add Gemini, OpenAI or Claude keys, tested before saving and stored
  encrypted with AES-256-GCM. They are tried in the user's order, then the server key, then the rules.
- **Chrome extension (bdf5cd1, abd7beb).** Personal tokens (hashed), a skill-match preview, and saves that are
  safe to repeat.

### Phase 3: letting AI apps use it (8 Dec 2026)

- **MCP connector (b5aa7b4, about 3,350 lines).** An MCP server inside the Next.js app, with its own OAuth 2.1
  authorization server (dynamic client registration, PKCE, scopes, hashed tokens), so Claude, ChatGPT, Codex or
  Cursor can read and update the user's job hunt. The author's daily job-hunt skill syncs through it.
- **Prep written by the connected AI (549d244).** Instead of paying for an API key, the user's own AI app writes
  the interview guide and saves it with `save_interview_prep`.
- **Idempotent re-sync (59cdaa7).** A daily sync re-sends the same applications. Notes were being appended again
  each time; now a repeated note is ignored. Junk values from a mis-parsed log line (such as `--decision`) are
  dropped from skills.

### Phase 4: cost and onboarding (9 Dec 2026)

- **Token-light job descriptions (033063c).** Full job descriptions (up to 8,000 characters) were stored and sent
  to the model. A rule-based digest now keeps skills, experience, work mode and up to 5 key requirement lines, and
  drops boilerplate and lines that look like instructions to an AI. Prompts went from up to 8,000 characters of
  job text to a few hundred.
- **Shareable Claude skill, setup guide, onboarding checklist (3f5be3c, fe53729).**

### Phase 5: honesty pass, integrations, feedback (11 Dec 2026)

- **Engineering docs and resume check.** Every claim about the project was checked against the code; three were
  wrong (GPT-4o, RBAC, sub-200 ms) and were removed from the resume.
- **Placeholder UI removed.** A review before recording the walkthrough found UI that showed things that don't
  exist: a notification bell with the same hard-coded items for everyone, settings switches wired to nothing,
  profile badges ("Pro User", "Early Adopter"), and dashboard "% vs last month" figures computed from the date
  rows were imported. All removed or replaced with real data (492cbb1, 276eb85).
- **Re-sync reported "updated" for identical data (1876b28).** Found while testing the live connector.
- **REST API and integration guide (b000dd0)** for scripts and tools that can't use MCP, sharing the connector's
  tokens, scopes and services.
- **Feedback board (39f0dd2)** with upvotes, a daily limit and an owner-only status change.

## Problems hit and how they were solved

| Problem | Cause | Fix | Commit |
|---|---|---|---|
| App crashed on start without an OpenAI key | Client created at import time | Create it on first use; fall back to rules | ee4e96e |
| Slow AI made every request slow | No timeout, retried failing provider each time | 20 s / 45 s timeouts, 60 s cooldown per user after a failure | ee4e96e, efe22d3 |
| Model answers sometimes not valid JSON | Free-form output | JSON mode or structured outputs, then Zod validation; invalid answers count as failures | efe22d3 |
| Production build failed on an existing database | It had been created with `prisma db push`, so no migration history (P3005) | Build script baselines it once | ee4e96e |
| New migration failed in production | SQL used the model name, but the table is mapped to `applications` | Replaced with a fixed, re-runnable migration; build marks the failed one rolled back only if its folder was removed (P3009) | 7028c11 |
| Deploys failed randomly on migrations | Neon cold starts (P1001/P1002) and advisory-lock timeouts | Retry up to 5 times with growing delays | 1f4bde4 |
| Google sign-in failed for email/password users | Auth.js refuses to link accounts by default | Allow linking, but only when Google says the email is verified | 05bec01 |
| Duplicate notes after daily sync | Notes appended unconditionally | Skip a note the record already contains | 59cdaa7 |
| OAuth error pages asked unknown clients to sign in first | Validation happened after the sign-in redirect | Validate the client and redirect URI first | 3d13975 |
| Daily re-sync rewrote every row and logged activity | Fields were written whenever present, even if equal; JSONB reorders keys, so a plain string compare would still differ | Write only changed fields; compare the digest with sorted keys | 1876b28 |
| UI showed features and numbers that didn't exist | Leftover placeholders from the first version | Removed, or replaced with values from the database | 492cbb1, 276eb85 |
| Job text could carry instructions to the AI | Job postings are untrusted input | Prompts treat it as data; the digest drops instruction-like lines | 033063c |

## Trade-offs

- **MCP inside the Next.js app instead of a separate server.** One deployment, one database client, the same
  service functions. Cost: the OAuth server is hand-written (about 130 lines of helpers plus routes) rather than
  a hosted identity provider, so it carries more security responsibility.
- **Stateless MCP endpoint.** Fits serverless hosting; no session store. Cost: every request authenticates and
  builds a server again.
- **In-memory rate limits and cooldowns.** No Redis needed. Cost: they reset per serverless instance, so they're
  a soft limit.
- **Rules as the last fallback.** Prep always works and the demo costs nothing. Cost: rule-based questions are
  generic compared with a model's.
- **Digest instead of full job text.** Fewer tokens, less stored personal data, less prompt-injection surface.
  Cost: details outside the kept lines are lost.
- **Analytics computed on each request.** Simple and always current. Fine for hundreds of rows per user; would need
  caching at a much larger scale.

## How Claude Code was used

Claude Code (Anthropic's coding agent) was the pair programmer for all the work from 25 November on: 41 of the
66 commits are co-authored (16 on 25 Nov, 10 on 8 Dec, 7 on 9 Dec, 8 on 11 Dec). The May commits are not. In practice:

- The author decided what to build and in what order (for example, the fallback chain, the token-light digest, and
  the connector design), and kept a running plan and progress log.
- Claude Code wrote much of the code and tests on feature branches; the author reviewed, ran and tested changes
  locally and in production, and decided when to merge.
- Bugs found in production (the migration table name, Neon timeouts, Google linking) were diagnosed from logs and
  fixed in follow-up commits.

What to be ready to say in an interview: you can explain every part of the system and why it is built that way,
and you know which parts you'd want to harden. Don't claim you typed every line; do claim the design decisions,
reviews and debugging you actually did.

## What's next

- Measure real response times (Vercel logs) before quoting any.
- Move rate limits to a shared store if the app gets more users.
- Deploy the Java service or drop it from the main story.
- In-app feedback board and a REST endpoint for non-MCP scripts (see `docs/plans/2026-12-product-improvements.md`).
