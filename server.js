'use strict';
/** Local/self-hosted server: static app + REST API + remote MCP, zero dependencies. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleQuotes, handleQuote, handleMcp, handleHealth, send } = require('./lib/http');
const security = require('./lib/security');

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const PUBLIC = path.join(__dirname, 'public');

function serveStatic(req, res, full) {
  const ext = path.extname(full);
  security.applySecurityHeaders(req, res, { api: false });
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  // Assets are not fingerprinted, so cache briefly and revalidate;
  // HTML always revalidates so deploys take effect immediately.
  res.setHeader('Cache-Control', ext === '.html'
    ? 'no-cache'
    : 'public, max-age=3600, stale-while-revalidate=86400');
  res.end(fs.readFileSync(full));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/quotes') return await handleQuotes(req, res);
    const m = url.pathname.match(/^\/api\/quotes\/([^/]+)$/);
    if (m) return await handleQuote(req, res, decodeURIComponent(m[1]));
    if (url.pathname === '/api/mcp') return await handleMcp(req, res);
    if (url.pathname === '/api/health') return handleHealth(req, res);
    if (url.pathname.startsWith('/api/')) return send(req, res, 404, { error: 'not found' });

    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const full = path.join(PUBLIC, path.normalize(file));
    const insidePublic = full === PUBLIC || full.startsWith(PUBLIC + path.sep);
    if (!insidePublic || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      // SPA fallback (share links like /?quote=...&view=client)
      return serveStatic(req, res, path.join(PUBLIC, 'index.html'));
    }
    return serveStatic(req, res, full);
  } catch (err) {
    send(req, res, 500, { error: String(err.message || err) });
  }
});

const port = process.env.PORT || 3000;
if (require.main === module) {
  server.listen(port, () => {
    console.log('QuoteDesk on http://localhost:' + port);
    if (!security.configuredToken()) {
      console.warn(process.env.NODE_ENV === 'production'
        ? '[quotedesk] WARNING: QUOTEDESK_API_TOKEN is unset in production — protected routes will return 503.'
        : '[quotedesk] WARNING: QUOTEDESK_API_TOKEN is unset — protected routes are OPEN (development only).');
    }
  });
}
module.exports = server;
