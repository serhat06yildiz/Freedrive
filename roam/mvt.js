// Reads Mapbox vector tiles (protobuf). readTile(buffer, wanted layer names) -> [{ name, extent, features }]
// feature: { type: 1 point | 2 line | 3 polygon, props, rings: [[[x, y], ...], ...] } in tile units.
const TD = new TextDecoder();
class PB {
  constructor(b, p = 0, e = b.length) { this.b = b; this.p = p; this.e = e; }
  num() { let v = 0, m = 1, c; do { c = this.b[this.p++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }
  sub() { const n = this.num(), s = new PB(this.b, this.p, this.p + n); this.p += n; return s; }
  str() { const n = this.num(), s = TD.decode(this.b.subarray(this.p, this.p + n)); this.p += n; return s; }
  skip(w) { if (w === 0) this.num(); else if (w === 1) this.p += 8; else if (w === 2) { const n = this.num(); this.p += n; } else if (w === 5) this.p += 4; else throw new Error('broken map tile'); }
  each(f) { while (this.p < this.e) { const t = this.num(); if (f(Math.floor(t / 8), t & 7) === false) this.skip(t & 7); } }
  all() { const o = []; while (this.p < this.e) o.push(this.num()); return o; }
}
const zz = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
function value(p) {
  let v = null; const d = new DataView(p.b.buffer, p.b.byteOffset);
  p.each((f) => { if (f === 1) v = p.str(); else if (f === 2) { v = d.getFloat32(p.p, true); p.p += 4; } else if (f === 3) { v = d.getFloat64(p.p, true); p.p += 8; } else if (f === 4 || f === 5) v = p.num(); else if (f === 6) v = zz(p.num()); else if (f === 7) v = !!p.num(); else return false; });
  return v;
}
function rings(c) {
  const out = []; let x = 0, y = 0, r = null;
  for (let i = 0; i < c.length;) {
    const cmd = c[i] & 7, n = c[i] >> 3; i++;
    if (cmd === 7) { if (r) r.push(r[0].slice()); continue; }
    for (let k = 0; k < n; k++) { x += zz(c[i++]); y += zz(c[i++]); if (cmd === 1) out.push(r = []); r.push([x, y]); }
  }
  return out;
}
export function readTile(buf, want) {
  const root = new PB(new Uint8Array(buf)), out = [];
  root.each((f) => {
    if (f !== 3) return false;
    const L = root.sub(), keys = [], vals = [], feats = []; let name = '', extent = 4096;
    L.each((k) => { if (k === 1) name = L.str(); else if (k === 2) feats.push(L.sub()); else if (k === 3) keys.push(L.str()); else if (k === 4) vals.push(value(L.sub())); else if (k === 5) extent = L.num(); else return false; });
    if (want && !want.includes(name)) return;
    out.push({ name, extent, features: feats.map((p) => { let type = 0, tags = [], geo = []; p.each((k) => { if (k === 2) tags = p.sub().all(); else if (k === 3) type = p.num(); else if (k === 4) geo = p.sub().all(); else return false; }); const props = {}; for (let i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]]; return { type, props, rings: rings(geo) }; }) });
  });
  return out;
}
// The same, one feature at a time, for whoever has to stop now and then (squares.js): { name, extent, type, props, rings }
export function* walkTile(buf, want) {
  const root = new PB(new Uint8Array(buf));
  while (root.p < root.e) {
    const t = root.num(); if (Math.floor(t / 8) !== 3) { root.skip(t & 7); continue; } const L = root.sub(), keys = [], vals = [], feats = []; let name = '', extent = 4096;
    L.each((k) => { if (k === 1) name = L.str(); else if (k === 2) feats.push(L.sub()); else if (k === 3) keys.push(L.str()); else if (k === 4) vals.push(value(L.sub())); else if (k === 5) extent = L.num(); else return false; });
    if (!want.includes(name)) continue;
    for (const p of feats) { let type = 0, tags = [], geo = []; p.each((k) => { if (k === 2) tags = p.sub().all(); else if (k === 3) type = p.num(); else if (k === 4) geo = p.sub().all(); else return false; }); const props = {}; for (let i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]]; yield { name, extent, type, props, rings: rings(geo) }; }
  }
}
