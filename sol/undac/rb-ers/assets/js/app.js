/*
 * RB/ERS Knowledge Gateway — progressive enhancement.
 * Without JavaScript every page still works: navigation is plain links and the library lists all records.
 * Depends on search-core.js (window.GatewaySearch). No third-party code.
 */
(function () {
  'use strict';
  var doc = document;
  doc.documentElement.classList.add('js');
  var MODE = doc.body.getAttribute('data-mode') || 'site';
  var GS = window.GatewaySearch;

  function $(sel, root) { return (root || doc).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }

  /* ---------- Mobile navigation disclosure ---------- */
  var navToggle = $('[data-nav-toggle]');
  var nav = $('#primary-nav');
  if (navToggle && nav) {
    navToggle.addEventListener('click', function () {
      var open = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', String(!open));
      nav.classList.toggle('is-open', !open);
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        navToggle.setAttribute('aria-expanded', 'false');
        nav.classList.remove('is-open');
        navToggle.focus();
      }
    });
  }

  /* ---------- Image focal points (CSSOM is CSP-safe) ---------- */
  $all('img[data-focal]').forEach(function (img) { img.style.objectPosition = img.getAttribute('data-focal'); });

  /* ---------- Hero showcase: expandable side-by-side capability panels ---------- */
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var narrow = window.matchMedia ? window.matchMedia('(max-width: 48rem)') : { matches: false };
  function Showcase(root) {
    var self = this;
    this.root = root;
    this.panels = $all('[data-panel]', root);
    this.triggers = this.panels.map(function (p) { return $('[data-panel-trigger]', p); });
    this.dots = $all('[data-showcase-dot]', root);
    this.pauseBtn = $('[data-showcase-pause]', root);
    this.controls = $('[data-showcase-controls]', root);
    this.slideMs = 7000;
    this.current = 0;
    this.playing = !reduceMotion && !narrow.matches;
    this.held = false;
    this.controls.hidden = false;
    root.style.setProperty('--slide-ms', this.slideMs + 'ms');

    this.triggers.forEach(function (t, i) {
      t.addEventListener('click', function () { self.stop(); self.open(i); });
      t.addEventListener('keydown', function (e) { self.key(e, i); });
    });
    this.dots.forEach(function (d, i) { d.addEventListener('click', function () { self.stop(); self.open(i); }); });
    this.pauseBtn.addEventListener('click', function () { self.playing ? self.stop() : self.play(); });
    root.addEventListener('mouseenter', function () { self.held = true; self.schedule(); });
    root.addEventListener('mouseleave', function () { self.held = false; self.schedule(); });
    root.addEventListener('focusin', function () { self.held = true; self.schedule(); });
    root.addEventListener('focusout', function (e) { if (!root.contains(e.relatedTarget)) { self.held = false; self.schedule(); } });
    doc.addEventListener('visibilitychange', function () { self.schedule(); });
    this.open(0, true);
    this.schedule();
    requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.add('is-ready'); }); });
  }
  Showcase.prototype.open = function (i, silent) {
    var self = this;
    this.current = (i + this.panels.length) % this.panels.length;
    this.panels.forEach(function (p, j) {
      var on = j === self.current;
      p.classList.toggle('is-open', on);
      self.triggers[j].setAttribute('aria-expanded', String(on));
      var img = $('.panel__img', p);
      if (img) img.style.objectPosition = img.getAttribute(on ? 'data-focal-open' : 'data-focal-strip');
      var body = $('.panel__body', p);
      body.inert = !on;
      if (on) body.removeAttribute('aria-hidden'); else body.setAttribute('aria-hidden', 'true');
    });
    this.dots.forEach(function (d, j) {
      var on = j === self.current;
      d.classList.remove('is-current');
      d.removeAttribute('aria-current');
      if (on) { void d.offsetWidth; d.classList.add('is-current'); d.setAttribute('aria-current', 'true'); }
    });
    if (!silent) this.schedule();
  };
  Showcase.prototype.key = function (e, i) {
    var n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    var target = n ? i + n : e.key === 'Home' ? 0 : e.key === 'End' ? this.panels.length - 1 : null;
    if (target === null) return;
    e.preventDefault();
    this.stop();
    this.open(target);
    this.triggers[this.current].focus();
  };
  Showcase.prototype.render = function () {
    var active = this.playing && !this.held && !doc.hidden;
    this.root.classList.toggle('is-playing', active);
    this.pauseBtn.setAttribute('aria-pressed', String(!this.playing));
    this.pauseBtn.innerHTML = this.playing
      ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M9 5v14M15 5v14"/></svg><span>Pause</span>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg><span>Play</span>';
    this.pauseBtn.setAttribute('aria-label', this.playing ? 'Pause automatic slideshow' : 'Play automatic slideshow');
  };
  Showcase.prototype.schedule = function () {
    var self = this;
    clearTimeout(this.timer);
    this.render();
    if (this.playing && !this.held && !doc.hidden) {
      var dot = this.dots[this.current];
      if (dot) { dot.classList.remove('is-current'); void dot.offsetWidth; dot.classList.add('is-current'); }
      this.timer = setTimeout(function () { self.open(self.current + 1); }, this.slideMs);
    }
  };
  Showcase.prototype.stop = function () { this.playing = false; this.schedule(); };
  Showcase.prototype.play = function () { this.playing = true; this.schedule(); };
  var showcases = $all('[data-showcase]').map(function (el) { return new Showcase(el); });

  /* ---------- Capability dialogs ---------- */
  var opener = null;
  doc.addEventListener('click', function (e) {
    var openLink = e.target.closest('[data-dialog-open]');
    if (openLink) {
      var dlg = doc.getElementById(openLink.getAttribute('data-dialog-open'));
      if (dlg && typeof dlg.showModal === 'function') {
        e.preventDefault();
        showcases.forEach(function (s) { s.stop(); });
        opener = openLink;
        dlg.showModal();
        var close = $('[data-dialog-close]', dlg);
        if (close) close.focus();
      }
      return;
    }
    var closeBtn = e.target.closest('[data-dialog-close]');
    if (closeBtn) { closeBtn.closest('dialog').close(); return; }
    var navLink = e.target.closest('[data-dialog-close-nav]');
    if (navLink) { var d = navLink.closest('dialog'); if (d && d.open) { opener = null; d.close(); } return; }
    if (e.target.tagName === 'DIALOG' && e.target.open) e.target.close(); // backdrop click
  });
  $all('dialog').forEach(function (dlg) {
    dlg.addEventListener('close', function () { if (opener) { opener.focus(); opener = null; } });
  });

  /* ---------- Tabs (WAI-ARIA tabs pattern; panels stack as sections without JS) ---------- */
  $all('[data-tabs]').forEach(function (root) {
    var list = $('[data-tablist]', root);
    if (!list) return;
    var tabs = $all('[role="tab"]', list);
    var panels = $all('[data-tabpanel]', root);
    list.hidden = false;
    root.classList.add('is-tabbed');
    function select(name, focus) {
      tabs.forEach(function (t) {
        var on = t.getAttribute('data-tab') === name;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
        if (on && t.scrollIntoView && list.scrollWidth > list.clientWidth) { try { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* older browsers */ } }
      });
      panels.forEach(function (p) { p.hidden = p.getAttribute('data-tabpanel') !== name; });
      if (MODE === 'site' && history.replaceState) { try { history.replaceState(null, '', '#' + name); } catch (e) { /* sandboxed */ } }
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        var n = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        var j = n ? (i + n + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (j === null) return;
        e.preventDefault();
        select(tabs[j].getAttribute('data-tab'), true);
      });
    });
    $all('[data-tab-link]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        select(a.getAttribute('data-tab-link'), true);
        list.scrollIntoView({ block: 'start' });
      });
    });
    if (MODE === 'site') {
      window.addEventListener('hashchange', function () {
        var h = window.location.hash.slice(1);
        if (tabs.some(function (t) { return t.getAttribute('data-tab') === h; })) select(h);
      });
    }
    var initial = MODE === 'site' ? window.location.hash.slice(1) : '';
    select(tabs.some(function (t) { return t.getAttribute('data-tab') === initial; }) ? initial : tabs[0].getAttribute('data-tab'));
    if (MODE === 'site' && !initial && history.replaceState) { try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* sandboxed */ } }
  });

  /* ---------- Gallery: ambient clips play muted while visible; photo lightbox ---------- */
  var ambient = $all('video[data-ambient]');
  if (ambient.length && 'IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        if (v.dataset.userPaused) return;
        if (en.isIntersecting && en.intersectionRatio > 0.5) { v.preload = 'auto'; var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
        else v.pause();
      });
    }, { threshold: [0, 0.5, 1] });
    ambient.forEach(function (v) {
      io.observe(v);
      v.addEventListener('pause', function () { if (!v.ended && v.dataset.autoPausing !== '1' && document.visibilityState === 'visible' && v.getBoundingClientRect().height && v.matches(':hover, :focus-within, :focus')) v.dataset.userPaused = '1'; });
      v.addEventListener('play', function () { delete v.dataset.userPaused; });
    });
  }
  // Starting the reel (with sound) pauses ambient clips.
  $all('video:not([data-ambient])').forEach(function (v) {
    v.addEventListener('play', function () { ambient.forEach(function (a) { a.dataset.userPaused = '1'; a.pause(); }); });
  });

  var lb = $('[data-lightbox-dialog]');
  if (lb && typeof lb.showModal === 'function') {
    var links = $all('[data-lightbox]');
    var img = $('[data-lightbox-img]', lb), cap = $('[data-lightbox-caption]', lb), cnt = $('[data-lightbox-count]', lb);
    var cur = 0, lbOpener = null;
    var show = function (i) {
      cur = (i + links.length) % links.length;
      var a = links[cur], thumb = $('img', a);
      img.src = a.getAttribute('href');
      img.alt = thumb ? thumb.alt : '';
      cap.textContent = a.getAttribute('data-caption') + ' Photo: ' + a.getAttribute('data-credit') + '.';
      cnt.textContent = (cur + 1) + ' of ' + links.length;
    };
    links.forEach(function (a, i) {
      a.addEventListener('click', function (e) { e.preventDefault(); lbOpener = a; show(i); lb.showModal(); $('[data-lightbox-close]', lb).focus(); });
    });
    $('[data-lightbox-prev]', lb).addEventListener('click', function () { show(cur - 1); });
    $('[data-lightbox-next]', lb).addEventListener('click', function () { show(cur + 1); });
    $('[data-lightbox-close]', lb).addEventListener('click', function () { lb.close(); });
    lb.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); show(cur + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(cur - 1); }
    });
    lb.addEventListener('click', function (e) { if (e.target === lb) lb.close(); });
    lb.addEventListener('close', function () { if (lbOpener) lbOpener.focus(); });
  }

  /* ---------- Library controller ---------- */
  function Library(root) {
    this.root = root;
    this.form = $('[data-filter-form]', root);
    this.input = $('input[type="search"]', root);
    this.sort = $('[data-sort]', root);
    this.count = $('[data-result-count]', root);
    this.active = $('[data-active]', root);
    this.empty = $('[data-empty]', root);
    this.error = $('[data-error]', root);
    this.loading = $('[data-loading]', root);
    this.list = $('[data-results] .resource-list', root);
    this.total = 0;
    this.items = {};
    var self = this;

    this.loading.hidden = false;
    var raw = $('[data-search-index]', root.parentNode) || $('[data-search-index]');
    try {
      if (!GS) throw new Error('search core missing');
      this.index = JSON.parse(raw.textContent);
      this.prepared = GS.prepare(this.index);
    } catch (e) {
      this.loading.hidden = true;
      this.error.hidden = false;
      if (this.form) this.form.hidden = true;
      return;
    }
    this.total = this.index.length;
    this.labels = {};
    $all('.facet__opt', this.form).forEach(function (lab) {
      var inp = $('input', lab);
      self.labels[inp.name + ':' + inp.value] = $('span', lab).textContent;
    });
    if (this.list) $all('.resource-item', this.list).forEach(function (li) { self.items[li.getAttribute('data-id')] = li; });

    // Topic overflow toggle.
    $all('[data-more]', this.form).forEach(function (btn) {
      var fs = btn.closest('.facet');
      var extra = $all('[data-overflow]', fs);
      extra.forEach(function (l) { l.hidden = true; });
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') === 'true';
        extra.forEach(function (l) { l.hidden = open && !$('input', l).checked; });
        btn.setAttribute('aria-expanded', String(!open));
        btn.textContent = open ? 'Show all topics' : 'Show fewer topics';
      });
    });

    // Mobile filter disclosure.
    var ft = $('[data-filters-toggle]', root);
    var fw = $('[data-filters]', root);
    if (ft) ft.addEventListener('click', function () {
      var open = ft.getAttribute('aria-expanded') === 'true';
      ft.setAttribute('aria-expanded', String(!open));
      fw.classList.toggle('is-open', !open);
    });

    var timer;
    this.input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { self.update(); }, 140);
    });
    this.input.closest('form').addEventListener('submit', function (e) { e.preventDefault(); self.update(); });
    this.form.addEventListener('change', function () { self.update(); });
    this.form.addEventListener('submit', function (e) { e.preventDefault(); });
    this.sort.addEventListener('change', function () { self.update(); });
    $all('[data-clear]', root).forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); self.apply({ q: '', filters: {}, sort: 'relevance' }); self.input.focus(); });
    });
    this.active.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-remove]');
      if (!chip) return;
      var key = chip.getAttribute('data-remove');
      if (key === 'q') self.input.value = '';
      else {
        var parts = key.split(':');
        var cb = self.form.querySelector('input[name="' + parts[0] + '"][value="' + parts.slice(1).join(':') + '"]');
        if (cb) cb.checked = false;
      }
      self.update();
      self.input.focus();
    });

    this.loading.hidden = true;
    var initial = MODE === 'site' ? GS.queryToState(window.location.search) : { q: '', filters: {}, sort: 'relevance' };
    this.apply(initial, true);
  }

  Library.prototype.readState = function () {
    var filters = {};
    $all('input[type="checkbox"]:checked', this.form).forEach(function (cb) { (filters[cb.name] = filters[cb.name] || []).push(cb.value); });
    return { q: this.input.value.trim(), filters: filters, sort: this.sort.value };
  };

  Library.prototype.apply = function (state, initial) {
    this.input.value = state.q || '';
    this.sort.value = state.sort || 'relevance';
    $all('input[type="checkbox"]', this.form).forEach(function (cb) {
      var sel = (state.filters && state.filters[cb.name]) || [];
      cb.checked = sel.indexOf(cb.value) !== -1;
      if (cb.checked) { var l = cb.closest('.facet__opt'); if (l) l.hidden = false; }
    });
    this.update(initial);
  };

  Library.prototype.update = function (initial) {
    var self = this;
    var state = this.readState();
    var res = GS.search(this.prepared, state);

    // Reorder and show/hide the server-rendered rows (no client-side HTML templating of content).
    var shown = {};
    res.results.forEach(function (d) {
      var li = self.items[d.id];
      if (li) { li.hidden = false; self.list.appendChild(li); shown[d.id] = true; }
    });
    Object.keys(this.items).forEach(function (id) { if (!shown[id]) self.items[id].hidden = true; });

    // Facet counts.
    $all('.facet', this.form).forEach(function (fs) {
      var g = fs.getAttribute('data-group');
      var counts = res.facets[g] || {};
      $all('.facet__opt', fs).forEach(function (lab) {
        var inp = $('input', lab);
        var n = counts[inp.value] || 0;
        $('[data-count]', lab).textContent = String(n);
        lab.classList.toggle('is-empty', n === 0 && !inp.checked);
      });
    });

    // Count, announced politely.
    var filtered = res.total !== this.total || state.q || Object.keys(state.filters).length;
    this.count.innerHTML = '';
    var strong = doc.createElement('strong');
    strong.textContent = String(res.total);
    this.count.appendChild(strong);
    this.count.appendChild(doc.createTextNode(res.total === 1 ? ' resource' : ' resources'));
    if (filtered) {
      var span = doc.createElement('span');
      span.textContent = ' of ' + this.total + (state.q ? ' matching “' + state.q + '”' : '');
      this.count.appendChild(span);
    }

    // Active filter chips.
    this.active.innerHTML = '';
    var chips = [];
    if (state.q) chips.push(['q', 'Search: ' + state.q]);
    Object.keys(state.filters).forEach(function (g) {
      state.filters[g].forEach(function (v) { chips.push([g + ':' + v, self.labels[g + ':' + v] || v]); });
    });
    chips.forEach(function (c) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('data-remove', c[0]);
      b.setAttribute('aria-label', 'Remove filter: ' + c[1]);
      b.textContent = c[1];
      b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 6l12 12M18 6L6 18"/></svg>');
      self.active.appendChild(b);
    });
    this.active.hidden = chips.length === 0;

    var nFilters = chips.length - (state.q ? 1 : 0);
    var fc = $('[data-filter-count]', this.root);
    if (fc) fc.textContent = nFilters ? ' (' + nFilters + ')' : '';

    this.empty.hidden = res.total !== 0;
    if (this.list) this.list.hidden = res.total === 0;

    if (MODE === 'site' && !initial && window.history && history.replaceState) {
      var qs = GS.stateToQuery(state);
      try { history.replaceState(null, '', qs ? '?' + qs : window.location.pathname); } catch (e) { /* sandboxed */ }
    }
  };

  var libraries = $all('[data-library]').map(function (el) { return new Library(el); });

  /* ---------- Site mode: search forms navigate by script ----------
     Some hosts send form-action 'none' in their CSP, which blocks a plain GET submit. Navigating by
     script is not subject to form-action, and the native submit still works where JS is off. */
  if (MODE === 'site') {
    $all('[data-search-form]').forEach(function (f) {
      if (f.closest('[data-library]')) return;
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var params = new URLSearchParams(new FormData(f)).toString();
        window.location.assign(f.getAttribute('action') + (params ? '?' + params : ''));
      });
    });
  }

  /* ---------- Knowledge-base missions: filter by year (bars) and by type ---------- */
  $all('[data-kb-missions]').forEach(function (sec) {
    var items = $all('.kb-m', sec), bars = $all('.kb-mbar', sec), kinds = $all('[data-kind]', $('.kb-mfilter', sec));
    var count = $('[data-kb-count]', sec), year = '', kind = '';
    var apply = function () {
      var n = 0;
      items.forEach(function (li) { var ok = (!year || li.getAttribute('data-year') === year) && (!kind || li.getAttribute('data-kind') === kind); li.hidden = !ok; if (ok) n++; });
      bars.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-year') === year)); });
      kinds.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === kind)); });
      if ((year || kind) && list) { list.classList.remove('is-collapsed'); if (more) more.hidden = true; }
      count.textContent = (year || kind) ? 'Showing ' + n + ' of ' + items.length + ' missions' : items.length + ' missions';
    };
    // On small screens the full list is long: show the first eight until the reader asks for all.
    var list = $('.kb-mlist', sec), more = $('.kb-mmore', sec);
    if (more) { more.hidden = false; more.addEventListener('click', function () { list.classList.remove('is-collapsed'); more.setAttribute('aria-expanded', 'true'); more.hidden = true; }); }
    bars.forEach(function (b) { b.addEventListener('click', function () { var y = b.getAttribute('data-year'); year = year === y ? '' : y; apply(); }); });
    kinds.forEach(function (b) { b.addEventListener('click', function () { kind = b.getAttribute('data-kind'); apply(); }); });
    apply();
  });

  /* ---------- Partner directory: service filter over the matrix and the profiles ---------- */
  $all('[data-pfilter]').forEach(function (fs) {
    var page = fs.closest('main') || doc;
    var rows = $all('[data-partner-row]', page);
    var cards = $all('[data-partner]', page);
    var jumps = $all('[data-partner-jump]', page);
    var cells = $all('[data-pmatrix] [data-svc]', page);
    var status = $('[data-pfilter-status]', fs);
    var empty = $('[data-pempty]', page);
    var offers = function (el, s) { return !s || (' ' + el.getAttribute('data-services') + ' ').indexOf(' ' + s + ' ') > -1; };
    var apply = function (s) {
      var shown = 0;
      cells.forEach(function (c) { c.classList.toggle('is-col', !!s && c.getAttribute('data-svc') === s); });
      rows.forEach(function (r) { r.classList.toggle('is-dim', !offers(r, s)); });
      cards.forEach(function (c) { var ok = offers(c, s); c.hidden = !ok; if (ok) shown++; });
      jumps.forEach(function (j) { j.hidden = !offers(cards.filter(function (c) { return c.getAttribute('data-partner') === j.getAttribute('data-partner-jump'); })[0], s); });
      if (empty) empty.hidden = shown > 0;
      var lab = s ? $('input[value="' + s + '"]', fs).nextElementSibling.firstChild.textContent.trim() : '';
      status.textContent = s ? 'Showing ' + shown + ' of ' + cards.length + ' partners for ' + lab.toLowerCase() + '.' : '';
    };
    fs.hidden = false;
    fs.addEventListener('change', function (e) { if (e.target.name === 'pf') apply(e.target.value); });
  });

  /* ---------- Search forms that point at the library (preview mode) ---------- */
  function pendingState(q) { return GS.queryToState(q); }

  /* ---------- Single-file preview router (hash routes) ---------- */
  if (MODE === 'preview') {
    var views = $all('[data-route]');
    var byRoute = {};
    views.forEach(function (v) { byRoute[v.getAttribute('data-route')] = v; });
    var pending = null;
    var scrollTarget = null;

    var show = function (name, focus) {
      var view = byRoute[name];
      if (!view) {
        var el = name && doc.getElementById(name);
        if (el) {
          view = el.closest('[data-route]');
          if (!view) return; // e.g. the skip link target (#main) wraps all views: let the browser handle it.
        }
      }
      if (!view) view = name ? byRoute['not-found'] : byRoute.home;
      var changed = view.hidden;
      views.forEach(function (v) { v.hidden = v !== view; });
      doc.title = view.getAttribute('data-title');
      var section = view.getAttribute('data-nav');
      $all('[data-nav]', nav).forEach(function (a) {
        if (a.getAttribute('data-nav') === section) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
      if (nav && nav.classList.contains('is-open')) { nav.classList.remove('is-open'); navToggle.setAttribute('aria-expanded', 'false'); }
      if (pending && view.querySelector('[data-library]')) {
        var lib = libraries.filter(function (l) { return view.contains(l.root); })[0];
        if (lib && lib.index) lib.apply(pending);
      }
      pending = null;
      if (scrollTarget) {
        var t = doc.getElementById(scrollTarget);
        scrollTarget = null;
        if (t) { t.scrollIntoView(); return; }
      }
      if (changed && focus !== false) {
        window.scrollTo(0, 0);
        var h1 = view.querySelector('h1');
        if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
      }
    };

    doc.addEventListener('click', function (e) {
      var a = e.target.closest('a[href^="#"]');
      if (!a) return;
      var q = a.getAttribute('data-query');
      var s = a.getAttribute('data-scroll');
      pending = q != null ? pendingState(q) : null;
      scrollTarget = s;
      var target = a.getAttribute('href').slice(1);
      if (target === window.location.hash.slice(1)) { e.preventDefault(); show(target); }
    });

    $all('[data-search-form]').forEach(function (f) {
      if (f.closest('[data-library]')) return;
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = $('input[name="q"]', f).value.trim();
        pending = { q: q, filters: {}, sort: 'relevance' };
        if (window.location.hash === '#library') show('library');
        else window.location.hash = 'library';
      });
    });

    window.addEventListener('hashchange', function () { show(window.location.hash.slice(1)); });
    show(window.location.hash.slice(1) || 'home', false);
  }
})();
