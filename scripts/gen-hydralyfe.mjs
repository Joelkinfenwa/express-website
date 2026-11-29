// One-off generator: builds src/hydralyfe.html from lib/hydralyfe.mjs so page cards and
// checkout figures always come from the same source as the server. Run: node scripts/gen-hydralyfe.mjs
import { HYDRALYFE } from '../lib/hydralyfe.mjs';
import { writeFileSync } from 'node:fs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (v) => '$' + v.toFixed(0);

const cards = Object.entries(HYDRALYFE.panels).map(([key, p]) => `      <div class="panel" id="pan-${key}">
        <h3>${esc(p.n)}</h3>
        <div class="price">${money(p.p)} <span>incl. GST</span></div>
        <div class="count">${p.lines.length} markers · ${p.fasting ? 'Fasting required' : 'No fasting needed'}</div>
        <button type="button" class="mtoggle" data-list="ml-${key}">Hide markers</button>
        <ul class="mlist" id="ml-${key}">
${p.lines.map((l) => `          <li>${esc(l)}</li>`).join('\n')}
        </ul>
        <button class="btn btn-dark btn-sm" type="button" data-pick="${key}">Select this panel</button>
      </div>`).join('\n');

const panelsJs = 'var PANELS = {\n' + Object.entries(HYDRALYFE.panels)
  .map(([key, p]) => `    ${key}: {n:${JSON.stringify(p.n)}, p:${p.p}}`).join(',\n') + '\n  };';

const html = `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="UTF-8">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Hydralyfe — Blood Tests</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,500;9..144,600&display=swap" rel="stylesheet">
<style>
  :root{--navy:#35503C;--green:#1E5B4A;--sky:#6E8F5E;--sky-light:#DCE4D2;--cream:#F7F5EC;--ink:#28342C;--slate:#5E6B60;--line:#E4E4D8;--bg:#FFFFFF;--bg-soft:#F7F5EC;--ok:#1E9E6A}
  *{box-sizing:border-box;margin:0;padding:0}
  html{scroll-behavior:smooth}
  body{font-family:"Poppins",sans-serif;color:var(--ink);background:var(--bg);line-height:1.55;-webkit-font-smoothing:antialiased}
  header.nav{position:sticky;top:0;z-index:50;background:rgba(247,245,236,.97);backdrop-filter:blur(10px);color:var(--ink);border-bottom:1px solid var(--line)}
  .nav-inner{max-width:1120px;margin:0 auto;padding:12px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}
  .logo{display:flex;align-items:center;gap:9px;line-height:1;text-decoration:none}
  .logo .wm{display:flex;flex-direction:column;gap:3px}
  .logo .wm .top{font-size:17px;font-weight:700;letter-spacing:.14em;color:var(--green)}
  .logo .wm .sub{font-size:8px;font-weight:500;letter-spacing:.3em;color:#7D8B7F}
  .btn{display:inline-block;text-decoration:none;font-family:inherit;font-weight:600;cursor:pointer;border:0;transition:background .12s;border-radius:999px;text-align:center}
  .btn-primary{background:var(--navy);color:#fff;font-size:13px;letter-spacing:.05em;text-transform:uppercase;padding:12px 26px}
  .btn-primary:hover{background:#2A4232}
  .btn-dark{background:var(--green);color:#fff;font-size:13px;letter-spacing:.05em;text-transform:uppercase;padding:12px 26px}
  .btn-dark:hover{background:#174A3C}
  .btn-sm{font-size:12px;padding:9px 18px}
  .hero{position:relative;background:var(--cream);color:var(--ink);overflow:hidden}
  .hero::before{content:"";position:absolute;inset:0;background:radial-gradient(42% 60% at 78% 30%, rgba(30,91,74,.10), rgba(30,91,74,0) 70%);pointer-events:none}
  .hero-inner{position:relative;max-width:1120px;margin:0 auto;padding:56px 24px 62px}
  .eyebrow{display:inline-block;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--green);background:rgba(30,91,74,.07);border:1px solid rgba(30,91,74,.18);padding:6px 16px;border-radius:999px;margin-bottom:20px}
  .hero h1{font-family:"Fraunces",serif;font-size:clamp(32px,5vw,54px);font-weight:500;line-height:1.1;letter-spacing:-.01em;max-width:680px;color:var(--green)}
  .hero h1 .accent{font-style:italic;color:var(--navy)}
  .hero p{margin-top:16px;font-size:16.5px;color:var(--slate);max-width:560px}
  section{padding:56px 0}
  .wrap{max-width:1120px;margin:0 auto;padding:0 24px}
  .kicker{font-size:12.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--sky);margin-bottom:10px}
  h2.sec{font-family:"Fraunces",serif;font-size:clamp(25px,3.2vw,36px);font-weight:500;letter-spacing:-.01em;color:var(--green)}
  p.sub{margin-top:10px;color:var(--slate);font-size:15.5px;max-width:580px}
  .panels{margin-top:34px;display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
  .panel{background:#fff;border:1.5px solid var(--line);border-radius:18px;padding:24px;display:flex;flex-direction:column;transition:border .12s,box-shadow .12s}
  .panel:hover{border-color:var(--green)}
  .panel.sel{border-color:var(--green);box-shadow:0 0 0 3px rgba(30,91,74,.14)}
  .panel h3{font-size:17px;font-weight:600;line-height:1.3}
  .panel .price{font-size:23px;font-weight:700;margin:8px 0 2px;color:var(--green)}
  .panel .price span{font-size:12px;font-weight:500;color:var(--slate)}
  .panel .count{font-size:12.5px;color:var(--slate);margin-bottom:12px}
  .mtoggle{background:none;border:0;cursor:pointer;font-family:inherit;font-size:12.5px;font-weight:600;color:var(--green);text-align:left;padding:0;margin-bottom:10px}
  .mtoggle:hover{text-decoration:underline}
  .mlist{list-style:none;margin:0 0 16px;flex:1}
  .mlist.hidden{display:none}
  .mlist li{font-size:13px;color:var(--slate);padding:4px 0 4px 18px;position:relative;border-bottom:1px dashed var(--line)}
  .mlist li:last-child{border-bottom:0}
  .mlist li::before{content:"";position:absolute;left:0;top:11px;width:6px;height:6px;border-radius:50%;background:var(--green);opacity:.5}
  .book-sec{background:var(--bg-soft);border-top:1px solid var(--line)}
  .book-grid{margin-top:34px;display:grid;grid-template-columns:1fr 360px;gap:28px;align-items:start}
  .card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:28px}
  .fstep{padding-bottom:22px;margin-bottom:22px;border-bottom:1px solid var(--line)}
  .fstep:last-child{border:0;margin:0;padding:0}
  .fstep-head{display:flex;align-items:center;gap:12px;margin-bottom:16px}
  .fstep-head .num{width:28px;height:28px;flex:none;border-radius:999px;background:var(--green);color:#EAF1E6;font-weight:600;font-size:13.5px;display:flex;align-items:center;justify-content:center}
  .fstep-head h3{font-size:16.5px;font-weight:600}
  .selected-test{display:flex;justify-content:space-between;align-items:center;gap:12px;background:rgba(30,91,74,.06);border:1.5px solid rgba(30,91,74,.3);border-radius:12px;padding:13px 17px;margin-bottom:10px}
  .selected-test .st-name{font-weight:600;font-size:14.5px}
  .selected-test .st-price{font-weight:700;white-space:nowrap}
  .selected-test button{background:none;border:0;cursor:pointer;color:var(--slate);font-size:12.5px;font-family:inherit;text-decoration:underline}
  .no-test{font-size:14px;color:var(--slate)}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .field{margin-bottom:14px}
  .field label{display:block;font-size:12.5px;font-weight:600;margin-bottom:6px}
  .field input,.field select{width:100%;font-family:inherit;font-size:14.5px;padding:11px 14px;border:1.5px solid var(--line);border-radius:10px;outline:none;background:#fff;color:var(--ink)}
  .field input:focus,.field select:focus{border-color:var(--green)}
  .field input.err{border-color:#E05C5C}
  .choice-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .choice{position:relative;border:1.5px solid var(--line);border-radius:12px;padding:14px 16px;cursor:pointer;background:#fff}
  .choice input{position:absolute;opacity:0}
  .choice .c-title{font-size:14px;font-weight:600;padding-right:70px}
  .choice .c-desc{font-size:12.5px;color:var(--slate);margin-top:3px}
  .choice .c-fee{position:absolute;top:12px;right:14px;font-size:11.5px;font-weight:600;color:var(--green);background:rgba(30,91,74,.08);border-radius:999px;padding:2px 10px}
  .choice.sel{border-color:var(--green);background:rgba(30,91,74,.05)}
  .summary{position:sticky;top:84px}
  .summary h3{font-size:16px;font-weight:600;margin-bottom:14px}
  .srow{display:flex;justify-content:space-between;font-size:14px;padding:7px 0;color:var(--slate);gap:10px}
  .srow .sv{color:var(--ink);font-weight:500;text-align:right}
  .srow.total{border-top:1px solid var(--line);margin-top:8px;padding-top:14px;font-size:15.5px}
  .srow.total .sv{font-weight:700;font-size:19px}
  .incl{font-size:12.5px;color:var(--slate);background:var(--bg-soft);border-radius:10px;padding:10px 14px;margin:12px 0 16px}
  .paybtn{width:100%;font-size:14px;padding:15px 20px}
  .secure{text-align:center;font-size:12px;color:#8A96A6;margin-top:10px}
  .confirm{display:none}
  .confirm.show{display:block}
  .conf-icon{width:52px;height:52px;border-radius:999px;background:rgba(30,158,106,.12);display:flex;align-items:center;justify-content:center;margin-bottom:18px}
  .confirm h3{font-size:22px;font-weight:600}
  .ref{display:inline-block;font-size:13px;font-weight:600;background:var(--bg-soft);border:1px solid var(--line);border-radius:999px;padding:6px 16px}
  .conf-chip{display:inline-flex;align-items:center;background:rgba(30,91,74,.08);border:1px solid rgba(30,91,74,.3);border-radius:12px;padding:10px 18px;font-weight:600;font-size:14.5px}
  .conf-list{margin:20px 0;display:grid;gap:11px}
  .conf-item{display:flex;gap:11px;font-size:14px;color:var(--slate)}
  .tick{width:17px;height:17px;flex:none;margin-top:2px;border-radius:50%;background:rgba(30,91,74,.15);display:inline-flex;align-items:center;justify-content:center}
  footer{border-top:1px solid var(--line);padding:28px 0}
  .foot{max-width:1120px;margin:0 auto;padding:0 24px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;font-size:12.5px;color:var(--slate)}
  .foot .pby{font-weight:600;color:var(--ink)}
  .err-box{display:none;margin-top:10px;background:#FDECEC;color:#B3261E;border:1px solid #F3C2BE;border-radius:10px;padding:10px 12px;font-size:13px}
  @media(max-width:900px){.panels{grid-template-columns:1fr 1fr}}
  @media(max-width:700px){
    .panels{grid-template-columns:1fr}
    .book-grid{grid-template-columns:1fr}
    .summary{position:static}
    .grid2,.choice-row{grid-template-columns:1fr}
    .hero-inner{padding:44px 20px 50px}
    section{padding:44px 0}
    .card{padding:22px 18px}
  }
  @media (prefers-reduced-motion: reduce){html{scroll-behavior:auto}*{transition:none !important}}
</style>
</head>
<body>

<header class="nav">
  <div class="nav-inner">
    <a class="logo" href="#top" aria-label="Hydralyfe">
      <svg width="26" height="32" viewBox="0 0 26 32" fill="none" aria-hidden="true"><path d="M13 1C13 1 2.5 13.2 2.5 20.3 2.5 26.6 7.2 31 13 31s10.5-4.4 10.5-10.7C23.5 13.2 13 1 13 1Z" fill="#1E5B4A"/><path d="M9.2 21.5c0 2.4 1.7 4.3 3.8 4.3" stroke="#9CC5AE" stroke-width="1.6" stroke-linecap="round"/></svg>
      <span class="wm"><span class="top">HYDRALYFE</span><span class="sub">BLOOD TESTING</span></span>
    </a>
    <a class="btn btn-primary btn-sm" href="#tests">Order bloods</a>
  </div>
</header>

<div class="hero" id="top">
  <div class="hero-inner">
    <span class="eyebrow">Hydralyfe — Blood Tests</span>
    <h1>Deeper insights.<br><span class="accent">Measurable</span> optimisation.</h1>
    <p>Choose your panel, and a qualified nurse collects at your home, work or accommodation — or walk into any of 2,000+ collection centres nationally. Results reviewed, then straight to your Hydralyfe practitioner.</p>
  </div>
</div>

<section id="tests">
  <div class="wrap">
    <div class="kicker">Choose the panel</div>
    <h2 class="sec">Hydralyfe blood panels</h2>
    <p class="sub">Every marker shown up front — the same panel at every review, so results compare like for like.</p>
    <div class="panels">
${cards}
    </div>
  </div>
</section>

<section class="book-sec" id="checkout">
  <div class="wrap">
    <div class="kicker">Place the order</div>
    <h2 class="sec">Complete the order</h2>
    <div class="book-grid">
      <div class="card" id="formCard">
        <div class="fstep">
          <div class="fstep-head"><span class="num">1</span><h3>The test</h3></div>
          <div class="no-test" id="noTest">Select a panel above to begin.</div>
          <div class="selected-test" id="selTest" style="display:none">
            <div><div class="st-name" id="stName"></div></div>
            <div style="display:flex;align-items:center;gap:14px"><span class="st-price" id="stPrice"></span><button type="button" id="stChange">Change</button></div>
          </div>
        </div>
        <div class="fstep">
          <div class="fstep-head"><span class="num">2</span><h3>How will the bloods be collected?</h3></div>
          <div class="choice-row">
            <label class="choice sel" id="chHome">
              <input type="radio" name="cmode" value="home" checked>
              <div class="c-title">At-home nurse visit</div>
              <div class="c-desc">Home, work or your accommodation — our team confirms the time within 4 hours</div>
              <span class="c-fee">+ $75</span>
            </label>
            <label class="choice" id="chClinic">
              <input type="radio" name="cmode" value="clinic">
              <div class="c-title">Collection centre</div>
              <div class="c-desc">Walk into any of 2,000+ centres — no appointment needed</div>
              <span class="c-fee">Included</span>
            </label>
          </div>
          <div class="field" style="margin-top:14px">
            <label for="postcode">Your postcode</label>
            <input id="postcode" inputmode="numeric" maxlength="4" placeholder="e.g. 5007">
          </div>
          <div id="prefWrap" style="margin-top:14px">
            <div class="grid2">
              <div class="field"><label for="prefDate">Preferred visit date</label><input id="prefDate" type="date"></div>
              <div class="field"><label for="prefTime">Preferred time</label>
                <select id="prefTime"><option>Morning</option><option>Afternoon</option><option>No preference</option></select>
              </div>
            </div>
            <div class="mnote" style="margin-top:6px;font-size:11.5px;color:#8A96A6">Our team contacts you within 4 hours to confirm the exact visit time.</div>
          </div>
        </div>
        <div class="fstep">
          <div class="fstep-head"><span class="num">3</span><h3>Your details</h3></div>
          <div class="grid2">
            <div class="field"><label for="fname">First name</label><input id="fname"></div>
            <div class="field"><label for="lname">Last name</label><input id="lname"></div>
          </div>
          <div class="grid2">
            <div class="field"><label for="email">Email</label><input id="email" type="email"></div>
            <div class="field"><label for="mobile">Mobile</label><input id="mobile" inputmode="tel"></div>
          </div>
          <div class="grid2">
            <div class="field"><label for="dob">Date of birth</label><input id="dob" type="date"></div>
            <div class="field"><label for="sex">Sex</label>
              <select id="sex"><option value="">Select</option><option>Male</option><option>Female</option></select>
            </div>
          </div>
          <div class="field"><label for="addr">Street address</label><input id="addr" placeholder="Unit / street"></div>
          <div class="grid2">
            <div class="field"><label for="suburb">Suburb</label><input id="suburb"></div>
            <div class="field"><label for="state">State</label>
              <select id="state"><option value="">Select</option><option>NSW</option><option>VIC</option><option>QLD</option><option>SA</option><option>WA</option><option>TAS</option><option>ACT</option><option>NT</option></select>
            </div>
          </div>
        </div>
      </div>

      <div class="card confirm" id="confirmCard">
        <div class="conf-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M4 12.5 9.5 18 20 6.5" stroke="#1E9E6A" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
        <h3 id="confHead">Order confirmed</h3>
        <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:10px;align-items:center">
          <span class="conf-chip" id="confTime">—</span>
          <span class="ref" id="bookingRef">Order reference —</span>
        </div>
        <div class="conf-list" id="confList"></div>
        <button class="btn btn-dark btn-sm" type="button" id="againBtn" style="margin-top:4px" onclick="location.href='/hydralyfe'">Place another order</button>
      </div>

      <div class="card summary" id="summaryCard">
        <h3>Order summary</h3>
        <div class="srow"><span>Panel</span><span class="sv" id="sPanel">—</span></div>
        <div class="srow"><span>Panel price</span><span class="sv" id="sPanelPrice">—</span></div>
        <div class="srow"><span>Collection</span><span class="sv" id="sMode">At-home nurse visit</span></div>
        <div class="srow" id="sFeeRow"><span>Home visit</span><span class="sv">$75.00</span></div>
        <div class="srow total"><span>Total</span><span class="sv" id="sTotal">—</span></div>
        <div class="incl" id="sNote">Your pathology request form is issued electronically and emailed with your confirmation. Results are reviewed and sent to your Hydralyfe practitioner.</div>
        <button class="btn btn-primary paybtn" id="payBtn" type="button" disabled>Select a panel to continue</button>
        <div class="secure">Secure card payment via Stripe · Powered by Express Pathology</div>
        <div class="err-box" id="orderErr"></div>
      </div>
    </div>
  </div>
</section>

<footer>
  <div class="foot">
    <span class="pby">Powered by Express Pathology</span>
    <span>Blood test ordering for Hydralyfe · express@expresspathology.com.au · 02 9545 2940</span>
  </div>
</footer>

<script>
(function(){
  var $ = function(id){ return document.getElementById(id); };
  ${panelsJs}
  var HOME_FEE = 75, selPanel = null;
  function money(v){ return '$' + v.toFixed(2); }

  /* paid return from Stripe */
  var q = new URLSearchParams(location.search);
  if (q.get('paid') === '1'){
    var wasHome = q.get('home') === '1';
    $('bookingRef').textContent = 'Order reference ' + (q.get('ref') || '');
    $('confHead').textContent = 'Your order is confirmed';
    $('confTime').textContent = wasHome ? 'At-home nurse visit' : 'Collection centre';
    function ci(t){ return '<div class="conf-item"><span class="tick"><svg viewBox="0 0 10 10" fill="none" width="9" height="9"><path d="M1.5 5.2 4 7.7 8.5 2.5" stroke="#0B2B21" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span>' + t + '</span></div>'; }
    $('confList').innerHTML = wasHome
      ? ci('Payment received. A confirmation email with your pathology request form is on its way.') +
        ci('Our team will contact you within 4 hours to confirm the exact time of your visit — your nurse brings everything, nothing to print.') +
        ci('Results are reviewed and sent to your Hydralyfe practitioner.')
      : ci('Payment received. A confirmation email with your pathology request form is on its way.') +
        ci('Print your request form and bring it with photo ID to any partner collection centre — no appointment needed.') +
        ci('Results are reviewed and sent to your Hydralyfe practitioner.');
    $('formCard').style.display = 'none';
    $('summaryCard').style.display = 'none';
    $('confirmCard').classList.add('show');
  }

  document.querySelectorAll('.mtoggle').forEach(function(btn){
    btn.addEventListener('click', function(){
      var list = $(btn.dataset.list);
      var hidden = list.classList.toggle('hidden');
      btn.textContent = hidden ? 'Show markers' : 'Hide markers';
    });
  });

  document.querySelectorAll('[data-pick]').forEach(function(btn){
    btn.addEventListener('click', function(){ pick(btn.dataset.pick); });
  });
  function pick(key){
    selPanel = key;
    Object.keys(PANELS).forEach(function(k){ var el = $('pan-' + k); if (el) el.classList.toggle('sel', k === key); });
    $('noTest').style.display = 'none';
    $('selTest').style.display = 'flex';
    $('stName').textContent = PANELS[key].n;
    $('stPrice').textContent = money(PANELS[key].p);
    updateSummary();
    $('checkout').scrollIntoView({behavior:'smooth'});
  }
  $('stChange').addEventListener('click', function(){ $('tests').scrollIntoView({behavior:'smooth'}); });

  var chHome = $('chHome'), chClinic = $('chClinic');
  function setMode(home){
    chHome.classList.toggle('sel', home);
    chClinic.classList.toggle('sel', !home);
    chHome.querySelector('input').checked = home;
    chClinic.querySelector('input').checked = !home;
    $('prefWrap').style.display = home ? 'block' : 'none';
    updateSummary();
  }
  chHome.addEventListener('click', function(){ setMode(true); });
  chClinic.addEventListener('click', function(){ setMode(false); });
  function isHome(){ return document.querySelector('input[name="cmode"]:checked').value === 'home'; }

  function updateSummary(){
    var home = isHome();
    $('sMode').textContent = home ? 'At-home nurse visit' : 'Collection centre';
    $('sFeeRow').style.display = home ? 'flex' : 'none';
    if (selPanel){
      var t = PANELS[selPanel];
      $('sPanel').textContent = t.n;
      $('sPanelPrice').textContent = money(t.p);
      var total = t.p + (home ? HOME_FEE : 0);
      $('sTotal').textContent = money(total);
      $('payBtn').disabled = false;
      $('payBtn').textContent = 'Confirm and pay ' + money(total);
    }
  }
  $('postcode').addEventListener('input', function(){ this.value = this.value.replace(/\\D/g,'').slice(0,4); });
  (function(){ var d = new Date(); d.setDate(d.getDate() + 1); $('prefDate').min = d.toISOString().slice(0,10); })();

  $('payBtn').addEventListener('click', function(){
    var required = ['postcode','fname','lname','email','mobile','dob','sex','addr','suburb','state'];
    var ok = true, firstBad = null;
    required.forEach(function(id){
      var el = $(id);
      var bad = !el.value || (id === 'postcode' && el.value.length !== 4) || (id === 'email' && el.value.indexOf('@') === -1);
      el.classList.toggle('err', bad);
      if (bad){ ok = false; if (!firstBad) firstBad = el; }
    });
    if (!ok){ firstBad.scrollIntoView({behavior:'smooth', block:'center'}); return; }
    var btn = this;
    btn.textContent = 'Taking you to payment\\u2026'; btn.disabled = true;
    $('orderErr').style.display = 'none';
    fetch('/api/hydralyfe-order', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
      panel: selPanel,
      collection: isHome() ? 'home' : 'clinic',
      preferredDate: $('prefDate').value, preferredTime: $('prefTime').value,
      firstName: $('fname').value, lastName: $('lname').value,
      email: $('email').value, phone: $('mobile').value,
      dob: $('dob').value, sex: $('sex').value,
      address: $('addr').value, suburb: $('suburb').value, state: $('state').value, postcode: $('postcode').value
    })})
      .then(function(r){ return r.json().then(function(j){ return {ok: r.ok, j: j}; }); })
      .then(function(res){
        if (!res.ok || !res.j.url) throw new Error(res.j && res.j.error || 'We could not start checkout.');
        location.href = res.j.url;
      })
      .catch(function(e){
        $('orderErr').textContent = e.message || 'We could not start checkout. Please call us on 02 9545 2940.';
        $('orderErr').style.display = 'block';
        updateSummary();
      });
  });
  setMode(true);
})();
</script>
</body>
</html>
`;

writeFileSync(new URL('../src/hydralyfe.html', import.meta.url), html);
console.log('wrote src/hydralyfe.html');
