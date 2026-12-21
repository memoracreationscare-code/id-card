/* Information pages, template catalogue and the public verification page */
const SITE_URL = 'https://memoracreationscare-code.github.io/id-card/';
let site = { announcement: '', contactEmail: '', proPrice: '', businessPrice: '' };

/* more templates, grouped by category; they reuse the built-in decorations */
const CATEGORY = { school:'Education', college:'Education', student:'Education', teacher:'Education', employee:'Business', company:'Business', staff:'Business', visitor:'Events', hospital:'Medical', custom:'Other' };
TEMPLATES.forEach(t => t.category = CATEGORY[t.id]);
[['university','University ID Card','Education','UNIVERSITY','frame','landscape','#1e3a5f','#b08d57'],
 ['library','Library Card','Education','LIBRARY MEMBER','band','landscape','#3f2d20','#d4a373'],
 ['coaching','Coaching Institute ID Card','Education','COACHING','wave','portrait','#0e7490','#f59e0b'],
 ['corporate','Corporate ID Card','Business','CORPORATE','side','portrait','#1f2937','#eab308'],
 ['office','Office ID Card','Business','OFFICE','split','landscape','#334155','#38bdf8'],
 ['contractor','Contractor ID Card','Business','CONTRACTOR','stripes','portrait','#9a3412','#fbbf24'],
 ['medical','Medical Staff ID','Medical','MEDICAL','cross','landscape','#0f766e','#ef4444'],
 ['healthcare','Healthcare Worker ID','Medical','HEALTHCARE','arc','portrait','#155e75','#2dd4bf'],
 ['event','Event Pass','Events','EVENT PASS','diagonal','portrait','#581c87','#f472b6'],
 ['conference','Conference Badge','Events','DELEGATE','dots','portrait','#1d4ed8','#06b6d4'],
 ['exhibition','Exhibition Pass','Events','EXHIBITOR','wave','landscape','#831843','#fb923c'],
 ['volunteer','Volunteer ID','Events','VOLUNTEER','arc','portrait','#166534','#facc15'],
 ['membership','Membership Card','Other','MEMBER','diagonal','landscape','#18181b','#d4af37'],
 ['club','Club ID Card','Other','CLUB MEMBER','dots','landscape','#9d174d','#8b5cf6'],
 ['sports','Sports ID Card','Other','PLAYER','diagonal','portrait','#14532d','#f97316'],
 ['general','General Organization ID Card','Other','MEMBER ID','band','portrait','#374151','#14b8a6']
].forEach(([id,name,category,title,style,orientation,primary,accent]) => TEMPLATES.push({ id,name,category,title,style,orientation,primary,accent,bg:'#ffffff',font:'Segoe UI' }));
[['hosp1','Hospital ID - Classic','STAFF','med1','portrait','#0b4f8a','#dc2626'],
 ['hosp2','Hospital ID - Modern','MEDICAL STAFF','med2','portrait','#0f766e','#0891b2'],
 ['hosp3','Hospital ID - Clean White','STAFF ID','med3','portrait','#1d4ed8','#dc2626'],
 ['hosp4','Doctor ID Card','DOCTOR','med2','landscape','#1e3a8a','#0369a1'],
 ['hosp5','Nurse ID Card','NURSING STAFF','med3','portrait','#be185d','#7c3aed'],
 ['hosp6','Hospital ID - Landscape','HOSPITAL STAFF','med1','landscape','#065f46','#b91c1c']
].forEach(([id,name,title,style,orientation,primary,accent]) => TEMPLATES.push({ id,name,category:'Medical',title,style,orientation,primary,accent,bg:'#ffffff',font:'Segoe UI' }));
/* a single-sided version of every model */
TEMPLATES.slice().forEach((t, i) => TEMPLATES.push({ ...t, id: t.id + '-one', name: t.name + ' (One Side)', style: 'one' + (i % 3 + 1), bg: '#ffffff' }));
const BUILTIN_COUNT = TEMPLATES.length, STYLES = ['one1','one2','one3','arc','band','wave','side','diagonal','split','frame','stripes','cross','dots','med1','med2','med3'];

/* templates added by the admin (values are checked before use) */
function applyAdminTemplates(list) {
  TEMPLATES.length = BUILTIN_COUNT;
  const hex = v => /^#[0-9a-f]{6}$/i.test(v);
  for (const t of list || []) if (/^a[a-z0-9]+$/.test(t.id) && STYLES.includes(t.style) && ['portrait','landscape'].includes(t.orientation) && hex(t.primary) && hex(t.accent))
    TEMPLATES.push({ ...t, name: String(t.name).slice(0, 40), title: String(t.title).slice(0, 30), category: 'Other', bg: '#ffffff', font: 'Segoe UI' });
}

const faqs = [
  ['Kya ye free hai?', 'Haan. Abhi koi payment nahi li jati.'],
  ['Mera data kahan save hota hai?', 'Login ke bina sirf isi browser mein. Login karne par aapke account mein Google Firebase par.'],
  ['Card sahi size mein print kaise ho?', 'PDF download karein aur print dialog mein scale 100% ya Actual size rakhein.'],
  ['Excel se cards kaise banayein?', 'Bulk Generator mein Sample CSV download karein, apna data bharein, upload karke columns map karein.'],
  ['QR verification kya hai?', 'Editor mein chalu karne par QR ek public page kholta hai jisme card ka naam, organization, designation, ID aur validity dikhti hai. Sirf QR pehchan ka saboot nahi hai, vyakti ko bhi milaayein.']
];
const faqHtml = () => faqs.map(([q, a]) => `<details class="panel"><summary>${q}</summary><div><p>${a}</p></div></details>`).join('');
const prose = (title, sub, html) => m => { m.innerHTML = head(title, sub) + `<div class="panel prose">${html}</div>`; };
const contactLine = () => site.contactEmail ? `<p>Email: <b>${esc(site.contactEmail)}</b></p>` : '<p>Contact email abhi set nahi hua hai.</p>';
const INFO = {
  features: prose('Features', 'ID Card Studio mein kya-kya hai', '<ul><li>Front aur back editor, drag, resize, rotate, undo aur autosave</li><li>Excel/CSV se ek saath 500 cards</li><li>PDF, A4 sheet, PNG aur JPG (600 DPI)</li><li>QR, barcode aur optional online verification</li><li>Email ya Google login aur online save</li></ul>'),
  pricing: m => { const plan = (name, price, items) => `<div class="panel"><h3>${name}</h3><p><b>${esc(price)}</b></p><ul>${items.map(i => `<li>${i}</li>`).join('')}</ul></div>`;
    m.innerHTML = head('Pricing', 'Abhi sabhi features free hain. Paid plans chalu nahi hain.') + `<div class="cols">${plan('Free', 'Free', ['Sabhi templates','PDF, PNG, JPG','Bulk generation'])}${plan('Pro', site.proPrice || 'Jald', ['Premium designs (yojna)','Zyada projects (yojna)'])}${plan('Business', site.businessPrice || 'Jald', ['Team features (yojna)','Zyada limits (yojna)'])}</div>`; },
  about: prose('About Us', 'Is website ke baare mein', '<p>ID Card Studio school, college, company, event aur membership ke ID card banane ka tool hai.</p><p>Sarkari ya official pehchan-patra, ya kisi sanstha ki nakal banana mana hai.</p>'),
  contact: m => { m.innerHTML = head('Contact Us', 'Sawal ya shikayat ke liye') + `<div class="panel prose">${contactLine()}</div>`; },
  help: m => { m.innerHTML = head('Help Center', 'Shuru karne ke steps') + `<div class="panel prose"><ol><li>Settings mein organization naam, logo aur signature daalein.</li><li>Templates se design chunein.</li><li>Editor mein details bharein, items ko khiska kar sajayein.</li><li>Save karein, phir PDF ya PNG download karein.</li></ol></div>` + faqHtml(); },
  faq: m => { m.innerHTML = head('FAQ', 'Aam sawal') + faqHtml(); },
  privacy: m => { m.innerHTML = head('Privacy Policy', 'Aapka data kaise rakha jata hai') + `<div class="panel prose">
    <p><b>Kya rakha jata hai:</b> aapka email, aapke banaye cards (naam, photo aur bhari gayi details), settings, aur card aur download ki ginti.</p>
    <p><b>Kahan:</b> login ke bina aapke browser mein; login par Google Firebase mein. Cards sirf aapke account se padhe ja sakte hain. Project chalane wale ke paas Firebase console se database ka access rehta hai.</p>
    <p><b>Public:</b> sirf wo card jiski online verification aap chalu karein, aur sirf naam, organization, designation, ID number aur validity.</p>
    <p><b>Delete:</b> Account page se apna account aur data hata sakte hain.</p>
    <p><b>Bahari sevayein:</b> Google Firebase (login aur database), GitHub Pages (hosting), Google Fonts.</p>
    <p>Kisi aur ka data daalne se pehle uski ijazat lein; bachchon ke liye school ya abhibhavak ki.</p>${contactLine()}</div>`; },
  terms: prose('Terms and Conditions', 'Istemal ki sharten', '<ul><li>Sirf wahi cards banayein jinhe jari karne ka aapko adhikar hai.</li><li>Sarkari ID, police ya kisi sanstha ki nakal banana mana hai.</li><li>Daali gayi jaankari ki zimmedari aapki hai.</li><li>Galat istemal par account band kiya ja sakta hai.</li><li>Service "jaisi hai" di jati hai; zaroori data ka backup rakhein.</li></ul>')
};
const FOOTER = ['features','pricing','about','contact','help','faq','privacy','terms'];
