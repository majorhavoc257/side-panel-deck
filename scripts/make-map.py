"""Regenerates src/ui/map-data.js, the world the flight map draws without the internet.
Usage: python3 scripts/make-map.py <folder with the source files>
Sources, all public domain: Natural Earth (ne_*.geojson saved as .json) and OurAirports (airports.csv, runways.csv).
Needs shapely."""
import csv, json, math, os, sys
from shapely.geometry import shape, box, MultiPolygon, Polygon
from shapely.ops import unary_union
from shapely import make_valid

src, out = sys.argv[1], os.path.join(os.path.dirname(__file__), '../src/ui/map-data.js')
TILE = 10
A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_'

def load(name): return [f for f in json.load(open(f'{src}/{name}.json'))['features'] if f['geometry']]
def num(n, buf):  # signed, five bits a character
    n = (~(n << 1)) if n < 0 else n << 1
    while n >= 32: buf.append(A[32 | (n & 31)]); n >>= 5
    buf.append(A[n])
def pack(points, scale):
    buf, px, py = [], 0, 0
    last = None
    for x, y in points:
        q = (round(x * scale), round(y * scale))
        if q == last: continue
        last = q
        num(q[0] - px, buf); num(q[1] - py, buf); px, py = q
    return ''.join(buf)
def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for x in getattr(g, 'geoms', []) for p in polys(x)]
def lines(g):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    return [p for x in getattr(g, 'geoms', []) for p in lines(x)]
def tiles(shapes, tolerance, scale, area, kind):
    grid = {}
    for s in shapes:
        s = s.simplify(tolerance)
        if kind == 'area': s = make_valid(s)
        x0, y0, x1, y1 = s.bounds
        for tx in range(math.floor(x0 / TILE), math.floor(min(x1, 179.999) / TILE) + 1):
            for ty in range(math.floor(y0 / TILE), math.floor(min(y1, 89.999) / TILE) + 1):
                cut = s.intersection(box(tx * TILE, ty * TILE, (tx + 1) * TILE, (ty + 1) * TILE))
                parts = [p.exterior.coords for p in polys(cut) if p.area > area] + [r.coords for p in polys(cut) for r in p.interiors if Polygon(r).area > area] if kind == 'area' else [l.coords for l in lines(cut)]
                if parts: grid.setdefault(f'{tx},{ty}', []).extend(pack(p, scale) for p in parts)
    return grid

fine, rough = 500, 50
land = [make_valid(shape(f['geometry'])) for f in load('ne_10m_land')]
data = {
    'land': tiles([p for g in land for p in polys(g)], 0.004, fine, 0.00004, 'area'),
    'lakes': tiles([p for f in load('ne_10m_lakes') if f['properties'].get('scalerank', 9) <= 6 for p in polys(make_valid(shape(f['geometry'])))], 0.005, fine, 0.0004, 'area'),
    'borders': tiles([l for f in load('ne_50m_admin_0_boundary_lines_land') for l in lines(shape(f['geometry']))], 0.01, fine, 0, 'line'),
    'states': tiles([l for f in load('ne_50m_admin_1_states_provinces_lines') for l in lines(shape(f['geometry']))], 0.01, fine, 0, 'line'),
    'far': [pack(p.exterior.coords, rough) for f in load('ne_50m_land') for p in polys(shape(f['geometry']).simplify(0.05)) if p.area > 0.05],
    'farLakes': [pack(p.exterior.coords, rough) for f in load('ne_50m_lakes') if f['properties'].get('scalerank', 9) <= 1 for p in polys(shape(f['geometry']).simplify(0.05)) if p.area > 0.3],
}
runways = {}
for r in csv.DictReader(open(f'{src}/runways.csv', encoding='utf8')):
    try:
        if r['closed'] == '1': continue
        ends = [float(r[k]) for k in ('le_latitude_deg', 'le_longitude_deg', 'he_latitude_deg', 'he_longitude_deg')]
        runways.setdefault(r['airport_ref'], []).append([r['le_ident'], r['he_ident'], *[round(v, 4) for v in ends]])
    except ValueError: pass
airports = []
for a in csv.DictReader(open(f'{src}/airports.csv', encoding='utf8')):
    code = a['icao_code'] or a['gps_code'] or a['ident']
    if len(code) != 4 or a['type'] not in ('large_airport', 'medium_airport', 'small_airport'): continue
    if a['type'] == 'small_airport' and (a['id'] not in runways or not code.isalpha()): continue
    size = {'large_airport': 0, 'medium_airport': 1, 'small_airport': 2}[a['type']]
    lat, lon = round(float(a['latitude_deg']), 4), round(float(a['longitude_deg']), 4)
    ends = [[l, h, *[round((v - o) * 1e4) for v, o in zip(e, (lat, lon, lat, lon))]] for l, h, *e in runways.get(a['id'], [])] if size < 2 else []
    airports.append([code, a['iata_code'], a['name'].replace(' International Airport', ' Intl').replace(' Airport', ''), a['municipality'], lat, lon, size, round(float(a['elevation_ft'] or 0)), ends])
airports.sort(key=lambda a: (a[6], a[0]))
data['airports'] = airports
cities = [f['properties'] for f in load('ne_10m_populated_places_simple')]
data['cities'] = [[c['name'], round(c['latitude'], 2), round(c['longitude'], 2), c['scalerank']] for c in sorted(cities, key=lambda c: c['scalerank']) if c['scalerank'] <= 7]
with open(out, 'w', encoding='utf8') as f:
    f.write('// Made by scripts/make-map.py from Natural Earth and OurAirports, both public domain.\nwindow.MAP_DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
print({k: len(json.dumps(v, separators=(',', ':'))) // 1024 for k, v in data.items()}, len(airports), len(data['cities']))
