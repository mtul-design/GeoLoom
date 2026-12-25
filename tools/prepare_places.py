"""Build app/data/places.json from GeoNames dumps (allCountries + alternateNamesV2).

Run from repo root:
    python tools/prepare_places.py [--source DIR]

If the dumps are missing in --source (default tools/), they are downloaded there.
Output includes populated places, water bodies, relief, islands and natural areas;
titles prefer Russian names from alternateNamesV2 (isolanguage=ru), falling back
to the local GeoNames name. GeoNames data is CC BY 4.0.
"""
import argparse, collections, json, re, sys, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'app'
TOOLS = ROOT / 'tools'
GEONAMES = 'https://download.geonames.org/export/dump/'
FILES = {'all': 'allCountries', 'alt': 'alternateNamesV2'}
CITY_CODES = {'PPLC', 'PPLA', 'PPLA2', 'PPLA3', 'PPLA4', 'PPLA5', 'PPLG', 'PPL', 'PPLX', 'PPLL', 'PPLF', 'PPLS', 'PPLW', 'PPLR', 'STLMT'}
ADMIN_CODES = {'PPLC', 'PPLA', 'PPLA2', 'PPLA3', 'PPLG'}


def source_lines(source, kind):
    stem = FILES[kind]
    txt = source / (stem + '.txt')
    if txt.exists():
        return open(txt, encoding='utf-8')
    zpath = source / (stem + '.zip')
    if not zpath.exists():
        source.mkdir(parents=True, exist_ok=True)
        print('Downloading', stem + '.zip', file=sys.stderr)
        urllib.request.urlretrieve(GEONAMES + stem + '.zip', zpath)
    z = zipfile.ZipFile(zpath)
    member = next(n for n in z.namelist() if n.lower().endswith('.txt') and 'language' not in n.lower())
    return z.open(member)


def is_cyr(s):
    return bool(re.search(r'[А-Яа-яЁё]', s))


def select_city(a):
    code, pop = a[7], int(a[14] or 0)
    if code not in CITY_CODES:
        return None
    if pop >= 5000 or code in ADMIN_CODES:
        if pop >= 1000000 or (code == 'PPLC' and pop >= 500000):
            rank = 0
        elif pop >= 300000 or code == 'PPLC':
            rank = 1
        elif pop >= 100000 or (code == 'PPLA' and pop >= 50000):
            rank = 2
        elif pop >= 50000 or (code == 'PPLA' and pop >= 10000):
            rank = 3
        elif pop >= 20000 or code in ('PPLA', 'PPLA2'):
            rank = 4
        elif pop >= 10000 or code == 'PPLA2':
            rank = 5
        elif pop >= 5000:
            rank = 6
        elif code == 'PPLA3':
            rank = 7
        else:
            rank = 8
        return 'city', rank
    return None


def select_natural(a):
    code, alt = a[7], a[3]
    ac = len(alt.split(',')) if alt else 0
    el = int(a[15]) if a[15] else None
    dem = int(a[16]) if a[16] else None
    elev = el if el is not None else (dem if dem is not None else 0)

    if code in ('SEA', 'OCN'):
        return 'water', 0
    if code == 'GULF':
        return 'water', 1
    if code == 'BAY' and ac >= 5:
        return 'water', 3 if ac >= 6 else 4
    if code == 'FJD' and ac >= 5:
        return 'water', 5
    if code == 'LGN' and ac >= 4:
        return 'water', 5
    if code == 'GLCR' and ac >= 3:
        return 'water', 6
    if code == 'LK' and ac >= 5:
        return 'water', 3 if ac >= 7 else 4 if ac == 6 else 5
    if code == 'RSV' and ac >= 5:
        return 'water', 5 if ac >= 6 else 6
    if code in ('LKI', 'LKS') and ac >= 5:
        return 'water', 6
    if code == 'STM' and ac >= 7:
        return 'water', 4 if ac >= 8 else 5

    if code == 'MTS' and ac >= 4:
        return 'relief', 2 if ac >= 5 else 3
    if code == 'MT' and ((elev >= 4000 and ac >= 5) or (ac >= 7 and elev >= 2500)):
        return 'relief', 3 if elev >= 4000 else 4
    if code == 'PK' and (elev >= 3000 or ac >= 5):
        return 'relief', 3 if elev >= 4000 else 4 if elev >= 3000 else 5
    if code == 'VLC' and ac >= 4:
        return 'relief', 5
    if code == 'HLL' and ac >= 7:
        return 'relief', 6
    if code == 'ISL' and ac >= 7:
        return 'relief', 4 if ac >= 8 else 5
    if code == 'ISLS' and ac >= 5:
        return 'relief', 5
    if code == 'CAPE' and ac >= 6:
        return 'relief', 6
    if code == 'PEN' and ac >= 5:
        return 'relief', 6
    if code == 'RDGE' and ac >= 6:
        return 'relief', 5
    if code == 'VAL' and ac >= 7:
        return 'relief', 6
    if code == 'PLN' and ac >= 6:
        return 'relief', 6
    if code == 'DPR' and ac >= 6:
        return 'relief', 6
    if code == 'DSRT':
        return 'relief', 1

    if code == 'RGN':
        return 'land', 1
    if code == 'PRK' and ac >= 5:
        return 'land', 6
    if code == 'RESN' and ac >= 4:
        return 'land', 7
    if code == 'FRST' and ac >= 5:
        return 'land', 6
    return None


def load_selected(source):
    rows = []
    with source_lines(source, 'all') as f:
        for raw in f:
            a = raw.rstrip('\n').split('\t')
            if len(a) < 17:
                continue
            cls = a[6]
            if cls == 'P':
                hit = select_city(a)
            elif cls in ('H', 'T', 'L', 'V'):
                hit = select_natural(a)
            else:
                hit = None
            if not hit:
                continue
            try:
                lat, lon = round(float(a[4]), 5), round(float(a[5]), 5)
            except ValueError:
                continue
            kind, rank = hit
            rows.append({'id': a[0], 'name': a[1], 'ascii': a[2], 'lat': lat, 'lon': lon,
                         'kind': kind, 'rank': rank, 'pop': int(a[14] or 0) if kind == 'city' else 0})
    return rows


def load_russian(source, ids):
    ru = {}
    with source_lines(source, 'alt') as f:
        for raw in f:
            a = raw.rstrip('\n').split('\t')
            if len(a) < 8 or a[2] != 'ru' or a[1] not in ids:
                continue
            name = ' '.join(a[3].split())
            if not name:
                continue
            score = (a[4] != '1', a[7] == '1', a[6] == '1', a[5] != '1', '(' in name, len(name), name)
            if a[1] not in ru or score < ru[a[1]][0]:
                ru[a[1]] = (score, name)
    return {k: v[1] for k, v in ru.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--source', default=str(TOOLS))
    ap.add_argument('--out', default=str(APP / 'data' / 'places.json'))
    args = ap.parse_args()
    source = Path(args.source)
    rows = load_selected(source)
    ru = load_russian(source, {r['id'] for r in rows})
    features = []
    for r in rows:
        title = ru.get(r['id']) or ' '.join((r['name'] or r['ascii']).split())
        if not title:
            continue
        props = {'title': title, 'rank': r['rank'], 'kind': r['kind']}
        if r['kind'] == 'city' and r['pop']:
            props['pop'] = r['pop']
        features.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [r['lon'], r['lat']]},
                         'properties': props})
    features.sort(key=lambda f: (f['properties']['rank'], -f['properties'].get('pop', 0), f['properties']['title']))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({'type': 'FeatureCollection', 'features': features}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    counts = collections.Counter(f['properties']['kind'] for f in features)
    ru_count = sum(1 for r in rows if r['id'] in ru)
    print('features', len(features), dict(counts), 'russian', ru_count, 'bytes', out.stat().st_size)


if __name__ == '__main__':
    main()
