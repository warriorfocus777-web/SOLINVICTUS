/* Decrypts the protected partner camp page in the browser.
   Nothing here is secret: every protected file is stored encrypted (AES-256-GCM) under enc/,
   and the key exists only in the memory of a page that was opened with the password.
   A ticket from the password page opens app.html exactly once, so the password is needed on every visit. */
const SCOPE = new URL(self.registration.scope);
const BASE = SCOPE.pathname;
const PUBLIC = /^(|index\.html|sw\.js|app-redirect\.js|enc\/.*|fonts\/.*)$/;
const tickets = new Map();   // ticket -> {raw, manifest, t}
const sessions = new Map();  // clientId -> Promise<{key, manifest} | null>
const media = new Map();     // small cache of decrypted media for range requests

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'ticket' && typeof d.ticket === 'string') {
    tickets.set(d.ticket, { raw: d.raw, manifest: d.manifest, t: Date.now() });
    if (e.ports && e.ports[0]) e.ports[0].postMessage('ok');
  }
});

const importKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);

async function decryptId(key, id) {
  const r = await fetch(new URL('enc/' + id + '.bin', SCOPE), { cache: 'force-cache' });
  if (!r.ok) throw new Error('missing ' + id);
  const buf = await r.arrayBuffer();
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
}

function askClient(clientId) {
  return (async () => {
    const client = clientId && (await self.clients.get(clientId));
    if (!client) return null;
    const reply = await new Promise((res) => {
      const ch = new MessageChannel();
      const timer = setTimeout(() => res(null), 4000);
      ch.port1.onmessage = (ev) => { clearTimeout(timer); res(ev.data); };
      client.postMessage({ type: 'need-key' }, [ch.port2]);
    });
    if (!reply || !reply.raw) return null;
    return { key: await importKey(reply.raw), manifest: reply.manifest };
  })();
}

function session(clientId) {
  if (!sessions.has(clientId)) {
    const p = askClient(clientId);
    sessions.set(clientId, p);
    p.then((s) => { if (!s) sessions.delete(clientId); });
  }
  return sessions.get(clientId);
}

const toGate = () => Response.redirect(SCOPE.href, 302);

async function openApp(url) {
  const t = url.searchParams.get('t');
  const tk = t && tickets.get(t);
  if (t) tickets.delete(t);
  if (!tk || Date.now() - tk.t > 60000) return toGate();
  const key = await importKey(tk.raw);
  const entry = tk.manifest['app.html'];
  const html = new TextDecoder().decode(await decryptId(key, entry[0]));
  const raw = btoa(String.fromCharCode(...new Uint8Array(tk.raw)));
  const helper = `<script>(function(){var r=Uint8Array.from(atob(${JSON.stringify(raw)}),function(c){return c.charCodeAt(0)}).buffer,m=${JSON.stringify(tk.manifest)};
if(navigator.serviceWorker){navigator.serviceWorker.addEventListener('message',function(e){if(e.data&&e.data.type==='need-key'&&e.ports[0])e.ports[0].postMessage({raw:r,manifest:m})});navigator.serviceWorker.startMessages()}
try{history.replaceState(null,'',location.pathname+location.hash)}catch(e){}
var base=location.pathname.replace(/[^/]*$/,'');
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a||e.defaultPrevented)return;var u=new URL(a.getAttribute('href'),location.href);
if(u.origin!==location.origin||u.pathname.indexOf(base)!==0)return;var rel=decodeURIComponent(u.pathname.slice(base.length));if(!m[rel]||rel==='app.html')return;
e.preventDefault();var dl=a.hasAttribute('download'),w=dl?null:window.open('','_blank');
fetch(u.href).then(function(r){return r.blob()}).then(function(b){var o=URL.createObjectURL(b);if(dl){var t=document.createElement('a');t.href=o;t.download=a.getAttribute('download')||rel.split('/').pop();document.body.appendChild(t);t.click();t.remove()}else if(w){w.location=o}else{location.href=o}setTimeout(function(){URL.revokeObjectURL(o)},60000)})},true);
})();</script>`;
  const out = html.replace(/<head([^>]*)>/i, (h) => h + helper);
  return new Response(out, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

async function asset(req, rel, clientId) {
  const s = await session(clientId);
  const entry = s && s.manifest[rel];
  if (!entry) return new Response('Not found', { status: 404 });
  const [id, type] = entry;
  let buf = media.get(id);
  if (!buf) {
    buf = await decryptId(s.key, id);
    if (type.startsWith('video/')) {
      media.set(id, buf);
      if (media.size > 4) media.delete(media.keys().next().value);
    }
  }
  const range = req.headers.get('range');
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m) {
    const size = buf.byteLength;
    let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
    let end = m[1] !== '' && m[2] !== '' ? Number(m[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(end, size - 1);
    return new Response(buf.slice(start, end + 1), { status: 206, headers: {
      'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' } });
  }
  return new Response(buf, { headers: { 'Content-Type': type, 'Content-Length': String(buf.byteLength), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' } });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(BASE)) return;
  const rel = decodeURIComponent(url.pathname.slice(BASE.length));
  if (e.request.mode === 'navigate') {
    if (rel === 'app.html') e.respondWith(openApp(url).catch(toGate));
    return;
  }
  if (PUBLIC.test(rel)) return;
  e.respondWith(asset(e.request, rel, e.clientId).catch(() => new Response('Not found', { status: 404 })));
});
