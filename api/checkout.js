// Creates a Stripe Checkout Session for a panel, a Build Your Own order, or a home visit with the
// patient's own doctor's request form. Prices come only from lib/price-index.mjs (generated at
// build time), never from the browser.
import PRICES from '../lib/price-index.mjs';
import { stripe } from '../lib/stripe.js';
import { findOrder } from '../lib/original-order.js';
import { NOW_OFF, NOW_MIN, valid as nowOfferValid } from '../lib/now-offer.js';
import { klaviyoEvent, klaviyoSubscribe, klaviyoTexts, klaviyoReady } from '../lib/klaviyo.js';
import { apply as applyWelcome, firstOrderOnly, auMobile, WORDING } from '../lib/welcome.js';
import { resumeUrl } from '../lib/resume-link.js';

const ALLOWED_ORIGIN = /^https:\/\/((www\.)?expresspathology\.com\.au|[a-z0-9-]+\.vercel\.app)$|^http:\/\/localhost(:\d+)?$/;
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'];
const SEXES = ['Female', 'Male', 'Other'];
const cents = (n) => Math.round(n * 100);
const str = (v, max = 120) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function area(pc) { return PRICES.metro.includes(pc) ? 'metro' : PRICES.regional.includes(pc) ? 'regional' : null; }
// Payment is always taken. Outside the listed area, price by metro or regional classification.
function feeArea(pc) { return area(pc) || ((PRICES.metroAll || []).includes(pc) ? 'metro' : 'regional'); }
function makeRef() { return 'EP-' + Date.now().toString(36).slice(-4).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase(); }

function validatePatient(p, type) {
  const d = {
    firstName: str(p.firstName, 60), lastName: str(p.lastName, 60), email: str(p.email, 160).toLowerCase(),
    phone: str(p.phone, 30), dob: str(p.dob, 10), sex: str(p.sex, 10),
    address: str(p.address, 160), suburb: str(p.suburb, 60), state: str(p.state, 3).toUpperCase(), postcode: str(p.postcode, 4)
  };
  if (!d.firstName || !d.lastName) return { error: 'Please enter your first and last name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return { error: 'Please enter a valid email address.' };
  if (d.phone.replace(/\D/g, '').length < 8) return { error: 'Please enter a valid phone number.' };
  if (!/^\d{4}$/.test(d.postcode)) return { error: 'Please enter a 4-digit postcode.' };
  if (type !== 'own-form') {
    const t = Date.parse(d.dob);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dob) || !t || t > Date.now() || t < Date.parse('1900-01-01')) return { error: 'Please enter a valid date of birth.' };
    if (!SEXES.includes(d.sex)) return { error: 'Please select sex.' };
    if (!d.address || !d.suburb) return { error: 'Please enter your street address and suburb.' };
    if (!STATES.includes(d.state)) return { error: 'Please select your state.' };
  }
  return { patient: d };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const type = str(body.type, 12);
  if (!['panel', 'builder', 'own-form'].includes(type)) return res.status(400).json({ error: 'Unknown order type.' });

  const v = validatePatient(body.patient || {}, type);
  if (v.error) return res.status(400).json({ error: v.error, code: 'invalid' });
  const p = v.patient;
  const home = type === 'own-form' || body.home === true;
  const listed = !!area(p.postcode);
  const where = feeArea(p.postcode);

  // Quiz funnel offers (never combined): 'quiz' includes the home visit on panels at or above
  // PRICES.quizHomeFrom; 'quiz10' takes PRICES.quizDiscount percent off the panel.
  const offer = type === 'panel' || type === 'builder' ? str(body.offer, 12) : '';
  let offerNote = '';
  // 'now' is the timed result-page offer: NOW_OFF dollars off tests of NOW_MIN or more, inside a signed 15-minute window
  const ENDED = { error: 'That 15-minute offer has ended. The price shown is now the standard price. Continue when you are ready.', code: 'offer_ended' };
  let addTo = '';
  let addExtra = '';

  // Build line items from server-side prices only
  const items = [];
  const add = (name, price, description) => items.push({ name, price, description });
  if (type === 'panel') {
    const panel = PRICES.panels[str(body.panel, 80)];
    if (!panel) return res.status(400).json({ error: 'That test is no longer available.' });
    const pct = offer === 'quiz10' && PRICES.quizDiscount ? PRICES.quizDiscount : 0;
    const homeIncluded = offer === 'quiz' && home && PRICES.quizHomeFrom && panel.price >= PRICES.quizHomeFrom && PRICES.homeVisit != null;
    const nowOff = offer === 'now' && panel.price >= NOW_MIN ? NOW_OFF : 0;
    if (nowOff && !nowOfferValid(body.x, body.s)) return res.status(400).json(ENDED);
    if (pct) offerNote = `Quiz offer: ${pct}% off panel`;
    if (homeIncluded) offerNote = 'Quiz offer: home visit included';
    if (nowOff) offerNote = `Result page offer: $${NOW_OFF} off (15 minutes)`;
    add(panel.title, nowOff ? panel.price - nowOff : pct ? Math.round(panel.price * (100 - pct)) / 100 : panel.price,
      'Private blood test panel. Pathology request form included.' + (pct ? ` ${pct}% quiz offer applied.` : '') + (nowOff ? ` $${nowOff} offer applied.` : '') + (homeIncluded ? ' Nurse home visit included with your quiz offer.' : ''));
    // Optional add-on to a panel (?extra=nutrients): priced from the server-side index only
    const extraKey = str(body.extra, 20);
    const extra = extraKey && PRICES.extras ? PRICES.extras[extraKey] : null;
    if (extraKey && !extra) return res.status(400).json({ error: 'That add-on is no longer available.' });
    if (extra && !extra.lines.some((l) => !panel.lines.includes(l))) return res.status(400).json({ error: 'That add-on is already included in this test.' });
    if (extra) { add(extra.title, extra.price, 'Added to the same collection and report.'); addExtra = extraKey; }
  } else if (type === 'builder') {
    const slugs = [...new Set((Array.isArray(body.tests) ? body.tests : []).map((s) => str(s, 60)))].slice(0, 60);
    const chosen = slugs.map((s) => PRICES.addons[s]).filter(Boolean);
    if (!chosen.length) return res.status(400).json({ error: 'Please choose at least one test.' });
    // Add-on to an existing paid order (?addto=10046): no base fee, and the tests are added to that
    // order's request form. Only when the email matches the original order.
    let addOn = false;
    if (body.addto) {
      const orig = await findOrder(str(body.addto, 8)).catch(() => null);
      if (!orig || orig.email !== p.email.toLowerCase()) return res.status(400).json({ error: `We could not match this to order #${str(body.addto, 8)}. Please use the email address from your original order, or call us on 02 9545 2940.`, code: 'invalid' });
      addOn = true; addTo = str(body.addto, 8);
      offerNote = `Add-on to order #${addTo}: base fee waived`;
    }
    const sub = (addOn ? 0 : PRICES.builderFee || 0) + chosen.reduce((a, t) => a + t.price, 0);
    const nowOff = offer === 'now' && !addOn && PRICES.builderFee >= NOW_OFF && sub >= NOW_MIN ? NOW_OFF : 0;
    if (nowOff && !nowOfferValid(body.x, body.s)) return res.status(400).json(ENDED);
    if (nowOff) offerNote = `Result page offer: $${NOW_OFF} off (15 minutes)`;
    if (PRICES.builderFee && !addOn) add('Build your own test fee', PRICES.builderFee - nowOff, 'Combines your chosen tests into one collection and one report.' + (nowOff ? ` $${nowOff} offer applied.` : ''));
    for (const t of chosen) add(t.title, t.price);
  } else {
    add(`Home visit with your doctor's request form (${where})`, PRICES.ownForm[where], 'A registered nurse collects at your home or workplace.');
  }
  // Welcome offer: a personal code from the email list, on the tests only and before the nurse visit is added.
  // One offer per order: the quiz, result page and welcome offers are the same field, so they cannot stack.
  if (offer === 'welcome' && !addTo) {
    const r = await applyWelcome(str(body.welcome, 20), p.email, items);
    if (r.error) return res.status(400).json(r);
    items.splice(0, items.length, ...r.items.map((i) => ({ ...i, description: [i.description, `Welcome offer applied.`].filter(Boolean).join(' ') })));
    offerNote = r.w.pct ? `Welcome offer: ${r.w.pct}% off tests${r.w.bonus ? ` and $${r.w.bonus} for texts` : ''}` : `Welcome offer: $${r.w.bonus} off`;
  }
  // Once the welcome offer is on, the quiz's percentage is for a first order too
  if (PRICES.welcome && PRICES.welcome.on && /^Quiz offer: \d+% off/.test(offerNote)) { const used = await firstOrderOnly(p.email); if (used) return res.status(400).json(used); }
  if (home && type !== 'own-form' && offerNote !== 'Quiz offer: home visit included') {
    if (PRICES.homeVisit == null) return res.status(400).json({ error: 'Home visits are not available online right now. Please contact us.' });
    add('Home visit', PRICES.homeVisit, 'A registered nurse collects at your home or workplace.');
  }

  const reference = type === 'own-form' && /^EP-[A-Z0-9]{4,10}$/.test(str(body.reference, 16)) ? str(body.reference, 16) : makeRef();
  const origin = ALLOWED_ORIGIN.test(String(req.headers.origin || '')) ? req.headers.origin : (process.env.SITE_URL || 'https://expresspathology.com.au').replace(/\/$/, '');
  const summary = items.map((i) => i.name).concat(offerNote ? [offerNote] : []).join('; ').slice(0, 480);
  const metadata = {
    reference, order_type: type, items: summary, collection: home ? `Home visit (${where}${listed ? '' : ', outside listed area: confirm nurse'})` : 'Collection centre',
    first_name: p.firstName, last_name: p.lastName, dob: p.dob, sex: p.sex, phone: p.phone,
    address: p.address, suburb: p.suburb, state: p.state, postcode: p.postcode,
    preferred_date: str(body.preferredDate, 10), preferred_time: str(body.preferredTime, 40), notes: str(body.notes, 480)
  };
  // Channel or ad the visitor arrived from (campaign tags only)
  if (str(body.src, 180)) metadata.source = str(body.src, 180);
  // What to print on the pathology request form (Stripe metadata values are limited to 500 characters)
  if (type === 'panel') metadata.panel = str(body.panel, 80);
  if (addExtra) metadata.extra = addExtra;
  if (offerNote) metadata.offer = offerNote;
  if (addTo) metadata.addto = addTo;
  // Ticked the optional email box at checkout. Without it, no marketing email is ever sent.
  const emailOk = body.marketing === true;
  if (emailOk) metadata.marketing = 'yes';
  const textMobile = body.texts === true ? auMobile(p.phone) : null; // ticked the separate box for texts
  if (textMobile) metadata.marketing_texts = 'yes';
  if (type === 'builder') {
    const slugs = Object.keys(PRICES.addons).filter((s) => items.some((i) => i.name === PRICES.addons[s].title));
    let chunk = '', n = 1;
    for (const s of slugs) {
      if ((chunk + ',' + s).length > 480) { metadata[n === 1 ? 'tests' : `tests_${n}`] = chunk; chunk = ''; n++; }
      chunk = chunk ? chunk + ',' + s : s;
    }
    if (chunk) metadata[n === 1 ? 'tests' : `tests_${n}`] = chunk;
  }

  try {
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      // Unpaid sessions expire after an hour so the team is told promptly (checkout.session.expired)
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      customer_email: p.email,
      // An offer price is already applied, so no promotion code on top of it
      ...(offerNote ? {} : { allow_promotion_codes: true }),
      client_reference_id: reference,
      success_url: `${origin}/order-confirmed?ref=${encodeURIComponent(reference)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${type === 'panel' ? '/checkout?panel=' + encodeURIComponent(str(body.panel, 80)) + (home ? '&home=1' : '') + (offer === 'quiz' || offer === 'quiz10' ? '&offer=' + offer : '') : type === 'builder' ? '/tests#build' : '/book'}`,
      line_items: items.map((i) => ({ quantity: 1, price_data: { currency: 'aud', unit_amount: cents(i.price), product_data: { name: i.name, ...(i.description ? { description: i.description } : {}) } } })),
      metadata,
      payment_intent_data: { description: `Express Pathology ${reference}`, metadata: { reference, order_type: type } }
    });
    if (emailOk && klaviyoReady()) {
      // Reopens this order from an email. The email platform is not told what is in it.
      const h = home ? '&home=1' : '';
      const path = type === 'panel' ? `/checkout?panel=${encodeURIComponent(str(body.panel, 80))}${h}${offer === 'quiz' || offer === 'quiz10' ? '&offer=' + offer : ''}`
        : type === 'builder' ? `/checkout?add=${Object.keys(PRICES.addons).filter((x) => Array.isArray(body.tests) && body.tests.includes(x)).join(',')}${h}${addTo ? '&addto=' + addTo : ''}` : '/tests';
      const site = (process.env.SITE_URL || 'https://expresspathology.com.au').replace(/\/$/, '');
      const r = await Promise.allSettled([
        klaviyoSubscribe(p.email, 'Website checkout'),
        klaviyoEvent('Started Checkout', { email: p.email, firstName: p.firstName }, { reference, resume_url: resumeUrl(site, path) }, undefined, 'start-' + reference)
      ]);
      r.filter((x) => x.status === 'rejected').forEach((x) => console.error('klaviyo checkout failed:', x.reason && x.reason.message));
    }
    if (textMobile) await klaviyoTexts(p.email, textMobile, 'Website checkout', WORDING).catch((e) => console.error('klaviyo texts failed:', e.message));
    return res.status(200).json({ url: session.url, reference });
  } catch (e) {
    console.error('checkout failed:', e.message);
    if (e.code === 'not_configured') return res.status(503).json({ error: 'Online payment is being set up. Please call us on 02 9545 2940 to order.' });
    return res.status(502).json({ error: 'We could not start checkout', detail: String(e.message || 'stripe').replace(/sk_[A-Za-z0-9_]+/g, '').slice(0, 120) });
  }
}
