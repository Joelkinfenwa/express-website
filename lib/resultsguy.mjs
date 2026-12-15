// The Results Guy (Daniel Mather, Health & Performance coaching) — live ordering at
// expresspathology.com.au/resultsguy. Clients pay by card at checkout. The panel is the
// "Complete Body Checkup" Dan sent on 9 Dec 2026, minus the tests he removed (urine analysis,
// CA125, CA15.3, RA factor, lipase, amylase, CK-MB, HIV 1 and 2). Priced by Joel: $500,
// plus $75 for an at-home nurse visit.
// `lines` are what the lab is asked for on the request form. `maleOnly` lines are left off
// the form for female patients.
export const RESULTSGUY = {
  clinic: 'The Results Guy',
  partner: 'RESULTSGUY',
  homeFee: 75,
  panels: {
    complete: {
      n: 'Complete Panel', p: 500, fasting: true,
      lines: [
        'Full Blood Count (FBC) with differential',
        'Lipid studies incl. VLDL, non-HDL',
        'Iron studies incl. ferritin',
        'EUC incl. bicarbonate',
        'Uric acid',
        'Calcium, magnesium, phosphate',
        'Ionised calcium',
        'Urine albumin/creatinine ratio',
        'Liver function tests (LFT)',
        'CRP',
        'ESR',
        'Fasting glucose',
        'HbA1c',
        'Fasting insulin',
        'TSH, free T4 and free T3',
        'Total T3 and total T4',
        'Thyroid antibodies (TPO, Tg)',
        'Testosterone (total)',
        'SHBG',
        'Oestradiol',
        'Progesterone',
        'DHEA-S',
        'FSH and LH',
        'Prolactin',
        'Vitamin D',
        'Vitamin B12',
        'Creatine kinase (CK)',
        'Lipoprotein (a)',
        'Apolipoprotein A1 and B',
        'Homocysteine',
        'Zinc',
        'Faecal analysis (stool sample)'
      ],
      maleOnly: ['PSA (total and free)']
    }
  }
};

export const linesFor = (panel, sex) => panel.lines.concat(sex === 'Male' ? panel.maleOnly || [] : []);
