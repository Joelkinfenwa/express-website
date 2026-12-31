// Server-side client for the Doorstep booking API (Express Pathology Booking API v1).
// Credentials stay on the server: DOORSTEP_CLIENT_ID, DOORSTEP_CLIENT_SECRET.
// DOORSTEP_API_BASE defaults to the sandbox so nothing reaches real nurses until it is changed.
// A partner page can have its own account: account 'PROTCL' reads DOORSTEP_PROTCL_CLIENT_ID and so on.

const SANDBOX = 'https://api.devbookings.expresspathology.com.au';

const setting = (account, name) => process.env[`DOORSTEP_${account ? account + '_' : ''}${name}`];

export function doorstepConfigured(account = '') {
  return Boolean(setting(account, 'CLIENT_ID') && setting(account, 'CLIENT_SECRET'));
}

export function doorstepEnvironment(account = '') {
  const base = apiBase(account);
  return base === SANDBOX ? 'sandbox' : base.includes('devbookings') ? 'sandbox' : 'production';
}

function apiBase(account) {
  return (setting(account, 'API_BASE') || SANDBOX).replace(/\/$/, '');
}

const cached = new Map(); // account → { token, expiresAt }, reused across warm invocations

async function accessToken(account, signal) {
  const kept = cached.get(account);
  if (kept && Date.now() < kept.expiresAt) return kept.token;
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: setting(account, 'CLIENT_ID'),
    client_secret: setting(account, 'CLIENT_SECRET')
  });
  const r = await fetch(apiBase(account) + '/api/oauth/token', {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!r.ok) throw new DoorstepError(r.status, 'AUTH_FAILED', 'Could not authenticate with the booking system');
  const j = await r.json();
  cached.set(account, { token: j.access_token, expiresAt: Date.now() + Math.max(60, (j.expires_in || 3600) - 60) * 1000 });
  return j.access_token;
}

export function toE164Mobile(input) {
  const digits = String(input || '').replace(/[^\d+]/g, '');
  let n = digits;
  if (/^04\d{8}$/.test(n)) n = '+61' + n.slice(1);
  else if (/^614\d{8}$/.test(n)) n = '+' + n;
  else if (/^\+614\d{8}$/.test(n)) n = n;
  else return null;
  return n;
}

export class DoorstepError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export async function doorstep(path, { method = 'GET', query, body, headers = {}, account = '', timeout } = {}) {
  const url = new URL(apiBase(account) + path);
  const signal = timeout ? AbortSignal.timeout(timeout) : undefined;
  if (query) Object.entries(query).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
  const send = async (token) => fetch(url, {
    method, signal,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  let r = await send(await accessToken(account, signal));
  if (r.status === 401) { cached.delete(account); r = await send(await accessToken(account, signal)); } // token revoked or expired early
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
  if (!r.ok) {
    const e = (json && json.error) || {};
    throw new DoorstepError(r.status, e.code || 'UPSTREAM_ERROR', e.message || 'The booking system returned an error');
  }
  return { status: r.status, data: json };
}

export function sendError(res, err) {
  if (err instanceof DoorstepError) {
    const status = err.status >= 500 ? 502 : err.status;
    return res.status(status).json({ error: { code: err.code, message: err.message } });
  }
  console.error('doorstep proxy error:', err && err.message);
  return res.status(502).json({ error: { code: 'UPSTREAM_ERROR', message: 'The booking system is unavailable' } });
}

export function notConfigured(res) {
  return res.status(503).json({ error: { code: 'NOT_CONFIGURED', message: 'Live booking is not connected' } });
}
