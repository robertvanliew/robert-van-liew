// Emails for the paid website audit report (sent from api/report.js through Resend).
//   1. buyerEmail: to the customer, their report link plus what to fix first
//   2. saleEmail:  to Robert, a sale notice he can reply to
// Same chrome as the contact emails in api/contact.js: paper background, white card, serif wordmark
// with the blue dot, ink button. Tables, inline styles and web-safe fonts so Gmail, Outlook and
// Apple Mail render it the same. The leading underscore keeps Vercel from deploying it as an endpoint.

const SITE = 'https://www.robertvanliew.com';
const C = { paper: '#F3F5F2', card: '#FFFFFF', ink: '#1F2421', soft: '#4A5258', mute: '#5C646B', rule: '#DDE3E8', accent: '#0A5BD1', tint: '#EEF3FB' };
const SERIF = "Georgia,'Times New Roman',serif";
const SANS = 'Helvetica,Arial,sans-serif';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function shell(preheader, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>Robert Van Liew</title>
<style>@media (max-width:480px){.card{padding:24px 20px 22px !important}.panel{padding:16px 18px !important}}</style></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.paper};">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
<tr><td style="padding:0 4px 16px;font-family:${SERIF};font-size:20px;color:${C.ink};"><a href="${SITE}" style="color:${C.ink};text-decoration:none;">Robert Van Liew<span style="color:${C.accent};">.</span></a></td></tr>
${body}
<tr><td align="center" style="padding:20px 0 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.mute};">
  Design Engineer, Product Designer, New York<br>
  <a href="${SITE}" style="color:${C.mute};text-decoration:underline;">robertvanliew.com</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

const card = (inner) => `<tr><td class="card" style="background:${C.card};border:1px solid ${C.rule};border-radius:12px;padding:32px 32px 28px;">${inner}</td></tr>`;

const row = (label, valueHtml) => `
<tr><td style="padding:12px 0;border-top:1px solid ${C.rule};width:110px;vertical-align:top;font-family:${SANS};font-size:13px;color:${C.mute};">${label}</td>
<td style="padding:12px 0;border-top:1px solid ${C.rule};vertical-align:top;font-family:${SANS};font-size:15px;line-height:1.55;color:${C.ink};">${valueHtml}</td></tr>`;

const button = (href, label) => `<a href="${esc(href)}" style="display:inline-block;background:${C.ink};color:#FFFFFF;font-family:${SANS};font-size:15px;font-weight:600;text-decoration:none;padding:14px 24px;border-radius:8px;">${label}</a>`;

const link = (href, label) => `<a href="${esc(href)}" style="color:${C.accent};text-decoration:underline;">${label}</a>`;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Score panel: the number is the content of this email, so it gets the size. One tinted block, full border.
function scorePanel(r) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.tint};border:1px solid ${C.rule};border-radius:10px;">
<tr><td class="panel" style="padding:20px 24px;">
  <p style="margin:0 0 10px;font-family:${SERIF};font-size:48px;line-height:1;color:${C.ink};">${esc(r.score)}<span style="font-size:20px;color:${C.mute};">/100</span></p>
  <p style="margin:0;font-family:${SANS};font-size:16px;line-height:1.5;color:${C.ink};">Your site is ${esc(r.grade)}.</p>
  <p style="margin:2px 0 0;font-family:${SANS};font-size:14px;line-height:1.5;color:${C.soft};">Judged as a website for ${esc(r.nicheLabel)}. ${plural(r.fixes.length, 'fix', 'fixes')} in your report.</p>
</td></tr></table>`;
}

function topFixes(r) {
  const top = r.fixes.slice(0, 3);
  if (!top.length) return `<p style="margin:24px 0 0;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.soft};">Nothing needs fixing right now. Your report lists everything that is already working.</p>`;
  const items = top.map((f, i) => `<tr>
    <td style="width:28px;padding:10px 0;border-top:1px solid ${C.rule};vertical-align:top;font-family:${SERIF};font-size:17px;line-height:1.4;color:${C.accent};">${i + 1}</td>
    <td style="padding:10px 0;border-top:1px solid ${C.rule};vertical-align:top;font-family:${SANS};font-size:15px;line-height:1.55;color:${C.ink};">${f.area ? `<span style="font-size:13px;color:${C.mute};">${esc(f.area)}</span><br>` : ''}${esc(f.text)}</td></tr>`).join('');
  const more = r.fixes.length > top.length ? `<p style="margin:10px 0 0;font-family:${SANS};font-size:14px;color:${C.soft};">Plus ${plural(r.fixes.length - top.length, 'more fix', 'more fixes')}, and paste-ready text for each, in your report.</p>` : '';
  return `<h2 style="margin:28px 0 8px;font-family:${SERIF};font-size:20px;line-height:1.3;font-weight:400;color:${C.ink};">Fix these first</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${items}</table>${more}`;
}

// r is the audit result, or null when the site could not be loaded when the report opened.
function buyerEmail({ link: reportLink, host, r }) {
  const inner = `
  <h1 style="margin:0 0 12px;font-family:${SERIF};font-size:28px;line-height:1.2;font-weight:400;color:${C.ink};">Your audit for ${esc(host)} is ready</h1>
  <p style="margin:0 0 24px;font-family:${SANS};font-size:16px;line-height:1.6;color:${C.soft};">Thanks for buying the full report. It has every fix, text you can paste straight into your site, and a button to save it as a PDF. The link below keeps working, so you can come back to it any time.</p>
  ${r ? scorePanel(r) : ''}
  <div style="margin:24px 0 0;">${button(reportLink, 'Open your full report')}</div>
  ${r ? topFixes(r) : `<p style="margin:20px 0 0;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.soft};">Your site did not load when the report first opened. Open the link in a few minutes and it will run again.</p>`}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:28px;"><tr><td style="border-top:1px solid ${C.rule};padding-top:24px;">
    <h2 style="margin:0 0 8px;font-family:${SERIF};font-size:20px;line-height:1.3;font-weight:400;color:${C.ink};">Rather have me make the fixes?</h2>
    <p style="margin:0;font-family:${SANS};font-size:15px;line-height:1.6;color:${C.soft};">Your $29 is credited toward any of my services, from a Fix Sprint (from $950) to a new custom website (from $3,500). Reply to this email with what you need, or ${link(`${SITE}/website-audit#fix-it`, 'see what I can fix')}.</p>
  </td></tr></table>
  <p style="margin:24px 0 0;font-family:${SERIF};font-size:17px;color:${C.ink};">Robert</p>`;

  const pre = r ? `Score ${r.score}/100, ${plural(r.fixes.length, 'fix', 'fixes')} in your report. The link keeps working.` : 'Your full website audit report. The link keeps working.';
  const text = [
    `Your audit for ${host} is ready`, '',
    'Thanks for buying the full report. It has every fix, text you can paste straight into your site, and a button to save it as a PDF. The link keeps working.', '',
    r ? `Score: ${r.score}/100. Your site is ${r.grade}, judged as a website for ${r.nicheLabel}.` : 'Your site did not load when the report first opened. Open the link in a few minutes and it will run again.',
    '', `Open your full report: ${reportLink}`, '',
    ...(r && r.fixes.length ? ['Fix these first:', ...r.fixes.slice(0, 3).map((f, i) => `${i + 1}. ${f.text}`), ''] : []),
    'Rather have me make the fixes? Your $29 is credited toward any of my services, from a Fix Sprint (from $950) to a new custom website (from $3,500). Reply to this email with what you need.', '',
    'Robert Van Liew', SITE,
  ].join('\n');
  return { subject: `Your website audit report for ${host}`, html: shell(pre, card(inner)), text };
}

function saleEmail({ link: reportLink, host, url, niche, nicheLabel, buyer, amount, r, test }) {
  const inner = `
  <h1 style="margin:0 0 6px;font-family:${SERIF};font-size:26px;line-height:1.2;font-weight:400;color:${C.ink};">Audit report sold for ${esc(amount)}</h1>
  <p style="margin:0 0 16px;font-family:${SANS};font-size:14px;line-height:1.5;color:${C.soft};">${buyer ? `${esc(buyer)} bought the full report for ${esc(host)}.` : `Someone bought the full report for ${esc(host)}.`}${test ? ' This was a sandbox test, so no real money moved.' : ''}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
    ${row('Website', link(url, esc(host)))}
    ${row('Industry', esc(nicheLabel || niche))}
    ${buyer ? row('Buyer', `<a href="mailto:${esc(buyer)}" style="color:${C.accent};text-decoration:none;">${esc(buyer)}</a>`) : ''}
    ${row('Score', r ? `${esc(r.score)}/100, ${esc(r.grade)}` : 'The site did not load when the report opened')}
    ${r ? row('Fixes', esc(plural(r.fixes.length, 'fix', 'fixes'))) : ''}
  </table>
  <div style="margin-top:22px;">${buyer ? button(`mailto:${buyer}?subject=${encodeURIComponent(`Your website audit for ${host}`)}`, 'Reply to the buyer') : button(reportLink, 'Open their report')}</div>
  <p style="margin:16px 0 0;font-family:${SANS};font-size:13px;line-height:1.6;color:${C.mute};">${buyer ? `${link(reportLink, 'Open their report')}. Hitting reply on this email also goes to the buyer. ` : ''}They were sent their report link. The $29 is credited if they hire you.</p>`;

  const text = [
    `${test ? '[Sandbox test] ' : ''}Audit report sold for ${amount}`, '',
    `Website: ${url}`, `Industry: ${nicheLabel || niche}`, `Buyer: ${buyer || 'unknown'}`,
    r ? `Score: ${r.score}/100, ${r.grade}, ${plural(r.fixes.length, 'fix', 'fixes')}` : 'Score: the site did not load when the report opened',
    `Report: ${reportLink}`, '', buyer ? 'Reply to this email to reach the buyer.' : '',
  ].join('\n');
  return { subject: `Audit report sold: ${host} (${amount})`, html: shell(`${host}, ${amount}${buyer ? `, ${buyer}` : ''}`, card(inner)), text };
}

module.exports = { buyerEmail, saleEmail };
