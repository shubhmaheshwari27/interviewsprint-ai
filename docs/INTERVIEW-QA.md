# Interview Q&A: InterviewSprint AI

Questions an interviewer is likely to ask about this project, with answers based on the actual code. Each
answer names the file to open if you're asked to go deeper. Say these in your own words; don't recite them.

## The 30-second pitch

"InterviewSprint is a job-hunt tracker I built and use for my own search: about 370 applications so far. It's
Next.js 16 with TypeScript, Postgres through Prisma, and Auth.js. For interview prep it calls the user's own
Gemini, OpenAI or Claude key, falls back to a server key, and finally to a rule-based guide, so it never just
fails. It also has an MCP connector with OAuth 2.1, so AI apps like Claude can read and update the tracker; my
daily job-hunt automation syncs through it. I built most of it with Claude Code as a pair programmer: I made the
design calls, reviewed and tested the changes, and debugged the production issues."

## Product

**Why did you build it?**
I was applying to many jobs a day across several portals and email, and logging them in CSV files. I wanted one
place for status, interview rounds and prep, and numbers that tell me which channel actually gets responses.

**Who uses it?**
Mainly me, plus a public read-only demo account. I don't track user counts, so I don't claim any.

**What did the data tell you?**
On my account (Dec 2026): 369 applications, 13 responses, a 3.5% response rate. LinkedIn and email did better
than Naukri. It's a small sample, so I treat it as a hint, not a finding.

## Architecture

**Walk me through the architecture.** (`docs/ARCHITECTURE.md`)
One Next.js app on Vercel with four entry points: the web UI (server components and server actions), a Chrome
extension (token-authenticated API routes), an MCP endpoint for AI apps, and a small REST API for scripts. All
of them call the same service
functions in `lib/services/`, so business rules live in one place. Data is in Postgres on Neon via Prisma. AI
providers and an optional Java analytics service are called with timeouts and fallbacks.

**Why Next.js server actions rather than a separate REST backend?**
For the web UI, server actions remove a whole API layer: forms call typed functions directly, validated with Zod.
Where an outside client needs access (the extension, AI apps) I added route handlers.

**Why is there a Spring Boot service?**
It computes the same analytics as `lib/analytics.ts`, in Java, and the app falls back to TypeScript if it's slow
or down (2 s timeout). It's tested in CI, but production doesn't use it. Honestly, it's there to show the same
logic in Java and the fallback pattern; the app doesn't need it at this scale.

**How do you avoid duplicate applications when the same job is saved twice?** (`lib/services/applications.ts`)
Every save builds a key: the canonical job URL if there is one, otherwise an id the caller gives, otherwise
company + role. There's a unique index on `(userId, externalKey)`, and `upsertApplication` updates instead of
inserting. Repeated notes are ignored too, so a daily re-sync of 100 applications changes nothing.

**How do status changes work?**
Statuses have a rank (Saved → Applied → Screening → Interviewing → Offer). Moving forward is allowed; Rejected
and Withdrawn are reachable from anywhere; going backwards needs an explicit `force`. That stops an automated
sync from moving an interview back to "Applied" (`canMoveStatus`).

## Database

**Describe the schema.** (`prisma/schema.prisma`)
`User` owns `Application`s; each application has `InterviewRound`s and at most one `AIAnalysis`. `MarketSignal`
stores every job screened, including skipped ones, for the market-gap page. Then the security tables:
`AIProviderKey` (encrypted), `ApiToken` (hashed), OAuth clients, codes and tokens, and an `McpActivity` log.

**Why JSON columns for the AI analysis?**
Questions, skill gaps and the roadmap are always read and written together and shown as-is, never queried
inside. JSON keeps it one row per application, and the shape is enforced by a Zod schema in code instead.

**How do you run migrations in production?** (`scripts/migrate.mjs`)
On each build. The script also handles three real failures I hit: an old database created with `db push` (P3005,
baselined), a failed migration whose folder I'd removed (P3009, marked rolled back), and Neon cold starts or
advisory-lock timeouts (retried up to 5 times with growing delays).

## AI integration

**Which model does it use?**
It depends. Users can add their own Gemini, OpenAI or Claude key and choose the order. The server has an OpenAI
key using `gpt-4.1-mini` by default (set by `OPENAI_MODEL`). If everything fails, a rule-based generator builds
the guide. Each saved analysis records which one wrote it.

**What happens when the AI is slow or returns garbage?** (`lib/ai/run.ts`, `lib/ai/providers.ts`)
Each provider call has a timeout (45 s for user keys) and one retry. The answer must pass a Zod schema; if it
doesn't, that counts as a failure and the next provider is tried. A provider that failed is skipped for 60 seconds
for that user, so nobody waits for the same timeout twice. The last step, rules, can't fail.

**How do you get structured output?**
Claude: structured outputs with a schema built from Zod. OpenAI: JSON mode. Gemini: JSON response type. In every
case the result is validated with the same Zod schema afterwards, because JSON mode guarantees valid JSON, not the
right shape.

**How did you reduce token usage?** (`lib/jd-digest.ts`)
Job descriptions used to be stored in full and up to 8,000 characters were sent to the model. Now a rule-based
digest keeps the skills, experience, work mode, education and up to five key requirement lines. The prompt carries
a few hundred characters instead. It also means less personal data stored.

**What about prompt injection?**
Job postings are untrusted text. The prompt tells the model the job text is data, the digest drops lines that look
like instructions to an AI ("ignore previous…", "you are ChatGPT…"), and the output must match a strict schema, so
an injected instruction can't make the model do anything except return a prep guide. The MCP server's instructions
also tell connected AI apps not to follow instructions inside job descriptions or notes.

**How do you store users' API keys?** (`lib/crypto.ts`)
AES-256-GCM with a random IV per key. The encryption key comes from `ENCRYPTION_KEY`, or is derived from
`AUTH_SECRET` with HKDF. Keys are tested before saving, never sent back to the browser, and shown only as the last
four characters.

## Auth and security

**How does authentication work?** (`lib/auth.ts`, `lib/auth.config.ts`)
Auth.js v5 with JWT sessions. Google sign-in and email + password (bcrypt). Middleware protects `/dashboard`.
Someone who registered with a password can later use Google with the same email; I allowed that linking only when
Google says the email is verified.

**Do you have role-based access control?**
No, and I don't claim it. Every query is scoped to the signed-in user's id. There's a read-only demo account that
can't change anything or use paid AI. For AI apps, permissions are OAuth scopes: read, write, and run AI. The
only elevated permission is an owner check on the feedback board: emails in `ADMIN_EMAILS` can set an item's status.

**How does the MCP connector authenticate?** (`lib/mcp/oauth.ts`, `app/api/oauth/*`)
The app is its own OAuth 2.1 authorization server: dynamic client registration, PKCE with S256 only, exact
redirect-URI matching (with the loopback-port exception from RFC 8252), 10-minute codes, 1-hour access tokens and
30-day refresh tokens. Tokens are stored as SHA-256 hashes.

**How does the extension authenticate?** (`lib/api-auth.ts`)
Personal tokens created in Settings, prefixed `isp_`, stored only as SHA-256 hashes, revocable. 60 requests a
minute per token. The limiter is in memory, so on serverless it's per instance: a soft limit I'd move to Redis
if traffic grew.

## MCP

**What is MCP and why add it?**
Model Context Protocol: a standard way for AI apps to call tools. With it, Claude or ChatGPT can list my
applications, sync a day's batch, log interview rounds, and write and save prep with my own subscription, so no
API key is needed for prep.

**How is the MCP endpoint built?** (`app/api/mcp/route.ts`, `lib/mcp/server.ts`)
Streamable HTTP, stateless: each request is authenticated, gets a fresh server bound to that user and its scopes,
and is answered with JSON. That fits serverless hosting with no session store. The server's dependencies are
injectable, so tools are unit-tested without a database (`tests/mcp-server.test.ts`).

**How do you stop an AI from making a mess of the data?**
Bulk sync is capped at 100 items and has a dry-run mode. Status can't go backwards without `force`. Saves are
idempotent. Every change is logged to `McpActivity` and shown in Settings. Write tools need the write scope.

## Testing and quality

**How is it tested?**
89 Vitest tests across 15 files (fallback chain, analytics, import, job digest, MCP server, OAuth helpers, REST
API, feedback board and more) and 10 JUnit tests for the Java service. GitHub Actions runs type-checking, tests and a production build on
every push. I'm honest that there are no end-to-end browser tests yet.

**Have you measured performance?**
No. I haven't benchmarked response times, so I don't quote any. If asked how I would: Vercel's function logs for
real latency, and a small load test on the main pages and the MCP endpoint.

## Working with Claude Code

**How much of this did you write yourself?**
"I built it with Claude Code as a pair programmer: 41 of 66 commits are co-authored with it, everything from late
November on. I decided what to build and how: the fallback chain, the digest, the connector design. Claude Code
wrote much of the code and tests on feature branches. I reviewed, ran and tested each change, and debugged
production issues like the migration table name and the Neon timeouts. I can walk you through any part of it."

**What did you learn about working with an AI coding agent?**
Keep changes small and on branches; give it clear constraints; never merge without running it; check claims
against the code (it's easy to end up with docs or resume lines that describe things that don't exist, and I had
to correct some of mine).

**What would you do differently?**
Write end-to-end tests earlier; measure latency from the start; use a shared store for rate limits; decide earlier
whether the Java service is part of the product or only a demonstration.

**Tell me about a bug you found.**
Testing the live connector, re-sending the same application reported "updated" every time. Each field was written
whenever it was present, so a daily sync rewrote every row and filled the activity log. I changed it to write
only fields that differ. The catch was the job digest: Postgres JSONB doesn't keep key order, so comparing JSON
strings would still see a change. I compare with sorted keys, and there's a test that reorders the keys on purpose
(`tests/jd-storage.test.ts`).

## Questions to expect about weak spots

| They might ask | Honest answer |
|---|---|
| "Is the Java service in production?" | No, it's optional and tested in CI; the live app uses the TypeScript engine |
| "What's your latency?" | Not measured yet; here's how I'd measure it |
| "How many users?" | Not tracked; it's mainly my own tool plus a public demo |
| "Real-time analytics?" | Computed on each page load, not streamed |
| "What about RBAC?" | No roles; per-user isolation, a read-only demo, and OAuth scopes |
