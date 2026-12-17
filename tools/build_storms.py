#!/usr/bin/env python3
"""Trim NOAA's IBTrACS storm records into small files the universe explorer loads (wx/storms/).

Source: International Best Track Archive for Climate Stewardship (IBTrACS) v04r01, NOAA NCEI.
  https://www.ncei.noaa.gov/products/international-best-track-archive
  Knapp et al. 2010, https://doi.org/10.1175/2009BAMS2755.1 ; Gahtan et al. 2024, https://doi.org/10.25921/82ty-9e16
Run by .github/workflows/storms.yml three times a week. Usage: build_storms.py [csv path or URL] [out folder]

Output, so the page only downloads the decade it needs:
  wx/storms/index.json  {"v":2,"src":URL,"upd":file date,"n":storms,"s":[[sid,name,basin,t0,t1,peak,decade],...]}
  wx/storms/d1980.json  {"s":[[sid,name,basin,t0,peak,flat points...],...]}  (storms that start in 1980-1989)
  t0 and t1 = hours since 1970-01-01 UTC of the first and last point.
  t0 = hours since 1970-01-01 UTC of the first point. Each point is 6 numbers, the first five as deltas from the
  previous point: hours, lat*10, lon*10 (deltas wrap at the date line), then wind in knots (0 unknown),
  pressure minus 900 hPa (0 unknown), radius of maximum wind in nautical miles (0 unknown).
"""
import csv, io, json, sys, urllib.request, datetime, gzip

URL = 'https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.ALL.list.v04r01.csv'

def num(s):
    s = (s or '').strip()
    if not s: return None
    try: return float(s)
    except ValueError: return None

def rows(src):
    if src.startswith('http'):
        req = urllib.request.Request(src, headers={'User-Agent': 'universe-explorer storm path builder'})
        f = urllib.request.urlopen(req, timeout=600)
        return io.TextIOWrapper(f, encoding='utf-8', errors='replace'), f.headers.get('Last-Modified', '')
    op = gzip.open if src.endswith('.gz') else open
    return op(src, 'rt', encoding='utf-8', errors='replace'), ''

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else URL
    out = sys.argv[2] if len(sys.argv) > 2 else 'wx/storms'
    fh, lastmod = rows(src)
    rd = csv.reader(fh)
    head = [h.strip() for h in next(rd)]
    ix = {h: i for i, h in enumerate(head)}
    def g(r, k):
        i = ix.get(k); return r[i] if i is not None and i < len(r) else ''
    storms = {}; order = []
    for r in rd:
        if not r or len(r) < 5: continue
        sid = g(r, 'SID').strip()
        if not sid or sid == 'SID' or not sid[:4].isdigit(): continue   # skips the units row
        if g(r, 'TRACK_TYPE').strip().lower() not in ('main', ''): continue
        t = g(r, 'ISO_TIME').strip()
        try: dt = datetime.datetime.strptime(t[:16], '%Y-%m-%d %H:%M').replace(tzinfo=datetime.timezone.utc)
        except ValueError: continue
        if dt.minute != 0 or dt.hour % 6 != 0: continue                  # keep the 6-hourly fixes
        lat = num(g(r, 'USA_LAT')) if num(g(r, 'USA_LAT')) is not None else num(g(r, 'LAT'))
        lon = num(g(r, 'USA_LON')) if num(g(r, 'USA_LON')) is not None else num(g(r, 'LON'))
        if lat is None or lon is None: continue
        w = num(g(r, 'USA_WIND'))
        if w is None: w = num(g(r, 'WMO_WIND'))
        p = num(g(r, 'USA_PRES'))
        if p is None: p = num(g(r, 'WMO_PRES'))
        rmw = num(g(r, 'USA_RMW'))
        h = int(dt.timestamp() // 3600)
        if sid not in storms:
            name = g(r, 'NAME').strip().title()
            if name in ('Not_Named', 'Unnamed', ''): name = ''
            storms[sid] = {'n': name, 'b': g(r, 'BASIN').strip() or 'NA', 'p': []}; order.append(sid)
        lon = ((lon + 180) % 360) - 180
        storms[sid]['p'].append((h, round(lat * 10), round(lon * 10), int(round(w or 0)), int(round(p - 900)) if p else 0, int(round(rmw or 0))))
    S = []
    for sid in order:
        s = storms[sid]; pts = sorted(set(s['p']))
        if len(pts) < 2: continue
        flat = []; ph, pla, plo = pts[0][0], 0, 0
        for i, (h, la, lo, w, pr, rm) in enumerate(pts):
            dlo = lo - plo if i else lo
            if i: dlo = ((dlo + 1800) % 3600) - 1800
            flat += [h - ph if i else 0, la - pla if i else la, dlo, w, pr, rm]
            ph, pla, plo = h, la, lo
        S.append([sid, s['n'], s['b'], pts[0][0], max(p[3] for p in pts)] + flat)
    # fail safe: a cut-off or broken download must never replace good files
    import os
    old_n = 0
    try: old_n = json.load(open(os.path.join(out, 'index.json')))['n']
    except Exception: pass
    if len(S) < 1000 or len(S) < old_n * 0.95:
        sys.exit('Only %d storms read (last good copy has %d), so the files were left as they were.' % (len(S), old_n))
    os.makedirs(out, exist_ok=True)
    dec = {}; idx = []
    for x in S:
        d = datetime.datetime.fromtimestamp(x[3] * 3600, datetime.timezone.utc).year // 10 * 10
        pts = x[5:]; t1 = x[3] + sum(pts[0::6])
        idx.append([x[0], x[1], x[2], x[3], t1, x[4], d]); dec.setdefault(d, []).append(x)
    tmp = {}
    for d, rows_ in dec.items(): tmp['d%d.json' % d] = {'s': rows_}
    tmp['index.json'] = {'v': 2, 'src': URL, 'upd': lastmod, 'n': len(S), 's': idx}   # no build time, so an unchanged source makes no commit
    total = 0
    for name, doc in tmp.items():
        txt = json.dumps(doc, separators=(',', ':')); total += len(txt)
        with open(os.path.join(out, name + '.tmp'), 'w') as f: f.write(txt)
    for name in tmp: os.replace(os.path.join(out, name + '.tmp'), os.path.join(out, name))
    print('storms', len(S), 'points', sum((len(x) - 5) // 6 for x in S), 'files', len(tmp), 'bytes', total)

if __name__ == '__main__':
    main()
