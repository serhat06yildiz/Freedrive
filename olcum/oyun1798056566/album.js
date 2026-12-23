// The photos one took: kept on the phone itself, the newest first.
const DB = 'fd-album', ST = 'p', MAX = 60; let db = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 't' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })), run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(ST, mode), q = f(t.objectStore(ST)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const album = {
  async add(p) { await run('readwrite', (s) => s.put(p)); const k = await run('readonly', (s) => s.getAllKeys()); for (const t of k.sort((a, b) => a - b).slice(0, Math.max(0, k.length - MAX))) await run('readwrite', (s) => s.delete(t)); },
  async all() { try { return (await run('readonly', (s) => s.getAll())).sort((a, b) => b.t - a.t); } catch { return []; } },
  del: (t) => run('readwrite', (s) => s.delete(t)),
};
export async function sharePhoto(blob, name = 'freedrive.jpg') {
  const f = new File([blob], name, { type: 'image/jpeg' }); try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
