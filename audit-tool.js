// Website audit tool: shared by /website-audit and /music-website-audit.
// Free audit -> api/audit.js. $29 unlock -> api/checkout.js (Stripe). Paid report -> api/report.js.
// "Have Robert fix it" requests -> api/contact.js.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var loadedAt = Date.now();
  var form = $('audit-form');
  if (!form) return;
  var input = $('url');
  var nicheSel = $('niche');
  var btn = $('audit-btn');
  var status = $('status');
  var result = $('result');
  var source = form.getAttribute('data-source') || location.pathname;
  var last = null;
  var paid = false;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setStatus(el, msg, isError) { el.textContent = msg || ''; el.classList.toggle('error', !!isError); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function render(r) {
    last = r;
    var host = r.finalUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
    $('score').firstChild.nodeValue = String(r.score);
    var g = $('grade');
    g.textContent = cap(r.grade);
    $('site-line').textContent = host + ' · judged as ' + (/^[A-Z][A-Z]/.test(r.nicheLabel) ? r.nicheLabel : r.nicheLabel.charAt(0).toLowerCase() + r.nicheLabel.slice(1)) + (r.platform ? ', built with ' + r.platform : '') + (r.status >= 400 ? '. The page returned an error (HTTP ' + r.status + ').' : '');

    var fixes = $('fixes'); fixes.textContent = '';
    if (!r.fixes.length) fixes.appendChild(el('li', '', 'Nothing major. This site covers what ' + r.goal + ' needs.'));
    r.fixes.forEach(function (f) {
      var li = el('li'); var d = el('div'); d.appendChild(el('span', 'area', f.area)); d.appendChild(document.createTextNode(f.text)); li.appendChild(d); fixes.appendChild(li);
    });
    var locked = r.locked || [];
    locked.forEach(function (area) {
      var li = el('li', 'locked'); var d = el('div'); d.appendChild(el('span', 'area', area + ' · in the full report'));
      d.appendChild(el('span', 'bar')); d.appendChild(el('span', 'bar')); li.appendChild(d);
      li.setAttribute('aria-label', 'Locked fix about ' + area.toLowerCase() + ', included in the full report');
      fixes.appendChild(li);
    });
    $('fix-heading').textContent = paid ? 'Every fix, in order' : 'Fix first';

    var working = $('working'); working.textContent = '';
    if (r.working.length) r.working.forEach(function (w) { working.appendChild(el('li', '', w)); });
    else working.appendChild(el('li', '', 'Very little of the checklist was found.'));

    // Unlock box: shown on the free view whenever there is anything left to sell.
    var unlock = $('unlock');
    if (!paid && r.totalFixes > 0) {
      $('unlock-title').textContent = locked.length
        ? 'Unlock ' + locked.length + ' more fix' + (locked.length === 1 ? '' : 'es') + ', plus paste-ready fixes'
        : 'Get paste-ready fixes for ' + host;
      unlock.hidden = false;
    } else unlock.hidden = true;

    // Paid extras.
    $('paid-bar').hidden = !paid;
    $('paste').hidden = !(paid && r.paste);
    if (paid && r.paste) renderPaste(r.paste);

    result.hidden = false;
    var meter = $('meter');
    meter.style.setProperty('--v', '0');
    requestAnimationFrame(function () { requestAnimationFrame(function () { meter.style.setProperty('--v', String(r.score / 100)); }); });
    g.focus({ preventScroll: true });
    result.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  function renderPaste(p) {
    var box = $('paste-items'); box.textContent = '';
    [['Page title', p.title], ['Search description', p.description], ['Main headline (H1)', p.h1],
     ['Main button', p.cta + (p.formFields ? '\nForm fields: ' + p.formFields : '')],
     ['Structured data (paste before </head>)', p.jsonld]].forEach(function (row) {
      var item = el('div', 'paste-item');
      var head = el('div', 'paste-head'); head.appendChild(el('span', '', row[0]));
      var c = el('button', 'copy', 'Copy'); c.type = 'button';
      var pre = el('pre', '', row[1]);
      c.addEventListener('click', function () {
        (navigator.clipboard ? navigator.clipboard.writeText(row[1]) : Promise.reject()).then(function () {
          c.textContent = 'Copied'; setTimeout(function () { c.textContent = 'Copy'; }, 1600);
        }, function () { c.textContent = 'Select and copy'; });
      });
      head.appendChild(c); item.appendChild(head); item.appendChild(pre); box.appendChild(item);
    });
  }

  async function run(url, niche) {
    if (!url) { setStatus(status, 'Enter your website address.', true); input.focus(); return; }
    paid = false;
    btn.disabled = true; btn.textContent = 'Checking…';
    setStatus(status, 'Loading ' + url.replace(/^https?:\/\//, '') + ' and running the checks…');
    try {
      var res = await fetch('/api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ url: url, niche: niche }) });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok) throw new Error(data.error || 'Something went wrong. Try again in a moment.');
      setStatus(status, '');
      render(data);
      var q = new URL(location.href); q.searchParams.set('url', url); q.searchParams.set('niche', niche);
      q.searchParams.delete('canceled'); q.searchParams.delete('session_id'); history.replaceState(null, '', q);
    } catch (e) {
      result.hidden = true;
      setStatus(status, e.message, true);
    } finally {
      btn.disabled = false; btn.textContent = 'Run the audit';
    }
  }

  async function loadReport(id) {
    setStatus(status, 'Loading your full report…');
    try {
      var res = await fetch('/api/report?session_id=' + encodeURIComponent(id), { headers: { Accept: 'application/json' } });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load the report. Reload the page in a moment.');
      paid = true;
      input.value = data.finalUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
      if (nicheSel) nicheSel.value = data.niche;
      setStatus(status, '');
      render(data);
      if (data.email) { var le = $('lead-email'); if (le && !le.value) le.value = data.email; }
    } catch (e) {
      setStatus(status, e.message, true);
    }
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); run(input.value.trim(), nicheSel ? nicheSel.value : 'other'); });

  // ---------- $29 unlock ----------
  var buy = $('buy-btn');
  if (buy) buy.addEventListener('click', async function () {
    if (!last) return;
    var bs = $('buy-status');
    buy.disabled = true; buy.textContent = 'Opening checkout…'; setStatus(bs, '');
    try {
      var res = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ url: last.finalUrl, niche: last.niche }) });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.url) throw new Error(data.error || 'Could not start checkout. Try again in a moment.');
      location.href = data.url;
    } catch (err) {
      setStatus(bs, err.message, true);
      buy.disabled = false; buy.textContent = 'Get the full report for $29';
    }
  });

  var printBtn = $('print-btn');
  if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

  // ---------- "Ask about this" buttons prefill the request form ----------
  var leadForm = $('lead-form');
  Array.prototype.forEach.call(document.querySelectorAll('[data-service]'), function (b) {
    b.addEventListener('click', function () {
      if (!leadForm) return;
      leadForm.elements.service.value = b.getAttribute('data-service');
      $('lead').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      setTimeout(function () { leadForm.elements.name.focus({ preventScroll: true }); }, reduce ? 0 : 350);
    });
  });

  // ---------- "Have Robert fix it" → the contact pipeline (freelance lead, with confirmation) ----------
  if (leadForm) {
    var leadBtn = $('lead-btn');
    var leadStatus = $('lead-status');
    leadForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      var name = leadForm.elements.name.value.trim();
      var email = leadForm.elements.email.value.trim();
      if (name.length < 2) { setStatus(leadStatus, 'Add your name.', true); leadForm.elements.name.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setStatus(leadStatus, 'Add a valid email so I can reply.', true); leadForm.elements.email.focus(); return; }
      var service = leadForm.elements.service.value;
      var site = (leadForm.elements.website.value.trim() || (last ? last.finalUrl : '')).slice(0, 300);
      var note = leadForm.elements.note.value.trim();
      var lines = ['Service: ' + service];
      if (site) lines.push('Website: ' + site);
      if (last) {
        lines.push('', 'Audit (' + last.nicheLabel + '): ' + last.score + '/100, ' + last.grade + (last.platform ? ', built with ' + last.platform : '') + (paid ? '. Paid for the full report.' : '.'));
        lines.push('Fixes:');
        last.fixes.forEach(function (f, i) { lines.push((i + 1) + '. ' + f.text); });
        if (last.locked && last.locked.length) lines.push('+ ' + last.locked.length + ' more in the full report.');
      }
      if (note) lines.push('', 'Their note:', note);
      lines.push('', 'Sent from robertvanliew.com' + source);
      leadBtn.disabled = true; leadBtn.textContent = 'Sending…'; setStatus(leadStatus, '');
      try {
        var res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ intent: 'Freelance / contract project', name: name, email: email, message: lines.join('\n').slice(0, 4900), _gotcha: leadForm.elements._gotcha.value, _t: Date.now() - loadedAt }) });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not send. Try again in a moment.');
        leadForm.hidden = true;
        var done = $('lead-done'); done.hidden = false; done.focus();
      } catch (err) {
        setStatus(leadStatus, cap(err.message), true);
        leadBtn.disabled = false; leadBtn.textContent = 'Send request';
      }
    });
  }

  // ---------- start-up: paid report, canceled checkout, or a shared link ----------
  var params = new URLSearchParams(location.search);
  var sid = params.get('session_id');
  var preNiche = params.get('niche');
  if (nicheSel && preNiche && nicheSel.querySelector('option[value="' + preNiche.replace(/[^a-z]/g, '') + '"]')) nicheSel.value = preNiche;
  if (params.get('canceled')) { var n = $('notice'); if (n) { n.textContent = 'Checkout was canceled and you were not charged. Your free results are below.'; n.hidden = false; } }
  if (sid) loadReport(sid);
  else if (params.get('url')) { input.value = params.get('url').slice(0, 500); run(input.value.trim(), nicheSel ? nicheSel.value : 'other'); }
})();
