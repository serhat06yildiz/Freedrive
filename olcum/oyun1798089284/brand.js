// The game's name, for everything that is drawn at run time (adverts, photos, radio). The logo and the page title are in index.html
export const NAME = 'Driveatlas';
// The country the car is in (two letters), as far as it matters to words: capitals follow the rules of its language (i, İ). country.js finds it.
export let CC = 'TR';
export const setCC = (cc) => { if (/^[A-Z]{2}$/.test(cc || '')) CC = cc; };
export const up = (s) => String(s).toLocaleUpperCase(CC === 'TR' || CC === 'AZ' ? 'tr' : 'en');
