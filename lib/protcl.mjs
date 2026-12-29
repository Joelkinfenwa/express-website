// PROTCL Health (formerly Apex Metabolic Health) — ordering page at expresspathology.com.au/protcl.
// Panels are the ones Noah Wust sent on 27 and 28 Dec 2026. Prices include GST; the at-home nurse
// visit is $75 on top. Results go straight to PROTCL's own doctors, with no Express review step.
// `lines` are what the lab is asked for on the request form. `sex` limits a panel to that sex;
// panels without it can be ordered by anyone.
const CORE = ['Testosterone (total and free)', 'SHBG', 'Oestradiol'];
const SHARED = ['FSH and LH', 'Progesterone', 'Prolactin', 'Cortisol', 'DHEA-S', 'TSH', 'hs-CRP', 'Full Blood Count (FBC)', 'Fasting insulin'];
const MBA = 'MBA20 incl. fasting glucose';
const EXTENDED = ['Free T3 and free T4', 'Thyroid antibodies (TPO, Tg)', 'Vitamin B12'];
const MEN = [...CORE, ...SHARED, 'IGF-1', 'PSA', MBA];
const WOMEN = [...CORE, ...SHARED, 'Ferritin', 'Lipase', MBA];

export const PROTCL = {
  clinic: 'PROTCL Health',
  partner: 'PROTCL',
  homeFee: 75,
  panels: {
    men: { n: "Men's Panel", p: 259, fasting: true, sex: 'Male', lines: MEN },
    menx: { n: "Men's Extended Panel", p: 399, fasting: true, sex: 'Male', lines: [...MEN, ...EXTENDED] },
    women: { n: "Women's Panel", p: 269, fasting: true, sex: 'Female', lines: WOMEN },
    womenx: { n: "Women's Extended Panel", p: 409, fasting: true, sex: 'Female', lines: [...WOMEN, ...EXTENDED] },
    monitor: { n: 'Monitoring Panel', p: 169, fasting: true, lines: [...CORE, 'hs-CRP', 'Full Blood Count (FBC)', MBA] }
  }
};
