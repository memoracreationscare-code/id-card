/* One canvas renderer for preview, export and bulk, so output always matches the screen */
const FIELDS = [
  ['name','Full Name','text'],['photo','Profile Photo','image'],['father',"Father's Name",'text'],['mother',"Mother's Name",'text'],
  ['dob','Date of Birth','date'],['gender','Gender','select',['','Male','Female','Other']],['blood','Blood Group','select',['','A+','A-','B+','B-','AB+','AB-','O+','O-']],
  ['idno','ID Number','text'],['org','Organization / Hospital Name','text'],['orgaddress','Hospital Address (hospital cards)','textarea'],['orgphone','Hospital Mobile No. (hospital cards)','tel'],['designation','Designation / Class','text'],['department','Department','text'],
  ['phone','Phone Number','tel'],['email','Email','email'],['address','Address','textarea'],['doj','Date of Joining','date'],['expiry','Expiry Date','date'],
  ['emergency','Emergency Contact','tel'],['qr','QR Code','auto'],['barcode','Barcode','auto'],['signature','Signature','image'],['logo','Organization Logo','image']
];
const LABEL = Object.fromEntries(FIELDS.map(f => [f[0], f[1]]));
const SHORT = { idno:'ID No', department:'Dept', dob:'DOB', blood:'Blood', phone:'Phone', expiry:'Valid Till', father:'Father', mother:'Mother', gender:'Gender', email:'Email', address:'Address', doj:'Joined', emergency:'Emergency' };
const FRONT = ['idno','department','dob','blood','phone','expiry'];
const BACK = ['father','mother','gender','doj','email','emergency','address'];
// id, name, title, style, orientation, primary, accent, background, font
const TEMPLATES = [
  ['school','School ID Card','STUDENT','arc','portrait','#0f4c81','#f4b400','#ffffff','Trebuchet MS'],
  ['college','College ID Card','COLLEGE','band','landscape','#6b1d2f','#c9a227','#fffdf7','Georgia'],
  ['student','Student ID Card','STUDENT','wave','portrait','#4338ca','#22d3ee','#ffffff','Verdana'],
  ['employee','Employee ID Card','EMPLOYEE','side','landscape','#0f766e','#f97316','#ffffff','Segoe UI'],
  ['company','Company ID Card','COMPANY','diagonal','portrait','#111827','#38bdf8','#ffffff','Segoe UI'],
  ['staff','Staff ID Card','STAFF','split','landscape','#14532d','#a3e635','#f8faf5','Arial'],
  ['teacher','Teacher ID Card','TEACHER','frame','portrait','#7c2d12','#d97706','#fffaf0','Georgia'],
  ['visitor','Visitor ID Card','VISITOR','stripes','landscape','#b91c1c','#facc15','#ffffff','Arial'],
  ['hospital','Hospital Staff ID Card','MEDICAL STAFF','cross','portrait','#0369a1','#e11d48','#ffffff','Verdana'],
  ['custom','Custom ID Card','ID CARD','dots','landscape','#6d28d9','#ec4899','#ffffff','Segoe UI']
].map(([id,name,title,style,orientation,primary,accent,bg,font]) => ({ id,name,title,style,orientation,primary,accent,bg,font }));
const tpl = id => TEMPLATES.find(t => t.id === id) || TEMPLATES[0];
const size = c => c.style.orientation === 'portrait' ? [638, 1011] : [1011, 638];

function newCard(tid = 'school') {
  const t = tpl(tid);
  return { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), template: t.id,
    data: {}, images: {}, enabled: Object.fromEntries(FIELDS.map(f => [f[0], true])),
    style: { deco: t.style, primary: t.primary, accent: t.accent, bg: t.bg, font: t.font, textScale: 1, orientation: t.orientation, title: t.title, terms: 'This card is the property of the organization. If found, please return it to the address of the issuing organization.' },
    layout: { front: {}, back: {} }, props: { front: {}, back: {} }, extras: [] };
}

/* hospital designs: name, address and mobile number in the header */
const isMed = card => /^med\d$/.test(card.style.deco || tpl(card.template).style);
function medDefaults(p, side) {
  const header = p ? { logo:[28,34,108,108], org:[148,30,466,66], orgaddress:[148,100,466,66], orgphone:[148,170,466,34] }
    : { logo:[30,30,112,112], org:[160,20,820,60], orgaddress:[160,82,820,40], orgphone:[160,126,820,32] };
  if (side === 'front') return Object.assign(header, p
    ? { title:[120,238,398,42], photo:[204,296,230,276], name:[30,590,578,54], designation:[30,644,578,34], fields:[62,690,514,204], barcode:[36,906,330,80], signature:[424,896,184,94] }
    : { title:[40,186,230,40], photo:[40,240,230,276], name:[300,184,670,56], designation:[300,242,670,34], fields:[300,288,670,230], barcode:[300,532,380,82], signature:[790,524,180,94] });
  return Object.assign(header, p ? { fields:[50,256,538,360], qr:[199,632,240,240], terms:[50,884,538,96] } : { fields:[46,190,610,320], qr:[716,215,250,250], terms:[46,524,919,84] });
}
/* single-sided designs: everything on the front */
const isSingle = card => /^one\d$/.test(card.style.deco || tpl(card.template).style);
const sidesOf = card => isSingle(card) ? ['front'] : ['front', 'back'];
const SINGLE = ['idno','department','father','dob','blood','phone','emergency','expiry','address'];
function singleDefaults(p) {
  return p ? { logo:[26,32,104,104], org:[142,30,472,62], orgaddress:[142,96,472,46], orgphone:[142,148,472,30], title:[139,210,360,38],
      photo:[229,256,180,212], name:[30,478,578,46], designation:[30,524,578,28], fields:[52,558,540,288], qr:[26,852,138,138], barcode:[180,896,262,74], signature:[458,890,156,90] }
    : { logo:[28,26,108,108], org:[150,18,832,58], orgaddress:[150,76,832,38], orgphone:[150,116,832,30], photo:[38,188,220,262], title:[38,464,220,36],
      qr:[90,504,116,116], name:[290,182,690,54], designation:[290,236,690,32], fields:[290,276,694,250], barcode:[290,540,360,76], signature:[802,534,178,86] };
}
function defaults(card, side) {
  if (isSingle(card)) { const [w, h] = size(card); return singleDefaults(w < h); }
  const [W, H] = size(card), p = W < H, st = card.style.deco || tpl(card.template).style;
  if (isMed(card)) return medDefaults(p, side);
  if (side === 'front') {
    if (p) return { logo:[34,34,108,108], org:[158,40,450,68], title:[158,108,450,38], photo:[204,188,230,278], name:[30,482,578,58], designation:[30,540,578,36], fields:[62,590,514,270], barcode:[40,875,330,92], signature:[410,868,190,104] };
    const x = st === 'side' ? 90 : 0;
    return { logo:[30+x,24,100,100], org:[146+x,32,620-x,56], title:[146+x,88,620-x,34], photo:[40+x,172,230,278], name:[296+x,166,674-x,58], designation:[296+x,226,674-x,36], fields:[296+x,276,674-x,230], barcode:[296+x,522,380,88], signature:[790,510,180,104] };
  }
  if (p) return { org:[30,34,578,56], fields:[50,225,538,365], qr:[199,610,240,240], terms:[50,866,538,110] };
  return { org:[30,24,951,60], fields:[st === 'side' ? 110 : 46,200,st === 'side' ? 580 : 610,305], qr:[710,215,250,250], terms:[46,520,919,90] };
}
const measure = document.createElement('canvas').getContext('2d');
const BUILTIN_TEXT = ['org','title','name','designation','terms'];
const fieldText = (card, f) => ['dob','doj','expiry'].includes(f) ? fmtDate(card.data[f]) : card.data[f];
const propsOf = (card, side, key) => (card.props?.[side] || {})[key] || {};

/* every movable thing on one side, bottom layer first */
function boxes(card, side) {
  const d = defaults(card, side), out = {};
  const add = (key, rect, extra) => { const p = propsOf(card, side, key); if (p.hidden) return; const [x, y, w, h] = card.layout[side][key] || rect; out[key] = { ...p, ...extra, x, y, w, h }; };
  for (const k in d) {
    if (k === 'org' && !card.enabled.org) continue;
    if ((k === 'orgaddress' || k === 'orgphone') && (!card.enabled[k] || !card.data[k])) continue;
    if (['logo','photo','name','designation','barcode','signature','qr'].includes(k) && !card.enabled[k]) continue;
    if (k !== 'fields') { add(k, d[k]); continue; }
    const [fx, fy, fw, fh] = card.layout[side].fields || d.fields;
    const list = (isSingle(card) ? SINGLE : side === 'front' ? FRONT : BACK).filter(f => card.enabled[f] && card.data[f]), k2 = card.style.textScale, F = card.style.font;
    const lw = Math.min(fw * .34, 190 * Math.max(1, k2));
    let fs = (side === 'front' ? 27 : 28) * k2, lines;
    for (;; fs -= 1) {
      measure.font = `500 ${fs}px "${F}", sans-serif`;
      lines = list.map(f => wrap(measure, fieldText(card, f), fw - lw).slice(0, f === 'address' ? 4 : 2).length);
      if (lines.reduce((n, c) => n + c * fs * 1.22 + fs * .22, 0) <= fh || fs <= 13) break;
    }
    let y = fy;
    list.forEach((f, i) => { const h = lines[i] * fs * 1.22 + fs * .22; add('f:' + f, [fx, Math.round(y), fw, Math.round(h)], { field: f, fs, lw }); y += h; });
  }
  for (const e of card.extras || []) if (e.side === side) add(e.id, [e.x, e.y, e.w, e.h], { extra: e });
  return Object.fromEntries(Object.entries(out).sort((p, q) => (p[1].z || 0) - (q[1].z || 0)));
}

const imgCache = new Map();
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (!imgCache.has(src)) imgCache.set(src, new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
  return imgCache.get(src);
}
const fmtDate = v => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : (v || ''); };

function fit(g, text, x, y, w, px, font, weight, color, align = 'center', min = 12) {
  g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
  let s = px; const f = () => `${weight} ${s}px "${font}", sans-serif`;
  g.font = f(); while (g.measureText(text).width > w && s > min) { s -= 1; g.font = f(); }
  let t = text; if (g.measureText(t).width > w) { while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); t += '…'; }
  g.fillText(t, align === 'center' ? x + w / 2 : x, y);
}
function wrap(g, text, w) {
  const lines = []; let line = '';
  for (let word of String(text).split(/\s+/)) {
    while (g.measureText(word).width > w && word.length > 1) { let n = word.length; while (n > 1 && g.measureText(word.slice(0, n)).width > w) n--; if (line) { lines.push(line); line = ''; } lines.push(word.slice(0, n)); word = word.slice(n); }
    const t = line ? line + ' ' + word : word;
    if (g.measureText(t).width > w && line) { lines.push(line); line = word; } else line = t;
  }
  if (line) lines.push(line); return lines;
}

function decorate(g, card, side, W, H) {
  const { primary: P, accent: A, bg } = card.style, st = card.style.deco || tpl(card.template).style, p = W < H;
  const hh = p ? 160 : 138;
  const rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const poly = (c, pts) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); };
  rect(bg, 0, 0, W, H);
  if (/^one\d$/.test(st)) {
    const top = p ? 196 : 160;
    if (tpl(card.template).category === 'Medical') { g.save(); g.globalAlpha = .05; rect(P, W * .5 - 45, H * .62 - 130, 90, 260); rect(P, W * .5 - 130, H * .62 - 45, 260, 90); g.restore(); }
    if (st === 'one1') { rect(P, 0, 0, W, top); rect(A, 0, top, W, 8); rect(P, 0, H - 14, W, 14); g.save(); g.globalAlpha = .12; g.fillStyle = '#fff'; g.beginPath(); g.arc(W - 20, 0, top * .75, 0, 7); g.fill(); g.restore(); }
    else if (st === 'one2') {
      const gr = g.createLinearGradient(0, 0, W, top); gr.addColorStop(0, P); gr.addColorStop(1, A);
      g.fillStyle = A; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, top - 6); g.quadraticCurveTo(W / 2, top + 34, 0, top - 6); g.fill();
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, top - 16); g.quadraticCurveTo(W / 2, top + 22, 0, top - 16); g.fill();
      poly(P, [[W, H], [W, H - 18], [W * .55, H]]); poly(A, [[0, H], [0, H - 14], [W * .4, H]]);
    } else { rect(P, 0, 0, W, 14); rect(P, 0, top - 5, W * .68, 5); rect(A, W * .68, top - 5, W * .32, 5); rect(P, 0, top, 10, H - top); rect(P, 0, H - 12, W, 12); }
    return;
  }
  if (/^med\d$/.test(st)) {
    const top = p ? 222 : 170, cross = (x, y, u, c, alpha) => { g.save(); g.globalAlpha = alpha; rect(c, x - u / 2, y - u * 1.5, u, u * 3); rect(c, x - u * 1.5, y - u / 2, u * 3, u); g.restore(); };
    cross(W / 2, H * .64, p ? 100 : 80, P, .05);
    if (st === 'med1') { rect(P, 0, 0, W, top); rect(A, 0, top, W, 9); rect(P, 0, H - 14, W, 14); cross(W - 30, 26, 10, '#ffffff', .35); }
    else if (st === 'med2') {
      const gr = g.createLinearGradient(0, 0, W, top); gr.addColorStop(0, P); gr.addColorStop(1, A);
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, top - 6); g.quadraticCurveTo(W / 2, top + 30, 0, top - 6); g.fill();
      g.strokeStyle = A; g.lineWidth = 4; g.beginPath(); const y = H - 14;
      [[0,0],[W*.36,0],[W*.40,-8],[W*.44,0],[W*.48,-22],[W*.52,10],[W*.56,0],[W,0]].forEach(([x, dy], i) => i ? g.lineTo(x, y + dy) : g.moveTo(x, y + dy)); g.stroke();
    } else { rect(P, 0, 0, W, 16); rect(A, 0, top - 4, W, 5); rect(P, 0, H - 22, W, 22); rect(A, 0, H - 28, W, 6); }
    return;
  }
  const curve = (c, base, dip) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, base); g.quadraticCurveTo(W / 2, base + dip, 0, base); g.fill(); };
  if (st === 'arc') { curve(A, hh + 4, 46); curve(P, hh - 8, 40); rect(P, 0, H - 24, W, 24); }
  else if (st === 'band') { rect(P, 0, 0, W, hh); rect(A, 0, hh, W, 10); rect(A, 0, H - 16, W, 6); rect(P, 0, H - 10, W, 10); }
  else if (st === 'wave') { const gr = g.createLinearGradient(0, 0, W, hh); gr.addColorStop(0, P); gr.addColorStop(1, A);
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, hh - 4); g.bezierCurveTo(W * .65, hh + 55, W * .35, hh - 45, 0, hh + 14); g.fill();
    g.beginPath(); g.moveTo(0, H); g.lineTo(0, H - 26); g.bezierCurveTo(W * .35, H - 60, W * .65, H, W, H - 34); g.lineTo(W, H); g.fill(); }
  else if (st === 'side') { rect(P, 0, 0, W, hh); rect(P, 0, 0, p ? 26 : 70, H); rect(A, p ? 26 : 70, 0, 10, H); }
  else if (st === 'diagonal') { poly(P, [[0,0],[W,0],[W,hh-10],[0,hh+40]]); poly(A, [[0,hh+40],[W,hh-10],[W,hh+6],[0,hh+56]]); poly(P, [[W,H],[W,H-70],[W-260,H]]); poly(A, [[W,H-70],[W,H-86],[W-320,H],[W-260,H]]); }
  else if (st === 'split') { rect(P, 0, 0, W, hh); poly(A, [[W*.78,0],[W*.83,0],[W*.75,hh],[W*.70,hh]]); poly(A, [[W*.86,0],[W*.89,0],[W*.81,hh],[W*.78,hh]]); rect(P, 0, H - 14, W, 14); }
  else if (st === 'frame') { rect(P, 18, 18, W - 36, hh - 18); g.strokeStyle = P; g.lineWidth = 8; g.strokeRect(10, 10, W - 20, H - 20); g.strokeStyle = A; g.lineWidth = 3; g.strokeRect(20, 20, W - 40, H - 40); }
  else if (st === 'stripes') { rect(P, 0, 0, W, hh); g.save(); g.beginPath(); g.rect(0, hh, W, 16); g.rect(0, H - 18, W, 18); g.clip(); rect(A, 0, 0, W, H); for (let x = -H; x < W + H; x += 46) poly('#111', [[x,0],[x+22,0],[x+22-H,H],[x-H,H]]); g.restore(); }
  else if (st === 'cross') { rect(P, 0, 0, W, hh); rect(A, 0, hh, W, 8); g.save(); g.globalAlpha = .07; rect(P, W/2-55, H/2-150, 110, 300); rect(P, W/2-150, H/2-55, 300, 110); g.restore(); rect(P, 0, H - 20, W, 20); }
  else { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, P); gr.addColorStop(1, A); rect(gr, 0, 0, W, hh); g.fillStyle = 'rgba(255,255,255,.18)'; for (let x = 16; x < W; x += 34) for (let y = 16; y < hh; y += 34) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); } rect(gr, 0, H - 14, W, 14); }
}
const isDark = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 128; };

function verifyText(card, settings) {
  if (card.vid) return SITE_URL + '?v=' + card.vid;
  const id = card.data.idno || card.id; const base = (settings.verifyUrl || '').trim();
  return base ? base + (base.includes('?') ? '&' : '?') + 'id=' + encodeURIComponent(id) : 'ID:' + id;
}

async function render(canvas, card, side, scale, settings) {
  const [W, H] = size(card), s = card.style, F = s.font, k = s.textScale;
  const [photo, logo, sign] = await Promise.all(['photo','logo','signature'].map(n => loadImg(card.images[n])));
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale;
  const g = cv.getContext('2d'); g.scale(scale, scale); g.imageSmoothingQuality = 'high';
  decorate(g, card, side, W, H);
  const b = boxes(card, side), d = card.data;
  const ink = isDark(s.bg) ? '#f8fafc' : '#111827', muted = isDark(s.bg) ? '#cbd5e1' : '#4b5563';
  const med = isMed(card), deco = s.deco || tpl(card.template).style;
  const single = isSingle(card), head = (med && deco === 'med3') || deco === 'one3' ? (isDark(s.bg) ? '#f8fafc' : s.primary) : isDark(s.primary) ? '#ffffff' : '#111827';
  const nameColor = isDark(s.bg) === isDark(s.primary) ? ink : s.primary;
  const contain = (img, r) => { const q = Math.min(r.w / img.width, r.h / img.height), w = img.width * q, h = img.height * q; g.drawImage(img, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h); };
  const hold = (r, text) => { g.fillStyle = '#e5e7eb'; g.fillRect(r.x, r.y, r.w, r.h); fit(g, text, r.x + 4, r.y + r.h / 2, r.w - 8, 24, F, 600, '#6b7280'); };
  const extraImgs = new Map(await Promise.all((card.extras || []).filter(e => e.type === 'image').map(async e => [e.id, await loadImg(e.src)])));
  for (const [key, r] of Object.entries(b)) {
    g.save();
    g.translate(r.x + r.w / 2, r.y + r.h / 2); g.rotate((r.rot || 0) * Math.PI / 180); g.translate(-r.x - r.w / 2, -r.y - r.h / 2);
    g.globalAlpha = r.opacity ?? 1;
    drawItem(key, r);
    g.restore();
  }
  function drawItem(key, r) {
    const k = s.textScale * (r.size || 1), tone = c => r.color || c;
    if (r.extra) {
      const e = r.extra;
      if (e.type === 'rect') { g.fillStyle = r.color || s.accent; g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, 10); g.fill(); }
      else if (e.type === 'image') { const im = extraImgs.get(e.id); if (im) contain(im, r); }
      else {
        let fs = 34 * (r.size || 1), lines;
        for (;; fs--) { g.font = `${r.bold ? 800 : 500} ${fs}px "${F}", sans-serif`; lines = String(e.text || ' ').split('\n').flatMap(t => wrap(g, t, r.w)); if (lines.length * fs * 1.25 <= r.h || fs <= 10) break; }
        const al = r.align || 'center'; g.fillStyle = r.color || ink; g.textAlign = al; g.textBaseline = 'middle';
        lines.forEach((l, i) => g.fillText(l, al === 'left' ? r.x : al === 'right' ? r.x + r.w : r.x + r.w / 2, r.y + r.h / 2 + (i - (lines.length - 1) / 2) * fs * 1.25));
      }
      return;
    }
    if (key === 'orgaddress') {
      let fs = r.h * (W < H ? .36 : .6) * k, lines;
      for (;; fs--) { g.font = `500 ${fs}px "${F}", sans-serif`; lines = wrap(g, d.orgaddress, r.w); if (lines.length * fs * 1.2 <= r.h || fs <= 11) break; }
      g.fillStyle = tone(head); g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, r.x + r.w / 2, r.y + r.h / 2 + (i - (lines.length - 1) / 2) * fs * 1.2));
    }
    else if (key === 'orgphone') fit(g, 'Mob: ' + d.orgphone, r.x, r.y + r.h / 2, r.w, r.h * .74 * k, F, 800, tone(head));
    else if (key === 'title' && (med || single)) { g.fillStyle = s.accent; g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, r.h / 2); g.fill(); fit(g, s.title, r.x + 12, r.y + r.h / 2, r.w - 24, r.h * .58 * k, F, 800, r.color || (isDark(s.accent) ? '#ffffff' : '#111827')); }
    else if (key === 'org') fit(g, (d.org || (med ? 'Hospital Name' : 'Organization Name')).toUpperCase(), r.x, r.y + r.h / 2, r.w, r.h * .66 * k, F, 800, tone(head));
    else if (key === 'title') fit(g, s.title, r.x, r.y + r.h / 2, r.w, r.h * .7 * k, F, 600, tone(head));
    else if (key === 'logo') { if (logo) contain(logo, r); else { g.fillStyle = '#fff'; g.beginPath(); g.arc(r.x + r.w/2, r.y + r.h/2, Math.min(r.w, r.h)/2, 0, 7); g.fill(); fit(g, 'LOGO', r.x, r.y + r.h/2, r.w, r.h*.22, F, 700, '#9ca3af'); } }
    else if (key === 'photo') {
      g.save(); g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, 18); g.clip();
      if (photo) { const q = Math.max(r.w / photo.width, r.h / photo.height), w = photo.width * q, h = photo.height * q; g.drawImage(photo, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h); } else hold(r, 'PHOTO');
      g.restore(); g.strokeStyle = s.accent; g.lineWidth = 6; g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, 18); g.stroke();
    }
    else if (key === 'name') fit(g, d.name || 'Full Name', r.x, r.y + r.h / 2, r.w, r.h * .76 * k, F, 800, tone(nameColor), size(card)[0] > 700 ? 'left' : 'center');
    else if (key === 'designation') { if (d.designation) fit(g, d.designation, r.x, r.y + r.h / 2, r.w, r.h * .76 * k, F, 600, tone(muted), W > 700 ? 'left' : 'center'); }
    else if (r.field) {
      const f = r.field, fs = r.fs * (r.size || 1), lw = Math.min(r.lw * (r.size || 1), r.w * .5);
      g.font = `500 ${fs}px "${F}", sans-serif`;
      const lines = wrap(g, fieldText(card, f), r.w - lw).slice(0, Math.max(1, Math.round(r.h / (fs * 1.22))));
      fit(g, (card.style.labels?.[f] || SHORT[f]) + ':', r.x, r.y + fs * .6, lw - 8, fs, F, 700, tone(nameColor), 'left');
      g.font = `500 ${fs}px "${F}", sans-serif`; g.fillStyle = tone(ink); g.textAlign = 'left';
      lines.forEach((ln, n) => g.fillText(ln, r.x + lw, r.y + fs * .6 + n * fs * 1.22));
    }
    else if (key === 'barcode') {
      const pat = code128(d.idno || ''); g.fillStyle = '#fff'; g.fillRect(r.x, r.y, r.w, r.h);
      if (!pat) { hold(r, 'Barcode: ID Number daalein'); return; }
      const total = [...pat].reduce((a, c) => a + +c, 0) + 20, u = r.w / total; let x = r.x + 10 * u;
      g.fillStyle = '#000';
      [...pat].forEach((c, i) => { if (i % 2 === 0) g.fillRect(x, r.y + 5, +c * u, r.h - 30); x += +c * u; });
      fit(g, d.idno, r.x, r.y + r.h - 13, r.w, 20, 'Courier New', 700, '#000');
    }
    else if (key === 'signature') {
      g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(r.x, r.y, r.w, r.h);
      if (sign) contain(sign, { x: r.x + 4, y: r.y + 4, w: r.w - 8, h: r.h - 32 });
      g.fillStyle = '#6b7280'; g.fillRect(r.x + 10, r.y + r.h - 27, r.w - 20, 1.5); fit(g, 'Authorised Signature', r.x, r.y + r.h - 13, r.w, 18, F, 500, '#374151');
    }
    else if (key === 'qr') {
      let m; try { m = QR.encode(verifyText(card, settings)); } catch (e) { hold(r, 'QR text too long'); return; }
      const side2 = Math.min(r.w, r.h), u = side2 / (m.length + 8), ox = r.x + (r.w - side2) / 2, oy = r.y + (r.h - side2) / 2;
      g.fillStyle = '#fff'; g.fillRect(ox, oy, side2, side2);
      g.fillStyle = settings.qrColor && isDark(settings.qrColor) ? settings.qrColor : '#000000';
      m.forEach((row, y) => row.forEach((v, x) => { if (v) g.fillRect(ox + (x + 4) * u, oy + (y + 4) * u, u + .25, u + .25); }));
    }
    else if (key === 'terms') {
      let fs = 20 * k, lines; for (;; fs--) { g.font = `400 ${fs}px "${F}", sans-serif`; lines = wrap(g, s.terms, r.w); if (lines.length * fs * 1.3 <= r.h || fs <= 11) break; }
      g.fillStyle = tone(muted); g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, r.x + r.w / 2, r.y + fs * .7 + i * fs * 1.3));
    }
  }
  canvas.width = cv.width; canvas.height = cv.height; canvas.getContext('2d').drawImage(cv, 0, 0);
  return canvas;
}
