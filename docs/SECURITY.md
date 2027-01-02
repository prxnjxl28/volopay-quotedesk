# QuoteDesk security & production setup

QuoteDesk originally served its REST API and remote MCP endpoint with no
authentication: anyone who found the URL could list, create, edit and delete
quotes. This document describes the hardening that fixes that, how to turn it
on, and what it does **not** do.

## Authentication: `QUOTEDESK_API_TOKEN`

Protected routes require a Bearer token:

```http
Authorization: Bearer <QUOTEDESK_API_TOKEN>
```

| Route | Access |
| --- | --- |
| `GET /api/quotes` (list) | 🔒 token |
| `POST /api/quotes` (create) | 🔒 token |
| `PATCH` / `PUT` / `DELETE /api/quotes/:id` | 🔒 token |
| `POST /api/mcp` — `tools/call` (all tools, incl. `list_quotes`) | 🔒 token |
| `POST /api/mcp` — `initialize`, `tools/list`, `ping` | public (discovery only) |
| `GET /api/quotes/:id` (client share link) | public — see below |
| `GET /api/health`, `GET /api/mcp`, static files | public |

Behaviour depending on configuration:

- **Token set** — protected routes return `401` (with `WWW-Authenticate: Bearer`)
  unless the exact token is sent. Comparison is constant-time.
- **Token unset + `NODE_ENV=production`** — protected routes return `503`.
  Secure by default: a misconfigured production deploy fails closed instead
  of serving quotes openly. Public routes (share links, health) still work.
- **Token unset + development** — protected routes are open and the server
  logs a warning, so local demos keep working with zero setup. **Never run
  a public deployment this way** (production mode protects you; a dev-mode
  public deploy does not).

### Setup

Generate a token and set it wherever the app runs:

```bash
openssl rand -hex 32
```

- **Vercel:** Project → Settings → Environment Variables →
  `QUOTEDESK_API_TOKEN=<token>` (Production), then redeploy. Vercel sets
  `NODE_ENV=production` for production deployments, so forgetting the token
  yields `503`s on protected routes rather than an open API.
- **Docker:** `QUOTEDESK_API_TOKEN=<token> docker compose up --build`
  (compose refuses to start without it).
- **Local:** `QUOTEDESK_API_TOKEN=<token> npm start`, or copy `.env.example`
  to `.env` for your own tooling (the app itself reads real environment
  variables; it does not load `.env` files).

### Using the token

- **Web app:** open the app; on the first `401` it prompts for the owner
  token and keeps it in `sessionStorage` (cleared when the tab closes, sent
  only to this origin). Client share links (`/?quote=…&view=client`) never
  prompt — they load through the public single-quote GET.
- **Remote MCP (Claude custom connector):** configure the connector with
  header `Authorization: Bearer <token>`. Without it, `tools/call` is
  rejected; `initialize`/`tools/list` still work for discovery.
- **Stdio MCP (Claude Desktop):** add the token to the server env:

  ```json
  {
    "mcpServers": {
      "quotedesk": {
        "command": "node",
        "args": ["/absolute/path/to/volopay-quotedesk/mcp-server/index.js"],
        "env": {
          "QUOTEDESK_API_URL": "https://your-deployment.vercel.app",
          "QUOTEDESK_API_TOKEN": "<token>"
        }
      }
    }
  }
  ```

- **curl:**

  ```bash
  curl https://your-deployment.vercel.app/api/quotes \
    -H "Authorization: Bearer $QUOTEDESK_API_TOKEN"
  ```

Rotate the token by changing the env var and redeploying/restarting; old
tokens stop working immediately. There is one shared owner token — no user
accounts, roles, or per-client tokens.

## Client share links

`GET /api/quotes/:id` is intentionally public so clients can open their
quote without an account. The id is the capability: newly created quotes
get a 96-bit random suffix (`q-<slug>-<24 hex chars>`), so links are not
guessable or enumerable. Anyone who has the full link can view that one
quote — treat links like passwords, and note the list endpoint (which would
reveal ids) is token-protected.

Caveat: the three **seeded demo quotes** keep short readable ids
(`q-website-redesign`, etc.) and are public demo data. Don't put real client
data in seeded quotes.

## Rate limiting

API routes (except `/api/health`) are limited per client IP with a
fixed-window in-memory limiter: default **120 requests/minute/IP**, returning
`429` with `Retry-After` and `X-RateLimit-*` headers. Tune with
`QUOTEDESK_RATE_LIMIT_MAX` and `QUOTEDESK_RATE_LIMIT_WINDOW_MS`.

Honest limits: the counter lives in process memory. On serverless (Vercel)
each instance counts separately, so the effective limit is higher and resets
on cold starts. It blunts brute-force/abuse; it is not a hard global quota —
use a platform/WAF rate limit if you need one. Client IP comes from
`x-forwarded-for` when present (set by Vercel/most proxies); a directly
exposed server without a trusted proxy could be spoofed around this.

## Headers & CORS

- Security headers on every response (app server and `vercel.json`):
  a tuned `Content-Security-Policy` (`script-src 'self'`, no framing),
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy` (camera/mic/geolocation/payment off),
  `Cross-Origin-Opener-Policy: same-origin`, and HSTS on HTTPS.
  `style-src` allows `'unsafe-inline'` because the client view uses inline
  style attributes; scripts have no such allowance.
- Cache: API responses `no-store`; HTML `no-cache`; `app.js`/`styles.css`
  `public, max-age=3600, stale-while-revalidate=86400` (assets aren't
  fingerprinted, so no `immutable` long cache).
- CORS: no wildcard `Access-Control-Allow-Origin` anymore. The web app is
  same-origin and MCP clients are server-side. Set
  `QUOTEDESK_CORS_ORIGIN=https://example.com` (one exact origin) only if you
  deliberately embed the API cross-origin.

## Deployment

- **Docker:** `Dockerfile` (Node 22 Alpine, non-root, healthcheck on
  `/api/health`) + `docker-compose.yml` (read-only FS, dropped capabilities,
  token required). `QUOTEDESK_API_TOKEN=… docker compose up --build`.
- **CI:** `.github/workflows/ci.yml` runs syntax checks + `npm test` on
  Node 20 and 22 for every push/PR.
- **Health:** `GET /api/health` → `{ ok: true, app: "quotedesk", aiInsideApp: false }`,
  public and rate-limit exempt for platform health checks.

## Known limits (unchanged by this hardening)

- **Storage is still in-memory and seeded.** Quotes vanish on restart/cold
  start and aren't shared across serverless instances. Swap `lib/store.js`
  for Postgres/SQLite before relying on it for real client data.
- **One shared token** — no accounts, audit log, or token scoping. Anyone
  with the token has full owner access; the browser copy lives in
  `sessionStorage`, so XSS would expose it for that tab session (the CSP
  and output escaping are the mitigations).
- **Share links are bearer capabilities** — no expiry or revocation short
  of deleting the quote.
- Rate limiting and auth counters are per-instance (see above).

## 2027-01-02 defensive check (branch `security-18-2027-01-02`, not deployed)

Additional hardening on top of the above: auth fails closed whenever
`VERCEL` is set (not only `NODE_ENV=production`); `x-forwarded-for` is only
trusted on Vercel or with `QUOTEDESK_TRUST_PROXY=1` (rotating it previously
bypassed the rate limiter on directly exposed servers) and the limiter's
bucket map is hard-capped; the public share-link GET no longer returns
`clientEmail`; numeric fields are type-checked and bounded (qty ≤ 1e6,
unitPrice ≤ 1e12, discount ≤ 1e15 — unbounded values produced
Infinity/NaN totals), string fields reject objects/arrays, `clientEmail` /
`validUntil` formats are validated, and >50 items is an error instead of
silent truncation; JSON-RPC batches are capped at 20 and malformed
(non-string) methods return `-32600` instead of crashing; MCP tool results
are framed as untrusted stored data so quote text cannot act as prompt
injection against the connected LLM; non-JSON content types get `415`;
unknown paths (including `/.env`, `/.git/config`) return 404 from the
self-hosted server instead of the app shell; 500s no longer leak error
messages. Regression tests: `test/security18.test.js`.
