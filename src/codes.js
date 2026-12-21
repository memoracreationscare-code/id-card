/* QR (byte mode, versions 1-10, EC level M) and Code128-B, no external libraries */
const QR = (() => {
  // [ecPerBlock, blocks1, data1, blocks2, data2] for level M
  const T = [[10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],[16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]];
  const ALIGN = [[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  function rs(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) { const g = gen.concat(0); for (let j = 0; j < gen.length; j++) g[j + 1] ^= mul(gen[j], EXP[i]); gen = g; }
    const res = data.concat(Array(n).fill(0));
    for (let i = 0; i < data.length; i++) { const c = res[i]; if (c) for (let j = 0; j < gen.length; j++) res[i + j] ^= mul(gen[j], c); }
    return res.slice(data.length);
  }
  function encode(text) {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 0, t, cap;
    for (; v < 10; v++) { t = T[v]; cap = t[1] * t[2] + t[3] * t[4]; if (4 + (v < 9 ? 8 : 16) + bytes.length * 8 <= cap * 8) break; }
    if (v === 10) throw new Error('QR text bahut lamba hai (max ~210 characters)');
    const bits = [], put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    put(4, 4); put(bytes.length, v < 9 ? 8 : 16); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; cw.length < cap; p++) cw.push(p % 2 ? 17 : 236);
    const blocks = [], ecs = []; let off = 0;
    for (let b = 0; b < t[1] + t[3]; b++) { const len = b < t[1] ? t[2] : t[4]; const d = cw.slice(off, off + len); off += len; blocks.push(d); ecs.push(rs(d, t[0])); }
    const all = [];
    for (let i = 0; i < Math.max(t[2], t[4]); i++) blocks.forEach(b => { if (i < b.length) all.push(b[i]); });
    for (let i = 0; i < t[0]; i++) ecs.forEach(e => all.push(e[i]));
    const ver = v + 1, n = 17 + 4 * ver;
    const m = Array.from({ length: n }, () => Array(n).fill(null));
    const set = (r, c, val) => { if (r >= 0 && c >= 0 && r < n && c < n) m[r][c] = val ? 1 : 0; };
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([r, c]) => {
      for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++)
        set(r + i, c + j, (i >= 0 && i <= 6 && (j === 0 || j === 6)) || (j >= 0 && j <= 6 && (i === 0 || i === 6)) || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
    });
    ALIGN[v].forEach(r => ALIGN[v].forEach(c => {
      if (m[r][c] !== null) return;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    }));
    for (let i = 8; i < n - 8; i++) { if (m[6][i] === null) set(6, i, i % 2 === 0); if (m[i][6] === null) set(i, 6, i % 2 === 0); }
    // reserve format + version areas
    const fmtPos = [];
    for (let i = 0; i < 15; i++) {
      const a = i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : [n - 15 + i, 8];
      const b = i < 8 ? [8, n - 1 - i] : i < 9 ? [8, 7] : [8, 14 - i];
      fmtPos.push([a, b]); set(a[0], a[1], 0); set(b[0], b[1], 0);
    }
    set(n - 8, 8, 1);
    if (ver >= 7) {
      let rem = ver; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
      const vb = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) { const bit = (vb >> i) & 1, a = Math.floor(i / 3), b = n - 11 + i % 3; set(a, b, bit); set(b, a, bit); }
    }
    const fn = m.map(r => r.map(x => x !== null));
    let k = 0, up = true;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let i = 0; i < n; i++) {
        const r = up ? n - 1 - i : i;
        for (let c = col; c > col - 2; c--) if (!fn[r][c]) {
          let bit = k < all.length * 8 ? (all[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++;
          if ((r + c) % 2 === 0) bit ^= 1; // mask 0
          m[r][c] = bit;
        }
      }
      up = !up;
    }
    let data = 0; // level M = 00, mask 0
    let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const fmt = ((data << 10) | rem) ^ 0x5412;
    fmtPos.forEach(([a, b], i) => { const bit = (fmt >> i) & 1; m[a[0]][a[1]] = bit; m[b[0]][b[1]] = bit; });
    return m;
  }
  return { encode };
})();

const C128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112").split(' ');
function code128(text) {
  const t = String(text).replace(/[^\x20-\x7e]/g, '').slice(0, 30);
  if (!t) return '';
  const vals = [104, ...[...t].map(c => c.charCodeAt(0) - 32)];
  const sum = vals.reduce((s, v, i) => s + v * (i || 1), 0);
  vals.push(sum % 103, 106);
  return vals.map(v => C128[v]).join('');
}
