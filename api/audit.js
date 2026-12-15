// Vercel serverless function: the free music website audit at robertvanliew.com/music-website-audit.
//
// Same-origin POST { url } from music-website-audit.html. Runs the same engine as the MCP tool
// (api/_audit.js) and returns the result as JSON. Nothing is stored.

const auditor = require('./_audit.js');

// Best-effort per-instance rate limit: 10 audits per address per hour.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(), win = 60 * 60 * 1000;
  if (hits.size > 5000) hits.clear();
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now); hits.set(ip, list);
  return list.length > 10;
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
  const b = await readBody(req);
  const url = typeof b.url === 'string' ? b.url.trim().slice(0, 500) : '';
  if (!url) return res.status(400).json({ error: 'Enter your website address.' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'You have run a lot of audits in the last hour. Try again a little later.' });

  try {
    const r = await auditor.audit(url);
    return res.status(200).json({ ok: true, ...r });
  } catch (e) {
    const msg = auditor.auditError(e);
    return res.status(422).json({ error: `Could not audit that address: ${msg}` });
  }
};
