// "Rota": the player names a start and a destination, everything else is fetched and built on the spot.
import { fetchOpen } from './openmap.js';
import { Limits } from './limits.js';
import { fetchShape, fetchLand, fetchMap, fetchCity, fetchSurface, fetchRoadside, outsideCity, fetchLanes, fetchStops, keepToMain, findPlace, tidyStore, tilesAlong, RouteError } from './route-data.js';
import { Route } from './route.js';
import { PickMap } from './pickmap.js';
import { countriesAlong } from './country.js';
import { countryName } from './tuner.js';

const $ = (id) => document.getElementById(id), MAXKM = 650;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// drives worth taking, on roads where one keeps to the right; only the two ends are here, the road itself is fetched when one is picked: [label, country, start, destination]
const IDEAS = [
  ['Stelvio Pass', 'IT', ['Bormio', 10.3703, 46.4669], ['Prato allo Stelvio', 10.593, 46.6186]],
  ['Lycian coast', 'TR', ['Kaş', 29.6377, 36.2018], ['Fethiye', 29.1164, 36.6217]],
  ['Big Sur', 'US', ['Carmel', -121.9233, 36.5552], ['Big Sur', -121.8081, 36.2704]],
  ['Trollstigen', 'NO', ['Åndalsnes', 7.6871, 62.5675], ['Valldal', 7.2596, 62.2983]],
  ['Amalfi coast', 'IT', ['Positano', 14.485, 40.6281], ['Amalfi', 14.6027, 40.634]],
  ['Brenner Pass', 'AT', ['Innsbruck', 11.3927, 47.2654], ['Sterzing', 11.4297, 46.8975]],
  ['Bay of Kotor', 'ME', ['Kotor', 18.7712, 42.4247], ['Cetinje', 18.9142, 42.3906]],
];
const LUCKY = [...IDEAS,
  ['', 'TR', ['Of', 40.2653, 40.9469], ['Bayburt', 40.2249, 40.2553]], ['', 'TR', ['Datça', 27.687, 36.7276], ['Marmaris', 28.274, 36.855]], ['', 'TR', ['Artvin', 41.8183, 41.1828], ['Şavşat', 42.365, 41.2425]], ['', 'TR', ['Ürgüp', 34.9119, 38.6297], ['Avanos', 34.8467, 38.715]], ['', 'TR', ['Akseki', 31.79, 37.0486], ['Manavgat', 31.4431, 36.7867]], ['', 'TR', ['Amasra', 32.3864, 41.7489], ['Cide', 33.0031, 41.8917]], ['', 'TR', ['Pozantı', 34.8717, 37.4275], ['Tarsus', 34.8928, 36.9177]], ['', 'TR', ['Anamur', 32.836, 36.075], ['Gazipaşa', 32.3181, 36.2694]], ['', 'TR', ['Eğirdir', 30.8504, 37.8746], ['Isparta', 30.5566, 37.7648]], ['', 'TR', ['Trabzon', 39.7168, 41.0027], ['Maçka', 39.6117, 40.8194]],
  ['', 'AT', ['Fusch', 12.8268, 47.2263], ['Heiligenblut', 12.8425, 47.0403]], ['', 'DE', ['Baden-Baden', 8.2398, 48.7606], ['Freudenstadt', 8.4111, 48.4638]], ['', 'FR', ['Grasse', 6.9262, 43.6602], ['Castellane', 6.5133, 43.8467]], ['', 'PT', ['Peso da Régua', -7.7892, 41.1647], ['Pinhão', -7.5464, 41.1896]], ['', 'CA', ['Banff', -115.5708, 51.1784], ['Lake Louise', -116.1773, 51.4254]]];
const spot = (q, cc) => ({ name: q[0], where: '', cc, at: [q[1], q[2]] });
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const WHY = { http: 'The map service could not work out this route. Try again in a moment or pick another place.', offline: 'You are offline.', network: 'The map service could not be reached.', timeout: 'The map service did not answer.', limit: 'The map service is busy. Try again in a few minutes.' };
const seaAway = (a, b) => { const R = Math.PI / 180, c = Math.sin(a[1] * R) * Math.sin(b[1] * R) + Math.cos(a[1] * R) * Math.cos(b[1] * R) * Math.cos((a[0] - b[0]) * R); return Math.acos(Math.min(1, c)) * 6371; };

// download and build; onStep(text, 0..1). given: what another player made this route from (recipe.js), so that it becomes the same road here
export async function makeRoute(from, to, onStep, given = null) {
  if (seaAway(from.at, to.at) < 1) throw new RouteError('near', 'Start and destination are the same place. Pick two different ones.');
  if (seaAway(from.at, to.at) > MAXKM) throw new RouteError('far', `That is too far. A route can be up to about ${MAXKM} km.`);
  onStep('Finding the road…', 0.03); let shape = given ? given.shape : await fetchShape(from.at, to.at), km = shape.dist / 1000;
  if (km > MAXKM) throw new RouteError('far', `This route is ${Math.round(km)} km. The longest possible is ${MAXKM} km.`);
  if (km < 1.5) throw new RouteError('near', 'These two places are too close together.');
  let a = 0, b = 0; const show = () => onStep(`Loading mountains, sea and towns… ${Math.round((a + b) * 50)}%`, 0.08 + (a + b) * 0.36);
  const n = tilesAlong(shape.coords, 12, 1500).length; void n;
  const [land, map] = await Promise.all([fetchLand(shape.coords, (p) => { a = p; show(); }, { pad: 1500 }), fetchMap(shape.coords, (p) => { b = p; show(); }, { areas: false, mainOnly: true }).catch((e) => { console.warn('map', e); b = 1; return null; })]);
  if (map && !given) shape = await keepToMain(from.at, to.at, shape, map.side); const lands = countriesAlong(shape.coords, from.cc, to.cc);
  // the towns on the way in full, street by street; without them it stays the road alone
  // (one question after the other: the service answers only so many of one phone at a time)
  let tell = false; const rough = given ? Promise.resolve(given.stops) : fetchStops(shape.coords, (p) => tell && onStep(`Looking for tolls, rest areas and fuel… ${Math.round(p * 100)}%`, 0.82 + 0.03 * p)).catch((e) => { console.warn('stops', e); return null; }), lanes = given ? Promise.resolve(shape.osm) : rough.then(() => fetchLanes(shape.coords)).catch(() => null);
  if (map) { map.city = await fetchCity(shape.coords, map, (p) => onStep(`Loading streets and buildings… ${Math.round(p * 100)}%`, 0.8 + 0.02 * p)).catch((e) => { console.warn('streets', e); return null; }); map.city = await fetchRoadside(shape.coords, map.city, (p) => onStep(`Loading places along the road… ${Math.round(p * 100)}%`, 0.815)).catch((e) => { console.warn('roadside', e); return map.city; }); if (map.city) { map.side = outsideCity(map.side, map.city); let on = true;
    // both ways to tell heights at once: they err in different places, so together they are nearer the truth than either (city.js, kind)
    const up = Promise.race([fetchSurface(map.city), new Promise((ok) => setTimeout(ok, 15000, null))]).catch((e) => { console.warn('surface', e); return null; });
    await fetchOpen(map.city, (p) => on && onStep(`Loading more buildings, heights and lights… ${Math.round(p * 100)}%`, 0.82)); map.city.up = await up; on = false; } }
  onStep('Looking for tolls, rest areas and fuel…', 0.82); tell = true; const stops = await rough;
  // what the detailed tiles of the towns know besides
  if (stops && map?.city && !given) for (const f of map.city.fuel) if (!stops.some((q) => q.kind === 'fuel' && seaAway(q.at, f.at) < 0.12)) stops.push(f);
  onStep('Counting lanes…', 0.855); shape.osm = await Promise.race([lanes, new Promise((ok) => setTimeout(ok, stops ? 6000 : 2500, null))]);      // (busy servers are not waited for: the class of the road decides then)
  onStep('Loading the horizon…', 0.86); let mid = null, far = null; try { [mid, far] = await Promise.all([fetchLand(shape.coords, null, { z: 9, pad: 28000, q: 4 }), fetchLand(shape.coords, null, { z: 7, pad: 66000, q: 4 })]); } catch (e) { console.warn('horizon', e); }
  onStep('Building the road…', 0.9); await nextPaint(); tidyStore();
  let seed = 7; for (const c of from.name + to.name) seed = (seed * 31 + c.charCodeAt(0)) % 9973; seed = given ? given.seed : seed / 100;
  const recipe = { shape, stops: stops && stops.slice(), seed }, r = new Route({ from, to, shape, land, map, stops, seed }); r.recipe = recipe; r.noMap = !map; r.lands = (await lands).map(([t, cc]) => [t * r.len, cc]); if (mid && far) r.horizon = { mid, far }; try { r.lim = new Limits(r, shape); } catch (e) { console.warn('limits', e); } return r;
}
export const reason = (e) => WHY[e.kind] || (e instanceof RouteError && (e.kind === 'far' || e.kind === 'near') ? e.message : e instanceof RouteError ? 'There is no road between these places. Try another one.' : 'The route could not be built. Try again.');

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
        list.hidden = false; list.innerHTML = R.length ? R.slice(0, 5).map((p, i) => `<button data-i="${i}"><b>${esc(p.name)}</b><span>${esc(p.where)}</span></button>`).join('') : `<p>${err ? esc(reason(err)) : 'No place by that name'}</p>`;
        for (const b of list.querySelectorAll('button')) { b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', () => choose(R[+b.dataset.i])); }
      };
      $('r' + k + 'm').addEventListener('click', async () => {      // pick it on the map: from what is typed, else near the other end, else the whole country
        if (this.working) return; el.blur(); close(); const o = this.pick[k === 'from' ? 'to' : 'from'], q = el.value.trim(); let at = this.pick[k]?.at, zoom = 14.6; if (!at && q.length > 1) { try { at = (await findPlace(q))[0]?.at; } catch { /* the map opens all the same */ } }
        if (!at && o) { at = o.at; zoom = 12.5; } if (!at) { at = read('fd-route', null)?.from?.at; zoom = 6; } if (!at) { at = [Math.max(-120, Math.min(140, -new Date().getTimezoneOffset() / 4 - 12)), 42]; zoom = Math.max(3.2, Math.log2(innerWidth / 512 * 360 / 40)); }
        (this.map ??= new PickMap()).show({ title: k === 'from' ? 'Where do you want to start?' : 'Where are you going?', ok: k === 'from' ? 'Start here' : 'Go here', at, zoom, other: o?.at, done: choose });
      });
      el.addEventListener('input', () => { this.pick[k] = null; this.show(); clearTimeout(t); t = setTimeout(ask, 350); });
      el.addEventListener('focus', () => { el.select(); }); el.addEventListener('blur', () => { my++; clearTimeout(t); setTimeout(close, 120); });
      el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); else ask(); } });
    }
    $('rswap').addEventListener('click', () => { const p = this.pick, v = [$('rfrom').value, $('rto').value]; this.pick = { from: p.to, to: p.from }; $('rfrom').value = v[1]; $('rto').value = v[0]; this.show(); });
    $('rideas').innerHTML = IDEAS.map(([n, cc], i) => `<button class="idea" data-i="${i}"><b>${n}</b><span>${esc(countryName(cc))}</span></button>`).join('') + '<button class="idea" data-i="-1"><b>Surprise me</b><span>Anywhere</span></button>';
    for (const b of $('rideas').children) b.addEventListener('click', () => { let q = IDEAS[+b.dataset.i]; if (!q) { const seen = read('fd-lucky', []), id = (e) => e[2][0], free = LUCKY.filter((e) => !seen.includes(id(e))), P = free.length ? free : LUCKY; q = P[Math.floor(Math.random() * P.length)]; write('fd-lucky', [...(free.length ? seen : []), id(q)]); } const [, cc, a, c] = q; this.pick = { from: spot(a, cc), to: spot(c, cc) }; $('rfrom').value = a[0]; $('rto').value = c[0]; this.build(); });
    $('rgo').addEventListener('click', () => this.build()); $('rcont').addEventListener('click', () => { const v = read('fd-route', null); if (v) { this.pick = { from: v.from, to: v.to }; $('rfrom').value = v.from.name; $('rto').value = v.to.name; this.build(v.s); } });
    this.show();
  }
  // both ends are filled in, and it is not the road that is there now
  get other() { const r = this.route, P = this.pick; return !!($('rfrom').value.trim() && $('rto').value.trim()) && !(r && P.from?.name === r.from.name && P.to?.name === r.to.name); }
  msg(t, bad) { const m = $('rmsg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); }
  show() {
    const ok = $('rfrom').value.trim() && $('rto').value.trim(), r = this.route; $('rgo').disabled = !ok || this.working; $('rgo').hidden = !this.other;
    const v = read('fd-route', null), c = $('rcont'); c.hidden = !(v && v.s > 400 && !(r && r.from.name === v.from.name && r.to.name === v.to.name)); if (!c.hidden) c.textContent = `Continue ${v.from.name} to ${v.to.name} at km ${Math.round(v.s / 1000)}`;
  }
  count(r) { const n = (k) => r.stops.filter((q) => q.kind === k).length, L = [[n('toll'), 'toll'], [n('rest'), 'rest area'], [n('fuel'), 'petrol station'], [n('view'), 'viewpoint']].filter((q) => q[0]).map((q) => q.join(' ') + (q[0] > 1 ? 's' : '')); return L.length ? L.join(', ') + (r.stopsKnown ? '.' : ' (their real places did not load, so they are spread out).') : ''; }
  info(r) { let bends = 0, on = false; for (let s = 0; s < r.len; s += 10) { const k = Math.abs(r.curvature(s)) > 1 / 90; if (k && !on) bends++; on = k; } return `${Math.round(r.len / 1000)} km, ${bends} bends, highest point ${Math.round(r.top)} m. ${this.count(r)}${r.noMap ? ' Towns and woods did not load, so the road is without them.' : ''}`; }
  // o: { from, to, given } in a room: the route of the room
  async build(s = 0, o = null) {
    if (this.working || (!o && this.guest())) return false; let made = false; this.working = true; this.show(); this.msg(''); document.activeElement?.blur?.();
    try {
      if (o) { this.pick = { from: o.from, to: o.to }; $('rfrom').value = o.from.name; $('rto').value = o.to.name; } for (const k of ['from', 'to']) if (!this.pick[k]) {      // a typed name that was not picked from the list: the best match
        const q = $('r' + k).value.trim(); this.busy(`Looking for ${q}…`, 0.01); const R = await findPlace(q); if (!R.length) throw Object.assign(new Error(q), { say: `"${q}" was not found. Check the name or pick it from the list.` }); this.pick[k] = R[0]; $('r' + k).value = R[0].name;
      }
      const { from, to } = this.pick, r = await makeRoute(from, to, this.busy, o?.given); if (typeof s === 'function') s = s(r);
      this.route = r; this.save(s); await this.go(r, s); this.msg(this.info(r)); made = true;
    } catch (e) { console.warn('route', e); this.busy(null); this.msg(e.say || reason(e), true); this.why = e.say || reason(e); }
    this.working = false; this.show(); return made;
  }
  save(s) { const r = this.route; if (r) write('fd-route', { from: r.from, to: r.to, s: Math.round(Math.max(0, s)) }); }
}
