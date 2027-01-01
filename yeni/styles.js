// What a place is like, wherever on earth the road leads: its climate (how green, how dry, how high the trees reach) and the way people build there.
// Turkey, where the game began, keeps the finer map of its own climates (Route.clim); this is for everywhere else, in broad strokes.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// [west, east, south, north, share Mediterranean, share humid, soft edge in degrees]; later ones go over earlier ones
const LAND = [
  [-180, 180, -90, 90, 0, 1, 1], [-180, 180, 18, 33, 0, 0, 2], [-180, 180, -33, -18, 0, 0, 2],
  // Europe
  [-12, 36, 34, 44.6, 1, 0, 0.7], [-7, -1, 37.8, 42, 0.25, 0, 0.6], [-10, -1.4, 42.6, 46, 0, 1, 0.4], [6.6, 13.9, 44.5, 47, 0, 1, 0.35], [17.2, 27.6, 41.9, 46, 0.1, 0.8, 0.6], [27, 41, 44.5, 49, 0, 0.55, 1],
  // the Near East, the Caucasus, Central Asia
  [36.4, 62, 12, 37.5, 0, 0, 0.8], [40, 50, 41.2, 44.5, 0, 1, 0.5], [46, 105, 33, 50, 0, 0, 2],
  // South and East Asia, Australia
  [67, 91, 8, 29, 0, 0.6, 1.5], [91, 124, -12, 33, 0, 1, 1.5], [117, 147, 30, 47, 0, 1, 1.5], [112, 150, -32, -18, 0, 0, 1.5], [114, 141, -37, -31.5, 0.9, 0, 0.6], [143, 154.5, -44, -34.5, 0.15, 0.8, 0.8], [150.5, 154.5, -36, -17, 0, 1, 0.6], [165, 180, -48, -34, 0, 1, 1],
  // America
  [-100, -50, 25, 60, 0, 1, 2.5], [-126, -102, 28, 48.5, 0, 0, 1.5], [-125, -116.6, 32, 40, 0.95, 0, 0.6], [-126, -120.8, 41.5, 60, 0, 1, 0.6], [-117, -109, 45, 49, 0, 0.7, 1], [-98, -58, 5, 24, 0, 1, 1.5], [-77, -68.5, -30, -5, 0, 0, 1], [-72, -62, -52, -36, 0, 0, 0.8], [-74, -70, -37.5, -30, 0.95, 0, 0.6], [-76, -71.8, -52, -38, 0, 1, 0.5],
  // Africa
  [-18, 36, 30.5, 34.5, 0.5, 0, 0.8], [12, 27, -31, -15, 0, 0, 1.5], [17, 21.5, -35, -32, 0.95, 0, 0.5], [27.5, 34, -33, -22, 0, 0.6, 0.8], [40, 52, -2, 12, 0, 0, 1],
];
const home = (lon, lat) => ss(25.4, 25.9, lon) * ss(45.2, 44.7, lon) * ss(35.5, 35.9, lat) * ss(42.6, 42.1, lat);
const TREE = [[0, 3700], [25, 3300], [35, 2700], [42, 2250], [46.5, 2150], [50, 1650], [57, 950], [63, 800], [70, 350], [90, 100]];      // how high the meadows and woods reach, by latitude
// o: gets med, wet (0..1) and tree, metres; in and around Turkey med and wet are left as they came
const seen = new Map(); let last = null, lastK = NaN;
function look(lon, lat) {
    let m = 0, w = 1; for (const [a, b, c, d, M, W, e] of LAND) { const q = ss(a - e, a + e, lon) * ss(b + e, b - e, lon) * ss(c - e, c + e, lat) * ss(d + e, d - e, lat); if (q > 0) { m += (M - m) * q; w += (W - w) * q; } }
  const A = Math.abs(lat); let t = 1500; for (let i = 1; i < TREE.length; i++) if (A <= TREE[i][0]) { const [a, p] = TREE[i - 1], [b, r] = TREE[i]; t = p + (r - p) * (A - a) / (b - a); break; } return [m, w, t, home(lon, lat)];
}
export function climate(lon, lat, o) {      // looked up by squares of some two kilometres
  const q = Math.round(lon * 50) * 20011 + Math.round(lat * 50); if (q !== lastK) { last = seen.get(q); if (!last) { if (seen.size > 4000) seen.clear(); seen.set(q, last = look(Math.round(lon * 50) / 50, Math.round(lat * 50) / 50)); } lastK = q; }
  const [m, w, t, k] = last; if (k < 1) { o.med = m + (o.med - m) * k; o.wet = w + (o.wet - w) * k; } o.tree = t + (1500 - t) * k; o.away = 1 - k; return o;
}

// ---------------------------------------------------------------- how people build
const G = (o) => { const r = {}; for (const k in o) for (const c of o[k].split(' ')) r[c] = k; return r; };
const WAY = G({ tas: 'IT GR ES PT MT CY HR ME AL SM VA GI', ort: 'DE AT CH LI LU CZ SK HU PL RO RS BA SI MK BG UA BY LT LV EE RU MD FR MC AD XK', kuz: 'GB IE NL BE IM JE GG', isk: 'NO SE FI IS FO DK GL', ame: 'US CA AU NZ' });
const HOME = new Set('TR AZ GE AM IR IQ SY LB IL PS JO SA AE QA KW OM YE EG LY TN DZ MA'.split(' '));
export const atHome = (cc, lon, lat) => HOME.has(cc) || (!cc && home(lon, lat) > 0.5);
// cc: the country, '' if nobody knows; alt: metres above the sea; region: what the climate alone would say (ic, ak, ka: plateau, south, north of Turkey)
export function styleOf(cc, lon, lat, alt, region) {
  if (atHome(cc, lon, lat)) return region;
  const alps = lon > 5.6 && lon < 16.4 && lat > 43.9 && lat < 48.1, mount = lat > 48.6 && lat < 49.7 && lon > 18.5 && lon < 25; if ((alps && alt > (lat > 47.3 ? 600 : lat < 45.6 && lon > 8 ? 900 : 480)) || (mount && alt > 550)) return 'alp';
  let w = WAY[cc]; if (!w && !cc) w = lon > -11 && lon < 42 && lat > 34 ? (lat > 56 ? 'isk' : lon < 1.9 && lat > 49.9 ? 'kuz' : lat < 44.6 ? 'tas' : 'ort') : lon < -52 && lat > 24 ? 'ame' : null; if (!w) return region;
  if (cc === 'FR' && lat < 44.6 && lon > 1) return 'tas'; if (cc === 'DE' && lat > 52.8) return 'kuz'; if (cc === 'IT' && lat > 46.45 && lon > 10.4) return 'alp'; return w;
}

// One entry for each way of building. wall: [plaster, the colour that goes with it]; kinds: which fronts (facade.js) small houses and blocks of flats have,
// with their shares; low: the front of the ground floor, where that differs; roof: up to how many storeys it is a pitched one, how steep (rise over run), how
// far the eaves reach out (metres), share of gables, colours (they go over red tile); on: what stands on the roofs, as shares; timber: colours of wooden walls
const W1 = [0.95, 0.94, 0.9], CLAY = [1, 1, 1], DARK = [0.25, 0.64, 1.16], BROWN = [0.5, 0.7, 0.84], GREY = [0.52, 1.35, 2.5], SLATE = [0.17, 0.45, 0.92], RED = [1.1, 0.94, 0.9];
const WOOD = [[0.42, 0.26, 0.15], [0.5, 0.33, 0.2], [0.33, 0.2, 0.12], [0.6, 0.43, 0.27]];
export const STYLE = {
  alp: { wall: [[W1, WOOD[0]], [[0.96, 0.93, 0.84], WOOD[2]], [[0.95, 0.9, 0.76], WOOD[0]], [[0.93, 0.93, 0.92], WOOD[3]], [[0.94, 0.85, 0.72], WOOD[2]]], timber: WOOD, small: [[9, 0.7], [0, 0.22], [8, 0.08]], flats: [[9, 0.42], [14, 0.16], [0, 0.42]], low: 0.72, roof: { max: 6, run: 0.42, out: 1.15, gable: 0.94, tint: [BROWN, DARK, [0.85, 0.95, 1], GREY, BROWN] }, on: { stack: 0.95, pv: 0.12, dish: 0.12 }, deck: 0.85 },
  tas: { wall: [[[0.93, 0.83, 0.62], [0.95, 0.92, 0.84]], [[0.9, 0.68, 0.48], [0.95, 0.9, 0.8]], [[0.95, 0.9, 0.78], [0.72, 0.5, 0.36]], [[0.94, 0.92, 0.88], [0.5, 0.58, 0.62]], [[0.88, 0.62, 0.5], [0.94, 0.88, 0.78]], [[0.93, 0.8, 0.7], [0.95, 0.92, 0.86]]], stone: [[0.88, 0.8, 0.66], [0.82, 0.77, 0.69], [0.92, 0.85, 0.72]], small: [[8, 0.46], [15, 0.36], [6, 0.18]], flats: [[15, 0.5], [14, 0.24], [1, 0.16], [8, 0.1]], roof: { max: 6, run: 0.34, out: 0.45, gable: 0.42, tint: [CLAY, RED, [1.2, 1.12, 1], CLAY] }, on: { stack: 0.7, pv: 0.08, dish: 0.4 }, deck: 0 },
  ort: { wall: [[[0.95, 0.91, 0.78], W1], [[0.93, 0.84, 0.62], W1], [[0.94, 0.94, 0.92], [0.62, 0.62, 0.62]], [[0.88, 0.76, 0.66], W1], [[0.82, 0.87, 0.8], W1], [[0.84, 0.88, 0.92], W1], [[0.93, 0.8, 0.74], W1], [[0.9, 0.89, 0.85], [0.7, 0.4, 0.3]]], small: [[0, 0.66], [10, 0.17], [7, 0.1], [5, 0.07]], flats: [[14, 0.46], [1, 0.34], [10, 0.08], [5, 0.12]], roof: { max: 6, run: 0.95, out: 0.5, gable: 0.72, tint: [CLAY, RED, BROWN, DARK, CLAY] }, on: { stack: 0.95, pv: 0.2, dish: 0.12, dormer: 0.5 }, deck: 0.12 },
  kuz: { wall: [[[0.6, 0.33, 0.25], W1], [[0.68, 0.44, 0.32], W1], [[0.54, 0.3, 0.24], W1], [[0.72, 0.56, 0.42], W1], [[0.93, 0.92, 0.88], [0.3, 0.3, 0.32]]], small: [[13, 0.82], [0, 0.18]], flats: [[13, 0.7], [7, 0.14], [5, 0.16]], roof: { max: 4, run: 0.85, out: 0.28, gable: 0.86, tint: [SLATE, DARK, BROWN, RED, SLATE] }, on: { stack: 1, pv: 0.12, dish: 0.18, dormer: 0.3 }, deck: 0 },
  isk: { wall: [[[0.52, 0.15, 0.11], W1], [[0.52, 0.15, 0.11], W1], [[0.88, 0.72, 0.42], W1], [[0.94, 0.94, 0.92], [0.4, 0.42, 0.44]], [[0.52, 0.6, 0.62], W1], [[0.42, 0.44, 0.44], W1]], small: [[12, 0.72], [11, 0.28]], flats: [[1, 0.42], [14, 0.28], [5, 0.3]], roof: { max: 5, run: 0.72, out: 0.55, gable: 0.92, tint: [DARK, SLATE, RED, SLATE] }, on: { stack: 0.95, pv: 0.05, dish: 0.08 }, deck: 0.1 },
  ame: { wall: [[[0.95, 0.95, 0.93], W1], [[0.84, 0.81, 0.74], W1], [[0.7, 0.74, 0.77], W1], [[0.8, 0.76, 0.66], W1], [[0.6, 0.66, 0.6], W1], [[0.62, 0.36, 0.28], W1]], small: [[11, 0.86], [13, 0.14]], flats: [[13, 0.5], [5, 0.34], [11, 0.16]], roof: { max: 3, run: 0.55, out: 0.55, gable: 0.7, tint: [GREY, DARK, BROWN, GREY] }, on: { stack: 0.55, pv: 0.1, dish: 0.2, dormer: 0.15 }, deck: 0.2 },
};
export const draw = (L, r) => { for (const [k, w] of L) if ((r -= w) < 0) return k; return L[L.length - 1][0]; };
