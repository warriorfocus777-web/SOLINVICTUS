/* SOCOSIG v3 site script. No dependencies. Works on static pages and in the single-file preview. */
(() => {
  "use strict";
  const doc = document;
  doc.documentElement.classList.add("js");
  const $ = (s, r = doc) => r.querySelector(s);
  const $$ = (s, r = doc) => Array.from(r.querySelectorAll(s));
  const SPA = !!$("[data-view]");
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } }
  };

  /* ---------- per-root data ---------- */
  function dataOf(root) {
    if (root.__soco) return root.__soco;
    const el = $("script[data-soco]", root);
    let d = {};
    try { d = el ? JSON.parse(el.textContent) : {}; } catch (e) { d = {}; }
    root.__soco = d;
    return d;
  }
  const rootOf = el => (SPA ? el.closest("[data-view]") : doc) || doc;
  const langOf = el => (SPA ? (rootOf(el).getAttribute("lang") || "fr") : (doc.documentElement.lang || "fr"));
  const locale = l => (l === "en" ? "en-US" : "fr-FR");

  /* ---------- analytics hook (no third-party script; pushes only if a tag manager is present) ---------- */
  function track(name, props) {
    const detail = Object.assign({event: "socosig_" + name, lang: currentLang()}, props || {});
    try {
      if (Array.isArray(window.dataLayer)) window.dataLayer.push(detail);
      doc.dispatchEvent(new CustomEvent("socosig:track", {detail}));
    } catch (e) { /* ignore */ }
  }
  function currentLang() {
    if (!SPA) return doc.documentElement.lang || "fr";
    const v = $("[data-view]:not([hidden])");
    return v ? v.getAttribute("lang") : "fr";
  }

  /* ---------- guilloché linework ---------- */
  function guil(svg) {
    const o = svg.dataset;
    const rings = +o.rings || 16, base = +o.base || 90, step = +o.step || 18, amp = +o.amp || 9, n = +o.n || 28;
    const pts = +o.pts || 360, w = o.w || "0.7", cx = +o.cx || 0, cy = +o.cy || 0, seed = +o.seed || 0;
    let d = "";
    if (o.kind === "wave") {
      const vb = svg.viewBox.baseVal, P = 180;
      for (let i = 0; i < rings; i++) {
        const y = vb.y + (i + 0.5) * vb.height / rings, ph = i * 0.42 + seed;
        for (let j = 0; j <= P; j++) {
          const t = j / P, x = vb.x + t * vb.width;
          const yy = y + amp * Math.sin(n * 2 * Math.PI * t + ph) + amp * 0.35 * Math.sin(n * 5 * Math.PI * t - ph);
          d += (j ? "L" : "M") + x.toFixed(1) + " " + yy.toFixed(1);
        }
      }
      return draw(svg, d, w);
    }
    for (let i = 0; i < rings; i++) {
      const R = base + i * step, ph = i * 0.35 + seed * 0.9;
      for (let j = 0; j <= pts; j++) {
        const t = j / pts * Math.PI * 2;
        const r = R + amp * Math.sin(n * t + ph) + amp * 0.5 * Math.sin((n / 2) * t - ph);
        d += (j ? "L" : "M") + (cx + r * Math.cos(t)).toFixed(1) + " " + (cy + r * Math.sin(t)).toFixed(1);
      }
      d += "Z";
    }
    draw(svg, d, w);
  }
  function draw(svg, d, w) {
    const p = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", d);
    p.setAttribute("stroke-width", w);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    svg.replaceChildren(p);
  }

  /* ---------- shared visibility watcher ---------- */
  const watchers = new Map();
  const vio = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(en => { (watchers.get(en.target) || []).forEach(f => f(en.isIntersecting)); }), {threshold: 0.2}) : null;
  function watch(el, fn) {
    if (!vio) { fn(true); return; }
    const list = watchers.get(el);
    if (list) list.push(fn); else { watchers.set(el, [fn]); vio.observe(el); }
  }

  /* ---------- motion preference: one switch pauses every loop (WCAG 2.2.2) ---------- */
  const Motion = {
    off: reduced || store.get("socosig-motion") === "off",
    subs: [],
    on(fn) { this.subs.push(fn); },
    set(off) {
      this.off = off;
      store.set("socosig-motion", off ? "off" : "on");
      this.sync();
      this.subs.forEach(f => f());
      track(off ? "motion_paused" : "motion_resumed");
    },
    sync() {
      doc.documentElement.classList.toggle("motion-off", this.off);
      $$("[data-motion-toggle]").forEach(b => {
        const U = dataOf(rootOf(b)).ui || {}, all = b.classList.contains("motion-all");
        $(".ml", b).textContent = this.off ? (all ? U.m_play_all : U.m_play) : (all ? U.m_pause_all : U.m_pause);
        if (!all) b.setAttribute("aria-label", this.off ? U.m_play_all : U.m_pause_all);
        b.classList.toggle("is-paused", this.off);
      });
    }
  };
  function initMotion() {
    if (reduced) return;
    $$("[data-motion-toggle]").forEach(b => { b.hidden = false; b.addEventListener("click", () => Motion.set(!Motion.off)); });
    Motion.sync();
  }

  /* ---------- preview copies: the version switch keeps the section you are reading ---------- */
  $$("[data-alt]").forEach(a => a.addEventListener("click", () => { a.href = a.href.split("#")[0] + location.hash; }));

  /* ---------- verification console: plays once, holds the verified state, replays on request ---------- */
  function initConsole(root) {
    $$(".console", root).forEach(c => {
      const U = dataOf(root).ui || {}, people = U.people || [];
      if (reduced || people.length < 3) return;
      const rows = $$(".reg-list .reg-r", c), fresh = $(".reg-r.is-new", c), end = $(".flip .after", c), btn = $("[data-replay]", c);
      let i = 2, count = 3, phase = "idle", visible = false, endedAt = 0;
      const P = k => people[(i + k + people.length * 2) % people.length];
      const fill = (row, p) => { $('[data-f="av"]', row).textContent = p.av; $('[data-f="n"]', row).textContent = p.n; $('[data-f="s"]', row).textContent = p.s; };
      function next() {
        i = (i + 1) % people.length;
        count = count >= 312 ? 3 : count + 1;
        if (rows[0]) fill(rows[0], P(-2));
        if (rows[1]) fill(rows[1], P(-1));
        fill(fresh, P(0));
        $('[data-f="sn"]', c).textContent = P(0).sn;
        $('[data-f="gn"]', c).textContent = P(0).gn;
      }
      const showCount = n => { $('[data-f="count"]', c).textContent = n + " / 312"; };
      function run(first) {
        if (!first) next();
        if (Motion.off) { c.classList.remove("is-playing"); showCount(count); phase = "hold"; return; }
        c.classList.remove("is-playing");
        void c.offsetWidth;
        c.classList.add("is-playing");
        showCount(count - 1);
        phase = "play";
      }
      if (end) end.addEventListener("animationend", () => { showCount(count); phase = "hold"; endedAt = Date.now(); });
      if (btn) {
        btn.hidden = false;
        btn.addEventListener("click", () => { if (phase !== "play") { run(false); track("console_replay"); } });
      }
      if (window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches) {
        c.addEventListener("pointerenter", () => { if (phase === "hold" && Date.now() - endedAt > 3000) run(false); });
      }
      function apply() {
        c.classList.toggle("is-paused", Motion.off || doc.hidden);
        if (phase === "idle" && visible && !Motion.off && !doc.hidden) run(true);
      }
      watch(c, v => { visible = v; apply(); });
      Motion.on(apply);
      doc.addEventListener("visibilitychange", apply);
    });
  }

  /* ---------- looping figures stop when they leave the screen or when motion is off ---------- */
  function initLoops(root) {
    $$("[data-loop], .arch", root).forEach(el => {
      let visible = false;
      const apply = () => el.classList.toggle("is-off", Motion.off || !visible);
      apply();
      watch(el, v => { visible = v; apply(); });
      Motion.on(apply);
    });
  }

  /* ---------- architecture: data points travel only while the diagram is on screen ---------- */
  function initFlows(root) {
    $$(".arch", root).forEach(a => {
      const svgs = $$("svg", a);
      let visible = false;
      const apply = () => svgs.forEach(sv => {
        try { if (Motion.off || !visible) sv.pauseAnimations(); else sv.unpauseAnimations(); } catch (e) { /* SMIL unsupported */ }
      });
      apply();
      watch(a, v => { visible = v; apply(); });
      Motion.on(apply);
    });
  }

  /* ---------- specimen card follows the pointer (fine pointers only) ---------- */
  function initTilt(root) {
    if (reduced || !(window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches)) return;
    $$(".cred", root).forEach(card => {
      let raf = 0;
      card.addEventListener("pointermove", e => {
        const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          card.style.setProperty("--rx", ((0.5 - y) * 9).toFixed(2) + "deg");
          card.style.setProperty("--ry", ((x - 0.5) * 12).toFixed(2) + "deg");
          card.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
          card.style.setProperty("--my", (y * 100).toFixed(1) + "%");
          card.classList.add("is-tilt");
        });
      });
      card.addEventListener("pointerleave", () => {
        cancelAnimationFrame(raf);
        card.classList.remove("is-tilt");
        ["--rx", "--ry"].forEach(k => card.style.removeProperty(k));
      });
    });
  }

  /* ---------- header state and WhatsApp button placement ---------- */
  const Chrome = {upd: null};
  function initChrome() {
    const tops = $$(".top"), fabs = $$(".wa-float");
    let blocked = 0, ticking = false, lastY = window.scrollY || 0, down = false;
    const phone = window.matchMedia ? matchMedia("(max-width: 600px)") : {matches: false};
    fabs.forEach(f => f.classList.add("is-hidden"));
    const upd = () => {
      ticking = false;
      const y = window.scrollY || 0;
      if (Math.abs(y - lastY) > 6) { down = y > lastY; lastY = y; }
      const hero = $(".hero, .page-hero");
      const pastHero = hero ? hero.getBoundingClientRect().bottom < innerHeight * 0.6 : y > innerHeight * 0.5;
      const show = pastHero && !blocked && !(phone.matches && down) && !doc.documentElement.classList.contains("menu-open");
      tops.forEach(t => t.classList.toggle("is-stuck", y > 8));
      fabs.forEach(f => f.classList.toggle("is-hidden", !show));
    };
    if ("IntersectionObserver" in window) {
      const zones = $$(".final, .foot, main form");
      const bo = new IntersectionObserver(es => {
        es.forEach(en => { en.target.__in = en.isIntersecting; });
        blocked = zones.filter(z => z.__in).length;
        upd();
      });
      zones.forEach(z => bo.observe(z));
    }
    addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(upd); } }, {passive: true});
    addEventListener("resize", upd, {passive: true});
    Chrome.upd = upd;
    upd();
  }

  /* ---------- offline support (static site on https or localhost only) ---------- */
  function initOffline() {
    if (SPA || !("serviceWorker" in navigator)) return;
    if (!(location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) return;
    const css = $('link[rel="stylesheet"][href*="site.css"]');
    if (!css) return;
    const base = new URL("../", css.href);
    addEventListener("load", () => { navigator.serviceWorker.register(new URL("sw.js", base).href, {scope: base.pathname}).catch(() => { /* optional */ }); });
  }

  /* ---------- dialog ---------- */
  function el(tag, cls, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function statusChip(st) {
    const s = el("span", "status status--" + st.key, st.label);
    return s;
  }
  function openProject(root, id, opener) {
    const D = dataOf(root), p = D.projects && D.projects[id];
    if (!p) return;
    const dlg = $("dialog.dlg", root);
    const head = $(".dlg-h > div", dlg), body = $(".dlg-b", dlg);
    const meta = el("div", "pmeta");
    meta.append(statusChip(p.status));
    if (p.sector) meta.append(el("span", "ptag", p.sector));
    if (p.cat) meta.append(el("span", "ptag", p.cat));
    head.replaceChildren(meta, el("h2", null, p.name), el("p", null, p.client + (p.year ? " — " + p.year : "")));
    head.querySelector("h2").id = dlg.getAttribute("aria-labelledby");
    const parts = [el("p", null, p.desc)];
    if (p.points && p.points.length) {
      const ul = el("ul", "pts");
      p.points.forEach(x => ul.append(el("li", null, x)));
      parts.push(ul);
    }
    const dl = el("dl");
    const addDef = (k, v) => { if (v) { dl.append(el("dt", null, k), el("dd", null, v)); } };
    addDef(D.ui.l_status, p.status.label);
    addDef(D.ui.l_outcome, p.outcome);
    addDef(D.ui.l_tech, p.tech);
    if (dl.childElementCount) parts.push(dl);
    if (p.source) parts.push(el("p", "src", D.ui.l_source + " " + p.source));
    const acts = el("div", "actions");
    if (p.cta) {
      const a = el("a", "btn btn--primary", p.cta.label);
      a.href = p.cta.href;
      if (p.cta.go) a.dataset.go = p.cta.go;
      if (p.cta.topic) a.dataset.topic = p.cta.topic;
      a.dataset.track = "dialog_cta";
      a.append(el("i", "tri"));
      acts.append(a);
    }
    const wa = el("a", "btn btn--secondary", D.ui.wa_btn);
    wa.href = "https://wa.me/" + D.wa + "?text=" + encodeURIComponent(D.ui.wa_about.replace("{name}", p.name));
    wa.rel = "noopener";
    acts.append(wa);
    parts.push(acts);
    body.replaceChildren(...parts);
    showDialog(dlg, opener);
    track("project_open", {project: id});
  }
  function openMission(root, id, opener) {
    const D = dataOf(root), m = D.missions && D.missions[id];
    if (!m) return;
    const dlg = $("dialog.dlg", root);
    const head = $(".dlg-h > div", dlg), body = $(".dlg-b", dlg);
    const meta = el("div", "pmeta");
    meta.append(el("span", "ptag", D.ui.l_mission));
    const h = el("h2", null, m.name);
    h.id = dlg.getAttribute("aria-labelledby");
    head.replaceChildren(meta, h, el("p", null, m.desc));
    const list = el("div", "dlg-list");
    m.projects.forEach(pid => {
      const p = D.projects[pid];
      if (!p) return;
      const b = el("button");
      b.type = "button";
      b.dataset.project = pid;
      const t = el("span");
      t.append(el("span", "t", p.name), el("span", "d", p.status.label + (p.year ? ", " + p.year : "") + ". " + p.desc));
      b.append(t, el("i", "tri"));
      list.append(b);
    });
    body.replaceChildren(el("p", "src", D.ui.l_systems), list);
    showDialog(dlg, opener);
  }
  function showDialog(dlg, opener) {
    if (opener && !dlg.open) dlg.__opener = opener;
    if (!dlg.open) {
      if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    }
    const x = $(".dlg-x", dlg);
    if (x) x.focus();
    dlg.scrollTop = 0;
  }
  function closeDialog(dlg) {
    if (!dlg.open) return;
    if (typeof dlg.close === "function") dlg.close(); else dlg.removeAttribute("open");
  }

  /* ---------- tabs ---------- */
  function initTabs(root) {
    $$("[role=tablist]", root).forEach(list => {
      const tabs = $$("[role=tab]", list);
      const select = (tab, focus) => {
        tabs.forEach(t => {
          const on = t === tab;
          t.setAttribute("aria-selected", String(on));
          t.tabIndex = on ? 0 : -1;
          const panel = doc.getElementById(t.getAttribute("aria-controls"));
          if (panel) panel.hidden = !on;
        });
        if (focus) tab.focus();
      };
      tabs.forEach((t, i) => {
        t.addEventListener("click", () => { select(t); track("tour_tab", {tab: t.dataset.key}); });
        t.addEventListener("keydown", e => {
          let j = null;
          if (e.key === "ArrowRight") j = (i + 1) % tabs.length;
          if (e.key === "ArrowLeft") j = (i - 1 + tabs.length) % tabs.length;
          if (e.key === "Home") j = 0;
          if (e.key === "End") j = tabs.length - 1;
          if (j !== null) { e.preventDefault(); select(tabs[j], true); }
        });
      });
      select(tabs.find(t => t.getAttribute("aria-selected") === "true") || tabs[0]);
    });
  }

  /* ---------- portfolio filters ---------- */
  function initFilters(root) {
    const bar = $("[data-filterbar]", root);
    if (!bar) return;
    const D = dataOf(root);
    const state = {sector: "all", status: "all"};
    const cards = $$("[data-card]", root), dots = $$(".axis [data-project]", root), count = $("[data-count]", root);
    const apply = () => {
      let n = 0;
      const match = e => (state.sector === "all" || e.dataset.sector === state.sector) && (state.status === "all" || e.dataset.status === state.status);
      cards.forEach(c => { const ok = match(c); c.hidden = !ok; if (ok) n++; });
      dots.forEach(d => { d.style.opacity = match(d) ? "1" : ".18"; });
      if (count) count.textContent = (n === 1 ? D.ui.count_one : D.ui.count_many).replace("{n}", n);
    };
    $$("button[data-f]", bar).forEach(b => b.addEventListener("click", () => {
      const g = b.dataset.group;
      state[g] = b.dataset.f;
      $$(`button[data-group="${g}"]`, bar).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      apply();
      track("portfolio_filter", {group: g, value: b.dataset.f});
    }));
    apply();
  }

  /* ---------- timeline scroller ---------- */
  function initTimeline(root) {
    $$("[data-tnav]", root).forEach(nav => {
      const line = doc.getElementById(nav.dataset.tnav);
      if (!line) return;
      $$("button", nav).forEach(b => b.addEventListener("click", () => {
        line.scrollBy({left: (b.dataset.dir === "prev" ? -1 : 1) * line.clientWidth * 0.8, behavior: reduced ? "auto" : "smooth"});
      }));
      const prev = $("[data-dir=prev]", nav), next = $("[data-dir=next]", nav);
      const edges = () => {
        const max = line.scrollWidth - line.clientWidth - 2;
        const p = line.scrollLeft > 2, n = line.scrollLeft < max;
        line.classList.toggle("can-prev", p);
        line.classList.toggle("can-next", n);
        if (prev) prev.setAttribute("aria-disabled", String(!p));
        if (next) next.setAttribute("aria-disabled", String(!n));
      };
      line.addEventListener("scroll", () => requestAnimationFrame(edges), {passive: true});
      addEventListener("resize", edges, {passive: true});
      edges();
    });
  }

  /* ---------- calculator ---------- */
  function tween(live, el, to, set) {
    const from = el.__v == null ? to : el.__v;
    el.__v = to;
    cancelAnimationFrame(el.__raf);
    if (reduced || from === to) { set(to); return; }
    live.setAttribute("aria-busy", "true");
    const t0 = performance.now(), dur = 280;
    const step = t => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      set(from + (to - from) * e);
      if (k < 1) el.__raf = requestAnimationFrame(step);
      else live.setAttribute("aria-busy", "false");
    };
    el.__raf = requestAnimationFrame(step);
  }
  function initCalc(root) {
    $$("form.calc-in", root).forEach(f => f.addEventListener("submit", e => e.preventDefault()));
    $$("[data-calc]", root).forEach(c => {
      const D = dataOf(root), U = D.ui, lang = langOf(c);
      const nf = new Intl.NumberFormat(locale(lang), {maximumFractionDigits: 0});
      const q = k => $(`[data-c="${k}"]`, c);
      const curOf = () => { const r = $('[data-c="cur"]:checked', c); return r ? r.value : "HTG"; };
      const out = $(".calc-out", c);
      let used = false, tmr = 0;
      const run = () => {
        const staff = +q("staff").value, freq = +q("freq").value, min = +q("min").value, share = +q("share").value / 100;
        const rateEl = q("rate"), err = $(".field-err", c);
        let rate = parseFloat(rateEl.value);
        const bad = !(rate >= 0);
        rateEl.setAttribute("aria-invalid", String(bad));
        err.textContent = bad ? U.calc_rate_err : "";
        if (bad) rate = 0;
        const now = staff * min * freq / 60, after = now * (1 - share), yearH = (now - after) * 12, yearV = yearH * rate;
        q("o-staff").textContent = nf.format(staff);
        q("o-min").textContent = String(min);
        q("o-share").textContent = Math.round(share * 100) + (lang === "en" ? "%" : " %");
        tween(out, q("r-hours"), yearH, v => { q("r-hours").firstChild.textContent = nf.format(v); });
        const cur = curOf(), step = cur === "USD" ? 10 : 100, rv = q("r-val");
        tween(out, rv, Math.round(yearV / step) * step, v => { rv.textContent = nf.format(Math.round(v / step) * step) + " " + cur; });
        q("r-now").textContent = nf.format(now) + " h";
        q("r-new").textContent = nf.format(after) + " h";
        q("b-new").style.width = (100 * (1 - share)) + "%";
        const fTxt = freq === 4.33 ? (lang === "en" ? "4.33" : "4,33") : String(freq);
        q("r-sum").textContent = U.calc_sum.replace("{s}", nf.format(staff)).replace("{m}", min).replace("{f}", fTxt).replace("{h}", nf.format(now));
        $$("input[type=range]", c).forEach(i => i.style.setProperty("--p", ((i.value - i.min) / (i.max - i.min) * 100) + "%"));
        const cta = q("cta");
        if (cta) cta.dataset.staff = String(staff);
        out.classList.add("is-updated");
        clearTimeout(tmr);
        tmr = setTimeout(() => out.classList.remove("is-updated"), 500);
      };
      // currency switch: converts the hourly cost at the indicative rate, before the result is recomputed
      let curNow = curOf();
      const fx = parseFloat((q("cur-set") || {dataset: {}}).dataset.fx) || 130.5;
      $$('[data-c="cur"]', c).forEach(r => r.addEventListener("input", () => {
        const next = curOf();
        if (next === curNow) return;
        const rateEl = q("rate");
        let v = parseFloat(rateEl.value);
        if (v >= 0) rateEl.value = String(next === "USD" ? Math.round(v / fx * 2) / 2 : Math.round(v * fx / 50) * 50);
        rateEl.step = next === "USD" ? "0.5" : "50";
        rateEl.inputMode = next === "USD" ? "decimal" : "numeric";
        const u = q("cur-u");
        if (u) u.textContent = next;
        curNow = next;
      }));
      $$("input,select", c).forEach(i => i.addEventListener("input", () => {
        run();
        if (!used) { used = true; track("calculator_used"); }
      }));
      run();
      out.classList.remove("is-updated");
    });
  }

  /* ---------- forms: validate, then prepare a WhatsApp / email message ---------- */
  const digits = s => (String(s).match(/\d/g) || []).length;
  function fieldValue(f) {
    if (f.type === "radio") {
      const c = f.form.querySelector(`input[name="${f.name}"]:checked`);
      return c ? c.closest("label").textContent.trim() : "";
    }
    if (f.tagName === "SELECT") return f.value ? f.selectedOptions[0].textContent.trim() : "";
    return String(f.value || "").trim();
  }
  function buildMessage(form, U) {
    const lines = [U.hello, form.dataset.intro || ""].filter(Boolean);
    const seen = new Set();
    $$("[data-msg]", form).forEach(f => {
      const key = f.name || f.id;
      if (seen.has(key)) return;
      seen.add(key);
      const v = fieldValue(f);
      if (v) lines.push(f.dataset.msg + (U.colon || " : ") + v);
    });
    return lines.join("\n");
  }
  function initForms(root) {
    $$("form[data-kind]", root).forEach(form => {
      form.addEventListener("submit", e => {
        e.preventDefault();
        const D = dataOf(root), U = D.ui;
        const err = $(".err", form);
        $$("[aria-invalid=true]", form).forEach(x => x.setAttribute("aria-invalid", "false"));
        let bad = null, msg = "";
        for (const f of $$("[required]", form)) {
          if (!String(f.value).trim()) { f.setAttribute("aria-invalid", "true"); bad = bad || f; msg = U.err_req; }
        }
        const ph = form.elements.phone;
        if (!bad && ph && digits(ph.value) < 8) { ph.setAttribute("aria-invalid", "true"); bad = ph; msg = U.err_phone; }
        const em = form.elements.email;
        if (!bad && em && em.value.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em.value.trim())) { em.setAttribute("aria-invalid", "true"); bad = em; msg = U.err_mail; }
        if (bad) { err.textContent = msg; bad.focus(); return; }
        err.textContent = "";
        const text = buildMessage(form, U);
        const box = el("div", "form ready");
        box.setAttribute("role", "status");
        const h = el("h3", null, U.ready_t);
        h.tabIndex = -1;
        const pre = el("pre", null, text);
        const acts = el("div", "actions");
        const wa = el("a", "btn btn--primary", U.ready_wa);
        wa.href = "https://wa.me/" + D.wa + "?text=" + encodeURIComponent(text);
        wa.rel = "noopener";
        wa.append(el("i", "tri"));
        wa.addEventListener("click", () => track("form_whatsapp", {kind: form.dataset.kind}));
        const copy = el("button", "btn btn--secondary", U.ready_copy);
        copy.type = "button";
        const mail = el("a", "btn btn--secondary", U.ready_mail);
        mail.href = "mailto:info@socosig.com?subject=" + encodeURIComponent(U.mail_subject) + "&body=" + encodeURIComponent(text);
        const edit = el("button", "btn btn--quiet", U.ready_edit);
        edit.type = "button";
        const note = el("p", "copied");
        note.setAttribute("aria-live", "polite");
        acts.append(wa, copy, mail, edit);
        box.append(h, el("p", "fine", U.ready_p), pre, acts, note, el("p", "fine", U.ready_alt));
        copy.addEventListener("click", () => {
          const select = () => { const r = doc.createRange(); r.selectNodeContents(pre); const s = getSelection(); s.removeAllRanges(); s.addRange(r); note.textContent = U.ready_select; };
          try {
            navigator.clipboard.writeText(text).then(() => { note.textContent = U.ready_copied; }, select);
          } catch (x) { select(); }
        });
        edit.addEventListener("click", () => { box.remove(); form.hidden = false; const first = $("input,select,textarea", form); if (first) first.focus(); });
        form.hidden = true;
        form.after(box);
        h.focus();
        track("form_ready", {kind: form.dataset.kind});
      });
    });
  }

  /* ---------- menu ---------- */
  function initMenu(root) {
    const btn = $(".menu-btn", root), nav = $(".nav", root);
    if (!btn || !nav) return;
    const scope = SPA ? root : doc;
    const setOpen = open => {
      nav.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
      doc.documentElement.classList.toggle("menu-open", open);
      if (open) nav.style.setProperty("--nav-top", Math.round(btn.closest(".top").getBoundingClientRect().bottom) + "px");
      $$("main, footer, .wa-float", scope).forEach(x => { if (open) x.setAttribute("inert", ""); else x.removeAttribute("inert"); });
      if (Chrome.upd) Chrome.upd();
    };
    nav.__setOpen = setOpen;
    btn.addEventListener("click", () => setOpen(!nav.classList.contains("is-open")));
    nav.addEventListener("click", e => { if (e.target.closest("a") && nav.classList.contains("is-open")) setOpen(false); });
    doc.addEventListener("keydown", e => {
      if (e.key === "Escape" && nav.classList.contains("is-open")) { setOpen(false); btn.focus(); }
    });
    if (window.matchMedia) matchMedia("(min-width: 1141px)").addEventListener("change", e => { if (e.matches && nav.classList.contains("is-open")) setOpen(false); });
  }
  function closeMenus() {
    $$(".nav.is-open").forEach(n => (n.__setOpen ? n.__setOpen(false) : n.classList.remove("is-open")));
  }

  /* ---------- reveal on scroll ---------- */
  let io = null;
  if ("IntersectionObserver" in window && !reduced) {
    io = new IntersectionObserver(entries => entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
    }), {rootMargin: "0px 0px 6% 0px"});
  }
  function initReveal(root) {
    $$(".reveal", root).forEach(r => { if (io) io.observe(r); else r.classList.add("is-in"); });
  }

  /* ---------- global clicks ---------- */
  doc.addEventListener("click", e => {
    const t = e.target;
    const proj = t.closest("[data-project]");
    if (proj) { e.preventDefault(); openProject(rootOf(proj), proj.dataset.project, proj); return; }
    const mis = t.closest("[data-mission]");
    if (mis) { e.preventDefault(); openMission(rootOf(mis), mis.dataset.mission, mis); return; }
    const x = t.closest(".dlg-x");
    if (x) { closeDialog(x.closest("dialog")); return; }
    if (t.matches && t.matches("dialog.dlg")) { closeDialog(t); return; }
    const lang = t.closest(".langs a");
    if (lang) { store.set("socosig-lang", lang.getAttribute("hreflang")); track("language_change", {to: lang.getAttribute("hreflang")}); }
    const a = t.closest("a");
    if (!a) return;
    if (a.dataset.track) track(a.dataset.track, {href: a.getAttribute("href")});
    else if (/wa\.me/.test(a.href)) track("whatsapp_click");
    let samePage = false;
    try { samePage = new URL(a.href, location.href).pathname === location.pathname; } catch (x) { samePage = false; }
    if (!SPA && !samePage && (a.dataset.topic || a.dataset.request || a.dataset.staff)) {
      try { sessionStorage.setItem("socosig-prefill", JSON.stringify({topic: a.dataset.topic || "", request: a.dataset.request || "", staff: a.dataset.staff || ""})); } catch (x) { /* ignore */ }
    }
    if (a.dataset.topic) {
      const r = rootOf(a);
      $$("select[data-topic-select]", SPA ? doc : r).forEach(s => { if ([...s.options].some(o => o.value === a.dataset.topic)) s.value = a.dataset.topic; });
    }
    if (a.dataset.request) $$(`input[name=request][value="${a.dataset.request}"]`).forEach(r => { r.checked = true; });
    if (a.dataset.staff) $$("input[name=staff]").forEach(i => { i.value = a.dataset.staff; });
    const dlg = a.closest("dialog");
    if (dlg) closeDialog(dlg);
    if (SPA && a.dataset.go) {
      pendingGo = a.dataset.go;
      if (a.getAttribute("href") === location.hash) { e.preventDefault(); route(); }
    }
  });
  doc.addEventListener("close", e => {
    const dlg = e.target;
    if (dlg.__opener && doc.contains(dlg.__opener) && !dlg.__opener.closest("[hidden]")) dlg.__opener.focus();
    dlg.__opener = null;
  }, true);

  /* ---------- SPA routing (single-file preview only) ---------- */
  let pendingGo = null;
  function route() {
    if (!SPA) return;
    let h = location.hash.slice(1);
    if (!h) {
      const pref = store.get("socosig-lang");
      h = pref === "en" ? "en-accueil" : pref === "ht" ? "ht-accueil" : "accueil";
    }
    let v = $(`[data-view="${h}"]`);
    if (!v) { const target = doc.getElementById(h); v = target ? target.closest("[data-view]") : null; if (v) pendingGo = h; }
    if (!v) v = $('[data-view="accueil"]');
    $$("[data-view]").forEach(x => { x.hidden = x !== v; });
    doc.title = v.dataset.title;
    doc.documentElement.lang = v.getAttribute("lang");
    closeMenus();
    $$("dialog[open]").forEach(closeDialog);
    if (pendingGo) {
      const target = doc.getElementById(pendingGo);
      pendingGo = null;
      if (target) { requestAnimationFrame(() => target.scrollIntoView({block: "start", behavior: "instant"})); return; }
    }
    window.scrollTo({top: 0, behavior: "instant"});
  }

  /* ---------- language preference on first entry (static pages) ---------- */
  function langEntry() {
    if (SPA) return;
    try {
      const pref = store.get("socosig-lang"), here = doc.documentElement.lang;
      const fresh = !sessionStorage.getItem("socosig-seen");
      sessionStorage.setItem("socosig-seen", "1");
      let external = true;
      try { external = !doc.referrer || new URL(doc.referrer).host !== location.host; } catch (e) { external = true; }
      if (pref && pref !== here && fresh && external) {
        const alt = $(`.langs a[hreflang="${pref}"]`);
        if (alt) location.replace(alt.href);
      }
    } catch (e) { /* storage unavailable */ }
  }

  /* ---------- pre-fill carried across pages, and anchor after layout ---------- */
  function prefill(v) {
    if (!v) return;
    if (v.topic) $$("select[data-topic-select]").forEach(s => { if ([...s.options].some(o => o.value === v.topic)) s.value = v.topic; });
    if (v.request) $$(`input[name=request][value="${v.request}"]`).forEach(r => { r.checked = true; });
    if (v.staff) $$("input[name=staff]").forEach(i => { i.value = v.staff; });
  }
  function carried() {
    if (SPA) return;
    try { const raw = sessionStorage.getItem("socosig-prefill"); if (raw) { sessionStorage.removeItem("socosig-prefill"); prefill(JSON.parse(raw)); } } catch (e) { /* ignore */ }
  }
  function anchorFix() {
    if (SPA || !location.hash) return;
    const t = doc.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (t) requestAnimationFrame(() => t.scrollIntoView({block: "start", behavior: "instant"}));
  }

  /* ---------- boot ---------- */
  langEntry();
  $$("svg[data-guil]").forEach(guil);
  const roots = SPA ? $$("[data-view]") : [doc];
  roots.forEach(r => { initMenu(r); initTabs(r); initFilters(r); initTimeline(r); initCalc(r); initForms(r); initReveal(r); initConsole(r); initFlows(r); initLoops(r); initTilt(r); });
  initMotion();
  initChrome();
  initOffline();
  carried();
  anchorFix();
  if (SPA) { addEventListener("hashchange", route); route(); }
})();
