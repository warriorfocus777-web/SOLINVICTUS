"""Encrypt a built gateway so it can sit in a public repository behind a password.
usage: GATE_PW=... python3 lock.py <built site dir> <media dir or ''> <output dir> <public base path>"""
import os, sys, json, base64, secrets, shutil, mimetypes, re, pathlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes
src, media, out, base = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3]), sys.argv[4]
here = pathlib.Path(__file__).parent; pw = os.environ['GATE_PW'].encode()
salt = secrets.token_bytes(16)
key = PBKDF2HMAC(hashes.SHA256(), 32, salt, 600000).derive(pw); aes = AESGCM(key)
if out.exists(): shutil.rmtree(out)
(out / 'enc').mkdir(parents=True); (out / 'v').mkdir()
def seal(data): iv = secrets.token_bytes(12); return iv + aes.encrypt(iv, data, None)
TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg'}
files = {p.relative_to(src).as_posix(): p for p in src.rglob('*') if p.is_file()}
if media:
    m = pathlib.Path(media)
    for p in m.rglob('*'):
        if p.is_file(): files['assets/media/' + p.relative_to(m).as_posix()] = p
manifest = {}
for rel, p in sorted(files.items()):
    data = p.read_bytes()
    if rel.endswith('.html'):
        s = data.decode()
        s = s.replace('/sol/undac/gateway/assets/media/', base + 'v/assets/media/')
        s = re.sub(r'<head([^>]*)>', lambda h: h.group(0) + '<script src="' + base + 'v/__k.js"></script>', s, count=1, flags=re.I)
        data = s.encode()
    fid = secrets.token_hex(12)
    (out / 'enc' / (fid + '.bin')).write_bytes(seal(data))
    manifest[rel] = [fid, TYPES.get(p.suffix.lower(), 'application/octet-stream')]
(out / 'enc' / 'manifest.bin').write_bytes(seal(json.dumps(manifest).encode()))
(out / 'index.html').write_text((here / 'gateway_gate.html').read_text().replace('__SALT__', base64.b64encode(salt).decode()))
shutil.copy(here / 'gateway_sw.js', out / 'sw.js')
(out / 'v' / 'index.html').write_text('<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>RB/ERS Knowledge Gateway</title><script>location.replace("../")</script><a href="../">Open the gateway</a>')
print(len(manifest), 'files sealed,', sum(f.stat().st_size for f in (out / 'enc').iterdir()) // 1024, 'KB')
