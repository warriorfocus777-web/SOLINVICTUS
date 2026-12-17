/* Opens the protected RB/ERS Knowledge Gateway in the browser.
   Nothing here is secret: every page and file is stored encrypted (AES-256-GCM) under enc/,
   and the key exists only in the memory of pages that were opened with the password. */
const SCOPE = new URL(self.registration.scope);
const BASE = SCOPE.pathname, V = BASE + 'v/';
const GRACE = 15 * 60 * 1000;
let S = null;                 // { raw, key, manifest, t }
const tickets = new Map();    // ticket -> { raw, t }
const media = new Map();      // decrypted video kept for range requests

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'ticket' && typeof d.ticket === 'string' && d.raw) {
    tickets.set(d.ticket, { raw: d.raw, t: Date.now() });
    if (e.ports && e.ports[0]) e.ports[0].postMessage('ok');
  }
  if (d.type === 'lock') { S = null; media.clear(); }
});

async function decryptFile(key, id) {
  const r = await fetch(new URL('enc/' + id + '.bin', SCOPE), { cache: 'force-cache' });
  if (!r.ok) throw new Error('missing ' + id);
  const buf = await r.arrayBuffer();
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
}
async function open(raw) {
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const r = await fetch(new URL('enc/manifest.bin', SCOPE), { cache: 'no-cache' });
  const buf = await r.arrayBuffer();
  const manifest = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12))));
  S = { raw, key, manifest, t: Date.now() };
  return S;
}
async function fromClients() {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const answers = list.filter((c) => new URL(c.url).pathname.startsWith(V)).map((c) => new Promise((res) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => res(null), 1500);
    ch.port1.onmessage = (ev) => { clearTimeout(timer); res(ev.data && ev.data.raw ? ev.data.raw : null); };
    try { c.postMessage({ type: 'need-key' }, [ch.port2]); } catch (err) { clearTimeout(timer); res(null); }
  }));
  if (!answers.length) return null;
  const raw = await new Promise((res) => { let left = answers.length; answers.forEach((p) => p.then((v) => { if (v) res(v); else if (--left === 0) res(null); })); });
  if (!raw) return null;
  try { return await open(raw); } catch (err) { return null; }
}
const gate = (rel) => Response.redirect(SCOPE.href + (rel && rel !== 'index.html' ? '?next=' + encodeURIComponent(rel) : ''), 302);
const HEAD = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

async function handle(e) {
  const req = e.request, url = new URL(req.url);
  let rel = decodeURIComponent(url.pathname.slice(V.length));
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  if (rel === '__k.js') {
    if (!S) return new Response('', { status: 404, headers: { 'Content-Type': 'text/javascript' } });
    const raw = btoa(String.fromCharCode(...new Uint8Array(S.raw)));
    const js = `(function(){var r=Uint8Array.from(atob(${JSON.stringify(raw)}),function(c){return c.charCodeAt(0)}).buffer;
if(navigator.serviceWorker){navigator.serviceWorker.addEventListener('message',function(e){if(e.data&&e.data.type==='need-key'&&e.ports[0])e.ports[0].postMessage({raw:r})});navigator.serviceWorker.startMessages()}
try{var u=new URL(location.href);if(u.searchParams.has('t')){u.searchParams.delete('t');history.replaceState(null,'',u.pathname+u.search+u.hash)}}catch(e){}})();`;
    return new Response(js, { headers: Object.assign({ 'Content-Type': 'text/javascript; charset=utf-8' }, HEAD) });
  }
  if (req.mode === 'navigate') {
    const t = url.searchParams.get('t'), tk = t && tickets.get(t);
    if (t) tickets.delete(t);
    if (tk && Date.now() - tk.t < 60000) { try { await open(tk.raw); } catch (err) { return gate(rel); } }
    else if (!(await fromClients())) {
      if (!(S && Date.now() - S.t < GRACE)) { S = null; media.clear(); return gate(rel); }
    }
  } else if (!S && !(await fromClients())) {
    return new Response('Locked', { status: 403 });
  }
  S.t = Date.now();
  let entry = S.manifest[rel], status = 200;
  if (!entry) { entry = S.manifest['404.html']; status = 404; if (!entry) return new Response('Not found', { status: 404 }); }
  const [id, type] = entry;
  let buf = media.get(id);
  if (!buf) {
    buf = await decryptFile(S.key, id);
    if (type.startsWith('video/')) { media.set(id, buf); if (media.size > 3) media.delete(media.keys().next().value); }
  }
  const headers = Object.assign({ 'Content-Type': type, 'Accept-Ranges': 'bytes' }, HEAD);
  const range = req.headers.get('range'), m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m && status === 200) {
    const size = buf.byteLength;
    let a = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    let b = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (a >= size || a > b) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
    headers['Content-Range'] = `bytes ${a}-${b}/${size}`; headers['Content-Length'] = String(b - a + 1);
    return new Response(buf.slice(a, b + 1), { status: 206, headers });
  }
  return new Response(buf, { status, headers });
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(V) || e.request.method !== 'GET') return;
  e.respondWith(handle(e).catch(() => new Response('The page could not be opened.', { status: 500 })));
});
