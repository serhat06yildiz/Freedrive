// What makes a drive a journey: fuel and money, speed limits and cameras, a travel book that remembers, a voice that guides, a pilot that drives.
import { cameras } from './scenery.js';
const KEY = 'fd-journey', read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, nf = new Intl.NumberFormat('tr-TR'), tl = (v) => '₺' + nf.format(Math.round(v));
export const NEON = [['mor', 'Mor', 0x9a3bff], ['mavi', 'Mavi', 0x1f8bff], ['turkuaz', 'Turkuaz', 0x16e0c2], ['kirmizi', 'Kırmızı', 0xff2436], ['amber', 'Amber', 0xff9a1f]], NEONTL = 2500;
const BADGES = [['ilk', 'İlk varış', 'Bir rotayı tamamla', (j) => j.routes.length > 0], ['yuz', 'Yolcu', '100 km sür', (j) => j.km >= 100], ['bin', 'Uzun yol şoförü', '1.000 km sür', (j) => j.km >= 1000], ['on', 'Gezgin', '10 farklı yere uğra', (j) => Object.keys(j.towns).length >= 10], ['elli', 'Seyyah', '50 farklı yere uğra', (j) => Object.keys(j.towns).length >= 50], ['dag', 'Yayla havası', '1.500 metreye çık', (j) => j.alt >= 1500], ['gece', 'Gece kuşu', 'Karanlıkta 50 km sür', (j) => j.night >= 50], ['yagmur', 'Islak zemin', 'Yağmurda 25 km sür', (j) => j.rain >= 25], ['kar', 'Kar lastiği', 'Karda 10 km sür', (j) => j.snow >= 10], ['temiz', 'Örnek sürücü', '100 km ceza yemeden sür', (j) => j.clean >= 100], ['hiz', 'Sol şerit', 'Saatte 220 km hıza ulaş', (j) => j.top >= 220], ['depo', 'Depocu', '10 kez yakıt al', (j) => j.fills >= 10]];

export class Journey {
  constructor(say, voice) { this.say = say; this.voice = voice; this.j = { money: 1500, km: 0, time: 0, top: 0, alt: 0, night: 0, rain: 0, snow: 0, clean: 0, fills: 0, fines: 0, fuel: 0.8, towns: {}, routes: [], badges: {}, neon: [], ...read() }; this.useFuel = true; this.t = 0; this.limit = null; this.told = new Set(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.j)); } catch { /* storage blocked */ } }
  pay(v, why) { const a = Math.min(this.j.money, v); this.j.money -= a; this.say(why + ' −' + tl(v), 'bad'); return a; }
  earn(v, why) { this.j.money += v; if (why) this.say(why + ' +' + tl(v), 'good'); }
  begin(rt) { this.told.clear(); this.done = false; this.s0 = null; this.last = null; this.from = null; if (rt && this.j.fuel < 0.35) this.j.fuel = 0.6; }
  // every frame of play. a: { rt, s, y (m), v (m/s), throttle, limit (km/h), dark, wet, white, d (lateral) }
  step(dt, a) {
    const j = this.j, km = a.v * dt / 1000, kmh = a.v * 3.6; j.km += km; j.time += dt; j.top = Math.max(j.top, Math.min(kmh, 400)); if (a.y !== null) j.alt = Math.max(j.alt, Math.round(a.y)); if (a.dark > 0.6) j.night += km; if (a.wet > 0.5) j.rain += km; if (a.white > 0.5) j.snow += km; j.clean += km; this.cash = (this.cash || 0) + km * 9; if (this.cash > 1) { j.money += Math.floor(this.cash); this.cash %= 1; }
    this.limit = a.limit; this.over = kmh > a.limit * 1.1 + 3;
    if (a.rt) this._route(dt, a, kmh, km); else this.empty = false;
    if ((this.t += dt) > 4) { this.t = 0; for (const [id, name, , ok] of BADGES) if (!j.badges[id] && ok(j)) { j.badges[id] = Date.now(); this.earn(500, 'Rozet: ' + name); this.voice.say('Yeni rozet kazandın. ' + name); } this.save(); }
  }
  _route(dt, a, kmh) {
    const j = this.j, rt = a.rt, s = a.s, told = this.told, once = (k, f) => { if (!told.has(k)) { told.add(k); f(); } }; if (this.from === null) this.from = s;
    // fuel: a full tank lasts 120-190 km, depending on the right foot
    if (this.useFuel) {
      j.fuel = Math.max(0, j.fuel - (a.v * dt / 190000) * (0.7 + 0.75 * a.throttle + 0.5 * (a.v / 36) ** 2) - dt * 4e-6); this.empty = j.fuel <= 0;
      if (j.fuel < 0.15) once('low', () => { const q = rt.stops.find((e) => (e.kind === 'fuel' || e.kind === 'rest') && e.s > s); this.say('Yakıt azaldı' + (q ? ' · ' + ((q.s - s) / 1000).toFixed(0) + ' km sonra istasyon' : ''), 'bad'); this.voice.say('Yakıtın azaldı.' + (q ? ` En yakın istasyon ${Math.max(1, Math.round((q.s - s) / 1000))} kilometre sonra.` : '')); });
      const q = rt.stopNear(s), pump = q && (q.kind === 'fuel' ? [q.s, 9.6] : q.kind === 'rest' ? [q.s - 50, 15.6] : null), at = pump && Math.abs(s - pump[0]) < 13 && Math.abs(-a.d - rt.sec(q.s, {}).e - pump[1]) < 9 && a.v < 1.2;
      this.pumping = false; if (at && j.fuel < 0.995) { this.pumping = true; const f = Math.min(1 - j.fuel, dt * 0.09); if (j.money > 0 || j.fuel < 0.2) { j.fuel += f; const c = f * 1400; j.money = Math.max(0, j.money - c); this.bill = (this.bill || 0) + c; } told.delete('low'); }
      else if (this.bill > 5 && (!at || j.fuel >= 0.995)) { this.say('Depo %' + Math.round(j.fuel * 100) + ' · ' + tl(this.bill), 'good'); this.voice.say('Dolum tamam. İyi yolculuklar.'); this.bill = 0; j.fills++; }
    }
    if (this.last === null) this.last = s; const p0 = this.last; this.last = s; if (s < p0 || s - p0 > 60) return;
    // cameras
    for (const c of cameras(rt)) { if (c - 340 > p0 && c - 340 <= s) this.voice.say('Dikkat, ileride radar var.'); if (c > p0 && c <= s) { const o = kmh / a.limit; if (o > 1.1) { const f = o > 1.5 ? 1500 : o > 1.3 ? 750 : 350; this.flash = 1; this.pay(f, `Radar: ${Math.round(kmh)} km/sa, sınır ${a.limit} ·`); j.fines++; j.clean = 0; } else this.earn(40, 'Radarı kurallara uygun geçtin'); } }
    // what the voice says on the way
    for (const q of rt.stops) { const d = q.s - s; if (d < 0 || d > 2100) continue; if (q.kind === 'toll' && d < 2000 && d > 1500) once('t' + q.s, () => this.voice.say('İki kilometre sonra gişe var.')); if ((q.kind === 'rest' || (q.kind === 'fuel' && j.fuel < 0.4)) && d < 1000 && d > 600) once('r' + q.s, () => this.voice.say(q.kind === 'rest' ? 'Bir kilometre sonra dinlenme tesisi.' : 'Bir kilometre sonra benzinlik.')); }
    for (const p of rt.places) if (Math.abs(p.s - s) < 160) once('p' + p.name, () => { const n = !j.towns[p.name]; j.towns[p.name] = (j.towns[p.name] || 0) + 1; if (p.kind !== 'hamlet') this.voice.say(p.name + '.' + (n ? ' Buraya ilk kez geliyorsun.' : '')); if (n) this.earn(60, 'Yeni yer: ' + p.name); });
    { let k = 0, sg = 0; for (let u = 90; u < 190; u += 10) { const c = rt.curvature(s + u); if (Math.abs(c) > k) { k = Math.abs(c); sg = Math.sign(c); } } if (k > 1 / 34 && kmh > 45 && performance.now() > (this.bendT || 0)) { this.bendT = performance.now() + 14000; this.voice.say('Keskin ' + (sg > 0 ? 'sol' : 'sağ') + ' viraj.'); } }
    for (const m of [100, 50, 25, 10, 5]) { const d = rt.len - m * 1000; if (p0 < d && s >= d) this.voice.say(`${rt.to.name} için ${m} kilometre kaldı.`); }
    if (s > rt.len - 60 && !this.done) { this.done = true; const part = (s - this.from) / rt.len; if (part > 0.6) { j.routes.unshift({ a: rt.from.name, b: rt.to.name, km: Math.round(rt.len / 1000), t: Date.now() }); j.routes.length = Math.min(j.routes.length, 40); this.earn(Math.round(rt.len / 1000 * 12), 'Rota tamam'); } this.voice.say(`${rt.to.name}. Vardın. Hoş geldin.`); this.save(); }
  }
  help() { this.j.fuel = 0.35; this.pay(400, 'Yol yardım geldi ·'); this.empty = false; this.save(); }
  buyNeon(id) { const j = this.j; if (j.neon.includes(id)) return true; if (j.money < NEONTL) return false; j.money -= NEONTL; j.neon.push(id); this.save(); return true; }
  book() {
    const j = this.j, h = Math.floor(j.time / 3600), m = Math.round(j.time % 3600 / 60), T = Object.entries(j.towns).sort((a, b) => b[1] - a[1]), esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const st = [[nf.format(Math.round(j.km)) + ' km', 'toplam yol'], [(h ? h + ' sa ' : '') + m + ' dk', 'direksiyonda'], [Math.round(j.top) + ' km/sa', 'en yüksek hız'], [nf.format(j.alt) + ' m', 'en yüksek yer'], [T.length, 'gördüğün yer'], [tl(j.money), 'cüzdan']];
    return `<div class="stats">${st.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div><h2>Rozetler</h2><div class="badges">${BADGES.map(([id, n, d]) => `<div class="${j.badges[id] ? 'on' : ''}"><b>${n}</b><span>${d}</span></div>`).join('')}</div>${j.routes.length ? `<h2>Tamamladığın rotalar</h2><ul class="rlog">${j.routes.slice(0, 12).map((r) => `<li><b>${esc(r.a)} → ${esc(r.b)}</b><span>${r.km} km · ${new Date(r.t).toLocaleDateString('tr-TR')}</span></li>`).join('')}</ul>` : ''}${T.length ? `<h2>Uğradığın yerler</h2><p class="towns">${T.slice(0, 80).map(([n]) => `<i>${esc(n)}</i>`).join('')}</p>` : '<p class="why">Rota modunda geçtiğin her kasaba buraya yazılır.</p>'}`;
  }
}

// ---------------------------------------------------------------- the voice: the phone's own Turkish speech
export class Voice {
  constructor() { this.on = true; this.v = null; const find = () => { try { this.v = speechSynthesis.getVoices().find((v) => /^tr/i.test(v.lang)) || null; } catch { /* no speech here */ } }; try { find(); speechSynthesis.addEventListener?.('voiceschanged', find); } catch { /* no speech here */ } }
  say(t) { if (!this.on || this.mute || typeof speechSynthesis === 'undefined') return; try { if (speechSynthesis.pending) return; const u = new SpeechSynthesisUtterance(t); u.lang = 'tr-TR'; if (this.v) u.voice = this.v; u.rate = 1.04; u.volume = this.vol ?? 1; u.onstart = () => this.duck?.(true); u.onend = u.onerror = () => this.duck?.(false); speechSynthesis.speak(u); } catch { /* no speech here */ } }
  stop() { try { speechSynthesis.cancel(); } catch { /* no speech here */ } }
}

// ---------------------------------------------------------------- the pilot: keeps lane, limit and distance, overtakes where there is a lane for it
export function pilot(st, cy, sim, inp, dt, limit, grip) {
  const L = cy.locate(sim.x, sim.z), v = sim.speed, ly = cy.layout(L.s), n = Math.min(ly.n, cy.layout(L.s + 90).n), lane = (li) => -(ly.mh + 1.75 + 3.5 * li), me = { s: L.s, dir: 1, len: 4.4 }, look = (li) => cy._near(me, lane(li), null, 0); st.t = (st.t || 0) - dt; if (st.li === undefined) st.li = n - 1; if (st.li > n - 1) st.li = n - 1;
  let want = limit * 0.97 / 3.6; for (let a = 8; a < 30 + v * v / 5; a += a < 60 ? 8 : 22) { const k = Math.abs(cy.kapK(Math.round((L.s + a) / 2) + cy.k0)) + 1e-4; want = Math.min(want, Math.sqrt(3.1 * grip * grip / k + 2 * 2.6 * grip * Math.max(0, a - 8))); if (cy.layout(L.s + a).p > 0.3 && a < 160) want = Math.min(want, 13 + a * 0.12); }
  let q = look(st.li); if (st.t < 0 && n > 1 && Math.abs(L.d - lane(st.li)) < 0.7) { const free = (li) => { const r = look(li); return r.gA > 45 + Math.max(0, v - r.vA) * 5 && r.gB > 12 + Math.max(0, r.vB - v) * 3; }; if (q.gA < 45 + v && q.vA < want - 2 && st.li > 0 && free(st.li - 1)) { st.li--; st.t = 4; } else if (st.li < n - 1 && look(st.li + 1).gA > 130 && free(st.li + 1)) { st.li++; st.t = 5; } q = look(st.li); }
  const gap = q.gA - 6 - v * 1.3; if (q.gA < 200) want = Math.min(want, Math.max(0, q.vA + gap * 0.32)); const e = want - v; inp.throttle = Math.max(0, Math.min(1, 0.16 + e * 0.35)); inp.brake = e < -1.4 ? Math.min(1, -e * 0.16) : 0; if (want < 0.6 && v < 1) { inp.throttle = 0; inp.brake = 1; } inp.hand = false;
  const a = 5 + v * 0.52, p = cy.at(L.s + a, lane(st.li)), h = Math.atan2(p[0] - sim.x, p[2] - sim.z) - sim.psi, er = Math.atan2(Math.sin(h), Math.cos(h)); inp.steer = Math.max(-1, Math.min(1, -er * (4.6 / (1 + v / 26)))); st.off = Math.abs(er) > 1.2;
}
