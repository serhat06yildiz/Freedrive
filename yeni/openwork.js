// A helper beside the game (a worker): fetches and unpacks the open data of free roam (openmap.js), which would make the picture stutter.
import { square, rise, lanes, points } from './openmap.js';
const DO = { b: square, h: rise, l: lanes, d: points };
onmessage = async ({ data: { id, what, x, y } }) => { try { postMessage({ id, v: await DO[what](x, y) }); } catch (e) { postMessage({ id, err: String(e?.message || e) }); } };
postMessage({ id: 0 });
