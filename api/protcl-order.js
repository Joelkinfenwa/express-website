// Orders from the PROTCL Health page (expresspathology.com.au/protcl).
// The patient pays by card (panel price plus the home visit fee when chosen) through a Stripe
// Checkout Session, and the webhook (order_type protcl_order) fulfils the order once it is paid.
// `startsAt` is a live nurse time from Doorstep. It is checked again here, then booked by the webhook.
// Without one, a home visit carries a preferred date and time for the team to confirm by phone.
// On any host other than the live site (Vercel previews) no Stripe session is created: the order is
// validated and sent to the confirmation screen, so the flow can be walked through without paying.
import { stripe } from '../lib/stripe.js';
import { PROTCL } from '../lib/protcl.mjs';
import { visitsOn, visitTimes, visitTime } from '../lib/protcl-visits.js';
import { toE164Mobile } from '../lib/doorstep.js';

const LIVE_HOST = /^(www\.)?expresspathology\.com\.au$/;
const ALLOWED_ORIGIN = /^https:\/\/(www\.)?expresspathology\.com\.au$/;
const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'];
const str = (v, max = 160) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  const panelKey = str(body.panel, 12);
  const panel = Object.hasOwn(PROTCL.panels, panelKey) ? PROTCL.panels[panelKey] : null;
  if (!panel) return res.status(400).json({ error: 'Please select a panel.' });
  const home = str(body.collection, 10) === 'home';

  const p = {
    firstName: str(body.firstName, 60), lastName: str(body.lastName, 60), email: str(body.email, 160).toLowerCase(),
    phone: str(body.phone, 30), dob: str(body.dob, 10), sex: str(body.sex, 10),
    address: str(body.address, 160), suburb: str(body.suburb, 80), state: str(body.state, 3).toUpperCase(), postcode: str(body.postcode, 4)
  };
  if (!p.firstName || !p.lastName) return res.status(400).json({ error: 'Please enter your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (p.phone.replace(/\D/g, '').length < 8) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dob)) return res.status(400).json({ error: 'Please enter your date of birth.' });
  if (!['Male', 'Female'].includes(p.sex)) return res.status(400).json({ error: 'Please select sex.' });
  if (panel.sex && panel.sex !== p.sex) return res.status(400).json({ error: 'Please select a panel that matches your sex.' });
  if (!p.address) return res.status(400).json({ error: 'Please enter your street address.' });
  if (!p.suburb) return res.status(400).json({ error: 'Please enter your suburb.' });
  if (!STATES.includes(p.state)) return res.status(400).json({ error: 'Please select your state.' });
  if (!/^\d{4}$/.test(p.postcode)) return res.status(400).json({ error: 'Please enter a 4-digit postcode.' });

  const startsAt = home ? str(body.startsAt, 40) : '';
  let visit = null;
  if (startsAt) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(startsAt)) return res.status(400).json({ error: 'Please choose a visit time.' });
    if (!toE164Mobile(p.phone)) return res.status(400).json({ error: 'Please enter an Australian mobile number, so your nurse can reach you.' });
    try {
      const now = visitsOn() ? await visitTimes(p.postcode) : { slots: [] };
      if (!now.slots.some((s) => +new Date(s) === +new Date(startsAt))) return res.status(409).json({ code: 'TIME_GONE', error: 'That time has just been taken. Please choose another.' });
    } catch (e) {
      console.error('protcl time check failed:', e.message);
      return res.status(502).json({ code: 'TIMES_DOWN', error: 'We could not check that time. Please try again, or call us on 02 9545 2940.' });
    }
    visit = visitTime(startsAt, p.postcode);
  }

  const reference = 'PT-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  const back = `/protcl?done=1&ref=${encodeURIComponent(reference)}${home ? '&home=1' : ''}${visit ? '&time=1' : ''}`;
  if (process.env.VERCEL_ENV !== 'production' && !LIVE_HOST.test(String(req.headers.host || ''))) return res.status(200).json({ url: `${back}&preview=1`, reference, preview: true });

  const origin = ALLOWED_ORIGIN.test(String(req.headers.origin || '')) ? req.headers.origin : 'https://expresspathology.com.au';
  const items = [{ quantity: 1, price_data: { currency: 'aud', unit_amount: panel.p * 100, product_data: { name: `${panel.n} — PROTCL Health`, description: 'Private blood test. Results go to PROTCL Health.' } } }];
  if (home) items.push({ quantity: 1, price_data: { currency: 'aud', unit_amount: PROTCL.homeFee * 100, product_data: { name: 'At-home nurse visit', description: visit ? `A qualified nurse collects at your home or workplace on ${visit.text}.` : 'A qualified nurse collects at your home or workplace. Exact time confirmed within 4 hours.' } } });

  try {
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      // A chosen time isn't held while the patient pays, so that checkout closes sooner (Stripe's minimum is 30 minutes)
      expires_at: Math.floor(Date.now() / 1000) + (visit ? 1860 : 3600),
      customer_email: p.email,
      client_reference_id: reference,
      success_url: `${origin}${back}`,
      cancel_url: `${origin}/protcl`,
      line_items: items,
      metadata: {
        order_type: 'protcl_order', reference, panel: panelKey,
        collection: home ? 'home' : 'clinic',
        preferred_date: visit ? visit.date : str(body.preferredDate, 10), preferred_time: visit ? visit.time : str(body.preferredTime, 20),
        ...(visit ? { starts_at: startsAt } : {}),
        first_name: p.firstName, last_name: p.lastName, phone: p.phone, dob: p.dob, sex: p.sex,
        address: p.address, suburb: p.suburb, state: p.state, postcode: p.postcode
      },
      payment_intent_data: { description: `Express Pathology — PROTCL Health ${panel.n} ${reference}`, metadata: { reference, order_type: 'protcl_order' } }
    });
    return res.status(200).json({ url: session.url, reference });
  } catch (e) {
    console.error('protcl checkout failed:', e.message);
    if (e.code === 'not_configured') return res.status(503).json({ error: 'Online payment is being set up. Please call us on 02 9545 2940.' });
    return res.status(502).json({ error: 'We could not start checkout. Please call us on 02 9545 2940.' });
  }
}
