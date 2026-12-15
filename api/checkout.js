// Vercel serverless function: starts a $29 Stripe Checkout for the full website audit report.
//
// Same-origin POST { url, niche } from the audit page. Returns { url } of the Stripe-hosted checkout.
// The audited address and niche ride along in the session metadata, so the paid report (api/report.js)
// needs no database: it reads them back from the paid session.

const auditor = require('./_audit.js');
const { enabled, stripe } = require('./_stripe.js');

const SITE = 'https://www.robertvanliew.com';
const PRICE_CENTS = 2900;

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(), win = 60 * 60 * 1000;
  if (hits.size > 5000) hits.clear();
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now); hits.set(ip, list);
  return list.length > 20;
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body) {
      if (typeof req.body === 'object') return resolve(req.body);
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); }
    }
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 8 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method not allowed' }); }
  if (!enabled()) return res.status(503).json({ error: 'The full report is not available for purchase yet. Use the form below and I will send it to you.' });

  const b = await readBody(req);
  let target;
  try {
    const raw = typeof b.url === 'string' ? b.url.trim().slice(0, 500) : '';
    target = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!/^https?:$/.test(target.protocol) || !target.hostname.includes('.')) throw new Error('bad');
  } catch (e) {
    return res.status(400).json({ error: 'Run the free audit on your website first.' });
  }
  const niche = auditor.nicheOf(typeof b.niche === 'string' ? b.niche : 'other');

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'Too many attempts. Try again a little later.' });

  const back = `${SITE}/website-audit?url=${encodeURIComponent(target.href)}&niche=${niche}`;
  try {
    const session = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: PRICE_CENTS,
          product_data: {
            name: 'Full website audit report',
            description: `Every fix for ${target.hostname}, paste-ready fixes and a PDF. Credited toward any Robert Van Liew service.`,
          },
        },
      }],
      metadata: { url: target.href, niche },
      payment_intent_data: { description: `Website audit report: ${target.hostname} (${niche})`, metadata: { url: target.href, niche } },
      allow_promotion_codes: 'true',
      success_url: `${SITE}/website-audit?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${back}&canceled=1`,
    });
    return res.status(200).json({ ok: true, url: session.url });
  } catch (e) {
    console.error('checkout failed:', e.message);
    return res.status(502).json({ error: 'Could not start checkout. Try again in a moment.' });
  }
};
