#!/usr/bin/env python3
"""Build js/geo.js: the map's zones, coastlines, lakes and rivers.

Source: Natural Earth 1:10m (public domain), https://www.naturalearthdata.com
Usage:  python3 tools/build_geo.py <folder with the ne_10m_*.geojson files>

overlays.json holds two traced maps (simplified): the 1947 UN partition plan,
after the public-domain Wikimedia Commons map "Palaestina 1947.svg", and Areas A
and B of the 1995 Oslo II accord, after the UN OCHA map "Oslo Agreement".

The region is cut into small zones. Modern borders come from Natural Earth;
the inner cuts (Judea / Samaria, Shephelah, Sharon ...) are drawn by hand
below and are only approximate. Every border is stored once, as a line that
knows the zone on each side, so any group of zones can be merged exactly.
"""
import json, math, sys
from collections import defaultdict
import shapely
from shapely.geometry import shape, box, LineString, Polygon, Point, MultiLineString
from shapely.ops import unary_union, polygonize, linemerge, split

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else "js/geo.js"

def load(n):
    return json.load(open(f"{SRC}/{n}.geojson"))["features"]
def poly(pts):                       # hand-drawn shapes are [lat, lon]
    return Polygon([(x, y) for y, x in pts])

dis = {f["properties"]["BRK_NAME"]: shape(f["geometry"]) for f in load("ne_10m_admin_0_disputed_areas")}
cty = {f["properties"]["ADMIN"]: shape(f["geometry"]).buffer(0) for f in load("ne_10m_admin_0_countries")}
adm = defaultdict(dict)
for f in load("ne_10m_admin_1_states_provinces"):
    p = f["properties"]
    if p["admin"] in ("Lebanon", "Jordan", "Syria"):
        adm[p["admin"]][p["iso_3166_2"]] = shape(f["geometry"]).buffer(0)

Z = {}                               # zone id -> polygon, first claim wins
taken = Polygon()
def put(name, g):
    global taken
    g = g.buffer(0).difference(taken).buffer(0)
    Z[name] = unary_union([Z[name], g]) if name in Z else g
    taken = unary_union([taken, g])

# ---------------------------------------------------------------- Israel / Palestine
isr = dis["Israel"].buffer(0)
wb = unary_union([dis["West Bank"], dis["No Man's Land (Fort Latrun)"]]).buffer(0.0004).buffer(-0.0004)
gaza = dis["Gaza"].buffer(0)
put("jlem_e", unary_union([dis["East Jerusalem"], dis["No Man's Land (Jerusalem)"], dis["Mount Scopus"]]).buffer(0.0006).buffer(-0.0006))
put("golan", unary_union([dis["Golan Heights"], dis["Shebaa Farms"]]).buffer(0.0004).buffer(-0.0004))

# Gaza: the part held by the Israeli army since the 2025 Yellow Line. Schematic:
# a strip along the land border, wide enough to cover GAZA_SHARE of the area.
GAZA_SHARE = 0.62
land_border = gaza.exterior.intersection(unary_union([isr, cty["Egypt"]]).buffer(0.004))
def strip(g, line, share):
    lo, hi = 0.0, 0.3
    for _ in range(40):
        m = (lo + hi) / 2
        if g.intersection(line.buffer(m)).area < share: lo = m
        else: hi = m
    return g.intersection(line.buffer(hi))
put("gaza_e", strip(gaza, land_border, gaza.area * GAZA_SHARE))
put("gaza_w", gaza)

def curve(pts, n=3):                 # round the corners of a hand-drawn line
    for _ in range(n):
        q = [pts[0]]
        for (a, b), (c, d) in zip(pts, pts[1:]):
            q += [(.75*a+.25*c, .75*b+.25*d), (.25*a+.75*c, .25*b+.75*d)]
        pts = q + [pts[-1]]
    return pts
def south_of(*pts): return poly(curve(list(pts)) + [(28, pts[-1][1]), (28, pts[0][1])])
def north_of(*pts): return poly(curve(list(pts)) + [(34, pts[-1][1]), (34, pts[0][1])])
def west_of(*pts):  return poly(curve(list(pts)) + [(pts[-1][0], 33.8), (pts[0][0], 33.8)])

samaria = north_of((31.97,34.7),(31.965,35.02),(31.90,35.17),(31.945,35.27),(31.90,35.38),(31.95,35.48),(31.94,35.8))
hebron  = south_of((31.66,34.7),(31.62,34.98),(31.585,35.08),(31.57,35.16),(31.47,35.24),(31.45,35.33),(31.38,35.42),(31.38,35.7))
put("samaria", wb.intersection(samaria))
put("idumea_h", wb.intersection(hebron))
put("judea", wb)

put("jlem_w", isr.intersection(poly([[31.815,35.150],[31.822,35.20],[31.815,35.235],[31.78,35.24],[31.735,35.235],[31.728,35.19],[31.737,35.150],[31.755,35.128],[31.79,35.128]])))
put("corridor", isr.intersection(poly([(31.60,35.02)] + curve([(31.66,34.97),(31.74,34.99),(31.81,34.975),(31.865,34.99)]) + [(31.865,35.3),(31.60,35.3)])))
put("negev_s", isr.intersection(south_of((31.06,34.0),(31.08,34.32),(31.00,34.55),(31.06,34.78),(31.09,34.98),(31.01,35.12),(31.06,35.25),(31.02,35.7))))
put("negev_n", isr.intersection(unary_union([south_of((31.34,34.0),(31.33,34.38),(31.40,34.50),(31.36,34.62),(31.41,34.76),(31.38,34.90),(31.41,35.1),(31.41,35.7)), box(35.25, 31.3, 35.7, 31.6)])))
put("ascalon", isr.intersection(west_of((31.25,34.60),(31.45,34.66),(31.55,34.72),(31.68,34.71),(31.78,34.77),(31.85,34.76))))
put("shephelah", isr.intersection(south_of((31.85,34.5),(31.86,34.78),(31.90,34.87),(31.875,34.95),(31.93,35.1))))
put("jaffa", isr.intersection(south_of((32.105,34.4),(32.10,34.80),(32.12,34.87),(32.10,34.94),(32.14,35.0),(32.14,35.2))))
put("sharon", isr.intersection(poly([(32.0,34.3),(32.655,34.3)] + curve([(32.655,34.96),(32.62,35.02),(32.56,35.04),(32.545,35.13),(32.50,35.17),(32.50,35.25)]) + [(32.0,35.25)])))
put("acre", isr.intersection(poly([(32.5,34.3),(32.5,34.97)] + curve([(32.64,34.99),(32.68,35.05),(32.76,35.10),(32.80,35.17),(32.90,35.16),(32.98,35.21),(33.15,35.19)]) + [(33.3,35.19),(33.3,34.3)])))
put("jezreel", isr.intersection(south_of((32.70,34.9),(32.735,35.09),(32.69,35.20),(32.675,35.30),(32.63,35.38),(32.68,35.48),(32.645,35.58),(32.645,35.8))))
put("galilee", isr)

# ---------------------------------------------------------------- Egypt / Sinai
eg = cty["Egypt"]
canal = [(32.31,31.6),(32.31,31.27),(32.31,30.95),(32.30,30.60),(32.345,30.40),(32.45,30.28),(32.56,30.10),(32.565,29.94),(32.60,29.60),(32.85,29.0),(33.30,28.3),(33.95,27.6),(34.5,27.0)]
sinai = eg.intersection(Polygon(canal + [(36,27.0),(36,31.6)]))
put("sinai_w", sinai.intersection(Polygon([(32,31.8),(33.80,31.8),(33.80,31.13),(34.25,27.70),(34.25,27),(31.9,27)])))
put("sinai_e", sinai)
put("egypt", eg)

# ---------------------------------------------------------------- Lebanon
L = cty["Lebanon"]; La = adm["Lebanon"]
south = L.exterior.intersection(unary_union([isr, Z["golan"]]).buffer(0.004))
KM2 = 1 / 10290.0                    # one square km in square degrees near 33.2 N
put("leb_belt",  strip(L, south, 600 * KM2))
put("leb_belt2", strip(L, south, 1050 * KM2))
put("bekaa", L.intersection(La["LB-BI"].buffer(0.002)))
put("leb_nc", L.intersection(unary_union([La["LB-AS"].buffer(0.01), box(35, 33.95, 37, 35)])))
put("leb_sc", L)

# ---------------------------------------------------------------- Syria
S = cty["Syria"]; Sa = adm["Syria"]
put("undof", dis["UNDOF Zone"].buffer(0.001))
put("syr_c", S.intersection(unary_union([Sa["SY-LA"], Sa["SY-TA"]]).buffer(0.003)))
west = poly([(32,35)] + curve([(32,37.1),(32.9,37.3),(33.6,37.2),(34.1,37.0),(34.8,37.4),(35.4,38.0),(36.2,38.2),(37,38.35)]) + [(38,38.35),(38,35)])
put("syr_s", S.intersection(unary_union([Sa[k] for k in ("SY-QU","SY-DR","SY-SU","SY-RD","SY-DI","SY-X01~") if k in Sa]).buffer(0.003)).intersection(west))
put("syr_n", S.intersection(west))
put("syr_e", S)

# ---------------------------------------------------------------- Jordan
J = cty["Jordan"]; Ja = adm["Jordan"]
U = lambda *k: unary_union([Ja["JO-" + i] for i in k]).buffer(0.003)
wj = poly([(29,34)] + curve([(29,35.80),(29.6,36.0),(30.2,35.85),(30.8,36.0),(31.2,36.25),(31.7,36.15),(32.2,36.35),(32.6,36.3)]) + [(33,36.3),(33,34)])
put("gilead", J.intersection(U("IR","AJ","JA","BA")))
put("ammon", J.intersection(U("AM","AZ","MA")).intersection(wj))
put("moab", J.intersection(unary_union([U("MD","KA"), poly([(31.0,35.9),(31.0,36.6),(31.8,36.6),(31.8,35.9)])])).intersection(wj))
put("edom", J.intersection(U("AT","MN","AQ")).intersection(wj))
put("jor_e", J)

# ---------------------------------------------------------------- shared borders -> arcs
TOL = 0.0022
for k in list(Z):
    g = Z[k]
    if g.geom_type != "Polygon":
        g = unary_union([p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 2e-5])
    Z[k] = g
allz = unary_union(list(Z.values()))
lines = shapely.set_precision(unary_union([g.boundary for g in Z.values()]), 0.0001)
lines = unary_union(lines)
m = linemerge(lines) if lines.geom_type != "LineString" else lines
arcs = [a for a in shapely.get_parts(m)]
FINE = box(34.0, 31.1, 36.0, 33.5)
def simp(a):
    t = TOL * (0.45 if a.intersects(FINE) else 2.0)
    s = a.simplify(t)
    if a.is_ring and len(s.coords) < 4: return None
    return s
arcs = [s for s in map(simp, arcs) if s is not None and s.length > 0]
faces = [f for f in polygonize(unary_union(arcs))]
tree = shapely.STRtree(list(Z.values())); names = list(Z)
def zone_of(f):
    best, ba = None, 0
    for i in tree.query(f):
        a = f.intersection(Z[names[i]]).area
        if a > ba: best, ba = names[i], a
    return best if ba > 0.5 * f.area else None
fz = [(f, zone_of(f)) for f in faces]
# node the simplified lines again and look at the zone on both sides of each
m = linemerge(unary_union(arcs)); parts = list(shapely.get_parts(m))
ft = shapely.STRtree([f for f, _ in fz])
def side(a, sgn):
    s = max(range(len(a.coords) - 1), key=lambda i: math.dist(a.coords[i], a.coords[i + 1]))
    (x0, y0), (x1, y1) = a.coords[s], a.coords[s + 1]
    d = math.hypot(x1 - x0, y1 - y0); e = min(d * 0.02, 1e-5)
    p = Point((x0 + x1) / 2 - sgn * (y1 - y0) / d * e, (y0 + y1) / 2 + sgn * (x1 - x0) / d * e)
    for i in ft.query(p, predicate="within"):
        return fz[i][1]
    return None
raw = []
for a in parts:
    l, r = side(a, 1), side(a, -1)
    if l != r: raw.append((l, r, a))
# join lines that separate the same two zones
grp = defaultdict(list)
for l, r, a in raw:
    if (l or "") > (r or ""): l, r, a = r, l, LineString(list(a.coords)[::-1])
    grp[(l, r)].append(a)
A = []
for (l, r), ls in grp.items():
    mm = linemerge(MultiLineString(ls)) if len(ls) > 1 else ls[0]
    for a in shapely.get_parts(mm): A.append((l, r, a))

Q = 10000
def enc(coords):                     # first point, then steps, in 1/10000 degree, lat then lon
    o, px, py = [], 0, 0
    for x, y in coords:
        X, Y = round(x * Q), round(y * Q)
        if o and X == px and Y == py: continue
        o += [Y - py, X - px]; px, py = X, Y
    return o
zi = {n: i for i, n in enumerate(names)}
arc_out = [[zi.get(l, -1), zi.get(r, -1), enc(a.coords)] for l, r, a in A]

# ---------------------------------------------------------------- backdrop
VIEW = box(18, 18, 52, 43)
land = unary_union([shape(f["geometry"]).buffer(0).intersection(VIEW) for f in load("ne_10m_land")])
other = land.difference(unary_union([f for f, z in fz if z]).buffer(0.002)).simplify(0.008)
other = [p for p in shapely.get_parts(other) if p.area > 0.0008]
def rings(p, hole=0.0002): return [enc(p.exterior.coords)] + [enc(i.coords) for i in p.interiors if Polygon(i).area > hole]
lakes = []
for f in load("ne_10m_lakes"):
    if f["properties"].get("name") in ("Sea of Galilee", "Dead Sea", "Great Bitter Lake"):
        lakes.append([f["properties"]["name"], enc(shape(f["geometry"]).simplify(0.001).exterior.coords)])
riv = []
RN = {"Jordan", "Nile", "Rosetta Branch", "Damietta Branch", "Suez Canal", "Al Furat", "Euphrates", "Orontes", "Asi", "Litani"}
B2 = box(29, 26, 43, 38)
for f in load("ne_10m_rivers_lake_centerlines"):
    n = f["properties"].get("name")
    if n in RN:
        for g in shapely.get_parts(shape(f["geometry"]).intersection(B2)):
            if g.length > 0.02: riv.append([n, enc(g.simplify(0.0015).coords)])

OV = {}
try:
    for grp, sets in json.load(open(__file__.rsplit("/", 1)[0] + "/overlays.json")).items():
        OV[grp] = {k: [rings(shape(g)) for g in v] for k, v in sets.items()}
except FileNotFoundError:
    print("no overlays.json")
js = ("/* Generated by tools/build_geo.py from Natural Earth 1:10m data (public domain). */\n"
      "const GEO = " + json.dumps({"q": Q, "zones": names, "arcs": arc_out,
      "land": [r for p in other for r in [rings(p)]], "lakes": lakes, "rivers": riv, "overlays": OV}, separators=(",", ":")) + ";\n")
open(OUT, "w").write(js)
print(len(js) // 1024, "KB,", len(A), "borders,", sum(len(a[2]) // 2 for a in arc_out), "points")
for n in names:
    g = unary_union([f for f, z in fz if z == n]); print(f"{n:10} {g.area*10290:9.0f} km2 (was {Z[n].area*10290:9.0f})")
