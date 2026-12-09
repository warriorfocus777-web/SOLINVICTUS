"""Answer-accuracy regression test for the IASC assistant (demo mode).

Runs the real widget in headless Chromium against questions.tsv and checks which registry entry
each answer comes from (the card's data-ref). Fails if accuracy drops below MIN_ACCURACY, if any
"must refuse" question gets an answer, or if the page logs an error.

  pip install playwright && python -m playwright install chromium
  python3 sol/assistant/tests/test_answers.py            # from the repo root
"""
import os, sys, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

MIN_ACCURACY = 0.93
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
PAGE = "/sol/reset/"

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
    def handle(self):
        try: super().handle()
        except (ConnectionResetError, BrokenPipeError): pass

def load():
    rows = []
    for line in open(os.path.join(HERE, "questions.tsv"), encoding="utf-8"):
        if not line.strip() or line.startswith("#"): continue
        q, exp = line.rstrip("\n").split("\t")
        rows.append((q, exp.split("|")))
    return rows

def main():
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler); srv.daemon_threads = True
    port = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
    rows, ok, fails, errors = load(), 0, [], []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        asked = 0
        def boot():
            pg.goto(f"http://127.0.0.1:{port}{PAGE}"); pg.wait_for_selector(".ia-launcher", timeout=15000)
            pg.click(".ia-launcher"); pg.wait_for_selector(".ia-input textarea")
        def ask(q):
            n = pg.eval_on_selector_all(".ia-card", "e => e.length")
            pg.fill(".ia-input textarea", q); pg.click(".ia-send")
            pg.wait_for_function(f"document.querySelectorAll('.ia-card').length > {n}", timeout=8000)
            return pg.eval_on_selector_all(".ia-card", 'e => e[e.length-1].getAttribute("data-ref") || "?"')
        for q, exp in rows:
            parts = [x.strip() for x in q.split("||")]
            if asked + len(parts) > 25 or len(parts) > 1 or asked == 0: boot(); asked = 0   # stay under the 30/min limit; fresh context per follow-up pair
            ref = None
            for part in parts: ref = ask(part); asked += 1
            good = any(ref == e or (e.endswith("*") and ref.startswith(e[:-1])) for e in exp)
            ok += good
            if not good: fails.append((q, exp, ref))
        b.close()
    srv.shutdown()
    acc = ok / len(rows)
    for q, exp, ref in fails: print(f"MISS  {q[:70]:70} -> {ref}  (want {'|'.join(exp)})")
    refusals_broken = [f for f in fails if f[1] == ["none"]]
    print(f"accuracy {ok}/{len(rows)} = {acc:.1%}  (minimum {MIN_ACCURACY:.0%}); page errors: {len(errors)}")
    if errors: print("errors:", errors[:5])
    sys.exit(0 if acc >= MIN_ACCURACY and not refusals_broken and not errors else 1)

if __name__ == "__main__":
    main()
