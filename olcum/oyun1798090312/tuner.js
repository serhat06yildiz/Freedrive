// The car radio. Real stations: the ten that are opened most in the country the route runs through at the moment, looked up in the open directory radio-browser.info when
// the list is first wanted. Or the player's own music: the game keeps still, and Spotify, YouTube Music or whatever plays on the phone goes on
// beside the engine (the game's own sounds go through Web Audio, which does not take the sound away from other apps; a media element would).
// Without internet there are still the four stations the game makes up itself (radio.js).
import { NAME } from './brand.js';
import { Radio, STATIONS as MADE } from './radio.js';

const ALL = 'https://all.api.radio-browser.info', SPARE = ['de1', 'de2', 'fi1', 'nl1', 'at1'].map((n) => `https://${n}.api.radio-browser.info`), KEEP = 12 * 3600e3;
const ISO = 'ADAEAFAGAIALAMAOARASATAUAWAXAZBABBBDBEBFBGBHBIBJBLBMBNBOBQBRBSBTBWBYBZCACDCFCGCHCICKCLCMCNCOCRCUCVCWCYCZDEDJDKDMDODZECEEEGERESETFIFJFMFOFRGAGBGDGEGFGGGHGIGLGMGNGPGQGRGTGUGWGYHKHNHRHTHUIDIEILIMINIQIRISITJEJMJOJPKEKGKHKIKMKNKPKRKWKYKZLALBLCLILKLRLSLTLULVLYMAMCMDMEMFMGMHMKMLMMMNMOMPMQMRMSMTMUMVMWMXMYMZNANCNENGNINLNONPNRNZOMPAPEPFPGPHPKPLPRPSPTPWPYQARERORSRURWSASBSCSDSESGSISKSLSMSNSOSRSSSTSVSXSYSZTCTDTGTHTJTLTMTNTOTRTTTVTWTZUAUGUSUYUZVAVCVEVGVIVNVUWSXKYEYTZAZMZW'.match(/../g);
const TZ = { 'Europe/Istanbul': 'TR', 'Asia/Istanbul': 'TR', 'Europe/Berlin': 'DE', 'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE', 'Europe/Rome': 'IT', 'Europe/Madrid': 'ES', 'Europe/Athens': 'GR', 'Europe/Sofia': 'BG', 'Asia/Baku': 'AZ', 'Asia/Nicosia': 'CY', 'America/New_York': 'US' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// the country the phone's clock is set for; where one clock serves several, the one whose language the phone speaks
export function homeCountry() {
  let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* very old */ }
  const lang = (navigator.languages || [navigator.language || 'en-GB']).map((l) => { try { return new Intl.Locale(l).region; } catch { return null; } }).filter(Boolean), has = (cc) => { try { const L = new Intl.Locale('und-' + cc), z = L.getTimeZones?.() || L.timeZones; return !!z && z.includes(tz); } catch { return false; } };
  return lang.find(has) || TZ[tz] || ISO.find(has) || lang[0] || 'GB';
}
export const countryName = (cc) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
const json = async (url, ms = 8000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('answer ' + r.status); return await r.json(); } finally { clearTimeout(t); } };
const mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Tuner {
  // store: { get, set }; say(text): a line on the screen; sound(): the running audio { ctx, master } or null; vol(): 0..1 as set by the player; on(): something changed
  constructor({ store, say, sound, vol, on }) {
    Object.assign(this, { store, say, sound, vol, on }); this.s = store.get('fd-tuner', null) || { mode: 'off' }; this.auto = !store.get('fd-radiocc', ''); this.cc = store.get('fd-radiocc', '') || store.get('fd-roadcc', '') || homeCountry(); this.road = null; this.list = null; this.state = ''; this.no = 0; this.made = null; this.el = null;
    const old = store.get('fd-radio', -1); if (!store.get('fd-tuner', null) && old >= 0 && old < MADE.length) this.s = { mode: 'made', i: old };
  }
  get playing() { return this.s.mode === 'live' || this.s.mode === 'made'; }
  get lit() { return this.s.mode !== 'off'; }
  _set(s) { this.s = s; this.store.set('fd-tuner', s); this.on?.(); }
  // chosen by hand (and kept), or '' to go with the road
  country(cc) { this.auto = !cc; this.store.set('fd-radiocc', cc || ''); return this._to(cc || this.road || this.store.get('fd-roadcc', '') || homeCountry()); }
  // the country the car is in now; null: a road that is nowhere. The station goes on at the border like the road does: with one from there
  follow(cc) { if (cc) { this.road = cc; this.store.set('fd-roadcc', cc); } if (this.auto && cc) return this._to(cc); }
  _to(cc) { if (cc === this.cc && (this.list || this.state === 'load')) { this._local(); return this.list; } this.cc = cc; this.list = null; this.state = ''; this.on?.(); return this.load(); }
  // a station from another country is on: change to the one last heard in this country, or to its first
  _local() { const s = this.s, L = this.list; if (s.mode !== 'live' || s.cc === this.cc || !L) return; if (L.some((q) => q.id === s.id)) { this._set({ ...s, cc: this.cc }); return; } const i = L.findIndex((q) => q.id === (this.store.get('fd-radiomem', {}) || {})[this.cc]), on = this.live_ || this.due; if (on) this.live(Math.max(0, i)); else { const q = L[Math.max(0, i)]; this._set({ mode: 'live', id: q.id, name: q.name, url: q.url, cc: this.cc }); } }
  // ---------------------------------------------------------------- the ten stations
  async load() {
    if (this.list || this.state === 'load') return this.list; const cc = this.cc, had = this.store.get('fd-stations', null); if (had && had.cc === cc && Date.now() - had.t < KEEP && had.list?.length) { this.list = had.list; this.on?.(); this._local(); return this.list; }
    this.state = 'load'; this.on?.(); let L = null; try {
      let S = []; try { S = [...new Set((await json(ALL + '/json/servers', 5000)).map((q) => 'https://' + q.name))]; } catch { /* the ones known by heart */ } S = [...mix(S), ...mix(SPARE.slice())].filter((v, i, A) => A.indexOf(v) === i).slice(0, 5);
      for (const h of S) { try { const d = await json(`${h}/json/stations/search?countrycode=${cc}&order=clickcount&reverse=true&hidebroken=true&is_https=true&limit=80`); L = this._pick(d); this.host = h; if (L.length) break; } catch { /* the next one */ } }
    } catch { L = null; }
    if (this.cc !== cc) { this.state = ''; return this.load(); } this.state = L ? (L.length ? '' : 'none') : 'fail'; this.list = L && L.length ? L : null; if (this.list) this.store.set('fd-stations', { cc, t: Date.now(), list: this.list }); this.on?.(); this._local(); return this.list;
  }
  // only what a web page may play, each station once (the directory often has one in several qualities)
  _pick(d) {
    const hls = !!document.createElement('audio').canPlayType('application/vnd.apple.mpegurl'), seen = new Set(), o = []; for (const q of Array.isArray(d) ? d : []) {
      const url = q.url_resolved || q.url || ''; if (!/^https:/.test(url) || q.lastcheckok === 0 || ((q.hls || /\.m3u8/.test(url)) && !hls)) continue; const name = String(q.name || '').replace(/[\t\n]+/g, ' ').replace(/\s*[([](?=[^)\]]*(\d+\s*k|aac|mp3|hls|hq|hd))[^)\]]*[)\]]/ig, '').replace(/\s*[-–|]?\s*\d+\s*kb(ps|it\/s)\b/ig, '').replace(/\s+/g, ' ').trim().slice(0, 34); if (!name) continue;
      const key = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/^(radyo|radio)|(radyo|radio)$/g, ''); if (seen.has(key)) continue; seen.add(key); o.push({ id: q.stationuuid, name, url }); if (o.length === 10) break;
    } return o;
  }
  // ---------------------------------------------------------------- choosing
  off() { this._quiet(); this._set({ mode: 'off' }); this.say?.('Radio off'); }
  own() { this._quiet(); this._set({ mode: 'own' }); this.say?.('Play your own music, the game leaves it alone'); }
  synth(i) { this._quiet(); this._set({ mode: 'made', i }); this.start(); this.say?.('♪ ' + MADE[i].ad); }
  live(k, tries = 0) { const L = this.list; if (!L) return; const q = L[((k % L.length) + L.length) % L.length]; this._quiet(); this._set({ mode: 'live', id: q.id, name: q.name, url: q.url, cc: this.cc }); if (!tries) this.store.set('fd-radiomem', { ...(this.store.get('fd-radiomem', {}) || {}), [this.cc]: q.id }); this.tries = tries; this.start(); }
  step(d) { const L = this.list; if (!L) { this.load().then((l) => l && this.live(0)); return; } const i = L.findIndex((q) => q.id === this.s.id); this.live(i < 0 ? 0 : i + d); }
  // ---------------------------------------------------------------- sound. start() has to come from a touch
  start() {
    const s = this.s; if (s.mode === 'made') { const a = this.sound?.(); if (!a) return; this.made ??= new Radio(a.ctx, a.master); this.made.tune(s.i); return; } if (s.mode !== 'live' || this.live_) return;
    if (s.cc !== undefined && s.cc !== this.cc && (this.list || !/fail|none/.test(this.state))) { this.due = true; if (this.list) this._local(); else this.load(); return; } this.due = false;
    const el = this.el ??= new Audio(), my = ++this.no; this.live_ = true; el.preload = 'none'; this.level(); this.wait = true; const bad = () => { if (my !== this.no) return; this.no++; this._drop(); if (this.list && this.tries < 3) { const i = this.list.findIndex((q) => q.id === s.id); this.say?.(s.name + ' did not open, trying the next one'); this.live(i + 1, this.tries + 1); } else { this.say?.('The radio did not open. Check your connection.'); this._set({ mode: 'off' }); } };
    clearTimeout(this.tm); this.tm = setTimeout(() => { if (my === this.no && this.wait) bad(); }, 14000); el.onplaying = () => { if (my !== this.no || !this.wait) return; this.wait = false; clearTimeout(this.tm); this.tries = 0; this.say?.('♪ ' + s.name); this.on?.(); this._media(s.name); }; el.onerror = () => { if (el.getAttribute('src')) bad(); };
    el.src = s.url; el.play().catch((e) => { if (my !== this.no) return; if (e.name === 'NotAllowedError') { this.no++; this._drop(); this.due = true; } else if (e.name !== 'AbortError') bad(); }); this.on?.();
    if (this.counted !== s.id && this.s.id) { this.counted = s.id; fetch(`${this.host || SPARE[0]}/json/url/${s.id}`).catch(() => {}); }      // the directory asks for this: it is how the list knows what is listened to
  }
  _media(name) { const m = navigator.mediaSession; if (!m || typeof MediaMetadata === 'undefined') return; try { m.metadata = new MediaMetadata({ title: name, artist: NAME + ' radio' }); m.setActionHandler('nexttrack', () => this.step(1)); m.setActionHandler('previoustrack', () => this.step(-1)); } catch { /* not here */ } }
  _drop() { this.live_ = false; this.wait = false; clearTimeout(this.tm); const el = this.el; if (el) { el.onplaying = el.onerror = null; el.pause(); el.removeAttribute('src'); try { el.load(); } catch { /* fine */ } } try { if (navigator.mediaSession) navigator.mediaSession.metadata = null; } catch { /* fine */ } }
  // a browser that wants a touch before it plays gets the next one
  poke() { if (this.due) { this.due = false; this.start(); } }
  _quiet() { this.due = false; this.no++; this._drop(); this.made?.tune(-1); }
  // the page is out of sight: a live station would go on using data
  hold() { if (this.s.mode === 'live') { this.no++; this._drop(); } }
  level() { if (this.el) this.el.volume = Math.max(0, Math.min(1, this.vol() * 0.7 * (this.low ? 0.25 : 1))); }
  duck(on) { this.low = on; this.level(); if (this.s.mode === 'made') this.made?.duck(on); }
  // ---------------------------------------------------------------- the list, on the road and among the settings
  html() {
    const s = this.s, L = this.list, b = (act, name, sel, sub = '') => `<button class="rs${sel ? ' sel' : ''}" data-r="${act}"${sel ? ' aria-pressed="true"' : ''}><b>${esc(name)}</b>${sub ? `<i>${sub}</i>` : ''}</button>`;
    return `<div class="rl">${b('off', 'Off', s.mode === 'off')}</div><p class="rh">${esc(countryName(this.cc))}: 10 most played stations</p>` + (L ? `<div class="rl">${L.map((q, i) => b('live' + i, q.name, s.mode === 'live' && s.id === q.id, s.mode === 'live' && s.id === q.id ? (this.wait ? 'connecting' : 'playing') : '')).join('')}</div>` : `<p class="why">${this.state === 'load' ? 'Loading stations…' : this.state === 'none' ? 'No playable stations found for this country.' : 'The list did not load.'}${this.state === 'load' ? '' : ' <button class="rs mini" data-r="again">Try again</button>'}</p>`)
      + `<p class="rh">Your own music</p><div class="rl">${b('own', 'Music on this phone', s.mode === 'own', s.mode === 'own' ? 'selected' : '')}${b('spotify', 'Open Spotify', false)}${b('ytm', 'Open YouTube Music', false)}</div><p class="why">Start a song there and come back to the game. The engine plays on top of it. YouTube Music needs Premium to play in the background.</p><p class="rh">Music from the game, works offline</p><div class="rl">${MADE.map((q, i) => b('made' + i, q.ad, s.mode === 'made' && s.i === i)).join('')}</div>`;
  }
  // a touch on the list; true when a choice was made
  tap(act) {
    if (!act) return false; if (act === 'again') { this.state = ''; this.load(); return false; } if (act === 'off') this.off(); else if (act === 'own') this.own(); else if (act === 'spotify' || act === 'ytm') { this._quiet(); this._set({ mode: 'own' }); window.open(act === 'ytm' ? 'https://music.youtube.com/' : 'https://open.spotify.com/', '_blank', 'noopener'); } else if (act.startsWith('live')) this.live(+act.slice(4)); else if (act.startsWith('made')) this.synth(+act.slice(4)); return true;
  }
  options() { const N = ISO.map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'en')); return `<option value="">Follow the route</option>` + N.map(([c, n]) => `<option value="${c}"${!this.auto && this.cc === c ? ' selected' : ''}>${esc(n)}</option>`).join(''); }
}
