// Hydralyfe / LyfeHub partner ordering API — payment on the spot.
// LyfeHub (and the clinics on it) order Express pathology programmatically. Every order is
// paid by card before it processes: the API returns an Express Stripe Checkout link, LyfeHub
// sends the patient there, and on payment the webhook (order_type hydralyfe_api_order) issues
// the request form, emails the ops inbox and the patient (no pricing shown), and records the
// order so it appears in /admin and the Hydralyfe portal.
//
//   Auth    All requests:  X-API-Key: <key>
//           HYDRALYFE_API_KEY = live key · HYDRALYFE_TEST_API_KEY = sandbox (validates,
//           renders the form, but creates no checkout, sends nothing, records nothing)
//   GET  /api/hydralyfe-api                   → panel + individual-test catalogue with prices
//   POST /api/hydralyfe-api {action:"quote"}  → price a panel / test list + collection choice
//   POST /api/hydralyfe-api {action:"order"}  → create the order, returns payment_url
import { createHash, timingSafeEqual } from 'node:crypto';
import { requestFormPdf } from '../lib/request-form.js';
import { stripe } from '../lib/stripe.js';
import { HYDRALYFE, TESTS } from '../lib/hydralyfe.mjs';

const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'];
const str = (v, max = 160) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const sha = (s) => createHash('sha256').update(String(s)).digest();

const catalogue = () => ({
  clinic: HYDRALYFE.clinic,
  currency: 'aud',
  payment: 'Every order is paid by card at checkout via the payment_url returned on order creation. The order processes the moment payment completes.',
  home_visit_fee: HYDRALYFE.homeFee,
  test_order_base_fee: HYDRALYFE.testBaseFee,
  test_order_base_fee_note: 'Applied once per order when individual tests are ordered without a panel. Not charged when tests are added to a panel.',
  panels: Object.entries(HYDRALYFE.panels).map(([code, p]) => ({
    code, name: p.n, price: p.p, gst_included: true, fasting: !!p.fasting, markers: p.lines
  })),
  tests: Object.entries(TESTS).map(([code, t]) => ({ code, name: t.n, price: t.p, gst_included: true })),
  tests_note: Object.keys(TESTS).length ? 'Individual tests may be ordered on their own or alongside a panel — for doctor-directed rechecks of specific markers.' : 'The individual-test catalogue (order specific markers on their own, for rechecks) is being added with per-test pricing.'
});

export default async function handler(req, res) {
  // --- auth (live key, or the sandbox key) ---
  const key = process.env.HYDRALYFE_API_KEY, testKey = process.env.HYDRALYFE_TEST_API_KEY;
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

  // A request carries a panel code, individual test codes, or both.
  const panelKey = str(body.panel, 20);
  const panel = panelKey ? HYDRALYFE.panels[panelKey] : null;
  if (panelKey && !panel) return res.status(400).json({ error: 'Unknown panel code. GET this endpoint for the catalogue.', panels: Object.keys(HYDRALYFE.panels) });
  const testCodes = [...new Set((Array.isArray(body.tests) ? body.tests : []).map((t) => str(t, 20)))].slice(0, 40);
  const badCode = testCodes.find((c) => !TESTS[c]);
  if (badCode !== undefined) {
    return res.status(400).json(Object.keys(TESTS).length
      ? { error: `Unknown test code "${badCode}". GET this endpoint for the test catalogue.` }
      : { error: 'The individual-test catalogue is being added with per-test pricing — order a panel for now.' });
  }
  const tests = testCodes.map((c) => ({ code: c, ...TESTS[c] }));
  if (!panel && !tests.length) return res.status(400).json({ error: 'Provide a panel code, test codes, or both.' });
  const home = ['home', 'mobile'].includes(str(body.collection, 10));
  // Individual-test orders with no panel carry the per-order base fee (mirrors iMedical's
  // build-your-own base fee, which is likewise removed when combined with a panel).
  const baseFee = !panel && tests.length ? HYDRALYFE.testBaseFee : 0;
  const total = (panel ? panel.p : 0) + tests.reduce((a, t) => a + t.p, 0) + baseFee + (home ? HYDRALYFE.homeFee : 0);

  if (action === 'quote') {
    return res.status(200).json({
      panel: panel ? { code: panelKey, name: panel.n, price: panel.p } : null,
      tests: tests.length ? tests.map((t) => ({ code: t.code, name: t.n, price: t.p })) : undefined,
      collection: home ? 'home' : 'centre',
      home_visit_fee: home ? HYDRALYFE.homeFee : 0,
      base_fee: baseFee || undefined,
      total, currency: 'aud', gst_included: true,
      payment: 'Paid by card at checkout — the order call returns a payment_url.'
    });
  }
  if (action !== 'order') return res.status(400).json({ error: 'action must be "quote" or "order".' });

  // --- patient ---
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

  const clinicRef = str(body.clinic_reference, 60);
  const clinicName = str(body.clinic_name, 120);
  const doctor = str(body.doctor, 120);
  const fasting = panel ? !!panel.fasting : str(body.fasting, 5) === 'true' || body.fasting === true;
  const reference = (isTest ? 'TEST-HYD-' : 'HYD-') + Math.random().toString(36).slice(2, 7).toUpperCase();
  const itemsLabel = panel ? panel.n : 'Individual tests';

  // --- sandbox: full validation + a real request form render, no checkout, nothing sent ---
  if (isTest) {
    let formOk = false, formError = '';
    try {
      const items = [];
      if (panel) items.push({ title: `${panel.n} — Hydralyfe`, lines: panel.lines });
      if (tests.length) items.push({ title: 'Individual tests — Hydralyfe (via LyfeHub)', lines: tests.map((t) => t.n) });
      await requestFormPdf({ reference, patient: p, items, fasting });
      formOk = true;
    } catch (e) { formError = e.message; }
    return res.status(201).json({
      test: true, reference, status: 'awaiting_payment_simulated',
      note: 'Sandbox order — validated and request form rendered, but no checkout was created and nothing was sent.',
      panel: panel ? { code: panelKey, name: panel.n, price: panel.p } : null,
      tests: tests.length ? tests.map((t) => ({ code: t.code, name: t.n, price: t.p })) : undefined,
      doctor: doctor || undefined, clinic_name: clinicName || undefined, clinic_reference: clinicRef || undefined,
      collection: home ? 'home' : 'centre', total, currency: 'aud',
      payment_url: null, form_generated: formOk, form_error: formError || undefined
    });
  }

  // --- live: Stripe Checkout; the webhook fulfils on payment ---
  const items = [];
  if (panel) items.push({ quantity: 1, price_data: { currency: 'aud', unit_amount: panel.p * 100, product_data: { name: `${panel.n} — Hydralyfe blood panel`, description: `${panel.lines.length} tests, GST included` } } });
  for (const t of tests) items.push({ quantity: 1, price_data: { currency: 'aud', unit_amount: t.p * 100, product_data: { name: `${t.n} — Hydralyfe`, description: 'Individual test, GST included' } } });
  if (baseFee) items.push({ quantity: 1, price_data: { currency: 'aud', unit_amount: baseFee * 100, product_data: { name: 'Pathology request fee', description: 'Per-order fee on individual-test orders. Not charged when ordered with a panel.' } } });
  if (home) items.push({ quantity: 1, price_data: { currency: 'aud', unit_amount: HYDRALYFE.homeFee * 100, product_data: { name: 'At-home nurse visit', description: 'A qualified nurse collects at your home or workplace. Exact time confirmed within 4 hours.' } } });

  try {
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      expires_at: Math.floor(Date.now() / 1000) + 24 * 3600,
      customer_email: p.email,
      client_reference_id: reference,
      success_url: `https://expresspathology.com.au/hydralyfe?paid=1&ref=${encodeURIComponent(reference)}${home ? '&home=1' : ''}`,
      cancel_url: 'https://expresspathology.com.au/hydralyfe',
      line_items: items,
      metadata: {
        order_type: 'hydralyfe_api_order', reference, panel: panelKey || '',
        tests: testCodes.join(',').slice(0, 480),
        doctor: doctor.slice(0, 120), clinic_name: clinicName.slice(0, 120), clinic_ref: clinicRef,
        collection: home ? 'home' : 'clinic', fasting: fasting ? '1' : '',
        preferred_date: str(body.preferred_date, 10), preferred_time: str(body.preferred_time, 20),
        first_name: p.firstName, last_name: p.lastName, phone: p.phone, dob: p.dob, sex: p.sex,
        address: p.address, suburb: p.suburb, state: p.state, postcode: p.postcode
      },
      payment_intent_data: { description: `Express Pathology — Hydralyfe ${itemsLabel} ${reference} (LyfeHub)`, metadata: { reference, order_type: 'hydralyfe_api_order' } }
    });
    return res.status(201).json({
      reference, status: 'awaiting_payment',
      payment_url: session.url, payment_expires_in_hours: 24,
      panel: panel ? { code: panelKey, name: panel.n, price: panel.p } : null,
      tests: tests.length ? tests.map((t) => ({ code: t.code, name: t.n, price: t.p })) : undefined,
      doctor: doctor || undefined, clinic_name: clinicName || undefined, clinic_reference: clinicRef || undefined,
      collection: home ? 'home' : 'centre', base_fee: baseFee || undefined, total, currency: 'aud', gst_included: true,
      next: 'Send the patient to payment_url. On payment the order processes: request form issued and emailed to the patient, collection actioned, status events pushed.'
    });
  } catch (e) {
    console.error('hydralyfe api checkout failed:', e.message);
    if (e.code === 'not_configured') return res.status(503).json({ error: 'Online payment is being set up. Contact express@expresspathology.com.au.' });
    return res.status(502).json({ error: 'Checkout could not be created. Contact express@expresspathology.com.au or 02 9545 2940.' });
  }
}
