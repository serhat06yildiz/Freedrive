// What makes a drive a journey: fuel and money, speed limits and cameras, a travel book that remembers, a voice that guides, a pilot that drives.
import { cameras } from './scenery.js';
const KEY = 'fd-journey', read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, nf = new Intl.NumberFormat('en-GB'), tl = (v) => nf.format(Math.round(v)) + ' cr';
export const NEON = [['mor', 'Purple', 0x9a3bff], ['mavi', 'Blue', 0x1f8bff], ['turkuaz', 'Turquoise', 0x16e0c2], ['kirmizi', 'Red', 0xff2436], ['amber', 'Amber', 0xff9a1f]], NEONTL = 2500;
const BADGES = [['ilk', 'First arrival', 'Finish a route', (j) => j.routes.length > 0], ['yuz', 'On the road', 'Drive 100 km', (j) => j.km >= 100], ['bin', 'Long hauler', 'Drive 1,000 km', (j) => j.km >= 1000], ['on', 'Wanderer', 'Pass through 10 places', (j) => Object.keys(j.towns).length >= 10], ['elli', 'Explorer', 'Pass through 50 places', (j) => Object.keys(j.towns).length >= 50], ['dag', 'Mountain air', 'Climb to 1,500 m', (j) => j.alt >= 1500], ['gece', 'Night owl', 'Drive 50 km in the dark', (j) => j.night >= 50], ['yagmur', 'Wet roads', 'Drive 25 km in the rain', (j) => j.rain >= 25], ['kar', 'Winter tyres', 'Drive 10 km on snow', (j) => j.snow >= 10], ['temiz', 'Model driver', 'Drive 100 km without a fine', (j) => j.clean >= 100], ['hiz', 'Fast lane', 'Reach 220 km/h', (j) => j.top >= 220], ['depo', 'Topped up', 'Refuel 10 times', (j) => j.fills >= 10], ['is', 'Working driver', 'Finish 5 jobs', (j) => (j.jobs || 0) >= 5], ['manzara', 'Sightseer', 'Stop at 10 viewpoints', (j) => Object.keys(j.views || {}).length >= 10], ['foto', 'Photographer', 'Take 25 photos', (j) => (j.shots || 0) >= 25], ['cay', 'Tea break', 'Drink 5 glasses of tea', (j) => (j.teas || 0) >= 5]];

// what the trip is for. key figures are per kilometre; the payment is settled on arrival
export const JOBS = [['gez', 'Just drive', 'No job, no hurry. Enjoy the road.'], ['kargo', 'Express parcel', 'Deliver in time. Arrive early for a tip, late and the pay melts away. Speeding fines are yours.'], ['cam', 'Fragile goods', 'There is china in the boot. Crashes, hard braking and slides break it, and breakages come off your pay.'], ['yolcu', 'Passenger', 'Your passenger wants a calm ride. Keep to the limit and drive smoothly: the better the rating, the better the pay.']];
const km1 = (n) => (n === 1 ? 'one kilometre' : n + ' kilometres');
const clock = (t) => { const a = Math.abs(Math.round(t)), h = Math.floor(a / 3600), m = String(Math.floor(a % 3600 / 60)).padStart(h ? 2 : 1, '0'), s = String(a % 60).padStart(2, '0'); return (t < 0 ? '−' : '') + (h ? h + ':' : '') + m + ':' + s; };

export class Journey {
  constructor(say, voice) { this.say = say; this.voice = voice; this.j = { money: 1500, km: 0, time: 0, top: 0, alt: 0, night: 0, rain: 0, snow: 0, clean: 0, fills: 0, fines: 0, fuel: 0.8, towns: {}, routes: [], badges: {}, neon: [], ...read() }; this.useFuel = true; this.t = 0; this.limit = null; this.told = new Set(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.j)); } catch { /* storage blocked */ } }
  pay(v, why) { const a = Math.min(this.j.money, v); this.j.money -= a; this.say(why + ' −' + tl(v), 'bad'); return a; }
  earn(v, why) { this.j.money += v; if (why) this.say(why + ' +' + tl(v), 'good'); }
  // a new trip, or the rest of one that was interrupted
  _job(rt, s, limit) {
    const j = this.j, key = rt ? rt.from.name + '>' + rt.to.name : '', id = j.pick || 'gez'; this.P = null; if (!rt) return; if (j.job && j.job.key === key && s > 400) return; if (id === 'gez') { j.job = null; return; }
    let T = 60; for (let q = s; q < rt.len; q += 250) T += 250 / (limit(q) / 3.6 * 0.86); const km = (rt.len - s) / 1000; j.job = { id, key, km, t: Math.round(T), T: Math.round(T), ok: 100, pay: Math.round(150 + km * (id === 'kargo' ? 34 : id === 'cam' ? 30 : 26)) };
    this.say(id === 'kargo' ? `Parcel loaded: ${rt.to.name} in ${clock(T)}` : id === 'cam' ? 'China in the boot, gently now' : 'Your passenger is in', 'blue'); this.voice.say(id === 'kargo' ? `Parcel loaded. They expect it in ${rt.to.name} in ${Math.round(T / 60)} minutes.` : id === 'cam' ? 'There are fragile goods in the boot. Drive gently.' : `Hello. ${rt.to.name}, please. There is no hurry.`);
  }
  _work(dt, a, kmh) {
    const b = this.j.job; if (!b || this.done || dt <= 0) { this.P = null; return; } const P = this.P; this.P = [a.vx, a.vz]; if (b.id === 'kargo') { b.t -= dt; if (b.t < 0 && b.t + dt >= 0) { this.say('Time is up, the pay is melting', 'bad'); this.voice.say('We are late.'); } return; }
    if (!P) return; const g = Math.hypot(a.vx - P[0], a.vz - P[1]) / dt, lose = (v, t) => { b.ok = Math.max(0, b.ok - v); if (t && performance.now() > (this.moan || 0)) { this.moan = performance.now() + 5000; this.say(t, 'bad'); this.voice.say(t); } };
    if (g > 32) lose(Math.min(25, (g - 20) * 0.35), b.id === 'cam' ? 'Something broke' : 'You scared your passenger'); else if (g > 9.2 && a.v > 5) lose(dt * 4, b.id === 'cam' ? 'The goods are sliding' : 'Your passenger wants a smoother ride');
    if (b.id === 'yolcu' && kmh > a.limit * 1.18 + 4) lose(dt * 0.8, 'Your passenger says you are too fast');
  }
  _paid() {
    const j = this.j, b = j.job; if (!b) return; let v = b.pay, t; if (b.id === 'kargo') { const early = b.t / b.T; v *= b.t >= 0 ? 1 + Math.min(0.5, early * 1.5) : Math.max(0.15, 1 + early * 2.5); t = b.t >= 0 ? 'Parcel on time' : 'Parcel late'; } else { v *= b.id === 'cam' ? b.ok / 100 : 0.3 + 0.85 * (b.ok / 100) ** 1.5; t = b.id === 'cam' ? `${Math.round(b.ok)}% of the goods intact` : `Passenger rating ${(1 + b.ok / 25).toFixed(1)}`; }
    j.jobs = (j.jobs || 0) + 1; this.earn(Math.round(v), t); this.voice.say(b.id === 'kargo' ? (b.t >= 0 ? 'The parcel was delivered on time.' : 'The parcel was delivered, a little late.') : b.id === 'cam' ? 'The goods were delivered.' : 'Thank you, that was a nice drive.'); j.job = null;
  }
  jobText() { const b = this.j.job; if (!b) return null; return b.id === 'kargo' ? ['Parcel ' + clock(b.t), b.t < b.T * 0.06] : b.id === 'cam' ? ['Goods ' + Math.round(b.ok) + '%', b.ok < 50] : ['Rating ' + (1 + b.ok / 25).toFixed(1), b.ok < 50]; }
  begin(rt, s = 0, limit = () => 90) { this._job(rt, s, limit); this.told.clear(); this.done = false; this.s0 = null; this.last = null; this.from = null; if (rt && this.j.fuel < 0.35) this.j.fuel = 0.6; }
  // every frame of play. a: { rt, s, y (m), v (m/s), throttle, limit (km/h), dark, wet, white, d (lateral) }
  step(dt, a) {
    const j = this.j, km = a.v * dt / 1000, kmh = a.v * 3.6; j.km += km; j.time += dt; j.top = Math.max(j.top, Math.min(kmh, 400)); if (a.y !== null) j.alt = Math.max(j.alt, Math.round(a.y)); if (a.dark > 0.6) j.night += km; if (a.wet > 0.5) j.rain += km; if (a.white > 0.5) j.snow += km; j.clean += km; this.cash = (this.cash || 0) + km * 9; if (this.cash > 1) { j.money += Math.floor(this.cash); this.cash %= 1; }
    this.limit = a.limit; this.over = kmh > a.limit * 1.1 + 3;
    if (a.rt) this._route(dt, a, kmh, km); else this.empty = false;
    if ((this.t += dt) > 4) { this.t = 0; for (const [id, name, , ok] of BADGES) if (!j.badges[id] && ok(j)) { j.badges[id] = Date.now(); this.earn(500, 'Badge: ' + name); this.voice.say('New badge. ' + name); } this.save(); }
  }
  _route(dt, a, kmh) {
    const j = this.j, rt = a.rt, s = a.s, told = this.told, once = (k, f) => { if (!told.has(k)) { told.add(k); f(); } }; if (this.from === null) this.from = s;
    // fuel: a full tank lasts 120-190 km, depending on the right foot
    if (this.useFuel) {
      j.fuel = Math.max(0, j.fuel - (a.v * dt / 190000) * (0.7 + 0.75 * a.throttle + 0.5 * (a.v / 36) ** 2) - dt * 4e-6); this.empty = j.fuel <= 0;
      if (j.fuel < 0.15) once('low', () => { const q = rt.stops.find((e) => (e.kind === 'fuel' || e.kind === 'rest') && e.s > s); this.say('Fuel is low' + (q ? ', station in ' + ((q.s - s) / 1000).toFixed(0) + ' km' : ''), 'bad'); this.voice.say('Your fuel is low.' + (q ? ` The next station is in ${km1(Math.max(1, Math.round((q.s - s) / 1000)))}.` : '')); });
      const q = rt.stopNear(s), pump = q && (q.kind === 'fuel' ? [q.s, q.small ? 8 : 9.6] : q.kind === 'rest' ? [q.s - 50, 15.6] : null), at = pump && Math.abs(s - pump[0]) < 13 && Math.abs(-a.d - rt.sec(q.s, {}).e - pump[1]) < 9 && a.v < 1.2;
      this.pumping = false; if (at && j.fuel < 0.995) { this.pumping = true; const f = Math.min(1 - j.fuel, dt * 0.09); if (j.money > 0 || j.fuel < 0.2) { j.fuel += f; const c = f * 1400; j.money = Math.max(0, j.money - c); this.bill = (this.bill || 0) + c; } told.delete('low'); }
      else if (this.bill > 5 && (!at || j.fuel >= 0.995)) { this.say('Tank ' + Math.round(j.fuel * 100) + '%, ' + tl(this.bill), 'good'); this.voice.say('All filled up. Have a good trip.'); this.bill = 0; j.fills++; }
    }
    this._work(dt, a, kmh); if (this.last === null) this.last = s; const p0 = this.last; this.last = s; if (s < p0 || s - p0 > 60) return;
    // cameras
    for (const c of cameras(rt)) { if (c - 340 > p0 && c - 340 <= s) this.voice.say('Careful, speed camera ahead.'); if (c > p0 && c <= s) { const o = kmh / a.limit; if (o > 1.1) { const f = o > 1.5 ? 1500 : o > 1.3 ? 750 : 350; this.flash = 1; this.pay(f, `Speed camera: ${Math.round(a.mph ? kmh / 1.609344 : kmh)} ${a.mph ? 'mph' : 'km/h'} in a ${Math.round(a.mph ? a.limit / 1.609344 : a.limit)} zone`); j.fines++; j.clean = 0; } else this.earn(40, 'Past the camera within the limit'); } }
    // what the voice says on the way
    for (const q of rt.stops) { const d = q.s - s; if (d < 0 || d > 2100) continue; if (q.kind === 'toll' && d < 2000 && d > 1500) once('t' + q.s, () => this.voice.say('Toll in two kilometres.')); if (q.kind === 'view' && d < 600 && d > 380) once('v' + q.s, () => this.voice.say('Viewpoint ahead.')); if ((q.kind === 'rest' || (q.kind === 'fuel' && j.fuel < 0.4)) && d < 1000 && d > 600) once('r' + q.s, () => this.voice.say(q.kind === 'rest' ? 'Rest area in one kilometre.' : 'Petrol station in one kilometre.')); }
    for (const p of rt.places) if (Math.abs(p.s - s) < 160) once('p' + p.name, () => { const n = !j.towns[p.name]; j.towns[p.name] = (j.towns[p.name] || 0) + 1; if (p.kind !== 'hamlet') this.voice.say(p.name + '.' + (n ? ' Your first time here.' : '')); if (n) this.earn(60, 'New place: ' + p.name); });
    { let k = 0, sg = 0; for (let u = 90; u < 190; u += 10) { const c = rt.curvature(s + u); if (Math.abs(c) > k) { k = Math.abs(c); sg = Math.sign(c); } } if (k > 1 / 34 && kmh > 45 && performance.now() > (this.bendT || 0)) { this.bendT = performance.now() + 14000; this.voice.say('Sharp ' + (sg > 0 ? 'left' : 'right') + ' ahead.'); } }
    for (const m of [100, 50, 25, 10, 5]) { const d = rt.len - m * 1000; if (p0 < d && s >= d) this.voice.say(`${m} kilometres to ${rt.to.name}.`); }
    if (s > rt.len - 60 && !this.done) { this.done = true; const part = (s - this.from) / rt.len; if (part > 0.6) { j.routes.unshift({ a: rt.from.name, b: rt.to.name, km: Math.round(rt.len / 1000), t: Date.now() }); j.routes.length = Math.min(j.routes.length, 40); this.earn(Math.round(rt.len / 1000 * 12), 'Route finished'); } this.voice.say(`${rt.to.name}. You have arrived. Welcome.`); this._paid(); this.save(); }
  }
  help() { this.j.fuel = 0.35; this.pay(400, 'Roadside help arrived'); this.empty = false; this.save(); }
  buyNeon(id) { const j = this.j; if (j.neon.includes(id)) return true; if (j.money < NEONTL) return false; j.money -= NEONTL; j.neon.push(id); this.save(); return true; }
  view(q) { const j = this.j, k = q.name + Math.round(q.s / 1000); (j.views ??= {}); if (j.views[k]) return; j.views[k] = 1; this.earn(60, 'New viewpoint: ' + q.name); this.save(); }
  shot() { this.j.shots = (this.j.shots || 0) + 1; this.save(); }
  tea() { const j = this.j; if (j.money < 20) { this.say('No money left for tea, so this one is on the house', 'blue'); return; } j.money -= 20; j.teas = (j.teas || 0) + 1; this.say('Enjoy your tea −20 cr', 'good'); this.save(); }
  book() {
    const j = this.j, h = Math.floor(j.time / 3600), m = Math.round(j.time % 3600 / 60), T = Object.entries(j.towns).sort((a, b) => b[1] - a[1]), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const st = [[nf.format(Math.round(j.km)) + ' km', 'driven in all'], [(h ? h + ' h ' : '') + m + ' min', 'at the wheel'], [Math.round(j.top) + ' km/h', 'top speed'], [nf.format(j.alt) + ' m', 'highest point'], [T.length, 'places seen'], [tl(j.money), 'wallet']];
    return `<div class="stats">${st.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div><h2>Badges</h2><div class="badges">${BADGES.map(([id, n, d]) => `<div class="${j.badges[id] ? 'on' : ''}"><b>${n}</b><span>${d}</span></div>`).join('')}</div>${j.routes.length ? `<h2>Finished routes</h2><ul class="rlog">${j.routes.slice(0, 12).map((r) => `<li><b>${esc(r.a)} to ${esc(r.b)}</b><span>${r.km} km, ${new Date(r.t).toLocaleDateString('en-GB')}</span></li>`).join('')}</ul>` : ''}${T.length ? `<h2>Places you passed</h2><p class="towns">${T.slice(0, 80).map(([n]) => `<i>${esc(n)}</i>`).join('')}</p>` : '<p class="why">Every town you pass on a route is written down here.</p>'}`;
  }
}

// ---------------------------------------------------------------- the voice: the phone's own English speech
export class Voice {
  constructor() { this.on = true; this.v = null; const find = () => { try { this.v = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => /GB/i.test(b.lang) - /GB/i.test(a.lang))[0] || null; } catch { /* no speech here */ } }; try { find(); speechSynthesis.addEventListener?.('voiceschanged', find); } catch { /* no speech here */ } }
  say(t) { if (!this.on || this.mute || typeof speechSynthesis === 'undefined') return; try { if (speechSynthesis.pending) return; const u = new SpeechSynthesisUtterance(t); u.lang = this.v?.lang || 'en-GB'; if (this.v) u.voice = this.v; u.rate = 1.04; u.volume = this.vol ?? 1; u.onstart = () => this.duck?.(true); u.onend = u.onerror = () => this.duck?.(false); speechSynthesis.speak(u); } catch { /* no speech here */ } }
  stop() { try { speechSynthesis.cancel(); } catch { /* no speech here */ } }
}

// ---------------------------------------------------------------- the pilot: keeps lane, limit and distance, overtakes where there is a lane for it
export function pilot(st, cy, sim, inp, dt, limit, grip) {
  const L = cy.locate(sim.x, sim.z), v = sim.speed, ly = cy.layout(L.s), n = cy.stepIn?.(L.s, L.s + 95) ? ly.n : Math.min(ly.n, cy.layout(L.s + 90).n), lane = (li) => (cy.route?.ring ? 1.25 - 2.5 * li + (ly.eL - ly.eR) / 2 : -(ly.mh + 1.75 + 3.5 * li)), me = { s: L.s, dir: 1, len: 4.4 }, look = (li) => cy._near(me, lane(li), null, 0); st.t = (st.t || 0) - dt; if (st.li === undefined) st.li = n - 1; if (st.li > n - 1) st.li = n - 1;
  // an interchange ahead: into the outer lane for the ramp, and over to the new middle of the road once past the seam (Route._lanes)
  const S = cy.route?.seams?.find((e) => e.s > L.s - 14 && e.s < L.s + 420), over = S && S.s > L.s; if (S && ((S.out && over) || (!S.out && !over))) { st.li = n - 1; st.t = 1.5; }
  const T = !!cy.route?.ring; let want = (T ? 170 : limit * 0.97) / 3.6; for (let a = 8; a < 30 + v * v / 5; a += a < 60 ? 8 : 22) { const k = Math.abs(cy.kapK(Math.round((L.s + a) / 2) + cy.k0)) + 1e-4; want = Math.min(want, Math.sqrt((T ? (sim.mode === 'real' ? 4.5 : 5.2) : 3.1) * grip * grip / k + 2 * (T ? 3.4 : 2.6) * grip * Math.max(0, a - 8))); if (cy.layout(L.s + a).p > 0.3 && a < 160) want = Math.min(want, 13 + a * 0.12); }
  let q = look(st.li); if (st.t < 0 && n > 1 && Math.abs(L.d - lane(st.li)) < 0.7) { const free = (li) => { const r = look(li); return r.gA > 45 + Math.max(0, v - r.vA) * 5 && r.gB > 12 + Math.max(0, r.vB - v) * 3; }; if (q.gA < 45 + v && q.vA < want - 2 && st.li > 0 && free(st.li - 1)) { st.li--; st.t = 4; } else if (st.li < n - 1 && look(st.li + 1).gA > 130 && free(st.li + 1)) { st.li++; st.t = 5; } q = look(st.li); }
  let gA = q.gA, vA = q.vA; if (cy.cars) for (const o of cy.cars.M) { const dx = o.x - sim.x, dz = o.z - sim.z; if (dx * dx + dz * dz > 6400 || dx * Math.sin(sim.psi) + dz * Math.cos(sim.psi) < 1.5) continue; const K = cy.locate(o.x, o.z), g = K.s - L.s - 2.5; if (g > 0 && g < gA && Math.abs(K.d - lane(st.li)) < 3) { gA = g; vA = 0; } }      // someone crossing the road
  { const d = cy.route?.city?.signals.stopOwn(L.s + 2.2, 1, v); if (d != null && d + 4 < gA) { gA = d + 4; vA = 0; } }      // a red light
  const gap = gA - 6 - v * 1.3; if (gA < 200) want = Math.min(want, Math.max(0, vA + gap * 0.32)); const e = want - v; st.dig = v < 3.5 && e > 2 ? Math.min(0.7, (st.dig || 0) + dt * 0.3) : Math.max(0, (st.dig || 0) - dt * 0.5); inp.throttle = Math.max(0, Math.min(1, 0.16 + e * 0.35, 0.3 + v * 0.07 + st.dig)) * (sim.spin > 0.8 + (st.dig || 0) * 4 ? 0.35 : 1);      // more gas when a hill holds the car inp.brake = e < -1.4 ? Math.min(1, -e * 0.16) : 0; if (want < 0.6 && v < 1) { inp.throttle = 0; inp.brake = 1; } inp.hand = false;
  // (in a tight bend he aims further out the more he cuts the corner)
  const a = 5 + v * 0.52, sT = L.s + a, lT = over && S.s < sT ? cy.layout(sT) : null, tight = Math.max(...[0, 6, 12].map((d) => Math.abs(cy.kapK(Math.round((L.s + d) / 2) + cy.k0)))), out = tight > 1 / 60 ? Math.max(-2.4, Math.min(2.4, (lane(st.li) - L.d) * Math.min(1.5, tight * 22))) : 0, p = cy.at(sT, lT ? -(lT.mh + 1.75 + 3.5 * (lT.n - 1)) : lane(st.li) + out), h = Math.atan2(p[0] - sim.x, p[2] - sim.z) - sim.psi, er = Math.atan2(Math.sin(h), Math.cos(h)); const kb = cy.kapK(Math.round((L.s + Math.min(6, v * 0.22)) / 2) + cy.k0), xb = Math.max(-1, Math.min(1, kb * v * v / (10.5 * grip))), lead = v > 4 ? kb * a / 2 : 0;
  // the bend itself asks for a share of the tyres' grip, whatever is left of the error is corrected on top
  inp.steer = Math.max(-1, Math.min(1, -(er - lead) * (4.6 / (1 + v / 26)) - (0.5 * xb + 0.5 * xb * xb * xb))); st.off = Math.abs(er) > 1.2;
  st.still = v < 0.7 && Math.abs(L.d - lane(st.li)) > 1.5 ? (st.still || 0) + dt : 0;      // pushed off the road and not getting back on
}
