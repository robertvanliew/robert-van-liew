// Vercel serverless function: the paid full website audit report.
//
// GET ?session_id=cs_... (the Stripe Checkout session from api/checkout.js). If Stripe says it is paid,
// the site in its metadata is audited again and the full result is returned: every fix plus the
// paste-ready fixes. The link keeps working, so the buyer can come back to it later.

const auditor = require('./_audit.js');
const { enabled, stripe } = require('./_stripe.js');

const cache = new Map(); // session id -> { at, body }, per instance, 1 hour
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(), win = 60 * 60 * 1000;
  if (hits.size > 5000) hits.clear();
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now); hits.set(ip, list);
  return list.length > 30;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'method not allowed' }); }
  if (!enabled()) return res.status(503).json({ error: 'Reports are not available right now.' });

  const id = String((req.query && req.query.session_id) || new URL(req.url, 'http://x').searchParams.get('session_id') || '');
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) return res.status(400).json({ error: 'That report link is not valid.' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many requests. Try again a little later.' });

  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return res.status(200).json(hit.body);

  let session;
  try {
    session = await stripe('GET', `/checkout/sessions/${id}`);
  } catch (e) {
    return res.status(e.status === 404 ? 404 : 502).json({ error: e.status === 404 ? 'That report link is not valid.' : 'Could not check the payment. Try again in a moment.' });
  }
  if (session.payment_status !== 'paid') return res.status(402).json({ error: 'This report has not been paid for yet.' });

  const url = session.metadata && session.metadata.url;
  const niche = auditor.nicheOf(session.metadata && session.metadata.niche);
  if (!url) return res.status(500).json({ error: 'The report is missing its website. Reply to your receipt and I will send it.' });

  try {
    const r = await auditor.audit(url, niche);
    const body = { ok: true, paid: true, ...r, email: (session.customer_details && session.customer_details.email) || null };
    if (cache.size > 500) cache.clear();
    cache.set(id, { at: Date.now(), body });
    return res.status(200).json(body);
  } catch (e) {
    return res.status(422).json({ error: `Your payment went through, but the site could not be loaded right now (${auditor.auditError(e)}). Reload this page in a minute; the link keeps working.` });
  }
};
