# Architecture

How InterviewSprint AI is put together, as of December 2026 (`main` at 7a19d12). Every statement here points to
a file you can open. If the code changes, update this document in the same pull request.

## The big picture

```mermaid
flowchart LR
  U[Browser] -->|pages, server actions| N["Next.js 16 app on Vercel<br/>(App Router)"]
  X[Chrome extension] -->|"Bearer isp_… token<br/>/api/extension/*"| N
  A["AI apps: Claude, ChatGPT,<br/>Codex, Cursor"] -->|"MCP over HTTP + OAuth 2.1<br/>/api/mcp"| N
  S[Scripts, n8n, Zapier] -->|"same tokens<br/>/api/v1/applications"| N
  N --> DB[(PostgreSQL on Neon<br/>via Prisma)]
  N -.->|"user's own key, in their order"| P["Gemini / OpenAI / Claude"]
  N -.->|"optional, 2 s timeout"| J["analytics-service<br/>Spring Boot (not deployed)"]
  P -.->|all fail| R[rule-based prep, offline]
  J -.->|unset or fails| T[same analytics in TypeScript]
```

There are four ways in: the web app, the Chrome extension, the MCP connector and a small REST API for scripts.
All of them call the same
service functions in `lib/services/`, so the rules (de-duplication, status changes, notes) are written once.

## Components

| Part | What it does | Main files |
|---|---|---|
| Web app | Dashboard, applications, analytics, market gap, interview prep, settings, public guide | `app/`, `components/` |
| Server actions | Form submissions from the web app (create/update/delete, AI keys, API tokens, import) | `actions/` |
| Services | Shared business logic used by web, extension and MCP | `lib/services/applications.ts`, `prep.ts`, `insights.ts` |
| AI | Provider adapters, fallback chain, rule-based fallback, prompt | `lib/ai/providers.ts`, `lib/ai/run.ts`, `lib/ai/analysis.ts`, `lib/openai.ts` |
| Job digest | Turns a job posting into a short summary before anything is stored or sent to a model | `lib/jd-digest.ts` |
| Analytics | Response rate, funnel, per-portal results; market skill demand | `lib/analytics.ts`, `lib/market.ts`, `lib/analytics-client.ts` |
| MCP connector | 16 tools, 5 prompts, 1 guide resource; OAuth 2.1 authorization server | `lib/mcp/*`, `app/api/mcp`, `app/api/oauth/*`, `app/oauth/authorize`, `app/.well-known/*` |
| REST API | `GET`/`POST /api/v1/applications` for scripts; same tokens, scopes and services as the connector | `app/api/v1/applications` |
| Extension | Reads the job page you're on, shows a skill-match score, saves it | `extension/`, `app/api/extension/*` |
| Feedback board | Ideas, bugs and requests with one upvote per user; owner sets status | `app/(dashboard)/dashboard/feedback`, `actions/feedback.ts`, `lib/feedback.ts` |
| Skill download | Builds a zip of the Claude skill, with a pre-filled profile for signed-in users | `skill/`, `lib/skill/package.ts`, `app/api/skill` |
| Java service | Same analytics as `lib/analytics.ts` and `lib/market.ts`, in Spring Boot | `analytics-service/` |

## Data model

Defined in `prisma/schema.prisma`; 6 migrations in `prisma/migrations/`.

```mermaid
erDiagram
  User ||--o{ Application : owns
  User ||--o{ MarketSignal : logs
  User ||--o{ AIProviderKey : stores
  User ||--o{ ApiToken : creates
  User ||--o{ OAuthToken : grants
  User ||--o{ McpActivity : "AI actions"
  Application ||--o{ InterviewRound : has
  Application ||--o| AIAnalysis : "prep guide"
```

| Model | Notes |
|---|---|
| `User` | `skills[]` drive skill-gap analysis. `isDemo` marks the read-only public demo. `password` is null for Google-only users |
| `Application` | Company, role, status, portal, channel, URL. `externalKey` is unique per user and makes every save idempotent. `jdDigest` (JSON) replaced the full job text in December 2026. `source` records where it came from: MANUAL, IMPORT, EXTENSION or MCP |
| `InterviewRound` | Name, type, time, outcome, notes |
| `AIAnalysis` | One per application: questions, skill gaps, resume tips, roadmap (JSON). `source` records who wrote it: GOOGLE, OPENAI, ANTHROPIC, AI (server key), RULES or CONNECTOR |
| `MarketSignal` | One per job screened (applied or skipped): experience band, blocker, skills. Feeds the Market Gap page |
| `AIProviderKey` | A user's own Gemini/OpenAI/Claude key, encrypted, with a priority order |
| `ApiToken` | Personal tokens for the extension; only a SHA-256 hash is stored |
| OAuth tables | Clients, codes, tokens for the MCP connector; tokens stored hashed |
| `McpActivity` | Log of what connected AI apps changed, shown in Settings |
| `Feedback`, `FeedbackVote` | Board items and upvotes. `voteCount` is stored on the item and changed in the same transaction as the vote; a unique index allows one vote per user. Contact email is shown only to the owner |

## Request flows

### Saving an application (any entry point)

1. The input is validated with Zod (`ApplicationInputSchema` in `lib/services/applications.ts`).
2. A key is built from the canonical job URL, else a caller-supplied id, else company + role (`applicationKey`).
3. `upsertApplication` finds the row by `(userId, externalKey)`: it creates it, updates it, or reports "unchanged".
4. Status only moves forward unless the caller passes `force` (`canMoveStatus`). Rejected and Withdrawn can be
   reached from anywhere.
5. Notes are appended with a date and author stamp. Sending the same note again does nothing (`mergeNotes`).
6. The job description becomes a digest (`lib/jd-digest.ts`); the full text is not stored.

This is why the daily job-hunt automation can re-sync the same 100 applications every day without creating
duplicates.

### Generating interview prep

`lib/ai/run.ts`, `runAnalysis()`:

1. Load the application and its digest. Only the digest goes to the model.
2. Unless it's the demo account, try the user's own keys in their chosen order. Each adapter in
   `lib/ai/providers.ts` uses the official SDK, a 45 s timeout and one retry, and validates the answer with the
   same Zod schema. Claude uses structured outputs; OpenAI and Gemini use JSON mode and are parsed afterwards.
3. A provider that just failed is skipped for 60 s for that user, so nobody waits for the same timeout twice.
4. If none worked, try the server's OpenAI key (`OPENAI_MODEL`, default `gpt-4.1-mini`).
5. If that fails too, build the guide with rules (`buildRuleBasedAnalysis`): skills detected in the job, compared
   with the user's skills, plus a fixed question bank. It always works.
6. Save the result with its `source`, model name and token count, so the page can say who wrote it.

A third option skips server-side AI entirely: through the connector, the user's own AI app (for example Claude
with their subscription) writes the guide and saves it with `save_interview_prep` (`lib/services/prep.ts`).

### Analytics

The page loads the user's applications and calls `getAnalytics()` (`lib/analytics-client.ts`). If
`ANALYTICS_SERVICE_URL` is set, the Java service computes the summary (2 s timeout, response validated);
otherwise, or on any failure, `computeAnalytics()` in TypeScript does. Both implementations share test cases.
Production does not set `ANALYTICS_SERVICE_URL`, so the live site always uses the TypeScript engine.

Definitions (`lib/analytics.ts`): Saved jobs are not applications. A "response" is any status past Applied,
including a rejection; Withdrawn doesn't count.

### MCP connector

`app/api/mcp/route.ts` is a stateless Streamable HTTP endpoint. Each request:

1. Is authenticated from its Bearer token (`lib/mcp/auth.ts`), giving a user and a set of scopes.
2. Gets its own MCP server bound to that user (`createMcpServer`), answers with JSON, then the server is closed.

Being stateless means it runs on serverless functions with no session store.

OAuth 2.1 (`lib/mcp/oauth.ts`, `app/api/oauth/*`, `app/oauth/authorize`):

- Dynamic client registration and PKCE S256 only. Redirect URIs must be https, loopback http (RFC 8252), or a
  native app scheme.
- Scopes: `applications:read`, `applications:write` and `ai:run`.
- Access tokens last 1 hour, refresh tokens 30 days, codes 10 minutes. Tokens are stored only as SHA-256 hashes.
- Discovery documents are under `app/.well-known/`.

## Security

| Concern | How it's handled | File |
|---|---|---|
| Sign-in | Auth.js v5, JWT sessions. Google OAuth (verified emails only) and email + bcrypt password | `lib/auth.ts`, `lib/auth.config.ts` |
| Page access | Middleware blocks `/dashboard` without a session | `middleware.ts`, `lib/auth.config.ts` |
| Data isolation | Every query filters by the signed-in user's id | `lib/services/*`, `actions/*` |
| Demo account | Read-only: the data-changing server actions refuse it, and the extension and connector reject its tokens. Prep for the demo only uses the rule-based fallback, never a paid AI provider | `lib/session-user.ts`, `lib/api-auth.ts`, `lib/ai/run.ts` |
| Users' AI keys | AES-256-GCM. Key from `ENCRYPTION_KEY`, else derived from `AUTH_SECRET` with HKDF. Only a hint (last 4 characters) is shown | `lib/crypto.ts` |
| Extension tokens | `isp_` prefix, SHA-256 hash stored, 60 requests a minute per token (in memory, per instance) | `lib/api-auth.ts` |
| Untrusted job text | Prompts say the job text is data, not instructions; the digest drops lines that look like instructions | `lib/openai.ts`, `lib/jd-digest.ts` |

There are no user roles. "Permissions" in this app means OAuth scopes for connected AI apps, the demo flag, and
one owner check: emails listed in `ADMIN_EMAILS` can change a feedback item's status.

## Deployment

- Hosted on Vercel; database on Neon Postgres.
- `npm run build` runs `prisma generate`, then `scripts/migrate.mjs`, then the demo seed, then `next build`.
- `migrate.mjs` handles three real failure cases:
  - P3005: an old database created with `db push` gets baselined.
  - P3009: a failed migration whose folder was later removed is rolled back.
  - P1001/P1002 and advisory-lock timeouts (Neon cold starts) are retried up to 5 times with growing delays.
- CI (`.github/workflows/ci.yml`) type-checks, runs Vitest and builds the web app, and runs `mvn verify` for the
  Java service.

## Known limits

- Rate limits and the AI provider cooldown are kept in memory, so they reset on each serverless instance.
- The Java service exists and is tested in CI, but isn't deployed.
- Analytics are computed on each page load. That is fine at hundreds of applications per user; it would need
  caching or pre-computed totals at much larger volumes.
- No file storage (feedback takes a screenshot link, not an upload), no outbound email, no admin role beyond `ADMIN_EMAILS`.
