/* Email and text sign-ups: the welcome offer pop-up, the footer form and a card in the guides.
   One file, loaded after the page, with its own styles; photos load only when they are about to be seen.
   Computers: a full-screen photo and one question. Phones, and visitors from ads: a small card that leaves the
   page usable, and the full screen only once the visitor taps it. Closing leaves a small tab to come back to.
   What somebody picks is used in the browser to show one test. It is never sent, stored or counted.
   Settings come from site.config.json through the script tag. Nothing about the page being read is sent.
   Add ?welcome=1 to a page address to open the pop-up straight away for a look. */
(function () {
  'use strict';
  var tag = document.currentScript || document.querySelector('script[data-signup]'), S = {};
  try { S = JSON.parse(tag.getAttribute('data-signup')); } catch (e) { return; }
  var O = S.offer, doc = document, root = doc.documentElement;
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  var step = function (n, d) { if (window.epStep) window.epStep(n, d); };
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var OK = 'You agree to receive marketing emails from Express Pathology. Unsubscribe any time. <a href="/privacy-policy">Privacy policy</a>';
  var OFF = O && (O.amount ? '$' + O.amount : O.pct + '% ').trim();
  var TERMS = O && OFF + ' off the tests in your first order on this website, when they total $' + O.min + ' or more. One per person, valid for ' + O.days + ' days after you join. The nurse visit fee is not discounted. Not with any other offer. <a href="/welcome-offer">Full terms</a>';

  // ---------- Styles ----------
  var css = doc.createElement('style');
  css.textContent = [
    '.wo,.wo *,.sj,.sj *,.wo-tab,.wo-tab *{box-sizing:border-box}',
    '.wo{--ink:#12110F;position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:#1D6E9B;color:#fff;font-family:Figtree,system-ui,sans-serif;font-size:17px;line-height:1.45;z-index:70}.wo::backdrop{background:#12110F}',
    '.wo[open]{animation:wo-in .4s ease}@keyframes wo-in{from{opacity:0}}@keyframes wo-up{from{opacity:0;transform:translateY(14px)}}',
    '.wo-pic{position:absolute;inset:0;overflow:hidden}.wo-pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:72% 42%;opacity:0;transform:scale(1.035);transition:opacity .55s ease,transform 1.4s cubic-bezier(.2,.7,.2,1)}.wo-pic img.on{opacity:1;transform:none}',
    '.wo-pic:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(2,42,74,.78),rgba(2,42,74,.6) 34%,rgba(2,42,74,0) 62%)}',
    '.wo-in{position:relative;height:100%;overflow:auto;display:flex;flex-direction:column;padding:clamp(18px,4.2vh,44px) clamp(20px,5.2vw,84px)}',
    '.wo-logo{flex:none;font-family:"Instrument Sans",system-ui,sans-serif;font-weight:600;font-size:25px;letter-spacing:-.045em;line-height:1}.wo-logo i{display:inline-block;width:.33em;height:.33em;border-radius:50%;background:#F2A981;margin-left:.06em}',
    '.wo-b{width:min(600px,100%);margin:auto 0;padding:14px 0}.wo-b>*{animation:wo-up .5s cubic-bezier(.2,.8,.2,1) backwards}',
    '.wo p{margin:0}.wo-h{margin:0;font-family:"Instrument Sans",system-ui,sans-serif;font-weight:500;font-size:clamp(40px,min(5.6vw,10vh),84px);line-height:.98;letter-spacing:-.045em;text-wrap:balance;outline:0}',
    '.wo-l{margin-top:clamp(10px,2.4vh,22px)!important;font-size:clamp(17px,2.6vh,21px)}',
    '.wo-q{display:grid;grid-template-columns:1fr 1fr;gap:0 26px;margin-top:clamp(8px,2vh,18px)}.wo-q button{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:clamp(46px,8vh,64px);padding:0;border:0;border-bottom:1px solid rgba(255,255,255,.45);background:none;color:#fff;font:500 clamp(18px,3vh,23px)/1.15 "Instrument Sans",system-ui,sans-serif;letter-spacing:-.02em;text-align:left;cursor:pointer;transition:padding .25s,border-color .25s}.wo-q button:after{content:"";flex:none;width:9px;height:9px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg);margin-right:4px}.wo-q button:hover,.wo-q button:focus-visible{border-color:#fff;padding-left:12px}',
    '.wo-f{margin-top:clamp(10px,2.2vh,18px)!important;font-size:13px;line-height:1.45;color:rgba(255,255,255,.92);max-width:62ch}.wo a,.sj a{color:inherit;text-decoration:underline}',
    '.wo-x{position:absolute;right:max(16px,2vw);top:max(14px,2.4vh);z-index:3;width:48px;height:48px;border:0;border-radius:50%;background:#fff;color:var(--ink);cursor:pointer;display:grid;place-items:center}',
    '.wo-no{margin-top:clamp(4px,1.4vh,12px);min-height:44px;padding:0;border:0;background:none;color:#fff;font:600 15px/1.2 Figtree,system-ui,sans-serif;text-decoration:underline;cursor:pointer}',
    '.wo :focus-visible{outline:3px solid #F2A981;outline-offset:3px}.wo-h:focus-visible,.wo-r input:focus-visible{outline:0}',
    // The price of the test in the photo, with the offer taken off
    '.wo-tag{position:absolute;right:max(20px,3vw);bottom:max(20px,4vh);z-index:2;padding:14px 20px 15px;border-radius:18px;background:#fff;color:var(--ink);opacity:0;transform:translateY(10px);transition:.35s;pointer-events:none}.wo-tag.on{opacity:1;transform:none}.wo-tag span{display:block;font-size:14.5px;font-weight:600}.wo-tag b,.wo-pr b{font-family:"Instrument Sans",system-ui,sans-serif;font-weight:600;letter-spacing:-.03em}.wo-tag b{font-size:26px;line-height:1.15}.wo-tag s{margin-left:8px;color:#5F5C57;font-size:16px}',
    '.wo-pr{display:flex;align-items:baseline;gap:12px;margin-top:clamp(8px,2vh,18px)!important;font-size:17px}.wo-pr b{font-size:clamp(34px,6vh,50px);line-height:1}.wo-pr s{font-size:21px;opacity:.85}',
    '.wo label,.sj label{display:block;font-size:15px;font-weight:600;margin-bottom:8px}.wo form{margin-top:clamp(14px,3vh,28px)}',
    '.wo-r{display:flex;align-items:center;gap:6px;height:62px;padding:0 7px 0 24px;border-radius:999px;background:#fff;max-width:520px}.wo-r:focus-within{box-shadow:0 0 0 4px rgba(242,169,129,.9)}.wo-r input{flex:1;min-width:0;height:100%;border:0;outline:0;background:none;font:inherit;font-size:18px;color:var(--ink)}.wo-r input::placeholder{color:#6B6862}',
    '.wo-r button,.wo-go{flex:none;display:inline-flex;align-items:center;justify-content:center;height:48px;padding:0 24px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:600 16px/1 Figtree,system-ui,sans-serif;cursor:pointer}.wo a.wo-go{background:#fff;color:var(--ink);height:56px;font-size:17px;padding:0 28px;text-decoration:none}.wo button[disabled]{opacity:.6}',
    '.wo-s{margin-top:10px!important;font-size:15px;font-weight:600}.wo-s:empty{display:none}.wo .hp,.sj .hp{position:absolute;left:-9999px;width:1px;height:1px}',
    // The code, on the label of a blood tube
    '.wo-c{display:flex;align-items:stretch;margin-top:clamp(14px,3vh,26px);max-width:470px;border-radius:16px;overflow:hidden;background:#fff;color:var(--ink)}.wo-cap{flex:none;width:38px;background:#F2A981}.wo-lb{flex:1;min-width:0;padding:14px 16px 15px}.wo-lb small{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:#5F5C57}.wo-lb b{display:block;margin-top:2px;font:600 34px/1.15 "Instrument Sans",system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap}.wo-bars{display:block;height:20px;margin-top:9px;width:100%;max-width:250px}',
    '.wo-cp{align-self:center;margin-right:12px;height:44px;padding:0 16px;border:1px solid #E3E3E0;border-radius:999px;background:#fff;color:var(--ink);font:600 15px/1 Figtree,system-ui,sans-serif;cursor:pointer}.wo-e{display:flex;flex-wrap:wrap;align-items:center;gap:6px 24px;margin-top:clamp(14px,3vh,26px)}.wo-e .wo-no{margin:0}',
    // The card: phones and visitors from ads. The page behind stays usable.
    '.wo-card{position:fixed;z-index:60;right:16px;bottom:16px;width:min(420px,calc(100vw - 16px));border-radius:26px;overflow:hidden;background:#1583AE;color:#fff;font-family:Figtree,system-ui,sans-serif;box-shadow:0 24px 60px -14px rgba(2,42,74,.6);animation:wo-up .5s cubic-bezier(.2,.8,.2,1)}.wo-card,.wo-card *{box-sizing:border-box}.wo-card>img{position:absolute;inset:0 0 0 15%;width:100%;height:100%;object-fit:cover;object-position:0 40%;-webkit-mask-image:linear-gradient(90deg,transparent,#000 24%);mask-image:linear-gradient(90deg,transparent,#000 24%)}.wo-card:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(2,42,74,.74),rgba(2,42,74,.5) 52%,rgba(2,42,74,.1))}',
    '.wo-ci{position:relative;z-index:1;padding:20px 0 14px 20px}.wo-ci strong{display:block;max-width:250px;font:500 29px/1.02 "Instrument Sans",system-ui,sans-serif;letter-spacing:-.04em}.wo-ci p{margin:9px 0 0;font-size:15.5px}.wo-ci .wo-ct{margin-top:10px;padding-right:18px;font-size:12.5px;color:rgba(255,255,255,.92)}.wo-ct a{color:inherit}',
    '.wo-ch{display:flex;gap:7px;margin-top:11px;padding:3px 18px 3px 0;overflow-x:auto;scrollbar-width:none}.wo-ch::-webkit-scrollbar{display:none}.wo-ch button{flex:none;height:44px;padding:0 17px;border:0;border-radius:999px;background:#fff;color:#12110F;font:600 15px/1 Figtree,system-ui,sans-serif;cursor:pointer}.wo-card .wo-x{top:10px;right:10px;width:44px;height:44px;background:rgba(255,255,255,.94)}.wo-card :focus-visible,.wo-tab :focus-visible{outline:3px solid #F2A981;outline-offset:2px}',
    // After closing: a small tab to come back to
    '.wo-tab{position:fixed;z-index:39;left:16px;bottom:16px;display:flex;align-items:center;border-radius:999px;background:#12110F;color:#fff;box-shadow:0 12px 30px -10px rgba(18,17,15,.6);animation:wo-up .4s ease}.wo-tab button{height:46px;border:0;background:none;color:inherit;font:600 15px/1 Figtree,system-ui,sans-serif;cursor:pointer}.wo-tab .wo-re{padding:0 4px 0 18px}.wo-tab .wo-cl{width:44px;display:grid;place-items:center}',
    '@media (max-width:759px){.wo-pic img{object-position:50% 100%}.wo-pic:after{background:linear-gradient(180deg,rgba(2,42,74,.72),rgba(2,42,74,.58) 48%,rgba(2,42,74,0) 68%)}.wo-in{padding:20px 20px calc(16px + env(safe-area-inset-bottom))}.wo-b{margin:0;padding:22px 0 0}.wo-h{font-size:clamp(34px,10.4vw,46px)}.wo-l{font-size:17px}.wo-q{grid-template-columns:1fr;margin-top:10px}.wo-q button{min-height:46px;font-size:19px}.wo-0 .wo-no{display:none}.wo-tag{display:none}.wo-pr{margin-top:12px!important}.wo-pr b{font-size:38px}.wo form{margin-top:16px}.wo-1 label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.wo-r{height:58px;padding-left:20px}.wo-r button{height:46px;padding:0 19px}.wo-f{font-size:12.5px;margin-top:11px!important}.wo-x{right:12px;top:10px}.wo-lb b{font-size:clamp(22px,7.2vw,28px)}.wo-cap{width:26px}.wo-lb{padding:11px 12px 12px}.wo-card{right:8px;bottom:calc(8px + env(safe-area-inset-bottom))}.wo-tab{left:12px;bottom:calc(84px + env(safe-area-inset-bottom))}}',
    '@media (prefers-reduced-motion:reduce){.wo[open],.wo-b>*,.wo-card,.wo-tab{animation:none}.wo-pic img,.wo-tag,.wo-q button{transition:none;transform:none}}',
    // Footer and guide forms
    '.sj{position:relative}.sj strong{display:block;font-family:"Instrument Sans",system-ui,sans-serif;font-weight:500;font-size:28px;line-height:1.1;letter-spacing:-.03em}.sj-r{display:flex;flex-wrap:wrap;gap:8px}.sj-r[hidden]{display:none!important}.sj input[type=email]{flex:1 1 190px;min-width:0;height:52px;border:1px solid #D3D3CF;border-radius:999px;padding:0 20px;font:inherit;font-size:16px;background:#fff;color:#12110F}.sj button{flex:none;height:52px;border:0;border-radius:999px;padding:0 24px;font:inherit;font-weight:600;cursor:pointer}.sj p{margin:0}.sj-f{font-size:13px;line-height:1.45}.sj-s{font-weight:600}.sj-s:empty{display:none}',
    '.sj-foot{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,480px);gap:14px 48px;align-items:center;padding-bottom:44px;border-bottom:1px solid #2C4840}.sj-foot strong{color:#fff}.sj-foot .sj-d{margin-top:8px;font-size:16px;color:#C5D1CA}.sj-foot button{background:#F2A981;color:#1C2420}.sj-foot .sj-f{grid-column:1/-1;color:#A9BAB1}.sj-foot .sj-s{color:#fff;margin-top:10px}',
    '.sj-guide{margin:36px 0;padding:28px;border-radius:22px;background:#F2F2F0;color:#12110F;display:grid;gap:14px}.sj-guide .sj-d{margin-top:8px;font-size:16.5px;color:#3F3C38}.sj-guide button{background:#12110F;color:#fff}.sj-guide .sj-f{color:#5F5C57}',
    '@media (max-width:759px){.sj-foot{grid-template-columns:minmax(0,1fr)}.sj strong{font-size:25px}.sj-guide{padding:22px 18px}.sj button{padding:0 20px}}'
  ].join('');
  doc.head.appendChild(css);

  // ---------- Shared ----------
  function send(body) {
    return fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ''); return j; }); });
  }
  var oops = function (e) { return (e && e.message && !/fetch|network|load failed/i.test(e.message) && e.message) || 'That did not go through. Please try again.'; };
  // What people see is the short code from the settings. The personal code behind it (tied to the email address) stays on
  // the device and is what the checkout sends. A code with other terms than today's offer is shown as it is.
  function name(j) { return O && O.code && (j.bonus || 0) === (O.amount || 0) && (j.pct || 0) === (O.amount ? 0 : O.pct) ? O.code : j.code; }
  function keep(email, j) {
    set('ep-lead-email', email); // fills in the email at checkout
    if (j.code) set('ep-wo-code', JSON.stringify({ code: j.code, until: j.until, pct: j.pct, bonus: j.bonus, min: j.min, email: email }));
  }
  var day = function (t) { return new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }); };
  var HP = '<input class="hp" type="text" name="company_website" tabindex="-1" autocomplete="off" aria-hidden="true">';

  // ---------- Footer and guide forms ----------
  function form(kind, title, text) {
    var f = doc.createElement('form'); f.className = 'sj sj-' + kind; f.noValidate = true; f.setAttribute('aria-label', 'Join our email list');
    f.innerHTML = '<div><strong></strong><p class="sj-d"></p></div><div><div class="sj-r"><label class="sr-only" for="sj-' + kind + '">Email address</label><input id="sj-' + kind + '" type="email" name="email" required autocomplete="email" placeholder="you@example.com">' + HP + '<button type="submit">' + (O ? 'Get my code' : 'Join') + '</button></div><p class="sj-s" role="status" aria-live="polite"></p></div><p class="sj-f">' + OK + (O ? '. ' + TERMS : '') + '</p>';
    f.querySelector('strong').textContent = title; f.querySelector('.sj-d').textContent = text;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var out = f.querySelector('.sj-s'), b = f.querySelector('button'), m = f.elements.email, v = m.value.trim();
      if (!EMAIL.test(v)) { out.textContent = 'Please enter a valid email address.'; m.focus(); return; }
      b.disabled = true; out.textContent = '';
      send({ email: v, from: kind === 'foot' ? 'footer' : 'guide', company_website: f.elements.company_website.value }).then(function (j) {
        keep(v, j); f.querySelector('.sj-r').hidden = true;
        out.textContent = j.code ? 'You have joined. Your code is ' + name(j) + ', for use by ' + day(j.until) + '. It is applied for you at checkout on this device.' : 'You have joined our email list.';
        step('Email list: joined', { from: kind });
      }).catch(function (x) { b.disabled = false; out.textContent = oops(x); });
    });
    return f;
  }
  var cols = doc.querySelector('.site-footer .footer-cols');
  if (cols) cols.parentNode.insertBefore(O ? form('foot', OFF + ' off your first test.', 'Join our emails and use it within ' + O.days + ' days, when your tests total $' + O.min + ' or more.') : form('foot', 'Better informed, by email.', 'Testing tips, new tests and the occasional offer.'), cols);
  var heads = S.guide ? doc.querySelectorAll('.prose h2') : [];
  if (heads.length > 2) heads[2].parentNode.insertBefore(form('guide', 'Still reading up?', O ? 'Join our emails and keep ' + OFF + ' off a first order of $' + O.min + ' or more for the next ' + O.days + ' days.' : 'Join our emails for testing tips and the occasional offer.'), heads[2]);

  // A link in a welcome email carries the personal code (?welcome=EP-...). Keep it for the checkout and tidy the address.
  // The day and the value are in the code itself; the server checks it against the email address at checkout.
  (function () {
    var at = new URL(location.href), c = (at.searchParams.get('welcome') || '').toUpperCase(), AB = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', m = /^EP-?([0-9A-HJKMNP-TV-Z]{5})-?([0-9A-HJKMNP-TV-Z]{6})$/.exec(c);
    if (at.searchParams.has('welcome') && at.searchParams.get('welcome') !== '1') { at.searchParams.delete('welcome'); try { history.replaceState(history.state, '', at.pathname + at.search + at.hash); } catch (e) {} }
    if (!m || !O) return;
    var day0 = 0; m[1].slice(0, 3).split('').forEach(function (x) { day0 = day0 * 32 + AB.indexOf(x); });
    var until = Date.UTC(2026, 0, 1) + (day0 + O.days + 1) * 864e5 - 11 * 36e5 - 1000, full = 'EP-' + m[1] + '-' + m[2], had = null;
    try { had = JSON.parse(get('ep-wo-code') || 'null'); } catch (e) {}
    if (until > Date.now() && !(had && had.code === full)) set('ep-wo-code', JSON.stringify({ code: full, until: until, pct: AB.indexOf(m[1][3]), bonus: AB.indexOf(m[1][4]), min: O.min }));
  })();

  // ---------- Pop-up ----------
  if (!O || !S.popup || !S.ask || !S.ask.length || typeof HTMLDialogElement === 'undefined') return;
  var q = new URLSearchParams(location.search), look = q.get('welcome') === '1', wide = window.matchMedia('(min-width: 760px)');
  var dlg = null, card = null, tab = null, back = null, now = S.here || null, email = '', J = null;
  var money = function (n) { return '$' + (Math.round(n * 100) % 100 ? n.toFixed(2) : String(Math.round(n))); };
  var less = function (t) { return money(O.amount ? t.p - O.amount : Math.round(t.p * (100 - O.pct)) / 100); };
  var src = function (k) { return '/assets/img/offer/' + k + (wide.matches ? '-w' : '-t') + '.webp'; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var X = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14"/></svg>';
  var FIRST = S.here ? OFF + ' off this test.' : OFF + ' off your first blood test.';
  var SHORT = 'First order on this website, on tests totalling $' + O.min + ' or more. <a href="/welcome-offer">Full terms</a>';
  try { J = JSON.parse(get('ep-wo-code') || 'null'); if (J && J.until < Date.now()) J = null; } catch (e) {}

  function photo(k) { // fades to the photo for one answer
    var box = dlg && dlg.querySelector('.wo-pic'); if (!box) return;
    var im = box.querySelector('[data-k="' + k + '"]');
    if (!im) { im = new Image(); im.alt = ''; im.setAttribute('data-k', k); im.src = src(k); box.appendChild(im); }
    var on = function () { if (box.getAttribute('data-now') !== k) return; [].forEach.call(box.children, function (c) { c.classList.toggle('on', c === im); }); };
    box.setAttribute('data-now', k); if (im.complete && im.naturalWidth) requestAnimationFrame(on); else { im.onload = on; im.onerror = on; }
  }
  function price(t) { // the test in the photo and its price with the offer
    var el = dlg.querySelector('.wo-tag'); if (!t) { el.classList.remove('on'); return; }
    el.innerHTML = '<span>' + esc(t.t) + '</span><b>' + less(t) + '</b><s>' + money(t.p) + '</s>'; el.classList.add('on');
  }
  function show(name, html) {
    var b = dlg.querySelector('.wo-b'); dlg.className = 'wo wo-' + name; b.innerHTML = html; price(null);
    dlg.querySelector('.wo-in').scrollTop = 0;
    var h = b.querySelector('.wo-h'); h.id = 'wo-h'; h.tabIndex = -1; h.focus({ preventScroll: true });
    return b;
  }
  function close(how) {
    if (!dlg) return;
    var d = dlg; dlg = null; d.close(); d.remove(); root.style.overflow = '';
    if (back && back.focus) back.focus({ preventScroll: true });
    step('Welcome offer: closed', { how: how }); later();
  }
  // Closing does not lose the offer: a small tab stays on the page, and can be closed too
  function later() {
    if (tab || get('ep-wo-off')) return;
    tab = doc.createElement('div'); tab.className = 'wo-tab';
    tab.innerHTML = '<button type="button" class="wo-re">' + (J ? 'Your ' + OFF + ' code' : OFF + ' off your first test') + '</button><button type="button" class="wo-cl" aria-label="Hide this">' + X.replace(/16"/, '12"').replace(/16"/, '12"') + '</button>';
    tab.querySelector('.wo-re').addEventListener('click', function () { step('Welcome offer: reopened'); open(); });
    tab.querySelector('.wo-cl').addEventListener('click', function () { set('ep-wo-off', '1'); tab.remove(); tab = null; });
    doc.body.appendChild(tab);
  }

  // Step 1: one question. Each answer has its own photo, test and price.
  function ask() {
    now = null; photo('check');
    var b = show('0', '<h2 class="wo-h">' + OFF + ' off your first blood test.</h2><p class="wo-l">What would you like to look into?</p><div class="wo-q">' + S.ask.map(function (t, i) { return '<button type="button" data-i="' + i + '">' + esc(t.l) + '</button>'; }).join('') + '</div><p class="wo-f">' + SHORT + '. Your answer stays on this device.</p><button type="button" class="wo-no">No thanks</button>');
    [].forEach.call(b.querySelectorAll('.wo-q button'), function (x) {
      var t = S.ask[x.getAttribute('data-i')], see = function () { photo(t.k); price(t); };
      x.addEventListener('mouseenter', see); x.addEventListener('focus', see);
      x.addEventListener('click', function () { now = t; mail(); });
    });
    b.querySelector('.wo-no').addEventListener('click', function () { close('no thanks'); });
  }
  // Step 2: that test, its price with the offer, and the email
  function mail() {
    var t = now; photo(t.k); step('Welcome offer: answered');
    var b = show('1', '<h2 class="wo-h">' + esc(t.t) + '</h2><p class="wo-pr"><b>' + less(t) + '</b><s>' + money(t.p) + '</s><span>with your code</span></p><p class="wo-l">' + esc(t.d) + '</p>' +
      '<form novalidate><label for="wo-email">Your email address</label><div class="wo-r"><input id="wo-email" type="email" name="email" required autocomplete="email" inputmode="email" placeholder="you@example.com">' + HP + '<button type="submit">Get my ' + OFF + '</button></div><p class="wo-s" role="status" aria-live="polite"></p><p class="wo-f">' + OK + '.</p></form><p class="wo-f">' + TERMS + '</p><button type="button" class="wo-no">See other tests</button>');
    var f = b.querySelector('form');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var out = f.querySelector('.wo-s'), btn = f.querySelector('button'), v = f.elements.email.value.trim();
      if (!EMAIL.test(v)) { out.textContent = 'Please enter a valid email address.'; f.elements.email.focus(); return; }
      btn.disabled = true; out.textContent = '';
      send({ email: v, from: 'popup', company_website: f.elements.company_website.value }).then(function (j) {
        step('Welcome offer: email given'); email = v; keep(v, j); if (tab) { tab.remove(); tab = null; }
        if (!dlg) return; if (!j.code) return close('done');
        J = j; if (S.mobile) mobile(); else code();
      }).catch(function (x) { btn.disabled = false; out.textContent = oops(x); });
    });
    b.querySelector('.wo-no').addEventListener('click', ask);
  }
  // Step 3: the mobile, asked once and on its own. The code comes either way.
  function mobile() {
    var b = show('2', '<h2 class="wo-h">Your ' + OFF + ' is saved.</h2><p class="wo-l">' + (O.bonus ? 'Add your mobile for another $' + O.bonus + ' off.' : 'Want our offers by text as well?') + '</p>' +
      '<form novalidate><label for="wo-mob">Mobile number (optional)</label><div class="wo-r"><input id="wo-mob" type="tel" name="mobile" autocomplete="tel" inputmode="tel" placeholder="04"><button type="submit">Add mobile</button></div><p class="wo-s" role="status" aria-live="polite"></p><p class="wo-f">You agree to receive marketing texts from Express Pathology: offers and retest reminders. Opt out any time.</p></form><button type="button" class="wo-no">No thanks, show my code</button>');
    var m = b.querySelector('form');
    m.addEventListener('submit', function (e) {
      e.preventDefault();
      var out = m.querySelector('.wo-s'), btn = m.querySelector('button'), v = m.elements.mobile.value;
      if (!/^(\+?61|0)?4\d{8}$/.test(v.replace(/[\s()-]/g, ''))) { out.textContent = 'Please enter an Australian mobile number.'; m.elements.mobile.focus(); return; }
      btn.disabled = true; out.textContent = '';
      send({ step: 'mobile', email: email, code: J.code, mobile: v }).then(function (r) {
        step('Welcome offer: mobile given'); if (r.code) { J = r; keep(email, r); } if (dlg) code('Mobile added. You can opt out of texts any time.');
      }).catch(function (x) { btn.disabled = false; out.textContent = oops(x); });
    });
    b.querySelector('.wo-no').addEventListener('click', function () { code(); });
  }
  function bars(c) { // stripes drawn from the code, like the label on a sample
    var x = 0, out = '';
    c.replace(/\W/g, '').split('').forEach(function (h) { var n = h.charCodeAt(0); [n % 4 + 1, n % 3 + 1, n % 5 + 1].forEach(function (w, i) { out += '<rect x="' + x + '" width="' + w + '" height="20"/>'; x += w + (i % 2 ? 3 : 2); }); });
    return '<svg class="wo-bars" viewBox="0 0 ' + x + ' 20" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">' + out + '</svg>';
  }
  // Step 4: the code, and the way to the test
  function code(note) {
    var mine = email || J.email || '';
    var b = show('3', '<h2 class="wo-h">Your ' + OFF + ' is ready.</h2><p class="wo-l">' + (note ? note + ' ' : '') + 'It comes off at checkout on this device. Use <strong class="wo-you"></strong> there' + (mine ? ', because your report goes to that address too' : '') + '.</p>' +
      '<div class="wo-c"><span class="wo-cap" aria-hidden="true"></span><div class="wo-lb"><small><span>Your code</span><span>Use by ' + day(J.until) + '</span></small><b class="wo-code"></b>' + bars(J.code) + '</div><button type="button" class="wo-cp">Copy</button></div>' +
      '<div class="wo-e"><a class="wo-go" href="' + (now ? now.u : '/tests') + '">' + (now ? 'See the ' + esc(now.t) : 'Choose a test') + '</a><button type="button" class="wo-no">Keep reading</button></div>');
    b.querySelector('.wo-you').textContent = mine || 'the email address you joined with'; b.querySelector('.wo-code').textContent = name(J);
    b.querySelector('.wo-go').addEventListener('click', function (e) { if (now && now.u === location.pathname) { e.preventDefault(); close('done'); } });
    b.querySelector('.wo-no').addEventListener('click', function () { close('done'); });
    b.querySelector('.wo-cp').addEventListener('click', function () {
      var c = this, el = b.querySelector('.wo-code');
      (navigator.clipboard ? navigator.clipboard.writeText(name(J)) : Promise.reject()).then(function () { c.textContent = 'Copied'; }, function () { var r = doc.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    });
  }

  function open(t) { // the full screen
    if (dlg) return; if (card) { card.remove(); card = null; } if (tab) { tab.remove(); tab = null; }
    back = doc.activeElement; dlg = doc.createElement('dialog'); dlg.className = 'wo'; dlg.setAttribute('aria-labelledby', 'wo-h');
    dlg.innerHTML = '<div class="wo-pic" aria-hidden="true"></div><div class="wo-tag" aria-hidden="true"></div><button type="button" class="wo-x" aria-label="Close">' + X + '</button><div class="wo-in"><div class="wo-logo" aria-label="Express Pathology">express<i></i></div><div class="wo-b"></div></div>';
    doc.body.appendChild(dlg);
    dlg.querySelector('.wo-x').addEventListener('click', function () { close('cross'); });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close('escape'); });
    dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close('escape'); } });
    root.style.overflow = 'hidden'; dlg.showModal();
    if (J) { photo(now ? now.k : 'check'); code(); } else if (t || S.here) { now = t || S.here; mail(); } else ask();
    if (wide.matches && !J) S.ask.forEach(function (a) { new Image().src = src(a.k); }); // the other photos, ready for the pointer
  }
  function small() { // the card
    if (dlg || card) return;
    card = doc.createElement('section'); card.className = 'wo-card'; card.setAttribute('aria-label', 'Welcome offer');
    card.innerHTML = '<img alt="" src="/assets/img/offer/' + (S.here ? S.here.k : 'check') + '-w.webp"><button type="button" class="wo-x" aria-label="Close">' + X + '</button><div class="wo-ci"><strong>' + FIRST + '</strong>' +
      (S.here ? '<p>' + esc(S.here.t) + ', <b>' + less(S.here) + '</b> with your code.</p><div class="wo-ch"><button type="button" data-i="h">Get my ' + OFF + '</button></div>' : '<p>What would you like to look into?</p><div class="wo-ch">' + S.ask.map(function (t, i) { return '<button type="button" data-i="' + i + '">' + esc(t.l) + '</button>'; }).join('') + '</div>') + '<p class="wo-ct">' + SHORT + '</p></div>';
    card.addEventListener('click', function (e) {
      var x = e.target.closest('button'); if (!x) return;
      if (x.className === 'wo-x') { card.remove(); card = null; step('Welcome offer: closed', { how: 'card' }); later(); } else open(S.ask[x.getAttribute('data-i')] || S.here);
    });
    doc.body.appendChild(card);
  }
  window.epWelcome = function (how) { if (how === 'card') small(); else if (how === 'tab') later(); else open(); };

  // ---------- When ----------
  if (look) { open(); return; }
  function ordered() { try { for (var i = 0; i < localStorage.length; i++) if (/^ep-conv-/.test(localStorage.key(i))) return true; } catch (e) {} return false; }
  if (ordered()) return; // past customers on this device
  if (J || (get('ep-wo-seen') && get('ep-wo-group') !== 'b' && !get('ep-lead-email'))) { later(); return; } // has a code, or closed it before: only the tab
  // Once per person. Not for people already on the list, or readers who came from one of our emails.
  if (get('ep-wo-seen') || get('ep-lead-email') || /email|klaviyo/i.test([q.get('utm_medium'), q.get('utm_source')].join(' '))) return;
  // Time on the site, counted across pages while the tab is in view
  var ad = q.get('gclid') || q.get('gbraid') || q.get('wbraid') || q.get('fbclid') || /google ads|facebook|cpc|paid/i.test(window.epSrc ? window.epSrc() : ''), WAIT = 15, left = false, secs = 0;
  try { secs = Number(sessionStorage.getItem('ep-wo-s')) || 0; } catch (e) {}
  function busy() { // never over somebody who is typing, choosing tests or reading the menu
    var a = doc.activeElement;
    return (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || !!doc.querySelector('dialog[open],.nav-dd[open],.nav-links.open,.bt-item[aria-pressed="true"]');
  }
  function go(how) {
    if (left || busy()) return;
    left = true; clearInterval(tick); set('ep-wo-seen', '1');
    var g = get('ep-wo-group'); if (!g) { g = Math.random() * 100 < S.share ? 'a' : 'b'; set('ep-wo-group', g); }
    step('Welcome offer: could show', { group: g === 'a' ? 'shown' : 'held back', how: how, ad: ad ? 'yes' : 'no' });
    if (g !== 'a') return;
    // Google Ads and Google Search both mark down pop-ups that cover a page, so ad visitors and phones get the card
    step('Welcome offer: shown'); if (ad || !wide.matches) small(); else open();
  }
  doc.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href*="/checkout"]'); if (a) left = true; }, true);
  var tick = setInterval(function () {
    if (doc.visibilityState !== 'visible' || left) return;
    secs++; try { sessionStorage.setItem('ep-wo-s', String(secs)); } catch (e) {}
    if (secs >= WAIT) go('time');
  }, 1000);
  // Leaving on a computer: the pointer goes out through the top of the window. The back button is never touched.
  if (window.matchMedia('(pointer: fine)').matches) doc.addEventListener('mouseout', function (e) { if (!e.relatedTarget && e.clientY <= 0 && secs >= 6) go('leaving'); });
})();
