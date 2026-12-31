// Live nurse times for the PROTCL Health page, from PROTCL's own Doorstep account.
//
// Vercel settings: DOORSTEP_PROTCL_CLIENT_ID, DOORSTEP_PROTCL_CLIENT_SECRET, DOORSTEP_PROTCL_API_BASE.
// They are separate from the DOORSTEP_* settings, which belong to the /book page.
//
// Until they are set, /protcl asks for a preferred date and time and the team confirms by phone.
// The live site also stays that way while the address is the sandbox, so a patient can never pay for
// a visit that no nurse will see.
import crypto from 'node:crypto';
import { doorstep, doorstepConfigured, doorstepEnvironment, toE164Mobile } from './doorstep.js';

const ACCOUNT = 'PROTCL', TIMEOUT = 8000, DAYS_AHEAD = 28;
// Morning visits only: testosterone and cortisol are read against morning ranges.
const FIRST = 6 * 60, LAST = 10 * 60 + 30;

export function visitsOn() {
  if (!doorstepConfigured(ACCOUNT)) return false;
  return doorstepEnvironment(ACCOUNT) === 'production' || process.env.VERCEL_ENV !== 'production';
}

// Patient-local time zone from the postcode, the same ranges as src/assets/booking.js
export function zoneFor(postcode) {
  const n = parseInt(postcode, 10), f = String(postcode).charAt(0);
  if (n >= 800 && n <= 999) return { tz: 'Australia/Darwin', label: 'Darwin time', state: 'NT' };
  if ((n >= 200 && n <= 299) || (n >= 2600 && n <= 2618) || (n >= 2900 && n <= 2920)) return { tz: 'Australia/Sydney', label: 'Canberra time', state: 'ACT' };
  if (n === 2880) return { tz: 'Australia/Broken_Hill', label: 'Broken Hill time', state: 'NSW' };
  if (f === '3' || f === '8') return { tz: 'Australia/Melbourne', label: 'Melbourne time', state: 'VIC' };
  if (f === '4' || f === '9') return { tz: 'Australia/Brisbane', label: 'Brisbane time', state: 'QLD' };
  if (f === '5') return { tz: 'Australia/Adelaide', label: 'Adelaide time', state: 'SA' };
  if (f === '6') return { tz: 'Australia/Perth', label: 'Perth time', state: 'WA' };
  if (f === '7') return { tz: 'Australia/Hobart', label: 'Hobart time', state: 'TAS' };
  return { tz: 'Australia/Sydney', label: 'Sydney time', state: 'NSW' };
}

const ymd = (tz, d) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

// { date: '2027-01-05', time: '7:00 am', text: 'Tuesday 5 January 2027, 7:00 am (Sydney time)' }
export function visitTime(startsAt, postcode) {
  const { tz, label } = zoneFor(postcode), d = new Date(startsAt);
  const f = (o) => new Intl.DateTimeFormat('en-AU', { timeZone: tz, ...o }).format(d).replace(/\u202f/g, ' ');
  const time = f({ hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();
  const day = f({ weekday: 'long' }) + ' ' + f({ day: 'numeric', month: 'long', year: 'numeric' });
  return { date: ymd(tz, d), time, text: `${day}, ${time} (${label})` };
}

function isMorning(startsAt, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(startsAt)).map((x) => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  return m >= FIRST && m <= LAST;
}

const call = (path, o = {}) => doorstep(path, { ...o, account: ACCOUNT, timeout: TIMEOUT });

// { supported, zone, slots: [startsAt, …] } with future morning times only
export async function visitTimes(postcode) {
  const zone = zoneFor(postcode);
  const { data: c } = await call('/api/v1/coverage', { query: { postcode } });
  if (!c || !c.supported) return { supported: false, zone, slots: [] };
  const now = Date.now(), au = (t) => ymd('Australia/Sydney', new Date(t));
  const { data } = await call('/api/v1/availability', { query: { postcode, from: au(now), to: au(now + (DAYS_AHEAD - 1) * 864e5) } });
  const slots = ((data && data.slots) || []).map((s) => s.startsAt).filter((s) => new Date(s) > now && isMorning(s, zone.tz)).sort();
  return { supported: true, zone, slots };
}

// Books a paid visit. Never throws: the order goes ahead either way, and the team is told what to do.
// The order reference is the idempotency key, so a repeated Stripe webhook can't book twice.
export async function bookVisit({ reference, startsAt, patient: pt, panel, form }) {
  if (!visitsOn()) return { ok: false, why: 'Doorstep is not connected.' };
  try {
    const { data: person } = await call('/api/v1/patients', {
      method: 'POST',
      body: {
        // Keeps two people who share an email address apart
        customerRef: crypto.createHash('sha256').update([pt.email, pt.firstName, pt.lastName, pt.dob].join('|').toLowerCase()).digest('hex').slice(0, 32),
        firstName: pt.firstName, lastName: pt.lastName, email: pt.email, mobile: toE164Mobile(pt.phone), dateOfBirth: pt.dob
      }
    });
    const { data: b } = await call('/api/v1/appointments', {
      method: 'POST',
      headers: { 'Idempotency-Key': reference },
      body: {
        patientId: person && person.id, startsAt,
        address: { line1: pt.address, suburb: pt.suburb, state: pt.state, postcode: pt.postcode },
        notes: `PROTCL Health order ${reference}: ${panel.n}. Paid online.`,
        fastingRequired: panel.fasting
      }
    });
    if (!b || !b.id) return { ok: false, why: 'Doorstep did not confirm the booking.' };
    let formAttached = false;
    if (form) {
      try {
        await call(`/api/v1/appointments/${encodeURIComponent(b.id)}/documents`, { method: 'POST', body: { fileName: form.filename, contentType: 'application/pdf', content: form.content } });
        formAttached = true;
      } catch (e) { console.error('protcl form not attached in Doorstep:', e.message); }
    }
    return { ok: true, id: b.id, ref: b.episodeRef || b.id, formAttached };
  } catch (e) {
    console.error('protcl visit not booked:', e.code || '', e.message);
    return { ok: false, why: e.code === 'SLOT_UNAVAILABLE' ? 'Someone else took that time while the patient was paying.' : `Doorstep did not confirm the booking (${e.code || e.name}). Check Doorstep for this order before you rebook.` };
  }
}
