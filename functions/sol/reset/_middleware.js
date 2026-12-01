/**
 * Cloudflare Pages middleware: password door for /sol/reset/ (IASC).
 * The password is not stored anywhere in this repository. A visitor's password is stretched with
 * PBKDF2 (20000 iterations, realm salt); only SHA-256 of the result is kept below. After a correct
 * password the stretched key is set as an HttpOnly cookie scoped to /sol/reset/ for 30 days.
 * To change the password, regenerate VERIFIERS with the same derivation.
 * Note: this gates the website only. Files committed to a public repository remain readable there.
 */
const REALM = "iasc";
const PREFIX = "/sol/reset/";
const COOKIE = "solgate_iasc";
const ITER = 20000;
const VERIFIERS = ["b607e393efa6b58ca1e01e9b3f3cae6847b33e3fd85620e703e7a6a405fbb109", "ab1bf0069298fa1f8b22b2e14cc7b31a27d0004f89cbbcd459d5747adcd1360f"];
const MAX_AGE = 60 * 60 * 24 * 30;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => {
  if (!/^[0-9a-f]{64}$/.test(s)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
};
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function sha(bytes) { return hex(await crypto.subtle.digest("SHA-256", bytes)); }
async function stretch(pw) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(`sol-gate:${REALM}:v1`), iterations: ITER }, key, 256);
}
async function knownKey(bytes) {
  const v = await sha(bytes);
  return VERIFIERS.some((x) => same(x, v));
}
function readCookie(req) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`));
  return m ? m[1] : null;
}
const SEC = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'",
};

export async function onRequest(ctx) {
  const { request, next } = ctx;
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIX)) return next();

  const c = readCookie(request);
  if (c) {
    const bytes = unhex(c);
    if (bytes && (await knownKey(bytes))) {
      const res = await next();
      const out = new Response(res.body, res);
      out.headers.set("Cache-Control", "private, no-store");
      out.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      return out;
    }
  }

  if (request.method === "POST") {
    let pw = "";
    try {
      const ct = request.headers.get("content-type") || "";
      if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
        const f = await request.formData();
        pw = String(f.get("password") || "");
      }
    } catch (e) { pw = ""; }
    pw = pw.trim().slice(0, 200);
    if (pw) {
      const k = await stretch(pw);
      if (await knownKey(k)) {
        const dest = url.pathname + url.search;
        return new Response(null, {
          status: 303,
          headers: {
            Location: dest,
            "Cache-Control": "no-store",
            "Set-Cookie": `${COOKIE}=${hex(k)}; Path=${PREFIX}; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
          },
        });
      }
    }
    await new Promise((r) => setTimeout(r, 400));
    return new Response(page(true), { status: 401, headers: SEC });
  }
  return new Response(page(false), { status: 401, headers: SEC });
}

function page(failed) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>IASC · SOL</title>
<style>
@font-face{font-family:"Outfit";font-weight:300;font-display:swap;src:url(/matthieu/fonts/outfit-latin-300-normal.woff2) format("woff2")}
@font-face{font-family:"Outfit";font-weight:400;font-display:swap;src:url(/matthieu/fonts/outfit-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:"Outfit";font-weight:500;font-display:swap;src:url(/matthieu/fonts/outfit-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:"Libre Caslon Display";font-weight:400;font-display:swap;src:url(/matthieu/fonts/libre-caslon-display-latin-400-normal.woff2) format("woff2")}
:root{--bg:#000;--text:#e8e2d4;--muted:#9a958d;--accent:#c9a86c;--line:rgba(232,226,212,.12);--line-strong:rgba(201,168,108,.45);--ease:cubic-bezier(.2,.7,.1,1)}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:radial-gradient(1200px 700px at 50% 38%,#17120a 0%,#070604 46%,#000 100%);color:var(--text);font:300 16px/1.6 "Outfit",system-ui,sans-serif;display:grid;place-items:center;padding:28px;-webkit-font-smoothing:antialiased}
body::before{content:"";position:fixed;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 42%,transparent 0 210px,rgba(201,168,108,.07) 211px,transparent 212px),radial-gradient(circle at 50% 42%,transparent 0 330px,rgba(201,168,108,.045) 331px,transparent 332px)}
main{position:relative;width:100%;max-width:380px;text-align:center;animation:rise 1.1s var(--ease) both}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){main{animation:none}}
.mark{display:flex;justify-content:center;align-items:center;height:64px;margin:0 auto 26px}
.mark img{display:block;width:118px;height:auto;padding:7px 9px;background:#fff;opacity:.9}
.mark .gold{display:block;width:46px;height:52px;background:linear-gradient(180deg,#fbf3dc 0%,#e2c993 30%,#a5843f 62%,#d9bd84 100%);-webkit-mask:url(/assets/images/undac-mark.png) center/contain no-repeat;mask:url(/assets/images/undac-mark.png) center/contain no-repeat}
.eyebrow{display:inline-flex;align-items:center;gap:14px;font-size:11px;font-weight:500;letter-spacing:.22em;text-transform:uppercase;color:var(--accent);margin:0 0 14px}
.eyebrow::before,.eyebrow::after{content:"";width:28px;height:1px;background:var(--accent);opacity:.6}
h1{font:400 clamp(34px,8vw,44px)/1.05 "Libre Caslon Display",Georgia,serif;letter-spacing:.01em;margin:0 0 10px;color:#f3ecdc}
p.sub{margin:0 0 30px;color:var(--muted);font-size:15px}
form{display:grid;gap:12px}
label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.field{position:relative}
input{width:100%;height:52px;padding:0 48px 0 18px;background:rgba(0,0,0,.35);border:1px solid var(--line);border-radius:0;color:var(--text);font:400 16px "Outfit",sans-serif;letter-spacing:.08em;outline:none;transition:border-color .3s,background .3s}
input::placeholder{color:#6d6860;letter-spacing:.14em;text-transform:uppercase;font-size:11px}
input:focus{border-color:var(--line-strong);background:rgba(201,168,108,.05)}
.field svg{position:absolute;right:16px;top:50%;width:16px;height:16px;transform:translateY(-50%);color:var(--accent);opacity:.7}
button{height:50px;border:1px solid var(--line-strong);background:transparent;color:var(--accent);font:500 11px "Outfit",sans-serif;letter-spacing:.24em;text-transform:uppercase;cursor:pointer;transition:background .3s,color .3s,border-color .3s}
button:hover,button:focus-visible{background:var(--accent);color:#000;border-color:var(--accent);outline:none}
button[disabled]{opacity:.6;cursor:wait}
.err{min-height:22px;margin:4px 0 0;color:#d9a08c;font-size:13px}
.shake{animation:shake .4s}
@keyframes shake{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}
.back{display:inline-block;margin-top:34px;color:var(--muted);font-size:11px;letter-spacing:.2em;text-transform:uppercase;text-decoration:none;transition:color .3s}
.back:hover,.back:focus-visible{color:var(--accent)}
</style>
</head>
<body>
<main>
  <div class="mark" aria-hidden="true"><img src="/sol/assistant/media/IASC_Logo_Blue.png" width="800" height="158" alt=""></div>
  <p class="eyebrow">Private door</p>
  <h1>IASC</h1>
  <p class="sub">Enter the password to continue.</p>
  <form method="post" id="f" autocomplete="off">
    <label for="pw">Password</label>
    <div class="field"><input id="pw" name="password" type="password" placeholder="Password" required autofocus autocomplete="current-password" ${failed ? 'aria-invalid="true" aria-describedby="err"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>
    <button type="submit">Enter</button>
    <p class="err" id="err" role="alert">${failed ? 'That password does not open this door.' : ''}</p>
  </form>
  <a class="back" href="/">← solinvictus.app</a>
</main>
<script>
(function(){var f=document.getElementById('f'),b=f.querySelector('button'),e=document.getElementById('err'),i=document.getElementById('pw');
 ${failed ? "f.classList.add('shake');" : ''}
 f.addEventListener('submit',function(ev){ev.preventDefault();b.disabled=true;e.textContent='';
  fetch(location.href,{method:'POST',body:new URLSearchParams({password:i.value}),credentials:'same-origin',redirect:'follow'})
  .then(function(r){if(r.ok){location.reload();}else{b.disabled=false;e.textContent='That password does not open this door.';i.select();f.classList.remove('shake');void f.offsetWidth;f.classList.add('shake');}})
  .catch(function(){b.disabled=false;e.textContent='Something went wrong. Try again.';});});})();
</script>
</body>
</html>`;
}
