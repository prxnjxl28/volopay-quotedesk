'use strict';
const store = require('./store');
const mcp = require('./mcp');

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version');
  res.end(JSON.stringify(body));
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return Promise.resolve(typeof req.body === 'string' ? safeParse(req.body) : req.body);
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => resolve(safeParse(data)));
    req.on('error', () => resolve(null));
  });
}
function safeParse(s) { try { return s ? JSON.parse(s) : {}; } catch { return null; } }

function baseUrl(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const proto = req.headers['x-forwarded-proto'] || (host.startsWith('localhost') ? 'http' : 'https');
  return proto + '://' + host;
}

async function handleQuotes(req, res) {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    return send(res, 200, { quotes: store.listQuotes({ status: url.searchParams.get('status') || undefined }) });
  }
  if (req.method === 'POST') {
    const body = await readBody(req);
    if (!body) return send(res, 400, { error: 'invalid JSON body' });
    const r = store.createQuote(body, body.source === 'mcp' ? 'mcp' : 'app');
    if (r.error) return send(res, 422, { error: r.error });
    return send(res, 201, { quote: r.quote, shareUrl: mcp.shareUrl(baseUrl(req), r.quote.id) });
  }
  return send(res, 405, { error: 'method not allowed' });
}

async function handleQuote(req, res, id) {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET') {
    const q = store.getQuote(id);
    return q ? send(res, 200, { quote: q, shareUrl: mcp.shareUrl(baseUrl(req), q.id) }) : send(res, 404, { error: 'quote not found' });
  }
  if (req.method === 'PATCH' || req.method === 'PUT') {
    const body = await readBody(req);
    if (!body) return send(res, 400, { error: 'invalid JSON body' });
    const r = store.updateQuote(id, body);
    return r.error ? send(res, r.error.startsWith('quote not found') ? 404 : 422, { error: r.error }) : send(res, 200, { quote: r.quote });
  }
  if (req.method === 'DELETE') {
    return store.deleteQuote(id) ? send(res, 200, { deleted: id }) : send(res, 404, { error: 'quote not found' });
  }
  return send(res, 405, { error: 'method not allowed' });
}

async function handleMcp(req, res) {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET') {
    return send(res, 200, {
      name: 'quotedesk',
      description: 'QuoteDesk remote MCP server. POST JSON-RPC 2.0 messages here (initialize, tools/list, tools/call).',
      tools: mcp.TOOLS.map((t) => t.name),
      transport: 'streamable-http (stateless)',
    });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
  const body = await readBody(req);
  if (!body) return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  const base = baseUrl(req);
  if (Array.isArray(body)) {
    const out = body.map((m) => mcp.handleRpc(m, base)).filter(Boolean);
    return out.length ? send(res, 200, out) : send(res, 202, {});
  }
  const out = mcp.handleRpc(body, base);
  return out ? send(res, 200, out) : send(res, 202, {});
}

module.exports = { send, handleQuotes, handleQuote, handleMcp, baseUrl };
