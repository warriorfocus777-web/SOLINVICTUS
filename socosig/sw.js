/* SOCOSIG service worker: pages already visited stay readable offline.
   HTML: network first, cache as fallback, then the offline page.
   Assets (CSS, JS, fonts, images): cache first, refreshed in the background.
   The cache name changes with every release, and old caches are deleted on activation.
   To retire it, deploy a sw.js that only calls self.registration.unregister(). */
const VERSION = "socosig-048fdc9efd";
const CORE = ["./", "en/", "ht/", "offline.html", "assets/site.css", "assets/site.js", "assets/img/logo.webp", "assets/fonts/manrope-latin-wght-normal.woff2", "assets/fonts/ibm-plex-mono-latin-400-normal.woff2", "assets/fonts/ibm-plex-mono-latin-500-normal.woff2"];
const scope = self.registration.scope;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE.map(u => new URL(u, scope).href))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("socosig-") && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Hosts that drop ".html" answer with a redirect; a redirected response cannot answer a navigation.
const clean = res => (res && res.redirected ? res.blob().then(b => new Response(b, {status: res.status, statusText: res.statusText, headers: res.headers})) : res);

// The same page under its other spelling: "page.html" and "page", "dir/index.html" and "dir/".
const twin = url => {
  const u = new URL(url.href); u.search = "";
  const p = u.pathname;
  if (p.endsWith("/index.html")) u.pathname = p.slice(0, -10);
  else if (p.endsWith(".html")) u.pathname = p.slice(0, -5);
  else if (p.endsWith("/")) u.pathname = p + "index.html";
  else u.pathname = p + ".html";
  return u.href;
};

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, {ignoreSearch: true})
        .then(hit => hit || caches.match(twin(url), {ignoreSearch: true}))
        .then(hit => hit || caches.match(new URL("offline.html", scope).href))
        .then(clean))
    );
    return;
  }
  if (url.pathname.includes("/assets/")) {
    e.respondWith(
      caches.open(VERSION).then(c => c.match(req).then(hit => {
        const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      }))
    );
  }
});
