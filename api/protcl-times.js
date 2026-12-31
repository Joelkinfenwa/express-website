// Live nurse times for the PROTCL Health page.
// GET /api/protcl-times                 → { live }
// GET /api/protcl-times?postcode=2010   → { live, supported, zone, slots: ['2027-01-04T20:00:00.000Z', …] }
// `live: false` tells the page to ask for a preferred date and time instead.
import { visitsOn, visitTimes } from '../lib/protcl-visits.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const live = visitsOn(), postcode = String((req.query && req.query.postcode) || '');
  if (!live || !postcode) return res.status(200).json({ live });
  if (!/^\d{4}$/.test(postcode)) return res.status(400).json({ error: 'Please enter a 4-digit postcode.' });
  try {
    return res.status(200).json({ live, ...(await visitTimes(postcode)) });
  } catch (e) {
    console.error('protcl times failed:', e.message);
    return res.status(502).json({ error: 'We could not load visit times.' });
  }
}
