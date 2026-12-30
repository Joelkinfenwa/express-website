// Minimal Klaviyo helpers (no SDK). Used by the quiz funnel so the follow-up emails can run as a
// Klaviyo flow. Everything here is optional: without KLAVIYO_PRIVATE_KEY these calls do nothing.
//
// Events sent:
//   "Completed Test Finder"   when someone finishes the quiz at /quiz (trigger for the follow-up flow)
//   "Placed Website Order"    when a website order is paid (use as the flow's exit filter)
//   "Started Checkout"        details entered AND the email box ticked (only with sign-up forms on)
//   "Joined Email List"       footer, guide or welcome offer sign-up (only with sign-up forms on)
const API = 'https://a.klaviyo.com/api';
const REVISION = '2024-10-15';

export const klaviyoReady = () => !!process.env.KLAVIYO_PRIVATE_KEY;

async function post(path, body) {
  const r = await fetch(API + path, {
    method: 'POST',
    signal: AbortSignal.timeout(4000), // a slow email platform must never hold up a payment
    headers: { Authorization: `Klaviyo-API-Key ${process.env.KLAVIYO_PRIVATE_KEY}`, revision: REVISION, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error(`Klaviyo ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
  return r;
}

// Record an event against a profile (created if new). `value` is the order total for purchases.
// `uniqueId` makes a repeat of the same event (a retried webhook, say) count once.
// `person.properties` are saved on the profile itself (a welcome code, say). Never a test name or an answer.
export async function klaviyoEvent(name, { email, firstName, lastName, properties: person }, properties = {}, value, uniqueId) {
  if (!klaviyoReady() || !email) return;
  await post('/events/', { data: { type: 'event', attributes: {
    properties,
    ...(uniqueId ? { unique_id: String(uniqueId).slice(0, 255) } : {}),
    ...(value != null ? { value, value_currency: 'AUD' } : {}),
    metric: { data: { type: 'metric', attributes: { name } } },
    profile: { data: { type: 'profile', attributes: { email, ...(firstName ? { first_name: firstName } : {}), ...(lastName ? { last_name: lastName } : {}), ...(person ? { properties: person } : {}) } } }
  } } });
}

// Subscribe a profile to email marketing on the list in KLAVIYO_LIST_ID. Only call this where the
// person was told on the form that they would receive marketing emails.
export async function klaviyoSubscribe(email, source) {
  if (!klaviyoReady() || !process.env.KLAVIYO_LIST_ID || !email) return;
  await post('/profile-subscription-bulk-create-jobs/', { data: { type: 'profile-subscription-bulk-create-job', attributes: {
    custom_source: source,
    profiles: { data: [{ type: 'profile', attributes: { email, subscriptions: { email: { marketing: { consent: 'SUBSCRIBED' } } } } }] }
  }, relationships: { list: { data: { type: 'list', id: process.env.KLAVIYO_LIST_ID } } } } });
}

// Agreed to marketing texts. The number, the date and the wording they saw are always kept on the profile. The
// text subscription itself needs a registered Australian sender in Klaviyo: until then Klaviyo may refuse the
// number, and the record here is what lets them be subscribed later.
export async function klaviyoTexts(email, mobile, source, wording) {
  if (!klaviyoReady() || !email || !mobile) return false;
  await klaviyoEvent('Added Mobile', { email, properties: { mobile_for_texts: mobile, text_consent: 'yes', text_consent_at: new Date().toISOString(), text_consent_source: source, text_consent_wording: wording } }, { source });
  try {
    const r = await post('/profile-subscription-bulk-create-jobs/', { data: { type: 'profile-subscription-bulk-create-job', attributes: {
      custom_source: source,
      profiles: { data: [{ type: 'profile', attributes: { email, phone_number: mobile, subscriptions: { sms: { marketing: { consent: 'SUBSCRIBED' } } } } }] }
    }, ...(process.env.KLAVIYO_LIST_ID ? { relationships: { list: { data: { type: 'list', id: process.env.KLAVIYO_LIST_ID } } } } : {}) } });
    if (/phone/.test(r.headers.get('x-klaviyo-partial-failure') || '')) { console.error('klaviyo texts: number not accepted yet, consent kept on the profile'); return false; }
    return true;
  } catch (e) { console.error('klaviyo texts failed, consent kept on the profile:', e.message); return false; }
}
