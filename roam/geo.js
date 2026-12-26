// Where a place lies in the tiles of the map, and the name of the store on the device. On their own, so that the helper in the background (openwork.js) can use them, too.
export const TX = (lon, z) => (lon + 180) / 360 * 2 ** z, TY = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
export const unX = (x, z) => x / 2 ** z * 360 - 180, unY = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
export const STORE = 'freedrive-rota-1';
