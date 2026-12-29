// Build: copies src/ to dist/, fills {{tokens}} from site.config.json, adds
// analytics, sitemap and robots, and refuses to build if any required value is
// missing or any placeholder text would reach the live site.
import RANGE from './data/range.mjs';
import { MARK, WHO } from './data/range-copy.mjs';
import { LINES, EXTRAS, SPORTS_FROM } from './data/range-lines.mjs';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync, rmSync } from 'node:fs';
import { join, extname, relative, dirname } from 'node:path';
import { loadCatalog, CATEGORY_LABELS, CATEGORY_ORDER } from './scripts/catalog.mjs';
import { makeSeo } from './scripts/seo.mjs';

const ROOT = new URL('.', import.meta.url).pathname;
const SRC = join(ROOT, 'src');
const OUT = join(ROOT, 'dist');
const config = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const OPTIONAL = new Set(['abn', 'supportHours', 'shopifyStoreDomain', 'shopifyStorefrontToken', 'shopifyTestsCollection', 'shopifyHomeVisitVariantId', 'gaMeasurementId', 'googleAdsId', 'googleAdsLabels', 'metaPixelId', 'quizHomeVisitIncludedFrom', 'quizDiscountPercent', 'googleSiteVerification', 'welcomeMobileBonus', 'quizFirst']);

// Environment variables override the file (useful in Vercel: SITE_<KEY>).
for (const k of Object.keys(config)) {
  if (k.startsWith('_')) continue;
  const env = process.env['SITE_' + k.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()];
  if (env != null && env !== '') config[k] = env;
}

const missing = Object.entries(config).filter(([k, v]) => !k.startsWith('_') && !OPTIONAL.has(k) && (v == null || String(v).trim() === '')).map(([k]) => k);
if (missing.length) {
  console.error('\nBuild stopped. Fill these values in site.config.json (or SITE_* environment variables):\n  - ' + missing.join('\n  - ') + '\n');
  process.exit(1);
}


const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function analytics() {
  // Vercel Web Analytics and Speed Insights (static HTML install; served by Vercel, no package needed)
  let out = `<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments)};</script>
<script defer src="/_vercel/insights/script.js"></script>
<script defer src="/_vercel/speed-insights/script.js"></script>
`;
  // Google tag (GA4 and/or Google Ads). window.epTrack(event, params) sends a GA4 event and, when a
  // Google Ads conversion label is configured for that event, the matching Ads conversion.
  const ga = config.gaMeasurementId, ads = config.googleAdsId;
  if (ga || ads) {
    const labels = Object.fromEntries(Object.entries(config.googleAdsLabels || {}).filter(([, v]) => v));
    const map = { purchase: 'purchase', home_visit_request: 'homeVisitRequest', phone_call: 'phoneCall', partner_enquiry: 'partnerEnquiry', begin_checkout: 'beginCheckout', test_finder_lead: 'testFinderLead' };
    const sendTo = ads ? Object.fromEntries(Object.entries(map).filter(([, k]) => labels[k]).map(([ev, k]) => [ev, `${ads}/${labels[k]}`])) : {};
    out += `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(ga || ads)}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${ga ? `gtag('config','${esc(ga)}');` : ''}${ads ? `gtag('config','${esc(ads)}');` : ''}
window.epTrack=function(ev,p){p=p||{};if(p.user_data){gtag('set','user_data',p.user_data);delete p.user_data;}gtag('event',ev,p);var t=${JSON.stringify(sendTo)}[ev];if(t){var c={send_to:t};if(p.value!=null){c.value=p.value;c.currency=p.currency||'AUD';}if(p.transaction_id)c.transaction_id=p.transaction_id;gtag('event','conversion',c);}};
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="tel:"]');if(a)window.epTrack('phone_call',{page:location.pathname});});</script>
`;
  }
  if (config.metaPixelId) {
    const id = esc(config.metaPixelId);
    out += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');</script>\n`;
  }
  return out;
}

const problems = [];
const pages = [];
// Quiz funnel offers: a positive number, or null when the setting is empty
const posNum = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return n > 0 ? n : null; };
const QUIZ_HOME_FROM = posNum(config.quizHomeVisitIncludedFrom);
const QUIZ_DISCOUNT = (() => { const n = posNum(config.quizDiscountPercent); return n && n < 100 ? n : null; })();

// Email sign-ups and the welcome offer (site.config.json "welcome..."). The sign-up parts appear only when
// signUpForms is on and the Klaviyo settings are present in Vercel, so a form is never shown that could not record anybody.
config.signups = /^on$/i.test(config.signUpForms) && process.env.KLAVIYO_PRIVATE_KEY && process.env.KLAVIYO_LIST_ID ? 'yes' : '';
const WELCOME = { on: !!config.signups && /^on$/i.test(config.welcomeOffer), amount: Math.min(31, posNum(config.welcomeAmount) || 0), pct: posNum(config.welcomeAmount) ? 0 : Math.min(31, posNum(config.welcomePercent) || 10), min: posNum(config.welcomeMinimum) || 0, days: posNum(config.welcomeDays) || 30, bonus: posNum(config.welcomeAmount) ? 0 : posNum(config.welcomeMobileBonus) || 0, code: String(config.welcomeCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14) };
config.quizFirst = WELCOME.on ? ', on your first order from this website' : '';
const WELCOME_OFF = WELCOME.amount ? `$${WELCOME.amount}` : `${WELCOME.pct}%`;
// The question in the pop-up: each answer leads to one test and one photo (src/assets/img/offer). Answers stay in the browser.
const WELCOME_ASK = [['energy', 'Energy and tiredness', 'tiredness-test'], ['women', 'Women\u2019s hormones', 'female-hormone-test'], ['men', 'Men\u2019s hormones', 'male-hormone-test'], ['heart', 'Heart health', 'heart-health-test'], ['training', 'Training and recovery', 'sports-performance-test'], ['check', 'An overall check', 'advanced-health-check']];
const WELCOME_PHOTO = { general: 'check', men: 'men', women: 'women', energy: 'energy' };
function welcomeTest(slug, k, label) { const r = RANGE_ITEM[slug]; return r && r.price >= WELCOME.min ? { k, l: label, t: r.name, p: r.price, d: r.lead, u: `/range/${slug}` } : null; }
// On the page of a test that qualifies, the pop-up is about that test and skips the question
function welcomeHere(path) {
  const slug = (path.match(/^\/range\/([\w-]+)$/) || [])[1], area = slug && RANGE.find((d) => d.items.some((c) => c.slug === slug));
  const own = WELCOME_ASK.find((a) => a[2] === slug);
  return area && WELCOME_PHOTO[area.id] ? welcomeTest(slug, own ? own[0] : WELCOME_PHOTO[area.id]) : null;
}
// The pop-up runs on pages where people choose a test. It stays off the sexual health pages, checkout, bookings,
// the quiz, clinic and partner pages, and anything about an order or an account.
const POPUP_ON = /^\/?$|^\/(blood-test-prices|home-blood-test|collection-centres|about)$|^\/(tests|range|blood-tests|guides|mobile-blood-collection)(\/|$)/;
const POPUP_OFF = /sti|sexual-health/;
function signupTag(html) {
  const path = (html.match(/<link rel="canonical" href="https?:\/\/[^/"]+([^"]*)"/) || [])[1];
  if (!config.signups || path == null) return '';
  const o = { popup: WELCOME.on && POPUP_ON.test(path) && !POPUP_OFF.test(path), guide: /^\/guides\//.test(path), offer: WELCOME.on ? { amount: WELCOME.amount, pct: WELCOME.pct, min: WELCOME.min, days: WELCOME.days, bonus: WELCOME.bonus, code: WELCOME.code } : null, share: Number(config.welcomeShare) || 100, mobile: /^on$/i.test(config.welcomeMobile) };
  if (o.popup) { o.ask = WELCOME_ASK.map(([k, l, t]) => welcomeTest(t, k, l)).filter(Boolean); const here = welcomeHere(path); if (here) o.here = here; }
  return `<script src="/assets/signup.js?v=${ASSET_VER}" defer data-signup='${JSON.stringify(o).replace(/'/g, '&#39;')}'></script>\n`;
}

// Version asset URLs so browsers pick up new CSS/JS straight after a deploy
const ASSET_VER = Date.now().toString(36);
function finalize(html, rel) { return finalizeBase(html, rel).replace(/(["'])(\/assets\/[\w./-]+\.(?:js|css))\1/g, `$1$2?v=${ASSET_VER}$1`); }
// ---------- Redesign: one header, announcement bar and white page on every standard page ----------
// Strategy preview: the menu lists the five areas of the new range, then individual tests.
const navItems = () => [...RANGE.map((d) => [d.label, `/range/${d.slug}`, `${d.items.length} tests · from ${money(Math.min(...d.items.map((x) => x.price)))}`]), ['Individual tests', '/tests#build', `${catalog.addons.length} single tests · from ${money(Math.min(...catalog.addons.map((x) => x.price)))}`]];
const navNew = () => `<div class="nav-m mm"><a class="mm-find" href="/test-finder"><span><small>Not sure what you need?</small><b>Find my test in 60 seconds</b></span><i aria-hidden="true"></i></a><span class="mm-h">Shop by area</span><div class="mm-g">${RANGE.map((d) => `<a href="/range/${d.slug}"><img src="/assets/img/home/nav-${d.id}.jpg" alt="" width="480" height="300" loading="lazy"><span><b>${esc(d.label)}</b><small>from ${money(Math.min(...d.items.map((x) => x.price)))}</small></span></a>`).join('')}<a class="mm-one" href="/#s-ind"><span><b>Individual tests</b><small>from ${money(Math.min(...catalog.addons.map((x) => x.price)))}</small></span></a></div><a class="mm-all" href="/tests">See all blood tests</a></div><details class="nav-dd"><summary>Blood tests</summary><div class="nav-mega nav-mega3"><div class="nx-top"><span class="nx-h">Shop by area</span><a class="nx-find" href="/test-finder">Not sure which test? <b>Find my test in 60 seconds</b></a></div><div class="nx-cols">${RANGE.map((d) => { const its = [...d.items].sort((a, b) => a.price - b.price); const max = 4; const hot = its.find((c) => c.hot); const shown = (its.length <= max || !hot || its.indexOf(hot) < max ? its.slice(0, max) : [...its.slice(0, max - 1), hot]); const short = (n) => (n.length > 24 ? n.replace(/ Test$/, '') : n).replace(/^STI Test: /, 'STI test, '); return `<div class="nx-col"><a class="nx-head" href="/range/${d.slug}"><img src="/assets/img/home/nav-${d.id}.jpg" alt="" width="480" height="300" loading="lazy"><span><b>${esc(d.label)}</b></span><small>${esc(d.line)}</small></a><ul>${shown.map((c) => `<li${c.hot ? ' class="hot"' : ''}><a href="${c.url || '/range/' + c.slug}"><span>${esc(short(c.name))}</span>${c.hot ? '<i>Recommended</i>' : ''}<em>${money(c.price)}</em></a></li>`).join('')}</ul><a class="nx-all" href="/range/${d.slug}">${d.items.length > max ? `See all ${d.items.length} tests` : `Compare all ${d.items.length}`}</a></div>`; }).join('')}</div><div class="nx-foot"><a href="/#singles"><b>Individual tests</b><span>${catalog.addons.length} single tests from ${money(Math.min(...catalog.addons.map((x) => x.price)))}</span></a><a href="/tests#build"><b>Build your own test</b><span>Pick the tests you want, one by one</span></a><a href="/blood-test-prices"><b>Price list</b><span>Every test and price on one page</span></a><a class="nx-cta" href="/tests">Shop all blood tests</a></div></div></details><a href="/#how">How it works</a><a href="{{bookingUrl}}">Nurse visits</a><a href="/partners">For clinics</a><a class="nav-m nav-call" href="tel:{{phoneTel}}">Call {{phone}}</a>`;
const NAV_JS = `<script>(function(){var d=document.querySelector('.nav-dd');if(!d)return;document.addEventListener('click',function(e){if(d.open&&!d.contains(e.target))d.open=false});document.addEventListener('keydown',function(e){if(e.key==='Escape')d.open=false});d.addEventListener('toggle',function(){document.documentElement.classList.toggle('nav-open',d.open)});var mq=window.matchMedia('(hover:hover) and (pointer:fine) and (min-width:1001px)'),tm;d.addEventListener('mouseenter',function(){if(!mq.matches)return;clearTimeout(tm);d.open=true});var sm=d.querySelector('summary');sm.addEventListener('click',function(e){if(mq.matches){e.preventDefault();clearTimeout(tm);d.open=true}});function fit(){var m=d.querySelector('.nav-mega');if(m&&d.open&&mq.matches){m.style.maxHeight='';m.style.maxHeight=Math.max(320,window.innerHeight-m.getBoundingClientRect().top-12)+'px'}}d.addEventListener('toggle',fit);window.addEventListener('resize',fit);d.addEventListener('mouseleave',function(){if(!mq.matches)return;clearTimeout(tm);tm=setTimeout(function(){d.open=false},220)});d.querySelectorAll('.nav-mega a').forEach(function(x){x.addEventListener('click',function(){d.open=false})});var h=document.querySelector('.site-header'),l=document.getElementById('nav-links'),t=document.querySelector('.nav-toggle');if(h&&l&&t)h.addEventListener('click',function(e){if(e.target===h&&l.classList.contains('open'))t.click()})})()</script>`;
const TOP_BAR = '<div style="text-align: center; font-size: 13px; font-weight: 700; padding: 9px 16px; background: #17302A; color: #FFFFFF">No referral needed · Results in 48 to 72 hours · Afterpay available</div>';
function redesignChrome(html) {
  if (!html.includes('<header class="site-header">')) return html;
  html = html.replace(/<div class="nav-links" id="nav-links">[\s\S]*?<\/div>/, () => '<div class="nav-links" id="nav-links">' + navNew() + '</div>');
  html = html.replace(/<div class="nav-actions">[\s\S]*?(<button type="button" class="nav-toggle")/, '<div class="nav-actions"><a href="tel:{{phoneTel}}" class="quiet nav-tel">{{phone}}</a><a href="/test-finder" class="quiet nav-find">Find my test</a><a href="/tests" class="btn btn-dark">Shop tests</a>$1');
  if (!html.includes("querySelector('.nav-dd')")) html = html.replace('</header>', '</header>' + NAV_JS);
  if (!/Afterpay available<\/div>\s*<header class="site-header">/.test(html)) html = html.replace('<header class="site-header">', TOP_BAR + '\n<header class="site-header">');
  html = html.replace(/(<body[^>]*>\s*<div style="[^"]*?)background: #F7F4EF/, '$1background: #FFFFFF');
  return html;
}
function finalizeBase(html, rel) {
  html = redesignChrome(html);
  html = html.replace('<!--analytics-->', analytics());
  html = html.replace('<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">', '<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/assets/img/icon-96.png" type="image/png" sizes="96x96"><link rel="icon" href="/assets/img/icon-192.png" type="image/png" sizes="192x192"><link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">');
  html = html.replace('<a href="/collection-centres">Collection centres</a></div>', '<a href="/collection-centres">Collection centres</a><a href="/guides">Guides</a></div>');
  html = SEO.footer(html);
  // data-if="key": keep the element (minus the marker) when key has a value, drop it entirely when empty
  html = html.replace(/<(\w+)([^>]*?) data-if="(\w+)"([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, a, key, b, inner) =>
    config[key] && String(config[key]).trim() ? `<${tag}${a}${b}>${inner}</${tag}>` : '');
  html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in config)) { problems.push(`${rel}: unknown token ${m}`); return m; }
    return esc(config[k]);
  });
  const leftover = html.match(/\[(?:[A-Z][A-Z0-9 ,:'’&\-—()/%.]{2,})\]/g);
  if (leftover) problems.push(`${rel}: placeholder text ${[...new Set(leftover)].join(', ')}`);
  if (/\{\{@\w+\}\}|<!--@[A-Z_]+-->/.test(html)) problems.push(`${rel}: unfilled catalogue slot`);
  return html;
}

// ---------- Catalogue (Shopify) ----------
const catalog = await loadCatalog(ROOT);
// Strategy preview: build-your-own fee is $25 (Joel, 29 Dec 2026). The live Shopify catalogue still says $45;
// change the Shopify base product to $25 at go-live and remove this override.
if (catalog.base) catalog.base = { ...catalog.base, price: 25 };
// Apo B and Lp(a) single tests priced for a 20% margin on a one-test order (lab $68.70 + $35 review, $25 fee), Joel 29 Dec 2026.
// Live Shopify still has $79 and $65; change them there at go-live and remove this override.
{ const P20 = { 'Apo B': 119, 'Lp (a)': 119 }; let n = 0;
  catalog.addons = catalog.addons.map((x) => (P20[x.title] ? (n++, { ...x, price: P20[x.title] }) : x));
  if (n !== 2) throw new Error('Apo B / Lp (a) add-ons not found in the catalogue'); }
console.log(`Catalogue: ${catalog.tests.length} tests, ${catalog.addons.length} builder add-ons (source: ${catalog.source})`);
const money = (n) => '$' + (Number.isInteger(n) ? n : n.toFixed(2));
const primaryCat = (t) => t.cats[0] || 'general';
// Search titles, prices in copy, extra page sections (data/seo.json, scripts/seo.mjs)
// The search pages (price list, at-home page, topic copy and guides) read panel names and prices from the range.
const RANGE_ALL = RANGE.flatMap((d) => d.items);
const rangeCount = (item) => item.count || item.incl.reduce((t, x) => { const m = x.match(/^Everything in (.+)$/); const r = m && RANGE_ALL.find((y) => y.name === m[1]); return t + (r ? rangeCount(r) : 1); }, 0);
const SEO = makeSeo({ ROOT, catalog: { ...catalog, tests: RANGE_ALL.map((c) => ({ handle: c.slug, url: c.url || `/range/${c.slug}`, title: c.name, price: c.price, markers: Array.from({ length: rangeCount(c) }) })) }, config, money, esc, CATEGORY_LABELS, CATEGORY_ORDER });
const MK = JSON.parse(readFileSync(join(ROOT, 'data/markers.json'), 'utf8'));
// Clean marker names for cards and lists (falls back to the Shopify text)
function displayNames(t) {
  const out = [], seen = new Set();
  for (const raw of t.markers) {
    const ali = MK.aliases[raw];
    if (!ali) { out.push(raw); continue; }
    for (const a of ali) {
      const key = typeof a === 'string' ? a : a.key;
      if (seen.has(key)) continue; seen.add(key);
      out.push(((typeof a === 'object' && a.name) || MK.markers[key].name).replace(/ \((?!E2)[^)]*\)$/, ''));
    }
  }
  return out;
}
function summary(t, n = 3) {
  const m = displayNames(t);
  if (!m.length) return '';
  if (m.length <= n) return m.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.';
  return m.slice(0, n).join(', ') + ` and ${m.length - n} more.`;
}
// Strategy preview: each old panel's successor in the new range. Shared cards, topic pages and location pages show the successor.
const SUCCESSOR = { 'core-health-check': 'general-health-check', 'essential-mens-panel': 'mens-health-check', 'complete-wellness-panel': 'complete-health-check', 'ultimate-performance-screen': 'sports-performance-test', 'male-hormonal-test': 'male-hormone-test', 'womens-hormonal-package': 'female-hormone-test', 'essential-womens-health-check': 'womens-health-check', 'extensive-thyroid-panel': 'thyroid-test' };
const RANGE_ITEM = Object.fromEntries(RANGE.flatMap((d) => d.items.map((c) => [c.slug, { ...c, area: d.label }])));
const nu = (t) => { const r = t._r || RANGE_ITEM[SUCCESSOR[t.handle]]; return r ? { title: r.name, price: r.price, url: r.url || `/range/${r.slug}`, blurb: r.lead, cat: r.area } : { title: t.title, price: t.price, url: `/tests/${t.handle}`, blurb: null, cat: null }; };
function card(t, dark = false) {
  const N = nu(t);
  const c = dark ? 'background: #17302A; color: #F7F4EF' : 'background: #FFFFFF; border: 1px solid #DCE0D8';
  const sub = dark ? '#C5D1CA' : '#4B5650';
  return `<a href="${N.url}" style="display: flex; flex-direction: column; gap: 12px; padding: 30px; border-radius: 28px; ${c}; min-height: 250px; box-sizing: border-box">
<span style="font-size: 13px; font-weight: 700; color: ${dark ? '#F2A981' : '#5A645E'}">${N.cat ? esc(N.cat) : (t.handle === catalog.flagship ? 'Our flagship · ' : '') + esc(CATEGORY_LABELS[primaryCat(t)])}</span>
<span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 26px; letter-spacing: -0.02em">${esc(N.title)}</span>
<span style="color: ${sub}">${esc(N.blurb || t.blurb || 'Includes ' + summary(t))}</span>
<span style="margin-top: auto; display: flex; justify-content: space-between; align-items: baseline"><span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 30px">${money(N.price)}</span><span style="font-weight: 700">View test →</span></span>
</a>`;
}
// ---------- Redesign: photo cards (shop grid and related tests) and sections shared with the home page ----------
const SHOP_IMG = {
  'ultimate-performance-screen': ['r-run', 'A man lacing his running shoes on his front step'],
  'core-health-check': ['r-walk', 'A woman walking her dog along a suburban street'],
  'womens-hormonal-package': ['r-kitchen', 'A woman holding a mug at her kitchen table'],
  'male-hormonal-test': ['r-gym', 'A man resting on a change room bench after a workout'],
  'essential-womens-health-check': ['r-phone', 'A woman reading on her phone at the kitchen bench'],
  'complete-wellness-panel': ['r-swim', 'A man wading into the sea for a morning swim'],
  'essential-mens-panel': ['r-done', 'A plaster on the inside of the elbow after a blood test'],
  'extensive-thyroid-panel': ['r-desk', 'A woman at her desk in the afternoon, looking out of the window'],
  'sti-screen': ['r-done', 'A plaster on the inside of the elbow after a blood test']
};
const shopImg = (t) => SHOP_IMG[t.handle] || ['r-walk', 'A woman walking her dog along a suburban street'];
const PCOPY = (() => { try { return JSON.parse(readFileSync(join(ROOT, 'data/panel-content.json'), 'utf8')); } catch { return {}; } })();
function photoCard(t) {
  const [img, alt, tag] = shopImg(t);
  const blurb = (PCOPY[t.handle] || {}).lead || t.blurb || '';
  const names = displayNames(t);
  const chips = names.slice(0, 4).map((n) => `<span>${esc(n)}</span>`).join('') + (names.length > 4 ? `<span>+${names.length - 4} more</span>` : '');
  const incl = names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '');
  return `<a class="hp-card" href="/tests/${t.handle}"><span class="hp-card-img"><img src="/assets/img/home/${img}.jpg" alt="${esc(alt)}" loading="lazy" width="1400" height="1000"></span><span class="hp-card-body"><span class="rl-meta">${esc(CATEGORY_LABELS[primaryCat(t)])} · ${names.length} tests</span><b class="rl-title">${esc(t.title)}</b>${blurb ? `<span class="hp-blurb">${esc(blurb)}</span>` : ''}<span class="rl-incl">Includes ${esc(incl)}</span><span class="hp-card-foot"><span><b class="hp-price">${money(t.price)}</b><small>Doctor review included</small></span><span class="rl-link">View test</span></span></span></a>`;
}
const HOME_SRC = readFileSync(join(SRC, '_home-parts.html'), 'utf8');
const grabSection = (start) => { const i = HOME_SRC.indexOf(start); if (i < 0) return ''; return HOME_SRC.slice(i, HOME_SRC.indexOf('</section>', i) + 10); };
const HP_REVIEWS = `<div class="hp" style="padding-bottom: clamp(56px,8vw,120px)">${grabSection('<section class="hp-sec"><div class="hp-wrap hp-revs">')}</div>`;
const HP_REPORT = `<div class="hp">${grabSection('<section class="hp-band">').replace('<section class="hp-band">', '<section class="hp-band" style="margin-top: 0">')}</div>`;
function row(t) {
  const search = esc([t.title, ...t.markers, ...displayNames(t)].join(' ').toLowerCase());
  return photoCard(t).replace('<a class="hp-card" href=', `<a class="hp-card cat-row" data-cats="${t.cats.join(' ')}" data-search="${search}" href=`);
}
const featured = catalog.featured.map((h) => catalog.tests.find((t) => t.handle === h)).filter(Boolean);
const usedCats = CATEGORY_ORDER.filter((c) => catalog.tests.some((t) => t.cats.includes(c)));
const catButtons = ['<button type="button" class="bt-cat" aria-pressed="true" data-cat="all">All panels</button>']
  .concat(usedCats.map((c) => `<button type="button" class="bt-cat" aria-pressed="false" data-cat="${c}">${esc(CATEGORY_LABELS[c])}</button>`)).join('\n');
const sorted = [...catalog.tests.filter((t) => t.handle === catalog.flagship), ...catalog.tests.filter((t) => t.handle !== catalog.flagship)];
// Home page: flagship feature plus three featured panels
function homeTests() {
  const flag = catalog.tests.find((t) => t.handle === catalog.flagship);
  const copy = (() => { try { return JSON.parse(readFileSync(join(ROOT, 'data/panel-content.json'), 'utf8')); } catch { return {}; } })();
  const others = featured.filter((t) => t !== flag).slice(0, 3);
  const grid = `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px">${others.map((t) => card(t)).join('\n')}</div>`;
  if (!flag) return grid;
  const groups = {};
  for (const raw of flag.markers) for (const a of MK.aliases[raw] || []) { const k = typeof a === 'string' ? a : a.key; const g = MK.markers[k].group; (groups[g] = groups[g] || new Set()).add(k); }
  const GL = Object.fromEntries(MK.groups);
  const chips = MK.groups.filter(([g]) => groups[g]).map(([g]) => `<span style="padding: 8px 14px; border-radius: 999px; border: 1px solid #3A5A50; font-size: 14px; font-weight: 600">${esc(GL[g])} <span style="color: #F2A981">${groups[g].size}</span></span>`).join('');
  const n = displayNames(flag).length;
  return `<div style="background: #17302A; color: #F7F4EF; border-radius: 32px; padding: clamp(28px, 4vw, 48px); display: flex; flex-wrap: wrap; gap: 32px 48px; align-items: flex-end">
<div style="flex: 3 1 480px; min-width: 0; display: flex; flex-direction: column; gap: 18px">
<span style="font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #F2A981">Our flagship panel</span>
<span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(34px, 4.6vw, 60px); line-height: 1; letter-spacing: -0.04em">${esc(flag.title)}</span>
<p style="margin: 0; color: #C5D1CA; font-size: 18px; max-width: 620px">${esc((copy[flag.handle] || {}).lead || 'Includes ' + summary(flag))}</p>
<div style="display: flex; flex-wrap: wrap; gap: 8px">${chips}</div>
</div>
<div style="flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 14px">
<span style="color: #C5D1CA">${n} tests in one collection</span>
<span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 48px; letter-spacing: -0.03em; line-height: 1">${money(flag.price)}</span>
<a href="/tests/${flag.handle}" class="btn" style="background: #F2A981; color: #1C2420; justify-content: center">View the panel</a>
</div>
</div>
${grid}`;
}
// Hero photos (data/hero-images.json). Returns '' when the photo does not exist yet.
const HERO = JSON.parse(readFileSync(join(ROOT, 'data/hero-images.json'), 'utf8'));
function heroPhoto(name, alt, style, { fallback = false, eager = true } = {}) {
  let dir = 'heroes';
  if (!name || !existsSync(join(SRC, 'assets/img/heroes', name + '.webp'))) {
    if (!fallback) return '';
    [name, alt] = HERO.fallback; dir = '';
  }
  const base = '/assets/img/' + (dir ? dir + '/' : '') + name;
  return `<img src="${base}-1200.webp" srcset="${base}-1200.webp ${dir ? 800 : 1200}w, ${base}.webp ${dir ? 1600 : 2400}w" sizes="(max-width: 900px) 100vw, 50vw" alt="${esc(alt)}" width="1200" height="675"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} style="display: block; width: 100%; height: 100%; object-fit: cover; ${style || ''}">`;
}
// Quiz funnel price anchor: what a panel's tests cost when ordered one by one through Build Your Own.
// Only given when every test in the panel maps to a single test on sale, so the figure is exact.
const slugQ = (x) => String(x).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SINGLE_ALIAS = { 'mba-hdl-ldl': ['general-biochemistry', 'lipid-profile'], mba: ['general-biochemistry'], hdl: ['lipid-profile'], ldl: ['lipid-profile'], 'shbg-igf-1': ['shbg', 'igf-1'], oestradiol: ['oestradiol-e2'],
  'thyroid-tsh-t3-t4': ['tsh-t3-and-t4'], 'thyroid-tsh-t3-and-t4': ['tsh-t3-and-t4'], 'fbc-esr': ['full-blood-count-and-esr'], 'full-blood-count-esr': ['full-blood-count-and-esr'] };
function singleTests(t) {
  const bySlug = Object.fromEntries(catalog.addons.map((a) => [slugQ(a.title), a.price]));
  const used = new Set();
  for (const m of t.markers) {
    const s = slugQ(m), hit = bySlug[s] != null ? [s] : SINGLE_ALIAS[s];
    if (!hit || hit.some((x) => bySlug[x] == null)) return null;
    hit.forEach((x) => used.add(x));
  }
  if (!used.size || !catalog.base) return null;
  const sum = [...used].reduce((a, x) => a + bySlug[x], 0) + catalog.base.price;
  return { slugs: [...used], sum: sum > t.price ? sum : null };
}
const RANGE_PANES = {};
const fragments = {
  FEATURED: featured.map((t, i) => card(t, i === 0)).join('\n'),
  CATEGORY_BUTTONS: catButtons,
  REVIEWS: HP_REVIEWS,
  REPORT: HP_REPORT,
  HP_PICK: (() => {
    const order = [['Training and performance', 'ultimate-performance-screen', 'Most popular'], ['General health check', 'core-health-check', 'Start here'], ['Energy and thyroid', 'extensive-thyroid-panel'], ['Men\'s hormones', 'male-hormonal-test'], ['Women\'s hormones', 'womens-hormonal-package'], ['Men\'s health', 'essential-mens-panel'], ['Women\'s health', 'essential-womens-health-check'], ['Sexual health', 'sti-screen'], ['The full picture', 'complete-wellness-panel', 'Most complete']];
    const items = order.map(([goal, h, tag]) => { const t = catalog.tests.find((x) => x.handle === h); if (!t) return null; const names = displayNames(t); const im = h === 'sti-screen' ? ['hero-pool', 'An ocean rock pool at first light'] : shopImg(t); return { goal, h, tag: tag || '', title: t.title, price: money(t.price), lead: (PCOPY[h] || {}).lead || t.blurb || '', n: names.length, top: names.slice(0, 6), img: im[0], alt: im[1] }; }).filter(Boolean);
    const panel = (x) => `<img class="pk-img" src="/assets/img/home/${x.img}.jpg" alt="${esc(x.alt)}" width="1400" height="1000"><div class="pk-info">${x.tag ? `<span class="pk-tag">${esc(x.tag)}</span>` : ''}<h3>${esc(x.title)}</h3><p class="pk-lead">${esc(x.lead)}</p><ul class="pk-incl">${x.top.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>${x.n > x.top.length ? `<p class="pk-more">and ${x.n - x.top.length} more, ${x.n} tests in total</p>` : `<p class="pk-more">${x.n} tests in total</p>`}<div class="pk-buy"><b>${x.price}</b><a class="e-pill" href="/tests/${x.h}">View test</a></div><p class="pk-fine">Doctor review included · Results in 48 to 72 hours</p></div>`;
    return `<div class="pk" id="pk"><div class="pk-list" role="tablist" aria-label="Choose by goal">${items.map((x, i) => `<a class="pk-row" role="tab" aria-selected="${i === 0}" data-i="${i}" href="/tests/${x.h}"><span><b>${esc(x.goal)}</b><small>${esc(x.title)}</small></span><em>${x.price}</em></a>`).join('')}</div><div class="pk-panel" role="tabpanel">${panel(items[0])}</div></div><script>(function(){var D=${JSON.stringify(items).replace(/</g, '\\u003c')},pk=document.getElementById('pk'),pn=pk.querySelector('.pk-panel'),rows=pk.querySelectorAll('.pk-row'),e=function(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};function show(i){var x=D[i];pn.innerHTML='<img class="pk-img" src="/assets/img/home/'+x.img+'.jpg" alt="'+e(x.alt)+'" width="1400" height="1000"><div class="pk-info">'+(x.tag?'<span class="pk-tag">'+e(x.tag)+'</span>':'')+'<h3>'+e(x.title)+'</h3><p class="pk-lead">'+e(x.lead)+'</p><ul class="pk-incl">'+x.top.map(function(n){return '<li>'+e(n)+'</li>'}).join('')+'</ul><p class="pk-more">'+(x.n>x.top.length?'and '+(x.n-x.top.length)+' more, ':'')+x.n+' tests in total</p><div class="pk-buy"><b>'+x.price+'</b><a class="e-pill" href="/tests/'+x.h+'">View test</a></div><p class="pk-fine">Doctor review included · Results in 48 to 72 hours</p></div>';Array.prototype.forEach.call(rows,function(r,j){r.setAttribute('aria-selected',j===i?'true':'false')})}Array.prototype.forEach.call(rows,function(r){r.addEventListener('click',function(ev){ev.preventDefault();show(+r.getAttribute('data-i'));if(window.innerWidth<900){r.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'})}})})})()</script>`;
  })(),
  // Order process and pre-purchase answers, shared by product pages and checkout
  ...(() => {
    const steps = [
      ['Now', 'Order and pay online', 'About two minutes. We ask for the details the laboratory needs on your request form.'],
      ['Straight away', 'Your request form arrives by email', 'This replaces a GP referral. Keep it on your phone or print it.'],
      ['When it suits you', 'Give your sample', 'Walk in to any of 2,000+ collection centres with no booking, or have a nurse come to you for an extra ' + config.homeVisitAddOnFee + '.'],
      ['After collection', 'A NATA-accredited laboratory tests it', 'The same laboratories your GP uses.'],
      ['48 to 72 hours later', 'Your doctor-reviewed report is emailed', 'Every result is shown against its reference range.']
    ];
    const qa = [
      ['Do I need to pay the lab as well?', 'No. You pay us once, when you order. There is nothing to pay at the collection centre or to the laboratory.'],
      ['How do I receive my request form?', 'By email, straight away after you pay, attached to your order confirmation. It replaces a GP referral and is valid for 6 months.'],
      ['Where is my nearest collection centre?', 'Your confirmation email links to the centre finder for our partner laboratory, so you can pick the one closest to you. There are 2,000+ across Australia and you can walk in without a booking. If you prefer, a registered nurse can come to your home or workplace for an extra ' + config.homeVisitAddOnFee + '.'],
      ['What do I bring to the collection centre?', 'Your request form, on your phone or printed, and photo ID.'],
      ['How do I receive my results?', 'By email, 48 to 72 hours after your collection, once an Australian doctor has reviewed them.'],
      ['Do I need to fast?', 'Only tests that include fasting insulin need fasting. Each test page says whether it does, and so does your request form.'],
      ['What if a result is outside its range?', 'The doctor\'s review in your report explains any result outside its reference range and what to discuss with your GP. If a result is urgent, our team will call you.'],
      ['How is a nurse home visit arranged?', 'Choose the home visit when you order. We contact you within 4 hours to confirm a time at your home or workplace.'],
      ['Can I get a refund?', 'Yes. Ask within 30 days of your order and we refund you in full. Our <a href="/refund-policy">refund policy</a> has the details.'],
      ['Do I need a referral, and is this covered by Medicare?', 'You do not need a referral or a GP appointment. These are private tests, so there is no Medicare rebate. Afterpay is available.'],
      ['Why do you ask for my date of birth and address?', 'They appear on your pathology request form, and the laboratory needs them to accept your sample. Nothing is posted to you.'],
      ['Can I change or cancel a home visit?', config.cancellationPolicy]
    ];
    const who = ['You', 'We', 'You', 'We', 'We'];
    const pics = [['w-05', 'A woman at a kitchen table with her phone'], ['w-25', 'A phone on a bedside table'], ['g-col-w', 'A nurse packing up after a blood test, with a plaster on the inside of the patient\'s elbow'], ['g-lab', 'A laboratory scientist placing a blood sample into a rack'], ['g-doc', 'A doctor writing notes on a report']];
    const list = `<ol class="of-steps">${steps.map(([w, t, d], i) => `<li class="${who[i] === 'You' ? 'you' : 'we'}"><img src="/assets/img/home/${pics[i][0]}.jpg" alt="${pics[i][1]}" loading="lazy" width="1600" height="1200"><i>${who[i] === 'You' ? 'You do this' : 'We do this'}</i><small>${w}</small><b>${t}</b><span>${d}</span></li>`).join('')}</ol>`;
    const acc = `<div class="of-qa">${qa.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`;
    const call = `<p class="of-call">Still unsure? Call <a href="tel:${config.phoneTel || ''}">${config.phone || ''}</a> and speak to our team.</p>`;
    return {
      ORDER_NEXT: `<ol class="of-mini" aria-label="What happens after you order"><li><b>Straight away</b>Your request form is emailed. No GP visit.</li><li><b>When it suits you</b>Walk in to a collection centre, no booking.</li><li><b>48 to 72 hours later</b>Your doctor-reviewed report arrives by email.</li></ol>`,
      ORDER_FLOW: `<section class="of-sec" id="process"><div class="of-wrap"><div class="of-head"><h2>What happens after you order</h2><p class="of-sub">Five steps. You do two of them, and we do the rest.</p></div>${list}</div></section><section class="of-sec" id="questions"><div class="of-wrap"><div class="of-head"><h2>Before you order</h2><p class="of-sub">The questions people ask before they pay.</p></div>${acc}${call}</div></section>`,
      ORDER_QA: `<div class="of-card"><h2>Questions before you pay</h2>${acc}${call}</div>`
    };
  })(),
  // Strategy preview: the reworked range, grouped into areas (data/range.mjs)
  ...(() => {
    const doors = RANGE.map((d) => ({ ...d, cards: d.items.map((c) => ({ ...c, url: c.url || `/range/${c.slug}`, n: c.count || c.incl.length })).sort((x, y) => (y.hot ? 1 : 0) - (x.hot ? 1 : 0) || y.price - x.price) }));
    const cardHtml = (c) => `<a class="s-card${c.hot ? ' hot' : ''}" href="${c.url}"><span class="s-ph"><img src="/assets/img/home/${c.img[0]}.jpg" alt="${esc(c.img[1])}" loading="lazy" width="1400" height="1000"><i>${esc(c.tier)}</i></span><span class="s-body"><b class="s-name">${esc(c.name)}</b><span class="s-lead">${esc(c.lead)}</span><span class="s-incl">${c.incl.slice(0, 5).map((n) => `<span>${esc(n)}</span>`).join('')}${c.incl.length > 5 ? `<span class="more">and ${c.incl.length - 5} more</span>` : ''}</span><span class="s-buy"><span><strong>${money(c.price)}</strong><small>Doctor reviewed</small></span><em>View test</em></span></span></a>`;
    const HP_DOORS = `<div class="s-doors" id="s-doors"><div class="s-tabs t${doors.length}" role="tablist" aria-label="Choose what to test">${doors.map((d, i) => `<button type="button" role="tab" aria-selected="${i === 0}" data-d="${d.id}"><b>${esc(d.label)}</b><small>${esc(d.line)}</small><em>${d.cards.length} tests · recommended ${money((d.cards.find((c) => c.hot) || d.cards[0]).price)}</em></button>`).join('')}</div>${doors.map((d, i) => `<div class="s-pane n${d.cards.length}" role="tabpanel" data-d="${d.id}"${i ? ' hidden' : ''}>${d.cards.map(cardHtml).join('')}${d.note ? `<p class="s-note">${esc(d.note)}</p>` : ''}</div>`).join('')}</div><script>(function(){var r=document.getElementById('s-doors');if(!r)return;var t=r.querySelectorAll('.s-tabs button'),p=r.querySelectorAll('.s-pane');function go(id){t.forEach(function(b){b.setAttribute('aria-selected',b.dataset.d===id)});p.forEach(function(x){x.hidden=x.dataset.d!==id})}t.forEach(function(b){b.addEventListener('click',function(){go(b.dataset.d)})});window.sDoor=function(id){go(id);r.scrollIntoView({behavior:'smooth',block:'start'})};var h=(location.hash.match(/^#door-(\w+)/)||[])[1];if(h)go(h)})();</script>`;
    for (const d of doors) RANGE_PANES[d.id] = d.cards.map(cardHtml).join('');
    const idx = doors.flatMap((d) => d.cards.map((c) => ({ n: c.name, p: money(c.price), u: c.url, k: (c.name + ' ' + c.incl.join(' ') + ' ' + c.lead + ' ' + d.label).toLowerCase() })));
    const HP_SEARCH = `<form class="s-search" id="s-search" role="search" action="/tests" autocomplete="off"><label class="sr-only" for="s-q">Search for a blood test</label><input id="s-q" name="q" type="search" placeholder="Search a test, for example testosterone" aria-controls="s-res"><button type="submit">Search</button><div class="s-res" id="s-res" hidden></div></form><script>(function(){var D=${JSON.stringify(idx).replace(/</g, '\\u003c')};var f=document.getElementById('s-search'),q=document.getElementById('s-q'),r=document.getElementById('s-res');if(!f)return;function hits(){var v=q.value.trim().toLowerCase();if(!v)return[];var w=v.split(/\\s+/);var a=D.filter(function(x){return w.every(function(t){return x.k.indexOf(t)>-1})});a.sort(function(x,y){return (y.n.toLowerCase().indexOf(w[0])>-1)-(x.n.toLowerCase().indexOf(w[0])>-1)});return a.slice(0,6)}function draw(){var h=hits();if(!q.value.trim()){r.hidden=true;return}r.hidden=false;r.innerHTML=h.length?h.map(function(x){return '<a href="'+x.u+'"><b>'+x.n+'</b><span>'+x.p+'</span></a>'}).join(''):'<a href="/tests#build"><b>Build your own test</b><span>&rarr;</span></a>'}q.addEventListener('input',draw);q.addEventListener('focus',draw);document.addEventListener('click',function(e){if(!f.contains(e.target))r.hidden=true});f.addEventListener('submit',function(e){var h=hits();if(h.length){e.preventDefault();location.href=h[0].u}})})();</script>`;
    const all = doors.flatMap((d) => d.cards);
    // Individual tests: every single test in the catalogue, linking into build-your-own with that test selected.
    const sl = (x) => String(x).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const feeB = catalog.base ? catalog.base.price : 0;
    const POP = ['psa', 'tsh-t3-and-t4', 'free-and-total-testosterone', 'hba1c', 'liver-function', 'vitamin-d', 'iron-studies', 'lipid-profile', 'vitamin-b12', 'full-blood-count-and-esr', 'kidney-function', 'crp'];
    const singles = catalog.addons.map((x) => ({ t: x.title === 'HBA1C' ? 'HbA1c' : x.title, s: sl(x.title), p: x.price })).sort((x, y) => { const i = POP.indexOf(x.s), j = POP.indexOf(y.s); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || x.t.localeCompare(y.t); });
    const HP_SINGLES = `<div class="s-ind" id="s-ind"><div class="e-head"><h2>Individual tests<span>Need one marker, or a few? Pick them one by one.</span></h2><a class="e-pill o" href="/tests#build">Build your own test</a></div>
<p class="s-ind-how"><b>How it is priced.</b> Each test has its own price, plus one ${money(feeB)} order fee that covers your request form and the doctor's review. Add as many tests as you like to the same order.</p>
<label class="sr-only" for="s-ind-q">Filter individual tests</label><input id="s-ind-q" class="s-ind-q" type="search" placeholder="Filter ${singles.length} tests, for example vitamin D" autocomplete="off">
<div class="s-ind-g">${singles.map((x, i) => `<a href="/checkout?add=${x.s}" rel="nofollow" data-s="${x.s}" data-p="${x.p}" data-k="${esc(x.t.toLowerCase())}"${i >= 12 ? ' class="x"' : ''}><b>${esc(x.t)}</b><em>${money(x.p)}</em><i>Add</i></a>`).join('')}</div>
<p class="s-ind-none" hidden>No single test matches that. Call 02 9545 2940 and we will check with the laboratory.</p>
<button type="button" class="e-pill o s-ind-more">Show all ${singles.length} tests</button></div>
<div class="s-cart" id="s-cart" hidden><span><b id="s-cart-t"></b><small id="s-cart-n"></small></span><a class="e-pill" id="s-cart-a" rel="nofollow" href="/checkout">Checkout</a></div>
<script>(function(){var r=document.getElementById('s-ind');if(!r)return;var q=r.querySelector('.s-ind-q'),a=r.querySelectorAll('.s-ind-g a'),m=r.querySelector('.s-ind-more'),n=r.querySelector('.s-ind-none');m.addEventListener('click',function(){r.classList.add('all');m.hidden=true});q.addEventListener('input',function(){var v=q.value.trim().toLowerCase(),c=0;r.classList.toggle('all',!!v||m.hidden);a.forEach(function(x){var h=v&&x.dataset.k.indexOf(v)<0;x.hidden=h;if(!h)c++});n.hidden=c>0});
/* Add works on this page: the test is ticked here, a running total appears, and Checkout takes the whole selection. */
var FEE=${feeB},KEY='ep-singles',bar=document.getElementById('s-cart'),sel=[];try{sel=JSON.parse(sessionStorage.getItem(KEY)||'[]')}catch(e){}
function paint(){var t=0,c=0;a.forEach(function(x){var on=sel.indexOf(x.dataset.s)>-1;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false');x.querySelector('i').textContent=on?'Added \u2713':'Add';if(on){t+=Number(x.dataset.p);c++}});sel=sel.filter(function(k){return r.querySelector('.s-ind-g a[data-s="'+k+'"]')});bar.hidden=!c;document.documentElement.classList.toggle('has-cart',!!c);if(c){document.getElementById('s-cart-t').textContent='$'+(t+FEE)+' total';document.getElementById('s-cart-n').textContent=c+(c===1?' test':' tests')+' + $'+FEE+' order fee';document.getElementById('s-cart-a').href='/checkout?add='+sel.join(',')}try{sessionStorage.setItem(KEY,JSON.stringify(sel))}catch(e){}}
a.forEach(function(x){x.setAttribute('role','button');x.addEventListener('click',function(e){e.preventDefault();var k=x.dataset.s,i=sel.indexOf(k);if(i>-1)sel.splice(i,1);else sel.push(k);paint()})});paint();window.addEventListener('pageshow',function(){try{sel=JSON.parse(sessionStorage.getItem(KEY)||'[]')}catch(e){}paint()})})();</script>`;
    return { HP_DOORS, HP_SEARCH, HP_FROM: money(Math.min(...all.map((x) => x.price))), HP_COUNT: String(all.length), HP_ADDONS: String(catalog.addons.length), HP_SINGLES };
  })(),
  HP_BENTO: (() => {
    const byH = (h) => catalog.tests.find((x) => x.handle === h);
    const E_FOR = { 'ultimate-performance-screen': 'Energy, training and hormones', 'core-health-check': 'A simple general health check', 'male-hormonal-test': 'Testosterone and men\'s hormones', 'womens-hormonal-package': 'Oestradiol, progesterone and more', 'complete-wellness-panel': 'Our most complete panel', 'extensive-thyroid-panel': 'Tired for no clear reason', 'essential-womens-health-check': 'Thyroid, iron and vitamin D', 'essential-mens-panel': 'Heart, liver and prostate', 'sti-screen': 'A discreet sexual health screen' };
    const cardE = (h, cls, tag) => { const t = byH(h); if (!t) return ''; const im = h === 'sti-screen' ? ['hero-pool', 'An ocean rock pool at first light'] : shopImg(t); const n = displayNames(t).length; return `<a class="e-card${cls ? ' ' + cls : ''}" href="/tests/${t.handle}"><img src="/assets/img/home/${im[0]}.jpg" alt="${esc(im[1])}" loading="lazy" width="1400" height="1000">${tag ? `<span class="e-tag">${tag}</span>` : ''}<span class="e-txt"><b>${esc(t.title)}</b><span>${esc(E_FOR[h] || CATEGORY_LABELS[primaryCat(t)])}</span><em>${money(t.price)} <i>· ${n} tests</i></em></span><span class="e-go" aria-hidden="true">→</span></a>`; };
    return `<div class="e-bento">${cardE('ultimate-performance-screen', 'e-big', 'Most popular')}${cardE('core-health-check', '', 'Start here')}${cardE('male-hormonal-test', '', '')}</div><div class="e-minis">${['womens-hormonal-package', 'complete-wellness-panel', 'extensive-thyroid-panel', 'essential-womens-health-check', 'essential-mens-panel', 'sti-screen'].map((h) => { const t = byH(h); if (!t) return ''; const im = h === 'sti-screen' ? ['hero-pool', 'An ocean rock pool at first light'] : shopImg(t); return `<a class="e-mini" href="/tests/${t.handle}"><img src="/assets/img/home/${im[0]}.jpg" alt="" loading="lazy" width="176" height="176"><span class="e-mini-t"><b>${esc(t.title)}</b><span>${esc(E_FOR[h] || '')} · ${displayNames(t).length} tests</span></span><span class="e-mini-p">${money(t.price)}</span><span class="e-mini-go" aria-hidden="true">→</span></a>`; }).join('')}</div>`;
  })(),
  HP_ROWS: catalog.tests.map((t) => { const names = displayNames(t); const blurb = (PCOPY[t.handle] || {}).lead || t.blurb || ''; return `<a class="x-row" href="/tests/${t.handle}"><span class="x-row-name"><b>${esc(t.title)}</b><span>${esc(blurb)}</span></span><span class="x-row-incl">${esc(names.slice(0, 4).join(', '))}${names.length > 4 ? ` and ${names.length - 4} more` : ''}</span><span class="x-row-n">${names.length} tests</span><span class="x-row-p">${money(t.price)}</span><span class="x-row-go" aria-hidden="true">→</span></a>`; }).join('\n'),
  HP_CARDS: ['ultimate-performance-screen', 'core-health-check', 'male-hormonal-test', 'womens-hormonal-package', 'complete-wellness-panel', 'extensive-thyroid-panel'].map((h) => catalog.tests.find((x) => x.handle === h)).filter(Boolean).map(photoCard).join('\n'),
  GOALS: `<div class="hp">${grabSection('<section class="hp-sec"><div class="hp-wrap"><h2>What do you want to find out?</h2>')}</div>`,
  WHYS: `<div class="hp">${grabSection('<section class="hp-dark">')}</div>`,
  ALL_TESTS: sorted.map(row).join('\n'),
  HOME_TESTS: homeTests(),
  BUILDER_FEE: catalog.base ? `A ${money(catalog.base.price)} build-your-own fee applies to each order.` : '',
  QUIZ_DATA: JSON.stringify({
    tests: Object.fromEntries([...RANGE.flatMap((d) => d.items.map((c) => [c.slug, { title: c.name, price: c.price, url: c.url || `/range/${c.slug}`, count: String(c.count || c.incl.length), includes: c.incl.slice(0, 4).join(', '), homeOnly: false, markers: c.incl, single: null, slugs: null }])), ...catalog.tests.filter((t) => !SUCCESSOR[t.handle] && t.handle !== 'sti-screen').map((t) => [t.handle, { title: t.title, price: t.price, url: `/tests/${t.handle}`, count: String(displayNames(t).length), includes: summary(t, 4), homeOnly: !t.centreVariant, markers: displayNames(t), single: (singleTests(t) || {}).sum || null, slugs: (singleTests(t) || {}).slugs || null }])]),
    addons: Object.fromEntries(catalog.addons.map((a) => [a.title.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), { title: a.title.trim(), price: a.price }])),
    base: catalog.base ? catalog.base.price : 0,
    homeVisit: catalog.homeVisit ? catalog.homeVisit.price : null, quizHomeFrom: QUIZ_HOME_FROM
  }).replace(/</g, '\\u003c')
};
// Topic links for the tests page
{
  const TP = JSON.parse(readFileSync(join(ROOT, 'data/topics.json'), 'utf8')).topics;
  const nm = (tp) => tp.label;
  fragments.TOPIC_LINKS = TP.map((tp) => `<a href="/blood-tests/${tp.slug}" style="padding: 10px 16px; border-radius: 999px; border: 1px solid #D3D8D0; background: #FFFFFF; font-weight: 600; font-size: 15px">${esc(nm(tp).replace(/^./, (c) => c.toUpperCase()))}</a>`).join('\n');
}
const fillFragments = (html) => html.replace(/<!--@([A-Z_]+)-->/g, (m, k) => (k in fragments ? fragments[k] : m));

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('_')) continue; // templates
    const p = join(dir, name);
    const rel = relative(SRC, p);
    const dest = join(OUT, rel);
    if (statSync(p).isDirectory()) { mkdirSync(dest, { recursive: true }); walk(p); continue; }
    if (extname(name) !== '.html') { copyFileSync(p, dest); continue; }
    writeFileSync(dest, finalize(fillFragments(readFileSync(p, 'utf8')), rel));
    if (!['404.html', 'checkout.html', 'order-confirmed.html', 'partner-referral.html', 'quiz.html', 'optimal.html', 'optimal-home.html', 'optimal-portal.html', 'thirdspring.html', 'baseline.html', 'empowered.html', 'empowered-portal.html', 'como.html', 'como-portal.html', 'lighthouse.html', 'lighthouse-portal.html', 'hydralyfe.html', 'hydralyfe-portal.html', 'resultsguy.html', 'protcl.html'].includes(name)) pages.push(rel === 'index.html' ? '/' : '/' + rel.replace(/\.html$/, ''));
  }
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
walk(SRC);

// ---------- Product pages ----------
const tpl = readFileSync(join(SRC, '_product.html'), 'utf8');
mkdirSync(join(OUT, 'tests'), { recursive: true });
const siteUrl = config.siteUrl.replace(/\/$/, '');
const COPY = JSON.parse(readFileSync(join(ROOT, 'data/panel-content.json'), 'utf8'));
const GROUP_LABEL = Object.fromEntries(MK.groups);
const GROUP_ORDER = MK.groups.map((g) => g[0]);
const tick = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#17302A" stroke-width="2.4" aria-hidden="true" style="flex: none; margin-top: 3px"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';

// Resolve Shopify marker text to the marker library: [{ key, name, about, group }]
function resolveMarkers(t) {
  const out = [], seen = new Set();
  for (const raw of t.markers) {
    const ali = MK.aliases[raw];
    if (!ali) { out.push({ key: null, name: raw, about: null, group: 'other' }); continue; }
    for (const a of ali) {
      const key = typeof a === 'string' ? a : a.key;
      if (seen.has(key)) continue; seen.add(key);
      const m = MK.markers[key];
      out.push({ key, name: (typeof a === 'object' && a.name) || m.name, about: m.about, group: m.group });
    }
  }
  return out;
}
const resolved = new Map(catalog.tests.map((t) => [t.handle, resolveMarkers(t)]));
const keysOf = (t) => new Set(resolved.get(t.handle).map((m) => m.key).filter(Boolean));
const unmapped = new Set();

for (const t of catalog.tests) {
  const copy = COPY[t.handle] || {};
  const items = resolved.get(t.handle);
  items.filter((m) => !m.key && t.kind === 'panel').forEach((m) => unmapped.add(`${t.handle}: ${m.name}`));
  const keys = keysOf(t);
  const catLabel = CATEGORY_LABELS[primaryCat(t)];
  const single = items.length === 1 && items[0].about;
  const lead = copy.lead || t.blurb || (single ? `${items[0].about} No referral needed.` : t.kind === 'panel'
    ? `A ${items.length}-test ${catLabel.toLowerCase()} panel with no referral needed.`
    : `A private ${t.title.replace(/ test$/i, '')} test with no referral needed.`);
  const count = copy.count || String(items.length);
  const countLabel = count === '1' ? '1 test' : `${count} tests`;

  // Collection options. Home visit = the test plus the $75 home collection add-on,
  // unless Shopify already has a home variant at exactly that price.
  const hv = catalog.homeVisit;
  let home = null;
  // Checkout runs on Stripe via /checkout; home visit = the panel plus the home visit fee
  const coHref = (h) => `/checkout?panel=${encodeURIComponent(t.handle)}${h ? '&home=1' : ''}`;
  if (t.centreVariant && hv) home = { href: coHref(true), price: t.price + hv.price, extra: hv.price };
  const opt = (value, checked, href, price, label, sub, right) => `<label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 18px; border-radius: 18px; border: 1px solid #D3D8D0; cursor: pointer"><span style="display: flex; gap: 12px; align-items: center"><input type="radio" name="pp-mode" value="${value}"${checked ? ' checked' : ''} data-href="${href}" data-price="${money(price)}" style="width: 20px; height: 20px; accent-color: #17302A"><span style="display: flex; flex-direction: column"><span style="font-weight: 700">${label}</span><span style="font-size: 14px; color: #4B5650">${sub}</span></span></span><span style="font-weight: 700">${right}</span></label>`;
  const centreOption = t.centreVariant ? opt('centre', true, coHref(false), t.price, 'Walk-in centre', '2,000+ partner centres', 'Included')
    : '<p style="margin: 0; font-size: 14px; color: #4B5650">This test is currently available with a home visit only.</p>';
  const homeOption = home ? opt('home', !t.centreVariant, home.href, home.price, 'Nurse at home', 'Home or workplace visit', home.extra ? '+' + money(home.extra) : 'Included')
    : '<p style="margin: 0; font-size: 14px; color: #4B5650">Need a home visit for this test? <a href="/book" style="text-decoration: underline">Request a nurse</a>.</p>';
  const startPrice = t.centreVariant ? t.price : home ? home.price : t.price;
  const startHref = t.centreVariant ? coHref(false) : home ? home.href : '/contact';

  // Preparation
  const morningHormones = ['testosterone', 'cortisol'].filter((k) => keys.has(k)).map((k) => MK.markers[k].name.toLowerCase());
  const prep = [];
  if (keys.has('insulin')) prep.push(['Fast for 8 to 12 hours', 'This test includes fasting insulin. Have nothing but water beforehand, and keep taking prescribed medication unless your doctor advises otherwise.']);
  if (morningHormones.length) prep.push(['Book a morning collection', `${morningHormones.join(' and ').replace(/^./, (c) => c.toUpperCase())} ${morningHormones.length > 1 ? 'are' : 'is'} highest in the morning, so a morning collection gives the most comparable result.`]);
  if (keys.has('ctng')) prep.push(['Includes a urine sample', 'Your urine sample is collected at the same appointment as your blood test.']);
  prep.push(['Drink water as normal', 'Being well hydrated makes collection easier. Wear a top with sleeves that roll up easily.']);
  const prepLabel = keys.has('insulin') ? 'Fasting required' : morningHormones.length ? 'Morning collection' : null;
  const prepHtml = `<section style="max-width: 1320px; margin: 0 auto; padding: 88px 24px 0; display: flex; flex-wrap: wrap; gap: 48px">
<div style="flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 14px"><span style="font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #A4502E">Before your collection</span><h2 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(30px, 3.6vw, 44px); line-height: 1.04; letter-spacing: -0.035em">How to prepare.</h2><p style="margin: 0; color: #4B5650">If your doctor has given you different instructions, follow those. Our <a href="/prepare" style="text-decoration: underline">preparation guide</a> has more detail.</p></div>
<ol style="flex: 2 1 560px; min-width: 0; margin: 0; padding: 0; list-style: none; border-top: 1px solid #1C2420">
${prep.map(([h, p], i) => `<li style="display: flex; gap: 20px; padding: 20px 0; border-bottom: 1px solid #DCE0D8"><span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; color: #A4502E; min-width: 28px">0${i + 1}</span><span style="display: flex; flex-direction: column; gap: 4px"><span style="font-weight: 700; font-size: 18px">${h}</span><span style="color: #4B5650">${p}</span></span></li>`).join('\n')}
</ol>
</section>`;

  // Facts row
  const fact = (k, v, first) => `<div style="padding: 18px${first ? ' 18px 18px 0' : ''}; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; color: #5A645E; font-weight: 600">${k}</span><span style="font-weight: 700; font-size: 18px">${v}</span></div>`;
  const facts = [fact('Included', countLabel, true), fact('Referral', 'Not needed'), fact('Collection', t.centreVariant && home ? 'Centre or home' : t.centreVariant ? 'Partner centre' : 'Home visit'), fact(prepLabel ? 'Preparation' : 'Results', prepLabel || 'Doctor-reviewed')].join('\n');

  // Suited to + group summary
  const suited = (copy.whoFor || []).length ? `<div style="display: flex; flex-direction: column; gap: 12px; max-width: 640px"><span style="font-weight: 700">Suited to</span><ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px">${copy.whoFor.map((w) => `<li style="display: flex; gap: 10px; color: #4B5650">${tick}${esc(w)}</li>`).join('')}</ul></div>` : '';
  const groups = [];
  for (const g of [...GROUP_ORDER, 'other']) { const ms = items.filter((m) => m.group === g); if (ms.length) groups.push([g, ms]); }
  const glance = t.kind === 'panel' && groups.length > 1 ? `<div style="display: flex; flex-wrap: wrap; gap: 8px">${groups.map(([g, ms]) => `<span style="padding: 8px 14px; border-radius: 999px; border: 1px solid #D3D8D0; font-size: 14px; font-weight: 600">${esc(GROUP_LABEL[g] || 'Other')} <span style="color: #A4502E">${ms.length}</span></span>`).join('')}</div>` : '';

  // What is tested, grouped
  const markersHtml = groups.map(([g, ms]) => `<div class="pp-group" style="background: #FFFFFF; border-radius: 24px; padding: 26px 28px; display: flex; flex-direction: column; gap: 4px">
<div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding-bottom: 10px"><h3 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 22px; letter-spacing: -0.02em">${esc(g === 'other' ? (groups.length === 1 ? t.title : 'Also included') : GROUP_LABEL[g])}</h3><span style="font-size: 14px; color: #5A645E; font-weight: 600">${ms.length === 1 ? '1 test' : ms.length + ' tests'}</span></div>
<ul style="margin: 0; padding: 0; list-style: none">${ms.map((m) => `<li style="display: flex; gap: 10px; padding: 12px 0; border-top: 1px solid #E3E6E0">${tick}<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 700">${esc(m.name)}</span>${m.about ? `<span style="font-size: 15px; color: #4B5650">${esc(m.about)}</span>` : ''}</span></li>`).join('')}</ul>
</div>`).join('\n');

  // Upgrade suggestion: cheapest panel that contains everything in this one
  let upgrade = '';
  if (t.kind === 'panel' && keys.size) {
    const up = catalog.tests.filter((x) => x.kind === 'panel' && x.handle !== t.handle && x.price > t.price && [...keys].every((k) => keysOf(x).has(k)) && keysOf(x).size > keys.size).sort((a, b) => a.price - b.price)[0];
    if (up) {
      const extra = resolved.get(up.handle).filter((m) => m.key && !keys.has(m.key));
      const names = extra.slice(0, 3).map((m) => m.name.replace(/ \(.*\)$/, '')).join(', ');
      upgrade = `<a href="/tests/${up.handle}" style="display: flex; flex-direction: column; gap: 4px; padding: 16px 18px; border-radius: 18px; background: #FBEDE4; color: #1C2420"><span style="font-size: 13px; font-weight: 700; color: #A4502E">Want the fuller picture?</span><span style="font-weight: 700">${esc(up.title)} adds ${extra.length} more test${extra.length === 1 ? '' : 's'} for +${money(Math.round((up.price - t.price) * 100) / 100)}</span><span style="font-size: 14px; color: #4B5650">Including ${esc(names)}${extra.length > 3 ? ' and more' : ''}.</span></a>`;
    }
  }

  // FAQ
  const faq = [
    ['Do I need a referral?', 'No. We issue the pathology request form with your order, so there is no GP visit needed.'],
    home && home.extra ? ['Can a nurse come to me?', `Yes. Choose "Nurse at home" and a home visit is added for ${money(home.extra)}. A registered nurse collects at your home or workplace. You can check your postcode on our <a href="${config.bookingUrl}" style="text-decoration: underline">booking page</a>.`] : null,
    ['How should I prepare?', prep.slice(0, -1).length ? prep.slice(0, -1).map(([h, p]) => `${h}. ${p}`).join(' ') + ' Drink water as normal beforehand.' : 'Drink water as normal and wear a top with sleeves that roll up easily. If your doctor has given you instructions, follow those.'],
    ['Is this covered by Medicare?', 'This is a private test ordered without a GP referral, so Medicare rebates do not apply.'],
    ['Can I share my results with my GP?', 'Yes. Your report is yours to forward to any doctor.']
  ].filter(Boolean);
  const faqHtml = faq.map(([q, a]) => `<details style="border-bottom: 1px solid #DCE0D8; padding: 20px 0"><summary style="display: flex; justify-content: space-between; align-items: center; gap: 16px; font-weight: 700; font-size: 19px; min-height: 44px">${q}<span class="faq-plus" aria-hidden="true" style="font-size: 28px; font-weight: 400; color: #A4502E; transition: transform 0.2s">+</span></summary><p style="margin: 12px 0 0; color: #4B5650">${a}</p></details>`).join('\n');
  const strip = (h) => h.replace(/<[^>]+>/g, '');

  const related = catalog.tests.filter((x) => x.handle !== t.handle && x.cats.includes(primaryCat(t))).sort((a, b) => (b.kind === t.kind) - (a.kind === t.kind) || Math.abs(a.price - t.price) - Math.abs(b.price - t.price)).slice(0, 3);
  const url = `${siteUrl}/tests/${t.handle}`;
  const jsonld = JSON.stringify([
    { '@context': 'https://schema.org', '@type': 'Product', name: t.title, description: lead, url, image: `${siteUrl}/assets/img/og.jpg`,
      brand: { '@type': 'Brand', name: 'Express Pathology' },
      offers: { '@type': 'Offer', priceCurrency: 'AUD', price: startPrice.toFixed(2), availability: 'https://schema.org/InStock', url } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl + '/' },
      { '@type': 'ListItem', position: 2, name: 'Blood tests', item: siteUrl + '/tests' },
      { '@type': 'ListItem', position: 3, name: t.title, item: url }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) }
  ]).replace(/</g, '\\u003c');

  const vals = {
    title: esc(t.title), metaTitle: esc(SEO.panelTitle(t, count)), handle: t.handle, kindLabel: t.handle === catalog.flagship ? 'Our flagship panel' : 'Panel', categoryLabel: esc(catLabel), lead: esc(lead),
    metaDescription: esc(`${t.title}: ${lead} ${money(startPrice)}, no referral needed, collected at a partner centre or at home.`.slice(0, 300)),
    priceLabel: money(startPrice), buyUrl: startHref,
    includedHeading: copy.includedHeading || (count === '1' ? 'What this test measures.' : `${count} tests in one collection.`), jsonld
  };
  const photoName = (HERO.products || {})[t.handle];
  const photo = heroPhoto(photoName, `${t.title} home blood collection`, 'object-position: center 25%', { eager: false });

  // ----- Redesigned product page slots -----
  const pdImg = shopImg(t);
  const pdImg2 = ['r-home', 'A nurse packing up after a home blood test, with a plaster on the inside of the patient\'s elbow'];
  const pdFirst = ['testosterone', 'ferritin', 'vitamin-d', 'tsh', 'hba1c'].map((k) => items.find((x) => x.key === k)).find(Boolean);
  const pdWho = ((copy.whoFor || []).length ? copy.whoFor : ['Anyone who wants a clear baseline of their health', 'People keeping an eye on something they already know about', 'Anyone who wants results explained by a doctor']).map((w) => `<li>${esc(w)}</li>`).join('');
  const pdCmp = [t, ...related.slice(0, 2)];
  const pdGroupsOf = (x) => { const o = {}; for (const mk of resolved.get(x.handle)) o[mk.group] = (o[mk.group] || 0) + 1; return o; };
  const pdG = pdCmp.map(pdGroupsOf);
  const pdRows = [...GROUP_ORDER, 'other'].filter((g) => pdG.some((o) => o[g]));
  const PD = {
    PD_PHOTO: `<img src="/assets/img/home/${pdImg[0]}.jpg" alt="${esc(pdImg[1])}" width="800" height="600" fetchpriority="high">`,
    PD_PHOTO2: `<img class="hp-photo" src="/assets/img/home/${pdImg2[0]}.jpg" alt="${esc(pdImg2[1])}" width="800" height="600" loading="lazy">`,
    PD_COUNT: esc(countLabel),
    PD_SAMPLE: false ? `<div class="pd-float" aria-hidden="true"><small>Sample result</small><b>${esc(pdFirst.name.replace(/ \(.*\)$/, ''))}</b><i><u></u></i><em>In range</em></div>` : '',
    PD_FACTS: [countLabel, 'No referral needed', 'Results in 48 to 72 hours', prepLabel].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(''),
    PD_GLANCE: groups.length > 1 ? `<ul class="pd-glance">${groups.map(([g, ms]) => `<li>${esc(GROUP_LABEL[g] || 'Also included')}<span>${ms.length}</span></li>`).join('')}</ul>` : '',
    PD_GROUPS: groups.map(([g, ms], i) => `<details class="pd-acc"${i === 0 ? ' open' : ''}><summary>${esc(g === 'other' ? (groups.length === 1 ? t.title : 'Also included') : GROUP_LABEL[g])}<small>${ms.length} ${ms.length === 1 ? 'test' : 'tests'}</small></summary><ul>${ms.map((mk) => `<li><b>${esc(mk.name)}</b>${mk.about ? `<span>${esc(mk.about)}</span>` : ''}</li>`).join('')}</ul></details>`).join('\n'),
    PD_WHO: pdWho,
    PD_STEPS: `<div>${grabSection('<section class="hp-sec" id="how">').replace(' id="how"', '')}</div>`,
    PD_PREP: `<section class="hp-sec"><div class="hp-wrap"><h2>How to prepare</h2><p class="hp-sub">If your doctor has given you different instructions, follow those.</p><div class="hp-steps">${prep.map(([h, d], i) => `<div class="hp-step"><span class="hp-step-num">${i + 1}</span><div><h3>${esc(h)}</h3><p>${esc(d)}</p></div></div>`).join('')}</div></div></section>`,
    PD_COMPARE: pdCmp.length > 1 ? `<section class="hp-sec"><div class="hp-wrap"><h2>How ${esc(t.title)} compares</h2><div class="pd-scroll"><table class="pd-cmp"><thead><tr><th scope="col"></th>${pdCmp.map((x, i) => `<th scope="col"${i === 0 ? ' class="me"' : ''}>${i === 0 ? '<small>THIS TEST</small>' : ''}${esc(x.title)}</th>`).join('')}</tr></thead><tbody><tr><td>Price</td>${pdCmp.map((x, i) => `<td${i === 0 ? ' class="me"' : ''}><b>${money(x.price)}</b></td>`).join('')}</tr><tr><td>Tests included</td>${pdCmp.map((x, i) => `<td${i === 0 ? ' class="me"' : ''}>${resolved.get(x.handle).length}</td>`).join('')}</tr>${pdRows.map((g) => `<tr><td>${esc(GROUP_LABEL[g] || 'Other')}</td>${pdG.map((o, i) => `<td${i === 0 ? ' class="me"' : ''}>${o[g] ? o[g] + (o[g] === 1 ? ' test' : ' tests') : '<span style="color: #9AA39E">Not included</span>'}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><td></td>${pdCmp.map((x, i) => `<td${i === 0 ? ' class="me"' : ''}>${i === 0 ? '<a href="#pp-box">Order this test</a>' : `<a href="/tests/${x.handle}">View test</a>`}</td>`).join('')}</tr></tfoot></table></div></div></section>` : '',
    PD_FAQ: faq.map(([q, an]) => `<details class="hp-faq"><summary>${q}</summary><p>${an}</p></details>`).join('')
  };
  const slots = { ...PD, ORDER_NEXT: fragments.ORDER_NEXT, ORDER_FLOW: fragments.ORDER_FLOW, PHOTO: false ? `<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 80px"><div style="width: 100%; height: clamp(240px, 40vw, 560px); border-radius: 28px; overflow: hidden; background: #E8EDE6">${photo}</div></section>` : '', FACTS: facts, SUITED: suited, GLANCE: glance, CENTRE_OPTION: centreOption, HOME_OPTION: homeOption, UPGRADE: upgrade, MARKERS: markersHtml, PREP: prepHtml, FAQ: faqHtml, RELATED: related.map((x) => photoCard(x)).join('\n'), PIMG: `<div class="hp-pimg"><img src="/assets/img/home/${shopImg(t)[0]}.jpg" alt="${esc(shopImg(t)[1])}" width="800" height="600" fetchpriority="high"></div>`, REPORT: HP_REPORT.replace('href="/tests" style="margin-top: 22px">Choose your test', 'href="#pp-box" style="margin-top: 22px">Order this test'), REVIEWS: HP_REVIEWS };
  const html = tpl.replace(/\{\{@(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m)).replace(/<!--@([A-Z_]+)-->/g, (m, k) => (k in slots ? slots[k] : m));
  const rel = `tests/${t.handle}.html`;
  let outHtml = html;
  if (t.handle === 'sti-screen' && existsSync(join(SRC, '_sti.html'))) {
    // Preview: three-level STI page at the same address
    const STI_FAQ = [
      ['What is an STI health check?', 'An STI health check is a set of tests for common sexually transmissible infections. Many cause no symptoms, so a check is the only way to know. Our Standard test covers chlamydia, gonorrhoea, syphilis, HIV, hepatitis B and hepatitis C.'],
      ['Is an STD check the same as an STI test?', 'Yes. STD and STI mean the same thing. STI is the term Australian health services use now.'],
      ['Do I need symptoms to get tested?', 'No. This test is for people without symptoms who want a routine check. If you have symptoms, see a doctor or a sexual health clinic, because you may need an examination and different tests.'],
      ['How is the sample collected?', 'Chlamydia and gonorrhoea are tested from a urine sample. Syphilis, HIV, hepatitis and herpes are tested from a blood sample. Both are collected at the same visit.'],
      ['Is it confidential?', 'Yes. You order online, your request form is emailed to you, and your results are sent to you. We do not send them to your GP unless you choose to share them. By law, laboratories notify the health department of some infections; that process is confidential.'],
      ['How soon after sex can I test?', 'It depends on the infection. Some show within two weeks and others take up to 12 weeks or longer. See the waiting periods on this page. If you test early, you may need to test again.'],
      ['What happens if my result is positive?', 'A doctor reviews every result and explains it in writing. If a result is urgent, our team calls you. Your report explains the next step, and your doctor or a sexual health clinic confirms the result and arranges treatment.'],
      ['Is this covered by Medicare?', 'No. This is a private test ordered without a referral, so Medicare rebates do not apply. Testing through a GP or a public sexual health clinic is often free.']
    ];
    const faqHtml2 = STI_FAQ.map(([q, a]) => `<details class="hp-faq"><summary>${q}</summary><p>${a}</p></details>`).join('');
    const stiMain = readFileSync(join(SRC, '_sti.html'), 'utf8').replace('<!--@STI_FAQ-->', faqHtml2).replace('<!--@REPORT-->', HP_REPORT.replace('href="/tests" style="margin-top: 22px">Choose your test', 'href="#pp-box" style="margin-top: 22px">Choose your STI test'));
    const stiDesc = 'Order a private STI test online with no referral. Chlamydia, gonorrhoea, syphilis, HIV and hepatitis options, collected at 2,000+ centres or at home, with doctor-reviewed results.';
    const stiLd = JSON.stringify([{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: STI_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }]).replace(/</g, '\\u003c');
    outHtml = html.replace(/<main id="main">[\s\S]*<\/main>/, () => stiMain)
      .replace(/<title>[\s\S]*?<\/title>/, '<title>STI Test Online | Private STI Check, No Referral | Express Pathology</title>')
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${stiDesc}">`)
      .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="Private STI test, ordered online | Express Pathology">')
      .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${stiDesc}">`)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<script type="application/ld+json">${stiLd}</script>`);
  }
  writeFileSync(join(OUT, rel), finalize(outHtml, rel));
  if (!SUCCESSOR[t.handle]) pages.push(`/tests/${t.handle}`);
}
if (unmapped.size) console.warn('Note: panel markers without a plain-English description (add to data/markers.json):\n  ' + [...unmapped].join('\n  '));

// ---------- Area pages (local search) ----------
{
  const shell = readFileSync(join(SRC, '_page.html'), 'utf8');
  const AREAS = JSON.parse(readFileSync(join(ROOT, 'data/areas.json'), 'utf8')).areas.filter((a) => a.suburbs.length);
  mkdirSync(join(OUT, 'mobile-blood-collection'), { recursive: true });
  const fromPrice = Math.min(...catalog.tests.map((t) => t.price));
  const H2 = "margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(30px, 3.6vw, 48px); line-height: 1.04; letter-spacing: -0.035em";
  const EYEBROW = 'font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #A4502E';
  const inName = (a) => a.name; // names already carry "the" where needed
  const plain = (a) => a.name.replace(/^the /, '');
  const feeLine = (a) => a.metro.length && a.regional.length ? `${config.metroFee} metro, ${config.regionalFee} regional` : a.metro.length ? config.metroFee : config.regionalFee;
  const render = (vals, body) => finalize(shell.replace(/\{\{@(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m)).replace('<!--@BODY-->', body), 'x.html');
  const postcodeForm = (label) => `<form action="${config.bookingUrl}" method="get" style="display: flex; flex-wrap: wrap; gap: 10px; max-width: 520px"><label for="pc-check" class="sr-only">Postcode</label><input id="pc-check" name="postcode" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="Enter your postcode" style="flex: 1 1 200px; min-height: 54px; border: 1px solid #D3D8D0; border-radius: 999px; padding: 0 22px; font: inherit; background: #FFFFFF; color: #1C2420"><button type="submit" style="flex: none; min-height: 54px; padding: 0 26px; border: 0; border-radius: 999px; background: #17302A; color: #F7F4EF; font: inherit; font-weight: 700; cursor: pointer">${label}</button></form>`;
  const faqItem = (q, a) => `<details style="border-bottom: 1px solid #DCE0D8; padding: 20px 0"><summary style="display: flex; justify-content: space-between; align-items: center; gap: 16px; font-weight: 700; font-size: 19px; min-height: 44px">${q}<span class="faq-plus" aria-hidden="true" style="font-size: 28px; font-weight: 400; color: #A4502E; transition: transform 0.2s">+</span></summary><p style="margin: 12px 0 0; color: #4B5650">${a}</p></details>`;
  const crumbs = (items) => `<nav aria-label="Breadcrumb" style="max-width: 1320px; margin: 0 auto; padding: 8px 24px 20px; font-size: 14px; color: #5A645E">${items.map(([n, h], i) => (h ? `<a href="${h}" style="color: #5A645E">${esc(n)}</a>` : `<span style="color: #1C2420; font-weight: 600">${esc(n)}</span>`)).join(' / ')}</nav>`;
  const areaCard = (a) => `<a href="/mobile-blood-collection/${a.slug}" style="display: flex; flex-direction: column; gap: 8px; padding: 24px; border-radius: 24px; background: #FFFFFF; border: 1px solid #DCE0D8"><span style="font-size: 13px; font-weight: 700; color: #5A645E">${a.state}</span><span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 22px; letter-spacing: -0.02em">${esc(plain(a).replace(/^./, (c) => c.toUpperCase()))}</span><span style="color: #4B5650; font-size: 15px">${a.suburbs.length} suburbs · ${feeLine(a)}</span></a>`;
  const featuredCards = featured.slice(0, 3).map((t) => card(t)).join('\n');

  for (const a of AREAS) {
    const Name = plain(a).replace(/^./, (c) => c.toUpperCase());
    const path = `/mobile-blood-collection/${a.slug}`;
    const examples = [...new Set(a.suburbs.map((s) => s[0]))];
    const pick = examples.filter((_, i) => i % Math.max(1, Math.floor(examples.length / 6)) === 0).slice(0, 6);
    const faq = [
      [`Do you cover my suburb ${SEO.prep(a)} ${inName(a)}?`, `We cover ${a.suburbs.length} suburbs across ${inName(a)}, including ${pick.slice(0, 4).join(', ')} and more. Enter your postcode on our <a href="${config.bookingUrl}" style="text-decoration: underline">booking page</a> to confirm straight away.`],
      [`How much is a home blood test ${SEO.prep(a)} ${inName(a)}?`, `With your own doctor's request form, a home visit is ${feeLine(a)}. If you order a private test from us, adding a home visit costs ${config.homeVisitAddOnFee}.`],
      ['Can the nurse come to my workplace?', 'Yes. A registered nurse can collect at your home or your workplace, whichever suits you.'],
      ['Do I need a referral?', `Not for our private tests. We issue the request form with your order. If your doctor has already given you a request form, upload it when you book.`]
    ];
    const suburbList = a.suburbs.map(([n, pc]) => `<li style="break-inside: avoid; padding: 6px 0; border-bottom: 1px solid #E3E6E0; display: flex; justify-content: space-between; gap: 8px"><span>${esc(n)}</span><span style="color: #5A645E; font-size: 14px">${pc}</span></li>`).join('');
    const body = `${crumbs([['Home', '/'], ['Areas we cover', '/mobile-blood-collection'], [Name]])}
<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 80px; display: flex; flex-wrap: wrap; align-items: center; gap: 40px 56px">
<div style="flex: 1 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 26px">
<span style="${EYEBROW}">Mobile blood collection · ${a.state}</span>
<h1 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(40px, 5.2vw, 76px); line-height: 1.0; letter-spacing: -0.04em; max-width: 1000px">Home blood tests ${SEO.prep(a)} ${esc(inName(a))}.</h1>
<p style="margin: 0; font-size: 20px; color: #4B5650; max-width: 720px">A registered nurse collects your blood test at home or at work, across ${a.suburbs.length} suburbs ${SEO.prep(a)} ${esc(inName(a))}. Use your doctor's request form, or order a private test online with no referral.</p>
${postcodeForm('Check my postcode')}
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); border-top: 1px solid #1C2420; max-width: 900px">
<div style="padding: 18px 18px 18px 0; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; color: #5A645E; font-weight: 600">Suburbs covered</span><span style="font-weight: 700; font-size: 20px">${a.suburbs.length}</span></div>
<div style="padding: 18px; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; color: #5A645E; font-weight: 600">Home visit with your form</span><span style="font-weight: 700; font-size: 20px">${feeLine(a)}</span></div>
<div style="padding: 18px; display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; color: #5A645E; font-weight: 600">Private tests</span><span style="font-weight: 700; font-size: 20px">From ${money(fromPrice)}</span></div>
</div>
</div>
<div style="flex: 1 1 400px; min-width: 0; aspect-ratio: 4 / 5; max-height: 560px; border-radius: 28px; overflow: hidden; background: #E8EDE6">${heroPhoto(HERO.areas[0], HERO.areas[1], 'object-position: 72% center', { fallback: true })}</div>
</section>

<section style="background: #E8EDE6"><div style="max-width: 1320px; margin: 0 auto; padding: 88px 24px; display: flex; flex-direction: column; gap: 32px">
<div style="display: flex; flex-direction: column; gap: 14px"><span style="${EYEBROW}">Two ways to book</span><h2 style="${H2}">However you need your test.</h2></div>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: 20px">
<div style="background: #FFFFFF; border-radius: 28px; padding: 32px; display: flex; flex-direction: column; gap: 14px"><span style="font-size: 13px; font-weight: 700; color: #A4502E">I have a request form</span><h3 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 28px; letter-spacing: -0.02em">Book a nurse to your door</h3><p style="margin: 0; color: #4B5650">Upload your doctor's pathology request form and choose a time that suits. The home visit fee is ${feeLine(a)}.</p><a href="${config.bookingUrl}" class="btn btn-dark" style="align-self: flex-start; margin-top: auto">Book a home visit</a></div>
<div style="background: #17302A; color: #F7F4EF; border-radius: 28px; padding: 32px; display: flex; flex-direction: column; gap: 14px"><span style="font-size: 13px; font-weight: 700; color: #F2A981">No referral needed</span><h3 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 28px; letter-spacing: -0.02em">Order a private blood test</h3><p style="margin: 0; color: #C5D1CA">Choose from our panels or build your own. Your request form is issued with your order, and a home visit can be added for ${config.homeVisitAddOnFee}.</p><a href="/tests" class="btn" style="align-self: flex-start; margin-top: auto; background: #F2A981; color: #1C2420">Browse blood tests</a></div>
</div>
</div></section>

<section style="max-width: 1320px; margin: 0 auto; padding: 88px 24px 0; display: flex; flex-direction: column; gap: 28px">
<div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 16px"><h2 style="${H2}">Popular tests ${SEO.prep(a)} ${esc(inName(a))}.</h2><a href="/tests" style="font-weight: 700; text-decoration: underline">See all tests</a></div>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px">${featuredCards}</div>
</section>

<section style="max-width: 1320px; margin: 0 auto; padding: 88px 24px 0; display: flex; flex-direction: column; gap: 20px">
<h2 style="${H2}">Suburbs we cover ${SEO.prep(a)} ${esc(inName(a))}.</h2>
<p style="margin: 0; color: #4B5650; max-width: 720px">Home visits are available across these suburbs. If yours is not listed, send a request anyway and our team will check.</p>
${SEO.areaFees(a)}
<details style="border-top: 1px solid #1C2420; padding-top: 16px"><summary style="font-weight: 700; cursor: pointer; min-height: 44px; display: flex; align-items: center">Show all ${a.suburbs.length} suburbs</summary><ul style="margin: 16px 0 0; padding: 0; list-style: none; columns: 4 220px; column-gap: 32px">${suburbList}</ul></details>
</section>

<section style="max-width: 1320px; margin: 0 auto; padding: 88px 24px; display: flex; flex-wrap: wrap; gap: 48px">
<h2 style="flex: 1 1 320px; margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(30px, 3.6vw, 44px); line-height: 1.04; letter-spacing: -0.035em">Questions</h2>
<div style="flex: 2 1 560px; min-width: 0; display: flex; flex-direction: column; border-top: 1px solid #1C2420">${faq.map(([q, x]) => faqItem(q, x)).join('\n')}</div>
</section>

<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 96px; display: flex; flex-direction: column; gap: 24px">
<h2 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(26px, 3vw, 36px); letter-spacing: -0.035em">Other areas we cover</h2>
<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px">${AREAS.filter((x) => x !== a).map(areaCard).join('\n')}</div>
</section>`;
    const url = siteUrl + path;
    const jsonld = JSON.stringify([
      { '@context': 'https://schema.org', '@type': 'Service', name: `Mobile blood collection ${SEO.prep(a)} ${inName(a)}`, serviceType: 'Mobile pathology collection', url,
        provider: { '@type': 'Organization', name: 'Express Pathology', url: siteUrl + '/', telephone: config.phone },
        areaServed: { '@type': 'Place', name: `${Name}, ${a.state}, Australia` } },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl + '/' },
        { '@type': 'ListItem', position: 2, name: 'Areas we cover', item: siteUrl + '/mobile-blood-collection' },
        { '@type': 'ListItem', position: 3, name: Name, item: url }] },
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, x]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: x.replace(/<[^>]+>/g, '') } })) }
    ]).replace(/</g, '\\u003c');
    const vals = { pageTitle: esc(SEO.areaTitle(a, Name, a.metro.length ? config.metroFee : config.regionalFee)), path, jsonld,
      metaDescription: esc(`Mobile blood collection and home blood tests ${SEO.prep(a)} ${inName(a)}. A registered nurse comes to your home or work across ${a.suburbs.length} suburbs. ${feeLine(a)} with your request form, or order a private test with no referral.`) };
    writeFileSync(join(OUT, `mobile-blood-collection/${a.slug}.html`), render(vals, body));
    pages.push(path);
  }

  // Index of all areas
  const byState = ['NSW', 'ACT', 'VIC', 'QLD', 'SA', 'WA', 'NT'].map((st) => [st, AREAS.filter((a) => a.state === st)]).filter(([, l]) => l.length);
  const total = AREAS.reduce((n, a) => n + a.suburbs.length, 0);
  const body = `${crumbs([['Home', '/'], ['Areas we cover']])}
<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 64px; display: flex; flex-direction: column; gap: 26px">
<span style="${EYEBROW}">Areas we cover</span>
<h1 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(40px, 6vw, 84px); line-height: 1.0; letter-spacing: -0.04em; max-width: 1000px">A nurse at your door, in ${total.toLocaleString('en-AU')}+ suburbs.</h1>
<p style="margin: 0; font-size: 20px; color: #4B5650; max-width: 720px">Mobile blood collection across Australia's major cities and a growing list of regional centres. Enter your postcode to check your address.</p>
${postcodeForm('Check my postcode')}
</section>
<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 96px; display: flex; flex-direction: column; gap: 40px">
${byState.map(([st, l]) => `<div style="display: flex; flex-direction: column; gap: 16px"><h2 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 28px; letter-spacing: -0.02em; border-top: 1px solid #1C2420; padding-top: 18px">${{ NSW: 'New South Wales', ACT: 'Australian Capital Territory', VIC: 'Victoria', QLD: 'Queensland', SA: 'South Australia', WA: 'Western Australia', NT: 'Northern Territory' }[st]}</h2><div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px">${l.map(areaCard).join('\n')}</div></div>`).join('\n')}
</section>`;
  const jsonld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Service', name: 'Mobile blood collection', serviceType: 'Mobile pathology collection', url: siteUrl + '/mobile-blood-collection', provider: { '@type': 'Organization', name: 'Express Pathology', url: siteUrl + '/' }, areaServed: AREAS.map((a) => ({ '@type': 'Place', name: `${plain(a).replace(/^./, (c) => c.toUpperCase())}, ${a.state}` })) }).replace(/</g, '\\u003c');
  writeFileSync(join(OUT, 'mobile-blood-collection.html'), render({ pageTitle: 'Mobile Blood Collection Areas | Express Pathology', path: '/mobile-blood-collection', jsonld,
    metaDescription: `Mobile blood collection at home or work across ${total.toLocaleString('en-AU')}+ suburbs in Sydney, Melbourne, Brisbane, Perth, Adelaide, Canberra and regional Australia.` }, body));
  pages.push('/mobile-blood-collection');
}

// Price index for Stripe checkout (server-side source of truth; committed; regenerated each build)
{
  const slugA = (x) => String(x).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const fee = (v) => Number(String(v).replace(/[^0-9.]/g, ''));
  const cov = JSON.parse(readFileSync(join(ROOT, 'data/coverage.json'), 'utf8'));
  // Lab test lines for the pathology request form
  const rf = JSON.parse(readFileSync(join(ROOT, 'data/request-form.json'), 'utf8'));
  const missing = catalog.tests.filter((t) => t.centreVariant && !(rf.panels[t.handle] || []).length).map((t) => t.handle);
  if (missing.length) throw new Error('data/request-form.json has no request form lines for: ' + missing.join(', '));
  const idx = {
    panels: Object.fromEntries(catalog.tests.filter((t) => t.centreVariant).map((t) => [t.handle, { title: t.title, price: t.price, lines: rf.panels[t.handle] }])),
    addons: Object.fromEntries(catalog.addons.map((a) => [slugA(a.title), { title: a.title.trim(), price: a.price, lines: [rf.addons[a.title.trim()] || a.title.trim()] }])),
    fasting: rf.fasting,
    builderFee: catalog.base ? catalog.base.price : 0,
    homeVisit: catalog.homeVisit ? catalog.homeVisit.price : null,
    // Quiz funnel offers (site.config.json). null = off
    quizHomeFrom: QUIZ_HOME_FROM, quizDiscount: QUIZ_DISCOUNT,
    welcome: WELCOME,
    ownForm: { metro: fee(config.metroFee), regional: fee(config.regionalFee) },
    metro: cov.metro || [], regional: cov.regional || [],
    // Metro postcodes within 40 km of a base: outside the listed area these pay the metro fee, all others regional (payment is always taken)
    metroAll: JSON.parse(readFileSync(join(ROOT, 'data/postcode-class.json'), 'utf8')).metro
  };
  // Strategy preview: the reworked range is orderable on this branch
  for (const d of RANGE) for (const c of d.items) {
    const lines = c.slug === 'sports-performance-test' ? rf.panels[SPORTS_FROM] : LINES[c.slug];
    if (!lines || !lines.length) throw new Error('data/range-lines.mjs has no request form lines for: ' + c.slug);
    idx.panels[c.slug] = { title: c.name, price: c.price, lines };
  }
  idx.extras = EXTRAS;
  writeFileSync(join(ROOT, 'lib/price-index.mjs'), '// Generated by build.mjs from the catalogue and coverage. Do not edit.\nexport default ' + JSON.stringify(idx) + ';\n');
  // Images for the request form PDF, embedded so the serverless function needs no file access
  const img = (f) => readFileSync(join(ROOT, 'data/form', f)).toString('base64');
  writeFileSync(join(ROOT, 'lib/form-assets.mjs'), '// Generated by build.mjs from data/form. Do not edit.\nexport default ' + JSON.stringify({ cyte: img('4cyte.png'), acl: img('acl.png'), healius: img('healius.png'), qr: img('qr-centres.png') }) + ';\n');
}

// Test index for serverless functions (committed; regenerated each build)
writeFileSync(join(ROOT, 'lib/test-index.mjs'), '// Generated by build.mjs. Known public tests for server-side validation.\nexport default ' + JSON.stringify(Object.fromEntries(catalog.tests.map((t) => [t.handle, { title: t.title, price: t.price }])), null, 1) + ';\n');

// ---------- Topic landing pages (search) ----------
{
  const shell = readFileSync(join(SRC, '_page.html'), 'utf8');
  const TOPICS = JSON.parse(readFileSync(join(ROOT, 'data/topics.json'), 'utf8')).topics;
  mkdirSync(join(OUT, 'blood-tests'), { recursive: true });
  const byHandle = Object.fromEntries(catalog.tests.map((t) => [t.handle, t]));
  const H2 = "margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(30px, 3.6vw, 48px); line-height: 1.04; letter-spacing: -0.035em";
  const EYEBROW = 'font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #A4502E';
  const tickT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#17302A" stroke-width="2.4" aria-hidden="true" style="flex: none; margin-top: 3px"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
  const faqItem = (q, a) => `<details style="border-bottom: 1px solid #DCE0D8; padding: 20px 0"><summary style="display: flex; justify-content: space-between; align-items: center; gap: 16px; font-weight: 700; font-size: 19px; min-height: 44px">${esc(q)}<span class="faq-plus" aria-hidden="true" style="font-size: 28px; font-weight: 400; color: #A4502E; transition: transform 0.2s">+</span></summary><p style="margin: 12px 0 0; color: #4B5650">${esc(a)}</p></details>`;
  const shortName = (tp) => tp.label;
  const topicLinks = TOPICS.map((tp) => `<a href="/blood-tests/${tp.slug}" style="padding: 10px 16px; border-radius: 999px; border: 1px solid #D3D8D0; background: #FFFFFF; font-weight: 600; font-size: 15px">${esc(shortName(tp).replace(/^./, (c) => c.toUpperCase()))}</a>`);

  const slugT = (x) => String(x).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const addonByTitle = Object.fromEntries(catalog.addons.map((a) => [a.title.trim().toLowerCase(), a]));
  const builderBlock = (tp) => {
    const items = (tp.builder || []).map((n) => addonByTitle[n.toLowerCase()]).filter(Boolean);
    if (!items.length) return '';
    const href = `/tests?add=${items.map((a) => slugT(a.title)).join(',')}#build`;
    return `<div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 20px; padding: 28px; border-radius: 28px; background: #FFFFFF; border: 1px solid #DCE0D8">
<div style="display: flex; flex-direction: column; gap: 10px; flex: 1 1 420px; min-width: 0"><span style="font-weight: 700; font-size: 20px">Only need one or two tests?</span><span style="color: #4B5650">Choose individual tests in Build Your Own and we combine them into one collection.${catalog.base ? ` A ${money(catalog.base.price)} build-your-own fee applies.` : ''}</span>
<div style="display: flex; flex-wrap: wrap; gap: 8px">${items.map((a) => `<span style="padding: 6px 12px; border-radius: 999px; background: #F7F4EF; font-size: 14px; font-weight: 600">${esc(a.title)} <span style="color: #5A645E; font-weight: 500">${money(a.price)}</span></span>`).join('')}</div></div>
<a href="${href}" class="btn btn-dark" style="flex: none">Build your own</a></div>`;
  };
  // Strategy preview: the new tests each topic page offers, first one featured.
  const TOPIC_RANGE = { testosterone: ['male-hormone-test', 'testosterone-test', 'mens-health-check'], 'female-hormones': ['female-hormone-test', 'menopause-test', 'womens-health-check'], thyroid: ['thyroid-test', 'tiredness-test', 'womens-health-check'], sti: ['sti-test-standard', 'sti-test-entry', 'sti-test-complete'], 'vitamins-and-iron': ['vitamin-test', 'iron-test', 'tiredness-test'], 'health-check': ['advanced-health-check', 'general-health-check', 'complete-health-check', 'complete-health-check-plus'], 'cholesterol-and-blood-sugar': ['heart-health-test', 'blood-sugar-test', 'general-health-check'], psa: ['psa-test', 'mens-health-check', 'male-hormone-test'], iron: ['iron-test', 'vitamin-test', 'tiredness-test'], 'vitamin-d': ['vitamin-test', 'advanced-health-check', 'tiredness-test'], cortisol: ['male-hormone-test', 'female-hormone-test', 'sports-performance-test'], 'without-referral': ['general-health-check', 'male-hormone-test', 'female-hormone-test', 'thyroid-test'] };
  for (const tp of TOPICS) {
    tp.range = TOPIC_RANGE[tp.slug];
    SEO.applyTopic(tp);
    const tests = (TOPIC_RANGE[tp.slug] || []).map((x) => RANGE_ITEM[x]).filter(Boolean).map((r) => ({ _r: r, title: r.name, price: r.price }));
    if (!tests.length) tests.push(...tp.tests.map((h) => byHandle[h]).filter(Boolean).filter((t, i, arr) => arr.findIndex((x) => nu(x).url === nu(t).url) === i));
    if (!tests.length) { console.warn(`Note: topic ${tp.slug} has no available tests; skipped.`); continue; }
    const path = `/blood-tests/${tp.slug}`, url = siteUrl + path;
    const from = Math.min(...tests.map((t) => nu(t).price), ...(tp.singleTotal ? [tp.singleTotal] : []));
    const markersHtml = tp.markers.map((k) => MK.markers[k]).filter(Boolean).map((m) => `<li style="display: flex; gap: 10px; padding: 14px 0; border-top: 1px solid #DCE0D8">${tickT}<span style="display: flex; flex-direction: column; gap: 2px"><span style="font-weight: 700">${esc(m.name)}</span><span style="color: #4B5650; font-size: 15px">${esc(m.about)}</span></span></li>`).join('');
    const body = `<nav aria-label="Breadcrumb" style="max-width: 1320px; margin: 0 auto; padding: 8px 24px 20px; font-size: 14px; color: #5A645E"><a href="/" style="color: #5A645E">Home</a> / <a href="/tests" style="color: #5A645E">Blood tests</a> / <span style="color: #1C2420; font-weight: 600">${esc(shortName(tp).replace(/^./, (c) => c.toUpperCase()))}</span></nav>
<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 72px; display: flex; flex-wrap: wrap; align-items: center; gap: 40px 56px">
<div style="flex: 1 1 540px; min-width: 0; display: flex; flex-direction: column; gap: 24px">
<span style="${EYEBROW}">Private blood tests · From ${money(from)}</span>
<h1 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(40px, 6vw, 80px); line-height: 1.0; letter-spacing: -0.04em; max-width: 1000px">${esc(tp.h1)}</h1>
<p style="margin: 0; font-size: 20px; color: #4B5650; max-width: 720px">${esc(tp.intro)}</p>
<div style="display: flex; flex-wrap: wrap; gap: 10px"><a href="#tests" class="btn btn-dark" style="min-height: 52px; padding: 0 24px">See the tests</a><a href="/test-finder" class="btn" style="min-height: 52px; padding: 0 24px; border: 1px solid #1C2420">Help me choose</a></div>
<ul style="margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 10px 28px; color: #4B5650">${['No referral needed', 'Results reviewed by a doctor', '2,000+ collection centres', `Home visit +${config.homeVisitAddOnFee}`].map((x) => `<li style="display: flex; gap: 8px">${tickT}${x}</li>`).join('')}</ul>
</div>
${(() => { const h = (HERO.topics || {})[tp.slug] || []; const img = heroPhoto(h[0], h[1]); return img ? `<div style="flex: 1 1 440px; min-width: 0; aspect-ratio: 4 / 3; border-radius: 28px; overflow: hidden; background: #E8EDE6">${img}</div>` : ''; })()}
</section>

<section id="tests" style="background: #E8EDE6"><div style="max-width: 1320px; margin: 0 auto; padding: 80px 24px; display: flex; flex-direction: column; gap: 28px">
<h2 style="${H2}">Choose your test.</h2>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px">${SEO.singleCard(tp)}${tests.map((t, i) => card(t, i === 0)).join('\n')}</div>
${builderBlock(tp)}
</div></section>

<section style="max-width: 1320px; margin: 0 auto; padding: 88px 24px 0; display: flex; flex-wrap: wrap; gap: 48px">
${markersHtml ? `<div style="flex: 3 1 520px; min-width: 0; display: flex; flex-direction: column; gap: 18px"><span style="${EYEBROW}">What is measured</span><h2 style="${H2}">What these tests look at.</h2><ul style="margin: 0; padding: 0; list-style: none; border-bottom: 1px solid #DCE0D8">${markersHtml}</ul></div>` : ''}
<div style="flex: 2 1 360px; min-width: 0; display: flex; flex-direction: column; gap: 18px"><span style="${EYEBROW}">Suited to</span><h2 style="${H2}">Who it is for.</h2><ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 12px">${tp.whoFor.map((w) => `<li style="display: flex; gap: 10px; font-size: 17px">${tickT}${esc(w)}</li>`).join('')}</ul>
<div style="margin-top: 12px; padding: 24px; border-radius: 24px; background: #FBEDE4; display: flex; flex-direction: column; gap: 8px"><span style="font-weight: 700">How it works</span><span style="color: #4B5650">Order online and your request form is issued with your order. Walk in to a partner centre, or add a home visit and a registered nurse comes to you. An Australian doctor reviews your results, and your report is emailed to you.</span></div></div>
</section>

${SEO.guide(tp)}<section style="max-width: 1320px; margin: 0 auto; padding: 88px 24px; display: flex; flex-wrap: wrap; gap: 48px">
<h2 style="flex: 1 1 320px; margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(30px, 3.6vw, 44px); line-height: 1.04; letter-spacing: -0.035em">Questions</h2>
<div style="flex: 2 1 560px; min-width: 0; display: flex; flex-direction: column; border-top: 1px solid #1C2420">${tp.faq.map(([q, a]) => faqItem(q, a)).join('\n')}${faqItem('Is this covered by Medicare?', 'No. Tests ordered without a GP referral are private, so Medicare rebates do not apply.')}</div>
</section>

<section style="max-width: 1320px; margin: 0 auto; padding: 0 24px 96px; display: flex; flex-direction: column; gap: 18px">
<h2 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(24px, 2.6vw, 32px); letter-spacing: -0.03em">Browse other tests</h2>
<div style="display: flex; flex-wrap: wrap; gap: 10px">${topicLinks.filter((_, i) => TOPICS[i] !== tp).join('\n')}</div>
</section>`;
    const faqAll = [...tp.faq, ['Is this covered by Medicare?', 'No. Tests ordered without a GP referral are private, so Medicare rebates do not apply.']];
    const jsonld = JSON.stringify([
      { '@context': 'https://schema.org', '@type': 'ItemList', name: tp.title, itemListElement: tests.map((t, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl + nu(t).url, name: t.title })) },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl + '/' },
        { '@type': 'ListItem', position: 2, name: 'Blood tests', item: siteUrl + '/tests' },
        { '@type': 'ListItem', position: 3, name: tp.title, item: url }] },
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqAll.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
    ]).replace(/</g, '\\u003c');
    const vals = { pageTitle: esc(tp.metaTitle ? SEO.fill(tp.metaTitle, tp) : `${tp.title} | From ${money(from)} | Express Pathology`), path, jsonld, metaDescription: esc(tp.metaDescription ? SEO.fill(tp.metaDescription, tp) : `${tp.intro} From ${money(from)}. Results reviewed by an Australian doctor.`.slice(0, 300)) };
    writeFileSync(join(OUT, `blood-tests/${tp.slug}.html`), finalize(shell.replace(/\{\{@(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m)).replace('<!--@BODY-->', body), 'x.html'));
    pages.push(path);
  }
}

// ---------- Policy and info pages (moved off Shopify) ----------
{
  const shell = readFileSync(join(SRC, '_page.html'), 'utf8');
  const H1 = "margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(38px, 5vw, 64px); line-height: 1.02; letter-spacing: -0.035em";
  const render = (path, title, desc, body) => {
    const vals = { pageTitle: esc(`${title} | Express Pathology`), path, metaDescription: esc(desc), jsonld: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: siteUrl + path }) };
    writeFileSync(join(OUT, path.slice(1) + '.html'), finalize(shell.replace(/\{\{@(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m)).replace('<!--@BODY-->', body), 'x.html'));
    pages.push(path);
  };
  for (const [slug, title, desc] of [
    ['privacy-policy', 'Privacy policy', 'How Express Pathology collects, uses and protects your personal information.'],
    ['terms-of-service', 'Terms and conditions', 'The terms on which Express Pathology provides pathology collection and related services.'],
    ['refund-policy', 'Refund policy', 'Express Pathology refund and cancellation conditions.']
  ]) {
    const html = readFileSync(join(ROOT, 'data/policies', slug + '.html'), 'utf8');
    render('/' + slug, title, desc, `<section style="max-width: 820px; margin: 0 auto; padding: 32px 24px 96px; display: flex; flex-direction: column; gap: 24px">
<h1 style="${H1}">${esc(title)}</h1>
<div class="prose">${html}</div>
</section>`);
  }
  // Terms of the welcome offer: linked from the pop-up, not listed in the sitemap, built only with the sign-up forms
  if (config.signups) { render('/welcome-offer', 'Welcome offer terms', 'Terms of the Express Pathology welcome offer for people who join our email list.', `<section style="max-width: 820px; margin: 0 auto; padding: 32px 24px 96px; display: flex; flex-direction: column; gap: 24px">
<h1 style="${H1}">Welcome offer terms</h1>
<div class="prose">${readFileSync(join(ROOT, 'data/policies/welcome-offer.html'), 'utf8').replace(/{{welcomeOff}}/g, WELCOME_OFF).replace(/{{welcomeCode}}/g, WELCOME.code || 'The code')}</div>
</section>`);
  pages.pop(); }
  const states = [['NSW', 'https://www.4cyte.com.au/Locations', '4Cyte Pathology'], ['VIC', 'https://www.4cyte.com.au/Locations', '4Cyte Pathology'], ['QLD', 'https://www.4cyte.com.au/Locations', '4Cyte Pathology'], ['ACT', 'https://www.4cyte.com.au/Locations', '4Cyte Pathology'], ['SA', 'https://www.clinicallabs.com.au/location', 'Australian Clinical Labs'], ['WA', 'https://www.clinicallabs.com.au/location', 'Australian Clinical Labs'], ['NT', 'https://www.clinicallabs.com.au/location', 'Australian Clinical Labs']];
  render('/collection-centres', 'Collection centres', 'Find a NATA-accredited partner pathology collection centre near you in any Australian state or territory.', `<section style="max-width: 1100px; margin: 0 auto; padding: 32px 24px 96px; display: flex; flex-direction: column; gap: 28px">
<span style="font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #A4502E">Walk-in collection</span>
<h1 style="${H1}">Find a collection centre near you.</h1>
<p style="margin: 0; font-size: 19px; color: #4B5650; max-width: 720px">We partner with NATA-accredited pathology laboratories to provide collection centres across every Australian state and territory. Choose your state to find your nearest centre, and bring the request form issued with your order.</p>
<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px">${states.map(([s, u, lab]) => `<a href="${u}" target="_blank" rel="noopener" style="display: flex; flex-direction: column; gap: 6px; padding: 24px; border-radius: 24px; background: #FFFFFF; border: 1px solid #DCE0D8"><span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 28px">${s}</span><span style="color: #4B5650">${lab} locations →</span></a>`).join('\n')}</div>
<p style="margin: 0; color: #4B5650">Prefer not to travel? <a href="/mobile-blood-collection" style="text-decoration: underline">A registered nurse can come to you</a>.</p>
</section>`);
}

// ---------- Guides: answer pages for search engines and AI assistants ----------
{
  const shell = readFileSync(join(SRC, '_page.html'), 'utf8');
  const H1 = "margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(34px, 4.4vw, 56px); line-height: 1.05; letter-spacing: -0.03em";
  const G = SEO.fillDeep(JSON.parse(readFileSync(join(ROOT, 'data/guides.json'), 'utf8')).guides);
  const PUBLISHED = '2026-10-26', MODIFIED = new Date().toISOString().slice(0, 10);
  const org = { '@type': 'Organization', name: 'Express Pathology', url: siteUrl + '/' };
  const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const faqItem = (q, a) => `<details style="border-bottom: 1px solid #DCE0D8; padding: 20px 0"><summary style="display: flex; justify-content: space-between; align-items: center; gap: 16px; font-weight: 700; font-size: 19px; min-height: 44px">${esc(q)}<span class="faq-plus" aria-hidden="true" style="font-size: 28px; font-weight: 400; color: #A4502E; transition: transform 0.2s">+</span></summary><p style="margin: 12px 0 0; color: #4B5650">${esc(a)}</p></details>`;
  const crumbs = (items) => `<nav aria-label="Breadcrumb" style="font-size: 14px; color: #4B5650">${items.map(([n, u]) => u ? `<a href="${u}" style="text-decoration: underline">${esc(n)}</a>` : `<span>${esc(n)}</span>`).join(' / ')}</nav>`;
  const render = (path, title, desc, jsonld, body) => {
    const vals = { pageTitle: esc(title), path, metaDescription: esc(desc), jsonld: JSON.stringify(jsonld).replace(/</g, '\\u003c') };
    mkdirSync(dirname(join(OUT, path.slice(1) + '.html')), { recursive: true });
    writeFileSync(join(OUT, path.slice(1) + '.html'), finalize(shell.replace(/\{\{@(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m)).replace('<!--@BODY-->', body), path.slice(1) + '.html'));
    pages.push(path);
  };
  for (const g of G) {
    const path = '/guides/' + g.slug;
    const related = G.filter((x) => x.slug !== g.slug).slice(0, 3);
    const jsonld = { '@context': 'https://schema.org', '@graph': [
      { '@type': 'Article', headline: g.title, description: g.description, url: siteUrl + path, mainEntityOfPage: siteUrl + path, datePublished: g.published || PUBLISHED, dateModified: MODIFIED, author: org, publisher: org, inLanguage: 'en-AU', abstract: g.answer },
      { '@type': 'FAQPage', mainEntity: [[g.title, g.answer], ...g.faq].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) },
      { '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ['Guides', '/guides'], [g.title, path]].map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: siteUrl + u })) }
    ] };
    render(path, `${g.metaTitle} | Express Pathology`, g.description, jsonld, `<article style="max-width: 820px; margin: 0 auto; padding: 32px 24px 96px; display: flex; flex-direction: column; gap: 24px">
${crumbs([['Home', '/'], ['Guides', '/guides'], [g.title]])}
<h1 style="${H1}">${esc(g.title)}</h1>
<p style="margin: 0; padding: 24px; border-radius: 20px; background: #FFFFFF; border: 1px solid #DCE0D8; font-size: 19px; line-height: 1.55; color: #1C2420"><strong>Short answer:</strong> ${esc(g.answer)}</p>
<div class="prose">${g.sections.map(([h, html]) => `<h2>${esc(h)}</h2>${html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>')}`).join('\n')}</div>
<section aria-labelledby="faq-h" style="display: flex; flex-direction: column; gap: 8px"><h2 id="faq-h" style="margin: 16px 0 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 30px; letter-spacing: -0.02em">Common questions</h2>
<div style="border-top: 1px solid #1C2420">${g.faq.map(([q, a]) => faqItem(q, a)).join('\n')}</div></section>
${SEO.sourcesHtml(g)}
<div style="display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px">${g.links.map(([n, u], i) => `<a href="${u}" style="display: inline-flex; align-items: center; min-height: 48px; padding: 0 22px; border-radius: 999px; font-weight: 700; ${i === 0 ? 'background: #17302A; color: #F7F4EF' : 'border: 1px solid #17302A; color: #17302A'}">${esc(n)}</a>`).join('')}</div>
<p style="margin: 0; color: #4B5650">Questions? Call <a href="tel:{{phoneTel}}" style="text-decoration: underline">{{phone}}</a>, Monday to Friday, 8am to 5pm.</p>
<aside style="margin-top: 24px; padding-top: 24px; border-top: 1px solid #DCE0D8; display: flex; flex-direction: column; gap: 10px"><strong>More guides</strong>${related.map((x) => `<a href="/guides/${x.slug}" style="text-decoration: underline">${esc(x.title)}</a>`).join('')}</aside>
</article>`);
  }
  render('/guides', 'Mobile Blood Test Guides | Express Pathology', 'Straight answers about mobile and home blood tests in Australia: cost, Medicare, what to expect, and booking with your doctor\'s request form.',
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Mobile blood test guides', url: siteUrl + '/guides', hasPart: G.map((g) => ({ '@type': 'Article', headline: g.title, url: siteUrl + '/guides/' + g.slug })) },
    `<section style="max-width: 1100px; margin: 0 auto; padding: 32px 24px 96px; display: flex; flex-direction: column; gap: 28px">
${crumbs([['Home', '/'], ['Guides']])}
<h1 style="${H1}">Mobile blood test guides.</h1>
<p style="margin: 0; font-size: 19px; color: #4B5650; max-width: 720px">Straight answers about home and mobile blood tests in Australia, from what they cost to what happens on the day.</p>
<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px">${G.map((g) => `<a href="/guides/${g.slug}" style="display: flex; flex-direction: column; gap: 10px; padding: 28px; border-radius: 24px; background: #FFFFFF; border: 1px solid #DCE0D8"><span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 23px; line-height: 1.2; letter-spacing: -0.015em">${esc(g.title)}</span><span style="color: #4B5650">${esc(g.description)}</span><span style="font-weight: 700; color: #A4502E">Read the guide →</span></a>`).join('\n')}</div>
</section>`);
}

// ---------- Home blood test page and full price list ----------
{
  const shell = readFileSync(join(SRC, '_page.html'), 'utf8');
  const AREAS = JSON.parse(readFileSync(join(ROOT, 'data/areas.json'), 'utf8')).areas.filter((a) => a.suburbs.length);
  for (const pg of SEO.pages({ siteUrl, AREAS, heroPhoto, HERO })) {
    const vals = { pageTitle: esc(pg.title), path: pg.path, metaDescription: esc(pg.description), jsonld: JSON.stringify(pg.jsonld).replace(/</g, '\\u003c') };
    const rel = pg.path.slice(1) + '.html';
    writeFileSync(join(OUT, rel), finalize(shell.replace(/\{\{@(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m)).replace('<!--@BODY-->', () => pg.body), rel));
    pages.push(pg.path);
  }
}

// Coverage for the request form
const cov = JSON.parse(readFileSync(join(ROOT, 'data/coverage.json'), 'utf8'));
writeFileSync(join(OUT, 'assets/coverage.json'), JSON.stringify({ metro: cov.metro || [], regional: cov.regional || [], metroAll: JSON.parse(readFileSync(join(ROOT, 'data/postcode-class.json'), 'utf8')).metro, metroFee: config.metroFee, regionalFee: config.regionalFee, store: catalog.store, ownForm: catalog.ownForm }));
if (!(cov.metro || []).length) console.warn('Note: data/coverage.json has no postcodes yet; the request form will not show coverage.');

// Builder data for the browser
{
  const slugB = (x) => String(x).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  writeFileSync(join(OUT, 'assets/catalog.json'), JSON.stringify({
    addons: catalog.addons.map((a) => ({ ...a, slug: slugB(a.title) })), homeVisit: catalog.homeVisit, base: catalog.base,
    quizHomeFrom: QUIZ_HOME_FROM, quizDiscount: QUIZ_DISCOUNT, welcome: config.signups ? { on: WELCOME.on, amount: WELCOME.amount, pct: WELCOME.pct, min: WELCOME.min, days: WELCOME.days, code: WELCOME.code } : null,
    panels: { ...Object.fromEntries(catalog.tests.filter((t) => t.centreVariant).map((t) => [t.handle, { title: t.title, price: t.price, count: displayNames(t).length }])),
      ...Object.fromEntries(RANGE.flatMap((d) => d.items.map((c) => [c.slug, { title: c.name, price: c.price, count: c.count || (c.slug === 'sports-performance-test' ? 20 : LINES[c.slug].length), url: c.url || '/range/' + c.slug }]))) },
    extras: Object.fromEntries(Object.entries(EXTRAS).map(([k, v]) => [k, { title: v.title, price: v.price }]))
  }));
}

if (problems.length) {
  console.error('\nBuild stopped. These would have gone live:\n  - ' + problems.join('\n  - ') + '\n');
  process.exit(1);
}

const site = config.siteUrl.replace(/\/$/, '');
// A page for each area and each product in the range
{
  const shell = readFileSync(join(OUT, 'index.html'), 'utf8');
  const secs = shell.match(/<section[\s\S]*?<\/section>/g) || [];
  const report = (secs.find((x) => x.includes('x-rep')) || '') + ((shell.match(/<script>\(function\(\)\{var D=\{"Hormones"[\s\S]*?<\/script>/) || [''])[0]);
  const reviews = secs.find((x) => /Google/.test(x) && x.includes('e-rev')) || secs.find((x) => /on Google/.test(x) && !x.includes('s-hero')) || '';
  const fee = config.homeVisitAddOnFee;
  const trust = '<ul class="s-pd-ticks"><li>No referral needed</li><li>Results in 48 to 72 hours</li><li>Reviewed by an Australian doctor</li><li>30-day money-back guarantee</li></ul>';
  const end = (label, href) => `<section class="e-end" style="margin-top: clamp(64px,8vw,128px)"><div class="e-end-in"><img src="/assets/img/home/hero-cliff.jpg" alt="" loading="lazy" width="1920" height="1080"><div><h2>Know your numbers this week.<span>Order in two minutes, with no referral.</span></h2><div class="e-btns"><a class="e-pill w" href="${href}">${label}</a><a class="e-pill g" href="/#tests">See all tests</a></div></div></div></section>`;
  // Range pages are indexable: own title, description, canonical, social tags, Product data and a sitemap entry.
  const write = (path, title, main, desc = '', ld = null) => { const url = siteUrl + '/' + path.replace(/\.html$/, ''); pages.push('/' + path.replace(/\.html$/, ''));
    let h = shell.replace(/<main id="main" class="e">[\s\S]*<\/main>/, () => main).replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)} | Express Pathology</title>`)
      .replace(/<link rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${url}">`).replace(/<meta property="og:url"[^>]*>/, () => `<meta property="og:url" content="${url}">`)
      .replace(/<meta property="og:title"[^>]*>/, () => `<meta property="og:title" content="${esc(title)} | Express Pathology">`).replace(/<meta name="twitter:title"[^>]*>/, () => `<meta name="twitter:title" content="${esc(title)} | Express Pathology">`);
    if (desc) h = h.replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${esc(desc)}">`).replace(/<meta property="og:description"[^>]*>/, () => `<meta property="og:description" content="${esc(desc)}">`).replace(/<meta name="twitter:description"[^>]*>/, () => `<meta name="twitter:description" content="${esc(desc)}">`);
    h = h.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '');
    if (ld) h = h.replace('</head>', () => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n</head>`);
    writeFileSync(join(OUT, path), h); };
  mkdirSync(join(OUT, 'range'), { recursive: true });
  const urlOf = (x) => x.url || '/range/' + x.slug;
  const allItems = RANGE.flatMap((g) => g.items);
  // Lookups for "the same tests one by one": generated price index (written above) and the single-test prices.
  const PI = JSON.parse(readFileSync(join(ROOT, 'lib/price-index.mjs'), 'utf8').replace(/^[\s\S]*?export default /, '').replace(/;\s*$/, ''));
  const PRICE_INDEX_PANELS = PI.panels, SEP_BY_LINE = {}, SEP_ALIAS = { 'full blood count': 'full blood count & esr', 'thyroid - tsh, t3 & t4': 'tsh, t3 & t4' };
  for (const a of Object.values(PI.addons)) for (const l of a.lines) SEP_BY_LINE[l.toLowerCase()] = a.price;
  const countOf = (item) => item.incl.reduce((t, x) => { const m = x.match(/^Everything in (.+)$/); const r = m && allItems.find((y) => y.name === m[1]); return t + (r ? countOf(r) : 1); }, 0);
  for (const d of RANGE) {
    // Area (category) page
    const items = [...d.items].sort((x, y) => (y.hot ? 1 : 0) - (x.hot ? 1 : 0) || y.price - x.price);
    const rec = items[0];
    const pickRows = [...d.items].sort((x, y) => x.price - y.price).map((x) => `<a href="${urlOf(x)}"><span>${esc((WHO[x.slug] || [x.lead])[0])}</span><b>${esc(x.name)}</b><strong>${money(x.price)}</strong><em aria-hidden="true">&rarr;</em></a>`).join('');
    const cat = `<main id="main" class="e"><section class="s-pd s-cat"><div class="e-wrap">
<p class="s-crumb"><a href="/">Home</a> / ${esc(d.label)}</p>
<div class="s-cat-top"><div class="s-cat-txt"><h1>${esc(d.h1)}</h1><p class="l">${esc(d.intro)}</p><p class="s-rate"><span aria-hidden="true">★★★★★</span> 4.6 on Google · 5,000+ Australians tested</p>${trust}<div class="e-btns"><a class="e-pill" href="#choose">Choose your test</a><a class="e-pill o" href="#pick">Help me choose</a></div></div>
<div class="s-cat-ph"><img src="/assets/img/home/${rec.img[0]}.jpg" alt="${esc(rec.img[1])}" width="1400" height="1000" fetchpriority="high"><a class="s-cat-rec" href="${urlOf(rec)}"><small>Recommended</small><b>${esc(rec.name)}</b><span>${esc(rec.lead)}</span><strong>${money(rec.price)}</strong></a></div></div>
<div class="s-strip">${fragments.ORDER_NEXT}</div>
</div></section>
<section class="e-sec" id="pick"><div class="e-wrap"><div class="e-panel s-pick"><div><h2>Which test is right for you?<span>Start from what you want to know.</span></h2><p class="e-sub">Not sure? Call ${config.phone} and we will point you to the right one.</p></div><div class="s-pick-list">${pickRows}</div></div></div></section>
<section class="e-sec" id="choose"><div class="e-wrap"><div class="e-head"><h2>Choose your test<span>${items.length} tests, each with a doctor's review.</span></h2></div>
<div class="s-pane n${items.length} s-cat-pane">${RANGE_PANES[d.id]}</div>${d.note ? `<p class="s-note">${esc(d.note)}</p>` : ''}</div></section>
<section class="e-sec"><div class="e-wrap"><div class="e-head"><h2>Compare side by side<span>What each test includes, and the price.</span></h2></div>
<div class="s-tblw"><table class="s-tbl"><thead><tr><th>Test</th><th>What it includes</th><th>Price</th><th><span class="sr-only">Link</span></th></tr></thead><tbody>${items.map((x) => `<tr${x.hot ? ' class="hot"' : ''}><th scope="row">${esc(x.name)}${x.hot ? '<i>Recommended</i>' : ''}</th><td>${x.incl.map(esc).join(', ')}</td><td class="p">${money(x.price)}</td><td><a href="${urlOf(x)}">View</a></td></tr>`).join('')}</tbody></table></div>
<p class="s-fine" style="margin-top:14px">Every price includes GST, your request form and a doctor's review. A nurse home visit is an extra ${fee}.</p></div></section>
${fragments.ORDER_FLOW}
${report}
${reviews}
${end('Choose your test', '#choose')}
</main>`;
    write(`range/${d.slug}.html`, d.h1, cat, `${d.intro} ${d.items.length} tests from ${money(Math.min(...d.items.map((x) => x.price)))}, with no referral needed. A doctor reviews every result.`);
    // Product pages
    for (const c of d.items) {
      if (c.url) continue;
      const sib = d.items.filter((x) => x !== c);
      const n = c.count || countOf(c);
      const up = d.items.filter((x) => !x.url && x.price > c.price).sort((x, y) => (y.hot ? 1 : 0) - (x.hot ? 1 : 0) || x.price - y.price)[0];
      const upHtml = up ? `<a class="s-pd-up" href="/range/${up.slug}"><span><b>${up.hot ? 'Recommended: the ' : 'Step up to the '}${esc(up.name)}</b>${esc(up.lead)}</span><em>+${money(up.price - c.price)}</em></a>` : '';
      // What the same tests cost one by one in build-your-own. Shown only when every line maps to a single test and the product is cheaper.
      const sepLines = (PRICE_INDEX_PANELS[c.slug] || {}).lines || [];
      let sep = catalog.base ? catalog.base.price : 0, sepOk = sepLines.length > 0;
      for (const l of sepLines) { const k = l.toLowerCase(); const hit = SEP_BY_LINE[k] ?? SEP_BY_LINE[SEP_ALIAS[k]]; if (hit == null) { sepOk = false; break; } sep += hit; }
      const save = sepOk && sep - c.price >= 20 ? sep - c.price : 0;
      const saveHtml = save ? `<p class="s-pd-save"><b>Save ${money(save)}</b> against ordering the same ${n} tests one by one (${money(sep)}).</p>` : '';
      const lvlHtml = up ? `<div class="s-pd-lvl"><span class="lg">Choose your level</span><div class="on"><b>${esc(c.name)}</b><span>${n} ${n === 1 ? 'test' : 'tests'} · this page</span><em>${money(c.price)}</em></div><a href="/range/${up.slug}"><b>${esc(up.name)}${up.hot ? ' <i>Recommended</i>' : ''}</b><span>${up.count || countOf(up)} tests · ${esc(up.lead)}</span><em>${money(up.price)}</em></a></div>` : '';
      const hasNutrients = /iron|vitamin|everything in/i.test(c.incl.join(' '));
      const addOn = hasNutrients ? '' : `<label class="s-pd-add"><input type="checkbox" id="s-add"><span><b>Add iron, vitamin B12 and vitamin D</b>From the same sample</span><em>+$129</em></label>`;
      const feeN = parseInt(String(fee).replace(/\D/g, ''), 10) || 0;
      const what = c.incl.map((x) => { const m = x.match(/^Everything in (.+)$/); const ref = m && RANGE.flatMap((g) => g.items).find((y) => y.name === m[1]); return `<li><b>${esc(x)}</b><span>${esc(ref ? ref.lead : MARK[x] || '')}</span></li>`; }).join('');
      const gal = [
        { label: 'The test', img: c.img[0], alt: c.img[1], chips: [`${n} ${n === 1 ? 'test' : 'tests'}`, 'Results in 48 to 72 hours', 'Doctor reviewed'] },
        { label: 'Your report', img: `rep-${c.slug}`, alt: `A sample ${c.name} report showing each result against its reference range`, chips: ['Emailed to you', 'Every result against its range'] },
        { label: 'Collection', img: d.id === 'men' ? 'g-col-m' : 'g-col-w', alt: 'A nurse packing up after a blood test, with a plaster on the inside of the patient\'s elbow', chips: ['A few minutes', '2,000+ centres, no booking'] },
        { label: 'The lab', img: 'g-lab', alt: 'A laboratory scientist placing a blood sample into a rack', chips: ['NATA-accredited laboratory'] },
        { label: 'Doctor', img: 'g-doc', alt: 'A doctor writing notes on a report', chips: ['Reviewed by an Australian doctor'] }
      ];
      const fasting = /insulin|homa/i.test((c.slug === 'sports-performance-test' ? ['Fasting Insulin'] : LINES[c.slug] || []).join(' '));
      const whoL = (WHO[c.slug] || []).map((x) => `<li>${esc(x)}</li>`).join('');
      const main = `<main id="main" class="e"><section class="s-pd"><div class="e-wrap">
<p class="s-crumb"><a href="/">Home</a> / <a href="/range/${d.slug}">${esc(d.label)}</a> / ${esc(c.name)}</p>
<div class="s-pd-top"><div class="s-gal"><div class="s-pd-ph">${gal.map((g, i) => `<figure class="s-gal-v${i ? '' : ' on'}"><img src="/assets/img/home/${g.img}.jpg" alt="${esc(g.alt)}" width="1600" height="1200"${i ? ' loading="lazy"' : ' fetchpriority="high"'}><figcaption class="s-pd-chips">${g.chips.map((x) => `<i>${esc(x)}</i>`).join('')}</figcaption></figure>`).join('')}</div>
<div class="s-gal-th" role="tablist" aria-label="Product images">${gal.map((g, i) => `<button type="button" aria-selected="${i === 0}"><img src="/assets/img/home/${g.img}.jpg" alt="" loading="lazy"><span>${g.label}</span></button>`).join('')}</div></div>
<div class="s-pd-buy" id="buy"><div class="s-pd-hd"><span class="s-pd-tag">${esc(c.tier)}</span><h1>${esc(c.name)}</h1><p class="l">${esc(c.lead)}</p>
<p class="s-rate"><span aria-hidden="true">★★★★★</span> 4.6 on Google · 5,000+ Australians tested</p></div>
<div class="s-pd-price" id="order"><strong id="s-total">${money(c.price)}</strong><span>Includes GST, your request form and a doctor's review</span></div>
${saveHtml}${lvlHtml}<fieldset class="s-pd-opt"><legend>How would you like your sample collected?</legend>
<label><input type="radio" name="s-col" value="0" checked><b>Collection centre</b><span>Walk in to any of 2,000+ centres, no booking</span><em>Included</em></label>
<label><input type="radio" name="s-col" value="${feeN}"><b>Nurse home visit</b><span>Home or work, at a time you choose</span><em>+${fee}</em></label></fieldset>
${addOn}<a class="e-pill s-pd-btn" href="/checkout?panel=${c.slug}" rel="nofollow" data-slug="${c.slug}" data-name="${esc(c.name)}">Order ${esc(c.name)} · ${money(c.price)}</a>
<p class="s-pd-pay">One payment · Nothing to pay at the lab · Afterpay available</p>
<p class="s-pd-fast${fasting ? ' yes' : ''}">${fasting ? '<b>Fasting needed.</b> This test includes fasting insulin. Your request form explains how to prepare.' : '<b>No fasting needed.</b> Eat and drink as normal before your collection.'}</p>
${trust}</div></div>
<div class="s-strip"><strong>After you order</strong>${fragments.ORDER_NEXT}</div>
</div></section>
<section class="e-sec"><div class="e-wrap s-pd-two">
<div class="e-panel s-pd-what"><h2>What is tested<span>${n} ${n === 1 ? 'test' : 'tests'} from one collection.</span></h2><ul>${what}</ul><p class="e-sub">Every result is shown against its reference range, and a doctor reviews your results before they reach you.</p></div>
<div class="s-pd-who"><h2>This test suits you if</h2><ul>${whoL}</ul><p>This test gives you information. It does not diagnose a condition. Your report tells you if a result is worth discussing with your GP.</p>${up ? `<a class="e-pill o" href="/range/${d.slug}#pick">Help me choose</a>` : ''}</div>
</div></section>
${reviews}
${fragments.ORDER_FLOW}
<section class="e-sec"><div class="e-wrap"><div class="e-panel s-pd-rep"><div><h2>Your ${esc(c.name)} report<span>tells you what it means.</span></h2><p class="e-sub">Every result is shown against its reference range, with a doctor's written comment on anything that needs attention.</p><ul class="s-pd-ticks"><li>Plain-English explanation of each result</li><li>Reviewed by an Australian doctor</li><li>Emailed in 48 to 72 hours, yours to share with your GP</li></ul><a class="e-pill" href="#order">Order ${esc(c.name)} · ${money(c.price)}</a></div><figure><img src="/assets/img/home/rep-${c.slug}.jpg" alt="A sample ${esc(c.name)} report showing each result against its reference range" loading="lazy" width="1400" height="1400"><figcaption>Sample report with illustrative values</figcaption></figure></div></div></section>
<section class="e-sec"><div class="e-wrap"><div class="e-head"><h2>Not sure this is the one?<span>Compare the tests in ${esc(d.label.toLowerCase())}.</span></h2><a class="e-pill o" href="/range/${d.slug}">See all ${d.items.length}</a></div>
<div class="s-cmp"><div class="cur"><b>${esc(c.name)}</b><span>${esc(c.lead)}</span><strong>${money(c.price)}</strong><em>This test</em></div>${sib.map((x) => `<a href="${urlOf(x)}"><b>${esc(x.name)}</b><span>${esc(x.lead)}</span><strong>${money(x.price)}</strong><em>View</em></a>`).join('')}</div>
</div></section>
${end(`Order ${esc(c.name)} · ${money(c.price)}`, '#order')}
<div class="s-bar" id="s-bar"><span><b id="s-bar-p">${money(c.price)}</b><small>${esc(c.name)}</small></span><a class="e-pill" id="s-bar-a" href="/checkout?panel=${c.slug}">Order now</a></div>
<script>(function(){var t=document.querySelector('.s-pd-btn');if(!t)return;document.querySelectorAll('a[href="#order"]').forEach(function(x){x.addEventListener('click',function(e){e.preventDefault();t.scrollIntoView({block:'end',behavior:'smooth'})})})})();(function(){var b=document.getElementById('s-bar'),t=document.querySelector('.s-pd-btn');if(!b||!t||!('IntersectionObserver' in window))return;new IntersectionObserver(function(e){b.classList.toggle('show',!e[0].isIntersecting)}).observe(t)})();(function(){var th=document.querySelectorAll('.s-gal-th button'),vs=document.querySelectorAll('.s-gal-v');th.forEach(function(b,i){b.addEventListener('click',function(){th.forEach(function(x,j){x.setAttribute('aria-selected',j===i)});vs.forEach(function(v,j){v.classList.toggle('on',j===i)})})})})();(function(){var base=${c.price},a=document.getElementById('s-add'),r=document.querySelectorAll('input[name=s-col]'),b=document.querySelector('.s-pd-btn');function go(){var t=base;r.forEach(function(x){if(x.checked)t+=+x.value;x.parentNode.classList.toggle('on',x.checked)});if(a&&a.checked)t+=129;document.getElementById('s-total').textContent='$'+t;document.getElementById('s-bar-p').textContent='$'+t;b.textContent='Order '+b.dataset.name+' · $'+t;var h=false;r.forEach(function(x){if(x.checked&&+x.value>0)h=true});b.href='/checkout?panel='+b.dataset.slug+(h?'&home=1':'')+(a&&a.checked?'&extra=nutrients':'');var ba=document.getElementById('s-bar-a');if(ba)ba.href=b.href}r.forEach(function(x){x.addEventListener('change',go)});if(a)a.addEventListener('change',go);if(/[?&]collect=home/.test(location.search))r.forEach(function(x){if(+x.value>0)x.checked=true});go()})();</script>
</main>`;
      write(`range/${c.slug}.html`, `${c.name}, No Referral Needed`, main, `${c.name}, ${money(c.price)}. ${c.lead} No referral needed, collected at 2,000+ centres or at home, with results reviewed by a doctor in 48 to 72 hours.`, { '@context': 'https://schema.org', '@type': 'Product', name: c.name, description: c.lead, url: `${siteUrl}/range/${c.slug}`, image: `${siteUrl}/assets/img/home/${c.img[0]}.jpg`, brand: { '@type': 'Brand', name: 'Express Pathology' }, offers: { '@type': 'Offer', price: String(c.price), priceCurrency: 'AUD', availability: 'https://schema.org/InStock', url: `${siteUrl}/range/${c.slug}` } });
    }
  }
}
// No <lastmod>: the build date is not the date a page changed, and Google ignores dates it cannot trust
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.sort().map((p) => `  <url><loc>${site}${p === '/' ? '/' : p}</loc></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /checkout\nDisallow: /order-confirmed\nDisallow: /partner-referral\nDisallow: /admin\nSitemap: ${site}/sitemap.xml\n`);
copyFileSync(join(SRC, 'assets/img/favicon.ico'), join(OUT, 'favicon.ico'));
// Internal orders tracker (not indexed, no analytics)
copyFileSync(join(SRC, '_admin.html'), join(OUT, 'admin.html'));
// llms.txt: a plain summary for AI assistants and answer engines
{
  const areasJ = JSON.parse(readFileSync(join(ROOT, 'data/areas.json'), 'utf8')).areas;
  const guidesJ = SEO.fillDeep(JSON.parse(readFileSync(join(ROOT, 'data/guides.json'), 'utf8')).guides);
  const panelsJ = catalog.tests.filter((t) => t.centreVariant);
  writeFileSync(join(OUT, 'llms.txt'), `# Express Pathology

> Mobile blood collection in Australia. A registered nurse collects blood tests at home or at work, with the patient's own doctor's request form or as a private blood test ordered online without a referral. Samples are processed by NATA-accredited partner laboratories. Express Pathology also provides white-label pathology collection for clinics, telehealth services, aged care and corporate health.

## Key facts
- Home visit with a doctor's request form: ${config.metroFee} metro, ${config.regionalFee} regional, paid online when booking.
- Private blood tests without a referral: panels from ${money(Math.min(...panelsJ.map((t) => t.price)))}; collect free at one of 2,000+ partner collection centres, or add a nurse home visit for ${config.homeVisitAddOnFee}.
- Build your own test: ${money(catalog.base ? catalog.base.price : 0)} base fee plus each chosen test.
- Tests on a doctor's request form go to the requesting doctor. Private tests are emailed as a doctor-reviewed report.
- The home visit fee is a private fee and is not claimed through Medicare. Private tests ordered without a referral are not covered by Medicare.
- ${config.cancellationPolicy}
- Phone ${config.phone} (Monday to Friday, 8am to 5pm). Email ${config.email}.

## Home visit areas
${areasJ.map((a) => `- [${a.name.replace(/^the /, '')}, ${a.state}](${site}/mobile-blood-collection/${a.slug})`).join('\n')}

## Book and order
- [Book a home visit](${site}/book)
- [All blood tests and prices](${site}/tests)
- [Blood tests at home](${site}/home-blood-test)
- [Full price list](${site}/blood-test-prices)
- [Blood tests without a referral](${site}/blood-tests/without-referral)
- [Collection centres](${site}/collection-centres)
- [How to prepare](${site}/prepare)

## Private blood test panels
${panelsJ.map((t) => `- [${t.title}](${site}/tests/${t.handle}): ${money(t.price)}`).join('\n')}

## Guides
${guidesJ.map((g) => `- [${g.title}](${site}/guides/${g.slug}): ${g.description}`).join('\n')}

## For partners
- [White-label pathology for clinics and health platforms](${site}/partners)
- [Telehealth](${site}/telehealth)
- [Aged care](${site}/aged-care)
- [Corporate health](${site}/corporate-health)
`);
}
console.log(`Built ${pages.length} pages into dist/`);

// ---------- Email sign-ups and welcome offer: added last, to every finished page with the standard footer ----------
if (config.signups) {
  const each = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((f) => {
    const p = join(dir, f.name);
    if (f.isDirectory()) return each(p);
    if (!f.name.endsWith('.html')) return;
    const html = readFileSync(p, 'utf8');
    if (html.includes('class="site-footer"')) writeFileSync(p, html.replace(/<\/body>(?![\s\S]*<\/body>)/, (m) => signupTag(html) + m));
  });
  each(OUT);
  console.log(`Sign-ups on. Welcome offer: ${WELCOME.on ? `${WELCOME_OFF} off from $${WELCOME.min}, shown to ${config.welcomeShare}% of visitors` : 'off'}`);
}

// ---------- Phone: less clutter ----------
// The bar that floated at the bottom of every phone screen ("Shop blood tests / Book a nurse") is removed: it repeated the
// "Shop tests" button that is always in the header and took up room. Product pages keep their own price and "Order now" bar.
// The strip at the very top is shortened on phones so it fits on one line.
{
  const tidy = (html) => html
    .replace(/<div class="mbar"[^>]*>[\s\S]*?<\/div>\s*/, '')
    .replace('Results in 48 to 72 hours · Afterpay available</div>', 'Results in 48 to 72 hours<span class="tb-x"> · Afterpay available</span></div>');
  const each = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((f) => {
    const p = join(dir, f.name);
    if (f.isDirectory()) return each(p);
    if (!f.name.endsWith('.html')) return;
    const html = readFileSync(p, 'utf8'); const out = tidy(html);
    if (out !== html) writeFileSync(p, out);
  });
  each(OUT);
}

// ---------- Speed: the last step, applied to every finished page ----------
// 1. Photos: each <img> pointing at a photo in /assets/img/home/ is switched to the small modern-format copies made by
//    scripts/make-images.py, with the right size chosen for the screen. A photo with no copies is left exactly as it was.
// 2. Fonts: the Google Fonts stylesheet no longer holds up the first paint.
// 3. Tracking: the Google and Meta tags load once the page itself has finished loading. Events fired before then are queued
//    by the tags' own queues and sent as soon as they load, so nothing is dropped.
// Set NO_SPEED=1 to build without this step (used to compare before and after).
if (!process.env.NO_SPEED) {
  const IMGS = existsSync(join(ROOT, 'data/images.json')) ? JSON.parse(readFileSync(join(ROOT, 'data/images.json'), 'utf8')) : {};
  const SLOTS = existsSync(join(ROOT, 'data/image-slots.json')) ? JSON.parse(readFileSync(join(ROOT, 'data/image-slots.json'), 'utf8')) : {};
  const FONTS = existsSync(join(ROOT, 'data/fonts.json')) ? JSON.parse(readFileSync(join(ROOT, 'data/fonts.json'), 'utf8')) : null;
  const OWN_FONTS = ['Instrument Sans', 'Figtree', 'JetBrains Mono'];
  const optUrl = (n, w) => `/assets/img/home/opt/${n}-${w}.${IMGS[n].hash}.webp`;
  const sizesFor = (n) => {
    const s = SLOTS[n];
    if (!s) return '(max-width: 760px) 100vw, 50vw';
    const m = Math.min(100, Math.max(30, Math.ceil((s.m || 390) / 390 * 100)));
    const d = Math.max(240, s.d || 600);
    return d >= 1300 ? `(max-width: 760px) ${m}vw, 100vw` : `(max-width: 760px) ${m}vw, ${d}px`;
  };
  const pick = (n, want) => IMGS[n].widths.find((w) => w >= want) || IMGS[n].widths[IMGS[n].widths.length - 1];
  let nImg = 0, nPages = 0;
  const fast = (html) => {
    let firstEager = null;
    html = html.replace(/<img\b[^>]*>/g, (tag) => {
      const m = tag.match(/\ssrc="\/assets\/img\/home\/([a-z0-9-]+)\.jpg"/);
      if (!m || !IMGS[m[1]] || /\ssrcset=/.test(tag) || /\sid="qz-side-img"/.test(tag)) return tag; // the quiz swaps that image's src itself
      const n = m[1];
      const srcset = IMGS[n].widths.map((w) => `${optUrl(n, w)} ${w}w`).join(', ');
      let out = tag.replace(m[0], ` src="${optUrl(n, pick(n, 800))}" srcset="${srcset}" sizes="${sizesFor(n)}"`);
      if (!/\sdecoding=/.test(out)) out = out.replace(/^<img/, '<img decoding="async"');
      if (!firstEager && /fetchpriority="high"/.test(tag)) firstEager = { srcset, sizes: sizesFor(n) };
      nImg++;
      return out;
    });
    // The main photo starts downloading straight away, before the stylesheets have been read
    if (firstEager && !html.includes('rel="preload" as="image"')) html = html.replace('</title>', `</title>\n<link rel="preload" as="image" imagesrcset="${firstEager.srcset}" imagesizes="${firstEager.sizes}" fetchpriority="high">`);
    // Fonts are served from this site (files in src/assets/fonts, rules in data/fonts.json) instead of Google's servers:
    // no extra connection to open, nothing holding up the first paint, and the two main fonts start downloading at once.
    html = html.replace(/(?:<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*)?(?:<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>\s*)?<link href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)" rel="stylesheet">/, (all, href) => {
      const fams = [...href.matchAll(/family=([^:&]+)/g)].map((m) => decodeURIComponent(m[1].replace(/\+/g, ' ')));
      if (!FONTS || !fams.length || !fams.every((f) => OWN_FONTS.includes(f))) return all; // a page using some other font keeps its link
      return FONTS.preload.map((f) => `<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/${f}" crossorigin>`).join('\n') + `\n<style>${FONTS.css}</style>`;
    });
    html = html.replace(/<script async src="(https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=[^"]+)"><\/script>/, (all, src) =>
      `<script>(function(){var d=0;function go(){if(d)return;d=1;var s=document.createElement('script');s.async=true;s.src='${src}';document.head.appendChild(s);}function soon(){(window.requestIdleCallback||function(f){setTimeout(f,1)})(go,{timeout:2500});}if(document.readyState==='complete')soon();else window.addEventListener('load',soon);['pointerdown','keydown','touchstart','scroll'].forEach(function(e){window.addEventListener(e,go,{once:true,passive:true});});})();</script>`);
    html = html.replace(/t=b\.createElement\(e\);t\.async=!0;t\.src=v;s=b\.getElementsByTagName\(e\)\[0\];s\.parentNode\.insertBefore\(t,s\)\}/,
      `var L=0,go=function(){if(L)return;L=1;t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)},soon=function(){(f.requestIdleCallback||function(x){setTimeout(x,1)})(go,{timeout:2500})};if(b.readyState==='complete')soon();else f.addEventListener('load',soon);['pointerdown','keydown','touchstart','scroll'].forEach(function(x){f.addEventListener(x,go,{once:!0,passive:!0})})}`);
    return html;
  };
  const each = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((f) => {
    const p = join(dir, f.name);
    if (f.isDirectory()) return each(p);
    if (!f.name.endsWith('.html')) return;
    const html = readFileSync(p, 'utf8'); const out = fast(html);
    if (out !== html) { writeFileSync(p, out); nPages++; }
  });
  each(OUT);
  console.log(`Speed pass: ${nImg} photos switched to fast copies across ${nPages} pages`);
}
