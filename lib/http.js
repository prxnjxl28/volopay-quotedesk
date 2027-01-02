'use strict';
const store = require('./store');
const mcp = require('./mcp');
const security = require('./security');

function send(req, res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  security.applySecurityHeaders(req, res, { api: true });
  // No wildcard CORS: the web app is same-origin and MCP clients are
  // server-side. Set QUOTEDESK_CORS_ORIGIN to one exact origin to opt in.
  const corsOrigin = process.env.QUOTEDESK_CORS_ORIGIN;
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version');
  }
  res.end(JSON.stringify(body));
}

function jsonContentType(req, res) {
  const ct = String((req.headers && req.headers['content-type']) || '');
  if (ct && !/^application\/json(\s*;.*)?$/i.test(ct)) {
    send(req, res, 415, { error: 'content-type must be application/json' });
    return false;
  }
  return true;
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return Promise.resolve(typeof req.body === 'string' ? safeParse(req.body) : req.body);
  }
  return new Promise((resolve) => {
    let data = '';
    let tooLarge = false;
    req.on('data', (c) => {
      if (tooLarge) return;
      data += c;
      if (data.length > 1e6) { tooLarge = true; data = ''; }
    });
    req.on('end', () => resolve(tooLarge ? null : safeParse(data)));
    req.on('error', () => resolve(null));
  });
}
function safeParse(s) { try { return s ? JSON.parse(s) : {}; } catch { return null; } }

function baseUrl(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const proto = req.headers['x-forwarded-proto'] || (host.startsWith('localhost') ? 'http' : 'https');
  return proto + '://' + host;
}

/** Rate-limit gate. Returns true if the request was rejected with 429. */
function rateLimited(req, res) {
  const r = security.checkRateLimit(req);
  res.setHeader('X-RateLimit-Limit', String(r.limit));
  res.setHeader('X-RateLimit-Remaining', String(r.remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(r.resetAt / 1000)));
  if (r.ok) return false;
  res.setHeader('Retry-After', String(r.retryAfterSec));
  send(req, res, 429, { error: 'too many requests, retry later' });
  return true;
}

/** Auth gate for protected routes. Returns true if the request may proceed. */
function authorized(req, res) {
  const r = security.checkAuth(req);
  if (r.ok) return true;
  if (r.status === 401) res.setHeader('WWW-Authenticate', 'Bearer realm="quotedesk"');
  send(req, res, r.status, { error: r.error });
  return false;
}

function handleHealth(req, res) {
  // Public and rate-limit exempt so platform health checks never flap.
  return send(req, res, 200, { ok: true, app: 'quotedesk', aiInsideApp: false });
}

async function handleQuotes(req, res) {
  if (req.method === 'OPTIONS') return send(req, res, 204, {});
  if (rateLimited(req, res)) return;
  // List and create are both protected: the list exposes every quote.
  if (!authorized(req, res)) return;
  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    return send(req, res, 200, { quotes: store.listQuotes({ status: url.searchParams.get('status') || undefined }) });
  }
  if (req.method === 'POST') {
    if (!jsonContentType(req, res)) return;
    const body = await readBody(req);
    if (!body) return send(req, res, 400, { error: 'invalid JSON body' });
    const r = store.createQuote(body, body.source === 'mcp' ? 'mcp' : 'app');
    if (r.error) return send(req, res, 422, { error: r.error });
    return send(req, res, 201, { quote: r.quote, shareUrl: mcp.shareUrl(baseUrl(req), r.quote.id) });
  }
  return send(req, res, 405, { error: 'method not allowed' });
}

async function handleQuote(req, res, id) {
  if (req.method === 'OPTIONS') return send(req, res, 204, {});
  if (rateLimited(req, res)) return;
  if (req.method === 'GET') {
    // Public client share link. New quote ids carry a 96-bit random suffix
    // (lib/store.js), so the id itself is the capability. Seeded demo
    // quotes keep short readable ids and are public demo data.
    const q = store.getQuote(id);
    if (!q) return send(req, res, 404, { error: 'quote not found' });
    // Share-link viewers need the quote, not the client's email address:
    // strip contact PII from the unauthenticated response.
    const { clientEmail, ...publicQuote } = q;
    return send(req, res, 200, { quote: publicQuote, shareUrl: mcp.shareUrl(baseUrl(req), q.id) });
  }
  if (!authorized(req, res)) return;
  if (req.method === 'PATCH' || req.method === 'PUT') {
    if (!jsonContentType(req, res)) return;
    const body = await readBody(req);
    if (!body) return send(req, res, 400, { error: 'invalid JSON body' });
    const r = store.updateQuote(id, body);
    return r.error ? send(req, res, r.error.startsWith('quote not found') ? 404 : 422, { error: r.error }) : send(req, res, 200, { quote: r.quote });
  }
  if (req.method === 'DELETE') {
    return store.deleteQuote(id) ? send(req, res, 200, { deleted: id }) : send(req, res, 404, { error: 'quote not found' });
  }
  return send(req, res, 405, { error: 'method not allowed' });
}

async function handleMcp(req, res) {
  if (req.method === 'OPTIONS') return send(req, res, 204, {});
  if (rateLimited(req, res)) return;
  if (req.method === 'GET') {
    return send(req, res, 200, {
      name: 'quotedesk',
      description: 'QuoteDesk remote MCP server. POST JSON-RPC 2.0 messages here (initialize, tools/list, tools/call). tools/call requires Authorization: Bearer <QUOTEDESK_API_TOKEN> when a token is configured (always in production).',
      tools: mcp.TOOLS.map((t) => t.name),
      transport: 'streamable-http (stateless)',
    });
  }
  if (req.method !== 'POST') return send(req, res, 405, { error: 'method not allowed' });
  if (!jsonContentType(req, res)) return;
  const body = await readBody(req);
  if (!body) return send(req, res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  // initialize / tools/list / ping stay public for discovery; any
  // tools/call (read or write — list_quotes leaks everything) needs auth.
  // Cap JSON-RPC batches: one HTTP request must not fan out into
  // thousands of tool calls past the per-request rate limiter.
  if (Array.isArray(body) && body.length > 20) {
    return send(req, res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'batch too large (max 20)' } });
  }
  const messages = Array.isArray(body) ? body : [body];
  if (messages.some((m) => m && m.method === 'tools/call') && !authorized(req, res)) return;
  const base = baseUrl(req);
  if (Array.isArray(body)) {
    const out = body.map((m) => mcp.handleRpc(m, base)).filter(Boolean);
    return out.length ? send(req, res, 200, out) : send(req, res, 202, {});
  }
  const out = mcp.handleRpc(body, base);
  return out ? send(req, res, 200, out) : send(req, res, 202, {});
}

module.exports = { send, handleQuotes, handleQuote, handleMcp, handleHealth, baseUrl };
