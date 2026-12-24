// The road seen from above: symbols for what a traveller looks for, on the small map while driving and on the map of the whole route.
export const STOPCOL = { toll: '#0d7a45', gantry: '#0d7a45', rest: '#1c5fc4', fuel: '#d9731a', view: '#7b4a22' };
export const STOPNAME = { toll: 'Toll', gantry: 'Toll gantry', rest: 'Rest area', fuel: 'Fuel', view: 'Viewpoint' };
export function stopIcon(g, kind, x, y, r) {
  g.save(); g.translate(x, y); g.fillStyle = STOPCOL[kind]; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, r * 0.16); g.beginPath(); if (g.roundRect) g.roundRect(-r, -r, 2 * r, 2 * r, r * 0.45); else g.rect(-r, -r, 2 * r, 2 * r); g.fill(); g.stroke();
  g.scale(r / 10, r / 10); g.fillStyle = '#fff';
  if (kind === 'fuel') { g.fillRect(-5.5, -6, 7, 12); g.fillStyle = STOPCOL.fuel; g.fillRect(-4, -4.5, 4, 3.6); g.fillStyle = '#fff'; g.fillRect(3.4, -4, 1.6, 8.6); g.fillRect(1.5, 3, 3.5, 1.6); }
  else if (kind === 'rest') { g.font = '800 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', 0, 0.8); }
  else if (kind === 'view') { g.beginPath(); if (g.roundRect) g.roundRect(-6.4, -3.6, 12.8, 8.8, 1.8); else g.rect(-6.4, -3.6, 12.8, 8.8); g.rect(-2.7, -5.4, 5.4, 3); g.fill(); g.fillStyle = STOPCOL.view; g.beginPath(); g.arc(0, 0.9, 2.8, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0.9, 1.4, 0, 7); g.fill(); }
  else { g.fillRect(-6.5, -5, 13, 2.4); for (const a of [-5.8, -0.9, 4]) g.fillRect(a, -2.6, 1.9, 8); }
  g.restore();
}
// the next ones within sight that are off the small map: at its rim, in their direction
export function smallMap(g, rt, W, H, X, Z, s, px) {
  const R = Math.min(W, H) / 2, near = {}; for (const q of rt.stops) {
    if (q.s < s - 900 || q.s > s + 7000) continue; const p = rt.side(q.s, q.kind === 'rest' || q.kind === 'fuel' ? -75 : 0), x = X(p[0]) - W / 2, y = Z(p[1]) - H / 2, d = Math.hypot(x, y);
    if (d < R - px) stopIcon(g, q.kind, x + W / 2, y + H / 2, px); else if (q.s > s && !near[q.kind]) { near[q.kind] = 1; stopIcon(g, q.kind, W / 2 + x / d * (R - px * 1.1), H / 2 + y / d * (R - px * 1.1), px * 0.8); }
  }
}
// all of it, start to finish, on a canvas of its own
export function wholeMap(cv, rt, s) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W) return; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); const cs = getComputedStyle(cv), C = (n) => cs.getPropertyValue(n).trim(), paper = C('--sea'), ink = C('--ink'), road = '#ffc21c', navy = '#10263a';
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const st = Math.max(5, Math.floor(rt.n / 1500)); for (let i = 0; i < rt.n; i += st) { a = Math.min(a, rt.x[i]); b = Math.max(b, rt.x[i]); c = Math.min(c, rt.z[i]); d = Math.max(d, rt.z[i]); }
  const P = 26, k = Math.min((W - 2 * P) / (b - a + 1), (H - 2 * P) / (d - c + 1)), X = (x) => W / 2 - (x - (a + b) / 2) * k, Y = (z) => H / 2 - (z - (c + d) / 2) * k, line = (i0, i1, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let i = i0; i < i1; i += st) i === i0 ? g.moveTo(X(rt.x[i]), Y(rt.z[i])) : g.lineTo(X(rt.x[i]), Y(rt.z[i])); g.stroke(); };
  line(0, rt.n, navy, 8); line(0, rt.n, road, 4.4); const me = Math.max(0, Math.min(rt.n - 1, Math.round(s / 2))); if (me > st) line(0, me, '#8fa3ae', 4.4);
  // symbols first where they matter most, and never on top of each other
  const road2 = []; for (let i = 0; i < rt.n; i += st) { const p = [X(rt.x[i]), Y(rt.z[i])], l = road2[road2.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 5) road2.push(p); }
  const used = [], free = (x, y, r) => used.every((u) => Math.hypot(u[0] - x, u[1] - y) > u[2] + r), at = (q) => { const p = rt.pos(q); return [X(p[0]), Y(p[1])]; };
  const name = (t, x, y, bold) => { g.font = `${bold ? 800 : 600} ${bold ? 13 : 11.5}px Overpass,sans-serif`; const w = g.measureText(t).width, T = [[x + 11, y], [x - 11 - w, y], [x - w / 2, y - 18], [x - w / 2, y + 19], [x + 7, y - 16], [x + 7, y + 17], [x - 7 - w, y - 16], [x - 7 - w, y + 17]].filter(([a]) => a > 3 && a + w < W - 3), hit = ([a, b]) => road2.reduce((n, p) => n + (p[0] > a - 5 && p[0] < a + w + 5 && Math.abs(p[1] - b) < 11), 0), F = T.filter(([a, b]) => free(a + w / 2, b, w / 2.6)), q = F.find((e) => !hit(e)) || (bold && (F.length ? F : T).sort((a, b) => hit(a) - hit(b))[0]); if (!q) return; const l = q[0]; y = q[1]; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = paper; g.strokeText(t, l, y); g.fillStyle = ink; g.fillText(t, l, y); used.push([l + w / 2, y, w / 2.6]); };
  const [x0, y0] = at(0), [x1, y1] = at(rt.len); used.push([x0, y0, 8], [x1, y1, 8]);
  for (const kind of ['toll', 'rest', 'fuel', 'view', 'gantry']) for (const q of rt.stops) if (q.kind === kind) { const [x, y] = at(q.s); if (free(x, y, 8)) { stopIcon(g, kind, x, y, 7.5); used.push([x, y, 8]); } else if (free(x, y, 2)) { g.fillStyle = STOPCOL[kind]; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); } }
  for (const [x, y, col] of [[x0, y0, '#fff'], [x1, y1, road]]) { g.fillStyle = col; g.strokeStyle = navy; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.stroke(); }
  name(rt.from.name, x0, y0, true); name(rt.to.name, x1, y1, true); for (const kind of ['city', 'town']) for (const p of rt.places) if (p.kind === kind && p.name !== rt.from.name && p.name !== rt.to.name) { const [x, y] = at(p.s); name(p.name, x, y); }
  const [mx, my] = at(Math.max(0, s)); g.fillStyle = '#1e5aa8'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(mx, my, 7, 0, 7); g.fill(); g.stroke();
}
