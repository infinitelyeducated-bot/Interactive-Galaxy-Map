#!/usr/bin/env python3
"""Keep a same-site copy of the satellite orbit sets (TLEs) the universe explorer draws, in data/sats/.

The page still asks CelesTrak itself first. This copy is its next choice, so satellite positions stay fresh when
CelesTrak is busy or unreachable, without anyone updating the page by hand.
Source: CelesTrak (Dr. T.S. Kelso), https://celestrak.org/NORAD/elements/ , from the U.S. Space Force's
space-track.org data. If CelesTrak refuses this runner, the public GitHub mirror satvisorcom/satvisor-data is used.
Fail safe: a group is only replaced when the new download parses and has at least 70% as many satellites as the
copy already saved; otherwise the last good copy stays. Run by .github/workflows/sats.yml once a day.
"""
import json, os, sys, time, urllib.request

GROUPS = ['stations', 'active', 'fengyun-1c-debris', 'cosmos-2251-debris', 'iridium-33-debris', 'cosmos-1408-debris']   # same list as SAT_GROUPS in the page
SRC = [('CelesTrak', 'https://celestrak.org/NORAD/elements/gp.php?GROUP={g}&FORMAT=tle'),
       ('GitHub mirror of CelesTrak (satvisorcom/satvisor-data)', 'https://raw.githubusercontent.com/satvisorcom/satvisor-data/HEAD/celestrak/tle/{g}.tle')]
OUT = sys.argv[1] if len(sys.argv) > 1 else 'data/sats'

def count(txt):
    L = txt.splitlines(); n = 0
    for i in range(len(L) - 1):
        if L[i].startswith('1 ') and L[i + 1].startswith('2 ') and len(L[i]) >= 68 and len(L[i + 1]) >= 68: n += 1
    return n

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'universe-explorer daily TLE copy (GitHub Actions)'})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read().decode('utf-8', 'replace')

def main():
    os.makedirs(OUT, exist_ok=True)
    meta_p = os.path.join(OUT, 'meta.json')
    try: meta = json.load(open(meta_p))
    except Exception: meta = {}
    changed = 0
    for g in GROUPS:
        p = os.path.join(OUT, g + '.tle')
        old = 0
        try: old = count(open(p).read())
        except Exception: pass
        for name, base in SRC:
            try: txt = get(base.format(g=g))
            except Exception as e: print(g, name, 'failed:', e); continue
            n = count(txt)
            if n < 1 or n < old * 0.7: print(g, name, 'only', n, 'satellites (last good copy has', old, '), not used'); continue
            with open(p + '.tmp', 'w') as f: f.write(txt.replace('\r\n', '\n'))
            os.replace(p + '.tmp', p)
            meta[g] = {'source': name, 'satellites': n, 'day': time.strftime('%Y-%m-%d', time.gmtime())}
            changed += 1; print(g, name, n); break
        time.sleep(2)
    with open(meta_p, 'w') as f: json.dump(meta, f, indent=1, sort_keys=True)
    print('groups refreshed', changed, 'of', len(GROUPS))

if __name__ == '__main__':
    main()
