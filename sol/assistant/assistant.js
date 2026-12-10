/*!
 * IASC Humanitarian Reset & Coordination Intelligence Assistant — v3.2 (portable config, ranked retrieval, milestone answers, follow-ups, French questions, show-on-page)
 * Contextual, source-aware learning companion. Default host pages: /sol/reset/overview/, /sol/reset/
 * and /sol/reset/four-ds/ on solinvictus.app; any other site configures it on the mount element.
 *
 * HONESTY NOTE: unless registry.json → backend.enabled is true AND the server endpoint
 * answers, there is NO language model behind this widget. Answers are templated renders of
 * registry.json, and the UI says "Demo mode" on every answer. With a backend enabled, the
 * server must return citation ids that exist in the registry; unknown ids are dropped here.
 *
 * Not an official IASC spokesperson, policy authority, operational decision-maker or endorsed
 * product. No conversation is stored or sent anywhere in demo mode. Registry text is treated
 * as data: it is always inserted with textContent, never as HTML.
 */
(function () {
  "use strict";
  if (window.__iascAssistantV2) return;
  window.__iascAssistantV2 = true;

  var SCRIPT = document.currentScript;
  var BASE = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/assistant\.js(\?.*)?$/, "") : "/sol/assistant/";
  /* Host-page configuration, read from the mount element (all optional; defaults = solinvictus.app):
   *   <div id="iasc-assistant-root"
   *        data-registry="/path/registry.json"     where the knowledge base lives (default: next to this script)
   *        data-context="overview|reset"           grounding context (default: detected from the URL)
   *        data-explorer-url="/four-ds/"           Four Ds Explorer link; "" hides it
   *        data-backend="/api/assistant"            live AI endpoint (still requires backend.enabled or data-live="true")
   *        data-live="true|false"                   force live mode on/off, overriding registry.backend.enabled
   *        data-page-base="https://…"              prefix for the registry's on-page source links ("" = leave as is)
   *        data-page-sources="link|unlinked"        "unlinked" shows explainer-page sources without a link
   *        data-publisher="independent|iasc">       disclosure wording (see DISCLOSURE below)
   */
  var CFG = (function () {
    var el = document.getElementById("iasc-assistant-root"), d = (el && el.dataset) || {};
    return {
      registry: d.registry || BASE + "registry.json",
      context: d.context === "overview" || d.context === "reset" ? d.context : null,
      explorer: d.explorerUrl != null ? d.explorerUrl : "/sol/reset/four-ds/",
      backend: d.backend || null,
      live: d.live === "true" ? true : d.live === "false" ? false : null,
      pageBase: d.pageBase || "",
      pageSources: d.pageSources === "unlinked" ? "unlinked" : "link",
      publisher: d.publisher === "iasc" ? "iasc" : "independent"
    };
  })();
  var PAGE_CONTEXT = CFG.context || (/\/overview\//.test(location.pathname) ? "overview" : "reset");
  var EXPLORER_URL = CFG.explorer;
  /* Disclosure shown on open and on every export. "iasc" wording is a DRAFT for IASC clearance. */
  var DISCLOSURE = {
    independent: { short: "Independent learning assistant", line: "Independent learning assistant — not an official IASC spokesperson, policy authority, operational decision-maker or endorsed product. " },
    iasc: { short: "IASC learning assistant (pilot)", line: "IASC learning assistant (pilot). It explains the IASC and the Humanitarian Reset from the documents cited in each answer; figures from draft documents are marked as drafts. It is not operational, legal or protection guidance and does not replace official IASC communications. " }
  }[CFG.publisher];
  var MAX_INPUT = 600, RATE_MS = 60000; // per-minute caps: 30 local (demo), 10 live (matches server)

  var MODES = [
    { id: "ask", label: "Ask", hint: "Source-grounded answers to your questions." },
    { id: "explore", label: "Explore", hint: "Diagrams of the IASC structure and the four Ds — nothing invented." },
    { id: "learn", label: "Learn", hint: "Short lessons, glossary and knowledge checks." },
    { id: "simulate", label: "Simulate", hint: "A fictional branching scenario with a debrief. Not operational guidance." },
    { id: "find", label: "Find", hint: "Search and rank sources, with why each one is relevant." },
    { id: "compare", label: "Compare", hint: "Side-by-side figures, sources and pillars, without conflating them." },
    { id: "brief", label: "Brief", hint: "Source-traceable notes, FAQs, timelines. Not cleared official communications." }
  ];
  var CORE_STARTERS = [
    "Explain the IASC in five minutes.",
    "Explore how the IASC works.",
    "Explain the Humanitarian Reset and its four Ds.",
    "Explore stocktake figures and caveats.",
    "Start a fictional coordination scenario.",
    "Find an official document or source."
  ];
  var CONTEXT_STARTERS = {
    overview: ["What does the IASC do and not do?", "Members vs standing invitees?", "What are the humanitarian principles?", "What does the Secretariat do?", "Explain global vs country coordination.", "Where can I verify?"],
    reset: ["Explain the Reset in two minutes.", "Deliver — what does it show and not prove?", "Explain the source differences.", "Outcomes vs implementation — what's the evidence?", "Show next milestones.", "Explain key caveats."]
  };

  var S = {
    context: PAGE_CONTEXT, mode: "ask", reg: null, busy: false, sent: [],
    live: false, sim: null, cards: 0
  };
  var R; // registry shortcut

  /* ---------------- DOM helpers ---------------- */
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "text") n.textContent = v;
      else if (k === "class") n.className = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function byId(list, id) { for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i]; return null; }
  function src(id) { return byId(R.sources, id); }
  function uniq(a) { var o = []; (a || []).forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o; }
  function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function fmtDate(d) { return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); }

  /* ---------------- retrieval ---------------- */
  var STOP = "the a an and or of to in on for is are was were be what how why who which does do did with about this that it its as at by from me my i you your can tell explain show".split(" ");
  function toks(s) {
    return String(s || "").toLowerCase().replace(/[–—]/g, "-").replace(/[^a-z0-9%$.\-\/\s]/g, " ").split(/\s+/)
      .filter(function (t) { return t && STOP.indexOf(t) < 0; });
  }
  function scoreTopic(q, qt, t) {
    var s = 0;
    (t.keywords || []).forEach(function (k) {
      if (k.indexOf(" ") > -1 || k.length > 4) { if (q.indexOf(k) > -1) s += k.indexOf(" ") > -1 ? 5 : 3; }
      else if (qt.indexOf(k) > -1) s += 3;
    });
    toks(t.title).forEach(function (w) { if (w.length > 3 && qt.indexOf(w) > -1) s += 1; });
    if (s > 0 && t.context === S.context) s += 2;
    return s;
  }
  function nums(q) { return (q.match(/\d+(?:\.\d+)?/g) || []); }
  function scoreDisc(q, qt, d) {
    var s = 0, ns = nums(q);
    d.keywords.forEach(function (k) {
      if (/^\d+(\.\d+)?$/.test(k)) { if (ns.indexOf(k) > -1) s += 2; }
      else if (k.length > 3 ? q.indexOf(k) > -1 : qt.indexOf(k) > -1) s += 2;
    });
    if (/\b(vs|versus|differ|difference|discrepanc|conflict|disagree|why .*\d)/.test(q)) s += 3;
    return s;
  }
  /* ---------------- retrieval v3: ranked search over the whole registry ----------------
   * Every topic, figure, source conflict, glossary term and milestone becomes a document.
   * Questions and documents are normalised (accents, dashes), acronyms are expanded, words are
   * lightly stemmed, and documents are ranked with BM25 (titles and keywords weighted up).
   * A few intent rules adjust the ranking; below a confidence floor the answer is "no evidence",
   * with the closest entries offered as suggestions instead of a guess. */
  var SYN = {
    erc: "emergency relief coordinator", cbpf: "country-based pooled fund", cbpfs: "country-based pooled fund",
    cerf: "central emergency response fund", hct: "humanitarian country team", hcts: "humanitarian country team",
    hc: "humanitarian coordinator", hnrp: "humanitarian needs response plan", hnrps: "humanitarian needs response plan",
    gho: "global humanitarian overview", hpc: "humanitarian programme cycle", jiaf: "severity", edg: "emergency directors group",
    opag: "operational policy advocacy group", wlo: "women-led organizations", wlos: "women-led organizations",
    ohchr: "human rights member", cva: "cash voucher assistance", aap: "accountability affected people feedback",
    pseah: "sexual exploitation abuse harassment", ihl: "international humanitarian law", ai: "artificial intelligence framework",
    localization: "local national localisation", localisation: "local national localization", locally: "local",
    ngo: "local national organizations", ngos: "local national organizations", money: "funding funds", cash: "cash voucher cva",
    chair: "chairs erc", chaired: "chairs erc", leads: "chairs erc", lead: "chairs erc", head: "chairs erc", heads: "chairs erc", runs: "chairs erc", members: "membership member invitee",
    member: "membership invitee", reached: "reach reached", reach: "reached", targeted: "target targeted", target: "targeted",
    weaknesses: "caveats limits", weakness: "caveats limits", limitations: "caveats limits", risks: "caveats limits",
    donor: "donor engagement principals", donors: "donor engagement principals", impact: "outcomes", results: "outcomes collective results",
    endorsed: "endorsement", approved: "endorsement", principles: "humanity neutrality impartiality independence",
    country: "country-level country", global: "global", timeline: "milestones", deadlines: "milestones", deadline: "milestones",
    stocktake: "stocktake reset", worst: "most severe", "worst-affected": "most severe", hardest: "most severe", help: "assistance reached", helped: "reached assistance", aid: "assistance", places: "locations", areas: "locations", people: "people", numbers: "figures", stats: "figures", organisations: "organizations", organisation: "organization", groups: "organizations", structured: "structure", work: "works", fund: "funds", funds: "fund", launch: "launched adopted", launched: "adopted", started: "adopted launched", began: "adopted launched", when: "adopted"
  };
  var STOP3 = STOP.concat("please could would should will has have had there their them they our we us any some much many".split(" "));
  function norm(s) {
    s = String(s || "").toLowerCase().replace(/(\d+(?:\.\d+)?)\s*(million|m\b)/g, "$1m $1 million").replace(/\$\s*(\d)/g, "$1");
    if (s.normalize) s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
    return s.replace(/[–—]/g, "-");
  }
  function stem(w) {
    if (/^\d/.test(w) || w.length < 5) return w;
    return w.replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, "").replace(/(isation|ization)$/, "iz");
  }
  function words(s, expand) {
    var out = [];
    norm(s).replace(/[^a-z0-9%$.\-\s]/g, " ").split(/\s+/).forEach(function (w) {
      w = w.replace(/^[.\-]+|[.\-]+$/g, "");
      if (!w || STOP3.indexOf(w) > -1) return;
      out.push(stem(w));
      if (w.indexOf("-") > 0) w.split("-").forEach(function (x) { if (x.length > 1) out.push(stem(x)); });
      if (expand && SYN[w]) SYN[w].split(" ").forEach(function (x) { out.push(stem(x)); });
    });
    return out;
  }
  /* French questions: common phrasings are mapped to the registry's English vocabulary.
   * Answers stay in English (the sources are English); the card says so. */
  var FR_HINT = /\b(qu'?est|quel(le)?s?|combien|pourquoi|comment|quand|o[uù]|les?|la|des|du|une?|est-ce|c'?est|qui|sont|personnes|fonds|financement|principes|prochaines?|r[ée]sultats|jalons?|bailleurs)\b/;
  var FR = [
    [/\bqu'?est[- ]ce qu[e']\s*(c'?est\s*)?|\bc'?est quoi\b|\bqu'?est ce qu[e']/g, "what is "],
    [/\bque (signifie|veut dire)\b/g, "what does mean "], [/\bquels? sont\b|\bquelles sont\b/g, "what are "],
    [/\bqui (pr[ée]side|dirige)\b/g, "who chairs "], [/\bqui est\b/g, "who is "],
    [/\bcombien de personnes\b/g, "how many people "], [/\bcombien\b/g, "how much "],
    [/\bpourcentage\b|\bproportion\b|\bla part\b|\bquelle part\b/g, " share "], [/\bpourquoi\b/g, " why "],
    [/\bdiff[ée]rences?\b|\bdiff[ée]rent(e|s)?\b|\bpas le m[êe]me\b/g, " difference "],
    [/\bprochaines? [ée]tapes?\b|\bet ensuite\b|\bla suite\b|\b[àa] venir\b/g, " next steps "],
    [/\bjalons?\b|\b[ée]ch[ée]ances?\b|\bcalendrier\b/g, " milestones "],
    [/\bfonds (communs|mutualis[ée]s|de financement commun)( (de|par) pays| nationaux)?\b/g, " country-based pooled funds "],
    [/\bpersonnes (atteintes|aid[ée]es|assist[ée]es)\b|\batteint(es|s)?\b/g, " people reached "],
    [/\bcibl[ée]e?s?\b/g, " targeted "], [/\blocalisation\b/g, " localization "],
    [/\borganisations? (dirig[ée]es par des femmes|de femmes)\b/g, " women-led organizations "],
    [/\bacteurs? (locaux|nationaux)\b|\borganisations locales\b/g, " local actors "],
    [/\bprincipes humanitaires\b/g, " humanitarian principles "], [/\bprincipes\b/g, " principles "],
    [/\bcoordonnat(eur|rice) des secours d'?urgence\b/g, " emergency relief coordinator "],
    [/\bsecr[ée]tariat\b/g, " secretariat "], [/\bmembres?\b/g, " members "], [/\binvit[ée]s permanents?\b/g, " standing invitees "],
    [/\bdroit international humanitaire\b|\bdih\b/g, " international humanitarian law "], [/\bdroits (de l'?homme|humains)\b/g, " human rights "],
    [/\bcadre (sur |pour |de )?l'?ia\b|\bintelligence artificielle\b/g, " ai framework "],
    [/\b(approuv|adopt|ent[ée]rin|valid)[ée]e?s?\b/g, " endorsed "], [/\bbailleurs( de fonds)?\b|\bdonateurs\b/g, " donor "],
    [/\br[ée]union\b/g, " meeting "], [/\br[ée]sultats\b|\beffets\b/g, " outcomes "],
    [/\bfaiblesses\b|\blimites\b|\bmises en garde\b|\bprudence\b/g, " weaknesses caveats "],
    [/\bs[ée]v[ée]rit[ée]\b/g, " severity "], [/\bplans? de r[ée]ponse\b/g, " response plans "],
    [/\bcoordination (au niveau )?(du )?pays\b|\bniveau pays\b/g, " country level "],
    [/\bd[ée]finir\b/g, " define "], [/\bfournir\b|\blivrer\b/g, " deliver "], [/\btransf[ée]rer\b|\bd[ée]l[ée]guer\b/g, " devolve "],
    [/\bd[ée]fendre\b/g, " defend "], [/\bles quatre d\b|\b4 ?d\b/g, " four ds "], [/\bobjectif\b|\bcible\b/g, " target "],
    [/\bchiffres?\b|\bdonn[ée]es\b/g, " figures "], [/\bpr[ée]side\b|\bdirige\b/g, " chairs "], [/\bfait\b|\bfont\b/g, " does "],
    [/\bsources?\b/g, " sources "], [/\bofficiel(le)?\b/g, " official "], [/\bv[ée]rifi[ée]e?s?\b|\bv[ée]rifier\b/g, " verified "]
  ];
  var FR_STOP = "le la les l de des du d un une et en au aux est sont a ce cet cette ces pour par sur dans avec que qui quoi quel quelle quels quelles il elle on nous vous ils elles y se sa son ses leur leurs ou mais donc ne pas plus tres comme fait".split(" ");
  function isFrench(q) {
    var raw = String(q || "").toLowerCase(), n = norm(q);
    if (/\b(the|what|how|is|are|of|who|why|does|did)\b/.test(n)) return false;
    return /[àâçéèêëîïôûùüÿœ]/.test(raw) || /\b(qu'?|est-ce|combien|pourquoi|quel|quelle|quels|quelles|les|des|du|qui|que|le|la)\b/.test(n) && FR_HINT.test(n);
  }
  function frToEn(q) {
    var t = " " + norm(q).replace(/[’`]/g, "'") + " ";
    FR.forEach(function (r) { t = t.replace(r[0], r[1]); });
    return t.replace(/\b(l|d|qu)'/g, " ").split(/\s+/).filter(function (w) { return w && FR_STOP.indexOf(w) < 0; }).join(" ").trim();
  }

  var IDX = null;
  function buildIndex() {
    var docs = [];
    function add(ref, data, ctx, title, strong, body, phrases) {
      var tf = {}, len = 0;
      function put(text, wgt) { words(text, true).forEach(function (w) { tf[w] = (tf[w] || 0) + wgt; len += wgt; }); }
      put(title, 3); put((strong || []).join(" "), 3); put(body, 1);
      docs.push({ ref: ref, data: data, ctx: ctx, title: title, tf: tf, len: len,
        phrases: (phrases || []).map(norm).filter(function (p) { return p.length > 3; }) });
    }
    R.topics.forEach(function (t) {
      add("topic:" + t.id, t, t.context, t.title, t.keywords, [t.plain, t.detail, (t.points || []).join(" ")].join(" "), t.keywords);
    });
    R.indicators.forEach(function (i) {
      add("indicator:" + i.id, i, "reset", i.title, (i.aliases || []).concat([i.value]), [i.definition, i.pillar, i.kind].join(" "), i.aliases);
    });
    R.discrepancies.forEach(function (d) {
      add("disc:" + d.id, d, "reset", d.label, d.keywords, d.explanation, d.keywords.filter(function (k) { return isNaN(+k); }));
    });
    R.glossary.forEach(function (g) {
      var full = g.def.split(/ — | – |: |; |\.(?:\s|$)/)[0];
      add("glossary:" + g.term, g, null, g.term, [g.term, full], g.def, [g.term.toLowerCase(), full]);
    });
    R.milestones.forEach(function (m) {
      add("milestone:" + m.id, m, "reset", m.what, [m.label], m.note || "", []);
    });
    var df = {}, total = 0;
    docs.forEach(function (d) { total += d.len; Object.keys(d.tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; }); });
    IDX = { docs: docs, df: df, N: docs.length, avg: total / docs.length };
  }
  function bm25(qw, d) {
    var k1 = 1.4, b = 0.6, s = 0, seen = {};
    qw.forEach(function (w) {
      if (seen[w] || !d.tf[w]) return; seen[w] = 1;
      var idf = Math.log(1 + (IDX.N - IDX.df[w] + 0.5) / (IDX.df[w] + 0.5)), f = d.tf[w];
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / IDX.avg));
    });
    return s;
  }
  function glossaryHit(q) {
    var m = q.match(/^(?:what(?:'s| is| are| does)|define|meaning of|who(?:'s| is| are))\s+(?:an?\s+|the\s+)?([a-z0-9 \-]+?)(?:\s+(?:mean|stand for))?\??$/);
    var term = norm(m ? m[1] : q.replace(/\?$/, "")).trim();
    for (var i = 0; i < R.glossary.length; i++) {
      var g = R.glossary[i], gt = g.term.toLowerCase(), full = norm(g.def.split(/ — | – |: |; |\.(?:\s|$)/)[0]);
      if (term === gt || term === gt + "s" || term === full || (term.length <= 6 && term === gt.split(" ")[0])) return g;
    }
    return null;
  }
  function route(query) {
    if (!IDX) buildIndex();
    var q = norm(query).trim(), qw = words(q, true);
    if (/^who(?:'s| is| are)? (chairs|heads|leads|runs|is in charge of|presides over)\b/.test(q)) {
      var erc = byId(R.glossary.map(function (g) { return { id: g.term, g: g }; }), "ERC");
      if (erc) return { type: "glossary", data: erc.g, ref: "glossary:ERC", related: [] };
    }
    var gl = glossaryHit(q);
    if (gl && gl.term.length <= 16 && q.length < 48) return { type: "glossary", data: gl, ref: "glossary:" + gl.term, related: [] };
    if (/\b(milestones?|deadlines?|timeline|due dates?)\b/.test(q) && !/\b(ai|donor|pooled|verif|hpc|160)\b/.test(q))
      return { type: "milestones", ref: "milestones", related: [] };
    if (/source differences|where .*(documents|sources) differ|documents differ|all (the )?(conflicts|discrepancies)/.test(q))
      return { type: "discrepancies", ref: "discrepancies", related: [] };
    var wantsCompare = /\b(vs|versus|differ|difference|different|discrepanc|conflict|disagree|same as|match|inconsisten|one series|same series|continuous|excluded|excluding|without the|two\b.{0,30}\b(numbers|figures|values)|both (numbers|figures)|\d+%?\s+or\s+\d+|which (one|figure|number) is (right|correct))/.test(q);
    var wantsNumber = /how (many|much)|what (share|percentage|percent|proportion)|\bfigures?\b|\bnumbers?\b|\bstats?\b|\btotal\b|\bfunded\b|\bpercent|\bshare\b|\bproportion\b|\btarget\b|\bgoal\b|\bmedian\b|\bbaseline\b|\bgrow|\bincrease/.test(q);
    var wantsNext = /\b(next|ahead|future|upcoming|coming|plan(ned)? for|what happens now)\b/.test(q);
    var wantsCaveat = /\b(weakness|limitation|criticis|shortcoming|caveat|risk|careful|reliab|trust|biggest problem|gaps?|uncertain|unclear|unknown|doubt|open questions?|confiden)/.test(q);
    var wantsStatus = /\b(official|cleared|clearance|draft|authoritative|published)\b/.test(q) && !/\b(ai|framework|donor)\b/.test(q);
    var wantsMilestone = !/\d+(\.\d+)?%/.test(q) && /\b(endorse|endorsement|happen|held|took place|outcome of the|agreed|decided|verif|confirmed|completed|done yet|status of)/.test(q);
    var pillarsNamed = ["define", "deliver", "devolve", "defend"].filter(function (p) { return new RegExp("\\b" + p).test(q); });
    var onePillar = pillarsNamed.length === 1 && !/four|4 ?ds|pillars\b/.test(q) ? pillarsNamed[0] : null;
    var GENERIC = "give find source sourc figure number data information info mean about tell show get need know want".split(" ");
    var raw = words(q, false).filter(function (w) { return GENERIC.indexOf(w) < 0; });
    var scored = IDX.docs.map(function (d) {
      var s = bm25(qw, d), kind = d.ref.split(":")[0], id = d.ref.split(":")[1];
      if (!s) return { d: d, s: 0 };
      d.phrases.forEach(function (p) { if (p.indexOf(" ") > -1 && q.indexOf(p) > -1) s += 2.5; });
      if (d.ctx && d.ctx === S.context) s *= 1.08;
      if (kind === "disc") s *= wantsCompare ? 1.7 : 0.8;
      if (kind === "indicator") s *= wantsCompare ? 1.0 : (wantsNumber ? 1.45 : 0.95);
      if (kind === "milestone") s *= wantsMilestone || wantsNext ? 1.5 : 0.75;
      if (kind === "glossary") s *= d.phrases.some(function (p) { return new RegExp("\\b" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(q); }) ? 1.1 : 0.45;
      if (onePillar && kind === "topic") s = id === onePillar ? s * 1.5 + 4 : (id === "four-ds" ? s * 0.6 : s);
      if (wantsNext && id === "next-phase") s = s * 1.6 + 3;
      if (wantsCaveat && id === "caveats") s = s * 1.6 + 3;
      if (wantsStatus && (id === "caveats" || id === "find-original" || id === "verify")) s = s * 1.4 + 2.5;
      return { d: d, s: s };
    }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
    var FLOOR = 2.2;
    var near = scored.slice(0, 4).map(function (x) { return x.d; });
    // coverage: share of the question's own words found in the best document (ignores synonym expansion)
    var cover = 0;
    if (scored.length) { var tdoc = scored[0].d; raw.forEach(function (w) { if (tdoc.tf[w]) cover++; }); cover = raw.length ? cover / raw.length : 0; }
    if (scored.length && cover < 0.34 && scored[0].s < 7) scored[0].s = 0;
    if (!scored.length || scored[0].s < FLOOR) return { type: "none", near: scored[0] && scored[0].s > 0.8 ? near.slice(0, 3) : [] };
    var top = scored[0].d, kind = top.ref.split(":")[0];
    var related = scored.slice(1).filter(function (x) { return x.s > scored[0].s * 0.55; }).slice(0, 2).map(function (x) { return x.d; });
    var type = { topic: "topic", indicator: "indicator", disc: "discrepancy", glossary: "glossary", milestone: "milestone" }[kind];
    return { type: type, data: top.data, ref: top.ref, related: related };
  }
  function openDoc(d) {
    var kind = d.ref.split(":")[0];
    S.ref = d.ref;
    if (kind === "topic") answerTopic(d.data);
    else if (kind === "indicator") answerIndicator(d.data);
    else if (kind === "disc") answerDiscrepancy(d.data);
    else if (kind === "glossary") answerGlossary(d.data);
    else if (kind === "milestone") answerMilestone(d.data);
  }

  /* ---------------- milestone date logic ---------------- */
  function milestoneStatus(m) {
    var due = new Date(m.due + "T23:59:59"), now = today();
    if (m.completed_evidence) return { label: "Held / completed", tone: "ok", why: "Evidence: " + src(m.completed_evidence).title };
    if (due < now) return { label: "Past due — status unconfirmed", tone: "warn", why: "Due " + m.label + "; no record of completion in the registry." };
    var days = Math.round((due - now) / 864e5);
    if (days <= 60) return { label: "Due soon (" + days + " days)", tone: "soon", why: "" };
    return { label: "Upcoming", tone: "", why: "" };
  }

  /* ---------------- rendering: sources ---------------- */
  function tierLabel(t) { return { 1: "Tier 1 · official IASC", 2: "Tier 2 · official UN/humanitarian", 3: "Tier 3 · independent/secondary", 4: "Tier 4 · inference/hypothetical" }[t] || "Tier " + t; }
  function sourceItem(s) {
    var meta = [s.issuer, s.date, s.version].filter(Boolean).join(" · ");
    var status = s.status + (s.clearance ? " — " + s.clearance : "");
    var links = h("div", { class: "ia-m" });
    var url = s.url;
    if (url && s.kind === "page") url = CFG.pageSources === "unlinked" ? null : (/^https?:/.test(url) ? url : CFG.pageBase + url);
    if (s.kind === "page" && !url) links.appendChild(document.createTextNode("Independent explainer summary used as a secondary source. "));
    else if (url) {
      var ext = /^https?:/.test(url);
      links.appendChild(h("a", { href: url, target: ext ? "_blank" : null, rel: ext ? "noopener noreferrer" : null, text: ext ? "Open source ↗" : "Go to section" }));
    } else {
      links.appendChild(document.createTextNode("Original not publicly available. "));
      var via = s.via && src(s.via);
      if (via) { links.appendChild(document.createTextNode("Read via ")); links.appendChild(h("a", { href: via.url, text: via.title })); }
    }
    return h("div", { class: "ia-src" }, [
      h("div", null, [h("span", { class: "ia-t", text: s.title }), h("span", { class: "ia-tier t" + s.tier, text: tierLabel(s.tier) })]),
      h("div", { class: "ia-m", text: meta }),
      h("div", { class: "ia-m", text: "Status: " + status + (s.last_checked ? " · last checked " + s.last_checked : "") }),
      s.note ? h("div", { class: "ia-m", text: s.note }) : null,
      links
    ]);
  }
  function sourcesDrawer(ids, open) {
    ids = uniq(ids).filter(src);
    if (!ids.length) return null;
    var originals = ids.filter(function (i) { return src(i).kind !== "page"; });
    var allUnpublished = originals.length && originals.every(function (i) { return !src(i).url; });
    var d = h("details", { class: "ia-sources", open: open || null }, [h("summary", { text: "Sources (" + ids.length + ")" })]);
    if (allUnpublished) d.appendChild(h("p", { class: "ia-note", text: "The original documents are unpublished drafts, so this answer relies on the independent page's reproduction of them." }));
    ids.forEach(function (i) { d.appendChild(sourceItem(src(i))); });
    return d;
  }

  /* ---------------- rendering: cards ---------------- */
  var logEl, inputEl, sendBtn, panelEl, launcherEl, modeHintEl, subEl, liveBadge;

  function scroll(el) { if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" }); else logEl.scrollTop = logEl.scrollHeight; }
  function addUser(text) { var n = h("div", { class: "ia-msg ia-user", text: text }); logEl.appendChild(n); scroll(n); }
  function addDivider(text) { var n = h("div", { class: "ia-divider", role: "note", text: text }); logEl.appendChild(n); scroll(n); }

  function table(t) {
    var head = h("tr", null, t.headers.map(function (x) { return h("th", { scope: "col", text: x }); }));
    var body = h("tbody", null, t.rows.map(function (r) { return h("tr", null, r.map(function (c) { return h("td", { text: c }); })); }));
    return h("div", { class: "ia-tblwrap" }, [h("table", { class: "ia-tbl" }, [t.caption ? h("caption", { class: "ia-sr", text: t.caption }) : null, h("thead", null, [head]), body])]);
  }
  function caveat(text) { return h("div", { class: "ia-caveat" }, [h("span", { "aria-hidden": "true", text: "⚠" }), h("span", null, [h("b", { text: "Caveat: " }), text])]); }

  /* A card is built from a plain "answer" object so the same object drives copy/export. */
  function card(a) {
    S.cards++;
    var c = h("article", { class: "ia-card", "aria-label": a.title || "Answer", "data-ref": S.ref || null });
    S.ref = null;
    var rel = S.related || []; S.related = [];
    c.appendChild(h("span", { class: "ia-kind" + (a.fiction ? " ia-fiction" : ""), text: a.kind || "Answer" }));
    if (a.title) c.appendChild(h("h4", { text: a.title }));
    var bodyWrap = h("div");
    c.appendChild(bodyWrap);
    function paint() {
      bodyWrap.textContent = "";
      var text = a.levels ? a.levels[a.level] : a.text;
      if (a.levels) bodyWrap.appendChild(h("p", { class: "ia-note", text: { plain: "Plain-language synthesis of the sources below.", detail: "Summary of what the sources state.", technical: "Technical reading — includes labelled interpretation." }[a.level] }));
      if (text) String(text).split("\n").forEach(function (para) { bodyWrap.appendChild(h("p", { text: para })); });
      if (a.points && a.level !== "plain") bodyWrap.appendChild(h("ul", { class: "ia-points" }, a.points.map(function (p) { return h("li", { text: p }); })));
      if (a.kv) bodyWrap.appendChild(h("dl", { class: "ia-kv" }, [].concat.apply([], a.kv.map(function (p) { return [h("dt", { text: p[0] }), h("dd", { text: p[1] })]; }))));
      if (a.table) bodyWrap.appendChild(table(a.table));
      if (a.node) bodyWrap.appendChild(a.node);
      if (a.evidenceOpen && a.evidence) bodyWrap.appendChild(a.evidence());
    }
    paint();
    if (a.levels) {
      var depth = h("div", { class: "ia-depth", role: "group", "aria-label": "Answer depth and evidence" });
      [["plain", "Explain simply"], ["detail", "More detail"], ["technical", "Technical"]].forEach(function (lv) {
        depth.appendChild(h("button", { type: "button", "aria-pressed": String(a.level === lv[0]), text: lv[1], onclick: function () {
          a.level = lv[0]; Array.prototype.forEach.call(depth.querySelectorAll("[data-lv]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lv") === a.level)); }); paint();
        }, "data-lv": lv[0] }));
      });
      depth.appendChild(h("button", { type: "button", text: "Show evidence", onclick: function () {
        var det = c.querySelector(".ia-sources"); if (det) det.open = true;
        if (a.evidence && !a.evidenceOpen) { a.evidenceOpen = true; paint(); }
        if (det) det.scrollIntoView({ block: "nearest" });
      } }));
      if (a.compare) depth.appendChild(h("button", { type: "button", text: "Compare", onclick: a.compare }));
      c.appendChild(depth);
    }
    if (S.fr && !a.fiction) { c.appendChild(h("p", { class: "ia-note", lang: "fr", text: "Question comprise en français ; réponse en anglais, la langue des sources." })); }
    if (S.followup) { c.appendChild(h("p", { class: "ia-note", text: "Read as a follow-up to your previous question." })); S.followup = false; }
    if (a.caveat) c.appendChild(caveat(a.caveat));
    if (a.choices) {
      var cw = h("div", { class: "ia-choices", role: "group", "aria-label": "Choose an option" });
      a.choices.forEach(function (ch) {
        cw.appendChild(h("button", { type: "button", text: ch.text, onclick: function (e) {
          Array.prototype.forEach.call(cw.querySelectorAll("button"), function (b) { b.disabled = true; });
          e.currentTarget.classList.add("ia-picked"); e.currentTarget.setAttribute("aria-pressed", "true");
          ch.onClick();
        } }));
      });
      c.appendChild(cw);
    }
    var drawer = sourcesDrawer(a.sources, a.openSources);
    if (drawer) c.appendChild(drawer);
    if (rel.length) {
      c.appendChild(h("div", { class: "ia-label", text: "Also relevant" }));
      c.appendChild(h("div", { class: "ia-chips ia-row" }, rel.map(function (d) {
        return h("button", { type: "button", class: "ia-chip", text: d.title, onclick: function () { addUser(d.title); openDoc(d); } });
      })));
    }
    if (a.followups && a.followups.length) {
      c.appendChild(h("div", { class: "ia-label", text: "Next exploration" }));
      c.appendChild(h("div", { class: "ia-chips ia-row" }, a.followups.map(function (f) {
        return typeof f === "string" ? h("button", { type: "button", class: "ia-chip", text: f, onclick: function () { ask(f); } })
          : h("button", { type: "button", class: "ia-chip", text: f.label, onclick: f.onClick });
      })));
    }
    var acts = h("div", { class: "ia-actions" });
    var hit = a.locate ? findOnPage(a.locate) : null;
    if (hit) acts.appendChild(h("button", { type: "button", class: "ia-onpage", text: "Show on this page", onclick: function () {
      var again = findOnPage(a.locate); if (again) showOnPage(again); note(acts, again ? "Highlighted on the page." : "No longer visible on this page.");
    } }));
    acts.appendChild(h("button", { type: "button", text: "Copy with citations", onclick: function () { copyAnswer(a, acts); } }));
    acts.appendChild(h("button", { type: "button", text: "Download .md", onclick: function () { exportAnswer(a); } }));
    acts.appendChild(h("button", { type: "button", "aria-label": "Helpful", text: "Helpful", onclick: function () { note(acts, "Thanks. Feedback stays in this browser tab; nothing is sent."); } }));
    acts.appendChild(h("button", { type: "button", "aria-label": "Not helpful", text: "Not helpful", onclick: function () { note(acts, "Noted locally. Try “More detail”, another mode, or Find."); } }));
    acts.appendChild(h("span", { class: "ia-status", text: S.live && a.liveAnswer ? "Live AI · citations checked against registry" : "Demo mode · registry answer, no AI" }));
    c.appendChild(acts);
    var wrap = h("div", { class: "ia-msg" }, [c]);
    logEl.appendChild(wrap); scroll(wrap);
    return c;
  }
  /* Passage finder: locate an answer's key text in the host page (outside the widget), scroll to it
   * and highlight it briefly. Returns null when the page doesn't contain it. */
  function findOnPage(needles) {
    var root = document.getElementById("main") || document.body;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (n) {
      if (!n.nodeValue || n.nodeValue.trim().length < 2) return NodeFilter.FILTER_REJECT;
      for (var e = n.parentNode; e && e !== root; e = e.parentNode) {
        if (e.id === "iasc-assistant-root" || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.nodeName) || e.hidden || e.getAttribute("aria-hidden") === "true") return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    } });
    // length-preserving fold (case, accents, dashes) so match offsets map back onto the raw text
    function fold(t) { t = String(t).toLowerCase(); if (t.normalize) t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return t.replace(/[–—]/g, "-").replace(/\u00a0/g, " "); }
    function wordAt(t, at, len) {
      var before = at === 0 ? "" : t.charAt(at - 1), after = t.charAt(at + len);
      return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
    }
    var list = (needles || []).map(function (x) { return String(x || "").trim(); }).filter(function (x) { return x.length >= 2; });
    for (var i = 0; i < list.length; i++) {
      var nl = fold(list[i]);
      walker.currentNode = root;
      for (var n = walker.nextNode(); n; n = walker.nextNode()) {
        var t = fold(n.nodeValue), at = t.indexOf(nl);
        while (at > -1 && !wordAt(t, at, nl.length)) at = t.indexOf(nl, at + 1);
        if (at > -1 && t.length === n.nodeValue.length && n.parentNode && n.parentNode.getClientRects().length) return { node: n, at: at, len: nl.length };
      }
    }
    return null;
  }
  function showOnPage(hit) {
    // highlight the whole passage (card, list item, paragraph or table row) that contains the match
    var el = hit.node.parentNode;
    var block = el.closest ? el.closest("li, p, tr, dd, figure, blockquote, .mcard, .kpi, .card") : null;
    if (!block || block.getBoundingClientRect().height > window.innerHeight * 0.8) block = el;
    var details = block.closest && block.closest("details"); if (details) details.open = true;
    block.classList.add("ia-hl-block");
    block.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setTimeout(function () { block.classList.remove("ia-hl-block"); }, 4500);
  }
  function note(where, text) { var old = where.querySelector(".ia-flash"); if (old) old.remove(); where.appendChild(h("span", { class: "ia-status ia-flash", role: "status", text: text })); }

  function plainText(a) {
    var L = [];
    if (a.fiction) L.push(R.simulation.label);
    if (a.title) L.push(a.title, "");
    if (a.levels) L.push(a.levels[a.level]); else if (a.text) L.push(a.text);
    (a.points || []).forEach(function (p) { L.push("- " + p); });
    (a.kv || []).forEach(function (p) { L.push(p[0] + ": " + p[1]); });
    if (a.table) { L.push(""); L.push(a.table.headers.join(" | ")); a.table.rows.forEach(function (r) { L.push(r.join(" | ")); }); }
    if (a.caveat) L.push("", "Caveat: " + a.caveat);
    var ids = uniq(a.sources).filter(src);
    if (ids.length) {
      L.push("", "Sources:");
      ids.forEach(function (i) {
        var s = src(i), u = s.url ? (/^https?:/.test(s.url) ? s.url : location.origin + s.url) : "not publicly available";
        L.push("- " + s.title + " — " + s.issuer + ", " + s.date + " (" + s.version + "). Status: " + s.status + (s.clearance ? ", " + s.clearance : "") + ". " + tierLabel(s.tier) + ". " + u);
      });
    }
    L.push("", "Generated by the " + DISCLOSURE.short + " (" + (S.live && a.liveAnswer ? "live AI" : "registry answer, no AI") + ") on " + fmtDate(new Date()) + ". Not an official IASC communication.");
    return L.join("\n");
  }
  function copyAnswer(a, acts) {
    var t = plainText(a);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { note(acts, "Copied, with citations."); }, function () { note(acts, "Copy blocked by the browser — use Download .md."); });
    else note(acts, "Copy unavailable here — use Download .md.");
  }
  function exportAnswer(a) {
    var blob = new Blob([plainText(a).replace(/^(.+)\n\n/, "# $1\n\n")], { type: "text/markdown;charset=utf-8" });
    var url = URL.createObjectURL(blob), link = h("a", { href: url, download: "iasc-assistant-" + (a.title || "answer").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) + ".md" });
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------------- answer builders ---------------- */
  function indicatorRows(ids) {
    return { headers: ["Indicator", "Value", "Denominator / base", "Period", "Status"], caption: "Indicators with period, denominator and status",
      rows: ids.map(function (i) { var x = byId(R.indicators, i); return [x.title, x.value, x.denominator, x.period, x.status]; }) };
  }
  function topicDiscrepancies(t) {
    var p = byId(R.pillars, t.id); if (p) return p.discrepancies;
    if (t.id === "reset-2min" || t.id === "outcomes") return ["reach-framing"];
    if (t.id === "caveats") return R.discrepancies.map(function (d) { return d.id; });
    return [];
  }
  function answerTopic(t, level) {
    var p = byId(R.pillars, t.id);
    var a = { locate: [t.title].concat(t.keywords.filter(function (k) { return k.length > 6; }).slice(0, 4)), kind: t.context === "overview" ? "Overview · grounded answer" : "Reset · grounded answer", title: t.title,
      levels: { plain: t.plain, detail: t.detail, technical: t.technical }, level: level || "detail",
      points: t.points, caveat: t.caveat, sources: t.sources, followups: t.followups.slice() };
    if (t.table) a.table = t.table;
    if (t.diagram === "structure") a.node = structureDiagram();
    if (t.diagram === "fourds") { a.node = fourDsDiagram(); if (EXPLORER_URL) a.followups.push({ label: "Open the Four Ds Explorer ↗", onClick: function () { location.href = EXPLORER_URL; } }); }
    if (p && p.indicators.length) a.evidence = function () { return table(indicatorRows(p.indicators)); };
    var disc = topicDiscrepancies(t);
    if (disc.length) a.compare = function () { disc.forEach(function (d) { answerDiscrepancy(byId(R.discrepancies, d)); }); };
    else a.compare = function () { setMode("compare"); answerCompareMenu(); };
    if (t.id === "reset-2min" || t.id === "caveats") a.evidence = function () { return table(indicatorRows(["reached", "severity45", "gho", "cbpf", "local"])); };
    card(a);
  }
  function answerIndicator(x) {
    var related = R.discrepancies.filter(function (d) { return d.keywords.some(function (k) { return x.value.indexOf(k) > -1; }); });
    card({ locate: [x.value, x.title].concat((x.aliases || []).filter(function (al) { return al.length > 10; })), kind: "Figure · as reported", title: x.title,
      text: x.value + " — " + x.period + ".", kv: [["Denominator / base", x.denominator], ["Definition", x.definition], ["Type of measure", x.kind], ["Status", x.status], ["Pillar", x.pillar]],
      caveat: x.caveat, sources: x.sources,
      followups: related.map(function (d) { return { label: "Compare: " + d.label, onClick: function () { answerDiscrepancy(d); } }; }).concat(["Outcomes vs implementation — what's the evidence?"]) });
  }
  function answerDiscrepancy(d) {
    card({ locate: [d.label].concat(d.values.map(function (v) { return v.value; })), kind: "Source conflict · preserved, not resolved", title: d.label,
      text: d.explanation,
      table: { headers: ["Source", "Reported value"], caption: "Values reported by each source", rows: d.values.map(function (v) { return [src(v.source).title + " (" + src(v.source).status + ")", v.value]; }) },
      caveat: "Do not " + d.do_not.charAt(0).toLowerCase() + d.do_not.slice(1),
      sources: d.sources, followups: ["Explain the source differences.", "Explain key caveats."] });
  }
  function answerAllDiscrepancies() {
    card({ kind: "Source conflicts · preserved", title: "Where the Stocktake and the presentation differ",
      text: "The Reset page follows the Stocktake, the more detailed document, but keeps each difference visible. Both documents are drafts pending clearance.",
      table: { headers: ["Figure", "What differs"], rows: R.discrepancies.map(function (d) { return [d.label, d.values.map(function (v) { return src(v.source).title.replace("Humanitarian Reset: ", "") + ": " + v.value; }).join(" / ")]; }) },
      caveat: "Differences in period, definition and denominator are the usual cause; the sources do not explain every gap.",
      sources: ["stocktake", "presentation", "rs-notes"],
      followups: R.discrepancies.map(function (d) { return { label: d.label, onClick: function () { answerDiscrepancy(d); } }; }) });
  }
  function answerGlossary(g) {
    card({ locate: [g.def.split(/ — | – |: |; |\.(?:\s|$)/)[0], g.term], kind: "Glossary", title: g.term, text: g.def, sources: g.sources, followups: ["Explore how the IASC works.", "Explain the Humanitarian Reset and its four Ds."] });
  }
  function answerMilestones() {
    var now = today(); S.ref = S.ref && S.ref !== "none" ? S.ref : "milestones";
    card({ kind: "Milestones · status computed for today", title: "Milestones as of " + fmtDate(now),
      text: "Statuses are recalculated from each milestone's due date and the evidence on file — past-due items are never repeated in the future tense.",
      table: { headers: ["Due", "Milestone", "Status today", "Note"], caption: "Milestones with computed status",
        rows: R.milestones.map(function (m) { var st = milestoneStatus(m); return [m.label, m.what, st.label, (st.why ? st.why + " " : "") + m.note]; }) },
      caveat: "No milestone here is confirmed complete by an IASC record. Check with the IASC Secretariat for current status.",
      sources: uniq([].concat.apply([], R.milestones.map(function (m) { return m.sources.concat(m.completed_evidence ? [m.completed_evidence] : []); }))),
      followups: ["What's underway and what's next?", "Outcomes vs implementation — what's the evidence?"] });
  }
  function answerMilestone(m) {
    var st = milestoneStatus(m);
    card({ locate: [m.what, m.what.split(" of the ")[0]], kind: "Milestone · status computed for " + fmtDate(today()), title: m.what,
      kv: [["Due", m.label], ["Status today", st.label], ["Evidence", st.why || "None on file."], ["Note", m.note || "—"]],
      caveat: m.completed_evidence ? "Held according to the evidence cited; agreed actions and follow-up are not verified against an IASC record." : "Not confirmed by any IASC record on file. Check with the IASC Secretariat before stating its status.",
      sources: uniq(m.sources.concat(m.completed_evidence ? [m.completed_evidence] : [])),
      followups: ["Show next milestones.", "What's underway and what's next?"] });
  }
  function noEvidence(q, near) {
    var sug = (near && near.length) ? near.map(function (d) { return { label: "Closest: " + d.title, onClick: function () { openDoc(d); } }; }) : CONTEXT_STARTERS[S.context].slice(0, 4);
    card({ kind: "No evidence found", title: "Not covered by the sources on file",
      text: "I can't find this in the registry of sources behind these pages, so I won't guess. In demo mode I can only answer from that registry.",
      caveat: "Absence here means the sources on file don't cover it — not that the answer is 'no'.",
      followups: sug.concat([{ label: "Search sources (Find)", onClick: function () { setMode("find"); answerFind(q); } }]) });
  }

  /* ---------------- diagrams (accessible HTML, not images) ---------------- */
  function structureDiagram() {
    var st = R.structure;
    function node(n, cls) { return h("div", { class: "ia-node " + (cls || "") }, [h("b", { text: n.name }), h("span", { text: n.note })]); }
    return h("div", { role: "figure", "aria-label": "IASC structure diagram based on the 2025–26 UN Handbook; technical structures are time-bound and reviewed regularly" }, [
      h("ul", { class: "ia-org" }, [
        h("li", null, [node(st.top, "ia-top")]), h("li", { class: "ia-link", "aria-hidden": "true" }),
        h("li", null, [h("span", { class: "ia-sr", text: "Core subsidiary bodies:" }), h("ul", { class: "ia-three" }, st.reporting.map(function (n) { return h("li", null, [node(n)]); }))]),
        h("li", { class: "ia-link", "aria-hidden": "true" }),
        h("li", null, [h("span", { class: "ia-sr", text: "Time-bound technical structures and associated entities:" }), node(st.below_opag)]),
        h("li", { class: "ia-link", "aria-hidden": "true" }),
        h("li", null, [node(st.secretariat, "ia-sec")])
      ]),
      h("p", { class: "ia-note", text: "Functional grouping based on the 2025–26 UN Handbook (information stated as accurate at 1 July 2025), not a formal command or reporting-line chart. Technical structures are time-bound and reviewed regularly." })
    ]);
  }
  function fourDsDiagram() {
    return h("div", { class: "ia-4d", role: "group", "aria-label": "The four Ds — select one for details" }, R.pillars.map(function (p) {
      var first = p.indicators[0] && byId(R.indicators, p.indicators[0]);
      return h("button", { type: "button", onclick: function () { answerTopic(byId(R.topics, p.id)); } }, [
        h("span", { class: "ia-n", text: p.number }), h("b", { text: p.title }), h("span", { text: p.short }),
        h("span", { class: "ia-note", text: first ? " " + first.value + " — " + first.title : " Qualitative only" })
      ]);
    }));
  }

  /* ---------------- modes ---------------- */
  function answerExplore(q) {
    var ql = (q || "").toLowerCase();
    if (/four ?d|pillar|reset|define|deliver|devolve|defend/.test(ql) || (!/structure|iasc|secretariat|opag|edg/.test(ql) && S.context === "reset")) answerTopic(byId(R.topics, "four-ds"));
    else answerTopic(byId(R.topics, "iasc-structure"));
  }
  function answerLearnMenu() {
    var ls = R.lessons.slice().sort(function (a, b) { return (a.context === S.context ? 0 : 1) - (b.context === S.context ? 0 : 1); });
    card({ kind: "Learn", title: "Short lessons with a knowledge check",
      text: "Pick a lesson. Each ends with one question and an explanation, so you can check your understanding rather than memorize.",
      followups: ls.map(function (l) { return { label: l.title + " (" + l.minutes + " min)", onClick: function () { runLesson(l); } }; })
        .concat([{ label: "Browse the glossary", onClick: answerGlossaryList }]) });
  }
  function answerGlossaryList() {
    card({ kind: "Glossary", title: "Terms used on both pages", table: { headers: ["Term", "Meaning"], rows: R.glossary.map(function (g) { return [g.term, g.def]; }) },
      sources: uniq([].concat.apply([], R.glossary.map(function (g) { return g.sources; }))) });
  }
  function runLesson(l) {
    card({ kind: "Lesson", title: l.title, points: l.steps, level: "detail", text: "", sources: l.sources });
    var c = card({ kind: "Knowledge check", title: l.check.q,
      choices: l.check.options.map(function (o) { return { text: o.text, onClick: function () {
        card({ kind: o.correct ? "Correct" : "Not quite", text: o.why, sources: l.sources,
          followups: [{ label: "Another lesson", onClick: answerLearnMenu }] });
      } }; }) });
    return c;
  }
  function answerFind(q) {
    var qt = toks(q || ""), list = R.sources.map(function (s) {
      var hay = toks([s.title, s.issuer, s.note, s.format, s.context].join(" ")), sc = 0, why = [];
      qt.forEach(function (t) { if (t.length > 2 && hay.indexOf(t) > -1) { sc += 2; if (why.length < 3) why.push(t); } });
      if (s.context === S.context) sc += 1;
      return { s: s, score: sc, why: why };
    }).filter(function (x) { return !qt.length || x.score > 1; });
    if (!list.length) list = R.sources.filter(function (s) { return s.kind !== "page"; }).map(function (s) { return { s: s, score: 0, why: [] }; });
    list.sort(function (a, b) { return a.s.tier - b.s.tier || b.score - a.score; });
    list = list.slice(0, 10);
    card({ kind: "Find · ranked sources", title: qt.length ? "Sources matching “" + q + "”" : "Sources on file",
      text: "Ranked by evidence tier (official first), then by relevance to your words and the current page.",
      table: { headers: ["Source", "Tier", "Status", "Why it's listed"], caption: "Ranked sources",
        rows: list.map(function (x) { return [x.s.title, String(x.s.tier), x.s.status + (x.s.clearance ? " — " + x.s.clearance : ""), x.why.length ? "Matches: " + x.why.join(", ") : (x.s.context === S.context ? "Source for this page" : "Related page")]; }) },
      caveat: "Tier 3 entries are sections of the independent pages; prefer Tier 1–2 originals where they are public.",
      sources: list.map(function (x) { return x.s.id; }), openSources: true });
  }
  function answerCompareMenu() {
    card({ kind: "Compare", title: "What would you like to compare?",
      text: "Comparisons keep each figure's source, period, definition and denominator separate.",
      followups: R.discrepancies.map(function (d) { return { label: d.label, onClick: function () { answerDiscrepancy(d); } }; })
        .concat([{ label: "The four pillars side by side", onClick: answerPillarCompare }, { label: "Members vs standing invitees", onClick: function () { answerTopic(byId(R.topics, "iasc-community")); } }]) });
  }
  function answerPillarCompare() {
    card({ kind: "Compare · pillars", title: "The four Ds side by side",
      table: { headers: ["Pillar", "Headline", "Indicators on file", "Main caveat"], rows: R.pillars.map(function (p) { return [p.number + " " + p.title, p.headline, p.indicators.length ? String(p.indicators.length) : "None (qualitative)", p.caveat]; }) },
      caveat: "Indicators measure different things across pillars (process, outputs, reach, perception). Do not rank pillars by these numbers.",
      sources: ["stocktake", "rs-define", "rs-deliver", "rs-devolve", "rs-defend"],
      followups: EXPLORER_URL ? [{ label: "Open the Four Ds Explorer ↗", onClick: function () { location.href = EXPLORER_URL; } }] : [] });
  }
  function answerCompare(q) {
    var ql = q.toLowerCase();
    if (/pillar|four ?d/.test(ql)) return answerPillarCompare();
    if (/member|invitee/.test(ql)) return answerTopic(byId(R.topics, "iasc-community"));
    var r = route(q);
    if (r.type === "discrepancy") return answerDiscrepancy(r.data);
    var qt = toks(ql), best = null, bs = 0;
    R.discrepancies.forEach(function (d) { var s = scoreDisc(ql, qt, d); if (s > bs) { bs = s; best = d; } });
    if (best && bs >= 2) return answerDiscrepancy(best);
    answerCompareMenu();
  }
  function answerBrief(q) {
    var ql = (q || "").toLowerCase(), r = route(q);
    var label = "Not a cleared official communication — study notes generated from the registry, for learning.";
    if (/timeline|milestone/.test(ql)) return answerMilestones();
    if (/faq/.test(ql)) {
      var ts = R.topics.filter(function (t) { return t.context === S.context; }).slice(0, 6);
      return card({ kind: "Brief · FAQ", title: (S.context === "overview" ? "IASC" : "Humanitarian Reset") + " — FAQ",
        text: ts.map(function (t) { return "Q: " + t.title + "\nA: " + t.plain; }).join("\n"), caveat: label,
        sources: uniq([].concat.apply([], ts.map(function (t) { return t.sources; }))) });
    }
    var t = r.type === "topic" ? r.data : byId(R.topics, S.context === "overview" ? "iasc-what" : "reset-2min");
    var p = byId(R.pillars, t.id);
    card({ kind: "Brief · study note", title: "Study note: " + t.title,
      text: "Summary: " + t.plain + "\nKey source statements: " + t.detail + (t.caveat ? "\nInterpretation and limits: " + t.caveat : ""),
      points: t.points, level: "detail",
      table: p && p.indicators.length ? indicatorRows(p.indicators) : null,
      caveat: label, sources: t.sources, followups: ["Brief: FAQ", "Brief: timeline"] });
  }

  /* Simulation: branching, evolving information, reasoning feedback, rubric debrief. */
  function startSim() {
    var sim = R.simulation;
    S.sim = { path: [], signals: {} };
    card({ kind: sim.label, fiction: true, title: sim.title, text: sim.setting + "\n" + sim.role_limits,
      points: sim.objectives.map(function (o) { return "Objective: " + o; }), level: "detail",
      caveat: "Fictional learning scenario — not operational guidance. Real situations go to approved procedures, accountable leadership and qualified personnel." });
    simStep(byId(sim.steps, sim.start));
  }
  function simStep(step) {
    var prev = S.sim.path.length ? S.sim.path[S.sim.path.length - 1].choice : null;
    var extra = step.context_by_previous && prev ? "\nBecause of your last choice: " + step.context_by_previous[prev] : "";
    card({ kind: R.simulation.label, fiction: true, title: step.title, text: step.prompt + extra + "\nWhat you don't know: " + step.uncertainty,
      choices: step.choices.map(function (ch) { return { text: ch.text, onClick: function () {
        S.sim.path.push({ step: step.id, choice: ch.id, text: ch.text });
        for (var k in ch.signals) S.sim.signals[k] = (S.sim.signals[k] || 0) + ch.signals[k];
        card({ kind: "Reasoning feedback", fiction: true, text: ch.feedback,
          followups: ch.next === "end" ? [{ label: "See the debrief", onClick: simDebrief }] : [{ label: "Continue the scenario", onClick: function () { simStep(byId(R.simulation.steps, ch.next)); } }] });
      } }; }) });
  }
  function simDebrief() {
    var sig = S.sim.signals;
    function read(v) { return v == null ? "Not tested by your path" : v >= 2 ? "Strongly considered" : v >= 0 ? "Partly considered — trade-offs visible" : "Under-weighted in your choices"; }
    card({ kind: "Debrief", fiction: true, title: "Debrief: your reasoning, not a score",
      text: "There was no single correct path. Each option traded speed, accuracy, inclusion and principle differently. The rubric reflects which considerations your choices emphasized.",
      table: { headers: ["Dimension", "Your path", "Reflect"], rows: R.simulation.rubric.map(function (r) {
        return [r.label, r.id === "reasoning" ? "Self-assessed" : read(sig[r.id]), r.question]; }) },
      points: S.sim.path.map(function (p, i) { return "Step " + (i + 1) + ": " + p.text; }), level: "detail",
      caveat: "FICTIONAL LEARNING SCENARIO — NOT OPERATIONAL GUIDANCE. Nothing here describes real procedures or authorities.",
      followups: [{ label: "Replay the scenario", onClick: startSim }, "Deliver — what does it show and not prove?", "What are the humanitarian principles?"] });
  }

  /* ---------------- starters & dispatch ---------------- */
  function starter(text) {
    var t = text.toLowerCase();
    if (/five minutes/.test(t)) { if (S.mode === "learn") return runLesson(byId(R.lessons, "l-iasc")), true; return answerTopic(byId(R.topics, "iasc-what")), true; }
    if (/^explore how the iasc works/.test(t)) return answerTopic(byId(R.topics, "iasc-structure")), true;
    if (/reset and its four ds|explain the four ds/.test(t)) return answerTopic(byId(R.topics, "four-ds")), true;
    if (/stocktake figures and caveats/.test(t)) {
      card({ kind: "Reset · figures with caveats", title: "Headline stocktake figures",
        text: "Each figure keeps its period, base and status. All are from draft documents pending clearance.",
        table: indicatorRows(["reached", "severe41", "severity45", "gho", "cbpf", "clusters", "transition", "local"]),
        caveat: "Severity 55% and GHO $15.9bn (46%) follow the IASC Secretariat update of 10 Dec 2026 (draft: 62%, $14.49bn); $4.53bn (2 Oct) vs ~$4.49bn (end Sept); local share 55% or 20% depending on the US award. Reach and allocations are not outcomes.",
        sources: ["stocktake", "presentation", "rs-key", "rs-notes"], followups: ["Explain the source differences.", "Outcomes vs implementation — what's the evidence?", "Compare 100M vs 66M vs 41M."] });
      return true;
    }
    if (/fictional coordination scenario/.test(t)) { setMode("simulate"); startSim(); return true; }
    if (/find an official document/.test(t)) { setMode("find"); answerFind(""); return true; }
    if (/^brief: faq/.test(t)) { answerBrief("faq"); return true; }
    if (/^brief: timeline|show next milestones/.test(t)) { answerMilestones(); return true; }
    if (/source differences/.test(t)) { answerAllDiscrepancies(); return true; }
    return false;
  }
  function answerLocal(q) {
    if (starter(q)) return;
    if (S.mode === "simulate") return startSim();
    if (S.mode === "learn") { var g = glossaryHit(q.toLowerCase()); return g ? answerGlossary(g) : answerLearnMenu(); }
    if (S.mode === "explore") return answerExplore(q);
    if (S.mode === "find") return answerFind(q);
    if (S.mode === "compare") return answerCompare(q);
    if (S.mode === "brief") return answerBrief(q);
    S.fr = isFrench(q);
    var qq = S.fr ? frToEn(q) : q;
    var r = route(qq);
    // follow-ups: "and in 2025?", "why?", "sources?", "what about Devolve?" build on the previous question
    // A follow-up is a short question that leans on the previous one ("and Devolve?", "why two numbers?").
    // Full, self-contained questions are never merged, and an unrelated question is never rescued by context.
    var nw = qq.trim().split(/\s+/).length;
    var leans = /^(and|but|so|also|what about|how about|why|sources?|source for|evidence|more|in 20\d\d|for 20\d\d|is that|is it|does that|was it|and in)\b/i.test(qq.trim());
    if (S.lastQ && leans && nw <= 6) {
      // "and Devolve?" names its own subject: answer it directly. "why two numbers?" doesn't: borrow context.
      var namesSubject = r.type !== "none" && !/^(why|sources?|source for|evidence|more|is that|is it|does that|was it)\b/i.test(qq.trim());
      if (!namesSubject) {
        var r2 = route(S.lastQ + " " + qq);
        if (r2.type !== "none") { r = r2; S.followup = true; }
      }
    }
    if (r.type !== "none") S.lastQ = (S.followup ? S.lastQ + " " : "") + qq;
    S.ref = r.ref || "none";
    S.related = (r.related || []).filter(function (d) { return d.ref !== r.ref; });
    if (r.type === "topic") return answerTopic(r.data);
    if (r.type === "discrepancy") return answerDiscrepancy(r.data);
    if (r.type === "discrepancies") return answerAllDiscrepancies();
    if (r.type === "indicator") return answerIndicator(r.data);
    if (r.type === "glossary") return answerGlossary(r.data);
    if (r.type === "milestones") return answerMilestones();
    if (r.type === "milestone") return answerMilestone(r.data);
    S.related = [];
    noEvidence(q, r.near);
  }

  /* Optional live backend: only when registry.backend.enabled. Unknown citation ids are dropped. */
  function answerLive(q) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 25000);
    return fetch(R.backend.endpoint, { method: "POST", credentials: "omit", headers: { "content-type": "application/json" }, signal: ctrl && ctrl.signal,
      body: JSON.stringify({ query: q, mode: S.mode, context: S.context, history: (S.history || []).slice(-6) }) })
      .then(function (r) {
        clearTimeout(timer);
        if (r.status === 429) throw { rate: true };
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (j) {
        var ids = uniq(j.citations).filter(src), dropped = (j.citations || []).length - ids.length;
        if (j.no_evidence) return noEvidence(q);
        S.history = (S.history || []).concat([{ role: "user", content: q }, { role: "assistant", content: String(j.answer || "").slice(0, 1200) }]).slice(-6);
        card({ kind: "Live AI answer · " + S.context, liveAnswer: true, text: String(j.answer || ""),
          caveat: [j.caveat, dropped > 0 ? dropped + " citation(s) not in the registry were removed." : null, !ids.length ? "No registry source supports this answer — treat it as Tier 4 (unsupported)." : null].filter(Boolean).join(" ") || null,
          sources: ids, followups: CONTEXT_STARTERS[S.context].slice(0, 3) });
      });
  }

  function rateLimited() {
    var now = Date.now();
    S.sent = S.sent.filter(function (t) { return now - t < RATE_MS; });
    if (S.sent.length >= (S.live ? 10 : 30)) return true;
    S.sent.push(now); return false;
  }
  function ask(text) {
    text = String(text || "").trim().slice(0, MAX_INPUT);
    if (!text || S.busy) return;
    addUser(text);
    if (rateLimited()) { card({ kind: "Slow down", text: "That's a lot of questions in a minute. Please wait a moment and try again.", caveat: null }); return; }
    if (/\b\d{6,}\b|@[a-z0-9-]+\.[a-z]{2,}|\+\d{7,}/i.test(text)) {
      card({ kind: "Privacy", text: "Your message looks like it may contain an ID number, email or phone number. Please don't enter personal or sensitive data. In demo mode nothing leaves your browser, but avoid it regardless.", caveat: null });
    }
    S.busy = true; sendBtn.disabled = true;
    var loading = h("div", { class: "ia-loading", role: "status", text: S.live ? "Checking sources and asking the live service…" : "Searching the source registry…" });
    logEl.appendChild(loading); scroll(loading);
    var done = function () { loading.remove(); S.busy = false; sendBtn.disabled = false; };
    if (S.live && S.mode === "ask" && !starter_isLocal(text)) {
      answerLive(text).then(done, function (err) {
        done();
        if (err && err.rate) card({ kind: "Rate limited", text: "The live service is busy. Here is the registry answer instead.", caveat: null });
        else card({ kind: "Live service unavailable", text: navigator.onLine === false ? "You appear to be offline. Showing the registry answer instead." : "The live service didn't respond. Showing the registry answer instead.", caveat: null });
        try { answerLocal(text); } catch (e) { retrievalFailed(e); }
      });
      return;
    }
    setTimeout(function () { done(); try { answerLocal(text); } catch (e) { retrievalFailed(e); } }, 180);
  }
  function starter_isLocal(t) { return CORE_STARTERS.indexOf(t) > -1 || /^brief: |show next milestones|source differences/i.test(t); }
  function retrievalFailed(e) {
    if (window.console) console.error("IASC assistant retrieval error", e);
    card({ kind: "Something went wrong", text: "The answer could not be assembled from the registry. Try rephrasing, another mode, or Restart.", caveat: null });
  }

  /* ---------------- chrome ---------------- */
  function setMode(id) {
    S.mode = id;
    Array.prototype.forEach.call(panelEl.querySelectorAll(".ia-modes button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === id)); });
    modeHintEl.textContent = byId(MODES, id).hint;
    inputEl.placeholder = { ask: "Ask about the IASC or the Reset…", explore: "e.g. “structure” or “four Ds”", learn: "Type a term, or press Send for lessons", simulate: "Press Send to start the scenario", find: "Search sources, e.g. “membership”", compare: "e.g. “62 vs 55” or “pillars”", brief: "e.g. “Devolve”, “FAQ”, “timeline”" }[id];
  }
  function setContext(ctx, announce) {
    var changed = ctx !== S.context;
    S.context = ctx;
    Array.prototype.forEach.call(panelEl.querySelectorAll(".ia-seg button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-ctx") === ctx)); });
    subEl.textContent = ctx === "overview" ? "Grounding: IASC Overview — who, community, functions, principles, structure, Secretariat."
      : "Grounding: Humanitarian Reset — Define, Deliver, Devolve, Defend, progress, caveats, documents, next phase.";
    if (changed && announce) {
      addDivider("Context switched to " + (ctx === "overview" ? "IASC Overview" : "Humanitarian Reset") + ". Conversation kept.");
      card({ kind: "Suggested for this context", text: ctx === "overview" ? "Questions grounded in the Overview page:" : "Questions grounded in the Reset page:", followups: CONTEXT_STARTERS[ctx] });
    }
  }
  var lastFocus = null;
  function openPanel() {
    lastFocus = document.activeElement;
    panelEl.hidden = false; launcherEl.hidden = true;
    panelEl.classList.add("ia-entering");
    requestAnimationFrame(function () { panelEl.classList.remove("ia-entering"); });
    document.addEventListener("keydown", onKey, true);
    setTimeout(function () { inputEl.focus(); }, 30);
  }
  function closePanel() {
    panelEl.hidden = true; launcherEl.hidden = false;
    document.removeEventListener("keydown", onKey, true);
    (launcherEl || lastFocus).focus();
  }
  function onKey(e) { if (e.key === "Escape" && !panelEl.hidden) { e.preventDefault(); closePanel(); } }
  function restart() { logEl.textContent = ""; S.sim = null; S.history = []; S.lastQ = null; welcome(); inputEl.focus(); }
  function resetAll() { setMode("ask"); setContext(PAGE_CONTEXT, false); restart(); }

  function welcome() {
    var w = h("section", { class: "ia-welcome", "aria-label": "Welcome" }, [
      h("h3", { text: "Understand humanitarian coordination." }),
      h("p", { text: "Explore the IASC, understand the Humanitarian Reset, navigate evidence and learn through guided conversations." }),
      h("p", { class: "ia-disclose", text: DISCLOSURE.line + (S.live ? "Answers come from a live AI service constrained to the sources on file; check every citation." : "Demo mode: answers are assembled from a registry of the sources behind these pages. No AI model is connected.") }),
      h("div", { class: "ia-label", text: "Start here" }),
      h("div", { class: "ia-chips" }, CORE_STARTERS.map(function (s) { return h("button", { type: "button", class: "ia-chip", text: s, onclick: function () { ask(s); } }); })),
      h("div", { class: "ia-label", text: S.context === "overview" ? "About the IASC (this page)" : "About the Reset (this page)" }),
      h("div", { class: "ia-chips ia-row" }, CONTEXT_STARTERS[S.context].map(function (s) { return h("button", { type: "button", class: "ia-chip", text: s, onclick: function () { ask(s); } }); }))
    ]);
    logEl.appendChild(w);
  }

  function build() {
    var root = document.getElementById("iasc-assistant-root");
    var titleId = "ia-title-" + Math.random().toString(36).slice(2, 7);
    var closeBtn = h("button", { type: "button", class: "ia-iconbtn", "aria-label": "Close assistant", text: "✕", onclick: closePanel });
    var brand = h("div", { class: "ia-brand" }, [
      h("img", { src: BASE + "media/IASC_Logo_Blue.png", width: "172", height: "34", alt: "Inter-Agency Standing Committee (IASC)" }),
      h("div", { class: "ia-tools" }, [
        h("button", { type: "button", class: "ia-iconbtn", "aria-label": "Toggle wide view", text: "⤢", onclick: function () { panelEl.classList.toggle("ia-wide"); } }),
        closeBtn])
    ]);
    subEl = h("p", { class: "ia-sub" });
    var head = h("div", { class: "ia-head" }, [
      h("h2", { id: titleId, text: "Humanitarian Reset & Coordination Intelligence Assistant" }), subEl,
      h("div", { class: "ia-seg", role: "group", "aria-label": "Grounding context" }, [
        h("button", { type: "button", "data-ctx": "overview", "aria-pressed": "false", text: "IASC Overview", onclick: function () { setContext("overview", true); } }),
        h("button", { type: "button", "data-ctx": "reset", "aria-pressed": "false", text: "Humanitarian Reset", onclick: function () { setContext("reset", true); } })
      ])
    ]);
    var modes = h("div", { class: "ia-modes", role: "group", "aria-label": "Mode" }, MODES.map(function (m) {
      return h("button", { type: "button", "data-mode": m.id, "aria-pressed": String(m.id === "ask"), text: m.label, onclick: function () { setMode(m.id); inputEl.focus(); } });
    }));
    modeHintEl = h("p", { class: "ia-modehint", "aria-live": "polite" });
    logEl = h("div", { class: "ia-log", role: "log", "aria-live": "polite", "aria-relevant": "additions", "aria-label": "Conversation", tabindex: "0" });
    inputEl = h("textarea", { rows: "1", maxlength: String(MAX_INPUT), "aria-label": "Your question", autocomplete: "off" });
    sendBtn = h("button", { type: "submit", class: "ia-send", text: "Send" });
    var form = h("form", { class: "ia-form", onsubmit: function (e) { e.preventDefault(); var v = inputEl.value.trim(); if (!v && S.mode !== "ask") v = { explore: S.context === "overview" ? "structure" : "four Ds", learn: "lessons", simulate: "Start a fictional coordination scenario.", find: "", compare: "menu", brief: "" }[S.mode] || ""; if (S.mode === "find" && !v) { addUser("Show all sources"); answerFind(""); inputEl.value = ""; return; } if (S.mode === "brief" && !v) v = "study note"; inputEl.value = ""; ask(v); } }, [inputEl, sendBtn]);
    inputEl.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit")); } });
    inputEl.addEventListener("input", function () { inputEl.style.height = "auto"; inputEl.style.height = Math.min(inputEl.scrollHeight, 130) + "px"; });
    liveBadge = h("span", { class: "ia-badge" + (S.live ? " ia-live" : ""), text: S.live ? "Live AI · sources checked" : "Demo mode · no AI connected" });
    var input = h("div", { class: "ia-input" }, [
      h("p", { class: "ia-privacy", text: "Don't enter names, beneficiary or case details, exact sensitive locations or confidential information. " + (S.live ? "Questions are sent to a third-party AI service to answer; this site stores nothing." : "Nothing is stored or sent.") + " Not for real-world decisions — use approved procedures." }),
      form,
      h("div", { class: "ia-foot" }, [liveBadge, h("span", null, [
        h("button", { type: "button", class: "ia-linkbtn", text: "Restart", onclick: restart }), " · ",
        h("button", { type: "button", class: "ia-linkbtn", text: "Reset settings", onclick: resetAll })])])
    ]);
    panelEl = h("div", { class: "ia-panel", role: "dialog", "aria-modal": "false", "aria-labelledby": titleId, hidden: true }, [brand, head, modes, modeHintEl, logEl, input]);
    launcherEl = h("button", { type: "button", class: "ia-launcher", "aria-haspopup": "dialog", onclick: openPanel }, [
      h("span", { class: "ia-dot", "aria-hidden": "true" }), h("span", { class: "ia-long", text: "Ask about the IASC & the Reset" }), h("span", { class: "ia-short", "aria-hidden": "true", text: "Ask" })]);
    root.appendChild(launcherEl); root.appendChild(panelEl);
    setContext(S.context, false);
    setMode("ask");
    welcome();
    if (/[?&]assistant=open\b/.test(location.search)) openPanel();
  }
  function unavailable(err) {
    var root = document.getElementById("iasc-assistant-root");
    var offline = navigator.onLine === false;
    root.appendChild(h("button", { type: "button", class: "ia-launcher", disabled: true, title: offline ? "You appear to be offline." : "The source registry could not be loaded.", text: offline ? "Assistant offline" : "Assistant unavailable" }));
    if (window.console) console.warn("IASC assistant: source registry unavailable (" + (err && err.message) + "). Launcher disabled rather than faking an answer.");
  }
  function init() {
    var root = document.getElementById("iasc-assistant-root");
    if (!root) { root = h("div", { id: "iasc-assistant-root" }); document.body.appendChild(root); }
    fetch(CFG.registry, { credentials: "omit", cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        if (!j || j.schema_version !== 2 || !j.sources) throw new Error("unexpected registry schema");
        S.reg = R = j;
        if (CFG.backend) { R.backend = R.backend || {}; R.backend.endpoint = CFG.backend; }
        S.live = CFG.live === false ? false : !!(R.backend && R.backend.endpoint && (CFG.live === true || R.backend.enabled));
        build();
      })
      .catch(unavailable);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
