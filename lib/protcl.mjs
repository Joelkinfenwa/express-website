// PROTCL Health (formerly Apex Metabolic Health) — booking page at expresspathology.com.au/protcl.
// Panel names follow protclhealth.com.au (read 31 Dec 2026). That site lists no markers, so the
// markers are the ones Noah Wust emailed on 27 and 28 Dec 2026. Prices include GST; the at-home
// nurse visit is $75 on top. Results go straight to PROTCL's doctors, with no Express review step.
// `lines` are what the lab is asked for on the request form. `sex` limits a panel to that sex.
//
// billing: 'patient' = the patient pays by card on this page (Stripe Checkout).
//          'protcl'  = PROTCL is invoiced; the page and the patient emails show no prices.
// src/protcl.html carries the same setting (BILL) and the same prices. Change both together.
const CORE = ['Testosterone (total and free)', 'SHBG', 'Oestradiol'];
const SHARED = ['FSH and LH', 'Progesterone', 'Prolactin', 'Cortisol', 'DHEA-S', 'TSH', 'hs-CRP', 'Full Blood Count (FBC)', 'Fasting insulin'];
const EXTENDED = ['Free T3 and free T4', 'Thyroid antibodies (TPO, Tg)', 'Vitamin B12'];
const MALE = [...CORE, ...SHARED, 'IGF-1', 'PSA', 'MBA20 incl. fasting glucose'];
const FEMALE = [...CORE, ...SHARED, 'Ferritin', 'Lipase', 'MBA20 incl. fasting glucose'];

export const PROTCL = {
  clinic: 'PROTCL Health',
  partner: 'PROTCL',
  billing: 'patient',
  homeFee: 75,
  panels: {
    male: { n: 'Male Baseline Panel', p: 259, fasting: true, sex: 'Male', lines: MALE },
    malex: { n: 'Male Extended Panel', p: 399, fasting: true, sex: 'Male', lines: [...MALE, ...EXTENDED] },
    female: { n: 'Female Baseline Panel', p: 269, fasting: true, sex: 'Female', lines: FEMALE },
    femalex: { n: 'Female Extended Panel', p: 409, fasting: true, sex: 'Female', lines: [...FEMALE, ...EXTENDED] },
    followup: { n: 'Follow-Up Panel', p: 169, fasting: false, lines: [...CORE, 'hs-CRP', 'Full Blood Count (FBC)', 'MBA20'] }
  }
};
