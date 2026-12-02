// Como Wellness — live ordering at expresspathology.com.au/como. Clients pay by card at checkout.
// The seven bundles below are Como's real panel set (EsterRx "Bundle Comparison Matrix", received
// 2 Dec 2026). Prices are slotted in here when Joel sets them; while any price is null the order
// endpoint refuses with "ordering opens shortly".
export const COMO = {
  clinic: 'Como Wellness',
  partner: 'COMO',
  homeFee: 75,
  panels: {
    base: { n: 'Peptides Base', p: null, fasting: false,
      lines: ['Full Blood Count (FBC)', 'Liver Function Test (LFT)', 'Electrolytes, Urea & Creatinine (EUC)'] },
    energy: { n: 'Peptides Energy', p: null, fasting: false,
      lines: ['Full Blood Count (FBC)', 'Liver Function Test (LFT)', 'Electrolytes, Urea & Creatinine (EUC)', 'Vitamin D', 'Iron Studies incl. Ferritin'] },
    weightloss: { n: 'Peptides Weight Loss', p: null, fasting: true,
      lines: ['Full Blood Count (FBC)', 'Liver Function Test (LFT)', 'Electrolytes, Urea & Creatinine (EUC)', 'Fasting Glucose', 'HbA1c', 'Fasting Insulin', 'Lipid Studies incl. HDL'] },
    perimeno: { n: 'Peri / Menopause', p: null, fasting: true,
      lines: ['Full Blood Count (FBC)', 'Liver Function Test (LFT)', 'Electrolytes, Urea & Creatinine (EUC)', 'Fasting Glucose', 'Lipid Studies incl. HDL', 'Vitamin D', 'Iron Studies incl. Ferritin', 'Calcium, Magnesium & Phosphate', 'TSH', 'LH', 'FSH', 'Oestradiol (E2)', 'DHEA-S'] },
    hormone: { n: 'Hormone Baseline (TRT)', p: null, fasting: false,
      lines: ['Full Blood Count (FBC)', 'Liver Function Test (LFT)', 'Electrolytes, Urea & Creatinine (EUC)', 'HbA1c', 'Lipid Studies incl. HDL', 'Free Testosterone — incl. Total T, SHBG, FAI', 'LH', 'FSH', 'Oestradiol (E2)', 'Prolactin'] },
    trtpsa: { n: 'TRT + PSA', p: null, fasting: false,
      lines: ['Full Blood Count (FBC)', 'Liver Function Test (LFT)', 'Electrolytes, Urea & Creatinine (EUC)', 'HbA1c', 'Lipid Studies incl. HDL', 'Free Testosterone — incl. Total T, SHBG, FAI', 'LH', 'FSH', 'Oestradiol (E2)', 'Prolactin', 'PSA'] },
    g6pd: { n: 'G6PD', p: null, fasting: false,
      lines: ['G6PD — vitamin C screening'] }
  }
};
