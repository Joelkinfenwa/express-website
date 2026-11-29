// Hydralyfe — live ordering at expresspathology.com.au/hydralyfe.
// Clients pay by card at checkout (panel + optional home visit). Prices match Hydralyfe's
// published iMedical prices exactly (Joel's 29 Nov 2026 decision). Prices live here,
// server-side: the browser's figures are display only. Shared by api/hydralyfe-order.js,
// api/hydralyfe-api.js (LyfeHub partner API) and the Stripe webhook.
// Individual tests orderable on their own or alongside a panel (doctor-directed rechecks via
// LyfeHub). Codes are stable. Prices match iMedical's published build-your-own prices exactly
// (Joel's 29 Nov 2026 decision — price match, same as the panels).
export const TESTS = {
  // Hormones
  testo:    { n: 'Testosterone — Total + Free + SHBG', p: 49 },
  shbg:     { n: 'SHBG', p: 29 },
  e2:       { n: 'Oestradiol (E2)', p: 29 },
  prog:     { n: 'Progesterone', p: 29 },
  prol:     { n: 'Prolactin', p: 29 },
  fshlh:    { n: 'FSH / LH', p: 49 },
  dheas:    { n: 'DHEA-S', p: 29 },
  cortisol: { n: 'Cortisol (8am collection)', p: 29 },
  igf1:     { n: 'IGF-1', p: 29 },
  gh:       { n: 'Growth Hormone', p: 29 },
  dht:      { n: 'DiHydrotestosterone (DHT)', p: 56 },
  amh:      { n: 'Anti-Mullerian Hormone (AMH)', p: 102 },
  psa:      { n: 'PSA', p: 25 },
  // Thyroid
  tsh:      { n: 'TSH', p: 27 },
  tft:      { n: 'Thyroid Function — TSH, Free T3, Free T4', p: 38 },
  tpoab:    { n: 'Thyroid Antibodies — TPO-Ab + TG-Ab', p: 55 },
  rt3:      { n: 'Reverse T3', p: 150 },
  // Metabolic
  glucose:  { n: 'Fasting Glucose', p: 12 },
  hba1c:    { n: 'HbA1c', p: 20 },
  insulin:  { n: 'Fasting Insulin', p: 29 },
  cpep:     { n: 'C-Peptide', p: 29 },
  lipids:   { n: 'Lipid Studies — Chol, TG, HDL, LDL', p: 27 },
  apo:      { n: 'Apolipoprotein A1 + B', p: 64 },
  lpa:      { n: 'Lipoprotein(a)', p: 54 },
  urate:    { n: 'Urate / Uric Acid', p: 12 },
  mba20:    { n: 'MBA20 — liver, kidney, glucose, lipids', p: 38 },
  // Blood, organ & kidney
  fbc:      { n: 'Full Blood Count (FBC)', p: 22 },
  esr:      { n: 'ESR', p: 9 },
  euc:      { n: 'Kidney Function (EUC)', p: 20 },
  lft:      { n: 'Liver Function (LFT)', p: 20 },
  elft:     { n: 'E/LFT — electrolytes + liver', p: 23 },
  cystatin: { n: 'Cystatin C', p: 89 },
  uacr:     { n: 'Urine Albumin / Creatinine ratio (ACR)', p: 24 },
  msu:      { n: 'Urine Micro / Culture (MSU)', p: 24 },
  // Inflammation & muscle
  hscrp:    { n: 'hs-CRP', p: 12 },
  homocys:  { n: 'Homocysteine', p: 27 },
  il6:      { n: 'Interleukin 6 (IL-6)', p: 88 },
  fibrinogen: { n: 'Fibrinogen', p: 19 },
  ldh:      { n: 'Lactate Dehydrogenase (LDH)', p: 10 },
  ck:       { n: 'Creatine Kinase (CK)', p: 12 },
  // Nutrients & minerals
  iron:     { n: 'Iron Studies incl. Ferritin', p: 36 },
  ferritin: { n: 'Ferritin', p: 21 },
  vitd:     { n: 'Vitamin D', p: 33 },
  b12active:{ n: 'Active Vitamin B12', p: 46 },
  b12:      { n: 'Vitamin B12', p: 27 },
  folate:   { n: 'Folate (B9)', p: 27 },
  mag:      { n: 'Magnesium (Serum)', p: 12 },
  zinc:     { n: 'Zinc (Plasma/Serum)', p: 34 },
  copper:   { n: 'Copper (Serum)', p: 34 },
  selenium: { n: 'Selenium', p: 39 },
  iodine:   { n: 'Urine Iodine / Creatinine (spot)', p: 64 },
  // Other
  bloodgroup: { n: 'Blood Group', p: 14 },
  pth:      { n: 'Parathyroid Hormone (PTH)', p: 29 },
  semen:    { n: 'Semen / Sperm Quality + Count', p: 74 }
};

export const HYDRALYFE = {
  clinic: 'Hydralyfe',
  partner: 'HYDRALYFE',
  homeFee: 75,
  // Per-order fee on individual-test orders with no panel — mirrors iMedical's $19
  // build-your-own base fee (theirs is $19; ours is $25, likewise removed with a panel).
  testBaseFee: 25,
  panels: {
    gen: {
      n: 'General Health & Basic Hormone', p: 302, fasting: true,
      lines: ['Full Blood Count (FBC)', 'Liver Function (LFT)', 'Kidney Function (EUC)', 'Lipid Studies — Chol, TG, HDL, LDL', 'Fasting Glucose', 'Fasting Insulin', 'hs-CRP', 'Magnesium', 'Testosterone — Total & Free', 'SHBG', 'Oestradiol (E2)', 'FSH', 'LH', 'Prolactin', 'Progesterone', 'DHEA-S', 'Cortisol', 'IGF-1', 'TSH', 'Vitamin D', 'Active Vitamin B12', 'Iron Studies incl. Ferritin']
    },
    womensprecision: {
      n: "Women's Precision Health", p: 438, fasting: true,
      lines: ['FBC + ESR', 'Liver Function (LFT)', 'Kidney Function (EUC)', 'Lipid Studies incl. HDL', 'Fasting Glucose', 'Fasting Insulin', 'HbA1c', 'hs-CRP', 'Magnesium', 'Zinc', 'Iron Studies incl. Ferritin', 'Active Vitamin B12', 'Folate (B9)', 'Vitamin D', 'Thyroid Function — TSH, Free T4, Free T3', 'Thyroid Antibodies — TPO-Ab + TG-Ab', 'Testosterone — Total & Free', 'SHBG', 'Oestradiol', 'Progesterone', 'Prolactin', 'FSH', 'LH', 'DHEA-S', 'Cortisol', 'Creatine Kinase', 'Homocysteine']
    },
    menscomp: {
      n: "Men's Comprehensive Health", p: 593, fasting: true,
      lines: ['Testosterone — Total & Free', 'SHBG', 'Oestradiol', 'Progesterone', 'Prolactin', 'FSH', 'LH', 'DHEA-S', 'Cortisol', 'IGF-1', 'DHT', 'Thyroid Function — TSH, Free T3, Free T4', 'Thyroid Antibodies — TPO-Ab + TG-Ab', 'Fasting Glucose', 'Fasting Insulin', 'HbA1c', 'Lipid Studies incl. HDL', 'Apolipoprotein B', 'hs-CRP', 'FBC + ESR', 'Homocysteine', 'ELFT — electrolytes + liver function', 'PSA', 'Active Vitamin B12', 'Folate (B9)', 'Vitamin D', 'Iron Studies incl. Ferritin', 'Magnesium', 'Zinc']
    },
    womenshorm: {
      n: "Women's Hormone Test", p: 294, fasting: false,
      lines: ['Testosterone — Total & Free', 'SHBG', 'Oestradiol', 'Progesterone', 'Prolactin', 'FSH', 'LH', 'DHEA-S', 'Cortisol', 'IGF-1', 'Thyroid Function Test', 'Iron Studies incl. Ferritin', 'Active Vitamin B12', 'Folate (B9)', 'Vitamin D', 'Homocysteine']
    },
    malehorm: {
      n: 'Male Hormone Test', p: 379, fasting: false,
      lines: ['Testosterone — Total & Free', 'SHBG', 'Oestradiol', 'Prolactin', 'FSH', 'LH', 'DHEA-S', 'Cortisol', 'IGF-1', 'PSA', 'Thyroid Function Test', 'Vitamin D', 'Iron Studies incl. Ferritin', 'Active Vitamin B12', 'Folate (B9)', 'Homocysteine']
    },
    advfemale: {
      n: 'Advanced Hormone Panel — Women (incl. AMH)', p: 539, fasting: true,
      lines: ['AMH', 'Cortisol — 8am collection', 'DHEA-S', 'FSH', 'LH', 'Free Androgen Index (FAI)', 'Testosterone — Total & Free', 'SHBG', 'Oestradiol', 'Progesterone', 'Prolactin', 'IGF-1', 'Fasting Insulin', 'HbA1c', 'hs-CRP', 'Thyroid Function — TSH, Free T3, Free T4', 'Thyroid Antibodies — Anti-TPO + Anti-TG', 'Vitamin D', 'Active Vitamin B12', 'Folate (B9)', 'Homocysteine', 'Iron Studies incl. Ferritin', 'Full Blood Count (FBC)']
    },
    followup: {
      n: 'Follow Up Hormone Panel', p: 209, fasting: true,
      lines: ['Testosterone — Total & Free', 'Oestradiol', 'Progesterone', 'SHBG', 'Prolactin', 'Serum Cortisol', 'IGF-1', 'TSH', 'PSA (men)', 'Full Blood Count (FBC)', 'Liver Function (LFT)', 'Lipid Studies incl. HDL', 'Kidney Function (EUC)', 'Fasting Glucose', 'Fasting Insulin', 'hs-CRP']
    },
    peptide: {
      n: 'Peptide Monitoring Panel', p: 233, fasting: true,
      lines: ['IGF-1', 'Fasting Insulin', 'Fasting Glucose', 'HbA1c', 'Full Blood Count (FBC)', 'Liver Function (LFT)', 'Kidney Function (EUC)', 'Lipid Studies incl. HDL', 'hs-CRP', 'Thyroid Function — TSH, Free T4', 'Cortisol', 'Amylase', 'Lipase', 'Testosterone — Total & Free', 'Oestradiol', 'Prolactin']
    },
    thyroid: {
      n: 'Thyroid & Autoimmune Panel', p: 434, fasting: true,
      lines: ['Thyroid Function Test', 'Thyroid Antibodies — TPO-Ab + TG-Ab', 'Reverse T3', 'Cortisol', 'DHEA-S', 'Zinc', 'Selenium', 'Lipid Studies incl. HDL', 'Vitamin D', 'Active Vitamin B12', 'Iron Studies incl. Ferritin', 'Fasting Insulin', 'Fasting Glucose']
    },
    metabolic: {
      n: 'Optimisation Metabolic Panel', p: 390, fasting: true,
      lines: ['Full Blood Count (FBC)', 'Kidney Function (EUC)', 'Liver Function (LFT)', 'Lipid Studies incl. HDL + Triglycerides', 'Apolipoprotein A1 + B', 'Fasting Glucose', 'Fasting Insulin', 'C-Peptide', 'HbA1c', 'hs-CRP', 'Homocysteine', 'Urate', 'Magnesium', 'Iron Studies incl. Ferritin', 'Active Vitamin B12', 'Folate (B9)', 'Vitamin D', 'Thyroid Function Test']
    },
    nutrients: {
      n: 'Essential Nutrients Panel', p: 218, fasting: false,
      lines: ['Iron Studies incl. Ferritin', 'Magnesium', 'Zinc', 'Active Vitamin B12', 'Folate (B9)', 'Vitamin D']
    },
    inflammation: {
      n: 'Inflammation Panel', p: 318, fasting: false,
      lines: ['hs-CRP', 'FBC + ESR', 'Creatine Kinase', 'Lactate Dehydrogenase (LDH)', 'IL-6', 'Fibrinogen', 'Homocysteine', 'Urate', 'Ferritin', 'Active Vitamin B12', 'Folate (B9)']
    }
  }
};
