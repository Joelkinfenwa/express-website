// Welcome offer: a personal code given in return for joining the email list.
//
// A code belongs to one email address. It holds the day it was issued, what it takes off (a percentage, or whole
// dollars) and a signature made
// from the address with a server secret, so nothing has to be stored, a shared code does not work for anybody
// else, and an old one expires on its own. A person can use it once because it only applies to a first order:
// Stripe is asked whether that address has already paid for a test on this website.
// What people see and type is one short word for everybody (welcomeCode, WELCOME30). The browser swaps it for the
// personal code: kept on the device that joined, carried by the links in the welcome emails, or given when somebody
// joins at checkout. The word alone is worth nothing here, and nobody can use it to find out who is on the list.
// Settings live in site.config.json (welcome...) and arrive here through lib/price-index.mjs.
import crypto from 'node:crypto';
import PRICES from './price-index.mjs';
import { stripe } from './stripe.js';

const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, so a code can be read out and typed
const DAY = 864e5, ZERO = Date.UTC(2026, 0, 1), SYD = 11 * 36e5; // days are counted in Sydney summer time, with an hour's grace at the end for winter
export const W = PRICES.welcome || { amount: 30, pct: 0, min: 199, days: 30, bonus: 0 };

export const cleanEmail = (e) => String(e || '').trim().toLowerCase().slice(0, 160);
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const sameInbox = (e) => e.replace(/\+[^@]*@/, '@'); // name+anything@ is the same person
const dayOf = (now) => Math.floor((now + SYD - ZERO) / DAY);
const key = () => crypto.createHash('sha256').update('ep-welcome:v1:' + (process.env.ADMIN_SECRET || process.env.STRIPE_SECRET_KEY || '')).digest();
function b32(n, len) { let s = ''; for (let i = 0; i < len; i++) { s = ABC[n % 32] + s; n = Math.floor(n / 32); } return s; }
const un32 = (s) => [...s].reduce((n, c) => n * 32 + ABC.indexOf(c), 0);
function mac(head, email) {
  const h = crypto.createHmac('sha256', key()).update(head + '|' + sameInbox(cleanEmail(email))).digest();
  return [0, 1, 2, 3, 4, 5].map((i) => ABC[h[i] % 32]).join('');
}
const untilOf = (day, days) => ZERO + (day + days + 1) * DAY - SYD - 1000; // last second of the last day

export function issue(email, { bonus = false, now = Date.now(), day } = {}) {
  const d = day == null ? dayOf(now) : day;
  const dollars = W.amount || (bonus && W.bonus) || 0; // dollars off: the offer itself, or the extra for a mobile
  const head = b32(d, 3) + ABC[W.pct] + ABC[Math.min(31, dollars)];
  const raw = head + mac(head, email);
  return { code: `EP-${raw.slice(0, 5)}-${raw.slice(5)}`, until: untilOf(d, W.days), pct: W.pct, bonus: dollars, min: W.min };
}

// What a typed code is worth for this address, or null when it is not one of ours.
export function read(code, email, now = Date.now()) {
  const raw = String(code || '').toUpperCase().replace(/^\s*EP/, '').replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (raw.length !== 11 || [...raw].some((c) => ABC.indexOf(c) < 0)) return null;
  const head = raw.slice(0, 5), want = Buffer.from(mac(head, email)), got = Buffer.from(raw.slice(5));
  if (!crypto.timingSafeEqual(want, got)) return null;
  const day = un32(head.slice(0, 3)), until = untilOf(day, W.days);
  return { code: `EP-${raw.slice(0, 5)}-${raw.slice(5)}`, day, until, expired: now > until + 36e5, pct: ABC.indexOf(head[3]), bonus: ABC.indexOf(head[4]), min: W.min };
}

// Has this address already paid for a test here? Partner orders and home visits with a doctor's own form do not
// count. If Stripe cannot answer, the person gets the benefit of the doubt.
export async function hasOrdered(email) {
  const list = [...new Set([cleanEmail(email), sameInbox(cleanEmail(email))])];
  try {
    for (const e of list) {
      const r = await stripe('GET', `/checkout/sessions?limit=100&status=complete&customer_details[email]=${encodeURIComponent(e)}`);
      if ((r.data || []).some((s) => s.payment_status === 'paid' && ['panel', 'builder'].includes((s.metadata || {}).order_type))) return true;
    }
  } catch (e) { console.error('first order check failed:', e.message); }
  return false;
}

// Version of the consent wording on the forms, stored with every sign-up
export const WORDING = '2026-12-30';
export function auMobile(v) {
  const d = String(v || '').replace(/\D/g, '').replace(/^(00)?61/, '').replace(/^0/, '');
  return /^4\d{8}$/.test(d) ? '+61' + d : null;
}

const USED = { error: 'This offer is for a first order, and there is already an order under this email address. The price shown is now the standard price. Continue when you are ready.', code: 'welcome_used' };
export async function firstOrderOnly(email) { return (await hasOrdered(email)) ? USED : null; }

const cents = (n) => Math.round(n * 100);
// Price each test with the offer. `items` are the tests only: the nurse visit is added afterwards at full price.
export function discount(items, w) {
  const out = items.map((i) => ({ ...i, price: Math.round(cents(i.price) * (100 - w.pct) / 100) / 100 }));
  let left = w.bonus * 100; // dollars come off the dearest test first
  for (const i of [...out].sort((a, b) => b.price - a.price)) { const cut = Math.min(left, cents(i.price)); i.price = (cents(i.price) - cut) / 100; left -= cut; }
  return out;
}
// Checks a code for one order. Returns { error, code } or { w, items }.
export async function apply(code, email, items) {
  const w = read(code, email);
  if (!w) return { error: 'That code does not match this email address. Use the email address you joined with, or remove the code to continue.', code: 'welcome_email' };
  if (w.expired) return { error: 'That code has passed its use-by date. The price shown is now the standard price. Continue when you are ready.', code: 'welcome_ended' };
  if (items.reduce((a, i) => a + cents(i.price), 0) < cents(w.min)) return { error: `The welcome offer applies when your tests total $${w.min} or more. The price shown is now the standard price.`, code: 'welcome_min' };
  const used = await firstOrderOnly(email);
  return used || { w, items: discount(items, w) };
}
