// Saint Haven partner ordering API — members order from the Saint Haven app.
// Every order is paid by card before it processes: the API returns an Express Stripe Checkout
// link, the app presents it to the member, and on payment the webhook (order_type
// sainthaven_api_order) issues the request form, emails the ops inbox and the member, and
// records the order so it appears in /admin and the Saint Haven dashboard.
//
//   Auth    All requests:  X-API-Key: <key>
//           SAINTHAVEN_API_KEY = live key · SAINTHAVEN_TEST_API_KEY = sandbox (validates and
//           renders the form, but creates no checkout, sends nothing, records nothing)
//   GET  /api/sainthaven-api                   → panel, price, markers
//   POST /api/sainthaven-api {action:"quote"}  → price the panel + collection choice
//   POST /api/sainthaven-api {action:"order"}  → create the order, returns payment_url
import { createHash, timingSafeEqual } from 'node:crypto';
import { requestFormPdf } from '../lib/request-form.js';
import { stripe } from '../lib/stripe.js';
import { SAINTHAVEN } from '../lib/sainthaven.mjs';

const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'];
const str = (v, max = 160) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const sha = (s) => createHash('sha256').update(String(s)).digest();

const catalogue = () => ({
  clinic: SAINTHAVEN.clinic,
  currency: 'aud',
  payment: 'Every order is paid by card at checkout via the payment_url returned on order creation. The order processes the moment payment completes.',
  home_visit_fee: SAINTHAVEN.homeFee,
  panels: Object.entries(SAINTHAVEN.panels).map(([code, p]) => ({
    code, name: p.n, price: p.p, gst_included: true, fasting: !!p.fasting, markers: p.lines
  }))
});

export default async function handler(req, res) {
  const key = process.env.SAINTHAVEN_API_KEY, testKey = process.env.SAINTHAVEN_TEST_API_KEY;
  if (!key && !testKey) return res.status(503).json({ error: 'API access is being set up. Contact express@expresspathology.com.au.' });
  const given = str(req.headers['x-api-key'], 200);
  const isTest = !!(testKey && given && timingSafeEqual(sha(given), sha(testKey)));
  if (!isTest && !(key && given && timingSafeEqual(sha(given), sha(key)))) return res.status(401).json({ error: 'Invalid API key.' });

  if (req.method === 'GET') return res.status(200).json(catalogue());
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ error: 'Method not allowed' }); }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const action = str(body.action, 10);

  const panelKey = str(body.panel, 20) || 'sainthaven';
  const panel = SAINTHAVEN.panels[panelKey];
  if (!panel) return res.status(400).json({ error: 'Unknown panel code. GET this endpoint for the catalogue.', panels: Object.keys(SAINTHAVEN.panels) });
  const home = ['home', 'mobile'].includes(str(body.collection, 10));
  const total = panel.p + (home ? SAINTHAVEN.homeFee : 0);

  if (action === 'quote') {
    return res.status(200).json({
      panel: { code: panelKey, name: panel.n, price: panel.p },
      collection: home ? 'home' : 'centre',
      home_visit_fee: home ? SAINTHAVEN.homeFee : 0,
      total, currency: 'aud', gst_included: true,
      payment: 'Paid by card at checkout — the order call returns a payment_url.'
    });
  }
  if (action !== 'order') return res.status(400).json({ error: 'action must be "quote" or "order".' });

  const pb = body.patient || {};
  const p = {
    firstName: str(pb.first_name, 60), lastName: str(pb.last_name, 60), email: str(pb.email, 160).toLowerCase(),
    phone: str(pb.phone, 30), dob: str(pb.dob, 10), sex: str(pb.sex, 10),
    address: str(pb.address, 160), suburb: str(pb.suburb, 80), state: str(pb.state, 3).toUpperCase(), postcode: str(pb.postcode, 4)
  };
  if (p.sex) p.sex = p.sex[0].toUpperCase() + p.sex.slice(1).toLowerCase();
  if (!p.firstName || !p.lastName) return res.status(400).json({ error: 'patient.first_name and patient.last_name are required.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) return res.status(400).json({ error: 'patient.email must be a valid email address.' });
  if (p.phone.replace(/\D/g, '').length < 8) return res.status(400).json({ error: 'patient.phone must be a valid phone number.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dob)) return res.status(400).json({ error: 'patient.dob must be YYYY-MM-DD.' });
  if (!['Male', 'Female'].includes(p.sex)) return res.status(400).json({ error: 'patient.sex must be "Male" or "Female".' });
  if (!p.address || !p.suburb) return res.status(400).json({ error: 'patient.address and patient.suburb are required.' });
  if (!STATES.includes(p.state)) return res.status(400).json({ error: 'patient.state must be one of ' + STATES.join(', ') + '.' });
  if (!/^\d{4}$/.test(p.postcode)) return res.status(400).json({ error: 'patient.postcode must be 4 digits.' });

  const memberRef = str(body.member_reference, 60);
  const reference = (isTest ? 'TEST-SH-' : 'SH-') + Math.random().toString(36).slice(2, 7).toUpperCase();
  // The app may supply its own return URLs (deep links back into the member experience)
  const okUrl = (u) => /^https:\/\/[^\s]+$/.test(u) ? u : '';
  const successUrl = okUrl(str(body.success_url, 300)) || 'https://expresspathology.com.au';
  const cancelUrl = okUrl(str(body.cancel_url, 300)) || 'https://expresspathology.com.au';

  if (isTest) {
    let formOk = false, formError = '';
    try {
      await requestFormPdf({ reference, patient: p, items: [{ title: `${panel.n} — Saint Haven`, lines: panel.lines }], fasting: !!panel.fasting });
      formOk = true;
    } catch (e) { formError = e.message; }
    return res.status(201).json({
      test: true, reference, status: 'awaiting_payment_simulated',
      note: 'Sandbox order — validated and request form rendered, but no checkout was created and nothing was sent.',
      panel: { code: panelKey, name: panel.n, price: panel.p },
      member_reference: memberRef || undefined,
      collection: home ? 'home' : 'centre', total, currency: 'aud',
      payment_url: null, form_generated: formOk, form_error: formError || undefined
    });
  }

  const items = [{ quantity: 1, price_data: { currency: 'aud', unit_amount: panel.p * 100, product_data: { name: `${panel.n} — Saint Haven`, description: `${panel.lines.length} tests, GST included` } } }];
  if (home) items.push({ quantity: 1, price_data: { currency: 'aud', unit_amount: SAINTHAVEN.homeFee * 100, product_data: { name: 'In-home nurse visit', description: 'A qualified nurse collects at your home, workplace or club. Exact time confirmed within 4 hours.' } } });

  try {
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      expires_at: Math.floor(Date.now() / 1000) + 24 * 3600,
      customer_email: p.email,
      client_reference_id: reference,
      success_url: successUrl,
      cancel_url: cancelUrl,
      line_items: items,
      metadata: {
        order_type: 'sainthaven_api_order', reference, panel: panelKey,
        member_ref: memberRef,
        collection: home ? 'home' : 'clinic',
        preferred_date: str(body.preferred_date, 10), preferred_time: str(body.preferred_time, 20),
        first_name: p.firstName, last_name: p.lastName, phone: p.phone, dob: p.dob, sex: p.sex,
        address: p.address, suburb: p.suburb, state: p.state, postcode: p.postcode
      },
      payment_intent_data: { description: `Express Pathology — Saint Haven ${panel.n} ${reference}`, metadata: { reference, order_type: 'sainthaven_api_order' } }
    });
    return res.status(201).json({
      reference, status: 'awaiting_payment',
      payment_url: session.url, payment_expires_in_hours: 24,
      panel: { code: panelKey, name: panel.n, price: panel.p },
      member_reference: memberRef || undefined,
      collection: home ? 'home' : 'centre', total, currency: 'aud', gst_included: true,
      next: 'Present payment_url to the member. On payment the order processes: request form issued and emailed, collection actioned, status events pushed.'
    });
  } catch (e) {
    console.error('sainthaven checkout failed:', e.message);
    if (e.code === 'not_configured') return res.status(503).json({ error: 'Online payment is being set up. Contact express@expresspathology.com.au.' });
    return res.status(502).json({ error: 'Checkout could not be created. Contact express@expresspathology.com.au or 02 9545 2940.' });
  }
}
