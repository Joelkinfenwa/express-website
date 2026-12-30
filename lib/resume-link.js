// Opaque "pick up where you left off" links for marketing emails.
//
// Which blood test somebody looked at or bought says something about their health, so the email platform
// never receives it. It gets a link like /api/resume?k=<token>. The token is the checkout path, encrypted
// here with a server secret (AES-256-GCM), and api/resume.js turns it back into a redirect on our own site.
// Nothing about the person is inside the token, only the path of the page to reopen.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Only these pages can be reopened, so a token can never send anybody off the site.
const ALLOWED = /^\/(checkout|tests|quiz)(\?[A-Za-z0-9=&,._%-]*)?(#[A-Za-z0-9-]*)?$/;

function key() {
  const secret = process.env.RESUME_LINK_SECRET || process.env.ADMIN_SECRET || process.env.STRIPE_SECRET_KEY;
  return secret ? createHash('sha256').update('resume-link:v1:' + secret).digest() : null;
}

export const allowedPath = (p) => typeof p === 'string' && p.length <= 1500 && ALLOWED.test(p);

export function seal(path) {
  const k = key();
  if (!k || !allowedPath(path)) return null;
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv);
  // Padded to a multiple of 64 so the length does not hint at which test it is
  const text = path.padEnd(Math.ceil((path.length + 1) / 64) * 64, ' ');
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

export function open(token) {
  const k = key();
  if (!k || !/^[A-Za-z0-9_-]{40,2600}$/.test(String(token || ''))) return null;
  try {
    const b = Buffer.from(token, 'base64url'), d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const p = Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8').trimEnd();
    return allowedPath(p) ? p : null;
  } catch { return null; }
}

// Full link for an email. Falls back to the general test list, never to a link that names the test.
export function resumeUrl(origin, path) {
  const t = seal(path);
  return t ? `${origin}/api/resume?k=${t}` : `${origin}/tests`;
}
