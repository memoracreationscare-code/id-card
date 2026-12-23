const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(t._t); t._t = setTimeout(() => t.className = '', 3500); }

/* storage: IndexedDB, falling back to memory if the browser blocks it */
const mem = {}; let idb = null;
const openDB = () => new Promise(res => { try { const r = indexedDB.open('idcard-studio', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
const get = k => new Promise(res => { if (!idb) return res(mem[k]); const r = idb.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
const put = (k, v) => new Promise((res, rej) => { if (!idb) { mem[k] = v; return res(); } const tx = idb.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });

let cards = [], history_ = [], settings = { theme: 'light', verifyUrl: '', qrColor: '#000000', org: '', logo: '', signature: '' };
let user = null, cloudState = 'loading';
const SHARED = ['org', 'orgaddress', 'orgphone', 'logo', 'signature', 'verifyUrl', 'qrColor'];
const validCard = c => c && /^c[a-z0-9]+$/.test(c.id) && c.data && c.images && c.enabled && c.style && c.layout;
const pick = o => Object.fromEntries(SHARED.filter(k => typeof o[k] === 'string').map(k => [k, o[k]]));
const DEFAULTS = { theme: 'light', orgaddress: '', orgphone: '', verifyUrl: '', qrColor: '#000000', org: '', logo: '', signature: '' };

/* Images are shrunk before upload: one Firestore document can hold about 1 MB */
async function shrink(src, max, type) {
  const img = await loadImg(src); if (!img) return src;
  const q = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.round(img.width * q); cv.height = Math.round(img.height * q); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL(type, .85);
}
async function slimImage(src, key) {
  const photo = key === 'photo'; let max = photo ? 600 : 400, out = src;
  while (out && out.length > 220000 && max >= 100) { out = await shrink(src, max, photo ? 'image/jpeg' : 'image/png'); max = Math.round(max * .75); }
  return out;
}
async function cloudSave(card) {
  const copy = JSON.parse(JSON.stringify(card));
  for (const k of Object.keys(copy.images)) copy.images[k] = await slimImage(copy.images[k], k);
  for (const e of copy.extras || []) if (e.type === 'image') e.src = await slimImage(e.src, 'logo');
  const json = JSON.stringify(copy);
  if (new Blob([json]).size > 950000) throw new Error('Card bahut bada hai, chhoti photo ya logo lagayein');
  await Cloud.saveCard(copy, json); return copy;
}
const fail = e => new Error(Cloud.message(e));
/* One place for saving: account (Firestore) when logged in, this browser otherwise */
async function saveCards(list, progress) {
  if (!user) { const ids = new Set(list.map(c => c.id)); const next = [...list, ...cards.filter(c => !ids.has(c.id))]; await put('cards', next); cards = next; return; }
  for (let i = 0; i < list.length; i++) {
    let saved; try { saved = await cloudSave(list[i]); } catch (e) { throw new Error((list.length > 1 ? `${i} card save hue, baaki nahi: ` : "") + Cloud.message(e)); }
    cards = [saved, ...cards.filter(c => c.id !== saved.id)]; progress?.(i + 1);
    if (saved.vid) await Cloud.putRecord(saved.vid, await recordFor(saved, saved.verifyStatus)).catch(e => toast('Verification record update nahi hua: ' + Cloud.message(e), true));
  }
  Cloud.profile({ cards: cards.length }).catch(e => console.warn(e));
}
async function removeCard(id) {
  if (auto && auto.card.id === id) { clearTimeout(auto.timer); auto = null; }
  await saving;
  const gone = cards.find(c => c.id === id);
  if (user) { if (gone?.vid) await Cloud.dropRecord(gone.vid).catch(e => { throw fail(e); }); await Cloud.removeCard(id).catch(e => { throw fail(e); }); }
  const next = cards.filter(c => c.id !== id); if (!user) await put('cards', next); cards = next;
}
async function saveSettings() {
  if (!user) return put('settings', settings);
  await put('theme', settings.theme);
  const shared = pick(settings); shared.logo = await slimImage(shared.logo, 'logo'); shared.signature = await slimImage(shared.signature, 'signature');
  await Cloud.saveSettings(shared).catch(e => { throw fail(e); });
}
const historyKey = () => user ? 'history:' + user.uid : 'history';
async function loadData() {
  const local = (await get('settings')) || {}, theme = (await get('theme')) || local.theme || 'light';
  history_ = (await get(historyKey())) || [];
  if (!user) { cards = (await get('cards')) || []; settings = { ...DEFAULTS, ...local, theme }; }
  else {
    cards = []; settings = { ...DEFAULTS, theme };
    try { cards = (await Cloud.loadCards()).filter(validCard); settings = { ...settings, ...pick(await Cloud.loadSettings()) }; }
    catch (e) { console.error(e); toast(Cloud.message(e), true); }
  }
  baseCard = (await get(baseKey())) || null;
  document.documentElement.dataset.theme = settings.theme;
}
async function onUser(u) {
  const changed = (u?.uid || null) !== (user?.uid || null);
  user = u; cloudState = 'ready';
  if (changed) { cur = null; bulk = null; selected = null; cards = []; history_ = []; $('main').innerHTML = '<p class="sub">Data load ho raha hai…</p>'; await loadData(); isAdmin = false; go(view === 'edit' ? 'home' : view);
    if (user) {
      Cloud.profile({ email: user.email || '', lastSeen: Date.now(), cards: cards.length }).catch(e => console.warn(e));
      Cloud.isAdmin().then(a => { isAdmin = a; if (a && view !== 'edit') go(view); }).catch(e => console.warn(e));
    }
  }
  else if (view === 'account') go('account');
}

function accountView(m) {
  if (cloudState !== 'ready') { m.innerHTML = `<div class="center"><h1>Account</h1></div><div class="panel center">${cloudState === 'loading' ? 'Login service load ho rahi hai…' : 'Login abhi uplabdh nahi hai (internet ya preview ki wajah se). Cards is browser mein save honge.'}</div>`; return; }
  if (!user) {
    m.innerHTML = `<form class="panel center" id="auth"><h1>Login / Signup</h1><p class="sub">Login karne par cards online save honge aur kisi bhi device par milenge.</p><div class="field"><label>Email</label><input type="email" id="em" required autocomplete="email"></div>
    <div class="field"><label>Password</label><input type="password" id="pw" minlength="6" autocomplete="current-password"></div>
    <div class="row"><button class="btn p" value="in">Login</button><button class="btn" value="up">Naya account</button><button class="btn" value="reset">Password bhool gaye?</button></div><div class="row" style="margin-top:10px"><button type="button" class="btn" id="google">Google se login</button></div><p class="hint">Account banane ka matlab hai aap Terms aur Privacy Policy se sehmat hain.</p></form>`;
    $('#google').onclick = e => busy(e.target, () => Cloud.google().catch(x => { throw fail(x); }));
    $('#auth').onsubmit = e => {
      e.preventDefault(); const kind = e.submitter?.value || 'in', email = $('#em').value.trim(), pass = $('#pw').value;
      if (!email) return toast('Email likhein', true);
      if (kind !== 'reset' && pass.length < 6) return toast('Password kam se kam 6 characters ka', true);
      busy(e.submitter || $('#auth button'), async () => {
        try {
          if (kind === 'reset') { await Cloud.reset(email); toast('Agar account hai to reset link email par aa jayega (spam bhi dekhein)'); }
          else { await (kind === 'up' ? Cloud.signUp : Cloud.logIn)(email, pass); if (kind === 'up') await Cloud.sendVerification().catch(() => {}); toast(kind === 'up' ? 'Account ban gaya' : 'Login ho gaya'); }
        } catch (x) { throw fail(x); }
      });
    };
    return;
  }
  m.innerHTML = `<div class="panel center"><h1>Account</h1><p><b>${esc(user.email)}</b><br><span class="hint">${cards.length} cards account mein save hain.</span></p>
  <div class="row"><button class="btn" id="move" hidden></button><button class="btn" id="reload">Dobara load karein</button><button class="btn d" id="out">Logout</button></div></div>`;
  get('cards').then(local => {
    const b = $('#move'); if (!b || !local?.length) return;
    b.hidden = false; b.textContent = `Is browser ke ${local.length} cards account mein laayein`;
    b.onclick = () => busy(b, async () => {
      if (!await ask(`${local.length} cards ${user.email} ke account mein jayenge aur is browser ki local list se hat jayenge. Jaari rakhein?`)) return;
      await saveCards(local.filter(validCard)); await put('cards', []); toast('Cards account mein aa gaye'); go('account');
    });
  });
  $('#reload').onclick = e => busy(e.target, async () => { await loadData(); go('account'); });
  $('#out').onclick = e => busy(e.target, () => Cloud.logOut());
  accountExtras(m);
}

let cur, side = 'front', selected = null, view = 'home', bulk = null;

const ask = text => new Promise(res => { const d = $('#confirm'); $('p', d).textContent = text; d.returnValue = ''; d.onclose = () => res(d.returnValue === 'ok'); d.showModal(); });

let baseCard = null;
const baseKey = () => user ? 'base:' + user.uid : 'base';
function fresh(tid) { const c = newCard(tid); const b = baseCard;
  if (b && (!tid || tid === b.template)) { const j = x => JSON.parse(JSON.stringify(x)); c.style = { ...c.style, ...j(b.style) }; c.layout = j(b.layout); c.props = j(b.props); c.extras = j(b.extras); c.enabled = { ...c.enabled, ...b.enabled }; for (const k in b.images) if (k !== 'photo') c.images[k] = b.images[k]; for (const k of ['org','orgaddress','orgphone','designation','department']) if (b.data[k]) c.data[k] = b.data[k]; } c.data.org = settings.org; c.data.orgaddress = settings.orgaddress || ''; c.data.orgphone = settings.orgphone || ''; if (settings.logo) c.images.logo = settings.logo; if (settings.signature) c.images.signature = settings.signature; c.data.idno = 'ID-' + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 90000) + 10000); return c; }
const art = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')); return cv.toDataURL(); };
let ART;
const sampleArt = () => ART || (ART = {
  photo: art(230, 278, g => { const gr = g.createLinearGradient(0, 0, 0, 278); gr.addColorStop(0, '#c7d2fe'); gr.addColorStop(1, '#e0e7ff'); g.fillStyle = gr; g.fillRect(0, 0, 230, 278);
    g.fillStyle = '#475569'; g.beginPath(); g.arc(115, 112, 52, 0, 7); g.fill(); g.beginPath(); g.ellipse(115, 278, 98, 96, 0, Math.PI, 0); g.fill(); }),
  logo: art(120, 120, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(60, 60, 58, 0, 7); g.fill(); g.fillStyle = '#f59e0b'; g.beginPath(); g.arc(60, 70, 24, Math.PI, 0); g.fill();
    g.strokeStyle = '#1e3a8a'; g.lineWidth = 6; g.beginPath(); g.moveTo(22, 72); g.lineTo(98, 72); g.moveTo(34, 86); g.lineTo(86, 86); g.stroke(); }) });
const sample = tid => { const c = newCard(tid); c.images = { ...sampleArt() }; c.data = { org: 'Sunrise Institute', name: 'Aarav Sharma', designation: 'Class X - A', idno: 'ID-2026-10234', department: 'Science', dob: '2010-04-12', blood: 'B+', phone: '98765 43210', expiry: '2027-03-31', father: 'R. Sharma', address: '12 Park Road, Sample City' }; if (/^hosp\d/.test(tid)) Object.assign(c.data, { org: 'City Care Hospital', orgaddress: '24 Station Road, Sample City - 110001', orgphone: '98765 00000', name: tid.startsWith('hosp5') ? 'Anita Thomas' : 'Dr. Priya Verma', designation: tid.startsWith('hosp5') ? 'Staff Nurse' : 'Senior Physician', department: 'General Medicine', idno: 'CCH-1042' }); return c; };

/* ---------- downloads ---------- */
async function save(blob, name) {
  const host = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
  if (host) await host.save({ filename: name, data: blob });
  else if (window.claude) throw new Error('Is view mein download band hai; HTML file download karke kholein');
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
}
const rawBlob = (cv, type) => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('Image nahi ban payi')), type, .96));
const blobOf = async (cv, type) => setDpi(await rawBlob(cv, type), 600);
const crc32 = bytes => { let c = ~0; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
async function setDpi(blob, dpi) {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === 'image/png') { // pHYs chunk right after IHDR
    const chunk = new Uint8Array(21), v = new DataView(chunk.buffer), ppm = Math.round(dpi / .0254);
    v.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); chunk[16] = 1; v.setUint32(17, crc32(chunk.subarray(4, 17)));
    return new Blob([b.subarray(0, 33), chunk, b.subarray(33)], { type: blob.type });
  }
  if (b[6] === 74 && b[7] === 70) { b[13] = 1; b[14] = b[16] = dpi >> 8; b[15] = b[17] = dpi & 255; } // JFIF density
  return new Blob([b], { type: blob.type });
}
const fileName = c => (c.data.name || 'id-card').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') + '-' + (c.data.idno || c.id).replace(/[^\w-]+/g, '-');
const PT = 72 / 25.4;
const sideImg = async (c, s) => render(document.createElement('canvas'), c, s, 2, settings); // 600 DPI
async function makePdf(list, sheet, progress) {
  const pdf = await PDFLib.PDFDocument.create();
  const add = async (c, s) => pdf.embedPng(await (await blobOf(await sideImg(c, s), 'image/png')).arrayBuffer());
  const mm = c => c.style.orientation === 'portrait' ? [53.98 * PT, 85.6 * PT] : [85.6 * PT, 53.98 * PT];
  if (!sheet) {
    for (let i = 0; i < list.length; i++) { for (const s of sidesOf(list[i])) { const [w, h] = mm(list[i]); pdf.addPage([w, h]).drawImage(await add(list[i], s), { x: 0, y: 0, width: w, height: h }); } progress?.(i + 1); await new Promise(r => setTimeout(r)); }
  } else { // A4: fronts page then mirrored backs page, for duplex printing
    const AW = 210 * PT, AH = 297 * PT, [w, h] = mm(list[0]), gap = 4 * PT;
    const cols = Math.floor((AW - 2 * gap) / (w + gap)), rows = Math.floor((AH - 2 * gap) / (h + gap)), per = cols * rows;
    const x0 = (AW - cols * w - (cols - 1) * gap) / 2, y0 = (AH - rows * h - (rows - 1) * gap) / 2;
    for (let p = 0; p < list.length; p += per) {
      for (const s of list.slice(p, p + per).some(c => !isSingle(c)) ? ['front', 'back'] : ['front']) {
        const page = pdf.addPage([AW, AH]);
        for (let i = 0; i < per && p + i < list.length; i++) {
          let col = i % cols; if (s === 'back') col = cols - 1 - col;
          const x = x0 + col * (w + gap), y = AH - y0 - h - Math.floor(i / cols) * (h + gap);
          page.drawImage(await add(list[p + i], s), { x, y, width: w, height: h });
          page.drawRectangle({ x, y, width: w, height: h, borderWidth: .3, borderColor: PDFLib.rgb(.6, .6, .6) });
        }
      }
      progress?.(Math.min(p + per, list.length));
    }
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}
async function log(what, count) { history_.unshift({ what, count, at: new Date().toLocaleString('en-IN') }); history_ = history_.slice(0, 100); await put(historyKey(), history_);
  if (user) Cloud.profile({ downloads: history_.reduce((a, h) => a + h.count, 0), lastSeen: Date.now() }).catch(e => console.warn(e)); }
async function busy(btn, fn) { btn.disabled = true; try { await fn(); } catch (e) { console.error(e); toast(e.code === 'declined' ? 'Download cancel hua' : 'Error: ' + e.message, true); } finally { btn.disabled = false; } }

async function exportCard(c, type) {
  if (!String(c.data.name || '').trim()) return toast('Pehle Full Name likhein', true);
  if (type === 'pdf' || type === 'a4') await save(await makePdf([c], type === 'a4'), fileName(c) + '.pdf');
  else {
    const zip = new JSZip(), mime = type === 'png' ? 'image/png' : 'image/jpeg';
    for (const s of sidesOf(c)) zip.file(`${fileName(c)}-${s}.${type}`, await blobOf(await sideImg(c, s), mime));
    if (window.claude) await save(await zip.generateAsync({ type: 'blob' }), fileName(c) + '-' + type + '.zip');
    else { const s = isSingle(c) ? 'front' : side; await save(await blobOf(await sideImg(c, s), mime), `${fileName(c)}-${s}.${type}`); }
  }
  await log(type.toUpperCase() + ' - ' + c.data.name, 1); toast('Download shuru ho gaya');
}
async function printCard(c) {
  if (window.claude) return toast('Online preview mein print band hai: PDF download karke print karein', true);
  const area = $('#printArea'); area.innerHTML = '';
  for (const s of sidesOf(c)) { const i = new Image(); i.src = (await sideImg(c, s)).toDataURL(); i.style.width = c.style.orientation === 'portrait' ? '53.98mm' : '85.6mm'; area.append(i); await i.decode(); }
  window.print();
}

/* ---------- images ---------- */
async function readImage(file, max = 1000) {
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) throw new Error('Sirf PNG, JPG ya WEBP image chalegi');
  if (file.size > 10 * 1024 * 1024) throw new Error('Image 10 MB se choti honi chahiye');
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('File padhi nahi gayi')); r.readAsDataURL(file); });
  const img = await loadImg(url); imgCache.delete(url);
  if (!img) throw new Error('Image khul nahi rahi');
  const q = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.round(img.width * q); cv.height = Math.round(img.height * q); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return /jpe?g$/i.test(file.type) ? cv.toDataURL('image/jpeg', .92) : cv.toDataURL('image/png');
}

/* ---------- views ---------- */
const PATHS = {
  home:'M3 11l9-8 9 8M5 10v10h14V10', new:'M12 5v14M5 12h14', templates:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  bulk:'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', mine:'M3 5h18v14H3zM7 10h4v4H7zM14 10h4M14 14h4', history:'M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4',
  settings:'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6', account:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  down:'M12 3v12M7 11l5 5 5-5M4 21h16', qr:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2', shield:'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4' };
const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;
const NAV = [['home','Dashboard'],['new','Create New ID Card'],['mine','My ID Cards'],['templates','Templates'],['bulk','Bulk Generator'],['history','Download History'],['settings','Settings'],['account','Account / Login']];
function go(v) {
  flushSave(); view = v; if (v === 'new') { cur = fresh(baseCard ? baseCard.template : cur?.template); view = 'edit'; side = 'front'; selected = null; }
  const on = k => k === view || (view === 'edit' && k === 'new') ? 'on' : '';
  const btn = k => `<button data-go="${k}" class="${on(k)}">${icon(k)}<span>${NAV.find(n => n[0] === k)[1]}</span></button>`;
  $('nav').innerHTML = `<div class="brand"><span>${icon('mine')}</span>ID Card Studio</div>` + btn('home') + '<small>Banayein</small>' + ['new','templates','bulk'].map(btn).join('')
    + '<small>Mera data</small>' + ['mine','history'].map(btn).join('')
    + `<div class="acct">${isAdmin ? `<button data-go="admin" class="${on('admin')}">${icon('shield')}<span>Admin</span></button>` : ''}${btn('settings')}<button data-go="account" class="${on('account')}" title="${esc(user?.email || '')}">${icon('account')}<span>${user ? esc(user.email) : 'Login / Signup'}</span></button></div>`;
  $('main').innerHTML = ''; VIEWS[view]($('main'));
  const titles = { features:'Features', pricing:'Pricing', about:'About Us', contact:'Contact Us', help:'Help Center', faq:'FAQ', privacy:'Privacy Policy', terms:'Terms' };
  if (site.announcement && view !== 'admin') $('main').insertAdjacentHTML('afterbegin', `<div class="panel announce">${esc(site.announcement)}</div>`);
  $('main').insertAdjacentHTML('beforeend', `<footer class="links">${FOOTER.map(k => `<button data-go="${k}">${titles[k]}</button>`).join('')}</footer>`); window.scrollTo(0, 0);
}
function thumbs(el, list) { list.forEach(c => { const cv = el.querySelector(`canvas[data-t="${c.id}"]`); if (cv) render(cv, c, 'front', .5, settings); }); }
function templateGrid(el, only = TEMPLATES) {
  const list = only.map(t => sample(t.id));
  el.insertAdjacentHTML('beforeend', `<div class="grid">${list.map(c => `<button class="tile" data-use="${c.template}"><canvas data-t="${c.id}"></canvas><b>${esc(tpl(c.template).name)}</b><div class="hint">${tpl(c.template).category} · ${c.style.orientation} · ${isSingle(c) ? 'one side' : 'front + back'}</div></button>`).join('')}</div>`);
  thumbs(el, list);
}
const head = (title, sub, extra = '') => `<div class="head"><div class="title"><span class="badge">${icon(view === 'edit' ? 'new' : PATHS[view] ? view : 'shield')}</span><div><h1>${title}</h1><p class="sub">${sub}</p></div></div>${extra}</div>`;
const cardTile = c => `<div class="tile"><canvas data-t="${c.id}"></canvas><b>${esc(c.data.name)}</b><div class="hint">${esc(tpl(c.template).name)} · ${esc(c.data.idno)}</div><div class="row"><button class="btn" data-edit="${c.id}">Edit</button><button class="btn" data-dup="${c.id}" title="Isi layout se naya card">Duplicate</button><button class="btn" data-pdf="${c.id}">PDF</button><button class="btn d" data-del="${c.id}">Delete</button></div></div>`;
const VIEWS = {
  ...INFO,
  admin: adminView,
  home(m) {
    const recent = cards.slice(0, 4), shows = [sample('school'), sample('company')], picks = ['student','teacher','hosp1','company'].map(sample);
    shows.forEach((c, i) => c.id = 'fan' + i);
    const stat = (k, g, v, label) => `<div class="panel"><span class="badge ${g}">${icon(k)}</span><div><b>${v}</b><span class="hint">${label}</span></div></div>`;
    const feature = (k, g, t, d, to) => `<button class="tile feature" data-go="${to}"><span class="badge ${g}">${icon(k)}</span><span><h3>${t}</h3><span class="hint">${d}</span></span></button>`;
    m.innerHTML = `<div class="hero"><div><span class="pill">10 templates · Front aur back · 600 DPI</span><h1>Professional ID cards,<br>minute bhar mein</h1><p>School, college, company ya hospital ke liye print-ready ID card banayein. Ek card ya Excel se ek saath sainkdon.</p><div class="row"><button class="btn p" data-go="new">+ Naya ID card</button><button class="btn" data-go="bulk">Excel se bulk banayein</button>${user ? '' : '<button class="btn" data-go="account">Login</button>'}</div></div>
    <div class="fan">${shows.map(c => `<canvas data-t="${c.id}"></canvas>`).join('')}</div></div>
    <div class="stats">${stat('mine','g1',cards.length,'Saved cards')}${stat('down','g2',history_.reduce((a, h) => a + h.count, 0),'Downloads')}${stat('templates','g3',TEMPLATES.length,'Templates')}${stat('shield','g4',user ? 'Online' : 'Local',user ? 'Account mein save' : 'Is browser mein save')}</div>
    ${recent.length ? `<h2>Haal ke cards</h2><div class="grid">${recent.map(cardTile).join('')}</div>` : ''}
    <div class="section"><h2>Popular templates</h2><button class="btn" data-go="templates">Sabhi dekhein</button></div>
    <div class="grid">${picks.map(c => `<button class="tile" data-use="${c.template}"><canvas data-t="${c.id}"></canvas><b>${tpl(c.template).name}</b><div class="hint">Click karke shuru karein</div></button>`).join('')}</div>
    <h2>Sab kuch ek jagah</h2><div class="grid">${feature('bulk','g1','Bulk generator','Excel ya CSV se ek saath 500 cards','bulk')}${feature('qr','g2','QR aur barcode','Har card par ID ke saath apne aap','new')}${feature('down','g3','Print-ready export','PDF, A4 sheet, PNG aur JPG','new')}${feature('settings','g4','Apni branding','Logo, naam aur signature ek baar set karein','settings')}</div>
    `;
    thumbs(m, [...shows, ...recent, ...picks]);
  },
  templates(m) {
    const cats = ['All', ...new Set(TEMPLATES.map(t => t.category))];
    m.innerHTML = head('ID Card Templates', `${TEMPLATES.length} designs. Kisi par click karke editor kholein.`) + `<div class="panel row"><input class="search" id="tq" placeholder="Template dhoondein" aria-label="Template dhoondein" style="width:240px"><select id="tc" style="width:170px">${cats.map(c => `<option>${c}</option>`).join('')}</select><select id="tsd" style="width:170px" aria-label="Side"><option value="">One side aur dono</option><option value="1">One side</option><option value="2">Front + Back</option></select><select id="ts" style="width:170px"><option value="">Popular pehle</option><option value="az">Naam A-Z</option></select></div><div id="tg"></div>`;
    const show = () => {
      const q = $('#tq').value.trim().toLowerCase(), c = $('#tc').value;
      const list = TEMPLATES.filter(t => (c === 'All' || t.category === c) && t.name.toLowerCase().includes(q) && (!$('#tsd').value || /^one\d$/.test(t.style) === ($('#tsd').value === '1')));
      if ($('#ts').value) list.sort((a, b) => a.name.localeCompare(b.name));
      $('#tg').innerHTML = list.length ? '' : '<div class="panel">Koi template nahi mila.</div>';
      if (list.length) templateGrid($('#tg'), list);
    };
    $('#tq').oninput = $('#tc').onchange = $('#ts').onchange = $('#tsd').onchange = show; show();
  },
  mine(m) {
    m.innerHTML = head('My ID Cards', user ? 'Aapke account mein online save cards.' : 'Ye cards sirf is browser mein hain. Online save ke liye login karein.', `<div class="row"><input class="search" id="q" placeholder="Naam ya ID number se dhoondein" aria-label="Cards dhoondein"><button class="btn p" data-go="new">+ Naya card</button></div>`) + '<div id="list"></div>';
    const show = () => {
      const q = $('#q').value.trim().toLowerCase(), list = cards.filter(c => `${c.data.name} ${c.data.idno}`.toLowerCase().includes(q));
      $('#list').innerHTML = list.length ? `<div class="grid">${list.map(cardTile).join('')}</div>` : `<div class="panel">${cards.length ? 'Koi card nahi mila.' : 'Abhi koi card save nahi hai.'}</div>`;
      thumbs($('#list'), list);
    };
    $('#q').oninput = show; show();
  },
  history(m) {
    m.innerHTML = head('Download History', 'Is browser ke pichhle 100 downloads.') + `<div class="panel">${history_.length ? `<table><tr><th>File</th><th>Cards</th><th>Time</th></tr>${history_.map(h => `<tr><td>${esc(h.what)}</td><td>${h.count}</td><td>${esc(h.at)}</td></tr>`).join('')}</table><p><button class="btn d" id="clearH">History saaf karein</button></p>` : 'Abhi tak koi download nahi.'}</div>`;
    const b = $('#clearH'); if (b) b.onclick = async () => { if (await ask('Poori history delete karein?')) { history_ = []; await put(historyKey(), history_); go('history'); } };
  },
  settings(m) {
    m.innerHTML = head('Settings', 'Ye values naye cards aur bulk cards par lagti hain.') + `<div class="cols">
    <div class="panel"><h3>Organization</h3><div class="field"><label>Organization Name</label><input id="sOrg" maxlength="60" value="${esc(settings.org)}"></div>
    <div class="field"><label>Hospital / Organization Address</label><textarea id="sAddr" maxlength="160" rows="2">${esc(settings.orgaddress)}</textarea></div>
    <div class="field"><label>Hospital / Organization Mobile No.</label><input type="tel" id="sPhone" maxlength="40" value="${esc(settings.orgphone)}"></div>
    <div class="field"><label>Default Logo ${settings.logo ? '(set hai)' : ''}</label><input type="file" id="sLogo" accept="image/*"></div>
    <div class="field"><label>Default Signature ${settings.signature ? '(set hai)' : ''}</label><input type="file" id="sSign" accept="image/*"></div></div>
    <div class="panel"><h3>QR Code</h3><div class="field"><label>Verification URL</label><input id="sUrl" maxlength="120" placeholder="https://aapkiwebsite.com/verify" value="${esc(settings.verifyUrl)}"><div class="hint">QR mein sirf ye URL aur ID number jata hai. Khali chhodne par sirf ID number. Verify page alag se banana hoga.</div></div>
    <div class="field"><label>QR color (gehra rang hi lagega)</label><input type="color" id="sQr" value="${esc(settings.qrColor)}"></div></div>
    <div class="panel"><h3>Look aur Backup</h3><div class="row"><button class="btn" id="theme">Light / Dark mode</button><button class="btn" id="backup">Backup download</button><label class="btn">Backup restore<input type="file" id="restore" accept=".json" hidden></label></div></div></div>`;
    const set = async (k, v) => { settings[k] = v; try { await saveSettings(); toast('Save ho gaya'); } catch (x) { toast(x.message, true); } };
    $('#sOrg').onchange = e => set('org', e.target.value.trim()); $('#sAddr').onchange = e => set('orgaddress', e.target.value.trim()); $('#sPhone').onchange = e => set('orgphone', e.target.value.trim()); $('#sUrl').onchange = e => { const v = e.target.value.trim(); if (v && !/^https?:\/\/\S+$/i.test(v)) return toast('URL http:// ya https:// se shuru hona chahiye', true); set('verifyUrl', v); };
    $('#sQr').onchange = e => set('qrColor', e.target.value);
    for (const [id, k] of [['#sLogo','logo'],['#sSign','signature']]) $(id).onchange = async e => { try { await set(k, await readImage(e.target.files[0], 600)); go('settings'); } catch (x) { toast(x.message, true); } };
    $('#theme').onclick = async () => { await set('theme', settings.theme === 'dark' ? 'light' : 'dark'); document.documentElement.dataset.theme = settings.theme; };
    $('#backup').onclick = e => busy(e.target, () => save(new Blob([JSON.stringify({ cards, settings })], { type: 'application/json' }), 'idcard-backup.json'));
    $('#restore').onchange = async e => { try {
      const j = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(j.cards)) throw 0;
      const ok = j.cards.filter(validCard);
      try { await saveCards(ok); toast(ok.length + ' cards restore ho gaye'); } catch (x) { toast(x.message, true); }
    } catch (x) { toast('Ye valid backup file nahi hai', true); } };
  },
  account: accountView,
  edit: editor,
  bulk: bulkView
};

/* ---------- autosave ---------- */
let auto = null, saving = Promise.resolve(), saveState = '';
const setState = t => { saveState = t; const el = $('#status'); if (el) el.textContent = t; };
function queueSave(card) {
  if (!String(card.data.name || '').trim()) return setState('Full Name likhte hi autosave chalu hoga');
  if (auto && auto.card.id !== card.id) flushSave();
  clearTimeout(auto?.timer); auto = { card, uid: user?.uid || null, timer: setTimeout(flushSave, 1500) }; setState('Badlav save hone baaki…');
}
function flushSave() {
  if (!auto) return saving;
  const job = auto; auto = null; clearTimeout(job.timer);
  if ((user?.uid || null) !== job.uid) return saving;
  const copy = JSON.parse(JSON.stringify(job.card));
  setState('Save ho raha hai…');
  return saving = saving.then(() => saveCards([copy])).then(() => setState(user ? 'Account mein save ho gaya ✓' : 'Is browser mein save ho gaya ✓'))
    .catch(e => { console.error(e); setState('Save nahi hua'); toast(e.message, true); });
}
window.addEventListener('beforeunload', e => { if (auto) { flushSave(); e.preventDefault(); e.returnValue = ''; } });

/* ---------- editor ---------- */
const openGroups = new Set();
let undoStack = [], redoStack = [], stackFor = null, keyHandler = null;
const snapshot = c => ({ template: c.template, data: { ...c.data }, images: { ...c.images }, enabled: { ...c.enabled }, style: { ...c.style, labels: { ...c.style.labels } },
  layout: { front: { ...c.layout.front }, back: { ...c.layout.back } }, props: JSON.parse(JSON.stringify(c.props)), extras: c.extras.map(e => ({ ...e })) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function editor(m) {
  const c = cur;
  c.props ||= { front: {}, back: {} }; c.extras ||= [];
  if (isSingle(c)) side = 'front';
  if (stackFor !== c) { stackFor = c; undoStack = [snapshot(c)]; redoStack = []; saveState = cards.some(x => x.id === c.id) ? 'Saved ✓' : 'Full Name likhte hi autosave chalu hoga'; }
  const input = ([k, label, type, opts]) => {
    let inner = '';
    if (type === 'image') inner = `<input type="file" accept="image/*" data-img="${k}">${c.images[k] ? `<button class="btn d" data-clear="${k}">Image hatayein</button>` : ''}`;
    else if (type === 'select') inner = `<select data-f="${k}">${opts.map(o => `<option ${c.data[k] === o ? 'selected' : ''} value="${o}">${o || 'Select'}</option>`).join('')}</select>`;
    else if (type === 'textarea') inner = `<textarea data-f="${k}" maxlength="160" rows="2">${esc(c.data[k])}</textarea>`;
    else if (type !== 'auto') inner = `<input type="${type}" data-f="${k}" maxlength="${k === 'idno' ? 30 : 60}" value="${esc(c.data[k])}">`;
    else inner = `<div class="hint">ID Number se apne aap banta hai (${k === 'qr' ? 'back' : 'front'} side)</div>`;
    return `<div class="field"><label title="Tick hatane par card se field chhup jayegi"><input type="checkbox" data-on="${k}" ${c.enabled[k] ? 'checked' : ''}>${label}${k === 'name' ? ' *' : ''}</label>${inner}</div>`;
  };
  const s = c.style;
  const group = (title, keys, open) => `<details class="panel" data-g="${title}" ${openGroups.has(title) || (open && !openGroups.size) ? 'open' : ''}><summary>${title}</summary><div class="two">${keys.map(k => input(FIELDS.find(f => f[0] === k))).join('')}</div></details>`;
  m.innerHTML = head('ID Card Editor', 'Har text aur photo ko alag khiskayein, ghumayein ya resize karein.') + `<div class="editor">
  <div><div class="panel"><div class="field"><label>Template</label><select id="tsel">${TEMPLATES.map(t => `<option value="${t.id}" ${t.id === c.template ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div></div>
  ${group('Personal details', ['name','father','mother','dob','gender','blood'], true)}
  ${group('Organization details', ['org','orgaddress','orgphone','idno','designation','department','doj','expiry'], true)}
  ${group('Contact', ['phone','emergency','email','address'])}
  ${group('Photo, logo aur codes', ['photo','logo','signature','qr','barcode'])}
  <details class="panel" data-g="Design" ${openGroups.has('Design') ? 'open' : ''}><summary>Design aur colors</summary><div><div class="two">
  ${['primary','accent','bg'].map(k => `<div class="field"><label>${{primary:'Main color',accent:'Accent color',bg:'Background'}[k]}</label><input type="color" data-s="${k}" value="${esc(s[k])}"></div>`).join('')}
  <div class="field"><label>Font</label><select data-s="font">${['Segoe UI','Arial','Verdana','Trebuchet MS','Georgia','Times New Roman','Courier New'].map(f => `<option ${f === s.font ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
  <div class="field"><label>Text size</label><input type="range" data-s="textScale" min="0.7" max="1.3" step="0.05" value="${s.textScale}"></div>
  <div class="field"><label>Layout</label><select data-s="orientation">${['portrait','landscape'].map(o => `<option ${o === s.orientation ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
  </div><details><summary>Field ke naam badlein</summary><div class="two">${Object.keys(SHORT).map(f => `<div class="field"><label>${LABEL[f]}</label><input data-label="${f}" maxlength="16" placeholder="${SHORT[f]}" value="${esc(s.labels?.[f])}"></div>`).join('')}</div></details>
  <div class="field"><label>Card title</label><input data-s="title" maxlength="30" value="${esc(s.title)}"></div><div class="field"><label>Back side note</label><textarea data-s="terms" maxlength="220" rows="3">${esc(s.terms)}</textarea></div></div></details></div>
  <div class="preview panel">
  <div class="tools"><button class="btn" id="undo" title="Ctrl+Z">↶ Undo</button><button class="btn" id="redo" title="Ctrl+Y">↷ Redo</button><button class="btn" id="addText">+ Text</button><label class="btn">+ Photo / Image<input type="file" id="addImage" accept="image/*" hidden></label><button class="btn" id="addBox">+ Box</button></div>
  <div class="tools"><label class="hint">Zoom <input type="range" id="zoom" min="50" max="200" step="10" value="100"></label></div><div class="tools"><button class="btn" data-side="front">Front</button>${isSingle(c) ? '' : '<button class="btn" data-side="back">Back</button>'}<button class="btn" id="unhide">Hataye items wapas</button><button class="btn" id="reset" title="Sab elements wapas apni jagah">Reset layout</button></div><div class="tools"><button class="btn p" id="setBase" title="Naye cards isi layout, rang, photo position se khulenge">Ye layout default banayein</button>${baseCard ? '<button class="btn" id="clrBase">Default hatayein</button>' : ''}</div>
  <div class="zoombox"><div class="stage" tabindex="0"><canvas id="cv"></canvas><div class="guide v" hidden></div><div class="guide h" hidden></div><div class="sel" hidden><i></i></div></div></div>
  <p class="hint">CR80 size 85.6 × 53.98 mm · export 600 DPI</p>
  <div class="actions"><button class="btn p" id="saveC">Save card</button><button class="btn" id="vbtn">${c.verifyStatus === 'active' ? 'QR verification revoke karein' : 'QR verification chalu karein'}</button></div><div class="status" id="status" role="status">${saveState}</div>
  <div class="actions"><button class="btn" data-x="pdf" title="Exact card size">PDF</button><button class="btn" data-x="a4" title="A4 sheet par print karne ke liye">A4 PDF</button><button class="btn" data-x="png" title="Jo side khuli hai">PNG</button><button class="btn" data-x="jpg" title="Jo side khuli hai">JPG</button><button class="btn" id="print">Print</button></div>
  <div class="props" id="props"></div></div></div>`;
  const cv = $('#cv'), stage = $('.stage'), sel = $('.sel');
  const item = () => boxes(c, side)[selected];
  const mark = () => {
    const b = item(); sel.hidden = !b; if (!b) return; const [W, H] = size(c);
    Object.assign(sel.style, { left: b.x / W * 100 + '%', top: b.y / H * 100 + '%', width: b.w / W * 100 + '%', height: b.h / H * 100 + '%', transform: `rotate(${b.rot || 0}deg)` });
    sel.classList.toggle('locked', !!b.locked);
  };
  let pending = false, again = false;
  const draw = async () => { if (pending) { again = true; return; } pending = true; try { do { again = false; await render(cv, c, side, 1, settings); } while (again); mark(); } finally { pending = false; } };

  // history + autosave: call after every finished change
  let histTimer = null;
  const record = () => { clearTimeout(histTimer); histTimer = null; const snap = snapshot(c); if (!same(snap, undoStack[undoStack.length - 1])) { undoStack.push(snap); if (undoStack.length > 60) undoStack.shift(); redoStack = []; } buttons(); };
  const changed = (typing) => { draw(); queueSave(c); clearTimeout(histTimer); if (typing) histTimer = setTimeout(record, 500); else record(); };
  const buttons = () => { $('#undo').disabled = undoStack.length < 2; $('#redo').disabled = !redoStack.length; };
  const restore = snap => { Object.assign(c, snapshot(snap)); queueSave(c); editor(m); };
  const undo = () => { if (histTimer) record(); if (undoStack.length < 2) return; redoStack.push(undoStack.pop()); restore(undoStack[undoStack.length - 1]); };
  const redo = () => { if (!redoStack.length) return; const snap = redoStack.pop(); undoStack.push(snap); restore(snap); };

  // element edits
  const setProp = (k, v) => { (c.props[side][selected] ||= {})[k] = v; };
  const setRect = (x, y, w, h) => { c.layout[side][selected] = [x, y, w, h].map(Math.round); };
  const topZ = dir => { const z = Object.values(boxes(c, side)).map(b => b.z || 0); return dir > 0 ? Math.max(0, ...z) + 1 : Math.min(0, ...z) - 1; };
  const addExtra = (e) => {
    const [W, H] = size(c), id = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    c.extras.push({ id, side, x: Math.round((W - e.w) / 2), y: Math.round((H - e.h) / 2), ...e }); selected = id; (c.props[side][id] ||= {}).z = topZ(1); changed(); panel();
  };
  const remove = () => {
    if (!item()) return;
    if (c.extras.some(e => e.id === selected)) { c.extras = c.extras.filter(e => e.id !== selected); delete c.props[side][selected]; delete c.layout[side][selected]; }
    else setProp('hidden', true);
    selected = null; changed(); panel();
  };
  const duplicate = () => {
    const b = item(); if (!b) return;
    if (!b.extra) return toast('Duplicate sirf aapke jode gaye text, image aur box ka hota hai', true);
    const { id, side: sd, x, y, w, h, ...rest } = b.extra, props = { ...c.props[side][selected] };
    addExtra({ ...rest, w: b.w, h: b.h }); c.layout[side][selected] = [b.x + 20, b.y + 20, b.w, b.h].map(Math.round); c.props[side][selected] = { ...props, z: topZ(1), locked: false }; changed(); panel();
  };

  const PXMM = () => size(c)[0] / (c.style.orientation === 'portrait' ? 53.98 : 85.6);
  function panel() {
    const box = $('#props'), b = item();
    if (!b) { box.innerHTML = '<p class="hint">Kisi item par click karein: uski position, size, rang aur ghumav yahan badlega.</p>'; return; }
    const u = PXMM(), mm = v => +(v / u).toFixed(1), isText = b.extra ? b.extra.type === 'text' : (b.field || BUILTIN_TEXT.includes(selected));
    const colorable = isText || b.extra?.type === 'rect';
    const num = (k, label, v, min, max, step) => `<div><label>${label}</label><input type="number" data-p="${k}" value="${v}" min="${min}" max="${max}" step="${step}" ${b.locked ? 'disabled' : ''}></div>`;
    box.innerHTML = `${b.extra?.type === 'text' ? `<div class="field"><label>Text</label><textarea id="etext" rows="2" maxlength="200">${esc(b.extra.text)}</textarea></div>` : ''}
    <div class="four">${num('x','X (mm)',mm(b.x),-20,100,.5)}${num('y','Y (mm)',mm(b.y),-20,100,.5)}${num('w','Width (mm)',mm(b.w),3,100,.5)}${num('h','Height (mm)',mm(b.h),2,100,.5)}
    ${num('rot','Ghumav (°)',b.rot || 0,-180,180,1)}${num('opacity','Opacity (%)',Math.round((b.opacity ?? 1) * 100),10,100,5)}${isText ? num('size','Text size (%)',Math.round((b.size || 1) * 100),50,300,10) : ''}
    ${colorable ? `<div><label>Rang</label><input type="color" data-p="color" value="${esc(b.color || (b.extra?.type === 'rect' ? c.style.accent : '#111827'))}"></div>` : ''}
    ${b.extra?.type === 'text' ? `<div><label>Align</label><select data-p="align">${['left','center','right'].map(a => `<option ${a === (b.align || 'center') ? 'selected' : ''}>${a}</option>`).join('')}</select></div><div><label>Bold</label><input type="checkbox" data-p="bold" ${b.bold ? 'checked' : ''}></div>` : ''}</div>
    <div class="tools" style="margin-top:10px"><button class="btn" data-a="center">Beech mein</button><button class="btn" data-a="front">Upar layer</button><button class="btn" data-a="back">Neeche layer</button><button class="btn" data-a="dup">Duplicate</button><button class="btn" data-a="lock">${b.locked ? 'Unlock' : 'Lock'}</button><button class="btn d" data-a="del">Hatayein</button></div>`;
    const t = $('#etext'); if (t) t.oninput = () => { c.extras.find(e => e.id === selected).text = t.value; changed(true); };
    box.querySelectorAll('[data-p]').forEach(el => el.oninput = () => {
      const k = el.dataset.p, n = +el.value;
      if (['x','y','w','h'].includes(k)) { if (el.value === '' || (['w','h'].includes(k) && n < 2)) return; const r = item(); r[k] = n * PXMM(); setRect(r.x, r.y, r.w, r.h); }
      else if (k === 'rot') setProp(k, Math.max(-180, Math.min(180, n || 0)));
      else if (k === 'opacity' || k === 'size') { if (n < 10) return; setProp(k, Math.min(k === 'size' ? 300 : 100, n) / 100); }
      else setProp(k, k === 'bold' ? el.checked : el.value);
      changed(true);
    });
    box.querySelectorAll('[data-a]').forEach(el => el.onclick = () => {
      const a = el.dataset.a, r = item(); if (!r) return;
      if (a === 'del') return remove(); if (a === 'dup') return duplicate();
      if (a === 'center') { if (r.locked) return toast('Pehle unlock karein', true); setRect((size(c)[0] - r.w) / 2, r.y, r.w, r.h); }
      else if (a === 'lock') setProp('locked', !r.locked);
      else setProp('z', topZ(a === 'front' ? 1 : -1));
      changed(); panel();
    });
  }

  const sides = () => m.querySelectorAll('[data-side]').forEach(b => b.classList.toggle('p', b.dataset.side === side));
  m.querySelectorAll('[data-side]').forEach(b => b.onclick = () => { side = b.dataset.side; selected = null; sides(); draw(); panel(); });
  sides(); buttons(); draw(); panel();
  m.querySelectorAll('[data-f]').forEach(e => e.oninput = () => { c.data[e.dataset.f] = e.value; changed(true); });
  m.querySelectorAll('[data-s]').forEach(e => e.oninput = () => { const k = e.dataset.s; s[k] = k === 'textScale' ? +e.value : e.value; if (k === 'orientation') { c.layout = { front: {}, back: {} }; selected = null; panel(); } changed(true); });
  m.querySelectorAll('[data-on]').forEach(e => e.onchange = () => { const k = e.dataset.on; c.enabled[k] = e.checked; if (e.checked) for (const sd of ['front','back']) for (const key of [k, 'f:' + k]) if (c.props[sd][key]) c.props[sd][key].hidden = false; changed(); panel(); });
  m.querySelectorAll('[data-img]').forEach(e => e.onchange = async () => { try { if (!e.files[0]) return; c.images[e.dataset.img] = await readImage(e.files[0]); changed(); editor(m); toast('Image lag gayi'); } catch (x) { toast(x.message, true); } });
  m.querySelectorAll('[data-clear]').forEach(e => e.onclick = () => { delete c.images[e.dataset.clear]; changed(); editor(m); });
  $('#tsel').onchange = e => { const n = newCard(e.target.value); c.template = n.template; c.style = { ...n.style, terms: s.terms }; c.layout = n.layout; selected = null; changed(); editor(m); };
  $('#setBase').onclick = async () => { const j = x => JSON.parse(JSON.stringify(x)), imgs = { ...c.images }; delete imgs.photo; baseCard = j({ template: c.template, style: c.style, layout: c.layout, props: c.props, extras: c.extras, enabled: c.enabled, images: imgs, data: { org: c.data.org, orgaddress: c.data.orgaddress, orgphone: c.data.orgphone, designation: c.data.designation, department: c.data.department } }); await put(baseKey(), baseCard); toast('Default layout save: ab naya card isi setting se khulega'); editor(m); };
  if ($('#clrBase')) $('#clrBase').onclick = async () => { baseCard = null; await put(baseKey(), null); toast('Default layout hat gaya'); editor(m); };
  $('#reset').onclick = () => { c.layout = { front: {}, back: {} }; for (const sd of ['front','back']) for (const p of Object.values(c.props[sd])) delete p.rot; selected = null; changed(); panel(); };
  $('#unhide').onclick = () => { const hidden = Object.values(c.props[side]).filter(p => p.hidden); if (!hidden.length) return toast('Is side par koi item hataya nahi hai'); hidden.forEach(p => p.hidden = false); changed(); };
  $('#undo').onclick = undo; $('#redo').onclick = redo;
  $('#addText').onclick = () => addExtra({ type: 'text', text: 'Naya text', w: 360, h: 60 });
  $('#addBox').onclick = () => { addExtra({ type: 'rect', w: 300, h: 40 }); };
  $('#addImage').onchange = async e => { try { if (e.target.files[0]) addExtra({ type: 'image', src: await readImage(e.target.files[0], 600), w: 220, h: 220 }); e.target.value = ''; } catch (x) { toast(x.message, true); } };

  // pointer drag / resize, rotation aware
  let drag = null;
  const point = e => { const r = cv.getBoundingClientRect(), [W, H] = size(c); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  const local = (dx, dy, deg) => { const a = -(deg || 0) * Math.PI / 180; return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]; };
  const hit = (x, y) => Object.entries(boxes(c, side)).reverse().find(([, b]) => { const [lx, ly] = local(x - b.x - b.w / 2, y - b.y - b.h / 2, b.rot); return Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2; })?.[0] || null;
  stage.onpointerdown = e => {
    const [x, y] = point(e), resize = e.target.tagName === 'I';
    if (!resize) selected = hit(x, y);
    mark(); panel(); stage.focus({ preventScroll: true }); const b = item(); if (!b || b.locked) return;
    drag = { x, y, b, resize, moved: false }; stage.setPointerCapture(e.pointerId); e.preventDefault();
  };
  stage.onpointermove = e => {
    if (!drag) return; const [px, py] = point(e), [W, H] = size(c), b = drag.b; let dx = px - drag.x, dy = py - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return; drag.moved = true;
    if (drag.resize) {
      const [lx, ly] = local(dx, dy, b.rot), w = Math.max(30, b.w + lx), h = Math.max(20, b.h + ly);
      const [ox, oy] = local((w - b.w) / 2, (h - b.h) / 2, -(b.rot || 0));
      setRect(b.x + b.w / 2 + ox - w / 2, b.y + b.h / 2 + oy - h / 2, w, h);
    } else {
      let x = Math.max(-b.w / 2, Math.min(W - b.w / 2, b.x + dx)), y = Math.max(-b.h / 2, Math.min(H - b.h / 2, b.y + dy));
      const v = Math.abs(x + b.w / 2 - W / 2) < 9, hz = Math.abs(y + b.h / 2 - H / 2) < 9;
      if (v) x = (W - b.w) / 2; if (hz) y = (H - b.h) / 2; $('.guide.v').hidden = !v; $('.guide.h').hidden = !hz;
      setRect(x, y, b.w, b.h);
    }
    mark(); draw();
  };
  stage.onpointerup = stage.onpointercancel = () => { if (drag?.moved) { changed(); panel(); } drag = null; $('.guide.v').hidden = $('.guide.h').hidden = true; };

  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = e => {
    if (view !== 'edit' || cur !== c || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || $('#confirm').open) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
    if (mod && k === 'y') { e.preventDefault(); return redo(); }
    const b = item(); if (!b) return;
    if (mod && k === 'd') { e.preventDefault(); return duplicate(); }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); return remove(); }
    const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (step && !b.locked) { e.preventDefault(); const n = e.shiftKey ? 10 : 2; setRect(b.x + step[0] * n, b.y + step[1] * n, b.w, b.h); changed(true); panel(); }
  };
  document.addEventListener('keydown', keyHandler);

  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => busy(b, () => exportCard(c, b.dataset.x)));
  $('#print').onclick = e => busy(e.target, () => printCard(c));
  $('#vbtn').onclick = e => busy(e.target, () => verificationDialog(c, () => { queueSave(c); editor(m); }));
  $('#zoom').oninput = e => { const z = +e.target.value / 100; if (!stage.dataset.base) stage.dataset.base = cv.getBoundingClientRect().width; cv.style.maxWidth = cv.style.maxHeight = z === 1 ? '' : 'none'; cv.style.width = z === 1 ? '' : stage.dataset.base * z + 'px'; stage.style.maxWidth = z === 1 ? '' : 'none'; mark(); };
  m.querySelectorAll('[data-label]').forEach(el => el.oninput = () => { s.labels = { ...s.labels, [el.dataset.label]: el.value }; changed(true); });
  $('#saveC').onclick = e => busy(e.target, async () => {
    const d = c.data;
    if (!String(d.name || '').trim()) return toast('Full Name zaroori hai', true);
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) return toast('Email sahi nahi hai', true);
    for (const k of ['phone','emergency']) if (d[k] && !/^[+\d][\d\s()\-,;/]{5,39}$/.test(d[k])) return toast(LABEL[k] + ' sahi nahi hai', true);
    queueSave(c); await flushSave();
    if (saveState.includes('✓')) toast(user ? 'Card account mein save ho gaya' : 'Card is browser mein save ho gaya');
  });
  m.querySelectorAll('details[data-g]').forEach(d => d.ontoggle = () => { openGroups.clear(); m.querySelectorAll('details[data-g][open]').forEach(x => openGroups.add(x.dataset.g)); });
}

/* ---------- bulk ---------- */
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split('\n')[0], delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && !cell) q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
}
async function parseXLSX(buf) {
  const zip = await JSZip.loadAsync(buf);
  const xml = async p => zip.file(p) ? new DOMParser().parseFromString(await zip.file(p).async('string'), 'application/xml') : null;
  const all = (n, t) => [...n.getElementsByTagName('*')].filter(e => e.localName === t);
  const ss = await xml('xl/sharedStrings.xml');
  const text = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const shared = ss ? all(ss, 'si').map(text) : [];
  const st = await xml('xl/styles.xml'); const dateStyle = [];
  if (st) {
    const custom = {}; all(st, 'numFmt').forEach(f => custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode'));
    const xfs = all(st, 'cellXfs')[0]; if (xfs) all(xfs, 'xf').forEach(x => { const id = +x.getAttribute('numFmtId'); dateStyle.push((id >= 14 && id <= 17) || /[dy]/i.test((custom[id] || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''))); });
  }
  const wb = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) throw new Error('Ye valid .xlsx file nahi hai');
  const rid = all(wb, 'sheet')[0].getAttribute('r:id');
  const target = all(rels, 'Relationship').find(r => r.getAttribute('Id') === rid).getAttribute('Target');
  const sh = await xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
  return all(sh, 'row').map(r => {
    const out = [];
    all(r, 'c').forEach(c => {
      const col = [...(c.getAttribute('r') || '').replace(/\d/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = c.getAttribute('t'); let v = all(c, 'v')[0]?.textContent ?? '';
      if (t === 's') v = shared[+v] ?? ''; else if (t === 'inlineStr') v = text(c);
      else if (v && (!t || t === 'n') && dateStyle[+c.getAttribute('s')]) v = new Date(Math.round((+v - 25569) * 864e5)).toISOString().slice(0, 10);
      out[col < 0 ? out.length : col] = v;
    });
    return Array.from(out, v => v ?? '');
  });
}
const MAPPABLE = FIELDS.filter(f => !['image','auto'].includes(f[2])).concat([['photofile', 'Photo file name']]);
const ALIAS = { name:['name','fullname','studentname','employeename'], idno:['id','idno','idnumber','rollno','empid','admissionno'], father:['father','fathersname','fathername'], mother:['mother','mothersname','mothername'], dob:['dob','dateofbirth','birthdate'], blood:['bloodgroup','blood'], designation:['designation','class','post'], department:['department','dept','section'], phone:['phone','mobile','phonenumber','mobileno','contact'], org:['organization','organizationname','school','college','company'], doj:['doj','dateofjoining','joiningdate'], expiry:['expiry','expirydate','validtill'], emergency:['emergency','emergencycontact'], photofile:['photo','photofile','image','photofilename'], gender:['gender','sex'], email:['email','emailid'], address:['address'] };
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const toISO = v => { const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(v); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v; };
function bulkCards() {
  const year = new Date().getFullYear(), seen = {};
  return bulk.rows.map((row, i) => {
    const c = fresh(bulk.template);
    for (const [k] of MAPPABLE) { const col = bulk.map[k]; if (col >= 0 && k !== 'photofile') { const v = String(row[col] ?? '').trim(); if (v || !k.startsWith('org')) c.data[k] = ['dob','doj','expiry'].includes(k) ? toISO(v) : v; } }
    if (!c.data.idno || bulk.map.idno < 0) c.data.idno = `ID-${year}-${String(i + 1).padStart(5, '0')}`;
    const want = bulk.map.photofile >= 0 ? String(row[bulk.map.photofile] ?? '').trim() : '';
    const photo = bulk.photos[want.toLowerCase()] || bulk.photos[want.toLowerCase().replace(/\.\w+$/, '')] || bulk.photos[c.data.idno.toLowerCase()];
    if (photo) c.images.photo = photo;
    return c;
  });
}
function bulkView(m) {
  bulk = bulk || { template: 'school', head: null, rows: [], map: {}, photos: {} };
  m.innerHTML = head('Bulk ID Card Generator', 'Excel (.xlsx) ya CSV se ek saath 500 cards tak. Pehli row mein column ke naam hone chahiye.') + `
  <div class="panel"><div class="two"><div class="field"><label>1. Template</label><select id="bt">${TEMPLATES.map(t => `<option value="${t.id}" ${t.id === bulk.template ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div>
  <div class="field"><label>2. Excel / CSV file</label><input type="file" id="bf" accept=".csv,.xlsx"></div>
  <div class="field"><label>3. Photos (optional, ek saath select karein)</label><input type="file" id="bp" accept="image/*" multiple><div class="hint">${Object.keys(bulk.photos).length ? 'Photos load ho chuki hain. ' : ''}File ka naam ID number ya Photo column se milna chahiye.</div></div></div>
  <button class="btn" id="sampleCsv">Sample CSV download</button></div><div id="bm"></div>`;
  $('#bt').onchange = e => { bulk.template = e.target.value; preview(); };
  $('#sampleCsv').onclick = e => busy(e.target, () => save(new Blob(['\uFEFFName,ID No,Class,Department,DOB,Blood Group,Father Name,Phone,Address,Expiry Date,Photo\nAarav Sharma,ST-001,X-A,Science,12-04-2010,B+,R. Sharma,9876543210,"12 Park Road, Sample City",31-03-2027,aarav.jpg\nSara Khan,ST-002,X-B,Arts,03-09-2010,O+,I. Khan,9876500000,"5 Lake View, Sample City",31-03-2027,sara.jpg\n'], { type: 'text/csv' }), 'sample-students.csv'));
  $('#bf').onchange = async e => { try {
    const f = e.target.files[0]; if (!f) return; if (f.size > 8 * 1024 * 1024) throw new Error('File 8 MB se choti honi chahiye');
    let rows = /\.xlsx$/i.test(f.name) ? await parseXLSX(await f.arrayBuffer()) : /\.csv$/i.test(f.name) ? parseCSV(await f.text()) : null;
    if (!rows) throw new Error('Sirf .xlsx ya .csv file (purani .xls ko Save As .xlsx karein)');
    rows = rows.filter(r => r.some(v => String(v).trim()));
    if (rows.length < 2) throw new Error('File mein data rows nahi hain'); if (rows.length > 501) throw new Error('Maximum 500 rows');
    bulk.head = rows[0].map(String); bulk.rows = rows.slice(1);
    bulk.map = Object.fromEntries(MAPPABLE.map(([k, label]) => [k, bulk.head.findIndex(h => [norm(label), ...(ALIAS[k] || [])].includes(norm(h)))]));
    mapping(); toast(bulk.rows.length + ' rows mil gayin');
  } catch (x) { toast(x.message, true); } };
  $('#bp').onchange = async e => { let n = 0, bad = 0; for (const f of e.target.files) { try { const u = await readImage(f, 700); bulk.photos[f.name.toLowerCase()] = bulk.photos[f.name.toLowerCase().replace(/\.\w+$/, '')] = u; n++; } catch (x) { bad++; } } toast(`${n} photos load hui${bad ? ', ' + bad + ' fail' : ''}`, bad > 0); preview(); };
  function mapping() {
    if (!bulk.head) return;
    $('#bm').innerHTML = `<div class="panel"><h3>4. Columns map karein</h3><div class="two">${MAPPABLE.map(([k, label]) => `<div class="field"><label>${label}</label><select data-map="${k}"><option value="-1">— nahi —</option>${bulk.head.map((h, i) => `<option value="${i}" ${bulk.map[k] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div></div><div id="bv"></div>`;
    $('#bm').querySelectorAll('[data-map]').forEach(e => e.onchange = () => { bulk.map[e.dataset.map] = +e.value; preview(); });
    preview();
  }
  function preview() {
    const box = $('#bv'); if (!box || !bulk.head) return;
    if (!(bulk.map.name >= 0)) { box.innerHTML = '<div class="panel">Full Name column map karein.</div>'; return; }
    const all = bulkCards(), issues = [], seenIds = new Set();
    all.forEach((c, i) => {
      const d = c.data, bad = [];
      if (!String(d.name || '').trim()) bad.push('naam khali');
      if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) bad.push('email galat');
      if (d.phone && !/^[+\d][\d\s()\-,;/]{5,39}$/.test(d.phone)) bad.push('phone galat');
      for (const k of ['dob','doj','expiry']) if (d[k] && !/^\d{4}-\d\d-\d\d$/.test(d[k])) bad.push(LABEL[k] + ' DD-MM-YYYY mein likhein');
      if (seenIds.has(d.idno)) bad.push('ID repeat'); seenIds.add(d.idno);
      if (bad.length) issues.push({ i, text: `Row ${i + 2}: ${bad.join(', ')}` });
    });
    const skip = new Set(issues.map(x => x.i)), list = all.filter((c, i) => !skip.has(i)), noPhoto = list.filter(c => !c.images.photo).length;
    box.innerHTML = `<div class="panel"><h3>5. ${list.length} cards taiyar</h3><p class="hint">${noPhoto} cards mein photo nahi.${issues.length ? ` <b>${issues.length} rows mein galti hai, wo chhodi jayengi:</b><br>${issues.slice(0, 10).map(x => esc(x.text)).join('<br>')}<br>` : ''} Preview pehle 24 cards ka hai; download sabhi ka hoga.</p><div class="row"><button class="btn p" data-b="pdf">Sabhi cards PDF</button><button class="btn" data-b="a4">A4 sheet PDF</button><button class="btn" data-b="zip">ZIP (PNG)</button><button class="btn" data-b="save">My Cards mein save</button></div><progress id="pg" value="0" max="${list.length}" hidden></progress></div>
    <div class="grid">${list.slice(0, 24).map((c, i) => `<div class="tile"><canvas data-t="${c.id}"></canvas><b>${esc(c.data.name)}</b><div class="hint">${esc(c.data.idno)}</div><button class="btn" data-one="${i}">PDF download</button></div>`).join('')}</div>`;
    thumbs(box, list.slice(0, 24));
    box.querySelectorAll('[data-one]').forEach(b => b.onclick = () => busy(b, () => exportCard(list[+b.dataset.one], 'pdf')));
    box.querySelectorAll('[data-b]').forEach(b => b.onclick = () => busy(b, async () => {
      const kind = b.dataset.b, pg = $('#pg'); pg.hidden = false; pg.value = 0; const step = n => pg.value = n, breathe = () => new Promise(r => setTimeout(r));
      if (!list.length) return toast('Koi sahi row nahi hai', true);
      if (kind === 'save') { await saveCards(list, step); toast(list.length + ' cards save ho gaye'); }
      else {
        if (kind === 'zip') {
          const zip = new JSZip();
          for (let i = 0; i < list.length; i++) { const nm = String(i + 1).padStart(3, '0') + '-' + fileName(list[i]); for (const s of sidesOf(list[i])) zip.file(`${nm}-${s}.png`, await blobOf(await sideImg(list[i], s), 'image/png')); step(i + 1); await breathe(); }
          await save(await zip.generateAsync({ type: 'blob' }), 'id-cards.zip');
        } else await save(await makePdf(list, kind === 'a4', step), 'id-cards.pdf');
        await log('Bulk ' + kind.toUpperCase(), list.length); toast('Download shuru ho gaya');
      }
      pg.hidden = true;
    }));
  }
  mapping();
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-go],[data-use],[data-edit],[data-del],[data-pdf],[data-dup]'); if (!t) return;
  const d = t.dataset;
  if (d.go) go(d.go);
  else if (d.use) { cur = fresh(d.use); side = 'front'; selected = null; go('edit'); }
  else if (d.edit) { cur = JSON.parse(JSON.stringify(cards.find(c => c.id === d.edit))); side = 'front'; selected = null; go('edit'); }
  else if (d.dup) { const n = JSON.parse(JSON.stringify(cards.find(c => c.id === d.dup))); n.id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); n.data.name = ''; n.data.idno = 'ID-' + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 90000) + 10000); delete n.images.photo; delete n.vid; delete n.verifyStatus; cur = n; side = 'front'; selected = null; go('edit'); toast('Layout copy ho gaya: naam aur photo daalein'); }
  else if (d.pdf) busy(t, () => exportCard(cards.find(c => c.id === d.pdf), 'pdf'));
  else if (d.del && await ask('Ye ID card hamesha ke liye delete karein?')) { try { await removeCard(d.del); go('mine'); toast('Card delete ho gaya'); } catch (x) { toast(x.message, true); } }
});
(async () => {
  const vid = new URLSearchParams(location.search).get('v');
  if (vid !== null) return verifyPage(vid);
  idb = await openDB(); await loadData(); go('home');
  if (!await Cloud.init(onUser)) { cloudState = 'off'; if (view === 'account') go('account'); return; }
  try { const data = await Cloud.getSite(); site = { ...site, ...data }; applyAdminTemplates(data.templates); if (view !== 'edit') go(view); } catch (e) { console.warn(e); }
})();
