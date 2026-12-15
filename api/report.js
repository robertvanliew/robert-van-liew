// Vercel serverless function: the paid full website audit report.
//
// GET ?session_id=cs_... (the Stripe Checkout session from api/checkout.js). If Stripe says it is paid,
// the site in its metadata is audited again and the full result is returned: every fix plus the
// paste-ready fixes. The link keeps working, so the buyer can come back to it later.
//
// The first time a paid report is opened, the buyer is emailed the report link and Robert gets a sale
// notice (Resend). The session's metadata is then marked emailed=1 so reloads don't send again.

const auditor = require('./_audit.js');
const { enabled, stripe } = require('./_stripe.js');

const emails = require('./_report-emails.js');

const SITE = 'https://www.robertvanliew.com';

async function resendSend(payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// Best effort: a failed email never blocks the report. Returns what happened, shown only on sandbox (cs_test_) reports.
async function sendEmails(id, session, r) {
  const st = { buyer: 'not sent', notice: 'not sent', marked: 'no' };
  if (!process.env.RESEND_API_KEY) { st.buyer = st.notice = 'skipped: RESEND_API_KEY is not set'; return st; }
  if (session.metadata && session.metadata.emailed === '1') { st.buyer = st.notice = 'skipped: already emailed'; return st; }
  const buyer = session.customer_details && session.customer_details.email;
  const url = session.metadata.url;
  let host = url; try { host = new URL(url).hostname; } catch (e) {}
  const link = `${SITE}/website-audit?session_id=${id}`;
  const from = process.env.CONTACT_FROM || 'Robert Van Liew <design@robertvanliew.com>';
  const inbox = (process.env.CONTACT_TO || 'robvanliew@gmail.com').split(',').map((s) => s.trim()).filter(Boolean);
  const test = id.startsWith('cs_test_');
  const tag = test ? '[test] ' : '';
  const amount = typeof session.amount_total === 'number' ? `$${(session.amount_total / 100).toFixed(2)}` : '$29.00';
  const niche = session.metadata.niche || 'other';
  const nicheLabel = r ? r.nicheLabel : niche;
  let sent = false;
  if (!buyer) st.buyer = 'skipped: no buyer email on the session';
  if (buyer) {
    try {
      const m = emails.buyerEmail({ link, host, r });
      await resendSend({ from, to: [buyer], reply_to: 'design@robertvanliew.com', subject: tag + m.subject, html: m.html, text: m.text });
      sent = true; st.buyer = 'sent';
    } catch (e) { st.buyer = 'failed: ' + e.message; console.error('report: buyer email failed', e.message); }
  }
  try {
    const m = emails.saleEmail({ link, host, url, niche, nicheLabel, buyer, amount, r, test });
    await resendSend({ from, to: inbox, ...(buyer ? { reply_to: buyer } : {}), subject: tag + m.subject, html: m.html, text: m.text });
    sent = true; st.notice = 'sent';
  } catch (e) { st.notice = 'failed: ' + e.message; console.error('report: sale notice failed', e.message); }
  if (sent) {
    try { await stripe('POST', `/checkout/sessions/${id}`, { metadata: { emailed: '1' } }); st.marked = 'yes'; }
    catch (e) { st.marked = 'failed: ' + e.message; console.error('report: could not mark emailed', e.message); }
  }
  return st;
}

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
    const mail = await sendEmails(id, session, r);
    const body = { ok: true, paid: true, ...r, email: (session.customer_details && session.customer_details.email) || null, ...(id.startsWith('cs_test_') ? { mail } : {}) };
    if (cache.size > 500) cache.clear();
    cache.set(id, { at: Date.now(), body });
    return res.status(200).json(body);
  } catch (e) {
    await sendEmails(id, session, null);
    return res.status(422).json({ error: `Your payment went through, but the site could not be loaded right now (${auditor.auditError(e)}). Reload this page in a minute; the link keeps working.` });
  }
};
