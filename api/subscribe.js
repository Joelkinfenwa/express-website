// Email and text sign-ups from the website: the welcome pop-up, the footer, the guides and the code box at checkout.
// The person types their details next to wording that says what they will get, so this is where consent is
// recorded. The wording version below is stored with it. Nothing about the page they were on is sent, because
// which test somebody reads about says something about their health.
//   { email, from }                         join the email list (and get a welcome code when the offer is on)
//   { step: 'mobile', email, code, mobile }  add a mobile, for people who have just joined
//   { step: 'check', email, code }           what a code is worth, for the checkout page
// Needs KLAVIYO_PRIVATE_KEY and KLAVIYO_LIST_ID.
import { klaviyoEvent, klaviyoSubscribe, klaviyoTexts, klaviyoReady } from '../lib/klaviyo.js';
import { W, issue, read, cleanEmail, validEmail, auMobile, WORDING } from '../lib/welcome.js';

const FROM = { popup: 'Website welcome offer', footer: 'Website footer sign-up', guide: 'Website guide sign-up', checkout: 'Website checkout sign-up' };
const hits = new Map(); // light brake on scripts, per server instance
function tooMany(ip, now = Date.now()) {
  const h = (hits.get(ip) || []).filter((t) => now - t < 6e5); h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > 20;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  if (b.company_website) return res.status(200).json({ ok: true }); // honeypot: silently accept bots
  if (tooMany(String((req.headers || {})['x-forwarded-for'] || '').split(',')[0])) return res.status(429).json({ error: 'Too many tries. Please wait a few minutes.' });
  const email = cleanEmail(b.email);
  if (!validEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });

  if (b.step === 'check') {
    const w = read(b.code, email);
    if (!w) return res.status(400).json({ error: 'That code does not match this email address. Use the email address you joined with.' });
    if (w.expired) return res.status(400).json({ error: 'That code has passed its use-by date.' });
    return res.status(200).json({ ok: true, code: w.code, until: w.until, pct: w.pct, bonus: w.bonus, min: w.min });
  }
  if (!klaviyoReady() || !process.env.KLAVIYO_LIST_ID) return res.status(503).json({ error: 'Sign-up is not available right now. Please try again later.' });

  try {
    if (b.step === 'mobile') {
      const w = read(b.code, email), mobile = auMobile(b.mobile);
      if (!w) return res.status(400).json({ error: 'Please join with your email first.' });
      if (!mobile) return res.status(400).json({ error: 'Please enter an Australian mobile number.' });
      await klaviyoTexts(email, mobile, 'Website welcome offer', WORDING);
      const better = W.bonus && !w.bonus ? issue(email, { bonus: true, day: w.day }) : null; // same use-by date as the first code
      if (better) await klaviyoEvent('Added Mobile', { email, properties: { welcome_code: better.code } }, {}).catch((e) => console.error('klaviyo code failed:', e.message));
      return res.status(200).json({ ok: true, ...(better || {}) });
    }
    const from = FROM[b.from] ? b.from : 'footer';
    const offer = W.on ? issue(email) : null;
    await klaviyoSubscribe(email, FROM[from]);
    // Starts the welcome emails, and puts the code on the profile so an email can show it
    await klaviyoEvent('Joined Email List', { email, properties: { email_consent_wording: WORDING, ...(offer ? { welcome_code: offer.code, welcome_code_until: new Date(offer.until).toISOString().slice(0, 10) } : {}) } }, { source: from })
      .catch((e) => console.error('klaviyo joined failed:', e.message));
    return res.status(200).json({ ok: true, ...(offer || {}) });
  } catch (e) {
    console.error('subscribe failed:', e.message);
    return res.status(502).json({ error: 'We could not sign you up. Please try again.' });
  }
}
