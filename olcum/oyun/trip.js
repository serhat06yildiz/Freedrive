// "Rota": the player names a start and a destination, everything else is fetched and built on the spot.
import { fetchOpen } from './openmap.js';
import { fetchShape, fetchLand, fetchMap, fetchCity, fetchSurface, fetchRoadside, outsideCity, fetchLanes, fetchStops, keepToMain, findPlace, tidyStore, tilesAlong, RouteError } from './route-data.js';
import { Route } from './route.js';
import { PickMap } from './pickmap.js';

const $ = (id) => document.getElementById(id), MAXKM = 650;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IDEAS = [['Kaş', 'Fethiye'], ['Antalya', 'Olimpos'], ['Ankara', 'Eskişehir']];
// drives worth taking; only their names are here, the roads themselves are fetched when one is picked
const LUCKY = [['Of', 'Bayburt'], ['Kaş', 'Demre'], ['Datça', 'Marmaris'], ['Artvin', 'Şavşat'], ['Ürgüp', 'Avanos'], ['Rize', 'İspir'], ['Akseki', 'Manavgat'], ['İnebolu', 'Kastamonu'], ['Amasra', 'Cide'], ['Bozburun', 'Marmaris'], ['Pozantı', 'Tarsus'], ['Anamur', 'Gazipaşa'], ['Mudanya', 'İznik'], ['Eğirdir', 'Isparta'], ['Çanakkale', 'Assos'], ['Hopa', 'Artvin'], ['Van', 'Bitlis'], ['Safranbolu', 'Bartın'], ['Silifke', 'Mut'], ['Çeşme', 'Alaçatı'], ['Göreme', 'Nevşehir'], ['Trabzon', 'Maçka']];
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const WHY = { http: 'Harita servisi bu rotayı veremedi. Biraz sonra tekrar dene ya da başka bir yer seç.', offline: 'İnternet bağlantısı yok.', network: 'Harita servisine ulaşılamadı.', timeout: 'Harita servisi yanıt vermedi.', limit: 'Harita servisi şu an yoğun, birkaç dakika sonra tekrar dene.' };
const seaAway = (a, b) => { const R = Math.PI / 180, c = Math.sin(a[1] * R) * Math.sin(b[1] * R) + Math.cos(a[1] * R) * Math.cos(b[1] * R) * Math.cos((a[0] - b[0]) * R); return Math.acos(Math.min(1, c)) * 6371; };

// download and build; onStep(text, 0..1)
export async function makeRoute(from, to, onStep) {
  if (seaAway(from.at, to.at) < 1) throw new RouteError('near', 'Başlangıç ile varış aynı yer. İkisini farklı seç.');
  if (seaAway(from.at, to.at) > MAXKM) throw new RouteError('far', `Bu rota çok uzun. En fazla ${MAXKM} km kadar olabilir.`);
  onStep('Yol bulunuyor…', 0.03); let shape = await fetchShape(from.at, to.at), km = shape.dist / 1000;
  if (km > MAXKM) throw new RouteError('far', `Bu rota ${Math.round(km)} km. En fazla ${MAXKM} km olabilir.`);
  if (km < 1.5) throw new RouteError('near', 'Bu iki yer birbirine çok yakın.');
  let a = 0, b = 0; const show = () => onStep(`Dağlar, deniz ve kasabalar indiriliyor… ${Math.round((a + b) * 50)}%`, 0.08 + (a + b) * 0.36);
  const n = tilesAlong(shape.coords, 12, 1500).length; void n;
  const [land, map] = await Promise.all([fetchLand(shape.coords, (p) => { a = p; show(); }, { pad: 1500 }), fetchMap(shape.coords, (p) => { b = p; show(); }, { areas: false, mainOnly: true }).catch((e) => { console.warn('harita', e); b = 1; return null; })]);
  if (map) shape = await keepToMain(from.at, to.at, shape, map.side);
  // the towns on the way in full, street by street; without them it stays the road alone
  // (one question after the other: the service answers only so many of one phone at a time)
  let tell = false; const rough = fetchStops(shape.coords, (p) => tell && onStep(`Gişeler, tesisler ve benzinlikler aranıyor… ${Math.round(p * 100)}%`, 0.82 + 0.03 * p)).catch((e) => { console.warn('tesis', e); return null; }), lanes = rough.then(() => fetchLanes(shape.coords)).catch(() => null);
  if (map) { map.city = await fetchCity(shape.coords, map, (p) => onStep(`Sokaklar ve binalar indiriliyor… ${Math.round(p * 100)}%`, 0.8 + 0.02 * p)).catch((e) => { console.warn('sokaklar', e); return null; }); map.city = await fetchRoadside(shape.coords, map.city, (p) => onStep(`Yol üstündeki işletmeler indiriliyor… ${Math.round(p * 100)}%`, 0.815)).catch((e) => { console.warn('yol üstü', e); return map.city; }); if (map.city) { map.side = outsideCity(map.side, map.city); await fetchOpen(map.city, (p) => onStep(`Eksik binalar, yükseklikler ve ışıklar indiriliyor… ${Math.round(p * 100)}%`, 0.82));
    // the older, coarser way to tell heights, where the new one had no answer
    const dark = map.city.buildings.filter((b) => Math.abs((b.h || 5) - 5) < 0.01); if (dark.length > 40 && dark.filter((b) => b.g).length < dark.length * 0.5) { let on = true; map.city.up = await Promise.race([fetchSurface(map.city, (p) => on && onStep(`Bina yükseklikleri indiriliyor… ${Math.round(p * 100)}%`, 0.82)), new Promise((ok) => setTimeout(ok, 15000, null))]).catch((e) => { console.warn('yüzey', e); return null; }); on = false; } } }
  onStep('Gişeler, tesisler ve benzinlikler aranıyor…', 0.82); tell = true; const stops = await rough;
  // what the detailed tiles of the towns know besides
  if (stops && map?.city) for (const f of map.city.fuel) if (!stops.some((q) => q.kind === 'fuel' && seaAway(q.at, f.at) < 0.12)) stops.push(f);
  onStep('Şerit sayıları alınıyor…', 0.855); shape.osm = await Promise.race([lanes, new Promise((ok) => setTimeout(ok, stops ? 6000 : 2500, null))]);      // (busy servers are not waited for: the class of the road decides then)
  onStep('Ufuktaki dağlar indiriliyor…', 0.86); let mid = null, far = null; try { [mid, far] = await Promise.all([fetchLand(shape.coords, null, { z: 9, pad: 28000, q: 4 }), fetchLand(shape.coords, null, { z: 7, pad: 66000, q: 4 })]); } catch (e) { console.warn('ufuk', e); }
  onStep('Yol kuruluyor…', 0.9); await nextPaint(); tidyStore();
  let seed = 7; for (const c of from.name + to.name) seed = (seed * 31 + c.charCodeAt(0)) % 9973;
  const r = new Route({ from, to, shape, land, map, stops, seed: seed / 100 }); r.noMap = !map; if (mid && far) r.horizon = { mid, far }; return r;
}
export const reason = (e) => WHY[e.kind] || (e instanceof RouteError && (e.kind === 'far' || e.kind === 'near') ? e.message : e instanceof RouteError ? 'Bu iki yer arasında yol bulunamadı. Başka bir yer dene.' : 'Rota kurulamadı, tekrar dene.');

export class Trip {
  // go(route, s): called with a finished route; busy(text, p), say(text, cls)
  constructor({ go, busy, guest }) {
    this.go = go; this.busy = busy; this.guest = guest; this.pick = { from: null, to: null }; const saved = read('fd-route', null);
    if (saved && saved.from && saved.to) this.pick = { from: saved.from, to: saved.to };
    for (const k of ['from', 'to']) {
      const el = $('r' + k), list = $('r' + k + 'l'); let t = 0, my = 0; el.value = this.pick[k]?.name || '';
      const close = () => { list.hidden = true; list.innerHTML = ''; }, choose = (p) => { this.pick[k] = p; el.value = p.name; close(); this.show(); if (k === 'from' && !this.pick.to) $('rto').focus(); else el.blur(); };
      const ask = async () => {
        const id = ++my, q = el.value; if (q.trim().length < 2) return close(); let R = [], err = null; try { R = await findPlace(q); } catch (e) { err = e; } if (id !== my || document.activeElement !== el) return;
        list.hidden = false; list.innerHTML = R.length ? R.slice(0, 5).map((p, i) => `<button data-i="${i}"><b>${esc(p.name)}</b><span>${esc(p.where)}</span></button>`).join('') : `<p>${err ? esc(reason(err)) : 'Böyle bir yer bulunamadı'}</p>`;
        for (const b of list.querySelectorAll('button')) { b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', () => choose(R[+b.dataset.i])); }
      };
      $('r' + k + 'm').addEventListener('click', async () => {      // pick it on the map: from what is typed, else near the other end, else the whole country
        if (this.working) return; el.blur(); close(); const o = this.pick[k === 'from' ? 'to' : 'from'], q = el.value.trim(); let at = this.pick[k]?.at, zoom = 14.6; if (!at && q.length > 1) { try { at = (await findPlace(q))[0]?.at; } catch { /* the map opens all the same */ } }
        if (!at && o) { at = o.at; zoom = 12.5; } if (!at) { at = [33.6, 39.2]; zoom = Math.max(4.8, Math.log2(innerWidth / 512 * 360 / 19)); }
        (this.map ??= new PickMap()).show({ title: k === 'from' ? 'Nereden başlayalım?' : 'Nereye gidelim?', ok: k === 'from' ? 'Buradan başla' : 'Buraya git', at, zoom, other: o?.at, done: choose });
      });
      el.addEventListener('input', () => { this.pick[k] = null; this.show(); clearTimeout(t); t = setTimeout(ask, 350); });
      el.addEventListener('focus', () => { el.select(); }); el.addEventListener('blur', () => { my++; clearTimeout(t); setTimeout(close, 120); });
      el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); else ask(); } });
    }
    $('rswap').addEventListener('click', () => { const p = this.pick, v = [$('rfrom').value, $('rto').value]; this.pick = { from: p.to, to: p.from }; $('rfrom').value = v[1]; $('rto').value = v[0]; this.show(); });
    $('rideas').innerHTML = IDEAS.map(([a, b], i) => `<button class="opt" data-i="${i}">${a} → ${b}</button>`).join('') + '<button class="opt" data-i="-1">Beni şaşırt</button>';
    for (const b of $('rideas').children) b.addEventListener('click', () => { const seen = read('fd-lucky', []), free = LUCKY.filter((q) => !seen.includes(q[0] + q[1])), P = free.length ? free : LUCKY, q = P[Math.floor(Math.random() * P.length)]; if (+b.dataset.i < 0) write('fd-lucky', [...(free.length ? seen : []), q[0] + q[1]]); const [a, c] = +b.dataset.i < 0 ? q : IDEAS[+b.dataset.i]; this.pick = { from: null, to: null }; $('rfrom').value = a; $('rto').value = c; this.build(); });
    $('rgo').addEventListener('click', () => this.build()); $('rcont').addEventListener('click', () => { const v = read('fd-route', null); if (v) { this.pick = { from: v.from, to: v.to }; $('rfrom').value = v.from.name; $('rto').value = v.to.name; this.build(v.s); } });
    this.show();
  }
  msg(t, bad) { const m = $('rmsg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); }
  show() {
    const ok = $('rfrom').value.trim() && $('rto').value.trim(); $('rgo').disabled = !ok || this.working;
    const v = read('fd-route', null), c = $('rcont'), r = this.route; c.hidden = !(v && v.s > 400 && !(r && r.from.name === v.from.name && r.to.name === v.to.name)); if (!c.hidden) c.textContent = `Devam et: ${v.from.name} → ${v.to.name}, ${Math.round(v.s / 1000)}. km`;
  }
  count(r) { const n = (k) => r.stops.filter((q) => q.kind === k).length, L = [[n('toll'), 'gişe'], [n('rest'), 'dinlenme tesisi'], [n('fuel'), 'benzinlik'], [n('view'), 'manzara cebi']].filter((q) => q[0]).map((q) => q.join(' ')); return L.length ? L.join(', ') + (r.stopsKnown ? '.' : ' (gerçek yerleri alınamadı, araya serpiştirildi).') : ''; }
  info(r) { let bends = 0, on = false; for (let s = 0; s < r.len; s += 10) { const k = Math.abs(r.curvature(s)) > 1 / 90; if (k && !on) bends++; on = k; } return `${r.title}: ${Math.round(r.len / 1000)} km, ${bends} viraj, en yüksek yer ${Math.round(r.top)} m. ${this.count(r)}${r.noMap ? ' Kasaba ve orman bilgisi alınamadı, yol onlarsız kuruldu.' : ''}`; }
  async build(s = 0) {
    if (this.working || this.guest()) return; this.working = true; this.show(); this.msg(''); document.activeElement?.blur?.();
    try {
      for (const k of ['from', 'to']) if (!this.pick[k]) {      // a typed name that was not picked from the list: the best match
        const q = $('r' + k).value.trim(); this.busy(`${q} aranıyor…`, 0.01); const R = await findPlace(q); if (!R.length) throw Object.assign(new Error(q), { say: `"${q}" bulunamadı. Adını kontrol et ya da listeden seç.` }); this.pick[k] = R[0]; $('r' + k).value = R[0].name;
      }
      const { from, to } = this.pick, r = await makeRoute(from, to, this.busy);
      this.route = r; this.save(s); await this.go(r, s); this.msg(this.info(r));
    } catch (e) { console.warn('rota', e); this.busy(null); this.msg(e.say || reason(e), true); }
    this.working = false; this.show();
  }
  save(s) { const r = this.route; if (r) write('fd-route', { from: r.from, to: r.to, s: Math.round(Math.max(0, s)) }); }
}
