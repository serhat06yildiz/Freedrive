// Online play over the artifact's live room.
// The lobby room carries the server list (each host advertises its game in its lobby presence);
// every game gets its own named room where each player publishes its car state as presence.
// Presence only (no event topics), so every invited viewer can play, whatever their share level.
// The host is the player who created the game: its listing is the server entry, its presence decides the map,
// and when it leaves the game closes. Each player simulates their own car (no input lag) and the others are
// rendered from the shared state with a small interpolation buffer.

const ID_RE = /^g-[a-z0-9]{6}$/;
const LIVS = new Set(['plain', 'stripes', 'drift', 'twotone']);
export const MAX_PLAYERS = 8;
// display text from other players: strip control / invisible / bidi characters, cap the length
export const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f­؜᠎​-‏‪-‮⁠-⁯﻿]/g, '').trim().slice(0, n);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const int = (v, lo, hi, d) => { const x = num(v, d) | 0; return x < lo || x > hi ? d : x; };

export class Net {
  kind = 'room';
  constructor() {
    this.room = null; this.status = 'off'; this.games = []; this.game = null; this.players = new Map();
    this.me = null; this.listing = null; this.lastSend = 0; this.ls = {};
  }
  on(ev, fn) { (this.ls[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const f of this.ls[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }
  setStatus(s) { if (s !== this.status) { this.status = s; this.emit('status', s); } }

  async init() {
    this.setStatus('wait');
    let room = null;
    try { room = window.claude?.use ? await window.claude.use('room') : null; } catch { room = null; }
    if (!room) { this.setStatus('off'); return false; }
    this.room = room;
    const dead = () => { this.room = null; this.games = []; this.emit('list', []); this.setStatus('off'); if (this.game) this.drop('conn'); };
    room.onConnection((c) => this.setStatus(c ? 'on' : 'wait'), dead);
    room.onPeers((ch) => this.scanLobby(ch.peers), dead);
    return true;
  }

  // ---- server list (lobby presence)
  scanLobby(peers) {
    const list = [];
    for (const p of peers) {
      if (p.kind !== 'viewer') continue;
      if (p.isMe && p.sameTab) this.me = p.peer;
      const g = p.presence && p.presence.g;
      if (!g || typeof g !== 'object' || !ID_RE.test(g.id)) continue;
      list.push({
        id: g.id, name: clean(g.name, 28) || 'Game', loc: 'track',
        n: int(g.n, 1, MAX_PLAYERS, 1), hostPeer: p.peer, mine: p.isMe && p.sameTab, guest: !!p.guest,
      });
    }
    list.sort((a, b) => (b.mine - a.mine) || a.name.localeCompare(b.name, 'tr'));
    this.games = list;
    this.emit('list', list);
  }

  // ---- create / join / leave
  async host(nick, loc) {
    if (!this.room) throw new Error('offline');
    const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
    const id = 'g-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => abc[b % 32]).join('');
    await this.enter(id, true, this.me);
    this.listing = { id, name: (clean(nick, 16) || 'Player') + '\'s game', loc, n: 1 };
    await this.room.presence({ g: { ...this.listing } });
    return id;
  }
  async join(g) {
    if (!this.room) throw new Error('offline');
    if (g.n >= MAX_PLAYERS) throw new Error('full');
    await this.enter(g.id, false, g.hostPeer);
    this.game.loc = g.loc;
  }
  async enter(id, isHost, hostPeer) {
    await this.leave();
    const r = await this.room.join(id);
    this.game = { id, r, isHost, hostPeer, loc: null, since: performance.now() };
    this.players.clear();
    const G = this.game;
    G.unsub = r.onPeers((ch) => { if (this.game === G) this.scanGame(ch); }, () => { if (this.game === G) this.drop('conn'); });
  }
  async leave() {
    const G = this.game; if (!G) return;
    this.game = null; this.players.clear();
    try { G.unsub?.(); } catch {}
    if (this.listing) { this.listing = null; this.room?.presence({ g: null }).catch(() => {}); }
    try { await G.r.leave(); } catch {}
    this.emit('players');
  }
  drop(why) { this.leave(); this.emit('ended', why); }

  // host only: change the map for everyone
  setLoc(loc) {
    if (!this.game?.isHost || !this.listing) return;
    this.game.loc = loc; this.listing.loc = loc;
    this.room.presence({ g: { ...this.listing } }).catch(() => {});
  }

  // ---- in-game state
  scanGame(ch) {
    const G = this.game, now = performance.now();
    for (const p of ch.left) this.players.delete(p.peer);
    for (const p of ch.joined.concat(ch.updated)) {
      if (p.kind !== 'viewer') continue;
      if (p.isMe && p.sameTab) { this.me = p.peer; if (G.isHost) G.hostPeer = p.peer; continue; }
      const pr = p.presence || {};
      let pl = this.players.get(p.peer);
      if (!pl) { pl = { peer: p.peer, buf: [], guest: !!p.guest, pc: 0, lastS: null }; this.players.set(p.peer, pl); }
      pl.nick = clean(pr.n, 16) || 'Player';
      pl.car = int(pr.c, 0, 3, 0); pl.col = pr.k === null || pr.k === undefined ? null : int(pr.k, 0, 7, null);
      pl.liv = LIVS.has(pr.l) ? pr.l : 'plain'; pl.st = int(pr.st, 0, 3, 0);
      pl.sc = Math.max(0, num(pr.sc)); pl.lap = num(pr.lp, 0) > 0 ? num(pr.lp) : null;
      pl.pcIn = int(pr.pc, 0, 1e9, 0); pl.loc = 'track';
      pl.host = p.peer === G.hostPeer;
      if (Array.isArray(pr.s) && pr.s.length >= 8 && pr.s !== pl.lastS) {
        pl.lastS = pr.s;
        pl.buf.push([now, pr.s.slice(0, 8).map((v) => num(v))]);
        if (pl.buf.length > 16) pl.buf.shift();
      }
      if (!G.isHost && p.peer === G.hostPeer && pl.loc !== G.loc) { G.loc = pl.loc; this.emit('loc', pl.loc); }
    }
    if (G.isHost && this.listing) {
      const n = Math.min(MAX_PLAYERS, ch.peers.filter((p) => p.kind === 'viewer').length || 1);
      if (n !== this.listing.n) { this.listing.n = n; this.room.presence({ g: { ...this.listing } }).catch(() => {}); }
    }
    this.emit('players');
  }

  // called every frame: throttled presence send + host-left check
  tick(state) {
    const G = this.game; if (!G) return;
    const now = performance.now();
    if (!G.isHost && now - G.since > 7000 && !G.r.peers().some((p) => p.peer === G.hostPeer)) { this.drop('host'); return; }
    if (now - this.lastSend < 66) return;          // ~15 Hz, well inside the shared budget
    this.lastSend = now;
    G.r.presence(state).catch(() => {});
  }

  // my place on the grid: order of arrival among the players in the room
  slot() {
    const G = this.game; if (!G) return 0;
    const ids = G.r.peers().filter((p) => p.kind === 'viewer').map((p) => p.peer).sort();
    const k = ids.indexOf(this.me); return k < 0 ? 0 : k % MAX_PLAYERS;
  }
}

// ---------------------------------------------------------------------------------------------------
// Account-free online play for when the game is hosted on any ordinary website.
// Players find each other through free public Nostr relays (only tiny connection offers pass through them),
// then talk directly browser-to-browser over WebRTC. No server of our own, no sign-in.
// Lobby room: every open game page joins it; hosts advertise their game there every second -> server list.
// Game room: one per game, max 8; each player streams its car state to the others ~15 times a second.
const APP_ID = 'sultanahmet-drift-v1';
const ADV_TTL = 6000;
export class P2PNet {
  kind = 'p2p';
  constructor(relayUrls = null) {
    this.status = 'off'; this.games = []; this.game = null; this.players = new Map(); this.me = null;
    this.listing = null; this.lastSend = 0; this.ls = {}; this.ads = new Map(); this.tickN = 0; this.relayUrls = relayUrls; this.started = 0;
  }
  on(ev, fn) { (this.ls[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const f of this.ls[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }
  setStatus(s) { if (s !== this.status) { this.status = s; this.emit('status', s); } }
  cfg(extra = {}) { return { appId: APP_ID, identity: 'none', ...(this.relayUrls ? { relayConfig: { urls: this.relayUrls, redundancy: this.relayUrls.length } } : {}), ...extra }; }

  async init() {
    this.setStatus('wait');
    try { this.T = await import('./trystero.js'); } catch (e) { console.error(e); this.setStatus('off'); return false; }
    this.started = performance.now();
    this.lobby = this.T.joinRoom(this.cfg(), 'lobby');
    this.adv = this.lobby.makeAction('ad');
    this.adv.onMessage((d, c) => this.gotAd(d, c.peerId));
    this.lobby.onPeerJoin(({ peerId }) => { if (this.listing) this.adv.send(this.listing, { target: peerId }).catch(() => {}); });
    this.lobby.onPeerLeave(({ peerId }) => { if (this.ads.delete(peerId)) this.rebuild(); });
    this.lobby.onError(() => {});
    setInterval(() => this.pulse(), 1000);
    this.pulse();
    return true;
  }
  searching() { return performance.now() - this.started < 8000; }
  pulse() {
    let open = false;
    try { open = Object.values(this.T.getRelaySockets()).some((s) => s.readyState === 1); } catch {}
    this.setStatus(open ? 'on' : performance.now() - this.started > 20000 ? 'off' : 'wait');
    const now = performance.now(); let ch = false;
    for (const [k, a] of this.ads) if (now - a.seen > ADV_TTL) { this.ads.delete(k); ch = true; }
    if (ch || this.tickN++ % 4 === 0) this.rebuild();
    if (this.listing) this.adv.send(this.listing).catch(() => {});
    const G = this.game;
    // the host's heartbeat runs on a timer, so it keeps going while its tab is in the background
    if (G && G.isHost) G.hb.send({ loc: G.loc }).catch(() => {});
    if (G && !G.isHost) {
      if (!G.heard && now - G.since > 20000) this.drop('reach');
      else if (G.heard && now - G.lastHost > 15000) this.drop('host');
    }
  }
  gotAd(d, lobbyPeer) {
    if (!d || typeof d !== 'object') return;
    if (d.gone) { if (this.ads.delete(lobbyPeer)) this.rebuild(); return; }
    if (!ID_RE.test(d.id) || typeof d.hp !== 'string' || d.hp.length > 80) return;
    this.ads.set(lobbyPeer, { id: d.id, name: clean(d.name, 28) || 'Game', loc: 'track', n: int(d.n, 1, MAX_PLAYERS, 1), hostPeer: d.hp, mine: false, seen: performance.now() });
    this.rebuild();
  }
  rebuild() {
    const list = [...this.ads.values()];
    const seen = new Set(); this.games = list.filter((g) => !seen.has(g.id) && seen.add(g.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    this.emit('list', this.games);
  }

  async host(nick, loc) {
    if (!this.T) throw new Error('offline');
    const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
    const id = 'g-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => abc[b % 32]).join('');
    await this.enter(id, true, null);
    this.game.hostPeer = this.me; this.game.loc = loc;
    this.listing = { id, name: (clean(nick, 16) || 'Player') + '\'s game', loc, n: 1, hp: this.me };
    this.adv.send(this.listing).catch(() => {});
    return id;
  }
  async join(g) {
    if (!this.T) throw new Error('offline');
    if (g.n >= MAX_PLAYERS) throw new Error('full');
    await this.enter(g.id, false, g.hostPeer);
    this.game.loc = g.loc;
  }
  async enter(id, isHost, hostPeer) {
    await this.leave();
    const room = this.T.joinRoom(this.cfg({ maxUsers: MAX_PLAYERS }), id);
    const now = performance.now();
    const G = { id, room, isHost, hostPeer, loc: null, since: now, lastHost: now, heard: false };
    this.game = G; this.players.clear();
    G.st = room.makeAction('st');
    G.st.onMessage((d, c) => { if (this.game === G) this.gotState(d, c.peerId); });
    G.hb = room.makeAction('hb');
    G.hb.onMessage((d, c) => {
      if (this.game !== G || G.isHost || c.peerId !== G.hostPeer || !d) return;
      G.lastHost = performance.now(); G.heard = true;
      const L = 'track';
      if (L !== G.loc) { G.loc = L; this.emit('loc', L); }
    });
    room.onPeerJoin(() => { if (this.game === G) this.recount(); });
    room.onPeerLeave(({ peerId }) => {
      if (this.game !== G) return;
      this.players.delete(peerId); this.recount();
      if (!G.isHost && peerId === G.hostPeer) this.drop('host'); else this.emit('players');
    });
    room.onError((e) => { if (this.game === G && e.code === 'room-full') this.drop('full'); });
    this.me = (await room.getSelf()).peerId;
  }
  recount() {
    const G = this.game; if (!G?.isHost || !this.listing) return;
    const n = Math.min(MAX_PLAYERS, 1 + Object.keys(G.room.getPeers()).length);
    if (n !== this.listing.n) { this.listing.n = n; this.adv.send(this.listing).catch(() => {}); }
  }
  gotState(d, peer) {
    const G = this.game;
    if (!d || typeof d !== 'object') return;
    let pl = this.players.get(peer);
    if (!pl) { if (this.players.size >= MAX_PLAYERS - 1) return; pl = { peer, buf: [], guest: false, pc: 0 }; this.players.set(peer, pl); }
    pl.nick = clean(d.n, 16) || 'Player';
    pl.car = int(d.c, 0, 3, 0); pl.col = d.k === null || d.k === undefined ? null : int(d.k, 0, 7, null);
    pl.liv = LIVS.has(d.l) ? d.l : 'plain'; pl.st = int(d.st, 0, 3, 0);
    pl.sc = Math.max(0, num(d.sc)); pl.lap = num(d.lp, 0) > 0 ? num(d.lp) : null;
    pl.pcIn = int(d.pc, 0, 1e9, 0); pl.loc = 'track';
    pl.host = peer === G.hostPeer;
    if (Array.isArray(d.s) && d.s.length >= 8) {
      pl.buf.push([performance.now(), d.s.slice(0, 8).map((v) => num(v))]);
      if (pl.buf.length > 16) pl.buf.shift();
    }
    if (!G.isHost && peer === G.hostPeer) {
      G.lastHost = performance.now(); G.heard = true;
      if (pl.loc !== G.loc) { G.loc = pl.loc; this.emit('loc', pl.loc); }
    }
    this.emit('players');
  }
  async leave() {
    const G = this.game; if (!G) return;
    this.game = null; this.players.clear();
    if (this.listing) { const id = this.listing.id; this.listing = null; this.adv.send({ gone: 1, id }).catch(() => {}); }
    try { await G.room.leave(); } catch {}
    this.emit('players');
  }
  drop(why) { this.leave(); this.emit('ended', why); }
  setLoc(loc) { if (this.game?.isHost && this.listing) { this.game.loc = loc; this.listing.loc = loc; this.adv.send(this.listing).catch(() => {}); } }
  tick(state) {
    const G = this.game; if (!G) return;
    const now = performance.now();
    if (now - this.lastSend < 66) return;
    this.lastSend = now;
    G.st.send(state).catch(() => {});
  }
  slot() {
    const G = this.game; if (!G || !this.me) return 0;
    const ids = [this.me, ...Object.keys(G.room.getPeers())].sort();
    return ids.indexOf(this.me) % MAX_PLAYERS;
  }
}
