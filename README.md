# QuoteDesk

**Claude writes the quote. You own it. Your client gets a clean link.**

QuoteDesk is a small business app for freelancers and agencies, built around an
MCP (Model Context Protocol) server. You ask Claude — in plain language — to
draft a client quote. Claude works out the line items, pricing and terms and
calls QuoteDesk's `create_quote` tool. The quote lands in the QuoteDesk web
app, where you can edit items, prices, tax, discount, terms and status, then
share a clean client link (print/PDF friendly).

**There is no AI inside this app and no AI API key is needed.** The
intelligence lives in Claude; QuoteDesk is the system of record — storage,
editing, totals and sharing. It is not a website builder and not an online shop.

## Live demo

- Web app: https://volopay-quotedesk.vercel.app (seeded with three demo quotes)
- Remote MCP endpoint: `<deployment-url>/api/mcp`

## Try it with Claude (30 seconds)

### Option A — Remote MCP (no install)

Add the deployment's `/api/mcp` URL as a custom connector / remote MCP server
in Claude, then say:

> Create a quote for Bloom Cafe — logo suite ₹28,000 and menu design ₹22,000,
> 18% GST, 40% advance, valid 14 days.

Claude calls `create_quote` and replies with the shareable client link. Open
it, tweak anything, send it to the client.

### Option B — Claude Desktop (local stdio MCP)

1. Clone this repo: `git clone https://github.com/prxnjxl28/volopay-quotedesk`
2. Open Claude Desktop → Settings → Developer → Edit Config
   (`claude_desktop_config.json`) and add:

```json
{
  "mcpServers": {
    "quotedesk": {
      "command": "node",
      "args": ["/absolute/path/to/volopay-quotedesk/mcp-server/index.js"],
      "env": { "QUOTEDESK_API_URL": "https://volopay-quotedesk.vercel.app" }
    }
  }
}
```

3. Restart Claude Desktop. The `quotedesk` tools appear in the tools menu.
4. Ask Claude to create, list or update quotes. Quotes appear in the web app
   immediately because the stdio server talks to the same REST API.

Point `QUOTEDESK_API_URL` at `http://localhost:3000` to run everything locally.

## MCP tools

| Tool | What it does |
|---|---|
| `create_quote` | Create a quote (title, client, items with pricing, tax, discount, terms, validity). Returns the quote + shareable client link. |
| `list_quotes` | List quotes newest first, optional status filter (`draft` / `sent` / `accepted` / `declined`). |
| `get_quote` | Fetch one quote by id with computed subtotal, tax and total. |
| `update_quote_status` | Move a quote to `draft`, `sent`, `accepted` or `declined`. |

Both transports are implemented from scratch with zero dependencies:
remote streamable-HTTP (stateless JSON-RPC) at `/api/mcp`, and a stdio server
in [`mcp-server/index.js`](mcp-server/index.js).

## Web app

- Quote list with status filter, accepted/pipeline value stats
- Full editor: title, business, client, currency (INR/USD/EUR/GBP/SGD/AED),
  line items (add/remove, qty × unit price), tax %, flat discount, terms, notes
- Status workflow: draft → sent → accepted / declined
- Client view: clean shareable page (`/?quote=<id>&view=client`), print/PDF
- Quotes created by Claude are badged "Created by Claude via MCP"

## REST API

```
GET    /api/quotes?status=sent     list quotes
POST   /api/quotes                 create quote  -> { quote, shareUrl }
GET    /api/quotes/:id             one quote
PATCH  /api/quotes/:id             edit fields / items / status
DELETE /api/quotes/:id             delete
POST   /api/mcp                    remote MCP (JSON-RPC 2.0)
GET    /api/health                 { ok: true, aiInsideApp: false }
```

Example:

```bash
curl -X POST https://volopay-quotedesk.vercel.app/api/quotes \
  -H 'Content-Type: application/json' \
  -d '{"title":"Website redesign","clientName":"Aarav Mehta","clientCompany":"Mehta Interiors",
       "currency":"INR","taxRate":18,
       "items":[{"description":"Design (6 pages)","qty":1,"unitPrice":45000},
                {"description":"Development","qty":1,"unitPrice":60000}],
       "terms":"50% advance, 50% on launch."}'
```

## Run locally

```bash
npm start        # web app + API + remote MCP on http://localhost:3000
npm test         # 6 tests: store, REST, remote MCP, stdio MCP
npm run mcp      # stdio MCP server (QUOTEDESK_API_URL env)
```

Zero dependencies — Node 18+ only. Deploys to Vercel as static `public/` plus
serverless functions in `api/`.

## Architecture

```
Claude (Desktop / web)                Owner / client (browser)
        │ MCP (stdio or HTTP)                   │ HTTPS
        ▼                                       ▼
  mcp-server/index.js ──REST──►  api/ (Vercel functions)  ◄── public/ (web app)
                                      │
                                 lib/store.js
                         (validation, totals, storage)
```

## Honest limitations

- Storage is an in-memory store seeded with demo quotes, so the demo runs with
  zero setup anywhere. On serverless hosting, data resets when the instance
  recycles. `lib/store.js` is the single seam to swap in Postgres/SQLite for
  production persistence — the API, MCP tools and UI do not change.
- No accounts/auth yet: anyone with the link can view a quote, and the demo
  editor is open. Production would add owner login and signed client links.
- No payments — by design. QuoteDesk ends at an accepted quote; invoicing and
  collection are the next step (and where a payments company fits perfectly).

## Why this business

Freelancers and small agencies lose deals to slow, ugly quotes made in Word
docs and WhatsApp messages. They already live in Claude. QuoteDesk meets them
there: describe the job, Claude prices and writes it, one link goes to the
client, status is tracked in one place. Monetisation: free tier with a few
quotes a month, paid plan for unlimited quotes, custom branding, reminders —
and a natural upsell into invoicing/payments on accepted quotes.

Built by Pranjal Kumar. Founder video script: [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md).
