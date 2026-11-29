// Pushes order status events to a partner platform when the ops team updates an order's
// stage in /admin. Currently wired for Hydralyfe/LyfeHub: set LYFEHUB_WEBHOOK_URL (and the
// shared HYDRALYFE_API_KEY, used to sign payloads) in Vercel. Fire-and-forget — a webhook
// failure never blocks the admin update.
import { createHmac } from 'node:crypto';
import { stripe } from './stripe.js';

// Clinic-facing statuses (same mapping as the clinic portal — never expose internal ops detail)
const STATUS = {
  paid: 'ordered', form_sent: 'ordered', booked: 'booked',
  collected: 'collected', dropped: 'collected',
  results_in: 'results_in_review', review: 'results_in_review', sent: 'results_sent'
};

export async function notifyPartner(customerId, stage) {
  const url = process.env.LYFEHUB_WEBHOOK_URL;
  const secret = process.env.HYDRALYFE_API_KEY;
  if (!url || !secret) return;
  const c = await stripe('GET', `/customers/${customerId}`);
  const m = (c && c.metadata) || {};
  if (m.type !== 'clinic_order' || m.partner !== 'HYDRALYFE' || m.test === '1') return;
  const body = JSON.stringify({
    event: 'order.status_changed',
    reference: m.reference || '',
    clinic_reference: m.clinic_ref || '',
    status: STATUS[stage] || 'ordered',
    updated_at: new Date().toISOString()
  });
  const sig = createHmac('sha256', secret).update(body).digest('hex');
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 5000);
  try {
    await fetch(url, {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/json', 'X-Express-Signature': `sha256=${sig}` },
      body
    });
  } finally { clearTimeout(t); }
}
