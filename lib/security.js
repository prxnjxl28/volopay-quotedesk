'use strict';
/**
 * QuoteDesk security helpers: Bearer-token auth + in-memory rate limiting.
 *
 * Auth model (env QUOTEDESK_API_TOKEN):
 *  - Token set            -> protected routes require `Authorization: Bearer <token>`.
 *  - Token unset, production (NODE_ENV=production)
 *                         -> protected routes return 503 (secure by default:
 *                            a misconfigured deploy must not serve data openly).
 *  - Token unset, development
 *                         -> protected routes are allowed, with a one-time
 *                            console warning, so local demos keep working.
 *
 * Protected: GET/POST /api/quotes, PATCH/PUT/DELETE /api/quotes/:id,
 *            POST /api/mcp tools/call (all tools — list_quotes would leak
 *            every quote, so read tools are protected too, not just writes).
 * Public:    GET /api/quotes/:id (client share link; new ids carry a
 *            96-bit random suffix, see lib/store.js), GET /api/health,
 *            GET /api/mcp (discovery info only), static files.
 *
 * Rate limiting is a fixed-window, per-IP, in-memory limiter. On serverless
 * each instance has its own counter, so it blunts abuse rather than giving
 * a hard global quota — use a platform/WAF limit for a strict guarantee.
 */
const crypto = require('crypto');

let warnedNoToken = false;

function configuredToken() {
  const t = process.env.QUOTEDESK_API_TOKEN;
  return t && t.trim() ? t.trim() : null;
}

function bearerToken(req) {
  const header = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const m = /^Bearer\s+(.+)$/i.exec(String(header).trim());
  return m ? m[1].trim() : null;
}

function tokensMatch(provided, expected) {
  // Hash both sides so timingSafeEqual always sees equal-length buffers.
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Check auth for a protected route.
 * Returns { ok: true } or { ok: false, status, error } — caller sends it.
 */
function checkAuth(req) {
  const expected = configuredToken();
  if (!expected) {
    // Fail closed on any hosted deploy: Vercel sets VERCEL=1 even for
    // preview deployments where NODE_ENV handling can vary.
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
      return {
        ok: false,
        status: 503,
        error: 'QUOTEDESK_API_TOKEN is not configured on the server; protected routes are disabled.',
      };
    }
    if (!warnedNoToken) {
      warnedNoToken = true;
      console.warn('[quotedesk] WARNING: QUOTEDESK_API_TOKEN is unset — protected routes are OPEN (development only). Set it before deploying.');
    }
    return { ok: true };
  }
  const provided = bearerToken(req);
  if (!provided || !tokensMatch(provided, expected)) {
    return { ok: false, status: 401, error: 'unauthorized: send Authorization: Bearer <QUOTEDESK_API_TOKEN>' };
  }
  return { ok: true };
}

/* ---------------- rate limiting ---------------- */

const buckets = new Map(); // ip -> { count, resetAt }

function rateLimitConfig() {
  const max = parseInt(process.env.QUOTEDESK_RATE_LIMIT_MAX, 10);
  const windowMs = parseInt(process.env.QUOTEDESK_RATE_LIMIT_WINDOW_MS, 10);
  return {
    max: Number.isFinite(max) && max > 0 ? max : 120,
    windowMs: Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60000,
  };
}

function clientIp(req) {
  // Only trust x-forwarded-for behind a proxy known to set/overwrite it
  // (Vercel, or an operator-declared trusted proxy). On a directly exposed
  // server the header is attacker-controlled and rotating it would bypass
  // the limiter entirely (and grow the bucket map without bound).
  const trustProxy = process.env.VERCEL || process.env.QUOTEDESK_TRUST_PROXY === '1';
  const xff = trustProxy && req.headers && req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim().slice(0, 64);
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

/**
 * Fixed-window limiter. Returns { ok, limit, remaining, resetAt, retryAfterSec }.
 * Note: x-forwarded-for is only honoured on Vercel or with
 * QUOTEDESK_TRUST_PROXY=1; otherwise the socket address is used.
 */
function checkRateLimit(req, now) {
  const { max, windowMs } = rateLimitConfig();
  const t = now || Date.now();
  const ip = clientIp(req);
  let bucket = buckets.get(ip);
  if (!bucket || t >= bucket.resetAt) {
    bucket = { count: 0, resetAt: t + windowMs };
    buckets.set(ip, bucket);
  }
  bucket.count += 1;
  if (buckets.size > 10000) {
    for (const [key, b] of buckets) if (t >= b.resetAt) buckets.delete(key);
    // Hard cap: evict oldest-inserted buckets so spoofed/rotating IPs
    // cannot grow this map into a memory-exhaustion vector.
    while (buckets.size > 10000) buckets.delete(buckets.keys().next().value);
  }
  const ok = bucket.count <= max;
  return {
    ok,
    limit: max,
    remaining: Math.max(0, max - bucket.count),
    resetAt: bucket.resetAt,
    retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - t) / 1000)),
  };
}

function resetRateLimits() {
  buckets.clear();
}

/* ---------------- headers ---------------- */

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; connect-src 'self'; font-src 'self'; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

function applySecurityHeaders(req, res, opts) {
  const isApi = opts && opts.api;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', isApi ? "default-src 'none'; frame-ancestors 'none'" : CSP);
  const proto = (req.headers && req.headers['x-forwarded-proto']) || '';
  if (proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  }
}

module.exports = {
  checkAuth,
  configuredToken,
  checkRateLimit,
  resetRateLimits,
  applySecurityHeaders,
  CSP,
};
