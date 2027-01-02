'use strict';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let quotes = [];
let current = null;
let clientMode = params.get('view') === 'client';

const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', SGD: 'S$', AED: 'AED ' };
function money(amount, currency) {
  const sym = SYMBOLS[currency] || currency + ' ';
  return sym + Number(amount || 0).toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: 2 });
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg) { $('toast').textContent = msg; setTimeout(() => { $('toast').textContent = ''; }, 3500); }

// Owner token (QUOTEDESK_API_TOKEN on the server). Kept in sessionStorage
// only — cleared when the tab closes, never sent anywhere but this origin.
// Client share links do not need it: single-quote GET is public.
function storedToken() {
  try { return sessionStorage.getItem('quotedesk-token') || ''; } catch { return ''; }
}

async function api(path, options, retried) {
  const headers = { 'Content-Type': 'application/json', ...((options && options.headers) || {}) };
  const token = storedToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !retried) {
    const entered = window.prompt('This QuoteDesk is protected. Enter the owner token (QUOTEDESK_API_TOKEN):');
    if (entered) {
      try { sessionStorage.setItem('quotedesk-token', entered.trim()); } catch { /* storage unavailable */ }
      return api(path, options, true);
    }
  }
  if (!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
  return data;
}

async function loadQuotes(selectId) {
  // Client share link: load just that quote via the public GET, no token,
  // and hide owner-only chrome.
  if (clientMode && params.get('quote')) {
    const data = await api('/api/quotes/' + encodeURIComponent(params.get('quote')));
    quotes = [data.quote];
    document.querySelector('.sidebar').hidden = true;
    $('btn-new').hidden = true;
    $('btn-connect').hidden = true;
    $('tab-edit').hidden = true;
    $('btn-delete').hidden = true;
    selectQuote(data.quote.id, false);
    return;
  }
  const status = $('filter-status').value;
  const data = await api('/api/quotes' + (status ? '?status=' + status : ''));
  quotes = data.quotes;
  renderList();
  const wanted = selectId || params.get('quote') || (current && current.id) || (quotes[0] && quotes[0].id);
  const found = quotes.find((q) => q.id === wanted) || quotes[0];
  if (found) selectQuote(found.id, false);
  else { current = null; $('detail').hidden = true; $('empty').hidden = false; }
}

function renderList() {
  const accepted = quotes.filter((q) => q.status === 'accepted');
  const pipeline = quotes.filter((q) => q.status === 'sent' || q.status === 'draft');
  const sum = (arr) => arr.reduce((s, q) => s + q.totals.total, 0);
  $('stats').innerHTML =
    '<div class="stat"><b>' + quotes.length + '</b><span>quotes</span></div>' +
    '<div class="stat"><b>' + money(sum(accepted), 'INR') + '</b><span>accepted value</span></div>' +
    '<div class="stat"><b>' + pipeline.length + '</b><span>in pipeline</span></div>' +
    '<div class="stat"><b>' + money(sum(pipeline), 'INR') + '</b><span>pipeline value</span></div>';
  $('quote-list').innerHTML = quotes.map((q) =>
    '<li><button type="button" class="quote-card' + (current && current.id === q.id ? ' active' : '') + '" data-id="' + esc(q.id) + '">' +
    '<h3>' + esc(q.title) + '</h3>' +
    '<p>' + esc(q.clientCompany || q.clientName) + ' · ' + esc(q.clientName) + '</p>' +
    '<div class="row"><span class="pill pill-' + esc(q.status) + '">' + esc(q.status) + '</span>' +
    '<span class="amount">' + money(q.totals.total, q.currency) + '</span></div></button></li>'
  ).join('') || '<li class="muted">No quotes yet.</li>';
  document.querySelectorAll('.quote-card').forEach((el) =>
    el.addEventListener('click', () => selectQuote(el.dataset.id, true)));
}

function selectQuote(id, push) {
  current = quotes.find((q) => q.id === id);
  if (!current) return;
  if (push) history.replaceState(null, '', '/?quote=' + encodeURIComponent(id) + (clientMode ? '&view=client' : ''));
  renderList();
  $('empty').hidden = true;
  $('detail').hidden = false;
  fillEditor();
  renderClientView();
  setMode(clientMode);
}

function setMode(client) {
  clientMode = client;
  $('tab-edit').classList.toggle('active', !client);
  $('tab-client').classList.toggle('active', client);
  $('editor').hidden = client;
  $('client-view').hidden = !client;
  if (client) renderClientView();
}

function fillEditor() {
  const q = current;
  ['title', 'businessName', 'clientName', 'clientCompany', 'clientEmail', 'validUntil', 'currency', 'taxRate', 'discount', 'terms', 'notes']
    .forEach((k) => { $('f-' + k).value = q[k] ?? ''; });
  $('f-status').value = q.status;
  $('source-note').textContent = q.source === 'mcp'
    ? 'Created by Claude via MCP — edit anything before sending.'
    : 'Created in the app.';
  renderItems();
}

function renderItems() {
  $('items-body').innerHTML = current.items.map((item, i) =>
    '<tr>' +
    '<td><input data-i="' + i + '" data-k="description" value="' + esc(item.description) + '" maxlength="300"></td>' +
    '<td class="num"><input class="qty" type="number" min="0" step="0.01" data-i="' + i + '" data-k="qty" value="' + esc(item.qty) + '"></td>' +
    '<td class="num"><input class="price" type="number" min="0" step="0.01" data-i="' + i + '" data-k="unitPrice" value="' + esc(item.unitPrice) + '"></td>' +
    '<td class="num amount">' + money(item.qty * item.unitPrice, current.currency) + '</td>' +
    '<td><button type="button" class="btn btn-danger" data-remove="' + i + '" aria-label="Remove item">×</button></td></tr>'
  ).join('');
  document.querySelectorAll('#items-body input').forEach((input) =>
    input.addEventListener('input', () => {
      const item = current.items[Number(input.dataset.i)];
      item[input.dataset.k] = input.dataset.k === 'description' ? input.value : Number(input.value);
      renderTotals();
      const row = input.closest('tr');
      row.querySelector('.amount').textContent = money(item.qty * item.unitPrice, current.currency);
    }));
  document.querySelectorAll('[data-remove]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (current.items.length === 1) return toast('A quote needs at least one item.');
      current.items.splice(Number(btn.dataset.remove), 1);
      renderItems();
    }));
  renderTotals();
}

function computeTotals() {
  const subtotal = current.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.unitPrice || 0), 0);
  const discount = Math.min(Number($('f-discount').value) || 0, subtotal);
  const taxRate = Number($('f-taxRate').value) || 0;
  const tax = Math.round((subtotal - discount) * taxRate) / 100;
  return { subtotal, discount, tax, taxRate, total: subtotal - discount + tax };
}

function totalsHtml(t, currency) {
  return '<div class="row"><span>Subtotal</span><span>' + money(t.subtotal, currency) + '</span></div>' +
    (t.discount ? '<div class="row"><span>Discount</span><span>−' + money(t.discount, currency) + '</span></div>' : '') +
    '<div class="row"><span>Tax (' + t.taxRate + '%)</span><span>' + money(t.tax, currency) + '</span></div>' +
    '<div class="row grand"><span>Total</span><span>' + money(t.total, currency) + '</span></div>';
}
function renderTotals() {
  current.currency = $('f-currency').value;
  $('editor-totals').innerHTML = totalsHtml(computeTotals(), current.currency);
}

function renderClientView() {
  const q = current;
  const t = { ...q.totals, taxRate: q.taxRate };
  $('client-view').innerHTML =
    '<div class="cv-head"><div><p class="muted" style="margin:0">QUOTE FROM</p><h2>' + esc(q.businessName) + '</h2></div>' +
    '<div><span class="pill pill-' + esc(q.status) + '">' + esc(q.status) + '</span>' +
    (q.validUntil ? '<p class="muted">Valid until ' + esc(q.validUntil) + '</p>' : '') + '</div></div>' +
    '<h2 style="margin-top:22px">' + esc(q.title) + '</h2>' +
    '<p>Prepared for <strong>' + esc(q.clientName) + '</strong>' +
    (q.clientCompany ? ' · ' + esc(q.clientCompany) : '') + '</p>' +
    '<table><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">Amount</th></tr></thead><tbody>' +
    q.items.map((i) => '<tr><td>' + esc(i.description) + '</td><td class="num">' + esc(i.qty) + '</td>' +
      '<td class="num">' + money(i.unitPrice, q.currency) + '</td>' +
      '<td class="num amount">' + money(i.qty * i.unitPrice, q.currency) + '</td></tr>').join('') +
    '</tbody></table>' +
    '<div class="cv-totals">' + totalsHtml(t, q.currency) + '</div>' +
    (q.notes ? '<div class="terms"><strong>Notes</strong>\n' + esc(q.notes) + '</div>' : '') +
    (q.terms ? '<div class="terms"><strong>Terms</strong>\n' + esc(q.terms) + '</div>' : '') +
    '<p class="muted" style="margin-top:22px">Quote ' + esc(q.id) + ' · Created with QuoteDesk</p>';
}

function collect() {
  const out = { items: current.items };
  ['title', 'businessName', 'clientName', 'clientCompany', 'clientEmail', 'validUntil', 'currency', 'terms', 'notes']
    .forEach((k) => { out[k] = $('f-' + k).value; });
  out.taxRate = Number($('f-taxRate').value) || 0;
  out.discount = Number($('f-discount').value) || 0;
  out.status = $('f-status').value;
  return out;
}

$('editor').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const data = await api('/api/quotes/' + encodeURIComponent(current.id), { method: 'PATCH', body: JSON.stringify(collect()) });
    current = data.quote;
    await loadQuotes(current.id);
    toast('Saved. Client link is up to date.');
  } catch (err) { toast(err.message); }
});

$('f-status').addEventListener('change', async () => {
  try {
    const data = await api('/api/quotes/' + encodeURIComponent(current.id), {
      method: 'PATCH', body: JSON.stringify({ status: $('f-status').value }),
    });
    current = data.quote;
    await loadQuotes(current.id);
    toast('Status: ' + current.status);
  } catch (err) { toast(err.message); }
});

$('btn-add-item').addEventListener('click', () => {
  current.items.push({ description: '', qty: 1, unitPrice: 0 });
  renderItems();
  const inputs = document.querySelectorAll('#items-body input[data-k="description"]');
  inputs[inputs.length - 1].focus();
});
['f-discount', 'f-taxRate', 'f-currency'].forEach((id) => $(id).addEventListener('input', renderTotals));
$('filter-status').addEventListener('change', () => loadQuotes());
$('tab-edit').addEventListener('click', () => setMode(false));
$('tab-client').addEventListener('click', () => setMode(true));
$('btn-print').addEventListener('click', () => { setMode(true); window.print(); });
$('btn-copy').addEventListener('click', async () => {
  const link = location.origin + '/?quote=' + encodeURIComponent(current.id) + '&view=client';
  try { await navigator.clipboard.writeText(link); toast('Client link copied: ' + link); }
  catch { toast(link); }
});
$('btn-delete').addEventListener('click', async () => {
  if (!confirm('Delete this quote?')) return;
  await api('/api/quotes/' + encodeURIComponent(current.id), { method: 'DELETE' });
  current = null;
  await loadQuotes();
  toast('Quote deleted.');
});
$('btn-new').addEventListener('click', async () => {
  const data = await api('/api/quotes', {
    method: 'POST',
    body: JSON.stringify({
      title: 'New quote', businessName: 'My Business', clientName: 'Client name',
      currency: 'INR', items: [{ description: 'Service', qty: 1, unitPrice: 0 }],
      taxRate: 18, terms: '50% advance, 50% on delivery.',
    }),
  });
  await loadQuotes(data.quote.id);
  setMode(false);
  $('f-title').focus(); $('f-title').select();
});

$('btn-connect').addEventListener('click', () => {
  $('mcp-url').textContent = location.origin + '/api/mcp';
  $('desktop-config').textContent = JSON.stringify({
    mcpServers: {
      quotedesk: {
        command: 'node',
        args: ['/absolute/path/to/volopay-quotedesk/mcp-server/index.js'],
        env: { QUOTEDESK_API_URL: location.origin, QUOTEDESK_API_TOKEN: '<your QUOTEDESK_API_TOKEN>' },
      },
    },
  }, null, 2);
  $('connect-dialog').showModal();
});
$('btn-copy-mcp').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.origin + '/api/mcp'); } catch { /* clipboard unavailable */ }
});

loadQuotes().catch((err) => { $('empty').hidden = false; $('empty').querySelector('p').textContent = err.message; });
