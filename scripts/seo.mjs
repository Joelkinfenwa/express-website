// Search helpers used by build.mjs: titles, live prices inside copy, extra sections on
// /blood-tests pages, the /home-blood-test page and the /blood-test-prices list.
// Copy lives in data/seo.json. Prices always come from the catalogue, never from the copy.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const slug = (x) => String(x).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const H2 = "margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(30px, 3.6vw, 48px); line-height: 1.04; letter-spacing: -0.035em";
const H3 = "margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 24px; letter-spacing: -0.02em";
const EYEBROW = 'font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #A4502E';
const WRAP = 'max-width: 1320px; margin: 0 auto; padding-left: 24px; padding-right: 24px';
// Which page explains each single test on the price list
const INFO = {
  'free-and-total-testosterone': 'testosterone', shbg: 'testosterone', cortisol: 'cortisol', dheas: 'cortisol',
  'lh-and-fsh': 'female-hormones', 'oestradiol-e2': 'female-hormones', progesterone: 'female-hormones', prolactin: 'female-hormones',
  'tsh-t3-and-t4': 'thyroid', 'tpo-antibodies': 'thyroid', 'thyroglobulin-antibodies': 'thyroid', 'tsh-receptor-antibodies': 'thyroid', 'reverse-t3': 'thyroid',
  'iron-studies': 'iron', 'vitamin-d': 'vitamin-d', 'vitamin-b12': 'vitamins-and-iron', 'active-b12': 'vitamins-and-iron', 'vitamin-b9-folate': 'vitamins-and-iron',
  'lipid-profile': 'cholesterol-and-blood-sugar', hba1c: 'cholesterol-and-blood-sugar', 'fasting-insulin': 'cholesterol-and-blood-sugar', glucose: 'cholesterol-and-blood-sugar',
  psa: 'psa', hiv: 'sti', 'hep-b-antigen': 'sti', 'hep-c-antibody': 'sti'
};

export function makeSeo({ ROOT, catalog, config, money, esc, CATEGORY_LABELS, CATEGORY_ORDER }) {
  const DATA = JSON.parse(readFileSync(join(ROOT, 'data/seo.json'), 'utf8'));
  const TOPIC_SLUGS = new Set(JSON.parse(readFileSync(join(ROOT, 'data/topics.json'), 'utf8')).topics.map((t) => t.slug));
  const panel = Object.fromEntries(catalog.tests.map((t) => [t.handle, t]));
  const single = Object.fromEntries(catalog.addons.map((a) => [slug(a.title), a]));
  const feeN = catalog.base ? catalog.base.price : 0;
  const hvN = catalog.homeVisit ? catalog.homeVisit.price : Number(String(config.homeVisitAddOnFee).replace(/[^0-9.]/g, ''));
  const need = (map, k, what) => { if (!map[k]) throw new Error(`data/seo.json or data/guides.json names ${what} "${k}", which is not in the catalogue. Update the copy.`); return map[k]; };
  const minPanel = Math.min(...catalog.tests.map((t) => t.price));
  const minSingle = Math.min(...catalog.addons.map((a) => a.price));
  const year = new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', year: 'numeric' });

  // {token} -> live value
  const fill = (s, tp = {}) => String(s).replace(/\{(?:(p|ph|s|st|n|combo):([a-z0-9,-]+)|(from|single|fee|hv|metro|regional|min|minsingle|minst|year))\}/g, (m, kind, key, word) => {
    if (word) return { from: money(tp.fromPanel ?? minPanel), single: money(tp.singleTotal ?? 0), fee: money(feeN), hv: money(hvN), metro: config.metroFee, regional: config.regionalFee, min: money(minPanel), minsingle: money(minSingle), minst: money(minSingle + feeN), year }[word];
    if (kind === 'p') return money(need(panel, key, 'the panel').price);
    if (kind === 'ph') return money(need(panel, key, 'the panel').price + hvN);
    if (kind === 'n') return String(need(panel, key, 'the panel').markers.length);
    if (kind === 's') return money(need(single, key, 'the single test').price);
    if (kind === 'st') return money(need(single, key, 'the single test').price + feeN);
    return money(key.split(',').reduce((a, k) => a + need(single, k, 'the single test').price, feeN));
  });
  const fillDeep = (o) => typeof o === 'string' ? fill(o) : Array.isArray(o) ? o.map(fillDeep) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fillDeep(v)])) : o;

  // Popular tests in the footer, so every page links to them; footer small print kept out of Google's snippets
  const FOOT = [['testosterone', 'Testosterone'], ['thyroid', 'Thyroid'], ['female-hormones', "Women's hormones"], ['perimenopause', 'Perimenopause'], ['sti', 'STI testing'], ['iron', 'Iron'], ['vitamin-d', 'Vitamin D'], ['cortisol', 'Cortisol'], ['without-referral', 'No referral needed']];
  const footCol = `<div class="footer-col"><strong>Popular tests</strong>${FOOT.filter(([s]) => TOPIC_SLUGS.has(s)).map(([s, n]) => `<a href="/blood-tests/${s}">${n}</a>`).join('')}</div>\n`;
  const footer = (html) => {
    html = html.replace('<div class="footer-legal">', '<div class="footer-legal" data-nosnippet>');
    html = html.replace('<a href="/guides">Guides</a></div>', '<a href="/guides">Guides</a><a href="/home-blood-test">Blood tests at home</a><a href="/blood-test-prices">Price list</a></div>');
    html = html.replace('<div class="footer-col"><strong>Partners</strong>', footCol + '<div class="footer-col"><strong>Partners</strong>');
    // Google Search Console ownership tag, shown once site.config.json (or SITE_GOOGLE_SITE_VERIFICATION) holds the code
    const code = String(config.googleSiteVerification || '').trim();
    if (code) html = html.replace('</title>', `</title>\n<meta name="google-site-verification" content="${esc(code)}">`);
    return html;
  };

  const panelTitle = (t, count) => DATA.panels[t.handle]
    ? DATA.panels[t.handle].replace('{n}', count).replace('{price}', money(t.price))
    : `${t.title} blood test | Express Pathology`;

  const prep = (a) => (/^the .*Coast$/.test(a.name) ? 'on' : 'in');
  const areaTitle = (a, Name, fee) => { const t = `Home Blood Test ${Name.replace(/ and .*/, '')}: Nurse Visits From ${fee}`; return t.length <= 48 ? `${t} | Express Pathology` : t; };
  // Which suburbs pay which fee: only shown where an area has both
  const areaFees = (a) => {
    const reg = new Set(a.regional), met = new Set(a.metro);
    const r = a.suburbs.filter(([, pc]) => reg.has(String(pc)) && !met.has(String(pc))).map(([n]) => n);
    if (!a.metro.length || !r.length) return `<p style="margin: 0; color: #4B5650; max-width: 720px">With your doctor's request form, every suburb on this list is ${a.metro.length ? config.metroFee : config.regionalFee}.</p>`;
    return `<p style="margin: 0; color: #4B5650; max-width: 860px">With your doctor's request form, most suburbs are ${config.metroFee}. These are ${config.regionalFee} because of the travel: ${esc(r.slice(0, 40).join(', '))}${r.length > 40 ? ` and ${r.length - 40} more` : ''}.</p>`;
  };

  const applyTopic = (tp) => {
    const x = DATA.topics[tp.slug];
    const ps = (tp.range || tp.tests).map((h) => panel[h]).filter(Boolean);
    tp.fromPanel = ps.length ? Math.min(...ps.map((t) => t.price)) : minPanel;
    if (!x) return;
    Object.assign(tp, x);
    if (x.single) { const a = catalog.addons.find((y) => y.title.trim().toLowerCase() === x.single.toLowerCase()); if (!a) throw new Error(`data/seo.json: ${tp.slug} names the single test "${x.single}", which is not on sale.`); tp.singleTest = a; tp.singleTotal = a.price + feeN; }
  };
  // First card on pages about one test. Singles are only sold through Build Your Own.
  const singleCard = (tp) => !tp.singleTest ? '' : `<a href="/tests?add=${slug(tp.singleTest.title)}#build" style="display: flex; flex-direction: column; gap: 12px; padding: 30px; border-radius: 28px; background: #FFFFFF; border: 2px solid #17302A; min-height: 250px; box-sizing: border-box">
<span style="font-size: 13px; font-weight: 700; color: #A4502E">Just this test</span>
<span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 26px; letter-spacing: -0.02em">${esc(tp.singleTest.title.trim().replace('HBA1C', 'HbA1c'))}</span>
<span style="color: #4B5650">${money(tp.singleTest.price)} for the test plus one ${money(feeN)} order fee. Add more tests and the fee stays the same.</span>
<span style="margin-top: auto; display: flex; justify-content: space-between; align-items: baseline"><span style="font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: 30px">${money(tp.singleTotal)}</span><span style="font-weight: 700">Order it →</span></span>
</a>\n`;
  const proseTable = (h) => h.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  const sourcesHtml = (x) => x.sources ? `<div style="border-top: 1px solid #DCE0D8; padding-top: 18px; font-size: 15px; color: #4B5650"><strong style="color: #1C2420">Sources</strong><ul style="margin: 8px 0 12px; padding-left: 20px">${x.sources.map(([n, u]) => `<li><a href="${esc(u)}" rel="noopener" style="text-decoration: underline">${esc(n)}</a></li>`).join('')}</ul><p style="margin: 0">Sources last read ${esc(x.checked)}. This page is general information. It does not replace advice from your doctor.</p></div>` : '';
  const guide = (tp) => !tp.guide ? '' : `<section style="${WRAP}; padding-top: 88px"><div style="max-width: 820px; display: flex; flex-direction: column; gap: 12px">
<span style="${EYEBROW}">Good to know</span>
<div class="prose">${tp.guide.map(([h, html]) => `<h2>${esc(fill(h, tp))}</h2>${proseTable(fill(html, tp))}`).join('\n')}</div>
${sourcesHtml(tp)}
</div></section>

`;

  const crumbs = (name) => `<nav aria-label="Breadcrumb" style="${WRAP}; padding-top: 8px; padding-bottom: 20px; font-size: 14px; color: #5A645E"><a href="/" style="color: #5A645E">Home</a> / <span style="color: #1C2420; font-weight: 600">${esc(name)}</span></nav>`;
  const faqItem = ([q, a]) => `<details style="border-bottom: 1px solid #DCE0D8; padding: 20px 0"><summary style="display: flex; justify-content: space-between; align-items: center; gap: 16px; font-weight: 700; font-size: 19px; min-height: 44px">${esc(q)}<span class="faq-plus" aria-hidden="true" style="font-size: 28px; font-weight: 400; color: #A4502E; transition: transform 0.2s">+</span></summary><p style="margin: 12px 0 0; color: #4B5650">${esc(a)}</p></details>`;
  const crumbLd = (siteUrl, name, path) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl + '/' }, { '@type': 'ListItem', position: 2, name, item: siteUrl + path }] });
  const plain = (a) => a.name.replace(/^the /, '');

  function homePage({ siteUrl, AREAS, heroPhoto, HERO }) {
    const path = '/home-blood-test';
    const total = Math.floor(AREAS.reduce((n, a) => n + a.suburbs.length, 0) / 100) * 100;
    const faq = fillDeep([
      ['How much does a blood test at home cost?', '{metro} in metro areas and {regional} in regional areas with a request form from your doctor. If you order a private test from us, a nurse visit adds {hv} to the price of the test.'],
      ['Do I need a doctor\'s referral?', 'Not for a private test. We issue the request form with your order. If your doctor has already given you a form, upload it when you book.'],
      ['Who takes the blood?', 'A registered nurse. Your nurse checks your identity, takes the sample, and labels it in front of you before it goes to the laboratory.'],
      ['Does Medicare pay for the home visit?', 'No. The visit is a private fee. Tests on your doctor\'s request form may still be covered through the laboratory.'],
      ['Do you accept forms from any doctor?', 'We collect on standard pathology request forms from Australian doctors. If you are unsure about yours, contact us before you book.'],
      ['How long do results take?', 'Private test results are usually emailed within 48 to 72 hours of your collection. Results from your doctor\'s form go to your doctor.'],
      ['Can the nurse come to my work?', 'Yes. Choose your home or your workplace when you book.'],
      ['Can I book for an elderly parent?', 'Yes. You can book on their behalf, and the nurse visits them at home.']
    ]);
    const tick = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#17302A" stroke-width="2.4" aria-hidden="true" style="flex: none; margin-top: 3px"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
    const states = [['NSW', 'New South Wales'], ['ACT', 'Australian Capital Territory'], ['VIC', 'Victoria'], ['QLD', 'Queensland'], ['SA', 'South Australia'], ['WA', 'Western Australia'], ['NT', 'Northern Territory']];
    const popular = ['sports-performance-test', 'male-hormone-test', 'female-hormone-test', 'thyroid-test', 'womens-health-check', 'general-health-check'].map((h) => panel[h]).filter(Boolean);
    const body = `${crumbs('Blood tests at home')}
<section style="${WRAP}; padding-bottom: 80px; display: flex; flex-wrap: wrap; align-items: center; gap: 40px 56px">
<div style="flex: 1 1 540px; min-width: 0; display: flex; flex-direction: column; gap: 24px">
<span style="${EYEBROW}">Mobile blood collection</span>
<h1 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(40px, 5.6vw, 76px); line-height: 1.0; letter-spacing: -0.04em">Blood test at home, taken by a nurse.</h1>
<p style="margin: 0; font-size: 20px; color: #4B5650; max-width: 720px">Book a registered nurse to your home or work. It is ${config.metroFee} in metro areas with your doctor's request form, or ${money(hvN)} on top of any private test, and you can order those without a referral.</p>
<form action="${config.bookingUrl}" method="get" style="display: flex; flex-wrap: wrap; gap: 10px; max-width: 520px"><label for="pc-home" class="sr-only">Postcode</label><input id="pc-home" name="postcode" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="Enter your postcode" style="flex: 1 1 200px; min-height: 54px; border: 1px solid #D3D8D0; border-radius: 999px; padding: 0 22px; font: inherit; background: #FFFFFF; color: #1C2420"><button type="submit" style="flex: none; min-height: 54px; padding: 0 26px; border: 0; border-radius: 999px; background: #17302A; color: #F7F4EF; font: inherit; font-weight: 700; cursor: pointer">Check my postcode</button></form>
<ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 10px 28px; color: #4B5650">${['Registered nurses', `${total.toLocaleString('en-AU')}+ suburbs`, 'NATA-accredited laboratories', 'Price shown before you pay'].map((x) => `<li style="display: flex; gap: 8px">${tick}${x}</li>`).join('')}</ul>
</div>
<div style="flex: 1 1 400px; min-width: 0; aspect-ratio: 4 / 5; max-height: 560px; border-radius: 28px; overflow: hidden; background: #E8EDE6">${heroPhoto(HERO.areas[0], HERO.areas[1], 'object-position: 72% center', { fallback: true })}</div>
</section>

<section style="background: #E8EDE6"><div style="${WRAP}; padding-top: 80px; padding-bottom: 80px; display: flex; flex-direction: column; gap: 28px">
<h2 style="${H2}">What a home blood test costs.</h2>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: 20px">
<div style="background: #FFFFFF; border-radius: 28px; padding: 32px; display: flex; flex-direction: column; gap: 14px"><span style="font-size: 13px; font-weight: 700; color: #A4502E">I have a form from my doctor</span><h3 style="${H3}">${config.metroFee} metro, ${config.regionalFee} regional</h3><p style="margin: 0; color: #4B5650">Pay for the visit when you book. The tests on your form are billed by the laboratory, and Medicare may cover them. Results go to your doctor.</p><a href="${config.bookingUrl}" class="btn btn-dark" style="align-self: flex-start; margin-top: auto">Book a home visit</a></div>
<div style="background: #17302A; color: #F7F4EF; border-radius: 28px; padding: 32px; display: flex; flex-direction: column; gap: 14px"><span style="font-size: 13px; font-weight: 700; color: #F2A981">I don't have a form</span><h3 style="${H3}">Private tests from ${money(minPanel + hvN)} at home</h3><p style="margin: 0; color: #C5D1CA">Panels start at ${money(minPanel)}, plus ${money(hvN)} for the nurse. We issue the request form, an Australian doctor reviews your results, and your report is emailed to you.</p><a href="/tests" class="btn" style="align-self: flex-start; margin-top: auto; background: #F2A981; color: #1C2420">Choose a test</a></div>
</div>
<div class="prose"><div class="table-wrap"><table style="background: #FFFFFF"><thead><tr><th>Popular private tests</th><th>At a partner centre</th><th>With a nurse at home</th></tr></thead><tbody>${popular.map((t) => `<tr><td><a href="${t.url || '/tests/' + t.handle}">${esc(t.title)}</a></td><td>${money(t.price)}</td><td>${money(t.price + hvN)}</td></tr>`).join('')}</tbody></table></div><p style="margin: 0"><a href="/blood-test-prices">See every price</a></p></div>
</div></section>

<section style="${WRAP}; padding-top: 88px; display: flex; flex-direction: column; gap: 28px">
<h2 style="${H2}">How a home visit works.</h2>
<ol style="margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px">${[['Check your postcode', 'See straight away whether we visit your address and what it costs.'], ['Book and pay online', 'Upload your doctor\'s form, or choose a private test and add a nurse.'], ['The nurse comes to you', 'Have photo ID ready and drink water as normal. Your confirmation says if you need to fast.'], ['The laboratory does the testing', 'Results go to your doctor for tests on their form, or to you by email for private tests.']].map(([h, p], i) => `<li style="display: flex; flex-direction: column; gap: 8px; padding: 24px 0; border-top: 1px solid #1C2420"><span style="font-weight: 600; color: #A4502E">0${i + 1}</span><span style="font-weight: 700; font-size: 19px">${h}</span><span style="color: #4B5650">${p}</span></li>`).join('')}</ol>
</section>

<section style="${WRAP}; padding-top: 72px"><div class="prose" style="max-width: 820px">
<h2>Is a home visit right for you?</h2>
<p>People book a nurse because they work long hours, have small children, live a long way from a collection centre, find travel hard, or feel anxious about having blood taken in a clinic. If a collection centre is easy for you to reach, a private test there has no collection fee. You can <a href="/collection-centres">find a centre near you</a> and pay nothing extra.</p>
<h2>Could you get a free home visit?</h2>
<p>Possibly. Some large laboratories visit people who cannot get to a centre because of illness, disability or age. Your doctor usually has to arrange it, and the laboratory decides who qualifies and when they come. Ask your GP first if that sounds like you. Our visits are a paid service that anyone in our area can book.</p>
<h2>When home is not the right place</h2>
<p>Some tests need equipment or timing that only a centre or hospital can provide, such as a glucose tolerance test. If you are very unwell, see a doctor or call 000 in an emergency.</p>
</div></section>

<section style="${WRAP}; padding-top: 88px; display: flex; flex-direction: column; gap: 28px">
<h2 style="${H2}">Where we visit.</h2>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 28px">${states.map(([st, name]) => { const l = AREAS.filter((a) => a.state === st); return l.length ? `<div style="display: flex; flex-direction: column; gap: 8px"><strong>${name}</strong>${l.map((a) => `<a href="/mobile-blood-collection/${a.slug}" style="text-decoration: underline">${esc(plain(a).replace(/^./, (c) => c.toUpperCase()))}</a>`).join('')}</div>` : ''; }).join('')}</div>
</section>

<section style="${WRAP}; padding-top: 88px; padding-bottom: 96px; display: flex; flex-wrap: wrap; gap: 48px">
<h2 style="flex: 1 1 320px; ${H2}">Questions</h2>
<div style="flex: 2 1 560px; min-width: 0; display: flex; flex-direction: column; border-top: 1px solid #1C2420">${faq.map(faqItem).join('\n')}
<p style="margin: 20px 0 0">More detail: <a href="/guides/mobile-blood-test-cost" style="text-decoration: underline">home blood test costs</a>, <a href="/guides/what-to-expect-at-a-home-blood-test" style="text-decoration: underline">what to expect on the day</a>, <a href="/guides/home-blood-tests-for-elderly-and-less-mobile" style="text-decoration: underline">help for older parents</a>.</p></div>
</section>`;
    return { path, title: `Blood Test at Home: Nurse Visits From ${config.metroFee} | Express Pathology`,
      description: `Book a registered nurse to take your blood at home or work. ${config.metroFee} metro, ${config.regionalFee} regional with your doctor's form, or add a nurse to a private test for ${money(hvN)}.`,
      jsonld: [{ '@context': 'https://schema.org', '@type': 'Service', name: 'Blood test at home', serviceType: 'Mobile blood collection', url: siteUrl + path, provider: { '@id': siteUrl + '/#business' }, areaServed: { '@type': 'Country', name: 'Australia' },
        offers: [{ '@type': 'Offer', name: "Home visit with a doctor's request form, metro", price: String(config.metroFee).replace(/[^0-9.]/g, ''), priceCurrency: 'AUD' }, { '@type': 'Offer', name: "Home visit with a doctor's request form, regional", price: String(config.regionalFee).replace(/[^0-9.]/g, ''), priceCurrency: 'AUD' }] }, crumbLd(siteUrl, 'Blood tests at home', path)],
      body };
  }

  function pricePage({ siteUrl }) {
    const path = '/blood-test-prices';
    const cats = CATEGORY_ORDER.filter((c) => catalog.addons.some((a) => a.cat === c));
    const nm = (a) => a.title.trim().replace('HBA1C', 'HbA1c').replace('Lp (a)', 'Lp(a)');
    const infoLink = (a) => { const s = INFO[slug(a.title)]; return s && TOPIC_SLUGS.has(s) ? `<a href="/blood-tests/${s}">${esc(nm(a))}</a>` : esc(nm(a)); };
    const example = ['iron-studies', 'vitamin-d', 'vitamin-b12'].every((k) => single[k]) ? `For example, iron studies, vitamin D and vitamin B12 ordered together cost ${fill('{combo:iron-studies,vitamin-d,vitamin-b12}')}.` : '';
    const faq = fillDeep([
      ['How much does a private blood test cost in Australia?', 'With Express Pathology, panels start at {min}. A single test costs its listed price, from {minsingle}, plus one {fee} order fee per order.'],
      ['Is there anything else to pay?', 'Not at a partner collection centre: collection, laboratory testing, the doctor\'s review and your report are included. A nurse at home adds {hv}.'],
      ['Can I claim a private blood test on Medicare?', 'No. Medicare rebates do not apply to tests ordered without a doctor\'s referral. If a GP orders the test for a medical reason, Medicare may cover some or all of it, so it is worth asking.'],
      ['What if the collection centre asks me to pay?', 'Collection is included in your price. If a centre asks you to pay for a test you ordered from us, call us on {{phone}} before you do.']
    ]);
    const body = `${crumbs('Price list')}
<section style="${WRAP}; padding-bottom: 56px; display: flex; flex-direction: column; gap: 20px">
<span style="${EYEBROW}">Every price in one place</span>
<h1 style="margin: 0; font-family: 'Instrument Sans', sans-serif; font-weight: 600; font-size: clamp(40px, 5.6vw, 76px); line-height: 1.0; letter-spacing: -0.04em; max-width: 1000px">Private blood test prices.</h1>
<p style="margin: 0; font-size: 20px; color: #4B5650; max-width: 760px">Panels start at ${money(minPanel)} and single tests at ${money(minSingle)}, plus one ${money(feeN)} order fee for single tests. Collection at a partner centre and a doctor's review are included. No GP referral needed.</p>
</section>
<section style="${WRAP}; padding-bottom: 72px"><div class="prose">
<h2 style="margin-top: 0">Panels</h2>
<div class="table-wrap"><table><thead><tr><th>Panel</th><th>Tests</th><th>At a partner centre</th><th>With a nurse at home</th></tr></thead><tbody>${[...catalog.tests].sort((a, b) => a.price - b.price).map((t) => `<tr><td><a href="${t.url || '/tests/' + t.handle}">${esc(t.title)}</a></td><td>${t.markers.length}</td><td>${money(t.price)}</td><td>${money(t.price + hvN)}</td></tr>`).join('')}</tbody></table></div>
<h2>Single tests</h2>
<p>Choose any mix in <a href="/tests#build">Build Your Own</a>. The ${money(feeN)} order fee is charged once per order, however many tests you add. ${example}</p>
${cats.map((c) => `<h3>${esc(CATEGORY_LABELS[c])}</h3><div class="table-wrap"><table><thead><tr><th>Test</th><th>Price in an order</th><th>On its own, with the order fee</th></tr></thead><tbody>${catalog.addons.filter((a) => a.cat === c).sort((a, b) => nm(a).localeCompare(nm(b))).map((a) => `<tr><td>${infoLink(a)}</td><td>${money(a.price)}</td><td>${money(a.price + feeN)}</td></tr>`).join('')}</tbody></table></div>`).join('\n')}
<h2>Home visits with your doctor's request form</h2>
<div class="table-wrap"><table><tbody><tr><td>Metro areas</td><td>${config.metroFee}</td></tr><tr><td>Regional areas</td><td>${config.regionalFee}</td></tr></tbody></table></div>
<p>More about <a href="/home-blood-test">blood tests at home</a>.</p>
</div></section>
<section style="${WRAP}; padding-bottom: 96px; display: flex; flex-wrap: wrap; gap: 48px"><h2 style="flex: 1 1 320px; ${H2}">Questions</h2><div style="flex: 2 1 560px; min-width: 0; display: flex; flex-direction: column; border-top: 1px solid #1C2420">${faq.map(faqItem).join('\n')}</div></section>`;
    return { path, title: `Private Blood Test Prices in Australia: Full List From ${money(minPanel)}`,
      description: `What private blood tests cost in Australia without a referral: ${catalog.tests.length} panels from ${money(minPanel)} and ${catalog.addons.length} single tests from ${money(minSingle)}, plus home visit prices. No hidden fees.`,
      jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Private blood test prices', url: siteUrl + path }, crumbLd(siteUrl, 'Price list', path)], body };
  }

  return { fill, fillDeep, sourcesHtml, footer, panelTitle, prep, areaTitle, areaFees, applyTopic, singleCard, guide, pages: (ctx) => [homePage(ctx), pricePage(ctx)] };
}
