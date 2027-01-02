'use strict';
/**
 * QuoteDesk data layer.
 * No AI in here: plain validation, arithmetic and storage.
 * Storage is an in-memory store seeded with demo quotes so the app works
 * with zero setup on any host (including serverless). Swap `db` for a real
 * database (Postgres/SQLite) for production persistence — the API and MCP
 * layers only talk to the functions below.
 */
const crypto = require('crypto');

const STATUSES = ['draft', 'sent', 'accepted', 'declined'];
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED'];

function seed() {
  const now = Date.now();
  const day = 86400000;
  return [
    {
      id: 'q-website-redesign',
      title: 'Website redesign and launch',
      businessName: 'Studio Pranjal',
      clientName: 'Aarav Mehta',
      clientCompany: 'Mehta Interiors',
      clientEmail: 'aarav@example.com',
      currency: 'INR',
      items: [
        { description: 'Homepage and service pages design (6 pages)', qty: 1, unitPrice: 45000 },
        { description: 'Development and CMS setup', qty: 1, unitPrice: 60000 },
        { description: 'Copy polish and image optimisation', qty: 1, unitPrice: 12000 },
        { description: 'Launch support (2 weeks)', qty: 2, unitPrice: 7500 },
      ],
      taxRate: 18,
      discount: 5000,
      terms: '50% advance to start, 50% on launch. Two design revision rounds included. Quote valid for 14 days.',
      notes: 'Timeline: 3 weeks from advance payment and content handover.',
      status: 'sent',
      validUntil: new Date(now + 14 * day).toISOString().slice(0, 10),
      createdAt: new Date(now - 2 * day).toISOString(),
      updatedAt: new Date(now - 2 * day).toISOString(),
      source: 'mcp',
    },
    {
      id: 'q-brand-identity',
      title: 'Brand identity package',
      businessName: 'Studio Pranjal',
      clientName: 'Sara Thomas',
      clientCompany: 'Bloom Cafe',
      clientEmail: 'sara@example.com',
      currency: 'INR',
      items: [
        { description: 'Logo suite (primary, secondary, icon)', qty: 1, unitPrice: 28000 },
        { description: 'Menu and packaging design', qty: 1, unitPrice: 22000 },
        { description: 'Social media starter kit (12 templates)', qty: 1, unitPrice: 15000 },
      ],
      taxRate: 18,
      discount: 0,
      terms: '40% advance, 60% on final delivery. Source files included.',
      notes: 'First concepts within 5 working days.',
      status: 'accepted',
      validUntil: new Date(now + 10 * day).toISOString().slice(0, 10),
      createdAt: new Date(now - 6 * day).toISOString(),
      updatedAt: new Date(now - 5 * day).toISOString(),
      source: 'mcp',
    },
    {
      id: 'q-monthly-retainer',
      title: 'Monthly design retainer',
      businessName: 'Studio Pranjal',
      clientName: 'Rohan Kapoor',
      clientCompany: 'Kapoor Fintech',
      clientEmail: 'rohan@example.com',
      currency: 'INR',
      items: [
        { description: 'Design support (up to 40 hours/month)', qty: 1, unitPrice: 80000 },
        { description: 'Priority turnaround (24h)', qty: 1, unitPrice: 10000 },
      ],
      taxRate: 18,
      discount: 0,
      terms: 'Billed monthly in advance. Unused hours do not roll over. Cancel with 15 days notice.',
      notes: '',
      status: 'draft',
      validUntil: new Date(now + 30 * day).toISOString().slice(0, 10),
      createdAt: new Date(now - 1 * day).toISOString(),
      updatedAt: new Date(now - 1 * day).toISOString(),
      source: 'app',
    },
  ];
}

const db = globalThis.__quotedesk_db || (globalThis.__quotedesk_db = new Map(seed().map((q) => [q.id, q])));

function totals(quote) {
  const subtotal = quote.items.reduce((sum, i) => sum + Number(i.qty) * Number(i.unitPrice), 0);
  const discount = Math.min(Number(quote.discount) || 0, subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * (Number(quote.taxRate) || 0)) / 100;
  return { subtotal, discount, tax, total: taxable + tax };
}

function withTotals(quote) {
  return { ...quote, totals: totals(quote) };
}

function slugify(text) {
  return String(text || 'quote').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'quote';
}

function validate(input, partial) {
  const errors = [];
  const q = {};
  const str = (key, max) => {
    if (input[key] === undefined) return;
    // Reject type confusion (objects/arrays/booleans) instead of coercing
    // them to "[object Object]" etc. in stored, client-facing data.
    if (typeof input[key] !== 'string') { errors.push(key + ' must be a string'); return; }
    q[key] = input[key].slice(0, max || 500).trim();
  };
  const num = (key) => {
    const v = input[key];
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.trim() !== '') return Number(v);
    return NaN; // booleans, null, objects, arrays are not numbers here
  };
  ['title', 'businessName', 'clientName', 'clientCompany', 'clientEmail', 'terms', 'notes', 'validUntil'].forEach((k) => str(k, k === 'terms' || k === 'notes' ? 2000 : 200));
  if (!partial) {
    if (!q.title) errors.push('title is required');
    if (!q.clientName) errors.push('clientName is required');
  }
  if (q.clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q.clientEmail)) errors.push('clientEmail must be a valid email address');
  if (q.validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(q.validUntil)) errors.push('validUntil must be YYYY-MM-DD');
  if (input.currency !== undefined) {
    if (typeof input.currency !== 'string') errors.push('currency must be a string');
    q.currency = String(input.currency).toUpperCase();
    if (!CURRENCIES.includes(q.currency)) errors.push('currency must be one of ' + CURRENCIES.join(', '));
  }
  if (input.status !== undefined) {
    if (typeof input.status !== 'string') errors.push('status must be a string');
    q.status = String(input.status).toLowerCase();
    if (!STATUSES.includes(q.status)) errors.push('status must be one of ' + STATUSES.join(', '));
  }
  if (input.taxRate !== undefined) {
    q.taxRate = num('taxRate');
    if (!Number.isFinite(q.taxRate) || q.taxRate < 0 || q.taxRate > 100) errors.push('taxRate must be 0-100');
  }
  if (input.discount !== undefined) {
    q.discount = num('discount');
    if (!Number.isFinite(q.discount) || q.discount < 0 || q.discount > 1e15) errors.push('discount must be 0-1e15');
  }
  if (input.items !== undefined || !partial) {
    const items = Array.isArray(input.items) ? input.items : [];
    if (!items.length) errors.push('items must contain at least one line item');
    if (items.length > 50) errors.push('items must contain at most 50 line items');
    const itemNum = (v) => (typeof v === 'number' ? v
      : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    q.items = items.slice(0, 50).map((i, idx) => {
      const item = {
        description: i && typeof i.description === 'string' ? i.description.slice(0, 300).trim() : '',
        qty: itemNum(i && i.qty),
        unitPrice: itemNum(i && i.unitPrice),
      };
      if (!item.description) errors.push('items[' + idx + '].description is required');
      // Upper bounds keep qty*unitPrice finite: unbounded values produced
      // Infinity/NaN totals that serialised to null in API responses.
      if (!Number.isFinite(item.qty) || item.qty <= 0 || item.qty > 1e6) errors.push('items[' + idx + '].qty must be > 0 and <= 1000000');
      if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0 || item.unitPrice > 1e12) errors.push('items[' + idx + '].unitPrice must be 0-1e12');
      return item;
    });
  }
  return { q, errors };
}

function createQuote(input, source) {
  const { q, errors } = validate(input || {}, false);
  if (errors.length) return { error: errors.join('; ') };
  // Unguessable id: the share link is a capability, so the id carries a
  // 96-bit random suffix (seeded demo quotes keep short readable ids).
  let id = 'q-' + slugify(q.title) + '-' + crypto.randomBytes(12).toString('hex');
  while (db.has(id)) id = 'q-' + slugify(q.title) + '-' + crypto.randomBytes(12).toString('hex');
  const now = new Date().toISOString();
  const quote = {
    id,
    businessName: 'My Business',
    clientCompany: '',
    clientEmail: '',
    currency: 'INR',
    taxRate: 0,
    discount: 0,
    terms: '',
    notes: '',
    status: 'draft',
    validUntil: '',
    ...q,
    createdAt: now,
    updatedAt: now,
    source: source || 'app',
  };
  db.set(id, quote);
  return { quote: withTotals(quote) };
}

function listQuotes(filter) {
  let all = [...db.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (filter && filter.status) all = all.filter((q) => q.status === filter.status);
  return all.map(withTotals);
}

function getQuote(id) {
  const q = db.get(String(id));
  return q ? withTotals(q) : null;
}

function updateQuote(id, input) {
  const existing = db.get(String(id));
  if (!existing) return { error: 'quote not found: ' + id };
  const { q, errors } = validate(input || {}, true);
  if (errors.length) return { error: errors.join('; ') };
  const updated = { ...existing, ...q, id: existing.id, createdAt: existing.createdAt, updatedAt: new Date().toISOString() };
  db.set(existing.id, updated);
  return { quote: withTotals(updated) };
}

function deleteQuote(id) {
  return db.delete(String(id));
}

module.exports = { STATUSES, CURRENCIES, totals, createQuote, listQuotes, getQuote, updateQuote, deleteQuote };
