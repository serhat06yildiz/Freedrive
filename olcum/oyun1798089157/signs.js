// Names of real businesses on the houses. Which business stands where, and what it is called, comes with the map tiles while driving
// (route-data.js); what its sign looks like is ours: plain lettering, our own little pictures and colours by trade, nobody's logo.
//   tradeOf   what trade an entry of the map is, or null when it hangs out no sign
//   place     finds each business its spot on the walls of its building: [{ x, z, nx, nz, w, h, row, blade, c, name }]
//   Sheet     one picture with all the signs of a 200 m square, so that they are drawn in one go
import * as THREE from 'three';
import { up } from './brand.js';

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const code = (s) => { let k = 7; for (let i = 0; i < s.length; i++) k = (k * 31 + s.charCodeAt(i)) % 1000003; return k; };

// ---------------------------------------------------------------- trades: [small word under the name, picture, colours [board, letters, second colour], sits upstairs]
const C = {
  koyu: ['#22262b', '#f1ede4', '#c9a15a'], krem: ['#ebe5d6', '#2b2723', '#8c3b2c'], bordo: ['#6d1f26', '#f6ead8', '#e0b36a'], yesil: ['#1f4f3a', '#f2efe2', '#b9cf7a'], lacivert: ['#1d3150', '#f0f1ee', '#d9a441'], mavi: ['#2b6a8f', '#f5f5f0', '#f0c84a'],
  hardal: ['#c98f1d', '#221d14', '#5b2f16'], turuncu: ['#b9501f', '#fdf2e2', '#3a1d12'], mor: ['#4c335f', '#f3ebf5', '#d99ab8'], petrol: ['#1f5458', '#eef3ee', '#e6b25c'], beyaz: ['#e6e6e2', '#26313b', '#2b6a8f'], gul: ['#e8d3cf', '#5a2734', '#a2495d'], toprak: ['#7a4a2b', '#f7ecdc', '#e9c07c'], gri: ['#55606a', '#f3f4f2', '#d8c27a'],
};
const T = {
  yemek: ['RESTAURANT', 'catal', 'bordo koyu toprak krem'], hizli: ['DINER', 'catal', 'turuncu hardal bordo'], kafe: ['CAFE', 'fincan', 'koyu yesil krem toprak'], firin: ['BAKERY', 'ekmek', 'hardal krem toprak'], tatli: ['DESSERTS', 'dondurma', 'gul krem mor'],
  market: ['MARKET', 'sepet', 'turuncu mavi yesil lacivert'], manav: ['GREENGROCER', 'yaprak', 'yesil hardal'], kasap: ['BUTCHER', '', 'bordo krem'], bar: ['', 'kadeh', 'koyu mor petrol'], tekel: ['OFF-LICENCE', 'sise', 'koyu lacivert'],
  eczane: ['PHARMACY', 'E', 'beyaz'], saglik: ['CLINIC', 'nabiz', 'beyaz petrol', 1], dis: ['DENTIST', 'dis', 'beyaz mavi', 1], optik: ['OPTICIAN', 'gozluk', 'beyaz lacivert'], veteriner: ['VET', 'pati', 'petrol beyaz'],
  banka: ['', 'sutun', 'lacivert yesil bordo gri'], otel: ['HOTEL', 'yatak', 'lacivert koyu bordo'], berber: ['HAIRDRESSER', 'makas', 'koyu gul mor'], giyim: ['CLOTHING', 'aski', 'beyaz koyu gul'], kuyumcu: ['JEWELLER', 'elmas', 'bordo lacivert'],
  teknoloji: ['', 'telefon', 'mavi gri turuncu'], ev: ['', 'koltuk', 'petrol toprak gri'], yapi: ['', 'cekic', 'hardal gri mavi'], oto: ['', 'araba', 'gri lacivert turuncu'], kitap: ['BOOKS', 'kitap', 'yesil krem bordo'], cicek: ['FLOWERS', 'cicek', 'gul yesil'],
  spor: ['GYM', 'halter', 'koyu turuncu', 1], emlak: ['ESTATE AGENT', 'evcik', 'mavi hardal gri'], ofis: ['', 'canta', 'gri lacivert beyaz', 1], kurs: ['', 'kep', 'lacivert mavi turuncu', 1], kurum: ['', '', 'lacivert gri'], kultur: ['', 'perde', 'bordo mor koyu'], temizlik: ['DRY CLEANING', 'aski', 'mavi beyaz'], evcil: ['PET SHOP', 'pati', 'turuncu yesil'], seyahat: ['TRAVEL', 'bavul', 'mavi turuncu', 1], dukkan: ['', '', 'gri koyu krem petrol'],
};
const BY = {}; for (const [k, l] of Object.entries({
  yemek: 'restaurant food_court', hizli: 'fast_food', kafe: 'cafe coffee tea', firin: 'bakery pastry', tatli: 'confectionery chocolate ice_cream', market: 'supermarket convenience grocery general wholesale frozen_food deli delicatessen dairy kiosk newsagent', manav: 'greengrocer farm', kasap: 'butcher seafood', bar: 'bar pub nightclub biergarten beer', tekel: 'alcohol beverages wine alcohol_shop tobacco',
  eczane: 'pharmacy', saglik: 'clinic doctors nursing_home hearing_aids medical_supply physician', dis: 'dentist', optik: 'optician', veteriner: 'veterinary', banka: 'bank bureau_de_change', otel: 'hotel motel guest_house hostel bed_and_breakfast lodging', berber: 'hairdresser beauty cosmetics perfumery massage chemist', giyim: 'clothes clothing_store boutique shoes bag fabric fashion_accessories tailor accessories baby_goods leather', kuyumcu: 'jewelry watches',
  teknoloji: 'mobile_phone electronics computer hifi telecommunication video_games camera photo copyshop', ev: 'furniture interior_decoration carpet kitchen bed curtain houseware antiques lamps lighting bathroom_furnishing appliance', yapi: 'hardware doityourself paint trade glaziery tiles building_materials electrical garden_centre locksmith', oto: 'car car_repair car_parts tyres motorcycle bicycle car_rental car_wash', kitap: 'books stationery library music musical_instrument toys gift', cicek: 'florist',
  spor: 'gym fitness_centre sports sports_centre outdoor fitness', emlak: 'estate_agent', ofis: 'company lawyer insurance accountant architect it consulting notary financial tax_advisor engineer advertising_agency construction_company logistics', kurs: 'kindergarten language_school driving_school educational_institution music_school prep_school university college', kurum: 'townhall town_hall courthouse community_centre public_building post_office police fire_station government social_facility post diplomatic', kultur: 'theatre cinema museum arts_centre gallery art_gallery', temizlik: 'laundry dry_cleaning', evcil: 'pet', seyahat: 'travel_agency travel_agent',
})) for (const s of l.split(' ')) BY[s] = k;
const NONE = new Set(['political_party', 'religion', 'erotic', 'weapons', 'vacant', 'mall', 'department_store', 'quango']);
export function tradeOf(cls, sub) { if (NONE.has(sub)) return null; return BY[sub] || BY[cls] || (cls === 'shop' ? 'dukkan' : cls === 'office' ? 'ofis' : null); }
export const roadside = (c) => ['yemek', 'hizli', 'kafe', 'firin', 'tatli', 'market', 'manav', 'kasap', 'otel', 'oto', 'dukkan', 'yapi', 'ev'].includes(c);
export const tidy = (s) => { let n = String(s || '').replace(/\s+/g, ' ').trim(); if (n.length > 28) n = n.replace(/^(T\.? ?C\.? |Türkiye Cumhuriyeti )/i, ''); if (n.length > 42) { const q = n.slice(0, 42), k = q.lastIndexOf(' '); n = (k > 14 ? q.slice(0, k) : q).replace(/[\s,–-]+$/, ''); } return n; };

// ---------------------------------------------------------------- where on the building
// b: a building of city.js with b.biz = [{ c, name, x, z, rank }]; way(x, z): how far the nearest street is from a fixed position, shut(x, z): is there a house in the way
export function place(b, way, shut) {
  const n = b.P.length, E = [], out = [], floors = b.type === 'depo' || b.type === 'kulube' ? 0 : Math.min(3, b.fl - 1);
  for (let i = 0; i < n; i++) {
    const a = b.P[i], e = b.P[(i + 1) % n], len = Math.hypot(e[0] - a[0], e[1] - a[1]); if (len < 2.4) continue; const tx = (e[0] - a[0]) / len, tz = (e[1] - a[1]) / len, nx = tz, nz = -tx; let d = 60;
    for (let k = 0, m = Math.max(1, Math.round(len / 14)); k < m; k++) { const t = len * (k + 0.5) / m, x = a[0] + tx * t, z = a[1] + tz * t; if (!shut(x + nx * 2.6, z + nz * 2.6)) d = Math.min(d, way(x + nx * 3, z + nz * 3)); }
    E.push({ a, len, tx, tz, nx, nz, d, rows: [[], [], [], []] });
  }
  if (!E.length) return out; const best = Math.min(...E.map((q) => q.d)), alone = b.biz.length === 1 && b.area > 420;
  for (const z of b.biz.slice().sort((p, q) => p.rank - q.rank)) {
    let q = null, c = 1e9, t = 0; for (const e of E) { const s = (z.x - e.a[0]) * e.tx + (z.z - e.a[1]) * e.tz, u = Math.min(e.len, Math.max(0, s)), dist = Math.hypot(z.x - e.a[0] - e.tx * u, z.z - e.a[1] - e.tz * u), full = e.rows[0].reduce((v, r) => v + r[1] - r[0], 0) > e.len * 0.75 ? 6 : 0, k = dist + (e.d - best) * 0.8 + (e.d > 55 ? 40 : 0) + full - Math.min(12, e.len) * 0.3; if (k < c) { c = k; q = e; t = u; } }
    if (!q) continue; const L = z.name.length, big = alone && !T[z.c][3], h = big ? 1.35 : 0.74, w = Math.min(q.len - 0.3, big ? Math.min(13, 3.4 + L * 0.72) : Math.min(7.4, 1.9 + L * 0.27)); if (w < 1.8) continue;
    const from = T[z.c][3] && floors > 0 ? 1 : 0; let done = false;
    for (let r = from; r <= floors && !done; r++) for (let o = 0; o <= Math.min(q.len, 22) && !done; o += 0.8) for (const g of o ? [t - o, t + o] : [t]) {
      const m = Math.min(q.len - w / 2 - 0.12, Math.max(w / 2 + 0.12, g)), lo = m - w / 2, hi = m + w / 2; if (q.rows[r].some(([p, s]) => p < hi + 0.18 && s > lo - 0.18)) continue; q.rows[r].push([lo, hi]); done = true;
      const near = q.blades?.some((s) => Math.abs(s - hi) < 5.2), blade = r === 0 && !big && b.fl > 1 && b.type !== 'depo' && !near && q.len > 4; if (blade) (q.blades ||= []).push(hi);
      out.push({ x: q.a[0] + q.tx * m, z: q.a[1] + q.tz * m, nx: q.nx, nz: q.nz, w, h, row: r, blade, c: z.c, name: z.name, big, front: !T[z.c][3] }); break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the pictures
const tr = up, FACES = ['800 {}px system-ui, "Segoe UI", Roboto, Arial, sans-serif', '700 {}px Georgia, "Noto Serif", "Times New Roman", serif', '700 {}px "Roboto Condensed", "Arial Narrow", sans-serif-condensed, Arial, sans-serif', 'italic 700 {}px Georgia, "Noto Serif", serif', '600 {}px "Trebuchet MS", Roboto, "Noto Sans", sans-serif'];
// little pictures on a field of 24 x 24
const D = {
  catal: (g) => { for (const x of [5, 7.5, 10]) g.fillRect(x, 3, 1.3, 7); g.fillRect(5, 9, 6.3, 2); g.fillRect(7.3, 10, 1.8, 11); g.beginPath(); g.ellipse(16.6, 7.5, 2.7, 4.6, 0, 0, 7); g.fill(); g.fillRect(15.7, 11, 1.8, 10); },
  fincan: (g) => { g.fillRect(4, 9, 12, 8); g.beginPath(); g.arc(10, 16, 6, 0, 3.15); g.fill(); g.lineWidth = 1.8; g.beginPath(); g.arc(16.5, 12.5, 3, -1.5, 1.6); g.stroke(); g.fillRect(3, 21.4, 15, 1.4); g.lineWidth = 1.2; for (const x of [7.5, 12]) { g.beginPath(); g.moveTo(x, 7); g.quadraticCurveTo(x + 2, 5, x, 3); g.stroke(); } },
  ekmek: (g, k) => { g.beginPath(); g.ellipse(12, 13, 10, 6, -0.25, 0, 7); g.fill(); g.strokeStyle = k; g.lineWidth = 1.5; for (const x of [7, 11, 15]) { g.beginPath(); g.moveTo(x, 9.5); g.lineTo(x + 2.4, 13.5); g.stroke(); } },
  dondurma: (g) => { g.beginPath(); g.arc(12, 8, 5.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(7.4, 13); g.lineTo(16.6, 13); g.lineTo(12, 22); g.fill(); },
  sepet: (g, k) => { g.beginPath(); g.moveTo(3, 10); g.lineTo(21, 10); g.lineTo(18.5, 20.5); g.lineTo(5.5, 20.5); g.fill(); g.lineWidth = 1.7; g.beginPath(); g.moveTo(7, 10); g.lineTo(10.5, 3.5); g.moveTo(17, 10); g.lineTo(13.5, 3.5); g.stroke(); g.fillStyle = k; for (const x of [8, 11.4, 14.8]) g.fillRect(x, 12.3, 1.2, 5.8); },
  yaprak: (g, k) => { g.beginPath(); g.moveTo(4, 20); g.quadraticCurveTo(3, 5, 20, 4); g.quadraticCurveTo(20, 19, 6.5, 19); g.fill(); g.strokeStyle = k; g.lineWidth = 1.2; g.beginPath(); g.moveTo(4, 21); g.lineTo(15, 9); g.stroke(); },
  kadeh: (g) => { g.beginPath(); g.moveTo(4, 4); g.lineTo(20, 4); g.lineTo(12, 13); g.fill(); g.fillRect(11.2, 12, 1.6, 8); g.fillRect(7, 19.6, 10, 1.7); }, sise: (g) => { g.fillRect(10.4, 2.5, 3.2, 6); g.beginPath(); g.moveTo(10.4, 8); g.lineTo(13.6, 8); g.lineTo(16, 12); g.lineTo(16, 21.5); g.lineTo(8, 21.5); g.lineTo(8, 12); g.fill(); },
  E: (g) => { g.fillStyle = '#c42126'; g.fillRect(2, 2, 20, 20); g.fillStyle = '#fff'; g.font = '900 17px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('E', 12, 12.9); },
  nabiz: (g) => { g.lineWidth = 2; g.beginPath(); g.moveTo(2, 13); g.lineTo(7, 13); g.lineTo(9.5, 6); g.lineTo(13, 19); g.lineTo(15.5, 11); g.lineTo(17, 13); g.lineTo(22, 13); g.stroke(); }, dis: (g) => { g.beginPath(); g.moveTo(5, 8); g.quadraticCurveTo(5, 3, 9, 3.6); g.quadraticCurveTo(12, 5, 15, 3.6); g.quadraticCurveTo(19, 3, 19, 8); g.quadraticCurveTo(18.5, 13, 17, 16); g.quadraticCurveTo(15.5, 24, 14, 17); g.quadraticCurveTo(12, 12, 10, 17); g.quadraticCurveTo(8.5, 24, 7, 16); g.quadraticCurveTo(5.5, 13, 5, 8); g.fill(); },
  gozluk: (g) => { g.lineWidth = 1.9; for (const x of [6.6, 17.4]) { g.beginPath(); g.arc(x, 13, 4.2, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(10.6, 12); g.quadraticCurveTo(12, 10.4, 13.4, 12); g.stroke(); }, pati: (g) => { g.beginPath(); g.ellipse(12, 16, 5, 4.2, 0, 0, 7); g.fill(); for (const [x, y] of [[5.4, 11], [9.4, 6.6], [14.6, 6.6], [18.6, 11]]) { g.beginPath(); g.ellipse(x, y, 1.9, 2.6, 0, 0, 7); g.fill(); } },
  sutun: (g) => { g.beginPath(); g.moveTo(12, 2.5); g.lineTo(22, 8.5); g.lineTo(2, 8.5); g.fill(); for (const x of [4.2, 8.4, 13, 17.2]) g.fillRect(x, 10, 2.4, 8); g.fillRect(2, 19, 20, 2.4); }, yatak: (g) => { g.fillRect(2, 5, 2, 15); g.fillRect(2, 13, 20, 4); g.fillRect(20, 13, 2, 7); g.beginPath(); g.arc(7.4, 10, 2.2, 0, 7); g.fill(); g.fillRect(10.4, 8.6, 11.6, 3.6); },
  makas: (g) => { g.lineWidth = 1.7; for (const s of [1, -1]) { g.beginPath(); g.arc(6, 12 + s * 5, 2.8, 0, 7); g.stroke(); g.beginPath(); g.moveTo(8.3, 12 + s * 3.4); g.lineTo(21, 12 - s * 5.4); g.stroke(); } }, aski: (g) => { g.lineWidth = 1.8; g.beginPath(); g.arc(12, 6, 2.1, 2.9, 7.4); g.lineTo(12, 10.4); g.lineTo(2.6, 17); g.lineTo(21.4, 17); g.lineTo(12, 10.4); g.stroke(); },
  elmas: (g) => { g.lineWidth = 1.6; g.beginPath(); g.moveTo(7, 5); g.lineTo(17, 5); g.lineTo(21.5, 10.4); g.lineTo(12, 21); g.lineTo(2.5, 10.4); g.closePath(); g.moveTo(2.5, 10.4); g.lineTo(21.5, 10.4); g.moveTo(8.6, 10.4); g.lineTo(12, 21); g.lineTo(15.4, 10.4); g.stroke(); }, telefon: (g, k) => { g.fillRect(7, 2, 10, 20); g.fillStyle = k; g.fillRect(8.3, 4.6, 7.4, 13); g.fillRect(11, 19, 2, 1.4); },
  koltuk: (g) => { g.fillRect(6, 5, 12, 8); g.fillRect(2.4, 10, 4, 9); g.fillRect(17.6, 10, 4, 9); g.fillRect(6, 13.6, 12, 5.4); g.fillRect(4, 19, 2, 2.4); g.fillRect(18, 19, 2, 2.4); }, cekic: (g) => { g.save(); g.translate(12, 12); g.rotate(0.75); g.fillRect(-1.3, -5, 2.6, 15); g.fillRect(-6, -9, 12, 5); g.restore(); },
  araba: (g, k) => { g.beginPath(); g.moveTo(2, 17); g.lineTo(2, 12.4); g.lineTo(5, 11.6); g.lineTo(8, 7); g.lineTo(16, 7); g.lineTo(19.4, 11.6); g.lineTo(22, 12.6); g.lineTo(22, 17); g.fill(); for (const x of [7, 17]) { g.beginPath(); g.arc(x, 17, 2.7, 0, 7); g.fill(); } g.fillStyle = k; g.beginPath(); g.moveTo(7.6, 11.4); g.lineTo(9.2, 8.7); g.lineTo(11.4, 8.7); g.lineTo(11.4, 11.4); g.fill(); g.beginPath(); g.moveTo(12.8, 11.4); g.lineTo(12.8, 8.7); g.lineTo(15.2, 8.7); g.lineTo(17, 11.4); g.fill(); },
  kitap: (g, k) => { g.fillRect(3, 5, 18, 14); g.fillStyle = k; g.fillRect(11.4, 5, 1.2, 14); for (const y of [8.4, 11.4, 14.4]) { g.fillRect(5, y, 5, 1); g.fillRect(14, y, 5, 1); } }, cicek: (g, k) => { for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(12 + 4.3 * Math.cos(i * 1.047), 9.5 + 4.3 * Math.sin(i * 1.047), 2.8, 0, 7); g.fill(); } g.fillRect(11.3, 14, 1.5, 8.4); g.fillStyle = k; g.beginPath(); g.arc(12, 9.5, 2.3, 0, 7); g.fill(); },
  halter: (g) => { g.fillRect(6, 11, 12, 2); for (const [x, h] of [[2.2, 6], [4.6, 11], [17, 11], [19.4, 6]]) g.fillRect(x, 12 - h / 2, 2.2, h); }, evcik: (g, k) => { g.beginPath(); g.moveTo(12, 3); g.lineTo(22, 12); g.lineTo(19, 12); g.lineTo(19, 21); g.lineTo(5, 21); g.lineTo(5, 12); g.lineTo(2, 12); g.fill(); g.fillStyle = k; g.fillRect(10, 14.4, 4, 6.6); }, canta: (g, k) => { g.fillRect(3, 8, 18, 12); g.lineWidth = 1.7; g.strokeRect(9, 4.6, 6, 4); g.fillStyle = k; g.fillRect(3, 13, 18, 1.2); },
  kep: (g) => { g.beginPath(); g.moveTo(12, 5); g.lineTo(23, 10); g.lineTo(12, 15); g.lineTo(1, 10); g.fill(); g.beginPath(); g.moveTo(6, 13.4); g.lineTo(12, 16.4); g.lineTo(18, 13.4); g.lineTo(18, 17.4); g.quadraticCurveTo(12, 21, 6, 17.4); g.fill(); g.fillRect(20.6, 10.6, 1.3, 7); }, perde: (g) => { g.fillRect(2, 3, 20, 2.4); g.beginPath(); g.moveTo(3, 6); g.lineTo(11, 6); g.quadraticCurveTo(10, 14, 4.5, 20.5); g.lineTo(3, 20.5); g.fill(); g.beginPath(); g.moveTo(21, 6); g.lineTo(13, 6); g.quadraticCurveTo(14, 14, 19.5, 20.5); g.lineTo(21, 20.5); g.fill(); }, bavul: (g, k) => { g.fillRect(4, 7.5, 16, 13); g.lineWidth = 1.6; g.strokeRect(9, 3.6, 6, 4.4); g.fillStyle = k; g.fillRect(7, 7.5, 1.3, 13); g.fillRect(15.7, 7.5, 1.3, 13); },
};
const icon = (g, k, x, y, s, col, back) => { if (!D[k]) return; g.save(); g.translate(x, y); g.scale(s / 24, s / 24); g.fillStyle = g.strokeStyle = col; g.lineCap = g.lineJoin = 'round'; D[k](g, back); g.restore(); };
const fit = (g, face, s, z, w, min = 8) => { do g.font = face.replace('{}', z); while (g.measureText(s).width > w && (z -= 1) > min); return z; };
const look = (name, c) => { const k = code(name), t = T[c] || T.dukkan, l = t[2].split(' '), pal = C[l[k % l.length]]; return { k, t, bg: pal[0], ink: pal[1], alt: pal[2], face: FACES[(k >> 3) % FACES.length], style: (k >> 6) % 4 }; };
const says = (name, word) => { const n = tr(name); return word.split(' ').some((x) => n.includes(x.slice(0, 5))); };

function board(g, x, y, w, h, name, c) {
  const o = look(name, c), pad = h * 0.16, eczane = c === 'eczane'; let { bg, ink, alt } = o; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = bg; g.fillRect(x, y, w, h);
  const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, 'rgba(255,255,255,.10)'); l.addColorStop(0.5, 'rgba(255,255,255,0)'); l.addColorStop(1, 'rgba(0,0,0,.16)'); g.fillStyle = l; g.fillRect(x, y, w, h);
  let x0 = x + pad * 1.4, x1 = x + w - pad * 1.4; const pic = o.t[1] && w > h * 3.2 && (eczane || (o.k >> 9) % 5 < 4);
  if (o.style === 1 && !eczane) { g.fillStyle = alt; g.fillRect(x, y + h * 0.9, w, h * 0.1); } else if (o.style === 2 && !eczane) { g.strokeStyle = alt; g.lineWidth = Math.max(1, h * 0.03); g.strokeRect(x + h * 0.07, y + h * 0.07, w - h * 0.14, h * 0.86); } else if (o.style === 3 && pic && !eczane) { g.fillStyle = alt; g.fillRect(x, y, h, h); }
  if (pic) { const block = o.style === 3 && !eczane; icon(g, o.t[1], x + (block ? h * 0.17 : pad), y + h * 0.17, h * 0.66, block ? bg : alt, block ? alt : bg); x0 = x + (block ? h * 1.16 : h * 0.98); if (eczane) { icon(g, 'E', x + w - h * 0.83, y + h * 0.17, h * 0.66); x1 = x + w - h; } }
  // a squarish board: the name on two lines
  if (w < h * 4.4 && name.length > 11 && name.includes(' ')) {
    const W = name.split(' '); let cut = 1, bd = 99; for (let i = 1; i < W.length; i++) { const d = Math.abs(W.slice(0, i).join(' ').length - W.slice(i).join(' ').length); if (d < bd) { bd = d; cut = i; } } g.fillStyle = eczane ? '#b01f25' : ink; g.textAlign = 'center'; g.textBaseline = 'middle'; const a = W.slice(0, cut).join(' '), b = W.slice(cut).join(' ');
    const z = Math.min(fit(g, o.face, a, Math.round(h * 0.4), x1 - x0), fit(g, o.face, b, Math.round(h * 0.4), x1 - x0)); g.font = o.face.replace('{}', z); g.fillText(a, (x0 + x1) / 2, y + h * 0.31, x1 - x0); g.fillText(b, (x0 + x1) / 2, y + h * 0.7, x1 - x0); g.restore(); return;
  }
  const word = o.t[0] && !says(name, o.t[0]) && (o.k >> 12) % 3 < 2 && h > 36 ? o.t[0] : '', cx = (x0 + x1) / 2, big = (o.k >> 15) % 4 === 0 && /[çğışöüÇĞİŞÖÜ]/.test(name) ? tr(name) : name; g.fillStyle = eczane ? '#b01f25' : ink; g.textAlign = 'center'; g.textBaseline = 'middle'; const z = fit(g, o.face, big, Math.round(h * (word ? 0.52 : 0.62)), x1 - x0, 10); g.fillText(big, cx, y + h * (word ? 0.41 : 0.53), x1 - x0);
  if (word) { g.fillStyle = eczane ? '#26313b' : alt; g.font = `700 ${Math.round(Math.min(h * 0.2, z * 0.6))}px system-ui, Roboto, Arial, sans-serif`; if ('letterSpacing' in g) g.letterSpacing = h * 0.05 + 'px'; g.fillText(word, cx, y + h * 0.8, x1 - x0); if ('letterSpacing' in g) g.letterSpacing = '0px'; }
  g.restore();
}
// the small one that sticks out from the wall, read from along the street
function blade(g, x, y, w, h, name, c) {
  const o = look(name, c), eczane = c === 'eczane', s = Math.min(h * 0.5, w * 0.4); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = eczane ? '#e6e6e2' : o.bg; g.fillRect(x, y, w, h); g.strokeStyle = eczane ? '#c42126' : o.alt; g.lineWidth = h * 0.05; g.strokeRect(x + h * 0.025, y + h * 0.025, w - h * 0.05, h * 0.95);
  const W = name.split(' '), L = []; for (const q of W) { if (L.length && (L[L.length - 1] + ' ' + q).length <= 10) L[L.length - 1] += ' ' + q; else L.push(q); } const pic = !!o.t[1], n = Math.min(pic ? 1 : 3, L.length), y0 = pic ? y + h * 0.6 : y + h * 0.08, hh = (y + h * 0.93 - y0) / n; if (pic) icon(g, o.t[1], x + (w - s) / 2, y + h * 0.09, s, o.alt, o.bg);
  g.fillStyle = eczane ? '#b01f25' : o.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < n; i++) { fit(g, o.face, L[i], Math.round(Math.min(hh * 0.86, h * 0.34)), w * 0.88, 8); g.fillText(L[i], x + w / 2, y0 + hh * (i + 0.52), w * 0.9); } g.restore();
}
export class Sheet {
  constructor(px = 72) { this.px = px; this.W = 1024; this.y = 0; this.shelf = new Map(); this.L = []; this.have = new Map(); }
  // room for a sign of w x h metres: [left, top, right, bottom] in pixels, or null when the sheet is full
  put(name, c, w, h, kind = 0) {
    const k = kind + c + name + w.toFixed(1) + h.toFixed(1), o = this.have.get(k); if (o) return o; const a = Math.min(this.W, Math.round(w * this.px)), b = Math.round(h * this.px); let s = this.shelf.get(b);
    if (!s || s.x + a > this.W) { if (this.y + b + 2 > 2048) return null; s = { x: 0, y: this.y }; this.shelf.set(b, s); this.y += b + 2; } const r = [s.x + 1, s.y + 1, s.x + a - 1, s.y + b - 1]; this.L.push([kind, name, c, s.x, s.y, a, b]); s.x += a + 2; this.have.set(k, r); return r;
  }
  get height() { return Math.max(64, Math.min(2048, Math.ceil(this.y / 64) * 64)); }
  *draw() { const c = document.createElement('canvas'); c.width = this.W; c.height = this.height; const g = c.getContext('2d'); let n = 0; for (const [kind, name, t, x, y, w, h] of this.L) { (kind ? blade : board)(g, x, y, w, h, name, t); if (++n % 6 === 0) yield; } return c; }
}
export function sheetMat(like, c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = like.clone(); m.map = m.emissiveMap = t; m.userData.own = true; return m; }
export function dropSheet(m) { if (m?.userData?.own) { m.map?.dispose(); m.dispose(); } }
