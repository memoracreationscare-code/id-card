/* verification, admin panel and account actions */
let isAdmin = false;
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const recordFor = async (card, status) => ({ photo: card.images.photo ? await shrink(card.images.photo, 260, 'image/jpeg') : '', owner: user.uid, status, name: String(card.data.name || ''), org: String(card.data.org || ''), designation: String(card.data.designation || ''),
  idno: String(card.data.idno || ''), expiry: String(card.data.expiry || ''), type: card.style.title, updatedAt: Date.now() });

async function verificationDialog(card, done) {
  if (!user) return toast('Online verification ke liye pehle login karein', true);
  if (!String(card.data.name || '').trim()) return toast('Pehle Full Name likhein', true);
  const on = card.vid && card.verifyStatus === 'active';
  const ok = await ask(on ? 'Is card ko REVOKE karein? QR scan par "Revoked" dikhega.' : 'Ye jaankari QR scan karne wale kisi bhi vyakti ko dikhegi: naam, chhoti PHOTO, organization, designation, ID number, validity. Phone aur pata nahi. Chalu karein?');
  if (!ok) return;
  const vid = card.vid || randomId(), status = on ? 'revoked' : 'active';
  await Cloud.putRecord(vid, await recordFor(card, status)).catch(e => { throw new Error(Cloud.message(e)); });
  card.vid = vid; card.verifyStatus = status; done(); toast(on ? 'Card revoke ho gaya' : 'Verification chalu ho gayi, QR badal gaya hai');
}

async function verifyPage(vid) {
  const css = `<style>
  .vw{min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:18px 14px 28px}
  .vtop{width:100%;max-width:440px;display:flex;align-items:center;gap:10px;margin-bottom:14px;font-weight:800;font-size:16px}
  .vtop span{width:34px;height:34px;border-radius:11px;background:var(--grad);display:grid;place-items:center;color:#fff}
  .vc{width:100%;max-width:440px;background:var(--glass2);border:1px solid var(--edge);border-radius:24px;box-shadow:var(--shadow);overflow:hidden;-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)}
  .vs{padding:22px 20px;color:#fff;display:flex;align-items:center;gap:14px}
  .vs i{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.22);display:grid;place-items:center;font-style:normal;font-size:26px;font-weight:800}
  .vs b{display:block;font-size:24px;letter-spacing:.03em}.vs small{opacity:.9;font-size:13px}
  .vp{padding:26px 20px 8px;text-align:center}
  .av.ph{object-fit:cover;border:4px solid #fff;display:block}.av{width:104px;height:104px;border-radius:50%;margin:0 auto 12px;display:grid;place-items:center;font-size:34px;font-weight:800;color:#fff;background:var(--grad);box-shadow:0 8px 22px rgba(79,70,229,.35)}
  .vp h1{margin:0;font-size:24px;line-height:1.2;word-break:break-word}.vp p{margin:4px 0 0;color:var(--muted);font-weight:600}
  .vd{padding:10px 20px 6px}.vd div{display:flex;justify-content:space-between;gap:14px;padding:12px 0;border-bottom:1px solid var(--line)}
  .vd div:last-child{border:0}.vd span{color:var(--muted);font-size:13px}.vd b{text-align:right;word-break:break-word}
  .vn{padding:14px 20px 18px;font-size:12px;color:var(--muted);line-height:1.6;background:rgba(120,120,160,.08)}
  .vf{margin-top:14px;font-size:12px;color:var(--muted);text-align:center}.vf a{color:var(--pri);font-weight:700;text-decoration:none}
  </style>`;
  const shell = inner => { document.body.innerHTML = css + `<div class="vw"><div class="vtop"><span>${icon('shield')}</span>ID Verification</div>${inner}<div class="vf">Powered by <a href="${SITE_URL}">ID Card Studio</a></div></div>`; };
  const fail = (t, h = 'Verification') => shell(`<div class="vc"><div class="vs" style="background:#64748b"><i>!</i><div><b>${esc(h)}</b><small>${esc(t)}</small></div></div></div>`);
  shell('<div class="vc"><div class="vp"><p>Jaanch ho rahi hai…</p></div></div>');
  if (!/^[a-z0-9]{20}$/.test(vid)) return fail('Ye link sahi nahi hai.', 'Invalid link');
  if (!await Cloud.init(() => {})) return fail('Service tak nahi pahunch paye. Internet check karein.', 'Connection error');
  try {
    const r = await Cloud.getRecord(vid); if (!r) return fail('Is code ka koi record nahi mila.', 'Not found');
    const today = new Date().toLocaleDateString('en-CA'), expired = /^\d{4}-\d\d-\d\d$/.test(r.expiry) && r.expiry < today;
    const st = r.status !== 'active' ? ['REVOKED', '#b91c1c', '✕', 'Ye card ab maanya nahi hai'] : expired ? ['EXPIRED', '#b45309', '!', 'Is card ki validity khatam ho gayi'] : ['VALID', '#15803d', '✓', 'Ye card maanya hai'];
    const initials = (String(r.name || '?').replace(/[^\p{L}\s]/gu, '').trim() || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const rows = [['Organization', r.org], ['ID Number', r.idno], ['Card type', r.type], ['Valid till', fmtDate(r.expiry)]].filter(x => x[1]);
    shell(`<div class="vc"><div class="vs" style="background:${st[1]}"><i>${st[2]}</i><div><b>${st[0]}</b><small>${st[3]}</small></div></div>
      <div class="vp">${/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(r.photo || '') ? `<img class="av ph" alt="" src="${r.photo}" ${st[0] !== 'VALID' ? 'style="filter:grayscale(1)"' : ''}>` : `<div class="av" ${st[0] !== 'VALID' ? 'style="background:#94a3b8;box-shadow:none"' : ''}>${esc(initials)}</div>`}<h1>${esc(r.name)}</h1>${r.designation ? `<p>${esc(r.designation)}</p>` : ''}</div>
      <div class="vd">${rows.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
      <div class="vn">Checked: ${new Date().toLocaleString('en-IN')}<br>Ye jaankari card jari karne wale ne di hai. Sirf QR pehchan ka saboot nahi hai: card dikhane wale vyakti ko iske saath milaayein.</div></div>`);
  } catch (e) { fail(Cloud.message(e), 'Error'); }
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
