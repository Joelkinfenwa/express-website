// Turns a paid PROTCL Health order into the request form, the team email, the patient email and the
// /admin record. Called by the Stripe webhook. Only a failed team email throws, so Stripe retries it.
// When the patient chose a live time, the visit is booked in Doorstep first. If that fails, the team
// email says to call the patient, and the patient is told the time will be confirmed by phone.
import { PROTCL } from './protcl.mjs';
import { requestFormPdf } from './request-form.js';
import { clinicOrderEmail } from './patient-email.js';
import { bookVisit, visitTime } from './protcl-visits.js';
import { stripe } from './stripe.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function send(payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw new Error(`Resend ${r.status}`);
}

export async function fulfilProtcl({ reference, panelKey, home, date = '', time = '', startsAt = '', patient: pt, total }) {
  const panel = PROTCL.panels[panelKey];
  const when = [date, time].filter(Boolean).join(', ');
  const address = [pt.address, pt.suburb, pt.state, pt.postcode].filter(Boolean).join(', ');

  let form = null, formError = '';
  try {
    const bytes = await requestFormPdf({
      reference, patient: pt, items: [{ title: `${panel.n} — PROTCL Health`, lines: panel.lines }], fasting: panel.fasting,
      notes: 'PROTCL Health order — paid in full at checkout. Results go to PROTCL Health.'
    });
    form = { filename: `Pathology request form ${reference}.pdf`, content: Buffer.from(bytes).toString('base64') };
  } catch (e) { formError = e.message; console.error('protcl request form failed:', e.message); }

  const chosen = home && startsAt ? visitTime(startsAt, pt.postcode).text : '';
  const visit = chosen ? await bookVisit({ reference, startsAt, patient: pt, panel, form }) : null;
  const booked = !!(visit && visit.ok);
  const collection = booked ? `Home visit (+$${PROTCL.homeFee}), BOOKED in Doorstep`
    : home ? `Home visit (+$${PROTCL.homeFee}) — morning collection${panel.fasting ? ', fasted' : ''}; contact the patient within 4 hours to confirm the time` : 'Collection centre';

  const rows = [['Order', reference], ['Clinic', PROTCL.clinic], ['Panel', `${panel.n} — $${panel.p}`],
    ['Collection', collection],
    ...(booked ? [['Visit time', chosen], ['Doorstep', `${visit.ref}${visit.formAttached ? ', request form attached' : ' — add the request form in Doorstep, it could not be attached'}`]]
      : visit ? [['Visit', `NOT BOOKED. ${visit.why} The patient has paid and chose ${chosen}. Call them to set a time.`]]
        : [['Preferred', home ? (when || 'No preference') : '']]),
    ['Paid', `$${total.toFixed(2)} (Stripe)`],
    ['Patient', `${pt.firstName} ${pt.lastName}`], ['DOB', pt.dob], ['Sex', pt.sex], ['Email', pt.email], ['Phone', pt.phone], ['Address', address]];
  await send({
    from: process.env.ENQUIRY_FROM, to: process.env.ENQUIRY_TO.split(',').map((x) => x.trim()),
    subject: `PROTCL ORDER ${reference} (PAID): ${pt.firstName} ${pt.lastName} — ${panel.n} — ${home ? 'Home visit ' + pt.postcode : 'Collection centre'}${booked ? ' — BOOKED' : visit ? ' — CALL TO BOOK' : ''}`,
    html: `<table>${rows.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5A645E">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join('')}</table>` + (form
      ? '<p>The pathology request form is attached and is being emailed to the patient.</p>'
      : `<p style="color:#B3261E"><strong>Request form generation failed (${esc(formError)}) — generate and send it manually.</strong></p>`),
    ...(form ? { attachments: [form] } : {})
  });

  if (pt.email) {
    try {
      const pe = clinicOrderEmail({ reference, clinic: PROTCL.clinic, firstName: pt.firstName, state: pt.state, preferredDate: date, preferredTime: time, address: pt.address, suburb: pt.suburb, postcode: pt.postcode, tests: panel.lines, home, confirmed: booked ? chosen : '', reviewed: false, attached: !!form, paid: true });
      await send({ from: process.env.ENQUIRY_FROM, to: [pt.email], reply_to: process.env.ENQUIRY_TO.split(',')[0], subject: pe.subject, html: pe.html, text: pe.text, ...(form ? { attachments: [form] } : {}) });
    } catch (e) { console.error('protcl patient email failed:', e.message); }
  }

  try {
    await stripe('POST', '/customers', {
      description: `PROTCL Health order ${reference} (${pt.firstName} ${pt.lastName})`, email: pt.email,
      metadata: {
        type: 'clinic_order', partner: PROTCL.partner, reference,
        patient: `${pt.firstName} ${pt.lastName}`.slice(0, 120), email: pt.email, phone: pt.phone, dob: pt.dob, sex: pt.sex,
        items: `${panel.n} (paid)`, tests: panel.lines.join('; ').slice(0, 480),
        collection: home ? 'Home visit' : 'Collection centre', preferred: booked ? chosen : when, ...(booked ? { doorstep_id: visit.id } : {}),
        total: String(total), address: address.slice(0, 480), ops_stage: 'form_sent'
      }
    });
  } catch (e) { console.error('protcl order record failed:', e.message); }
}
