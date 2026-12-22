// Before every push: node src/stamp.mjs
// Gives each script an address that changes with its content, so a phone never mixes old and new files from its cache.
import fs from 'fs'; import { createHash } from 'crypto';
const L = fs.readdirSync('.').filter((f) => f.endsWith('.js')).sort(), v = (f) => createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 8);
let h = fs.readFileSync('index.html', 'utf8'); const m = /<script type="importmap">\s*([^]*?)\s*<\/script>/, map = JSON.parse(h.match(m)[1]);
for (const k of Object.keys(map.imports)) if (k.startsWith('./')) delete map.imports[k];
for (const f of L) map.imports['./' + f] = `./${f}?v=${v(f)}`;
h = h.replace(m, () => `<script type="importmap">\n${JSON.stringify(map)}\n</script>`).replace(/src="\.\/game\.js[^"]*"/, `src="./game.js?v=${v('game.js')}"`);
const all = createHash('sha1').update(h.replace(/data-v="[^"]*"/, '')).digest('hex').slice(0, 10); h = h.replace(/data-v="[^"]*"/, `data-v="${all}"`); fs.writeFileSync('version.json', JSON.stringify({ v: all }) + '\n');
fs.writeFileSync('index.html', h); console.log(L.length + ' dosya damgalandı');
