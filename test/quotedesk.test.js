'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const store = require('../lib/store');
const mcp = require('../lib/mcp');
const server = require('../server');

let base;
before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('seeded demo quotes exist with totals', () => {
  const quotes = store.listQuotes();
  assert.ok(quotes.length >= 3);
  const q = store.getQuote('q-website-redesign');
  assert.equal(q.totals.subtotal, 132000);
  assert.equal(q.totals.total, 132000 - 5000 + Math.round(127000 * 18) / 100);
});

test('create + validate quotes', () => {
  const bad = store.createQuote({ title: 'x' });
  assert.ok(bad.error.includes('clientName'));
  const ok = store.createQuote({
    title: 'Test quote', clientName: 'Test Client', currency: 'USD', taxRate: 10,
    items: [{ description: 'Work', qty: 2, unitPrice: 100 }],
  }, 'mcp');
  assert.equal(ok.quote.totals.total, 220);
  assert.equal(ok.quote.source, 'mcp');
});

test('REST API: list, create, patch status, get, delete', async () => {
  let res = await fetch(base + '/api/quotes');
  assert.equal(res.status, 200);
  res = await fetch(base + '/api/quotes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'API quote', clientName: 'Api Client', items: [{ description: 'A', qty: 1, unitPrice: 500 }] }),
  });
  assert.equal(res.status, 201);
  const { quote, shareUrl } = await res.json();
  assert.ok(shareUrl.includes(quote.id));
  res = await fetch(base + '/api/quotes/' + quote.id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'sent', items: [{ description: 'A', qty: 1, unitPrice: 750 }] }),
  });
  const patched = await res.json();
  assert.equal(patched.quote.status, 'sent');
  assert.equal(patched.quote.totals.total, 750);
  res = await fetch(base + '/api/quotes/nope');
  assert.equal(res.status, 404);
  res = await fetch(base + '/api/quotes/' + quote.id, { method: 'DELETE' });
  assert.equal(res.status, 200);
});

test('remote MCP: initialize, tools/list, create_quote, update status', async () => {
  const rpc = async (method, params, id) => {
    const res = await fetch(base + '/api/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    return res.json();
  };
  const init = await rpc('initialize', { protocolVersion: '2024-11-05' }, 1);
  assert.equal(init.result.serverInfo.name, 'quotedesk');
  const tools = await rpc('tools/list', {}, 2);
  assert.deepEqual(tools.result.tools.map((t) => t.name),
    ['create_quote', 'list_quotes', 'get_quote', 'update_quote_status']);
  const created = await rpc('tools/call', {
    name: 'create_quote',
    arguments: {
      title: 'MCP made this', clientName: 'Mcp Client', currency: 'INR', taxRate: 18,
      items: [{ description: 'Design', qty: 1, unitPrice: 10000 }],
      terms: '50% advance.',
    },
  }, 3);
  assert.equal(created.result.isError, false);
  assert.ok(created.result.content[0].text.includes('Shareable client link'));
  const id = created.result.content[0].text.match(/q-mcp-made-this[a-z0-9-]*/)[0];
  const updated = await rpc('tools/call', { name: 'update_quote_status', arguments: { id, status: 'accepted' } }, 4);
  assert.ok(updated.result.content[0].text.includes('"accepted"'));
  const list = await rpc('tools/call', { name: 'list_quotes', arguments: { status: 'accepted' } }, 5);
  assert.ok(list.result.content[0].text.includes(id));
});

test('stdio MCP server: tools/list and create_quote against REST API', async () => {
  const proc = spawn('node', [path.join(__dirname, '..', 'mcp-server', 'index.js')], {
    env: { ...process.env, QUOTEDESK_API_URL: base },
  });
  const replies = [];
  proc.stdout.on('data', (chunk) => {
    chunk.toString().trim().split('\n').forEach((line) => { if (line) replies.push(JSON.parse(line)); });
  });
  const send = (obj) => proc.stdin.write(JSON.stringify(obj) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: {
    name: 'create_quote',
    arguments: { title: 'Stdio quote', clientName: 'Stdio Client', items: [{ description: 'Work', qty: 1, unitPrice: 1000 }] },
  } });
  await new Promise((r) => setTimeout(r, 1200));
  proc.kill();
  assert.equal(replies.length, 3);
  assert.equal(replies[1].result.tools.length, 4);
  assert.ok(replies[2].result.content[0].text.includes('Shareable client link'));
});

test('mcp handler rejects unknown tools and methods', () => {
  const bad = mcp.handleRpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'nope', arguments: {} } }, base);
  assert.equal(bad.result.isError, true);
  const badMethod = mcp.handleRpc({ jsonrpc: '2.0', id: 10, method: 'nope/nope' }, base);
  assert.equal(badMethod.error.code, -32601);
});
