'use strict';
/** Local dev server: static app + REST API + remote MCP, zero dependencies. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleQuotes, handleQuote, handleMcp, send } = require('./lib/http');

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const PUBLIC = path.join(__dirname, 'public');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/quotes') return await handleQuotes(req, res);
    const m = url.pathname.match(/^\/api\/quotes\/([^/]+)$/);
    if (m) return await handleQuote(req, res, decodeURIComponent(m[1]));
    if (url.pathname === '/api/mcp') return await handleMcp(req, res);
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, app: 'quotedesk', aiInsideApp: false });
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not found' });

    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const full = path.join(PUBLIC, path.normalize(file));
    if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      // SPA fallback (share links like /?quote=...&view=client)
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(fs.readFileSync(path.join(PUBLIC, 'index.html')));
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(fs.readFileSync(full));
  } catch (err) {
    send(res, 500, { error: String(err.message || err) });
  }
});

const port = process.env.PORT || 3000;
if (require.main === module) server.listen(port, () => console.log('QuoteDesk on http://localhost:' + port));
module.exports = server;
