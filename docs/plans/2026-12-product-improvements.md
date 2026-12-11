# InterviewSprint AI: product improvements plan (draft, 2026-12-11)

Status: proposal only, nothing implemented. Based on a review of `main` at 7a19d12.

## What exists today (relevant to this plan)

| Area | Already built | Where |
|---|---|---|
| AI connector | MCP server, 16 tools, 5 prompts, guide resource; OAuth 2.1 with scopes `read`, `write`, `ai:run` | `lib/mcp/*`, `app/api/mcp`, `app/api/oauth/*`, `docs/MCP.md` |
| Shareable workflow | Downloadable Claude skill (daily run, inbox check, prep, scheduling), pre-filled profile | `skill/`, `lib/skill/package.ts`, `/api/skill`, `docs/SKILL.md` |
| Other inputs | Chrome extension (API token), CSV import, manual form | `extension/`, `app/api/extension/*`, `lib/import.ts` |
| AI prep | Fallback chain: user's own keys (Gemini / OpenAI / Claude, encrypted) → server OpenAI key → offline rules | `lib/ai/run.ts`, `lib/ai/providers.ts` |
| Analytics | Computed in the app, or by the optional Spring Boot service with a 2 s timeout and fallback | `lib/analytics*.ts`, `analytics-service/` |
| Docs | README, public `/guide` page with screenshots, privacy page | `README.md`, `app/guide` |
| Tests | 13 files, about 82 cases (Vitest) | `tests/` |

Not present: feedback of any kind, user roles (only a read-only demo flag), file storage, outbound email,
an architecture document, any performance measurement.

## 1. Integration with existing AI workflows: feasible today, mostly built

Direct sync already works: any MCP client (Claude Code, Claude Desktop, other agents) can connect over OAuth and
call `sync_applications`, `add_interview_round`, `save_interview_prep` and so on. Your own `india-job-hunt` skill
already syncs this way. The gaps are guidance and non-MCP tools.

| Gap | Proposal | Effort |
|---|---|---|
| No guide for people who already have their own skill or agent | "Bring your own workflow" section in `/guide` and `docs/INTEGRATIONS.md`: a copy-paste prompt that adds a sync step to any existing skill, field mapping, de-duplication rules (job URL / `externalId`), `dryRun` first | S |
| Scripts, n8n, Zapier and Python agents can't speak MCP | Small REST endpoint `POST /api/v1/applications/sync` that reuses the existing API tokens and `syncApplications()`, plus `GET /api/v1/applications` | S–M |
| "Company information" and "preparation progress" have no data model | Leave out for now; notes and the prep guide cover most of it. Revisit if feedback asks for it | – |

## 2. Feedback and feature requests: new, keep it small

- Models: `Feedback` (category: idea / bug / improvement / other, title, description, optional contact
  email, page it came from, status: open / planned / done / declined) and `FeedbackVote` (one per user per item).
- `/dashboard/feedback`: submit form, a list of others' requests with upvotes, sorted by votes, plus a
  "Feedback" link in the sidebar and a small button on every dashboard page.
- Owner view: status changes allowed only for emails in an `ADMIN_EMAILS` environment variable. No full role system.
- MCP tool `send_feedback`, so connected AI agents can report issues too.
- Limits: 5 submissions a day per user; the demo account sees the board but can't post.
- Deferred: screenshot uploads, because they need blob storage, size limits and privacy review. Version 1
  accepts a link to a screenshot instead. Email notifications are also deferred, since there is no email provider.

## 3. Walkthrough video and LinkedIn post: do last, so it shows 1, 2 and 4

- Recording: scripted Playwright capture of the demo account (the same setup used for the guide screenshots),
  one clip per scene, 1080p.
- Voice: recorded by you is best for LinkedIn. Otherwise use captions only, from a script I write.
- Deliverables: full walkthrough (about 3–4 min), 45–60 s LinkedIn cut, reusable screenshots, a captions file,
  a LinkedIn post draft.
- Every number on screen comes from the demo data or the repository (commit count, tests, tools), never estimates.

## 4. Repositioning and resume accuracy: highest value, docs only

### Current resume claims vs the code

| Claim on the resume | Verdict | Evidence | Replace with |
|---|---|---|---|
| Next.js 16, TypeScript, PostgreSQL, Prisma | True | `package.json`, `prisma/schema.prisma` | keep |
| OpenAI GPT-4o | **False** | No GPT-4o anywhere. Server key defaults to `gpt-4.1-mini`; users can add Gemini, OpenAI or Claude keys | "multi-provider LLM integration (Gemini, OpenAI, Claude) with an offline fallback" |
| Tracking 100+ job applications | True (understated) | Your account: 369 applications on 2026-12-10 | "used daily for 370+ of my own applications" |
| Real-time analytics | Overstated | Computed on each page load, not streamed | "analytics dashboard: response rate, funnel, per-portal results" |
| Question generation, skill-gap analysis, prep roadmaps | True | `AIAnalysis` model, `lib/ai/*` | keep |
| Auth.js v5 | True | `lib/auth.ts` | keep |
| RBAC | **False** | No roles. There is per-user data isolation, a read-only demo account, and scoped OAuth tokens for the connector | "OAuth 2.1 with scoped permissions for the AI connector" |
| Sub-200 ms responses | **Unverified** | Nothing measures response time | Remove, or measure first (Vercel logs or a small benchmark) |
| Optimized REST APIs and queries | Vague | – | Name the real thing: job descriptions reduced to a short digest before any AI call (`lib/jd-digest.ts`) |

Provable things not on the resume yet: MCP server (16 tools) with OAuth 2.1; Chrome extension; Spring Boot
service with automatic fallback; encrypted bring-your-own-key AI; about 82 automated tests; 58 commits since May 2026.

Claude Code usage is verifiable: 33 of 58 commits carry a Claude co-author line. The honest framing is "built with
Claude Code as a pair programmer: I set the design, reviewed and tested every change". To say that confidently,
you need to be able to walk through each part yourself, which the documents below are for.

### Documents to write

1. `docs/ARCHITECTURE.md`: system diagram, request flows (web, extension, MCP), database schema, AI fallback
   chain, auth and OAuth, failure handling.
2. `docs/ENGINEERING-STORY.md`: why each technology, problems hit and how they were solved (from git history:
   import-time OpenAI crash, wrong migration table, advisory-lock timeouts, token-heavy JDs and more), trade-offs,
   what you'd improve next, how Claude Code was used.
3. `docs/INTERVIEW-QA.md`: about 30 questions an interviewer could ask about this project, with answers that
   point to real files.
4. Corrected resume project section (3 bullets) and updated facts in the `india-job-hunt` skill.

## Proposed order

| # | Work | Why this order | Size |
|---|---|---|---|
| 1 | Resume accuracy + engineering docs (section 4) | You're interviewing now; fixes claims that could be caught out | 1 session |
| 2 | Integration guide + REST endpoint (section 1) | Mostly docs on top of what exists | 1 session |
| 3 | Feedback board (section 2) | New feature; needs a migration | 1–2 sessions |
| 4 | Video + LinkedIn post (section 3) | Shows the finished work from 1–3 | 1–2 sessions, plus your voiceover |
