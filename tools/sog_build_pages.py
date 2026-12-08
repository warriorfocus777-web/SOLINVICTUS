#!/usr/bin/env python3
"""Build the S.O.G page set from sog/index.html.

sog/index.html is the single source. This script rewrites its <head> metadata
(between <!-- meta:start --> and <!-- meta:end -->) and writes a copy for each
part, so every part has its own address, title, share card and structured data:

  /sog/            hub
  /sog/part-1/     The State's Gun
  /sog/part-2/     Order Without the State
  /sog/part-3/     Authority and the Ballot
  /sog/canon/      Intellectual architecture

Run it after every edit to sog/index.html:   python3 tools/sog_build_pages.py
Edit only sog/index.html; the copies are overwritten.
"""
import json, os, re, html
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sog')
BASE = 'https://solinvictus.app/sog/'
UPDATED = '2026-12-08'
PUBLISHED = '2026-12-04'
SERIES = 'S.O.G · Shadows of Governance'
PUBLISHER = {"@type": "Organization", "name": "Sol Invictus", "url": "https://solinvictus.app/"}

PAGES = {
    'hub': dict(path='', title='S.O.G · Shadows of Governance',
        desc='A crash course on Haiti in three parts: who holds the force, and who answers for it? With an intellectual canon and a sourced register of twenty-one actors.',
        card='share-card.jpg', alt='S.O.G: Who holds the force, and who answers for it? A crash course on Haiti in three parts.'),
    'part-1': dict(path='part-1/', title='The State’s Gun · S.O.G Part I', head='The State’s Gun',
        desc='Who holds force in Haiti, and under what authority? Five forces on the ground in 2026; only one runs under a published mandate.',
        card='share-part-1.jpg', alt='S.O.G Part I, The State’s Gun: who holds force in Haiti, and under what authority?'),
    'part-2': dict(path='part-2/', title='Order Without the State · S.O.G Part II', head='Order Without the State',
        desc='Who governs the street when the state’s force answers to no one? Armed groups now govern territory, and unaccountable strikes from the air add a second hazard.',
        card='share-part-2.jpg', alt='S.O.G Part II, Order Without the State: who governs the street when the state’s force answers to no one?'),
    'part-3': dict(path='part-3/', title='Authority and the Ballot · S.O.G Part III', head='Authority and the Ballot',
        desc='Who can reach the ballot while force stays deniable? No national vote since 2016; the force meant to secure the next one is mandated to leave first.',
        card='share-part-3.jpg', alt='S.O.G Part III, Authority and the Ballot: who can reach the ballot while force stays deniable?'),
    'canon': dict(path='canon/', title='Intellectual architecture · S.O.G', head='The intellectual architecture of S.O.G',
        desc='Fifteen thinkers in five domains, the framework of rhizomatic sovereignty, and a sourced register of twenty-one actors in Haiti, 1915 to the present.',
        card='share-canon.jpg', alt='S.O.G: the intellectual architecture, fifteen thinkers in five domains.'),
}

def ld(key, p):
    url = BASE + p['path']
    img = BASE + 'img/' + p['card']
    series = {"@type": "CreativeWorkSeries", "name": SERIES, "url": BASE}
    if key == 'hub':
        return {"@context": "https://schema.org", "@type": "CreativeWorkSeries", "name": SERIES, "url": url,
                "description": p['desc'], "inLanguage": "en", "image": img, "publisher": PUBLISHER,
                "datePublished": PUBLISHED, "dateModified": UPDATED,
                "hasPart": [{"@type": "Article", "headline": PAGES[k]['head'], "url": BASE + PAGES[k]['path']} for k in ('part-1', 'part-2', 'part-3')]}
    return {"@context": "https://schema.org", "@type": "Article" if key.startswith('part') else "WebPage",
            "headline": p['head'], "description": p['desc'], "url": url, "mainEntityOfPage": url, "image": img,
            "inLanguage": "en", "datePublished": PUBLISHED, "dateModified": UPDATED,
            "isPartOf": series, "publisher": PUBLISHER}

def meta(key):
    p = PAGES[key]; e = lambda x: html.escape(x, quote=True)
    url = BASE + p['path']; img = BASE + 'img/' + p['card']
    rows = [
        f'<title>{e(p["title"])}</title>',
        f'<meta name="description" content="{e(p["desc"])}">',
        f'<link rel="canonical" href="{url}">',
        '<meta name="theme-color" content="#000000">',
        '<link rel="icon" type="image/png" href="/assets/sun/sun-64.png">',
        '<link rel="apple-touch-icon" href="/assets/sun/sun-180.png">',
        '<meta property="og:site_name" content="Sol Invictus">',
        f'<meta property="og:type" content="{"article" if key.startswith("part") else "website"}">',
        f'<meta property="og:title" content="{e(p["title"])}">',
        f'<meta property="og:description" content="{e(p["desc"])}">',
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{img}">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{e(p["alt"])}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{e(p["title"])}">',
        f'<meta name="twitter:description" content="{e(p["desc"])}">',
        f'<meta name="twitter:image" content="{img}">',
        '<script type="application/ld+json">' + json.dumps(ld(key, p), ensure_ascii=False).replace('</', '<\\/') + '</script>',
    ]
    return '<!-- meta:start -->\n' + '\n'.join(rows) + '\n<!-- meta:end -->'

def main():
    src_path = os.path.join(ROOT, 'index.html')
    src = open(src_path, encoding='utf-8').read()
    pat = re.compile(r'<!-- meta:start -->.*?<!-- meta:end -->', re.S)
    assert len(pat.findall(src)) == 1, 'meta markers missing in sog/index.html'
    for key, p in PAGES.items():
        out = pat.sub(lambda m: meta(key), src)
        dest = os.path.join(ROOT, p['path'], 'index.html')
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if key != 'hub':
            out = out.replace('<html lang="en">', '<html lang="en">\n<!-- Generated by tools/sog_build_pages.py from sog/index.html. Do not edit this copy. -->', 1)
        open(dest, 'w', encoding='utf-8').write(out)
        print('wrote', os.path.relpath(dest, os.path.join(ROOT, '..')))

if __name__ == '__main__':
    main()
