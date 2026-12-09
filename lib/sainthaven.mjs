// Saint Haven — member pathology ordered from the Saint Haven app via /api/sainthaven-api.
// Members pay by card at checkout (Stripe payment link returned by the API). Panel and price
// set by Joel, 9 Dec 2026. Home visit fee applies on top when collection is "home".
export const SAINTHAVEN = {
  clinic: 'Saint Haven',
  partner: 'SAINTHAVEN',
  homeFee: 0, // in-home collection not offered for Saint Haven yet — centre collection only
  panels: {
    sainthaven: {
      n: 'The Saint Haven Panel', p: 99, fasting: false,
      lines: [
        'Full Blood Count + ESR (FBC/ESR)',
        'Liver Function (LFT)',
        'Kidney Function (UEC)',
        'Creatine Kinase (CK)',
        'Lipid Studies — Cholesterol, TG, HDL, LDL',
        'Glucose',
        'Magnesium',
        'High Sensitivity CRP (hs-CRP)',
        'Zinc — plasma/serum'
      ]
    }
  }
};
