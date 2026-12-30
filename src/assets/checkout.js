/* Checkout: shows the order from the URL (?panel=handle or ?add=slug,slug, plus &home=1),
   collects patient details, then hands off to Stripe via /api/checkout. Prices shown here are for
   display only; the server recalculates every price. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('co-form'); if (!form) return;
  var params = new URLSearchParams(location.search);
  var fmt0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0, maximumFractionDigits: 0 }), fmt2 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmt = { format: function (n) { return (Math.round(n * 100) % 100 === 0 ? fmt0 : fmt2).format(n); } };
  var order = { type: params.get('panel') ? 'panel' : 'builder', panel: params.get('panel') || '', tests: (params.get('add') || '').split(',').filter(Boolean) };
  var offer = params.get('offer') || '';
  var extra = params.get('extra') || '';
  // Welcome offer: the personal code from joining the email list, kept on this device or carried in an email link
  // (?welcome=CODE). People see and type one short word (WELCOME30); the personal code behind it is what is sent. Never with another offer or an add-on to a paid order. The server checks it again.
  var wo = null;
  try { wo = JSON.parse(localStorage.getItem('ep-wo-code') || 'null'); } catch (e) {}
  if (params.get('welcome')) wo = wo && wo.code === params.get('welcome') ? wo : { code: params.get('welcome') };
  if (wo && wo.until && wo.until < Date.now()) wo = null;
  var addTo = /^\d{4,8}$/.test(params.get('addto') || '') ? params.get('addto') : '';
  var cat = null, cov = null;
  function pct() { return offer === 'quiz10' && cat && cat.quizDiscount ? cat.quizDiscount : 0; }
  // Timed result-page offer: $25 off tests of $200 or more until the signed deadline in the link (checked again by the server)
  var NOW_OFF = 25, NOW_MIN = 200, nowX = Number(params.get('x') || 0), nowS = params.get('s') || '';
  function nowOff(sub) { return offer === 'now' && nowX > Date.now() && sub >= NOW_MIN ? NOW_OFF : 0; }
  function nowNote() { return '$' + NOW_OFF + ' offer applied. Ends at ' + new Date(nowX).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) + '.'; }
  // ?offer=quiz only means the visitor came from the quiz unless the free home visit is switched on
  function other() { return offer === 'quiz' && !homeIncluded() ? '' : offer; }
  // A code from an email link says nothing about itself, so it takes today's offer until the server has checked it
  function woTerms() { return wo.pct == null ? { pct: cat.welcome.pct || 0, bonus: cat.welcome.amount || 0 } : { pct: wo.pct, bonus: wo.bonus || 0 }; }
  function woName() { var t = woTerms(); return cat.welcome.code && (t.bonus || 0) === (cat.welcome.amount || 0) && (t.pct || 0) === (cat.welcome.pct || 0) ? cat.welcome.code : wo.code; }
  function plain(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0'); }
  function woUse(sub) { return !other() && !addTo && wo && cat && cat.welcome && (wo.pct || wo.bonus || wo.pct == null) && sub >= (wo.min || cat.welcome.min) ? woTerms() : null; }
  function woOff(ls) { var w = woUse(ls.reduce(function (a, l) { return a + l[1]; }, 0)); if (!w) return 0;
    return ls.reduce(function (a, l) { return a + Math.round(l[1] * 100) - Math.round(Math.round(l[1] * 100) * (100 - w.pct) / 100); }, 0) / 100 + w.bonus; }
  function homeIncluded() { var p = cat && cat.panels[order.panel]; return offer === 'quiz' && !!p && !!cat.quizHomeFrom && p.price >= cat.quizHomeFrom && !!cat.homeVisit; }
  var radios = form.querySelectorAll('input[name="collect"]');
  if (params.get('home') === '1') radios[1].checked = true;

  function home() { return form.querySelector('input[name="collect"]:checked').value === 'home'; }
  function lines() {
    if (!cat) return [];
    var out = [];
    if (order.type === 'panel') {
      var p = cat.panels[order.panel]; if (p) out.push([p.title, nowOff(p.price) ? p.price - NOW_OFF : pct() ? Math.round(p.price * (100 - pct())) / 100 : p.price, p.count + ' tests' + (pct() ? ' · ' + pct() + '% quiz offer applied' : '') + (nowOff(p.price) ? ' · ' + nowNote() : '')]);
    } else {
      var chosen = cat.addons.filter(function (a) { return order.tests.indexOf(a.slug) !== -1; });
      var addOn = !!addTo;
      var sub = (cat.base && !addOn ? cat.base.price : 0) + chosen.reduce(function (a, x) { return a + x.price; }, 0);
      var off = !addOn && cat.base && cat.base.price >= NOW_OFF ? nowOff(sub) : 0;
      if (chosen.length && cat.base && !addOn) out.push(['Build your own test fee', cat.base.price - off, off ? nowNote() : '']);
      chosen.forEach(function (a) { out.push([a.title, a.price, addOn ? 'Added to order #' + addTo + '. Use the email from that order.' : '']); });
    }
    if (order.type === 'panel' && out.length && extra && cat.extras && cat.extras[extra]) out.push([cat.extras[extra].title, cat.extras[extra].price, 'Same collection, same report']);
    var wOff = woOff(out);
    if (wOff) out.push(['Welcome offer', -wOff, woTerms().pct ? woTerms().pct + '% off your tests' + (wo.bonus ? ', and ' + fmt.format(wo.bonus) + ' for joining texts' : '') : 'For your first order']);
    if (out.length && home() && cat.homeVisit) out.push(homeIncluded() ? ['Home visit', 0, 'Included with your quiz offer'] : ['Home visit', cat.homeVisit.price]);
    return out;
  }
  function render() {
    var ls = lines(), ul = $('co-lines'); ul.innerHTML = '';
    ls.forEach(function (l) {
      var li = document.createElement('li');
      li.style.cssText = 'display:flex;justify-content:space-between;gap:12px;padding:14px 0;border-bottom:1px solid #C9D3CB';
      li.innerHTML = '<span style="display:flex;flex-direction:column"><span style="font-weight:600"></span><span style="font-size:14px;color:#4B5650"></span></span><span style="font-weight:700"></span>';
      li.children[0].children[0].textContent = l[0]; li.children[0].children[1].textContent = l[2] || ''; li.children[1].textContent = l[1] === 0 ? 'Included' : fmt.format(l[1]);
      ul.appendChild(li);
    });
    $('co-total').textContent = fmt.format(ls.reduce(function (a, l) { return a + l[1]; }, 0));
    codeBox();
    var cut = ls.filter(function (l) { return l[1] < 0; })[0], sumB = document.querySelector('#co-sumt b'); if (sumB) sumB.textContent = 'Order summary' + (cut ? ', ' + fmt.format(-cut[1]) + ' off' : '');
    var totTxt = $('co-total').textContent; setBtn();
    if ($('co-bar-total')) $('co-bar-total').textContent = totTxt; if ($('co-sumt-total')) $('co-sumt-total').textContent = totTxt;
    $('co-edit').href = order.type === 'panel' ? (cat && cat.panels[order.panel] && cat.panels[order.panel].url) || '/tests/' + encodeURIComponent(order.panel) : '/tests?add=' + order.tests.join(',') + '#build';
    $('co-visit').hidden = !home();
    if (cat && cat.homeVisit) $('co-home-fee').textContent = homeIncluded() ? 'A registered nurse comes to you, included with your quiz offer' : 'A registered nurse comes to you, +' + fmt.format(cat.homeVisit.price);
    if (cat && !ls.length) { $('co-status').setAttribute('data-state', 'error'); $('co-status').textContent = 'Your order is empty. Choose a panel or build your own test first.'; $('co-submit').disabled = true; }
    coverage();
  }
  // Order summary: what the code is doing, or a place to type one
  function codeBox() {
    var box = $('co-code'); if (!box || !cat) return;
    box.hidden = !cat.welcome || !!other() || !!addTo; if (box.hidden) return;
    var ls = lines(), used = ls.some(function (l) { return l[1] < 0; }), sub = ls.reduce(function (a, l) { return a + (l[0] === 'Home visit' || l[1] < 0 ? 0 : l[1]); }, 0);
    box.textContent = '';
    if (wo) {
      var t = document.createElement('span'), x = document.createElement('button');
      t.textContent = used ? 'Code ' + woName() + (wo.email ? ' for ' + wo.email : '') + '. ' : 'Your welcome code works when your tests total ' + fmt.format(wo.min || cat.welcome.min) + ' or more. These total ' + fmt.format(sub) + '. ';
      x.type = 'button'; x.className = 'co-x'; x.textContent = 'Remove code'; x.addEventListener('click', function () { wo = null; try { localStorage.removeItem('ep-wo-code'); } catch (e) {} render(); });
      box.appendChild(t); if (used) box.appendChild(x); return;
    }
    box.innerHTML = '<details><summary>Have a welcome code?</summary><div class="co-code-row"><label class="sr-only" for="co-wo">Welcome code</label><input id="co-wo" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button">Apply</button></div><p role="status" aria-live="polite"></p><div class="co-join" hidden><p></p><button type="button" class="co-j"></button></div></details>';
    var say = box.querySelector('p'), inp = $('co-wo'), jn = box.querySelector('.co-join'), W = cat.welcome;
    var keep = function (j, mail) { wo = { code: j.code, pct: j.pct, bonus: j.bonus, min: j.min, until: j.until, email: mail }; try { localStorage.setItem('ep-wo-code', JSON.stringify(wo)); } catch (e) {} render(); };
    // The short code: it is for people on the email list, so it comes with joining (or confirming) here. Everybody gets the
    // same words, whether the address is on the list or not, so this box cannot be used to look somebody up.
    var join = function (mail) {
      var off = W.amount ? '$' + W.amount : W.pct + '%';
      if (!W.on) { say.textContent = 'That offer has ended for new sign-ups. If you joined earlier, open the link in your welcome email.'; return; }
      if (sub < W.min) { say.textContent = W.code + ' works when your tests total ' + fmt.format(W.min) + ' or more. These total ' + fmt.format(sub) + '.'; return; }
      say.textContent = ''; jn.hidden = false;
      jn.querySelector('p').innerHTML = '<span></span> You agree to receive marketing emails from Express Pathology. Unsubscribe any time. <a href="/privacy-policy" target="_blank" rel="noopener">Privacy policy</a>. First order only. <a href="/welcome-offer" target="_blank" rel="noopener">Full terms</a>.';
      jn.querySelector('span').textContent = W.code + ' takes ' + off + ' off for people on our email list. Join with ' + mail + ', or confirm it if you have joined already.';
      var b = jn.querySelector('button'); b.textContent = 'Join and take ' + off + ' off'; b.disabled = false;
      b.onclick = function () {
        b.disabled = true; say.textContent = '';
        fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: mail, from: 'checkout' }) })
          .then(function (r) { return r.json(); }).then(function (j) {
            if (!j.ok || !j.code) { b.disabled = false; say.textContent = j.error || 'That code did not work. Please try again.'; return; }
            try { localStorage.setItem('ep-lead-email', mail); } catch (e) {} if (window.epStep) window.epStep('Email list: joined', { from: 'checkout' }); keep(j, mail);
          }).catch(function () { b.disabled = false; say.textContent = 'That did not go through. Please try again.'; });
      };
    };
    var go = function () {
      var mail = $('co-email').value.trim(); jn.hidden = true;
      if (!inp.value.trim()) { inp.focus(); return; }
      if (!mail) { say.textContent = 'Enter your email in the form first. The code belongs to the address you joined with.'; return; }
      if (W.code && plain(inp.value) === plain(W.code)) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { say.textContent = 'Please check the email address in the form first.'; return; } join(mail); return; }
      say.textContent = 'Checking…';
      fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ step: 'check', email: mail, code: inp.value }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j.ok) { say.textContent = j.error || 'That code did not work.'; return; }
          keep(j, mail);
        }).catch(function () { say.textContent = 'We could not check that code. Please try again.'; });
    };
    box.querySelector('.co-code-row button').addEventListener('click', go);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  }
  function coverage() {
    var out = $('co-cover'), pc = $('co-postcode').value.replace(/\D/g, '');
    out.textContent = ''; out.removeAttribute('data-state'); out.className = 'form-status';
    if (!home() || !cov || pc.length !== 4) return true;
    var ok = cov.metro.indexOf(pc) !== -1 || cov.regional.indexOf(pc) !== -1;
    out.setAttribute('data-state', 'ok');
    out.textContent = ok ? 'Home visits are available in ' + pc + '.' : 'Our team will confirm your nurse in ' + pc + ' after booking. If we cannot arrange a visit, we will refund you in full.';
    return true;
  }
  Array.prototype.forEach.call(radios, function (r) { r.addEventListener('change', render); });
  $('co-postcode').addEventListener('input', coverage);
  var today = new Date(); today.setDate(today.getDate() + 1); $('co-date').min = today.toISOString().slice(0, 10);

  Promise.all([
    fetch('/assets/catalog.json').then(function (r) { return r.json(); }),
    fetch('/assets/coverage.json').then(function (r) { return r.json(); }).catch(function () { return null; })
  ]).then(function (res) {
    cat = res[0]; cov = res[1]; render();
    if (window.epStep) { var tot0 = lines().reduce(function (a, l) { return a + l[1]; }, 0); window.epStep('6 Checkout page viewed', { offer: offer || 'none' }, 'InitiateCheckout', { value: tot0, currency: 'AUD' }); }
    // When the timed offer runs out on this page, drop it and show the standard price straight away
    if (offer === 'now') {
      var endNow = function () { offer = ''; render(); $('co-status').removeAttribute('data-state'); $('co-status').textContent = 'The 15-minute offer has ended. The price shown is now the standard price.'; };
      if (nowX <= Date.now()) { offer = ''; render(); } else setTimeout(endNow, Math.min(nowX - Date.now(), 2147483000));
    }
  }).catch(function () {
    $('co-status').setAttribute('data-state', 'error'); $('co-status').textContent = 'We could not load your order. Please refresh the page.';
  });


  // ---------- Conversion pass: fewer taps, clear errors, nothing retyped ----------
  var busy = false;
  function setBtn() { var t = $('co-submit-t'); if (!t) return; var tot = $('co-total').textContent; t.textContent = busy ? 'Opening secure payment…' : 'Continue to payment' + (tot && tot !== '$0' ? ' · ' + tot : ''); }
  function wrap(el) { return el.closest('.co-f') || el.parentNode; }
  function mark(el, msg) {
    var w = wrap(el), e = w.querySelector('.co-err');
    w.classList.toggle('is-bad', !!msg); w.classList.toggle('is-ok', !msg && !!String(el.value || '').trim() && el.type !== 'radio' && el.type !== 'hidden');
    if (msg) { if (!e) { e = document.createElement('p'); e.className = 'co-err'; e.setAttribute('role', 'alert'); w.appendChild(e); } e.textContent = msg; } else if (e) e.remove();
    return !msg;
  }
  // Date of birth: three number boxes that move on by themselves and fill the hidden ISO date the server expects
  var dd = $('co-dd'), mm = $('co-mm'), yy = $('co-yyyy'), dob = $('co-dob');
  function dobValue() {
    var d = +dd.value, m = +mm.value, y = +yy.value;
    if (!dd.value || !mm.value || yy.value.length !== 4) return '';
    var t = new Date(y, m - 1, d);
    if (t.getFullYear() !== y || t.getMonth() !== m - 1 || t.getDate() !== d || y < 1900 || t > new Date()) return '';
    return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
  }
  function dobCheck(show) { dob.value = dobValue(); var all = dd.value && mm.value && yy.value.length === 4; if (!show && !all) return false; return mark(dd, dob.value ? '' : 'Enter your date of birth as day, month and year, for example 14 03 1988.'); }
  [dd, mm, yy].forEach(function (el, i, arr) {
    el.addEventListener('input', function () {
      el.value = el.value.replace(/\D/g, '');
      if (i < 2 && (el.value.length === 2 || (el.value.length === 1 && +el.value > (i === 0 ? 3 : 1)))) arr[i + 1].focus();
      dobCheck(false); save();
    });
    el.addEventListener('keydown', function (e) { if (e.key === 'Backspace' && !el.value && i > 0) arr[i - 1].focus(); });
    el.addEventListener('blur', function () { setTimeout(function () { if (arr.indexOf(document.activeElement) === -1 && (dd.value || mm.value || yy.value)) dobCheck(true); }, 0); });
  });
  // State filled in from the postcode (left alone once the customer picks one)
  var stateSel = $('co-state'), stateAuto = true;
  stateSel.addEventListener('change', function () { stateAuto = !stateSel.value; });
  function stateFor(pc) { var n = +pc; if (pc.length !== 4) return '';
    if ((n >= 200 && n <= 299) || (n >= 2600 && n <= 2618) || (n >= 2900 && n <= 2920)) return 'ACT';
    if ((n >= 1000 && n <= 2599) || (n >= 2619 && n <= 2899) || (n >= 2921 && n <= 2999)) return 'NSW';
    if ((n >= 3000 && n <= 3999) || (n >= 8000 && n <= 8999)) return 'VIC';
    if ((n >= 4000 && n <= 4999) || (n >= 9000 && n <= 9999)) return 'QLD';
    if (n >= 5000 && n <= 5999) return 'SA'; if (n >= 6000 && n <= 6999) return 'WA'; if (n >= 7000 && n <= 7999) return 'TAS'; if (n >= 800 && n <= 999) return 'NT'; return ''; }
  $('co-postcode').addEventListener('input', function () { var pc = this.value = this.value.replace(/\D/g, '').slice(0, 4); var st = stateFor(pc); if (st && (stateAuto || !stateSel.value)) { stateSel.value = st; stateAuto = true; mark(stateSel, ''); } });
  // Email: catch the common slips before they cost a request form
  var FIX = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cmo': 'gmail.com', 'gmail.com.au': 'gmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'outloo.com': 'outlook.com', 'yahho.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'icloud.con': 'icloud.com', 'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'bigpond.con': 'bigpond.com', 'bigpon.com': 'bigpond.com', 'live.con': 'live.com', 'live.com.ua': 'live.com.au' };
  function emailHint() {
    var el = $('co-email'), w = wrap(el), h = w.querySelector('.co-hint'), v = el.value.trim(), at = v.lastIndexOf('@'), dom = at > 0 ? v.slice(at + 1).toLowerCase() : '', fix = FIX[dom];
    if (h) h.remove(); if (!fix) return;
    h = document.createElement('p'); h.className = 'co-hint'; h.appendChild(document.createTextNode('Did you mean '));
    var b = document.createElement('button'); b.type = 'button'; b.textContent = v.slice(0, at + 1) + fix; h.appendChild(b); h.appendChild(document.createTextNode('?'));
    b.addEventListener('click', function () { el.value = b.textContent; h.remove(); check(el, true); save(); }); w.appendChild(h);
  }
  // One rule per field, shown under the field when the customer leaves it
  function check(el, show) {
    var v = String(el.value || '').trim(), msg = '';
    if (el.id === 'co-first') msg = v ? '' : 'Enter your first name.';
    else if (el.id === 'co-last') msg = v ? '' : 'Enter your last name.';
    else if (el.id === 'co-email') { msg = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Enter a valid email address. Your request form is sent here.'; emailHint(); }
    else if (el.id === 'co-phone') { var n = v.replace(/\D/g, ''); msg = n.length >= 8 && n.length <= 15 ? '' : 'Enter a mobile number we can reach you on.'; }
    else if (el.id === 'co-address') msg = v.length >= 4 ? '' : 'Enter your street address.';
    else if (el.id === 'co-suburb') msg = v ? '' : 'Enter your suburb.';
    else if (el.id === 'co-postcode') msg = /^\d{4}$/.test(v) ? '' : 'Enter a 4-digit postcode.';
    else if (el.id === 'co-state') msg = v ? '' : 'Select your state.';
    else return true;
    if (!show && msg) return false;
    return mark(el, msg);
  }
  var FIELDS = ['co-first', 'co-last', 'co-email', 'co-phone', 'co-address', 'co-suburb', 'co-postcode', 'co-state'].map($);
  FIELDS.forEach(function (el) {
    el.addEventListener('blur', function () { if (String(el.value || '').trim()) check(el, true); });
    el.addEventListener('input', function () { if (wrap(el).classList.contains('is-bad')) check(el, true); save(); });
    el.addEventListener('change', save);
  });
  var sexRadios = form.querySelectorAll('input[name="sex"]');
  function sexCheck() { var ok = !!form.querySelector('input[name="sex"]:checked'); return mark($('co-sex'), ok ? '' : 'Select the sex shown on your Medicare card or ID.'); }
  Array.prototype.forEach.call(sexRadios, function (r) { r.addEventListener('change', function () { sexCheck(); save(); }); });
  function validateAll() {
    var first = null, ok = true;
    FIELDS.slice(0, 2).forEach(function (el) { if (!check(el, true)) { ok = false; first = first || el; } });
    if (!dobCheck(true)) { ok = false; first = first || dd; }
    if (!sexCheck()) { ok = false; first = first || sexRadios[0]; }
    FIELDS.slice(2).forEach(function (el) { if (!check(el, true)) { ok = false; first = first || el; } });
    if (first) { var w = wrap(first), y = w.getBoundingClientRect().top + window.pageYOffset - 110; window.scrollTo({ top: y, behavior: 'smooth' }); setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }, 350); }
    return ok;
  }
  // Details survive a refresh or a trip back from the payment page (kept in this tab only)
  var KEY = 'ep-co-details';
  function save() { try { var o = {}; FIELDS.forEach(function (el) { o[el.id] = el.value; }); o.dd = dd.value; o.mm = mm.value; o.yy = yy.value; var sx = form.querySelector('input[name="sex"]:checked'); o.sex = sx ? sx.value : ''; o.notes = $('co-notes').value; sessionStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  (function restore() { try { var o = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (!o) return;
    FIELDS.forEach(function (el) { if (o[el.id] && !el.value) el.value = o[el.id]; }); if (o.dd) dd.value = o.dd; if (o.mm) mm.value = o.mm; if (o.yy) yy.value = o.yy; dob.value = dobValue();
    Array.prototype.forEach.call(sexRadios, function (r) { if (r.value === o.sex) r.checked = true; });
    if (o.notes) { $('co-notes').value = o.notes; $('co-note-b').hidden = false; $('co-note-t').hidden = true; }
    stateAuto = !stateSel.value; } catch (e) {} })();
  $('co-notes').addEventListener('input', save);
  // Optional note, phone summary bar and phone pay bar
  $('co-note-t').addEventListener('click', function () { $('co-note-b').hidden = false; this.hidden = true; $('co-notes').focus(); });
  var sumT = $('co-sumt'), sum = sumT && sumT.closest('.co-sum');
  if (sumT) sumT.addEventListener('click', function () { var o = sum.classList.toggle('open'); sumT.setAttribute('aria-expanded', o ? 'true' : 'false'); sumT.querySelector('i').textContent = o ? 'Hide' : 'Show'; });
  var bar = $('co-bar');
  if (bar && 'IntersectionObserver' in window) new IntersectionObserver(function (e) { bar.classList.toggle('show', !e[0].isIntersecting); }).observe($('co-submit'));
  if ($('co-bar-btn')) $('co-bar-btn').addEventListener('click', function () { if (form.requestSubmit) form.requestSubmit(); else $('co-submit').click(); });
  setBtn();

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var status = $('co-status'), btn = $('co-submit');
    if (busy) return;
    if (!validateAll()) return;
    if (!coverage()) { $('co-postcode').focus(); return; }
    var f = new FormData(form), patient = {};
    ['firstName', 'lastName', 'dob', 'sex', 'email', 'phone', 'address', 'suburb', 'state', 'postcode'].forEach(function (k) { patient[k] = String(f.get(k) || ''); });
    var body = { type: order.type, panel: order.panel, extra: order.type === 'panel' ? extra : '', tests: order.tests, home: home(), offer: lines().some(function (l) { return l[1] < 0; }) ? 'welcome' : offer, welcome: wo ? wo.code : '', addto: addTo, patient: patient, preferredDate: home() ? f.get('preferredDate') : '', preferredTime: home() ? f.get('preferredTime') : '', notes: f.get('notes'), marketing: f.get('marketing') === 'yes', texts: f.get('texts') === 'yes', src: (window.epSrc ? window.epSrc() : '') + (function () { try { var g = localStorage.getItem('ep-pd'); return g ? ' | per-day line ' + (g === 'a' ? 'shown' : 'not shown') : ''; } catch (e) { return ''; } })() + (function () { try { var g = localStorage.getItem('ep-wo-group'); return g ? ' | welcome ' + (g === 'a' ? 'shown' : 'held back') : ''; } catch (e) { return ''; } })(), x: offer === 'now' ? nowX : undefined, s: offer === 'now' ? nowS : undefined };
    busy = true; btn.disabled = true; setBtn(); status.removeAttribute('data-state'); status.textContent = '';
    if (window.epStep) window.epStep('7 Details entered, sent to payment', {}, 'AddPaymentInfo', { value: lines().reduce(function (a, l) { return a + l[1]; }, 0), currency: 'AUD' });
    if (window.epTrack) window.epTrack('begin_checkout', { currency: 'AUD', value: lines().reduce(function (a, l) { return a + l[1]; }, 0) });
    fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok && x.j.url) { location.href = x.j.url; return; }
        if (x.j.code === 'offer_ended') { offer = ''; render(); }
        if (/^welcome_/.test(x.j.code || '')) { offer = ''; if (x.j.code !== 'welcome_email') { wo = null; try { localStorage.removeItem('ep-wo-code'); } catch (e) {} } render(); }
        throw new Error(x.j.error || 'Checkout failed');
      })
      .catch(function (err) {
        status.setAttribute('data-state', 'error');
        status.textContent = err && err.message && err.message !== 'Failed to fetch' ? err.message : 'We could not start checkout. Please try again, or call us on 02 9545 2940.';
        busy = false; btn.disabled = false; setBtn();
      });
  });
})();
