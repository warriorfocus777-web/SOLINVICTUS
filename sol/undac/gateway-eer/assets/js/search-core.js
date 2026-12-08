/*
 * RB/ERS Knowledge Gateway — search core (Level 1: structured search).
 *
 * Runs unchanged in the browser (attaches to window.GatewaySearch) and in Node (module.exports),
 * so the exact same ranking and filtering logic is covered by the automated tests.
 *
 * Operates ONLY on the public search index produced by the build. It has no knowledge of,
 * and no code path to, internal content.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GatewaySearch = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Filter groups exposed in the UI, in display order. Values combine OR within a group, AND across groups. */
  var FILTER_GROUPS = ['capability', 'type', 'status', 'authority', 'language', 'topic'];
  var SORTS = ['relevance', 'title', 'newest'];

  function fold(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  function tokenize(s) {
    return fold(s)
      .split(/[^a-z0-9㐀-鿿]+/)
      .filter(function (t) { return t.length > 0; });
  }

  /** Prepare documents once: pre-fold searchable fields. */
  function prepare(docs) {
    return docs.map(function (d) {
      return {
        doc: d,
        f: {
          title: fold(d.title),
          titleTokens: tokenize(d.title),
          keywords: fold((d.keywords || []).join(' | ')),
          issuer: fold(d.issuer),
          edition: fold(d.edition),
          description: fold(d.description),
          id: fold(d.id),
          caps: fold((d.capability || []).join(' '))
        }
      };
    });
  }

  function startsAnyToken(tokens, term) {
    for (var i = 0; i < tokens.length; i++) if (tokens[i].indexOf(term) === 0) return true;
    return false;
  }

  /**
   * Score one prepared doc against query terms. All terms must match somewhere (AND).
   * Returns 0 if any term is unmatched.
   */
  function scoreDoc(p, terms, phrase) {
    var total = 0;
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      var s = 0;
      if (p.f.title.indexOf(t) !== -1) s += startsAnyToken(p.f.titleTokens, t) ? 10 : 5;
      if (p.f.caps.indexOf(t) !== -1) s += 6;
      if (p.f.keywords.indexOf(t) !== -1) s += 4;
      if (p.f.issuer.indexOf(t) !== -1) s += 2;
      if (p.f.edition.indexOf(t) !== -1) s += 2;
      if (p.f.description.indexOf(t) !== -1) s += 1;
      if (p.f.id.indexOf(t) !== -1) s += 1;
      if (s === 0) return 0;
      total += s;
    }
    if (phrase && terms.length > 1 && p.f.title.indexOf(phrase) !== -1) total += 15;
    return total;
  }

  function docValues(doc, group) {
    switch (group) {
      case 'capability': return doc.capability || [];
      case 'type': return [doc.type];
      case 'status': return [doc.status];
      case 'authority': return [doc.authority];
      case 'language': return doc.language || [];
      case 'topic': return doc.topics || [];
      default: return [];
    }
  }

  function matchesGroup(doc, group, selected) {
    if (!selected || selected.length === 0) return true;
    var vals = docValues(doc, group);
    for (var i = 0; i < selected.length; i++) if (vals.indexOf(selected[i]) !== -1) return true;
    return false;
  }

  function matchesFilters(doc, filters, exceptGroup) {
    for (var i = 0; i < FILTER_GROUPS.length; i++) {
      var g = FILTER_GROUPS[i];
      if (g === exceptGroup) continue;
      if (!matchesGroup(doc, g, filters[g])) return false;
    }
    return true;
  }

  function compareTitle(a, b) { return a.doc.title.localeCompare(b.doc.title, 'en', { sensitivity: 'base' }); }
  function dateKey(d) { return d.date ? String(d.date) : ''; }

  /**
   * Run a search.
   * @param {Array} prepared  output of prepare()
   * @param {Object} state    { q: string, filters: {group: [values]}, sort: 'relevance'|'title'|'newest' }
   * @returns {{results: Array, total: number, facets: Object}}
   */
  function search(prepared, state) {
    state = state || {};
    var filters = normaliseFilters(state.filters);
    var q = String(state.q || '').trim();
    var terms = tokenize(q);
    var phrase = terms.join(' ');

    // 1. Query match (independent of filters) — reused for facet counts.
    var matched = [];
    for (var i = 0; i < prepared.length; i++) {
      var p = prepared[i];
      var s = terms.length ? scoreDoc(p, terms, phrase) : 1;
      if (s > 0) matched.push({ p: p, score: s });
    }

    // 2. Apply filters.
    var results = matched.filter(function (m) { return matchesFilters(m.p.doc, filters, null); });

    // 3. Sort.
    var sort = SORTS.indexOf(state.sort) !== -1 ? state.sort : 'relevance';
    results.sort(function (a, b) {
      if (sort === 'title') return compareTitle(a.p, b.p);
      if (sort === 'newest') {
        var da = dateKey(a.p.doc), db = dateKey(b.p.doc);
        if (da !== db) return da < db ? 1 : -1;
        return compareTitle(a.p, b.p);
      }
      if (terms.length && b.score !== a.score) return b.score - a.score;
      if (!terms.length && a.p.doc.featured !== b.p.doc.featured) return a.p.doc.featured ? -1 : 1;
      return compareTitle(a.p, b.p);
    });

    // 4. Disjunctive facet counts: for each group, count over query matches filtered by all OTHER groups.
    var facets = {};
    FILTER_GROUPS.forEach(function (g) {
      var counts = {};
      matched.forEach(function (m) {
        if (!matchesFilters(m.p.doc, filters, g)) return;
        docValues(m.p.doc, g).forEach(function (v) { counts[v] = (counts[v] || 0) + 1; });
      });
      facets[g] = counts;
    });

    return {
      results: results.map(function (m) { return m.p.doc; }),
      total: results.length,
      facets: facets
    };
  }

  function normaliseFilters(f) {
    var out = {};
    FILTER_GROUPS.forEach(function (g) {
      var v = f && f[g];
      out[g] = Array.isArray(v) ? v.filter(Boolean) : v ? [v] : [];
    });
    return out;
  }

  /** Serialise state to a URL query string (site mode). */
  function stateToQuery(state) {
    var parts = [];
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    var filters = normaliseFilters(state.filters);
    FILTER_GROUPS.forEach(function (g) {
      filters[g].forEach(function (v) { parts.push(g + '=' + encodeURIComponent(v)); });
    });
    if (state.sort && state.sort !== 'relevance') parts.push('sort=' + encodeURIComponent(state.sort));
    return parts.join('&');
  }

  /** Parse a query string into state. Unknown keys are ignored. */
  function queryToState(qs) {
    var state = { q: '', filters: {}, sort: 'relevance' };
    String(qs || '').replace(/^\?/, '').split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = decodeURIComponent(i === -1 ? pair : pair.slice(0, i));
      var v = decodeURIComponent((i === -1 ? '' : pair.slice(i + 1)).replace(/\+/g, ' '));
      if (k === 'q') state.q = v;
      else if (k === 'sort') state.sort = SORTS.indexOf(v) !== -1 ? v : 'relevance';
      else if (FILTER_GROUPS.indexOf(k) !== -1 && v) {
        (state.filters[k] = state.filters[k] || []).push(v);
      }
    });
    return state;
  }

  return {
    FILTER_GROUPS: FILTER_GROUPS,
    SORTS: SORTS,
    fold: fold,
    tokenize: tokenize,
    prepare: prepare,
    search: search,
    stateToQuery: stateToQuery,
    queryToState: queryToState
  };
});
