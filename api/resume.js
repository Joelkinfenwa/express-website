// Opens the page behind an opaque email link (see lib/resume-link.js) and passes on campaign tags only.
import { open } from '../lib/resume-link.js';

const TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_id'];

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET'); return res.status(405).end(); }
  const q = req.query || {};
  const path = open(Array.isArray(q.k) ? q.k[0] : q.k) || '/tests';
  const [beforeHash, hash] = path.split('#');
  const tags = TAGS.filter((t) => typeof q[t] === 'string' && q[t]).map((t) => `${t}=${encodeURIComponent(q[t].slice(0, 100))}`).join('&');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Location', beforeHash + (tags ? (beforeHash.includes('?') ? '&' : '?') + tags : '') + (hash ? '#' + hash : ''));
  return res.status(302).end();
}
