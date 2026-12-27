// Online: rooms that live on the players' own phones; there is no server of ours.
// Players find each other through free public relays (only tiny connection offers pass through them) and then talk to each other directly, everyone to everyone.
// Lobby: whoever has the list open is there, and the host of an open room, who tells about it. A room for friends is not told about: one gets in with its link.
// Host: the player who opened the room. He sets the time, the weather and the traffic, and lets others in. While he plays he keeps telling the others who comes
// next, best phone first. When he is gone for more than a second the first of them goes on, and nothing in the room is lost: cars, clock and settings are
// known to everyone (roamtraffic.js, crew.js).
export const MAX_PLAYERS = 8, VER = 2;
const APP = 'driveatlas-roam', BEAT = 400, LOST = 1400, ID = /^[a-z0-9]{8}$/, ABC = 'abcdefghijkmnpqrstuvwxyz23456789';
// text from other players: without control, invisible and direction characters, and not longer than n
export const clean = (s, n) => String(s ?? '').replace(/[\p{C}\u00ad\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180e\u3164\ufe00-\ufe0f\uffa0]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d), int = (v, lo, hi, d) => { const x = Math.trunc(num(v, d)); return x < lo || x > hi ? d : x; };
const now = () => performance.now(), hush = (p) => p?.catch?.(() => {});
const place = (p) => (p && Array.isArray(p.at) && p.at.length === 2 && Math.abs(num(p.at[0], 999)) <= 180 && Math.abs(num(p.at[1], 999)) <= 85 ? { name: clean(p.name, 60) || 'Start', cc: /^[A-Z]{2}$/.test(p.cc) ? p.cc : '', at: [p.at[0], p.at[1]] } : null);

export class Net {
  // relays: other ones than the library's own (only for tests)
  constructor(relays = null) {
    this.relays = relays; this.status = 'off'; this.rooms = []; this.room = null; this.players = new Map(); this.ls = {}; this.ads = new Map(); this.mode = 'off'; this.fps = 60; this.max = MAX_PLAYERS;
    this.self = { n: 'Player' }; this.rev = 1; this.age = 0; const hidden = () => this._hidden(document.hidden); document.addEventListener('visibilitychange', hidden); addEventListener('pagehide', () => { if (this.room) this._pass(true); });
    addEventListener('online', () => this._wake()); navigator.getBattery?.().then((b) => { this.bat = b; }, () => {});
  }
  on(ev, fn) { (this.ls[ev] ||= []).push(fn); } emit(ev, ...a) { for (const f of this.ls[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }
  cfg(more) { return { appId: APP, identity: 'none', ...(this.relays ? { relayConfig: { urls: this.relays, redundancy: this.relays.length } } : {}), ...more }; }
  async _load() { if (this.T) return; this.T = await import('./trystero.js'); this.since = now(); }
  _state() { if (this.mode === 'off' && !this.room) return this._status('off'); let open = false; try { open = Object.values(this.T.getRelaySockets()).some((s) => s.readyState === 1); } catch { /* not yet */ } if (open) this.since = now(); this._status(open ? 'on' : now() - this.since > 20000 ? 'bad' : 'wait'); }
  _status(s) { if (s !== this.status) { this.status = s; this.emit('list'); } }

  // ---------------------------------------------------------------- the list of open rooms
  // look: the list is on the screen
  async look(on) { this.looking = on; await this._lobby(); }
  // the host of an open room
  get shows() { const r = this.room; return !!r && !!r.info?.open && r.lead === this.me; }
  async _lobby() {
    const want = this.looking || this.shows ? 'in' : 'off'; if (this.shown && !this.shows && this.L) hush(this.L.ad.send({ x: 1 })); this.shown = this.shows; if (want === this.mode) return this._tell(); const my = this.lq = (this.lq || 0) + 1; this.mode = want; if (want !== 'off') { this._status('wait'); try { await this._load(); } catch (e) { console.error(e); this.mode = 'off'; this._status('bad'); return; } }
    const old = this.L; this.L = null; if (old) { try { await old.room.leave(); } catch { /* gone already */ } } if (my !== this.lq) return; clearInterval(this.lt); if (want === 'off') { this.ads.clear(); this._list(); this._state(); return; }
    const room = this.T.joinRoom(this.cfg(), 'lobby'), ad = room.makeAction('ad'), L = this.L = { room, ad }; this.lookT = now();
    ad.onMessage((d, c) => { if (this.L !== L || !d || typeof d !== 'object') return; const k = c.peerId; if (d.x) { this.ads.delete(k); this._list(); return; } if (!ID.test(d.id)) return; const o = this.ads.get(k); this.ads.set(k, { id: d.id, name: clean(d.n, 24) || 'Player', place: clean(d.p, 40), n: int(d.c, 1, 99, 1), max: int(d.m, 1, 99, 8), traf: int(d.t, 0, 9, 3), v: int(d.v, 0, 1e6, 0), peer: k, at: now(), ms: o?.id === d.id ? o.ms : null, age: o?.id === d.id ? o.age : now() }); if (!o) this._ping(L, k); this._state(); this._list(); });
    room.onPeerJoin(({ peerId }) => { if (this.L === L) this._tell(peerId); }); room.onPeerLeave(({ peerId }) => { if (this.L === L && this.ads.delete(peerId)) this._list(); }); room.onError(() => {});
    let n = 0; this.lt = setInterval(() => { this._state(); this._tell(); const t = now(); let ch = false; for (const [k, a] of this.ads) if (t - a.at > 7000) { this.ads.delete(k); ch = true; } if (ch || n++ % 4 === 0) this._list(); if (n % 5 === 0) for (const k of this.ads.keys()) this._ping(L, k); }, 1500); this._state();
  }
  async _ping(L, k) { try { const ms = await L.room.ping(k), a = this.ads.get(k); if (a) { a.ms = Math.round(ms); this._list(); } } catch { /* he has just left */ } }
  _tell(to) { const r = this.room, L = this.L; if (!L || !this.shows) return; hush(L.ad.send({ id: r.id, n: this.self.n, p: r.info.place || r.info.start.name, c: 1 + this.players.size, m: this.max, t: r.info.traf, v: VER }, to ? { target: to } : undefined)); }
  _list() { const S = new Map(); for (const a of [...this.ads.values()].sort((a, b) => b.at - a.at)) if (!S.has(a.id) && a.id !== this.room?.id) S.set(a.id, a); this.rooms = [...S.values()].sort((a, b) => a.age - b.age); this.emit('list'); }
  get searching() { return now() - (this.lookT || 0) < 9000; }

  // ---------------------------------------------------------------- a room of one's own, or somebody's
  // info: { start: { name, cc, at }, open, traf, tod, wx, ... }
  async open(info, id = null) {
    await this._load(); await this.leave(); if (!id) id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ABC[b % 32]).join('');
    await this._enter(id, { ...info, v: VER, key: Math.random().toString(36).slice(2, 10), r: 1 }); return id;
  }
  // -> what the room is like; else an error with .why: nobody, blocked, full, version, gone
  async join(id) {
    if (!ID.test(id)) throw this._no('nobody'); await this._load(); await this.leave(); await this._enter(id, null); const R = this.room;
    return new Promise((ok, no) => { const t0 = now(), t = setInterval(() => { const end = (why) => { clearInterval(t); R.wait = null; if (this.room === R) this.leave(); no(this._no(why)); }; if (this.room !== R) return end(R.why || 'gone'); if (R.info && R.lead) { clearInterval(t); R.wait = null; if (R.info.v !== VER) return end('version'); return ok(R.info); }
      const d = now() - t0; if (R.why) return end(R.why); if (d > (this.players.size ? 24000 : R.tried ? 20000 : 13000)) end(R.tried ? 'blocked' : 'nobody'); }, 60); });
  }
  _no(why) { return Object.assign(new Error(why), { why }); }
  async _enter(id, info, again) {
    const room = this.T.joinRoom(this.cfg(), id), R = this.room = { id, room, info, lead: null, epoch: again?.epoch || 0, order: [], co: again?.co ?? 0, born: again?.born ?? now(), ready: !!again?.ready, alone: now(), woke: again ? now() : 0 }, is = (f) => (d, c) => { if (this.room !== R) return; const P = this.players.get(c.peerId); if (P) { P.at = now(); f(d, P); } };
    this.players.clear(); const A = (R.A = {}); for (const k of ['beat', 'info', 'who', 'bye', 'ping', 'say', 'fast', 'want', 'road']) A[k] = room.makeAction(k);
    A.beat.onMessage(is((d, P) => this._beat(R, d, P))); A.info.onMessage(is((d, P) => this._info(R, d, P))); A.who.onMessage(is((d, P) => { if (d?.ask) return void hush(A.who.send({ ...this.self, r: this.rev }, { target: P.id })); this._who(P, d); this.emit('players'); })); A.ping.onMessage(is((d, P) => this._pong(R, d, P))); A.say.onMessage(is((d, P) => { if (d && typeof d === 'object') this.emit('say', d, P); })); A.fast.onMessage(is((d, P) => this._fast(P, d)));
    A.want.onMessage(is((d, P) => this._want(R, d, P))); A.road.onMessage(is((d, P) => R.got?.(P.id, 1, d))); A.road.onReceiveProgress?.((f, c) => { const P = this.room === R && this.players.get(c.peerId); if (P) { P.at = now(); R.got?.(P.id, num(f)); } });
    A.bye.onMessage(is((d, P) => { P.gone = now(); if (d?.to && R.lead === P.id) this._follow(R, String(d.to), int(d.e, 0, 1e9, R.epoch + 1)); this.emit('gone', P); }));
    room.onPeerJoin(({ peerId }) => { if (this.room !== R) return; const P = { id: peerId, at: now(), born: now(), S: [], off: null, rtt: null, score: 0, nick: 'Player', car: 0, col: null, liv: 'plain', st: 0 }; this.players.set(peerId, P); this._line(R, P); hush(A.who.send({ ...this.self, r: this.rev }, { target: peerId })); this._ping1(R, P); setTimeout(() => this._ping1(R, P), 180); setTimeout(() => this._ping1(R, P), 420); this._send(R); if (R.lead === this.me) hush(A.info.send(this.players.size < this.max ? R.info : { no: 'full' }, { target: peerId })); this.emit('join', P); this.emit('players'); this._tell(); });
    room.onPeerLeave(({ peerId }) => { if (this.room !== R) return; const P = this.players.get(peerId); if (!P) return; this.players.delete(peerId); P.gone = now(); if (!this.players.size) R.alone = now(); this.emit('gone', P); this.emit('left', P); if (R.lead === peerId) this._next(R); this.emit('players'); this._tell(); });
    room.onError(() => { R.tried = true; });      // (heard of somebody, but no line came about)
    this.me = (await room.getSelf()).peerId; if (this.room !== R) return; if (again) { R.lead = again.lead; R.order = again.order; } if (info && !again) { R.lead = this.me; R.epoch = 1; R.co = 0; } clearInterval(this.bt); R.t = now(); let n = 0; this.bt = setInterval(() => { if (this.room !== R) return; const t = now(); if (t - R.t > 2500) this._wake(t - R.t); R.t = t; this._watch(R); this._send(R); if (++n % 4 === 0) for (const P of this.players.values()) this._ping1(R, P); this._state(); }, BEAT);
    this.emit('room'); this._lobby();
  }
  async leave() {
    const R = this.room; if (!R) return; if (this.players.size) this._pass(true); this.room = null; clearInterval(this.bt); const P = [...this.players.values()]; this.players.clear(); for (const p of P) try { p.ch?.close(); } catch { /* closed */ } this.emit('room'); this.emit('players'); this._lobby(); await new Promise((r) => setTimeout(r, 60)); try { await R.room.leave(); } catch { /* gone already */ }
  }
  get lead() { const r = this.room; return !!r && r.lead === this.me; }
  // what the host decides for everyone
  set(o) { const R = this.room; if (!R || R.lead !== this.me) return; Object.assign(R.info, o); R.info.r++; hush(R.A.info.send(R.info)); this.emit('info', R.info); this._lobby(); this._tell(); this.emit('players'); }
  who(o) { const s = { ...this.self, ...o }; if (JSON.stringify(s) === JSON.stringify(this.self)) return; this.self = s; this.rev++; if (this.room) hush(this.room.A.who.send({ ...s, r: this.rev })); this._tell(); }
  _who(P, d) { if (!d || typeof d !== 'object') return; P.rev = int(d.r, 0, 1e9, 0); P.nick = clean(d.n, 16) || 'Player'; P.car = int(d.c, 0, 63, 0); P.col = d.k === null || d.k === undefined ? null : int(d.k, 0, 63, null); P.liv = ['plain', 'stripes', 'drift', 'twotone'].includes(d.l) ? d.l : 'plain'; P.st = int(d.s, 0, 9, 0); if (!P.known) { P.known = true; setTimeout(() => { if (this.players.get(P.id) === P) this.emit('came', P); }, 1200); } }

  // ---------------------------------------------------------------- who is the host
  // how well this phone would do: awake, quick, on a good line, with some battery left
  _score() { const c = navigator.connection, b = this.bat, r = [...this.players.values()].map((p) => p.rtt).filter((v) => v !== null); return Math.round((document.hidden ? -1000 : 0) + Math.min(60, this.fps) + (c?.type === 'wifi' || c?.type === 'ethernet' ? 25 : c?.type === 'cellular' ? -10 : 0) + (c?.saveData ? -20 : 0) - (r.length ? r.reduce((a, v) => a + v, 0) / r.length / 6 : 0) + (b ? (b.charging ? 8 : b.level < 0.2 ? -40 : 0) : 0) + Math.min(10, (now() - (this.room?.born || 0)) / 12000)); }
  _send(R) { if (!this.players.size) return; const m = { e: R.epoch, l: R.lead, s: this._score(), ts: now(), v: this.rev }; if (R.lead === this.me) { const t = now(); R.order = [...this.players.values()].filter((p) => !p.gone && t - p.at < 1500 && p.score > -500).sort((a, b) => b.score - a.score).map((p) => p.id); m.o = R.order; m.t = m.ts + R.co; m.k = R.info?.key; m.i = R.info?.r; } this.emit('beat', m); hush(R.A.beat.send(m)); }
  _beat(R, d, P) {
    if (!d || typeof d !== 'object') return; P.score = num(d.s); if (P.score > -500) P.gone = 0; else P.gone ||= now(); if (P.off === null) P.off = num(d.ts) - now() + 30; const e = int(d.e, 0, 1e9, 0), l = typeof d.l === 'string' ? d.l : null; if (l && (e > R.epoch || (e === R.epoch && (!R.lead || (l !== R.lead && l < R.lead))))) this._follow(R, l, e, d.k);
    if (int(d.v, 0, 1e9, 0) !== (P.rev || 0) && now() - (P.whoT || 0) > 1200) { P.whoT = now(); hush(R.A.who.send({ ask: 1 }, { target: P.id })); }      // (missed who he is, or what he drives by now)
    if (P.id !== R.lead) return; if (Array.isArray(d.o)) R.order = d.o.filter((x) => typeof x === 'string').slice(0, 16); if (P.off !== null && Number.isFinite(d.t)) { const co = d.t - (num(d.ts) - P.off), q = co - R.co; R.co = Math.abs(q) > 250 || !R.set ? co : R.co + q * 0.1; R.set = true; } if (d.k && R.info?.key && d.k !== R.info.key) { if (now() - (R.other || 0) > 2500) { R.other = now(); this.emit('other', R.id); } return; }      // (two rooms by the same number: somebody opened it again while the first host was away)
    if (int(d.i, 0, 1e9, 0) > (R.info?.r || 0) && now() - (R.askT || 0) > 1500) { R.askT = now(); hush(R.A.info.send({ ask: 1 }, { target: P.id })); } this.emit('host', d);
  }
  _info(R, d, P) { if (!d || typeof d !== 'object') return; if (d.no) { if (!R.info) R.why = 'full'; return; } if (d.ask) { if (R.lead === this.me) hush(R.A.info.send(R.info, { target: P.id })); return; } const start = place(d.start); if (!start || typeof d.key !== 'string') return; const first = !R.info; if (!first && (P.id !== R.lead || d.key !== R.info.key || d.r <= R.info.r)) return; R.info = { v: int(d.v, 0, 1e6, 0), key: d.key.slice(0, 12), r: int(d.r, 0, 1e9, 1), start, kind: d.kind === 'route' && place(d.to) ? 'route' : 'roam', to: place(d.to), open: !!d.open, traf: int(d.traf, 0, 9, 3), tod: clean(d.tod, 12), wx: clean(d.wx, 12), hour: num(d.hour, 12), sky: d.sky && typeof d.sky === 'object' ? d.sky : null, place: clean(d.place, 60) }; if (!R.lead) this._follow(R, P.id, Math.max(R.epoch, 1)); this.emit('info', R.info, first); }
  // The road of a route, for somebody who comes in: from the host, else from anyone who drives on it (recipe.js). give(zip): bytes, set by online.js; onStep: 0..1
  async _want(R, d, P) { if (!this.give || now() - (P.askT || -1e9) < 4000) return; P.askT = now(); try { const b = await this.give(!!d?.zip); if (b && this.room === R && this.players.has(P.id)) await R.A.road.send(b, { target: P.id }); } catch (e) { console.warn('road', e); } }
  async road(zip, onStep) {
    const R = this.room, asked = new Set(); for (let n = 0; n < 4 && this.room === R; n++) {
      const P = [...this.players.values()].filter((p) => !p.gone && !asked.has(p.id)).sort((a, b) => (b.id === R.lead) - (a.id === R.lead) || b.score - a.score)[0]; if (!P) break; asked.add(P.id); hush(R.A.want.send({ zip }, { target: P.id }));
      const b = await new Promise((ok) => { let last = now(); const t = setInterval(() => { if (this.room !== R || !this.players.has(P.id) || now() - last > 12000) end(null); }, 200), end = (v) => { clearInterval(t); R.got = null; ok(v); }; R.got = (id, f, d) => { if (id !== P.id) return; last = now(); if (d !== undefined) end(d); else onStep?.(f); }; }); if (b) return b;
    } throw this._no(this.room === R ? 'road' : 'gone');
  }
  _follow(R, id, e) { const was = R.lead; R.epoch = Math.max(e, R.epoch); if (id === was) return; R.lead = id; const P = this.players.get(id); if (P) P.at = Math.max(P.at, now() - 300); if (id !== this.me) R.set = false; else R.set = true; this.emit('lead', id, was); this._lobby(); if (id === this.me && R.info) { R.info.r++; hush(R.A.info.send(R.info)); this._send(R); } this.emit('players'); }
  _alive(id) { const p = this.players.get(id); return !!p && !p.gone && now() - p.at < 1100; }
  _next(R) { if (!R.info || document.hidden) return; const L = R.order.filter((k) => k === this.me || this._alive(k)); if (L[0] === this.me || (!L.length && ![...this.players.keys()].some((k) => this._alive(k) && k < this.me))) this._follow(R, this.me, R.epoch + 1); }
  _watch(R) {
    const t = now(); if (!R.lead || R.lead === this.me || !R.info || document.hidden || t - R.woke < 7000) return; const P = this.players.get(R.lead), quiet = P ? t - P.at : 1e9; if (P && !P.gone && quiet < LOST) { R.late = 0; return; } R.late ||= t; if (!this.players.size && t - R.alone < 2500) return; this._next(R); if (R.lead !== this.me && t - R.late > 2600) this._follow(R, this.me, R.epoch + 1);
  }
  // goes away, or puts the phone in his pocket: hands over before it falls asleep
  _pass(all) { const R = this.room; if (!R || !this.players.size) return; const to = R.lead === this.me ? R.order.find((k) => this._alive(k)) : undefined; hush(R.A.bye.send({ to, e: to ? R.epoch + 1 : undefined })); if (to && !all) this._follow(R, to, R.epoch + 1); }
  _hidden(h) { const R = this.room; if (!R) return; if (h) { this.away = now(); this._pass(false); this._send(R); } else { this._wake(now() - (this.away || now())); this._send(R); } this.emit('hidden', h); }
  // Back again after a pause: the lines may be dead by now, and somebody else is the host. Goes in again by the same door
  _wake(slept = 0) { const R = this.room; if (!R || !R.info) return; R.woke = now(); R.slept = Math.max(R.slept || 0, slept); for (const P of this.players.values()) P.at = Math.max(P.at, now() - 200); clearTimeout(R.wt); R.wt = setTimeout(async () => { if (this.room !== R || document.hidden || R.lead === null) return; const live = [...this.players.values()].some((p) => now() - p.at < 1500); if (live) { R.slept = 0; return; } if (!R.had && R.slept < 4000) return; const keep = { lead: R.lead === this.me ? null : R.lead, order: [], epoch: R.epoch, co: R.co, born: R.born, ready: R.ready }; try { await R.room.leave(); } catch { /* gone already */ } if (this.room !== R) return; await this._enter(R.id, R.info, keep); if (this.room) this.room.had = true; if (this.room && !this.room.lead) setTimeout(() => { const q = this.room; if (q && q.id === R.id && !q.lead) this._follow(q, this.me, q.epoch); }, 7000); }, 2600); }

  // ---------------------------------------------------------------- lines and clocks
  // besides the library's own line, which keeps everything in order and so stalls when a packet is lost, one that just drops it: for what is out of date in a moment anyway
  _line(R, P) { R.had = true; try { const pc = R.room.getPeers()[P.id]?.connection; if (!pc?.createDataChannel) return; const ch = pc.createDataChannel('fast', { negotiated: true, id: 90, ordered: false, maxRetransmits: 0 }); ch.binaryType = 'arraybuffer'; ch.onmessage = (e) => { if (this.room === R && this.players.get(P.id) === P) { P.at = now(); this._fast(P, e.data); } }; P.ch = ch; } catch (e) { console.warn('fast line', e.message); } }
  _fast(P, d) { const b = d instanceof ArrayBuffer ? d : ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : null; if (b && b.byteLength >= 8) { this.rx = (this.rx || 0) + b.byteLength; P.gone = P.score > -500 ? 0 : P.gone; this.emit('fast', new DataView(b), P); } }
  fast(b, P) { const R = this.room; if (!R) return; this.tx = (this.tx || 0) + b.byteLength; const c = P.ch; if (c && c.readyState === 'open') { if (c.bufferedAmount < 48000) try { c.send(b); } catch { /* closing */ } return; } if (c && now() - P.born < 1500) return; hush(R.A.fast.send(new Uint8Array(b), { target: P.id })); }
  say(o, id) { const R = this.room; if (R && this.players.size) hush(R.A.say.send(o, id ? { target: id } : undefined)); }
  _ping1(R, P) { if (this.room === R && this.players.has(P.id)) hush(R.A.ping.send({ q: now() }, { target: P.id })); }
  _pong(R, d, P) { if (!d) return; if (Number.isFinite(d.q)) { hush(R.A.ping.send({ a: d.q, n: now() }, { target: P.id })); return; } if (!Number.isFinite(d.a) || !Number.isFinite(d.n)) return; const t = now(), rtt = t - d.a; if (rtt < 0 || rtt > 5000) return; P.S.push([rtt, d.n - (d.a + rtt / 2)]); if (P.S.length > 9) P.S.shift(); let b = P.S[0]; for (const s of P.S) if (s[0] < b[0]) b = s; const e = P.off === null ? 1e9 : b[1] - P.off; P.off = Math.abs(e) > 120 || P.S.length < 3 ? b[1] : P.off + e * 0.3; P.rtt = P.rtt === null ? rtt : P.rtt + (rtt - P.rtt) * 0.3; }
  // seconds on the clock of the room: the same on every phone
  get clock() { return (now() + (this.room?.co || 0)) / 1000; }
}
