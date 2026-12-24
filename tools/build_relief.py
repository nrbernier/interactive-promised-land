#!/usr/bin/env python3
"""Build img/relief.webp: light and shadow of the hills, as a see-through picture.

Source: Natural Earth "Gray Earth with Shaded Relief" 1:10m (public domain).
Usage:  python3 tools/build_relief.py GRAY_HR_SR.tif ne_10m_land.geojson
"""
import json, math, sys
import cv2, numpy as np, shapely
from PIL import Image
from shapely.geometry import box, shape
Image.MAX_IMAGE_PIXELS = None
LON0, LON1, LAT0, LAT1 = 27, 42, 25.5, 38.5           # same numbers as in js/app.js
im = Image.open(sys.argv[1]); W, H = im.size
c = np.array(im.crop((int((LON0+180)/360*W), int((90-LAT1)/180*H), int((LON1+180)/360*W), int((90-LAT0)/180*H))).convert("L"))
merc = lambda l: math.log(math.tan(math.pi/4 + math.radians(l)/2))
m0, m1 = merc(LAT0), merc(LAT1); w = 1500; h = int(w*(m1-m0)/math.radians(LON1-LON0))
lat = np.degrees(2*np.arctan(np.exp(np.linspace(m1, m0, h))) - math.pi/2)
my = ((LAT1-lat)/(LAT1-LAT0)*c.shape[0]-.5).astype("f4"); mx = ((np.arange(w)+.5)/w*c.shape[1]-.5).astype("f4")
g = cv2.remap(c, np.tile(mx, (h, 1)), np.tile(my[:, None], (1, w)), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype("f4")
mask = np.zeros((h, w), np.uint8); B = box(LON0, LAT0, LON1, LAT1)
F = lambda r: np.array([[(x-LON0)/(LON1-LON0)*w, (m1-merc(y))/(m1-m0)*h] for x, y in r.coords], "f8").reshape(-1, 2).round().astype(np.int32)
for f in json.load(open(sys.argv[2]))["features"]:
    for p in shapely.get_parts(shape(f["geometry"]).buffer(0).intersection(B)):
        if p.geom_type == "Polygon" and not p.is_empty: cv2.fillPoly(mask, [F(p.exterior)] + [F(i) for i in p.interiors], 255)
m = (mask > 0).astype("f4"); blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
d = (g - blur(g*m, 30)/np.maximum(blur(m, 30), 1e-3))*m   # brighter or darker than the surroundings
a = np.where(d < 0, 1, .75)*np.clip(np.abs(d)*3, 0, 150)*blur(m, 1)
out = np.zeros((h, w, 4), np.uint8); out[d >= 0, :3] = 255; out[d < 0, :3] = (20, 30, 45); out[..., 3] = a.astype(np.uint8)
Image.fromarray(out).resize((1100, round(h*1100/w)), Image.LANCZOS).save("img/relief.webp", quality=30, alpha_quality=70, method=6)
