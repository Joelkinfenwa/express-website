import { createLead } from '../lib/leads.js';
import TESTS from '../lib/test-index.mjs';
import { stripe } from '../lib/stripe.js';
import { referralNumber } from '../lib/order-number.js';
import PRICES from '../lib/price-index.mjs';
import { klaviyoEvent, klaviyoSubscribe, klaviyoReady } from '../lib/klaviyo.js';
import { mint as mintNowOffer, NOW_OFF, NOW_MIN } from '../lib/now-offer.js';
// Vercel serverless function: receives home visit requests, partner enquiries and contact messages.
// Delivery: email via Resend (RESEND_API_KEY + ENQUIRY_TO + ENQUIRY_FROM), which carries uploaded
// request forms as attachments. HubSpot Forms (HUBSPOT_PORTAL_ID + HUBSPOT_FORM_ID) also logs leads when set.

const FIELDS = ['company', 'partner_code', 'partner', 'submitter', 'patient_name', 'patient_dob', 'patient_phone', 'address', 'state', 'collection', 'kind', 'page', 'name', 'email', 'phone', 'suburb', 'postcode', 'preferred_date', 'preferred_time', 'has_referral', 'reference', 'payment', 'session_id', 'recommendation', 'timing', 'offer', 'tests', 'organisation', 'organisation_type', 'monthly_volume', 'interest', 'topic', 'message'];
const MAX = 4000;

function clean(body) {
  const out = {};
  for (const k of FIELDS) {
    if (body[k] != null) out[k] = String(body[k]).slice(0, MAX).trim();
  }
  return out;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function toHubSpot(d) {
  const [first, ...rest] = (d.name || '').split(' ');
  const fields = [
    { name: 'email', value: d.email },
    { name: 'firstname', value: first || '' },
    { name: 'lastname', value: rest.join(' ') },
    { name: 'company', value: d.organisation || '' },
    { name: 'message', value: [d.message, d.organisation_type && `Type: ${d.organisation_type}`, d.monthly_volume && `Monthly orders: ${d.monthly_volume}`, d.interest && `Interested in: ${d.interest}`, d.topic && `Topic: ${d.topic}`, d.phone && `Phone: ${d.phone}`, d.suburb && `Suburb: ${d.suburb} ${d.postcode || ''}`, d.preferred_date && `Preferred: ${d.preferred_date} ${d.preferred_time || ''}`, d.has_referral && `Has referral: ${d.has_referral}`, d.reference && `Reference: ${d.reference}`, d.payment && `Payment: ${d.payment}`, `Form: ${d.kind}`].filter(Boolean).join('\n') }
  ];
  const url = `https://api.hsforms.com/submissions/v3/integration/submit/${process.env.HUBSPOT_PORTAL_ID}/${process.env.HUBSPOT_FORM_ID}`;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields, context: { pageUri: d.page || '' } }) });
  if (!r.ok) throw new Error(`HubSpot ${r.status}`);
}

const ATTACH_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/heic'];
function attachment(body) {
  const a = body && body.attachment;
  if (!a || !a.content) return null;
  const type = String(a.contentType || '');
  if (!ATTACH_TYPES.includes(type)) return { error: 'Please upload a PDF, JPG or PNG' };
  if (String(a.content).length > 4.2 * 1024 * 1024) return { error: 'File too large' };
  const name = String(a.fileName || 'request-form').replace(/[^\w.\- ]+/g, '_').slice(0, 100);
  return { filename: name, content: String(a.content) };
}

async function toEmail(d, att) {
  const subject = d.kind === 'referral' ? `Partner referral ${d.reference ? d.reference + ' ' : ''}(${d.company || d.partner}, invoice monthly): ${d.patient_name} (home visit)` : d.kind === 'partner' ? `Partner enquiry: ${d.organisation || d.name}` : d.kind === 'booking' ? 'Home visit request' + (d.reference ? ` ${d.reference}` : '') + ': ' + [d.suburb, d.postcode].filter(Boolean).join(' ') + (d.payment ? ` (${/Stripe|choose tests/i.test(d.payment) ? 'NOT PAID YET: sent to online payment, a separate paid-order email confirms payment' : 'payment to arrange'})` : '') : `Website enquiry: ${d.topic || 'General'}`;
  const rows = Object.entries(d).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#66706A">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v).replace(/\n/g, '<br>')}</td></tr>`).join('');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.ENQUIRY_FROM, to: process.env.ENQUIRY_TO.split(',').map((s) => s.trim()), ...(d.email ? { reply_to: d.email } : {}), subject, html: `<table>${rows}</table>${att ? '<p>Request form attached.</p>' : ''}`, ...(att ? { attachments: [att] } : {}) })
  });
  if (!r.ok) throw new Error(`Resend ${r.status}`);
}

// Test finder: send the patient their recommendation
async function toPatient(d, origin) {
  const quiz = d.offer === 'quiz';
  const recs = String(d.recommendation || '').split(',').map((h) => h.trim()).filter((h) => TESTS[h]).slice(0, 3)
    .map((h) => {
      // Quiz funnel: link straight to checkout with the offer; say so when the home visit is included
      const direct = quiz && PRICES.panels[h];
      const inc = direct && PRICES.quizHomeFrom && PRICES.homeVisit != null && TESTS[h].price >= PRICES.quizHomeFrom;
      return [TESTS[h].title, direct ? `/checkout?panel=${encodeURIComponent(h)}${d.collection === 'home' ? '&home=1' : ''}&offer=quiz` : `/tests/${h}`, '$' + TESTS[h].price, inc ? `Quiz offer: nurse home visit included (normally $${PRICES.homeVisit})` : '', direct ? 'Book this test' : 'View test'];
    });
  // A custom test built in the quiz (single tests plus the Build Your Own fee)
  const picks = [...new Set(String(d.tests || '').split(',').map((s) => s.trim()))].map((s) => [s, PRICES.addons[s]]).filter(([, a]) => a).slice(0, 30);
  const customTotal = picks.reduce((a, [, x]) => a + x.price, 0) + (PRICES.builderFee || 0);
  const custom = picks.length ? `<tr><td style="padding:18px 20px;border-top:1px solid #DCE0D8"><div style="font-size:12px;font-weight:700;color:#A4502E;text-transform:uppercase;letter-spacing:.06em">Your custom test</div><div style="font-size:20px;font-weight:700;margin:4px 0">${picks.map(([, a]) => escapeHtml(a.title)).join(', ')}</div><div style="color:#4B5650">$${customTotal} including the $${PRICES.builderFee || 0} build-your-own fee${d.collection === 'home' && PRICES.homeVisit != null ? `, plus $${PRICES.homeVisit} for the home visit` : ''} · doctor review included · no referral needed</div><a href="${origin}/checkout?add=${picks.map(([s]) => encodeURIComponent(s)).join(',')}${d.collection === 'home' ? '&home=1' : ''}" style="display:inline-block;margin-top:10px;padding:10px 18px;border-radius:999px;background:#17302A;color:#F7F4EF;border:1px solid #17302A;text-decoration:none;font-weight:700">Book this test</a></td></tr>` : '';
  if (!recs.length && !custom) return;
  const first = escapeHtml((d.name || '').split(' ')[0]);
  const row = ([title, path, price, note, cta], i) => `<tr><td style="padding:18px 20px;border-top:1px solid #DCE0D8"><div style="font-size:12px;font-weight:700;color:#A4502E;text-transform:uppercase;letter-spacing:.06em">${i === 0 ? 'Our recommendation' : 'Also consider'}</div><div style="font-size:20px;font-weight:700;margin:4px 0">${escapeHtml(title)}</div><div style="color:#4B5650">${escapeHtml(price)} · doctor review included · no referral needed</div>${note ? `<div style="margin-top:6px;font-weight:700;color:#17302A">${escapeHtml(note)}</div>` : ''}<a href="${origin}${path}" style="display:inline-block;margin-top:10px;padding:10px 18px;border-radius:999px;background:${i === 0 ? '#17302A' : '#FFFFFF'};color:${i === 0 ? '#F7F4EF' : '#1C2420'};border:1px solid #17302A;text-decoration:none;font-weight:700">${cta}</a></td></tr>`;
  const html = `<div style="background:#F7F4EF;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#1C2420"><table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:20px;border-collapse:separate;overflow:hidden"><tr><td style="padding:28px 20px 8px"><div style="font-size:20px;font-weight:700">express<span style="color:#F2A981">.</span> pathology</div><h1 style="font-size:26px;margin:20px 0 8px">Hi ${first || 'there'}, here is your ${custom ? 'custom' : 'recommended'} blood test</h1><p style="color:#4B5650;margin:0 0 12px">${custom ? 'Built from the choices you made in our quiz.' : 'Based on your answers to our test finder.'} Collect at one of 2,000+ partner centres, or add a home visit and a registered nurse comes to you.</p></td></tr>${custom}${recs.map(row).join('')}<tr><td style="padding:20px;border-top:1px solid #DCE0D8;font-size:13px;color:#5A645E">This suggestion is based on your answers and is not medical advice. If you have symptoms or a health concern, please speak with your doctor. Reply to this email if you have any questions.${quiz ? ` Quiz offer terms: ${origin}/quiz#offer-terms` : ''}</td></tr></table></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.ENQUIRY_FROM, to: [d.email], reply_to: process.env.ENQUIRY_TO.split(',')[0].trim(), subject: custom ? 'Your custom blood test from Express Pathology' : `Your recommended blood test: ${recs[0][0]}`, html })
  });
  if (!r.ok) throw new Error(`Resend patient ${r.status}`);
}

// Quiz leads who said they want to be tested as soon as possible get this email in place of the standard
// recommendation email, two minutes after the quiz: their test, how it works, and the questions people ask
// before booking. Returns false when there is nothing to recommend, so the caller can fall back.
async function toReadyNow(d, origin, nowTok) {
  const home = d.collection === 'home';
  const slugs = [...new Set(String(d.tests || '').split(',').map((x) => x.trim()))].filter((x) => PRICES.addons[x]).slice(0, 30);
  const h = String(d.recommendation || '').split(',').map((x) => x.trim()).find((x) => PRICES.panels[x]);
  let title, price, detail, path;
  if (slugs.length) {
    const names = slugs.map((x) => PRICES.addons[x].title);
    price = slugs.reduce((a, x) => a + PRICES.addons[x].price, 0) + (PRICES.builderFee || 0);
    title = 'Your custom test'; detail = `${names.join(', ')}. ${slugs.length} ${slugs.length === 1 ? 'test' : 'tests'} in one collection.`;
    path = `/checkout?add=${slugs.map(encodeURIComponent).join(',')}${home ? '&home=1' : ''}`;
  } else if (h) {
    const p = PRICES.panels[h];
    title = p.title; price = p.price; detail = `${p.lines.length} tests in one collection: ${p.lines.join(', ')}.`;
    path = `/checkout?panel=${encodeURIComponent(h)}${home ? '&home=1' : ''}`;
  } else return false;
  const offer = nowTok && price >= NOW_MIN && (h || (PRICES.builderFee || 0) >= NOW_OFF);
  const link = origin + path + (offer ? `&offer=now&x=${nowTok.x}&s=${encodeURIComponent(nowTok.s)}` : h && !slugs.length ? '&offer=quiz' : '');
  const until = offer ? new Date(nowTok.x).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' }) : '';
  const e = escapeHtml, P = 'margin:0 0 12px;color:#33403A;font-size:16px;line-height:1.5', H = 'font-size:18px;font-weight:700;margin:22px 0 8px;color:#1C2420';
  const btn = `<a href="${link}" style="display:inline-block;margin:6px 0 4px;padding:14px 26px;border-radius:999px;background:#17302A;color:#F7F4EF;text-decoration:none;font-weight:700;font-size:17px">${offer ? `Book now for $${price - NOW_OFF}` : 'Book this test'}</a>`;
  const qa = [
    ['Is this a real lab?', 'Yes. Your sample is tested in a NATA-accredited Australian laboratory.'],
    ['Do I need a referral?', 'No. We issue your pathology request form with your order.'],
    ['Is there a centre near me?', `There are more than 2,000 partner collection centres across Australia.${PRICES.homeVisit != null ? ` If you cannot get to one, a registered nurse can come to your home or workplace for $${PRICES.homeVisit}.` : ''}`],
    ['Do I need to fast?', 'Some tests need an 8 to 12 hour fast, with water only. Your confirmation email tells you exactly what applies to your test.'],
    ['Can I show my GP?', 'Yes. The report is yours, and you can forward it to any doctor.'],
    ['What if my collection cannot be arranged?', 'You receive a full refund.']
  ];
  const html = `<div style="background:#F7F4EF;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#1C2420"><table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:20px;border-collapse:separate"><tr><td style="padding:28px 24px">
<div style="font-size:20px;font-weight:700">express<span style="color:#F2A981">.</span> pathology</div>
<h1 style="font-size:24px;line-height:1.2;margin:20px 0 10px">You said as soon as possible. Here is the fastest way.</h1>
<div style="padding:18px 20px;border-radius:16px;background:#17302A;color:#F7F4EF;margin:14px 0">
<div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#F2A981">Your match</div>
<div style="font-size:22px;font-weight:700;margin:4px 0 6px">${e(title)}</div>
<div style="font-size:15px;line-height:1.45;color:#C5D1CA">${e(detail)}</div>
<div style="font-size:26px;font-weight:700;margin-top:10px">$${price}${home && PRICES.homeVisit != null ? `<span style="font-size:14px;font-weight:400;color:#C5D1CA"> plus $${PRICES.homeVisit} home visit</span>` : ''}</div>
</div>
${offer ? `<p style="${P};font-weight:700;color:#1C2420">Book by ${until} (Sydney time) and we take $${NOW_OFF} off: $${price - NOW_OFF} instead of $${price}.</p>` : ''}
${btn}
<p style="${P};margin-top:14px">More than 5,000 Australians have been tested through Express Pathology.</p>
<div style="${H}">How it works</div>
<p style="${P}"><strong>1. Pay online.</strong> Your pathology request form is emailed with your order. No referral and no GP visit.</p>
<p style="${P}"><strong>2. Get collected.</strong> Walk in to any of our 2,000+ partner collection centres${PRICES.homeVisit != null ? `, or have a registered nurse come to you for $${PRICES.homeVisit}` : ''}.</p>
<p style="${P}"><strong>3. Get your results by email.</strong> Reviewed by an Australian doctor, with every result shown against its reference range.</p>
<div style="${H}">Before you book</div>
${qa.map(([q, a]) => `<p style="${P}"><strong>${e(q)}</strong><br>${e(a)}</p>`).join('')}
${btn}
<p style="margin:18px 0 0;color:#5A645E;font-size:14px;line-height:1.5">Questions? Reply to this email or call 02 9545 2940.${offer ? ` The $${NOW_OFF} offer applies to one order started from this email before the time shown and cannot be combined with another offer. <a href="${origin}/quiz#offer-terms" style="color:#5A645E">Terms</a>.` : ''} Private tests ordered without a referral are not covered by Medicare. You are receiving this because you asked for your recommendation from our test finder.</p>
</td></tr></table></div>`;
  const send = (extra) => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.ENQUIRY_FROM, to: [d.email], reply_to: process.env.ENQUIRY_TO.split(',')[0].trim(), subject: `Your ${title === 'Your custom test' ? 'custom blood test' : title} is ready to book`, html, ...extra })
  });
  // Sent two minutes after the quiz. If the delayed send is refused, send straight away so the lead is never left without it.
  let r = await send({ scheduled_at: new Date(Date.now() + 2 * 60e3).toISOString() });
  if (!r.ok) r = await send({});
  if (!r.ok) throw new Error(`Resend ready-now ${r.status}`);
  return true;
}

// The quiz works the same whether or not the sign-up forms' Klaviyo key is set: the team is emailed each lead and
// the browser records the event. Set KLAVIYO_QUIZ_SERVER=on to record leads from the server instead.
const quizOnServer = () => klaviyoReady() && process.env.KLAVIYO_QUIZ_SERVER === 'on';
// Quiz funnel: record the lead in Klaviyo so the follow-up emails can run as a flow there.
// Sends the recommended panel and ready-made links only, never the quiz answers.
// Event payload for the quiz follow-up flow in Klaviyo. Returns null when no panel was recommended.
function quizEventProps(d, origin) {
  const h = String(d.recommendation || '').split(',').map((x) => x.trim()).find((x) => PRICES.panels[x]);
  if (!h) return null;
  const p = PRICES.panels[h], pct = PRICES.quizDiscount || 0;
  const inc = !!(PRICES.quizHomeFrom && PRICES.homeVisit != null && p.price >= PRICES.quizHomeFrom);
  const base = `${origin}/checkout?panel=${encodeURIComponent(h)}${d.collection === 'home' ? '&home=1' : ''}`;
  return {
    panel: h, panel_title: p.title, panel_price: p.price, panel_url: `${origin}/tests/${h}`,
    checkout_url: `${base}&offer=quiz`, home_visit_included: inc,
    discount_percent: pct, discount_price: pct ? Math.round(p.price * (100 - pct)) / 100 : p.price, discount_url: pct ? `${base}&offer=quiz10` : `${base}&offer=quiz`,
    terms_url: `${origin}/quiz#offer-terms`,
    // When they said they want to be tested: asap, weeks or looking. Used to rank leads; never a health detail.
    ...(['asap', 'weeks', 'looking'].includes(d.timing) ? { timing: d.timing } : {})
  };
}
async function quizToKlaviyo(d, origin) {
  const props = quizEventProps(d, origin);
  if (!props) return;
  await klaviyoEvent('Completed Test Finder', { email: d.email, firstName: (d.name || '').split(' ')[0] }, props);
  await klaviyoSubscribe(d.email, 'Test finder quiz');
}
// Without a private key on the server, the browser records the event with Klaviyo's public client API instead.
const KL_PUBLIC = process.env.KLAVIYO_PUBLIC_KEY || 'VbA3Zh', KL_LIST = process.env.KLAVIYO_QUIZ_LIST_ID || 'Rv8MbY';
function quizClientKlaviyo(d, origin) {
  if (quizOnServer() || d.kind !== 'quiz' || d.offer !== 'quiz') return null;
  const props = quizEventProps(d, origin);
  return props ? { company: KL_PUBLIC, list: KL_LIST, event: 'Completed Test Finder', properties: props } : null;
}

// A home visit booking with the patient's own doctor's form reaches the team only after payment.
// The order confirmation page sends the request details and form here; Stripe confirms the payment.
async function paidBooking(d, att, res) {
  if (!/^cs_(live|test)_\w+$/.test(d.session_id || '')) return res.status(400).json({ error: 'Invalid session' });
  if (!(process.env.RESEND_API_KEY && process.env.ENQUIRY_TO && process.env.ENQUIRY_FROM)) return res.status(500).json({ error: 'Email not configured' });
  try {
    const s = await stripe('GET', `/checkout/sessions/${d.session_id}?expand[]=payment_intent`);
    const m = s.metadata || {};
    if (s.payment_status !== 'paid' || !d.reference || (s.client_reference_id !== d.reference && m.reference !== d.reference)) return res.status(403).json({ error: 'Payment not confirmed' });
    const pi = s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : null;
    if (pi && (pi.metadata || {}).form_sent) return res.status(200).json({ ok: true, duplicate: true });
    const order = pi && /^\d+$/.test((pi.metadata || {}).order_number || '') ? '#' + pi.metadata.order_number : d.reference;
    const name = d.name || [m.first_name, m.last_name].filter(Boolean).join(' ');
    const rows = [['Order', order], ['Checkout reference', d.reference], ['Name', name], ['Email', d.email], ['Phone', d.phone], ['Suburb', [d.suburb, d.postcode].filter(Boolean).join(' ')], ['Preferred date', d.preferred_date], ['Preferred time', d.preferred_time], ['Notes', d.message], ['Paid', new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format((s.amount_total || 0) / 100)]]
      .filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#66706A">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(String(v)).replace(/\n/g, '<br>')}</td></tr>`).join('');
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({ from: process.env.ENQUIRY_FROM, to: process.env.ENQUIRY_TO.split(',').map((x) => x.trim()), ...(d.email ? { reply_to: d.email } : {}),
        subject: `Doctor's request form for paid order ${order}: ${name}${d.suburb ? ', ' + d.suburb : ''}`,
        html: `<p><strong>Paid home visit with the patient's own request form.</strong> ${att ? 'Request form attached.' : 'The request form could not be carried over from the website. Ask the patient to reply with a photo of it.'}</p><table>${rows}</table>`,
        ...(att ? { attachments: [att] } : {}) })
    });
    if (!r.ok) throw new Error(`Resend ${r.status}`);
    if (pi) await stripe('POST', `/payment_intents/${pi.id}`, { metadata: { form_sent: '1' } }).catch(() => {});
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('paid booking failed:', e.message);
    return res.status(502).json({ error: 'Delivery failed' });
  }
}

// Partner referral: acknowledge receipt to the person who submitted it, with the order number
async function toPartner(d) {
  const e = escapeHtml;
  const order = d.reference || '';
  const html = `<div style="background:#F7F4EF;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#1C2420"><table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:20px;border-collapse:separate"><tr><td style="padding:28px 28px 8px"><div style="font-size:20px;font-weight:700">express<span style="color:#F2A981">.</span> pathology</div>
<h1 style="font-size:24px;margin:22px 0 10px">Referral received${order ? ' &middot; Order ' + e(order) : ''}</h1>
<p style="margin:0 0 14px;line-height:1.55">Thank you. We have received your referral for <strong>${e(d.patient_name || 'your patient')}</strong>.</p>
<table role="presentation" style="margin:0 0 16px;border-collapse:collapse;font-size:15px">${[['Order number', order], ['Patient', d.patient_name], ['Referred by', d.company || d.partner], ['Collection', 'Home visit']].filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#5A645E">${e(k)}</td><td style="padding:4px 0;font-weight:700">${e(v)}</td></tr>`).join('')}</table>
<p style="margin:0 0 14px;line-height:1.55">Our team will contact the patient to arrange their home visit. Please quote the order number if you need to contact us about this referral.</p>
<p style="margin:0 0 24px;line-height:1.55;color:#4B5650">Questions? Reply to this email or call 02 9545 2940.</p></td></tr></table></div>`;
  const text = `Thank you. We have received your referral for ${d.patient_name || 'your patient'}.\n\nOrder number: ${order}\nPatient: ${d.patient_name || ''}\nReferred by: ${d.company || d.partner || ''}\nCollection: Home visit\n\nOur team will contact the patient to arrange their home visit. Please quote the order number if you need to contact us about this referral.\n\nExpress Pathology\n02 9545 2940`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.ENQUIRY_FROM, to: [d.email], reply_to: process.env.ENQUIRY_TO.split(',')[0].trim(), subject: `Referral received${order ? ' (Order ' + order + ')' : ''}: ${d.patient_name || 'patient'}`, html, text })
  });
  if (!r.ok) throw new Error(`Resend partner ${r.status}`);
}

export const config = { api: { bodyParser: { sizeLimit: '4.5mb' } } };

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  if (body.company_website) return res.status(200).json({ ok: true }); // honeypot: silently accept bots
  const d = clean(body);
  const att = attachment(body);
  if (att && att.error) return res.status(400).json({ error: att.error });
  if (d.kind === 'booking-paid') return paidBooking(d, att, res);
  if (d.kind === 'referral') {
    // Partner referral (invoiced monthly): PARTNER_CODES = "Lifestrands (LSG)=code1;Other partner=code2"
    const codes = String(process.env.PARTNER_CODES || '').split(';').map((x) => x.split('=')).filter((x) => x.length === 2).map(([n, c]) => [n.trim(), c.trim()]);
    const norm = (x) => String(x || '').replace(/\s+/g, '').toUpperCase();
    const match = codes.find(([, c]) => c && norm(c) === norm(d.partner_code));
    if (!match) return res.status(403).json({ error: 'That partner access code is not recognised.' });
    if (!d.patient_name) return res.status(400).json({ error: 'Please enter the patient\'s full name.' });
    if (!att) return res.status(400).json({ error: 'Please attach the referral form.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || '')) return res.status(400).json({ error: 'Please enter a valid email address for the booking confirmation.' });
    d.submitter = d.email;
    try { d.reference = '#' + await referralNumber(match[0], d.patient_name, d.email); } catch (e) { console.error('referral number failed:', e.message); }
    d.collection = 'Home visit';
    d.name = d.company || match[0];
    d.partner = match[0];
    delete d.partner_code;
  }
  if (d.kind !== 'referral' && ((!d.name && d.kind !== 'quiz') || !d.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))) return res.status(400).json({ error: 'Name and a valid email are required' });
  const emailReady = process.env.RESEND_API_KEY && process.env.ENQUIRY_TO && process.env.ENQUIRY_FROM;
  const hubspotReady = process.env.HUBSPOT_PORTAL_ID && process.env.HUBSPOT_FORM_ID;
  const SITE = (process.env.SITE_URL || 'https://expresspathology.com.au').replace(/\/$/, '');
  const nowTok = d.kind === 'quiz' && d.offer === 'quiz' ? mintNowOffer() : null; // one deadline, shared by the result page and the email
  if (d.kind === 'quiz' && d.offer === 'quiz' && quizOnServer()) await quizToKlaviyo(d, SITE).catch((e) => console.error('klaviyo quiz failed:', e.message));
  try {
    // Email first: it is the only route that carries an uploaded request form.
    if (emailReady) {
      // Quiz funnel leads are kept in Klaviyo when it is connected, so the team inbox is not copied on each one
      if (!(d.kind === 'quiz' && d.offer === 'quiz' && quizOnServer())) await toEmail(d, att);
      if (d.kind === 'referral') await toPartner(d).catch((e) => console.error('partner acknowledgement failed:', e.message));
      if (d.kind === 'quiz') {
        // Ready-now leads get the fuller booking email; everyone else gets the standard recommendation
        const sent = d.timing === 'asap' ? await toReadyNow(d, SITE, nowTok).catch((e) => { console.error('ready-now email failed:', e.message); return false; }) : false;
        // Funnel leads who are not ready now get no instant email (switched off 12 Nov); other quiz forms still do
        const skip = d.offer === 'quiz' && (d.timing === 'weeks' || d.timing === 'looking');
        if (!sent && !skip) await toPatient(d, SITE).catch((e) => console.error('quiz email failed:', e.message));
      }
    } else if (hubspotReady && !att) await toHubSpot(d);
    else if (d.kind === 'quiz' && d.offer === 'quiz' && quizOnServer()) { /* lead already recorded in Klaviyo */ }
    else throw new Error(att ? 'Attachment needs email delivery' : 'No delivery method configured');
    if (emailReady && hubspotReady) await toHubSpot(d).catch(() => {}); // also log the lead in HubSpot
    // B2B enquiries also go into the orders tracker's B2B leads section
    if (d.kind === 'partner' || (d.kind === 'contact' && /partnership/i.test(d.topic || '')) || /partnership/i.test(d.topic || '')) await createLead(d, d.kind === 'partner' ? 'website' : 'contact form').catch((e) => console.error('lead record failed:', e.message));
    const kl = quizClientKlaviyo(d, SITE);
    return res.status(200).json({ ok: true, ...(d.kind === 'referral' && d.reference ? { order: d.reference } : {}), ...(kl ? { kl } : {}), ...(nowTok ? { now: nowTok } : {}) });
  } catch (err) {
    console.error('enquiry delivery failed:', err.message);
    return res.status(502).json({ error: 'Delivery failed' });
  }
}
