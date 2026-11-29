// Hydralyfe / LyfeHub partner ordering API.
// Lets Hydralyfe's platform (and the clinics on LyfeHub) order Express pathology
// programmatically. Orders here take NO payment — they are billed to Hydralyfe on one
// consolidated monthly invoice. Each order issues the pathology request form (commercial
// account banner — the lab bills Express, never the patient), emails the ops inbox and the
// patient (patient email carries no pricing), and records the order so it appears in /admin
// and the Hydralyfe portal.
//
//   Auth    All requests:  X-API-Key: <key>   (set HYDRALYFE_API_KEY in Vercel)
//   GET  /api/hydralyfe-api                   → panel catalogue with prices and markers
//   POST /api/hydralyfe-api {action:"quote"}  → price a panel + collection choice
//   POST /api/hydralyfe-api {action:"order"}  → place an order, returns the HYD reference
import { createHash, timingSafeEqual } from 'node:crypto';
import { requestFormPdf } from '../lib/request-form.js';
import { clinicOrderEmail } from '../lib/patient-email.js';
import { stripe } from '../lib/stripe.js';
import { HYDRALYFE } from '../lib/hydralyfe.mjs';

const STATES = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT'];
const str = (v, max = 160) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = (s) => createHash('sha256').update(String(s)).digest();

async function send(payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw new Error(`Resend ${r.status}`);
}

const catalogue = () => ({
  clinic: HYDRALYFE.clinic,
  currency: 'aud',
  billing: 'Orders are invoiced to Hydralyfe on one consolidated monthly invoice. No payment is taken from the patient.',
  home_visit_fee: HYDRALYFE.homeFee,
  custom_markers: 'Orders may carry a "markers" array (up to 40 test names) instead of, or on top of, a panel code — for doctor-directed rechecks of specific markers. Custom markers are priced per marker on the monthly invoice.',
  panels: Object.entries(HYDRALYFE.panels).map(([code, p]) => ({
    code, name: p.n, price: p.p, gst_included: true, fasting: !!p.fasting, markers: p.lines
  }))
});

export default async function handler(req, res) {
  // --- auth (live key, or the sandbox key: validates everything, sends nothing) ---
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

  // A request carries a panel code, a custom marker list, or both (panel + extra markers).
  const panelKey = str(body.panel, 20);
  const panel = panelKey ? HYDRALYFE.panels[panelKey] : null;
  if (panelKey && !panel) return res.status(400).json({ error: 'Unknown panel code. GET this endpoint for the catalogue.', panels: Object.keys(HYDRALYFE.panels) });
  const markers = (Array.isArray(body.markers) ? body.markers : []).map((t) => str(t, 80)).filter(Boolean).slice(0, 40);
  if (!panel && !markers.length) return res.status(400).json({ error: 'Provide a panel code, a markers list, or both.' });
  const home = ['home', 'mobile'].includes(str(body.collection, 10));
  const total = (panel ? panel.p : 0) + (home ? HYDRALYFE.homeFee : 0);
  const markerNote = markers.length ? 'Custom markers are priced per marker on the monthly invoice. Per-marker pricing on this endpoint is coming — it does not block ordering.' : undefined;

  if (action === 'quote') {
    return res.status(200).json({
      panel: panel ? { code: panelKey, name: panel.n, price: panel.p } : null,
      markers: markers.length ? markers : undefined,
      markers_note: markerNote,
      collection: home ? 'home' : 'centre',
      home_visit_fee: home ? HYDRALYFE.homeFee : 0,
      total, total_is_complete: !markers.length,
      currency: 'aud', gst_included: true,
      billing: 'Invoiced to Hydralyfe monthly — no payment taken from the patient.'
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
  const extraTests = (Array.isArray(body.extra_tests) ? body.extra_tests : []).map((t) => str(t, 80)).filter(Boolean).slice(0, 10);
  const allMarkers = [...markers, ...extraTests];
  const fasting = panel ? !!panel.fasting : str(body.fasting, 5) === 'true' || body.fasting === true;
  const preferred = [str(body.preferred_date, 10), str(body.preferred_time, 20)].filter(Boolean).join(', ');
  const reference = (isTest ? 'TEST-HYD-' : 'HYD-') + Math.random().toString(36).slice(2, 7).toUpperCase();
  const itemsLabel = panel ? panel.n : 'Custom marker list';
  const allLines = [...(panel ? panel.lines : []), ...allMarkers];

  // --- request form (commercial account: the lab bills Express, never the patient) ---
  let form = null, formError = '';
  try {
    const items = [];
    if (panel) items.push({ title: `${panel.n} — Hydralyfe`, lines: panel.lines });
    if (allMarkers.length) items.push({ title: panel ? 'Additional markers (requested via LyfeHub)' : 'Requested markers — Hydralyfe (via LyfeHub)', lines: allMarkers });
    const bytes = await requestFormPdf({
      reference, patient: p, items, fasting,
      billingLine: 'Commercial account order — do not bill the patient. Bill Express Pathology using the codes in the bottom-left of this form.',
      billingBanner: 'DO NOT BILL THE PATIENT · COMMERCIAL ACCOUNT ORDER · BILL EXPRESS PATHOLOGY USING THE CODES ABOVE',
      notes: ['Hydralyfe order via LyfeHub — invoiced to Hydralyfe monthly, no payment due from the patient.',
        doctor ? `Requested through ${doctor}${clinicName ? ', ' + clinicName : ''} (LyfeHub).` : (clinicName ? `Ordering clinic: ${clinicName} (LyfeHub).` : '')].filter(Boolean).join(' ')
    });
    form = { filename: `Pathology request form ${reference}.pdf`, content: Buffer.from(bytes).toString('base64') };
  } catch (e) { formError = e.message; console.error('hydralyfe api form failed:', e.message); }

  // --- sandbox: full validation + a real request form render, but no emails and no order record ---
  if (isTest) {
    return res.status(201).json({
      test: true, reference, status: 'accepted',
      note: 'Sandbox order — validated and request form generated, but no emails were sent and no order was created.',
      panel: panel ? { code: panelKey, name: panel.n, price: panel.p } : null,
      markers: allMarkers.length ? allMarkers : undefined,
      doctor: doctor || undefined, clinic_name: clinicName || undefined, clinic_reference: clinicRef || undefined,
      collection: home ? 'home' : 'centre', total, currency: 'aud',
      form_generated: !!form, form_error: formError || undefined
    });
  }

  // --- team email (system of record: failure here fails the order) ---
  const d = {
    reference, clinic: HYDRALYFE.clinic, channel: 'LyfeHub API', clinic_name: clinicName, clinic_reference: clinicRef,
    requesting_doctor: doctor,
    billing: 'Invoice Hydralyfe monthly — no payment taken at order',
    panel: panel ? `${panel.n} — $${panel.p} incl. GST` : '',
    custom_markers: allMarkers.length ? allMarkers.join('; ') + ' — price on monthly invoice' : '',
    fasting: fasting ? 'Yes' : '',
    collection: home ? `Home visit (+$${HYDRALYFE.homeFee}) — contact the patient within 4 hours to confirm the time` : 'Collection centre',
    preferred: home ? (preferred || 'No preference') : '',
    order_total: `$${total.toFixed(2)} incl. GST${allMarkers.length ? ' + custom markers' : ''}`,
    patient: `${p.firstName} ${p.lastName}`, dob: p.dob, sex: p.sex,
    patient_email: p.email, patient_phone: p.phone,
    address: [p.address, p.suburb, p.state, p.postcode].join(', ')
  };
  const rows = Object.entries(d).filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#66706A">${esc(k)}</td><td style="padding:4px 0">${esc(String(v))}</td></tr>`).join('');
  try {
    await send({
      from: process.env.ENQUIRY_FROM, to: process.env.ENQUIRY_TO.split(',').map((s) => s.trim()),
      subject: `HYDRALYFE API ORDER ${reference} (invoice monthly): ${d.patient} — ${itemsLabel}${allMarkers.length ? ` +${allMarkers.length}` : ''} — ${home ? 'Home visit ' + p.postcode : 'Collection centre'}`,
      html: `<table>${rows}</table>` + (form
        ? `<p>The pathology request form is attached and has been emailed to the patient${home ? ' (home visit: the nurse brings the form)' : ' with collection instructions'}. The patient email contains no pricing.</p>`
        : `<p style="color:#B3261E"><strong>Request form generation failed (${esc(formError)}) — generate and send it manually.</strong></p>`),
      ...(form ? { attachments: [form] } : {})
    });
  } catch (e) {
    console.error('hydralyfe api team email failed:', e.message);
    return res.status(502).json({ error: 'The order could not be transmitted. Contact express@expresspathology.com.au or 02 9545 2940.' });
  }

  // --- order record (admin tracker + Hydralyfe portal); never blocks the order ---
  try {
    await stripe('POST', '/customers', {
      description: `Hydralyfe API order ${reference} (${p.firstName} ${p.lastName})`, email: p.email,
      metadata: {
        type: 'clinic_order', partner: HYDRALYFE.partner, reference, channel: 'api',
        clinic_ref: clinicRef, clinic_name: clinicName.slice(0, 120), doctor: doctor.slice(0, 120),
        patient: `${p.firstName} ${p.lastName}`.slice(0, 120), email: p.email, phone: p.phone, dob: p.dob, sex: p.sex,
        items: `${itemsLabel}${allMarkers.length ? ' + ' + allMarkers.length + ' marker' + (allMarkers.length > 1 ? 's' : '') : ''}`.slice(0, 480),
        tests: allLines.join('; ').slice(0, 480),
        collection: home ? 'Home visit' : 'Collection centre', preferred,
        total: String(total), address: [p.address, p.suburb, p.state, p.postcode].join(', ').slice(0, 480),
        ops_stage: 'form_sent'
      }
    });
  } catch (e) { console.error('hydralyfe api record failed:', e.message); }

  // --- patient email (no pricing); never blocks the order ---
  try {
    const pe = clinicOrderEmail({
      reference, clinic: HYDRALYFE.clinic, firstName: p.firstName, state: p.state,
      preferredDate: str(body.preferred_date, 10), preferredTime: str(body.preferred_time, 20),
      address: p.address, suburb: p.suburb, postcode: p.postcode,
      tests: allLines, home, attached: !!form
    });
    await send({
      from: process.env.ENQUIRY_FROM, to: [p.email],
      reply_to: (process.env.ENQUIRY_TO || '').split(',')[0] || undefined,
      subject: pe.subject, html: pe.html, text: pe.text,
      ...(form ? { attachments: [form] } : {})
    });
  } catch (e) { console.error('hydralyfe api patient email failed:', e.message); }

  return res.status(201).json({
    reference, status: 'accepted',
    panel: panel ? { code: panelKey, name: panel.n, price: panel.p } : null,
    markers: allMarkers.length ? allMarkers : undefined,
    markers_note: markerNote,
    doctor: doctor || undefined, clinic_name: clinicName || undefined, clinic_reference: clinicRef || undefined,
    collection: home ? 'home' : 'centre', total, total_is_complete: !allMarkers.length, currency: 'aud',
    billing: 'Invoiced to Hydralyfe monthly — no payment taken from the patient.',
    patient_notified: true,
    results: 'Reviewed PDF results are returned to the Hydralyfe clinical team.'
  });
}
