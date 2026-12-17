#!/usr/bin/env python3
"""Add every new orbital launch to the universe explorer, once a day, with no upkeep (data/launches.json).

Source: Launch Library 2 by The Space Devs, https://thespacedevs.com/llapi ("The whole database is open to everyone,
for free"; 15 requests an hour without a key, and this uses at most 4 a day).
The page's own launch list (milestones from Wikipedia) and its yearly counts (Jonathan McDowell's GCAT) end on
15 Nov 2026, so this file starts the day after and keeps growing. Launches already saved are kept; a failed
download changes nothing. Run by .github/workflows/launches.yml.
"""
import calendar, json, os, re, sys, time, urllib.request, urllib.parse

API = 'https://ll.thespacedevs.com/2.3.0/launches/previous/'
START = '2026-11-16T00:00:00Z'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'data/launches.json'
DONE = {'Success': 's', 'Failure': 'f', 'Partial Failure': 'p'}

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'universe-explorer daily launch list (GitHub Actions)', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=90) as r: return json.load(r)

def dest(orbit):
    a = ((orbit or {}).get('abbrev') or '').lower(); n = ((orbit or {}).get('name') or '').lower()
    s = a + ' ' + n
    if 'sub' in a or 'suborbital' in n: return None
    if 'tli' in s or 'lunar' in s or 'moon' in s or 'selen' in s: return 'moon'
    if re.search(r'\bl1\b', s): return 'l1'
    if re.search(r'\bl2\b', s): return 'l2'
    for k in ('mars', 'venus', 'mercury', 'jupiter', 'saturn'):
        if k in s: return k
    if 'helio' in s or 'escape' in s: return 'helio'
    return 'earth'

def first_url(*lists):
    for L in lists:
        for u in L or []:
            url = u.get('url') if isinstance(u, dict) else u
            if isinstance(url, str) and url.startswith('https://'): return url
    return ''

def row(x):
    st = (x.get('status') or {}).get('abbrev') or (x.get('status') or {}).get('name')
    o = DONE.get(st)
    if not o: return None
    m = x.get('mission') or {}
    d = dest(m.get('orbit'))
    if not d: return None
    pad = x.get('pad') or {}
    try: lat = float(pad.get('latitude')); lon = float(pad.get('longitude'))
    except (TypeError, ValueError): return None
    rk = ((x.get('rocket') or {}).get('configuration') or {})
    desc = re.sub(r'\s+', ' ', (m.get('description') or '').strip())
    if len(desc) > 240: desc = desc[:240].rsplit(' ', 1)[0] + '…'
    loc = (pad.get('location') or {}).get('name') or ''
    return {'id': 'll2-' + str(x.get('id')), 't': x.get('net'), 'name': x.get('name') or m.get('name') or 'Launch',
            'ag': (x.get('launch_service_provider') or {}).get('name') or '', 'dest': d, 'o': o, 'desc': desc,
            'rocket': rk.get('full_name') or rk.get('name') or '', 'pad': (pad.get('name') or '') + (', ' + loc if loc else ''),
            'lat': round(lat, 4), 'lon': round(lon, 4),
            'info': first_url(x.get('info_urls'), x.get('infoURLs'), m.get('info_urls')),
            'video': first_url(x.get('vid_urls'), x.get('vidURLs'), m.get('vid_urls')),
            'wiki': pad.get('wiki_url') if isinstance(pad.get('wiki_url'), str) and pad.get('wiki_url', '').startswith('https://') else ''}

def main():
    try: doc = json.load(open(OUT))
    except Exception: doc = {'v': 1, 'src': 'https://thespacedevs.com/llapi', 'from': START, 'l': []}
    have = {r['id']: r for r in doc.get('l', [])}
    since = START
    if have: since = max(r['t'] for r in have.values())   # ask only for what came after the newest one saved
    since = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(calendar.timegm(time.strptime(since[:19], '%Y-%m-%dT%H:%M:%S')) - 3 * 86400))  # a little overlap, for late status changes
    url = API + '?' + urllib.parse.urlencode({'net__gte': since, 'ordering': 'net', 'limit': 100, 'mode': 'detailed'})
    got = 0
    for page in range(4):
        try: j = get(url)
        except Exception as e:
            print('Launch Library 2 could not be reached:', e, '- the saved list is kept as it was.'); break
        for x in j.get('results', []):
            r = row(x)
            if r: have[r['id']] = r; got += 1
        url = j.get('next')
        if not url: break
        time.sleep(3)
    L = sorted(have.values(), key=lambda r: r['t'])
    doc['l'] = L
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    with open(OUT + '.tmp', 'w') as f: json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(OUT + '.tmp', OUT)
    print('launches read', got, 'saved', len(L))

if __name__ == '__main__':
    main()
