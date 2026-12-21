/* verification, admin panel and account actions */
let isAdmin = false;
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const recordFor = (card, status) => ({ owner: user.uid, status, name: String(card.data.name || ''), org: String(card.data.org || ''), designation: String(card.data.designation || ''),
  idno: String(card.data.idno || ''), expiry: String(card.data.expiry || ''), type: card.style.title, updatedAt: Date.now() });

async function verificationDialog(card, done) {
  if (!user) return toast('Online verification ke liye pehle login karein', true);
  if (!String(card.data.name || '').trim()) return toast('Pehle Full Name likhein', true);
  const on = card.vid && card.verifyStatus === 'active';
  const ok = await ask(on ? 'Is card ko REVOKE karein? QR scan par "Revoked" dikhega.' : 'Ye jaankari QR scan karne wale kisi bhi vyakti ko dikhegi: naam, organization, designation, ID number, validity. Photo, phone aur pata nahi. Chalu karein?');
  if (!ok) return;
  const vid = card.vid || randomId(), status = on ? 'revoked' : 'active';
  await Cloud.putRecord(vid, recordFor(card, status)).catch(e => { throw new Error(Cloud.message(e)); });
  card.vid = vid; card.verifyStatus = status; done(); toast(on ? 'Card revoke ho gaya' : 'Verification chalu ho gayi, QR badal gaya hai');
}

async function verifyPage(vid) {
  document.body.innerHTML = '<div class="center panel" id="v" style="margin:8vh auto;max-width:420px">Jaanch ho rahi hai…</div>';
  const box = document.getElementById('v'), fail = t => box.innerHTML = `<h1>Verification</h1><p>${esc(t)}</p>`;
  if (!/^[a-z0-9]{20}$/.test(vid)) return fail('Ye link sahi nahi hai.');
  if (!await Cloud.init(() => {})) return fail('Verification service tak nahi pahunch paye. Internet check karein.');
  try {
    const r = await Cloud.getRecord(vid); if (!r) return fail('Is code ka koi record nahi mila.');
    const today = new Date().toLocaleDateString('en-CA'), state = r.status !== 'active' ? ['REVOKED', '#b91c1c'] : /^\d{4}-\d\d-\d\d$/.test(r.expiry) && r.expiry < today ? ['EXPIRED', '#b45309'] : ['ACTIVE', '#15803d'];
    box.innerHTML = `<h1 style="color:${state[1]}">${state[0]}</h1>` + [['Naam', r.name], ['Organization', r.org], ['Designation', r.designation], ['ID Number', r.idno], ['Valid till', fmtDate(r.expiry)], ['Card', r.type]]
      .filter(x => x[1]).map(([k, v]) => `<p><span class="hint">${k}</span><br><b>${esc(v)}</b></p>`).join('')
      + '<p class="hint">Ye jaankari card jari karne wale account ne di hai. Sirf QR pehchan ka saboot nahi hai; vyakti aur card ko milaayein.</p>';
  } catch (e) { fail(Cloud.message(e)); }
}

async function adminView(m) {
  if (!user || !isAdmin) { m.innerHTML = head('Admin', 'Sirf admin account ke liye.'); return; }
  m.innerHTML = head('Admin Panel', 'Users, templates aur website settings') + '<div id="adm" class="panel">Load ho raha hai…</div>';
  let users, data;
  try { [users, data] = await Promise.all([Cloud.listUsers(), Cloud.getSite()]); } catch (e) { $('#adm').textContent = Cloud.message(e); return; }
  if (view !== 'admin') return;
  const month = Date.now() - 30 * 864e5, sum = k => users.reduce((n, u) => n + (Number(u[k]) || 0), 0), list = data.templates || [];
  const save = async patch => { Object.assign(data, patch); await Cloud.saveSite(data); site = { ...site, ...data }; applyAdminTemplates(data.templates); toast('Save ho gaya'); go('admin'); };
  $('#adm').outerHTML = `<div class="stats">${[['Users', users.length], ['Active (30 din)', users.filter(u => u.lastSeen > month).length], ['Saved cards', sum('cards')], ['Downloads', sum('downloads')]].map(([k, v]) => `<div class="panel"><div><b>${v}</b><span class="hint">${k}</span></div></div>`).join('')}</div>
  <div class="panel" style="overflow:auto"><h3>Users</h3><table><tr><th>Email</th><th>Cards</th><th>Aakhri baar</th><th></th></tr>${users.map(u => `<tr><td>${esc(u.email)}</td><td>${Number(u.cards) || 0}</td><td>${u.lastSeen ? new Date(u.lastSeen).toLocaleDateString('en-IN') : ''}</td><td><button class="btn ${u.blocked ? '' : 'd'}" data-block="${esc(u.uid)}" data-on="${u.blocked ? '' : '1'}">${u.blocked ? 'Unblock' : 'Block'}</button></td></tr>`).join('')}</table></div>
  <div class="cols"><form class="panel" id="siteForm"><h3>Website settings</h3>${[['announcement','Announcement (sabko dikhega)'],['contactEmail','Contact email (public)'],['proPrice','Pro price (sirf dikhane ke liye)'],['businessPrice','Business price (sirf dikhane ke liye)']].map(([k, l]) => `<div class="field"><label>${l}</label><input name="${k}" maxlength="140" value="${esc(data[k] || '')}"></div>`).join('')}<button class="btn p">Save</button></form>
  <form class="panel" id="tplForm"><h3>Template jodein</h3><div class="field"><label>Naam</label><input name="name" required maxlength="40"></div><div class="field"><label>Card title</label><input name="title" required maxlength="30"></div>
  <div class="two"><div class="field"><label>Design</label><select name="style">${STYLES.map(s => `<option>${s}</option>`).join('')}</select></div><div class="field"><label>Layout</label><select name="orientation"><option>portrait</option><option>landscape</option></select></div><div class="field"><label>Main color</label><input type="color" name="primary" value="#4f46e5"></div><div class="field"><label>Accent</label><input type="color" name="accent" value="#f59e0b"></div></div>
  <input type="hidden" name="id"><button class="btn p">Template save karein</button>
  <table>${list.map(t => `<tr><td>${esc(t.name)}</td><td><button type="button" class="btn" data-tedit="${esc(t.id)}">Edit</button> <button type="button" class="btn d" data-tdel="${esc(t.id)}">Delete</button></td></tr>`).join('')}</table></form></div>`;
  const run = (el, fn) => busy(el, () => fn().catch(e => { throw new Error(Cloud.message(e)); }));
  m.querySelectorAll('[data-block]').forEach(b => b.onclick = () => run(b, async () => { if (b.dataset.block === user.uid) return toast('Apne aap ko block nahi kar sakte', true); await Cloud.block(b.dataset.block, !!b.dataset.on); go('admin'); }));
  $('#siteForm').onsubmit = e => { e.preventDefault(); run(e.submitter, () => save(Object.fromEntries(new FormData(e.target)))); };
  $('#tplForm').onsubmit = e => { e.preventDefault(); const t = Object.fromEntries(new FormData(e.target)); t.id ||= 'a' + Date.now().toString(36); run(e.submitter, () => save({ templates: [...list.filter(x => x.id !== t.id), t] })); };
  m.querySelectorAll('[data-tedit]').forEach(b => b.onclick = () => { const t = list.find(x => x.id === b.dataset.tedit), f = $('#tplForm'); for (const k in t) if (f.elements[k]) f.elements[k].value = t[k]; f.scrollIntoView(); });
  m.querySelectorAll('[data-tdel]').forEach(b => b.onclick = async () => { if (await ask('Ye template delete karein? Pehle se bane cards par asar nahi hoga.')) run(b, () => save({ templates: list.filter(x => x.id !== b.dataset.tdel) })); });
}

function accountExtras(m) {
  const google = !!user.providerData?.some(p => p.providerId === 'google.com');
  m.insertAdjacentHTML('beforeend', `<div class="panel center"><h3>Suraksha aur data</h3>${user.emailVerified === false ? '<p class="hint">Email verify nahi hua hai.</p><button class="btn" id="sendV">Verification email bhejein</button>' : ''}
    <div class="row" style="margin-top:8px"><button class="btn" id="export">Mera data download</button></div>
    <p class="hint">Account delete karne par saare cards aur verification records hamesha ke liye hat jayenge.</p>
    ${google ? '' : '<div class="field"><label>Delete ke liye password likhein</label><input type="password" id="delPw" autocomplete="current-password"></div>'}<button class="btn d" id="delAcc">Account delete karein</button></div>`);
  const sv = $('#sendV'); if (sv) sv.onclick = () => busy(sv, async () => { await Cloud.sendVerification().catch(e => { throw new Error(Cloud.message(e)); }); toast('Email bhej diya, spam bhi dekhein'); });
  $('#export').onclick = e => busy(e.target, () => save(new Blob([JSON.stringify({ cards, settings })], { type: 'application/json' }), 'idcard-backup.json'));
  $('#delAcc').onclick = e => busy(e.target, async () => {
    const pw = google ? null : $('#delPw').value; if (!google && !pw) return toast('Password likhein', true);
    if (!await ask('Account aur saara data hamesha ke liye delete karein? Ye wapas nahi aayega.')) return;
    clearTimeout(auto?.timer); auto = null;
    try { await Cloud.reauth(pw); await Cloud.deleteAccount(); toast('Account delete ho gaya'); } catch (x) { throw new Error(Cloud.message(x)); }
  });
}
