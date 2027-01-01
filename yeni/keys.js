// The keys of the computer: which key does what. Changed in Settings, kept in this browser. Esc always pauses.
const KEY = 'fd-keys';
export const ACTIONS = [
  ['gas', 'Gas', ['KeyW', 'ArrowUp']], ['brake', 'Brake and reverse', ['KeyS', 'ArrowDown']], ['left', 'Steer left', ['KeyA', 'ArrowLeft']], ['right', 'Steer right', ['KeyD', 'ArrowRight']], ['hand', 'Handbrake', ['Space', 'ShiftLeft']],
  ['up', 'Gear up', ['KeyE']], ['down', 'Gear down', ['KeyQ']], ['gearbox', 'Automatic or manual gears', ['KeyG']], ['cam', 'Camera', ['KeyC']], ['map', 'Map in free roam', ['KeyN']], ['reset', 'Back on the road', ['KeyR']],
  ['flash', 'Flash the headlights', ['KeyH']], ['lights', 'Headlights', ['KeyL']], ['mute', 'Sound', ['KeyM']], ['out', 'Get out, get in', ['KeyF']], ['photo', 'Photo on foot', ['KeyP']],
];
// pressed as long as they are held; the others act once
export const HOLD = new Set(['gas', 'brake', 'left', 'right', 'hand']);
// the browser keeps these for itself: Ctrl with W would close the game
const TAKEN = /^(Escape|Control|Alt|Meta|OS|ContextMenu|PrintScreen|F5$|F11$|F12$)/;
const NAME = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Enter: 'Enter', NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', CapsLock: 'Caps Lock', PageUp: 'Page Up', PageDown: 'Page Down' };

export class Keys {
  constructor() { this.layout = null; this.load(); try { navigator.keyboard?.getLayoutMap?.().then((m) => { this.layout = m; this.onname?.(); }).catch(() => {}); } catch { /* the names of an English keyboard will do */ } }
  defaults() { this.of = Object.fromEntries(ACTIONS.map(([id, , d]) => [id, d.slice()])); this._index(); }
  load() {
    this.defaults(); let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage blocked */ } if (!v || typeof v !== 'object') return; const used = new Set();
    for (const [id] of ACTIONS) if (Array.isArray(v[id])) this.of[id] = v[id].filter((c) => typeof c === 'string' && c && !TAKEN.test(c) && !used.has(c) && used.add(c)).slice(0, 2);
    for (const [id] of ACTIONS) if (!Array.isArray(v[id])) this.of[id] = this.of[id].filter((c) => !used.has(c) && used.add(c)); this._index();
  }
  _index() { this.by = {}; for (const id in this.of) for (const c of this.of[id]) this.by[c] = id; }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.of)); } catch { /* storage blocked */ } }
  get own() { return ACTIONS.some(([id, , d]) => this.of[id].join() !== d.join()); }
  reset() { this.defaults(); try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
  // code for the i-th key of an action. Whoever had it loses it. Returns { bad } or { lost: the action that had it, or null }
  set(id, i, code) {
    if (!code || code === 'Unidentified' || TAKEN.test(code)) return { bad: true }; const had = this.by[code]; if (had === id && this.of[id][i] === code) return { lost: null };
    if (had) this.of[had] = this.of[had].filter((c) => c !== code); const L = this.of[id].slice(); if (i < L.length) L[i] = code; else L.push(code); this.of[id] = L; this._index(); this.save(); return { lost: had && had !== id ? had : null };
  }
  drop(id, i) { this.of[id] = this.of[id].filter((_, k) => k !== i); this._index(); this.save(); }
  // what is printed on the key, on this keyboard
  key(code) { const q = NAME[code]; if (q) return q; const l = this.layout?.get(code); if (l) return l.length === 1 ? l.toLocaleUpperCase(/^[iı]$/.test(l) ? 'tr' : undefined) : l; return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/^Arrow/, ''); }
  text(id, or = ' or ') { return this.of[id].map((c) => this.key(c)).join(or) || 'no key'; }
  first(id) { const c = this.of[id][0]; return c ? this.key(c) : ''; }
  label(id) { return ACTIONS.find((a) => a[0] === id)[1]; }
}
