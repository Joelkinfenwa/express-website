// Laboratory request-form lines for each product in the strategy preview range.
// These are what the lab is asked to run. Line names match the existing request forms.
// "Biochemistry" = liver function, kidney function and general biochemistry (Joel, 29 Dec 2026).
// "Thyroid" inside a panel = TSH, T3 and T4, as on the existing panels (to be confirmed).
const BIO = ['Liver Function', 'Kidney Function', 'General Biochemistry'];
const H = ['Free & Total Testosterone', 'Oestradiol (E2)', 'SHBG', 'LH & FSH', 'Prolactin', 'Progesterone', 'DHEAS', 'Cortisol'];
const THY = 'Thyroid - TSH, T3 & T4';
const GEN = ['Full Blood Count', 'Liver Function', 'Kidney Function', 'Electrolytes', 'Glucose', 'Lipid Profile', 'CRP'];
const ADV = [...GEN, 'Iron Studies', THY, 'HbA1c', 'Vitamin D'];
const COM = [...ADV, 'Vitamin B12', ...H];
const CG = 'Chlamydia & Gonorrhoea PCR Urine';
export const SPORTS_FROM = 'ultimate-performance-screen';
export const LINES = {
  'general-health-check': GEN,
  'advanced-health-check': ADV,
  'complete-health-check': COM,
  'complete-health-check-plus': [...COM, 'Apo B', 'Lipoprotein (a)'],
  'testosterone-test': ['Free & Total Testosterone', 'SHBG'],
  'male-hormone-test': [...H, 'Full Blood Count', ...BIO, 'PSA'],
  'mens-health-check': ['Full Blood Count', ...BIO, 'PSA', 'HbA1c', 'Total Testosterone'],
  'psa-test': ['PSA'],
  'female-hormone-test': [...H, THY, 'Iron Studies', 'Full Blood Count'],
  'menopause-test': [...H, THY, 'Iron Studies', 'HbA1c', 'Lipid Profile'],
  'womens-health-check': ['Full Blood Count', ...BIO, 'Iron Studies', THY, 'Vitamin D', 'Vitamin B12'],
  'thyroid-test': ['TSH, T3 & T4'],
  'iron-test': ['Iron Studies', 'Full Blood Count'],
  'tiredness-test': ['Full Blood Count', ...BIO, 'Iron Studies', THY, 'Vitamin B12', 'Vitamin D', 'HbA1c'],
  'vitamin-test': ['Vitamin D', 'Vitamin B12', 'Iron Studies'],
  'blood-sugar-test': [...BIO, 'HbA1c', 'Fasting Insulin'],
  'metabolism-test': [...BIO, 'HbA1c', 'Fasting Insulin', THY, 'Cortisol'],
  'heart-health-test': ['Lipid Profile', 'HbA1c', 'CRP', 'Apo B', 'Lipoprotein (a)'],
  'sti-test-entry': [CG],
  'sti-test-standard': [CG, 'Syphilis Serology', 'HIV', 'Hepatitis B antigen', 'Hepatitis C antibody'],
  'sti-test-complete': [CG, 'Syphilis Serology', 'HIV', 'Hepatitis B antigen', 'Hepatitis C antibody', 'Herpes Simplex Serology', 'Trichomonas Vaginalis']
};
export const EXTRAS = { nutrients: { title: 'Iron, vitamin B12 and vitamin D add-on', price: 129, lines: ['Iron Studies', 'Vitamin B12', 'Vitamin D'] } };
