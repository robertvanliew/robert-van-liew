// Vercel serverless function: the contact form on robertvanliew.com.
//
// Same-origin POST from Portfolio.html. CommonJS, global fetch (Node 18+), no SDK.
//
// What it does:
//   1. Validates the message and silently drops bots (honeypot, fill time, link stuffing)
//   2. Emails a lead notification to the inbox, reply-to = the sender
//   3. Freelance / contract leads only: emails the sender a confirmation from design@
//   4. If Resend can't send the notification, forwards it to Formspree so a lead is never lost
//
// Env vars (Vercel → Settings → Environment Variables):
//   RESEND_API_KEY     required for the emails
//   CONTACT_FROM       optional, default "Robert Van Liew <design@robertvanliew.com>"
//   CONTACT_TO         optional, comma-separated inbox list, default robvanliew@gmail.com
//   CONTACT_REPLY_TO   optional, where replies to the confirmation go, default design@robertvanliew.com
//   FORMSPREE_FORM_ID  optional fallback form, default xreroazy

const SITE = 'https://www.robertvanliew.com';
const PHONE = '551-362-5131';
const PHONE_TEL = '+15513625131';

const INTENTS = ['Role opportunity', 'Freelance / contract project', 'Just saying hi'];
const FREELANCE = 'Freelance / contract project';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX = { name: 120, email: 254, message: 5000 };

// Palette taken from the site: paper, ink, one blue accent.
const C = { paper: '#F3F5F2', card: '#FFFFFF', ink: '#1F2421', soft: '#4A5258', mute: '#5C646B', rule: '#DDE3E8', accent: '#0A5BD1' };
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = 'Helvetica,Arial,sans-serif';

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body) {
      if (typeof req.body === 'object') return resolve(req.body);
      try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); }
    }
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// Only letters (any language), apostrophes and hyphens make it into a greeting.
const safeFirst = (name) => ((String(name).split(/\s+/)[0] || '').match(/[\p{L}'’-]+/u) || [''])[0].slice(0, 30);

// ---------- email chrome ----------
// Table layout, inline styles, web-safe fonts: renders the same in Gmail, Outlook and Apple Mail.
function shell(preheader, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Robert Van Liew</title></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.paper};">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
<tr><td style="padding:0 4px 16px;font-family:${SERIF};font-size:20px;color:${C.ink};">Robert Van Liew<span style="color:${C.accent};">.</span></td></tr>
${body}
<tr><td align="center" style="padding:20px 0 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.mute};">
  Design Engineer &middot; Product Designer &middot; New York<br>
  <a href="${SITE}" style="color:${C.mute};text-decoration:underline;">robertvanliew.com</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

const card = (inner) => `<tr><td style="background:${C.card};border:1px solid ${C.rule};border-radius:12px;padding:28px 32px;">${inner}</td></tr>`;

const row = (label, valueHtml) => valueHtml ? `
<tr><td style="padding:12px 0;border-top:1px solid ${C.rule};width:110px;vertical-align:top;font-family:${SANS};font-size:13px;color:${C.mute};">${label}</td>
<td style="padding:12px 0;border-top:1px solid ${C.rule};vertical-align:top;font-family:${SANS};font-size:15px;line-height:1.55;color:${C.ink};">${valueHtml}</td></tr>` : '';

const button = (href, label) => `<a href="${href}" style="display:inline-block;background:${C.ink};color:#FFFFFF;font-family:${SANS};font-size:14px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px;">${label}</a>`;

// ---------- 1. notification to the inbox ----------
function notificationHtml(d) {
  const first = esc(safeFirst(d.name) || 'them');
  const isFreelance = d.intent === FREELANCE;
  const viaAI = d.via === 'mcp';
  // Optional extra rows (label, plain value) from the MCP server: company, budget, timeline, website.
  const extra = (Array.isArray(d.extra) ? d.extra : [])
    .filter((r) => r && r[1]).map((r) => row(esc(r[0]), esc(r[1]))).join('');
  const inner = `
  <p style="margin:0 0 4px;font-family:${SANS};font-size:13px;color:${isFreelance ? C.accent : C.mute};font-weight:600;">${isFreelance ? 'New freelance lead' : 'New message'}</p>
  <h1 style="margin:0 0 6px;font-family:${SERIF};font-size:26px;line-height:1.2;font-weight:400;color:${C.ink};">${esc(d.intent)}</h1>
  <p style="margin:0 0 16px;font-family:${SANS};font-size:14px;color:${C.soft};">${esc(d.name)} ${viaAI ? 'wrote through an AI assistant connected to robertvanliew.com/mcp' : 'wrote through robertvanliew.com'}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
    ${row('Name', `<strong>${esc(d.name)}</strong>`)}
    ${row('Email', `<a href="mailto:${esc(d.email)}" style="color:${C.accent};text-decoration:none;">${esc(d.email)}</a>`)}
    ${extra}
    ${row('Message', esc(d.message).replace(/\n/g, '<br>'))}
  </table>
  <div style="margin-top:22px;">${button(`mailto:${esc(d.email)}?subject=${encodeURIComponent('Re: your message')}`, `Reply to ${first}`)}</div>
  <p style="margin:16px 0 0;font-family:${SANS};font-size:12px;line-height:1.5;color:${C.mute};">${isFreelance && !viaAI ? `${first} was sent a confirmation from design@robertvanliew.com. ` : ''}${viaAI ? 'No confirmation was sent to them. ' : ''}Hitting reply on this email goes straight to ${first}.</p>`;
  return shell(`${d.intent} · ${d.name}`, card(inner));
}

// ---------- 2. confirmation to freelance leads ----------
function confirmationHtml(d) {
  const first = esc(safeFirst(d.name) || 'there');
  const inner = `
  <h1 style="margin:0 0 14px;font-family:${SERIF};font-size:26px;line-height:1.25;font-weight:400;color:${C.ink};">Thanks, ${first}. Your message is in.</h1>
  <p style="margin:0 0 14px;font-family:${SANS};font-size:16px;line-height:1.6;color:${C.soft};">I read every project inquiry personally and will reply within one business day, usually sooner, with a few times for a short call about your goals.</p>
  <p style="margin:0 0 22px;font-family:${SANS};font-size:16px;line-height:1.6;color:${C.soft};">In the meantime, you can see how I've approached similar work in my case studies.</p>
  <div>${button(`${SITE}/#work`, 'See case studies')}</div>
  <p style="margin:22px 0 0;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.soft};">Need me sooner? Call or text <a href="tel:${PHONE_TEL}" style="color:${C.accent};text-decoration:none;">${PHONE}</a>, or just reply to this email.</p>
  <p style="margin:18px 0 0;font-family:${SERIF};font-size:17px;color:${C.ink};">Robert</p>`;
  return shell('Thanks for reaching out. I will reply within one business day.', card(inner));
}

function plainText(d, forLead) {
  if (forLead) {
    return [`Hi ${safeFirst(d.name) || 'there'},`, '',
      'Thanks for reaching out. I read every project inquiry personally and will reply within one business day, usually sooner, with a few times for a short call about your goals.', '',
      `In the meantime, my case studies are at ${SITE}/#work`, '',
      `Need me sooner? Call or text ${PHONE}, or reply to this email.`, '', 'Robert Van Liew', SITE].join('\n');
  }
  return [`${d.intent}`, '', `Name: ${d.name}`, `Email: ${d.email}`, '', d.message].join('\n');
}

function mailFrom() { return process.env.CONTACT_FROM || 'Robert Van Liew <design@robertvanliew.com>'; }
function inboxList() { return (process.env.CONTACT_TO || 'robvanliew@gmail.com').split(',').map((s) => s.trim()).filter(Boolean); }

async function resendSend(apiKey, payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`resend ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

async function formspreeFallback(d) {
  const id = process.env.FORMSPREE_FORM_ID || 'xreroazy';
  const r = await fetch(`https://formspree.io/f/${id}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Origin: SITE, Referer: SITE + '/' },
    body: JSON.stringify({ intent: d.intent, name: d.name, email: d.email, message: d.message, _subject: `${d.intent} · ${d.name}` }),
  });
  if (!r.ok) throw new Error('formspree ' + r.status);
}

// ---------- spam guard ----------
// Bots put scam links in the name field so a confirmation email would carry them to a victim.
// Anything that looks like that is dropped silently (200, no emails) so the bot learns nothing.
const URL_RE = /(https?:\/\/|www\.|\.[a-z]{2,}\/|\.com\b)/i;
const MIN_FILL_MS = 3000;
function spamReason(d, b) {
  const t = Number(b._t);
  if (!Number.isFinite(t) || t < MIN_FILL_MS) return 'too_fast_or_scripted';
  if (URL_RE.test(d.name)) return 'link_in_name';
  if (/@/.test(d.name) || d.name.length > 80 || !/\p{L}/u.test(d.name)) return 'bad_name';
  if (d.message.length < 10 || !/\s/.test(d.message)) return 'too_short';
  if ((d.message.match(/https?:\/\//gi) || []).length > 3) return 'link_spam';
  const words = d.message.split(/\s+/).filter((w) => w.length >= 4);
  const odd = words.filter((w) => /[a-z][A-Z]|[A-Za-z]\d|\d[A-Za-z]/.test(w)).length;
  if (words.length >= 3 && odd / words.length >= 0.5) return 'gibberish';
  return '';
}

// Best-effort per-instance rate limit: 5 messages per address per 10 minutes.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now); hits.set(ip, list);
  return list.length > 5;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method not allowed' }); }
  const b = await readBody(req);

  if (typeof b._gotcha === 'string' && b._gotcha.trim()) return res.status(200).json({ ok: true });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return res.status(429).json({ error: 'too many messages, try again later' });

  const d = {
    intent: INTENTS.includes(b.intent) ? b.intent : 'Just saying hi',
    name: clean(b.name, MAX.name),
    email: clean(b.email, MAX.email),
    message: clean(b.message, MAX.message),
  };
  if (!d.name || !d.message) return res.status(400).json({ error: 'name and message are required' });
  if (!EMAIL_RE.test(d.email)) return res.status(400).json({ error: 'invalid email' });
  const spam = spamReason(d, b);
  if (spam) { console.warn('contact: dropped as spam', spam); return res.status(200).json({ ok: true }); }

  const apiKey = process.env.RESEND_API_KEY;
  const from = mailFrom();
  const to = inboxList();
  const replyTo = process.env.CONTACT_REPLY_TO || 'design@robertvanliew.com';

  let notified = false;
  if (apiKey) {
    try {
      await resendSend(apiKey, {
        from, to, reply_to: d.email,
        subject: `${d.intent} · ${d.name}`,
        html: notificationHtml(d), text: plainText(d, false),
      });
      notified = true;
    } catch (e) { console.error('contact: notification failed', e.message); }
  } else {
    console.error('contact: missing RESEND_API_KEY, using Formspree fallback');
  }

  if (!notified) {
    try { await formspreeFallback(d); }
    catch (e) { console.error('contact: fallback failed', e.message); return res.status(502).json({ error: 'could not send' }); }
    return res.status(200).json({ ok: true, confirmation: false });
  }

  // Confirmation goes to freelance leads only, and is best-effort: the lead already reached the inbox.
  let confirmed = false;
  if (d.intent === FREELANCE) {
    try {
      await resendSend(apiKey, {
        from, to: [d.email], reply_to: replyTo,
        subject: `Thanks for reaching out, ${safeFirst(d.name) || 'there'}`,
        html: confirmationHtml(d), text: plainText(d, true),
      });
      confirmed = true;
    } catch (e) { console.error('contact: confirmation failed', e.message); }
  }

  return res.status(200).json({ ok: true, confirmation: confirmed });
};

// Exposed for the local preview and tests.
module.exports.notificationHtml = notificationHtml;
module.exports.confirmationHtml = confirmationHtml;
module.exports.mailFrom = mailFrom;
module.exports.inboxList = inboxList;
