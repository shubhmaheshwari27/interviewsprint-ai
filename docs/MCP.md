# Connect your AI to InterviewSprint (MCP)

InterviewSprint is a remote **Model Context Protocol (MCP)** server. MCP is the open standard AI apps use for
"connectors": once connected, your AI assistant can read and update your job hunt for you.

**Connector URL:** `https://interviewsprint-ai.vercel.app/api/mcp` (Streamable HTTP, stateless, JSON responses)

## Connect
| App | How |
|---|---|
| Claude.ai / Claude Desktop / mobile | Settings → Connectors → Add custom connector → paste the URL → Connect → sign in → Allow |
| ChatGPT | Settings → Apps & Connectors (Developer mode) → create a connector with the URL, OAuth → sign in → Allow |
| Claude Code | `claude mcp add --transport http --scope user interviewsprint <URL> --header "Authorization: Bearer isp_…"` (or omit the header and sign in from `/mcp`) |
| Codex | `~/.codex/config.toml`: `[mcp_servers.interviewsprint]` with `url = "<URL>"` and `bearer_token_env_var = "INTERVIEWSPRINT_TOKEN"` |
| Cursor / VS Code | `mcp.json`: `{ "mcpServers": { "interviewsprint": { "url": "<URL>", "headers": { "Authorization": "Bearer isp_…" } } } }` |

Create tokens in **Settings → Connect your AI**. Custom connector availability depends on the AI app's plan; the connector
itself is free.

Already have your own skill or script? See [INTEGRATIONS.md](INTEGRATIONS.md) for a copy-paste prompt and the REST API.

## Tools
| Tool | Permission | What it does |
|---|---|---|
| `whoami` | read | Account, skills, permissions, counts per status |
| `list_applications` | read | Filter by status, portal, text, date range; paginated |
| `get_application` | read | Details, notes, interview rounds, AI prep summary |
| `find_application` | read | Match by URL or company (+ role) before writing |
| `get_upcoming` | read | Interviews in the next N days and follow-ups due |
| `get_analytics` | read | Response rate, funnel, by portal/channel |
| `get_market_gap` | read | Most-demanded skills and what to learn next |
| `upsert_application` | write | Add or update one application (idempotent per job URL) |
| `sync_applications` | write | Up to 100 at once, with `dryRun` preview |
| `update_status` | write | Move status forward (backwards only with `force`) |
| `add_note` | write | Append a dated note |
| `add_interview_round` / `update_interview_round` | write | Schedule and record rounds (ISO 8601 with time zone) |
| `log_market_signals` | write | Record screened jobs for the Market Gap page |
| `generate_interview_prep` | ai:run | AI prep with the user's own provider key (offline fallback) |
| `save_interview_prep` | write | The connected AI writes the prep guide itself and saves it: **no API key needed** |

Prompts: `daily_sync`, `prep_next_interview`, `prepare_application`, `weekly_review`, `follow_ups`. Resource: `interviewsprint://guide`.

## Token-light job descriptions
Don't paste full job descriptions into tool calls. `upsert_application` / `sync_applications` accept a short summary:

```json
{ "company": "Acme", "role": "Full Stack Developer", "url": "https://…",
  "jd": { "skills": ["React", "Node.js", "SQL"], "experience": "1–3 yrs", "workMode": "Hybrid",
          "keyPoints": ["Build REST APIs in Node.js", "Own React dashboards end to end"] } }
```

Raw text in `jobDescription` still works: the server reduces it to the same digest with rules (0 AI tokens) and
does not store the full text. `get_application` returns the digest as `jd`, which is enough for interview prep.

## Interview prep without an API key
On an application's page, **Copy request** gives a ready-made message for your connected AI. Paste it into Claude (or ChatGPT/Codex)
with the connector on: the AI reads the job, writes the guide with your existing subscription and saves it with
`save_interview_prep`. The page picks it up when you come back. Adding your own API key in Settings still works too.

## Security
- Every call is scoped to the signed-in user; ids from tool input can never reach another user's data.
- Permissions: `applications:read`, `applications:write`, `ai:run`. The demo account is read-only.
- No delete tool. Status never moves backwards without `force=true`. Notes are appended, never overwritten.
- OAuth 2.1: dynamic client registration (public clients only), PKCE S256 required, exact redirect-URI match
  (https, loopback, or native app schemes), 10-minute single-use codes (reuse revokes the issued tokens),
  1-hour access tokens, 30-day refresh tokens rotated on every use, RFC 7009 revocation, RFC 9728/8414 metadata.
- Only SHA-256 hashes of tokens and codes are stored. Rate limit: 60 requests/minute per token.
- Job descriptions and notes are returned as data and flagged as third-party text in the server instructions.
- Every change is logged (`McpActivity`) and shown in Settings, where apps can be disconnected.

## Endpoints
`/api/mcp` · `/.well-known/oauth-protected-resource[/api/mcp]` · `/.well-known/oauth-authorization-server` ·
`/oauth/authorize` (consent screen) · `/api/oauth/register` · `/api/oauth/token` · `/api/oauth/revoke`
