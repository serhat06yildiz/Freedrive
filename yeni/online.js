// The Online page of the menu: open servers, a server of one's own, the friends in it, the invitation. What it needs of the game comes in as G (game.js).
import { VER, clean } from './net.js';
import { plane } from './route-data.js';
import { canZip, offBy, packRoute, readRoute } from './recipe.js';

const $ = (id) => document.getElementById(id), wait = (ms) => new Promise((r) => setTimeout(r, ms)), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const far = (d) => (d < 950 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(d < 9950 ? 1 : 0) + ' km');
const WHY = { nobody: 'Nobody is in this server any more.', full: 'This server is full.', blocked: 'Your phone and the others could not reach each other. Mobile networks sometimes block this. Try Wi-Fi, or let another friend open the server.', version: 'You and the host have different versions of the game. Both of you reload the page, then try again.', gone: 'The server closed before you got in.', road: 'The road of this server did not come through. Try again.' };
// an invitation: #room=abcd2345@39.9208,32.8541,Ankara, on a route with its other end behind that: ...@39.7667,30.5256,Eskişehir (the places are for the first one to come)
export function invitation(hash) {
  const m = /#room=([a-z0-9]{8})(?:@(-?[\d.]+),(-?[\d.]+)(?:,([^@\s]*))?)?(?:@(-?[\d.]+),(-?[\d.]+),([^@\s]*))?/.exec(hash || ''); if (!m) return null;
  const spot = (la, lo, n, d) => { const lat = +la, lon = +lo; if (!la || !(Math.abs(lat) < 85) || !(Math.abs(lon) <= 180)) return null; let name = d; try { name = clean(decodeURIComponent(n || ''), 60) || d; } catch { /* a broken link still has its number */ } return { name, cc: '', at: [lon, lat] }; };
  const start = spot(m[2], m[3], m[4], 'Start'), to = start && spot(m[5], m[6], m[7], 'Destination'); return { id: m[1], start, to };
}
const where = (o) => (o.to ? `on the road from ${o.start.name} to ${o.to.name}` : `near ${o.start.name}`);

export class Online {
  constructor(net, crew, G) {
    this.net = net; this.crew = crew; this.G = G; this.wantOpen = true; this.sig = {}; this.inv = null; this.kind = null;
    $('create').addEventListener('click', () => this.create()); $('leave').addEventListener('click', () => this.leave()); $('oshare').addEventListener('click', () => this.share()); $('ojoin').addEventListener('click', () => { const v = this.inv; if (v) this.join(v.id, v.start, v.to); }); $('onot').addEventListener('click', () => { this.inv = null; this._hash(''); this.render(); });
    G.seg('onopen', (v) => { this.wantOpen = v === '1'; this.render(); }); G.seg('oopen', (v) => { net.set({ open: v === '1' }); this.render(); });
    G.seg('okind', (v) => { this.kind = v; this.msg(''); this.render(); });
    // a game on the Home Screen has no address bar, and links open in the browser: so one can paste the link here
    $('opaste').hidden = !G.app; const paste = () => { const t = $('ocode').value.trim(), v = invitation(t) || (/^[a-z0-9]{8}$/.test(t) ? { id: t, start: null, to: null } : null); if (!v) { this.msg('That is not an invite link. Copy the whole link and paste it here.'); return; } $('ocode').value = ''; $('ocode').blur(); this.join(v.id, v.start, v.to); }; $('ogo').addEventListener('click', paste); $('ocode').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') paste(); });
    $('nick').value = G.nick(); $('nick').addEventListener('input', () => G.setNick($('nick').value)); $('olink').addEventListener('focus', () => $('olink').select());
    net.on('list', () => this.render()); net.on('players', () => this.render()); net.on('room', () => this.render()); net.on('info', () => { G.room(net.room.info, net.lead); this.render(); });
    net.on('came', (P) => { if (net.room?.ready) G.say(P.nick + ' joined', 'good'); this.render(); }); net.on('left', (P) => { if (net.room?.ready && P.known) G.say(P.nick + ' left'); });
    net.on('lead', (id, was) => { const R = net.room; if (!R?.info) return; G.room(R.info, net.lead); if (was && R.ready) G.say(net.lead ? 'You are the host now' : (net.players.get(id)?.nick || 'Another player') + ' is the host now', 'gold'); this.render(); });
    net.on('other', (id) => { if (!this.busy) this.join(id, net.room?.info?.start, net.room?.info?.to); });
    addEventListener('hashchange', () => this.invited()); setInterval(() => { if (this.on) this._mates(); }, 1000);
  }
  msg(t) { $('onmsg').textContent = t || ''; }
  // the page comes up or goes away
  show(on) { this.on = on; this.net.look(on); if (on) { this.msg(''); this.render(); } else this.G.form(''); }      // the form for the start goes back to the Drive page
  _hash(h) { try { history.replaceState(null, '', location.pathname + location.search + h); } catch { /* inside a frame */ } }
  link() { const R = this.net.room, q = (s) => `@${s.at[1].toFixed(4)},${s.at[0].toFixed(4)},${encodeURIComponent(s.name)}`; return `#room=${R.id}${q(R.info.start)}${R.info.to ? q(R.info.to) : ''}`; }
  invited() { const v = invitation(location.hash); if (!v || v.id === this.net.room?.id) return false; this.inv = v; this.G.open(); this.render(); return true; }

  // ---------------------------------------------------------------- in and out
  async create() {
    if (this.busy) return; const { G, net } = this; this.msg(''); this.busy = true; this.render(); try {
      const k = G.running() ? G.kind() : this.kind || G.kind(); if (G.needPlace(k)) {
        if (G.running()) { this.msg('Free drive has no servers. Go to the main menu and pick a real route or free roam.'); return; } if (k === 'route') { if (!$('rfrom').value.trim() || !$('rto').value.trim()) { this.msg('Fill in where you start and where you are going first.'); return; } if (!await G.trip.build()) { this.msg($('rmsg').textContent); return; } }
        else { if (!$('sfrom').value.trim()) { this.msg('Pick a place to start from first.'); return; } if (!await G.roam.build()) { this.msg($('smsg').textContent); return; } }
      }
      await this._host(null);
    } catch (e) { console.error(e); G.wait(null); this.msg('The server could not be opened. Check your connection and try again.'); } finally { this.busy = false; this.render(); }
  }
  async _host(id, open = this.wantOpen) { const { G, net } = this, w = G.world(), q = (p) => ({ name: p.name, cc: p.cc || '', at: p.at }), world = w.roam ? { kind: 'roam', start: q(w.start), place: w.whereName()?.name || w.start.name } : { kind: 'route', start: q(w.from), to: q(w.to), place: w.title }; await net.open({ ...world, open, ...G.mine() }, id); this._mine(w); this.crew.link(); net.room.ready = true; this.inv = null; G.room(net.room.info, true); this._hash(this.link()); await G.start(); G.say(open ? 'Your server is in the list' : 'Your server is open. Invite your friends', 'good'); }
  // the road of the room is here now: others can have it from this phone too
  _mine(w) { const R = this.net.room, C = {}; if (w.roam || !R) { this.net.give = null; return; } this.road = { key: R.info.key, rt: w }; this.net.give = (zip) => (C[zip] ??= packRoute(w, zip)); }
  async join(id, start = null, to = null) {
    if (this.busy) return; const { G, net } = this; this.busy = true; this.msg(''); this.render(); G.wait('Connecting to the server…', 0.03); let back = null; try {
      const info = await net.join(id); G.room(info, net.lead); this._hash(this.link()); await this._into(info); net.room.ready = true; this.inv = null; await G.start(); const L = net.players.get(net.room.lead); G.say(L ? `You are in ${L.nick}'s server` : 'You are in the server', 'good');
    } catch (e) { G.wait(null); if (!e.why) console.error(e); if (net.room) await net.leave(); G.room(null); back = e.why || 'broken'; if (back !== 'nobody' || !start) { this._hash(''); this.inv = null; this.msg(WHY[back] || e.say || 'That did not work. Try again.'); } }
    // the link still counts: whoever comes first opens the server again
    if (back === 'nobody' && start) { try { if (!await (to ? G.trip.build(0, { from: start, to }) : G.roam.build({ start }))) { this.msg($(to ? 'rmsg' : 'smsg').textContent); return; } await this._host(id, false); G.say('Nobody is here yet, so you are the host', 'gold'); } catch (e) { console.error(e); G.wait(null); this.msg('That did not work. Try again.'); } }
    this.busy = false; this.render();
  }
  // the world of the room, loaded round whoever is in it; and out on the road, behind him
  async _into(info, P = null) {
    const { G, net, crew } = this, t0 = performance.now(), find = () => { if (P) return P; const L = net.players.get(net.room?.lead); if (L && crew.where(L)) return L; for (const q of net.players.values()) if (crew.where(q)) return q; return null; }; let who = find(); while (!who && performance.now() - t0 < 2500 && net.room) { await wait(80); who = find(); }
    if (info.kind === 'route') {
      let rt = this.road?.key === info.key && G.world() === this.road.rt ? this.road.rt : null; crew.idle(); if (!rt) {
        G.wait('Getting the road from the host…', 0.04); const given = await readRoute(await net.road(canZip, (f) => G.wait(`Getting the road from the host… ${Math.round(f * 100)}%`, 0.04 + f * 0.04))), near = (r) => { const w = find(), p = w && crew.where(w); return p ? Math.max(24, r.near(r.toMap(p[0] - r.ox, p[1] - r.oz)).s - 20) : 24; };
        if (!await G.trip.build(near, { from: info.start, to: info.to, given })) throw Object.assign(new Error('world'), { say: G.trip.why }); if (!net.room) throw net._no('gone'); rt = G.world(); this._mine(rt); const off = offBy(rt, given.foot); this.off = off; if (off > 1.5) { console.warn('the road differs by', off); G.say('Part of the map did not load, so the road may differ a little from your friends\'', 'bad'); }
      } G.put(who && net.players.has(who.id) ? who : find()); return;
    }
    const p = who && crew.where(who), at = p ? plane(...info.start.at).from([-p[0], p[1]]) : null; crew.idle(); this.net.give = null; if (!await G.roam.build({ start: info.start, at })) throw Object.assign(new Error('world'), { say: G.roam.why }); if (!net.room) throw this.net._no('gone'); G.put(who && net.players.has(who.id) ? who : find());
  }
  async goTo(P) {
    if (this.busy || !this.net.room) return; const { G } = this; this.busy = true; try { if (!this.crew.where(P)) { this.msg(P.nick + ' is not on the road right now.'); return; } if (!G.near(P)) { G.wait(`Going to ${P.nick}…`, 0.03); await this._into(this.net.room.info, P); } else G.put(P); await G.start(); } catch (e) { G.wait(null); this.msg(e.say || 'That did not work. Try again.'); } finally { this.busy = false; this.render(); }
  }
  // back to where the room was opened
  async again(start) { if (this.busy) return; this.busy = true; try { this.crew.idle(); if (await this.G.roam.build({ start })) await this.G.start(); } finally { this.busy = false; this.render(); } }
  async leave() { this.crew.idle(); await this.net.leave(); this._hash(''); this.G.room(null); this.msg(''); this.render(); }
  async share() {
    const url = location.origin + location.pathname + location.search + this.link(), I = this.net.room.info, text = I.to ? `Drive with me in Driveatlas, ${where(I)}` : `Drive with me in Driveatlas, near ${I.place || I.start.name}`; if (navigator.share) try { await navigator.share({ title: 'Driveatlas', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); $('oshare').querySelector('small').textContent = 'Link copied'; setTimeout(() => { $('oshare').querySelector('small').textContent = 'Send the link'; }, 2500); } catch { $('olink').hidden = false; $('olink').value = url; $('olink').focus(); }
  }

  // ---------------------------------------------------------------- what is on the page
  render() {
    if (!this.on) return; const { net, G } = this, R = net.room, inR = !!(R && R.info && R.ready), st = net.status; $('oinv').hidden = !this.inv || inR; if (this.inv) $('oinvt').textContent = this.inv.start ? `A friend invites you to drive together ${where(this.inv)}.` : 'A friend invites you to drive together.';
    $('ojoin').disabled = $('create').disabled = this.busy; $('oroom').hidden = !inR; $('onew').hidden = inR || !!this.inv; $('olist').hidden = inR || !!this.inv; const k = G.running() ? G.kind() : this.kind || G.kind(); G.form(this.on && !inR && !this.inv ? k : '');
    if (!inR) { $('okind').hidden = G.running(); $('okind').innerHTML = G.segHTML([['route', 'Real route'], ['roam', 'Free roam']], k); const w = G.needPlace(k) ? null : G.world(); $('ohere').textContent = !w ? '' : w.roam ? `It opens where you are now, near ${w.whereName()?.name || w.start.name}.` : `It opens on your route, ${w.title}.`; $('onopen').innerHTML = G.segHTML([['1', 'Open to everyone'], ['0', 'Friends only']], this.wantOpen ? '1' : '0'); $('onopenwhy').textContent = this.wantOpen ? 'Everybody sees it in the list of open servers and can join.' : 'Only people with your link can join.'; }
    else {
      $('oopen').innerHTML = G.segHTML([['1', 'Open to everyone'], ['0', 'Friends only']], R.info.open ? '1' : '0'); for (const b of $('oopen').children) b.disabled = !net.lead; $('oopenwhy').textContent = (R.info.open ? 'In the list of open servers.' : 'Only people with the link can join.') + (net.lead ? '' : ' The host decides this.');
      $('oplace').textContent = R.info.to ? `Route: ${R.info.start.name} to ${R.info.to.name}` : `Free roam, near ${R.info.place || R.info.start.name}`; const ow = G.names(R.info); $('oworldwhy').textContent = net.lead ? '' : `Set by the host: ${ow.join(', ').toLowerCase()}.`; $('oworld').hidden = !net.lead; if (net.lead) G.worldRows(); this._mates();
    }
    $('onstat').textContent = this.busy ? 'connecting…' : st === 'wait' ? 'connecting…' : st === 'bad' ? 'no connection' : ''; this._rooms(st, inR);
  }
  _mates() {
    const { net, G } = this, R = net.room; if (!R?.ready || !this.on) return; $('ocount').textContent = `${net.players.size + 1} of ${net.max}`; const rows = [{ id: net.me, nick: G.nick() + ' (you)', me: true }, ...[...net.players.values()].sort((a, b) => a.born - b.born)].map((P) => ({ P, n: P.nick, host: P.id === R.lead, t: P.me ? '' : P.on ? far(P.d) + ' away' : 'not on the road', ms: P.rtt ? Math.round(P.rtt) + ' ms' : '', go: !P.me && !!P.on }));
    const sig = JSON.stringify(rows.map((r) => [r.n, r.host, r.go])), box = $('omates'); if (sig !== this.sig.mates || box.children.length !== rows.length) { this.sig.mates = sig; box.replaceChildren(...rows.map((r) => { const d = el('div', 'grow'), i = el('div', 'ginfo'), b = el('b', '', r.n); i.append(b, el('span')); d.append(i); if (!r.P.me) { const g = el('button', 'ghost gjoin', 'Go to'); g.disabled = !r.go; g.addEventListener('click', () => this.goTo(r.P)); d.append(g); } return d; })); }
    rows.forEach((r, i) => { box.children[i].querySelector('span').textContent = [r.host ? 'Host' : '', r.t, r.ms].filter(Boolean).join(', '); });
  }
  _rooms(st, inR) {
    const { net, G } = this, L = net.rooms, sig = JSON.stringify([st, inR, this.busy, net.searching, L.map((g) => [g.id, g.name, g.place, g.n, g.max, g.traf, g.ms && Math.round(g.ms / 20), g.v])]); if (sig === this.sig.rooms) return; this.sig.rooms = sig;
    const items = L.map((g) => { const row = el('div', 'grow'), i = el('div', 'ginfo'); i.append(el('b', '', g.name + (g.place ? ', ' + g.place : '')), el('span', '', [`${g.n} of ${g.max} players`, G.traf(g.traf).toLowerCase(), g.ms ? g.ms + ' ms' : ''].filter(Boolean).join(', '))); const b = el('button', 'ghost gjoin', g.v !== VER ? 'Other version' : g.n >= g.max ? 'Full' : 'Join'); b.disabled = inR || this.busy || g.n >= g.max || g.v !== VER; b.addEventListener('click', () => this.join(g.id)); row.append(i, b); return row; });
    if (!items.length) items.push(el('p', 'gempty', st === 'bad' ? 'The matching network does not answer. Check your connection.' : st === 'wait' || net.searching ? 'Looking for open servers…' : inR ? 'No other open servers.' : 'No open servers right now. Open one below.')); $('games').replaceChildren(...items);
  }
}
