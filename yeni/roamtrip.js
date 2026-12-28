// "Free roam" in the menu: only a place to start from. Everything around it is fetched as one drives (roam.js).
import { findPlace, RouteError } from './route-data.js';
import { Roam } from './roam.js';
import { reason } from './trip.js';
import { PickMap } from './pickmap.js';
import { countryName } from './tuner.js';

const $ = (id) => document.getElementById(id), KEY = 'fd-roam';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }, write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage blocked */ } };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IDEAS = [['Kaş', 'TR', 29.6377, 36.2018], ['Ankara', 'TR', 32.8541, 39.9208], ['Kotor', 'ME', 18.7712, 42.4247], ['Positano', 'IT', 14.485, 40.6281], ['Bormio', 'IT', 10.3703, 46.4669], ['Åndalsnes', 'NO', 7.6871, 62.5675]];

export class RoamTrip {
  // go(world): called when the start is ready; busy(text, p); guest(): in somebody else's game
  constructor({ go, busy, guest }) {
    this.go = go; this.busy = busy; this.guest = guest; this.pick = null; const el = $('sfrom'), list = $('sfroml'); let t = 0, my = 0;
    const close = () => { list.hidden = true; list.innerHTML = ''; }, choose = (p) => { this.pick = p; el.value = p.name; close(); el.blur(); this.show(); };
    const ask = async () => {
      const id = ++my, q = el.value; if (q.trim().length < 2) return close(); let R = [], err = null; try { R = await findPlace(q); } catch (e) { err = e; } if (id !== my || document.activeElement !== el) return;
      list.hidden = false; list.innerHTML = R.length ? R.slice(0, 5).map((p, i) => `<button data-i="${i}"><b>${esc(p.name)}</b><span>${esc(p.where)}</span></button>`).join('') : `<p>${err ? esc(reason(err)) : 'No place by that name'}</p>`;
      for (const b of list.querySelectorAll('button')) { b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', () => choose(R[+b.dataset.i])); }
    };
    el.addEventListener('input', () => { this.pick = null; this.show(); clearTimeout(t); t = setTimeout(ask, 350); }); el.addEventListener('focus', () => el.select()); el.addEventListener('blur', () => { my++; clearTimeout(t); setTimeout(close, 120); });
    el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click(); else ask(); } });
    $('sfromm').addEventListener('click', async () => {
      if (this.working) return; el.blur(); close(); const q = el.value.trim(); let at = this.pick?.at, zoom = 14.6; if (!at && q.length > 1) { try { at = (await findPlace(q))[0]?.at; } catch { /* the map opens all the same */ } }
      if (!at) { at = read()?.at; zoom = 11; } if (!at) { at = [Math.max(-120, Math.min(140, -new Date().getTimezoneOffset() / 4 - 12)), 42]; zoom = 4; } (this.map ??= new PickMap()).show({ title: 'Where do you want to start?', ok: 'Start here', at, zoom, other: undefined, done: choose });
    });
    $('sideas').innerHTML = IDEAS.map(([n, cc], i) => `<button class="idea" data-i="${i}"><b>${n}</b><span>${esc(countryName(cc))}</span></button>`).join(''); for (const b of $('sideas').children) b.addEventListener('click', () => { const [name, cc, lon, lat] = IDEAS[+b.dataset.i]; choose({ name, where: '', cc, at: [lon, lat] }); this.build(); });
    $('scont').addEventListener('click', () => { const v = read(); if (v) { choose(v); this.build(); } }); this.show();
  }
  msg(t, bad) { const m = $('smsg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); }
  // another start is filled in than the one the world was opened at
  get other() { const w = this.world, n = $('sfrom').value.trim(); return !!n && !(w && n === w.start.name); }
  show() { const v = read(), c = $('scont'); c.hidden = !v || !!this.world; if (!c.hidden) c.textContent = `Continue near ${v.near || v.name}`; }
  // o: { start, at } in a room: the world of the room, seen from the place at
  async build(o = null) {
    if (this.working || (!o && this.guest())) return false; let made = false; this.working = true; this.msg(''); document.activeElement?.blur?.();
    try {
      if (!o && !this.pick) { const q = $('sfrom').value.trim(); this.busy(`Looking for ${q}…`, 0.01); const R = await findPlace(q); if (!R.length) throw Object.assign(new RouteError('empty', q), { say: `"${q}" was not found. Check the name or pick it from the list.` }); this.pick = R[0]; $('sfrom').value = R[0].name; }
      if (o) { this.pick = o.start; $('sfrom').value = o.start.name; } const w = await Roam.open(o ? o.start : this.pick, this.busy, o?.at); this.world = w; await this.go(w); this.save(w); made = true;
    } catch (e) { console.warn('free roam', e); this.busy(null); this.msg(e.say || reason(e), true); if (o) this.why = e.say || reason(e); }
    this.working = false; this.show(); return made;
  }
  // where the car is now: the place to go on from next time
  save(w) { const [lon, lat] = w.pl.from([-w.at[0], w.at[1]]), n = w.whereName()?.name || w.start.name; write({ name: n, near: n, at: [+lon.toFixed(5), +lat.toFixed(5)], cc: w.lands[0]?.[1] || w.start.cc || '' }); }
}
