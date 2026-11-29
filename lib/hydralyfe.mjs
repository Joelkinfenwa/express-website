// Hydralyfe — live ordering at expresspathology.com.au/hydralyfe.
// Clients pay by card at checkout (panel + optional home visit). Prices match Hydralyfe's
// published iMedical prices exactly (Joel's 29 Nov 2026 decision). Prices live here,
// server-side: the browser's figures are display only. Shared by api/hydralyfe-order.js,
// api/hydralyfe-api.js (LyfeHub partner API) and the Stripe webhook.
// Individual tests orderable on their own or alongside a panel (doctor-directed rechecks via
// LyfeHub). Codes are stable. Prices come from Joel — never invent one; an empty table means
// individual-test ordering is off until the prices land.
export const TESTS = {
  // example shape: testo: { n: 'Testosterone — Total & Free + SHBG', p: 49 },
};

export const HYDRALYFE = {
  clinic: 'Hydralyfe',
  partner: 'HYDRALYFE',
  homeFee: 75,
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
