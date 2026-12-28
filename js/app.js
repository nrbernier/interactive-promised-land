/* The map, the timeline and the side panel. Content lives in data.js. */
"use strict";
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const phone = () => matchMedia("(max-width: 820px)").matches;

/* ============================================================ time scale
   Recent centuries get more room. There is no year 0, so years are turned
   into a running number first (1 BCE = 0, 1 CE = 1). */
const ord = y => y < 0 ? y + 1 : y;
const unord = o => o <= 0 ? o - 1 : o;
const BREAKS = [[-1000, 0], [640, .31], [1500, .47], [1880, .59], [LAST_YEAR, 1]].map(([y, p]) => [ord(y), p]);
const FIRST_YEAR = -1000;
function yearToPos(y) {
  const o = Math.max(BREAKS[0][0], Math.min(ord(LAST_YEAR), ord(y)));
  for (let i = 1; i < BREAKS.length; i++) {
    const [a, p] = BREAKS[i - 1], [b, q] = BREAKS[i];
    if (o <= b) return p + (q - p) * (o - a) / (b - a);
  }
  return 1;
}
function posToYear(p) {
  p = Math.max(0, Math.min(1, p));
  for (let i = 1; i < BREAKS.length; i++) {
    const [a, q0] = BREAKS[i - 1], [b, q1] = BREAKS[i];
    if (p <= q1) return unord(Math.round(a + (b - a) * (p - q0) / (q1 - q0)));
  }
  return LAST_YEAR;
}
const fmt = y => y < 0 ? -y + " BCE" : y < 1000 ? y + " CE" : String(y);
function span(a, b) {                       // years a to b, b = null for "today"
  if (b === null) return fmt(a) + " – today";
  if (a === b) return fmt(a);
  if (a < 0 && b < 0) return -a + "–" + -b + " BCE";
  return a < 0 ? fmt(a) + " – " + b + " CE" : a + "–" + b + (b < 1000 ? " CE" : "");
}

/* ============================================================ who holds what */
const expand = t => t.split(/\s+/).flatMap(z => GROUPS[z] ? expand(GROUPS[z]) : [z]);
const STATES = [];
CHANGES.forEach((c, i) => {
  const s = i ? { ...STATES[i - 1] } : {};
  for (const [h, t] of Object.entries(c.c)) expand(t).forEach(z => s[z] = h);
  STATES.push(s);
});
const periodAt = y => PERIODS.filter(p => p.y <= y).pop();
const changeAt = y => { let k = 0; while (k + 1 < CHANGES.length && CHANGES[k + 1].y <= y) k++; return k; };
const holdCache = {};
function hold(id) {
  if (holdCache[id]) return holdCache[id];
  let h;
  if (POWERS[id]) h = { ...POWERS[id], of: id };
  else if (HOLDS[id]) {
    const x = HOLDS[id], p = POWERS[x.of];
    h = { ...p, ...x, src: x.src || p.src, stripe: x.stripe || (x.by && POWERS[x.by].color), debated: x.debated };
  } else {
    const [a, b] = id.split("<"), p = POWERS[a];
    h = { ...p, of: a, by: b, stripe: POWERS[b].color, status: "Vassal of the " + POWERS[b].name.replace(/ \(.*\)$/, "").replace(/^the /i, "") };
    if (b === "egypt_late") h.status = "Vassal of Egypt";
  }
  h.id = id;
  return holdCache[id] = h;
}
/* every ruler of a zone in order; "fix" corrects it for a single town */
function rulers(zone, fix = [], from = FIRST_YEAR, to = null) {
  const list = [];
  const put = (y, h) => { const l = list[list.length - 1]; if (l && l.h === h) return; if (l && l.y === y) list.pop(); const k = list[list.length - 1]; if (k && k.h === h) return; list.push({ y, h }); };
  const at = y => { for (const f of fix) if (y >= f[0] && y < f[1]) return f[2]; return STATES[changeAt(y)][zone]; };
  const cuts = [...new Set([from, ...CHANGES.map(c => c.y), ...fix.flatMap(f => [f[0], f[1]])])].filter(y => y >= from && (to === null || y < to)).sort((a, b) => a - b);
  cuts.forEach(y => put(y, at(y)));
  list.forEach((r, i) => r.end = i + 1 < list.length ? list[i + 1].y : to);
  return list;
}

/* ============================================================ shapes */
const Q = GEO.q;
const dec = a => { const out = []; let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { y += a[i]; x += a[i + 1]; out.push([y / Q, x / Q]); } return out; };
const ARCS = GEO.arcs.map(([l, r, c]) => ({ l, r, p: dec(c) }));
const ZI = {}; GEO.zones.forEach((z, i) => ZI[z] = i);
const key = p => p[0] + "," + p[1];
const mergeCache = {};
/* outline of a group of zones: keep the borders that have the group on one side only */
function merge(zones) {
  const id = zones.slice().sort().join(" ");
  if (mergeCache[id]) return mergeCache[id];
  const set = new Set(zones.map(z => ZI[z])), rings = [], ends = new Map(), open = [];
  ARCS.forEach(a => {
    if (set.has(a.l) === set.has(a.r)) return;
    const s = key(a.p[0]), e = key(a.p[a.p.length - 1]);
    if (s === e) { rings.push(a.p); return; }
    const o = { p: a.p, s, e, used: false }; open.push(o);
    [s, e].forEach(k => ends.has(k) ? ends.get(k).push(o) : ends.set(k, [o]));
  });
  open.forEach(o => {
    if (o.used) return;
    o.used = true;
    const ring = o.p.slice(); let end = o.e;
    while (end !== o.s) {
      const n = ends.get(end).find(q => !q.used);
      if (!n) break;
      n.used = true;
      ring.push(...(n.s === end ? n.p : n.p.slice().reverse()).slice(1));
      end = n.s === end ? n.e : n.s;
    }
    rings.push(ring);
  });
  return mergeCache[id] = rings;
}
function inside(pt, rings) {
  let r = false;
  for (const g of rings) for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const [a, b] = g[i], [c, d] = g[j];
    if ((a > pt[0]) !== (c > pt[0]) && pt[1] < (d - b) * (pt[0] - a) / (c - a) + b) r = !r;
  }
  return r;
}
const zoneAt = pt => GEO.zones.find(z => inside(pt, merge([z])));

/* ============================================================ map */
const HOME = [[29.45, 33.95], [33.5, 36.15]];
const map = L.map("map", { zoomSnap: .25, zoomDelta: .5, minZoom: 5.25, maxZoom: 12, wheelPxPerZoomLevel: 90, zoomControl: false,
  maxBounds: [[23, 25], [39, 44]], maxBoundsViscosity: .8, attributionControl: false });
L.control.zoom({ position: "topleft" }).addTo(map);
L.control.attribution({ prefix: '<a href="https://leafletjs.com">Leaflet</a>' }).addAttribution('<a href="https://www.naturalearthdata.com">Natural Earth</a>').addTo(map);
[["base", 200], ["terr", 400], ["relief", 410], ["water", 420], ["layer", 430], ["sel", 440], ["labels", 600]].forEach(([n, z]) => { map.createPane(n).style.zIndex = z; });
["base", "relief", "water", "layer", "sel"].forEach(n => map.getPane(n).style.pointerEvents = "none");
const R = {}; ["base", "terr", "water", "layer", "sel"].forEach(p => R[p] = L.svg({ pane: p, padding: .4 }));
map.fitBounds(HOME);
let touched = false;                        // once the reader moves the map, stop re-centring it
map.on("dragstart zoomstart", e => { if (!map._homing) touched = true; });
function home() { map._homing = true; map.fitBounds(HOME, { animate: false }); map._homing = false; }

GEO.land.forEach(r => L.polygon(r.map(dec), { renderer: R.base, stroke: true, color: "#9b917c", weight: .6, fillColor: "#ece5d4", fillOpacity: 1, interactive: false }).addTo(map));
L.polygon(merge(GEO.zones), { renderer: R.base, stroke: false, fillColor: "#ece5d4", fillOpacity: 1, interactive: false }).addTo(map);
const relief = L.imageOverlay("img/relief.webp", [[25.5, 27], [38.5, 42]], { pane: "relief", interactive: false, opacity: .55 }).addTo(map);
map.on("zoomend", () => relief.setOpacity(Math.max(.12, .55 - .13 * Math.max(0, map.getZoom() - 7.25))));
GEO.rivers.forEach(([n, c]) => { const l = L.polyline(dec(c), { renderer: R.water, color: "#7ea4b3", weight: n === "Suez Canal" ? 1.2 : 1.4, opacity: .9, interactive: false }); l._name = n; l.addTo(map); if (n === "Suez Canal") (GEO._canal = GEO._canal || []).push(l); });
GEO.lakes.forEach(([n, c]) => { const l = L.polygon(dec(c), { renderer: R.water, color: "#7ea4b3", weight: .8, fillColor: "#b4ccd4", fillOpacity: 1, interactive: false }).addTo(map); if (n === "Great Bitter Lake") GEO._canal.push(l); });   // dry until the canal was dug

/* fill patterns */
const NS = "http://www.w3.org/2000/svg";
let defs;
function pattern(h) {
  if (!h.stripe && !h.debated) return h.color;
  if (!defs) { defs = document.createElementNS(NS, "defs"); R.terr._container.appendChild(defs); }
  const id = "pt-" + h.id.replace(/[^a-z0-9]/gi, "_");
  if (!$(id)) {
    const p = document.createElementNS(NS, "pattern"), s = h.stripe ? 11 : 8;
    p.id = id;
    const at = { width: s, height: s, patternUnits: "userSpaceOnUse", patternTransform: `rotate(${h.stripe ? 45 : -45})` };
    Object.entries(at).forEach(([k, v]) => p.setAttribute(k, v));
    p.innerHTML = `<rect width="${s}" height="${s}" fill="${h.color}"/>` +
      (h.stripe ? `<rect width="4.5" height="${s}" fill="${h.stripe}"/>` : `<rect width="1.6" height="${s}" fill="#fff" opacity=".6"/>`);
    defs.appendChild(p);
  }
  return `url(#${id})`;
}
const chip = h => {
  const bg = h.stripe ? `repeating-linear-gradient(135deg, ${h.color} 0 4px, ${h.stripe} 4px 7px)` : h.debated ? `repeating-linear-gradient(45deg, ${h.color} 0 4px, #e8edf3 4px 5px)` : h.color;
  return `<span class="chip" style="background:${bg}"></span>`;
};

const drawn = new Map();                    // hold + zones -> polygon on the map
let groups = [];                            // what is on the map now, for labels
function drawState(k) {
  const by = {};
  for (const [z, h] of Object.entries(STATES[k])) (by[h] = by[h] || []).push(z);
  groups = Object.entries(by).map(([h, zones]) => ({ h: hold(h), zones, rings: merge(zones), key: h + "|" + zones.slice().sort().join(" ") }));
  const keep = new Set(groups.map(g => g.key));
  for (const [kk, l] of drawn) if (!keep.has(kk)) {
    drawn.delete(kk);
    const el = l.getElement(); if (el) { el.classList.add("in"); el.style.pointerEvents = "none"; }
    setTimeout(() => l.remove(), 260);
  }
  groups.forEach(g => {
    if (drawn.has(g.key)) return;
    const l = L.polygon(g.rings, { renderer: R.terr, className: "terr in", color: "#4a3d2e", weight: 1, opacity: .75, dashArray: g.h.debated ? "5 4" : null, fillColor: "#ccc", fillOpacity: .82 });
    l.on("click", e => { L.DomEvent.stopPropagation(e); const z = zoneAt([e.latlng.lat, e.latlng.lng]) || g.zones[0]; select({ k: "zone", z }); });
    if (matchMedia("(hover: hover)").matches) l.bindTooltip(g.h.name, { sticky: true, direction: "top", offset: [0, -6] });
    l.addTo(map);
    const el = l.getElement(); el.setAttribute("fill", pattern(g.h)); l.options.fillColor = pattern(g.h);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("in")));
    drawn.set(g.key, l);
  });
}

/* ============================================================ labels and towns */
const labelLayer = document.createElement("div"); map.getPane("labels").appendChild(labelLayer);
const meas = document.createElement("canvas").getContext("2d");
const textW = (t, font) => { meas.font = font; return meas.measureText(t).width; };
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif';
const FOCUS = new Set(expand("west golan"));
/* the point inside a shape, and inside the view, that is farthest from any edge */
function roomiest(rings, vb) {
  const px = rings.map(r => r.map(p => map.latLngToContainerPoint(p)));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  px.forEach(r => r.forEach(p => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }));
  x0 = Math.max(x0, vb.x0); x1 = Math.min(x1, vb.x1); y0 = Math.max(y0, vb.y0); y1 = Math.min(y1, vb.y1);
  if (x1 - x0 < 3 || y1 - y0 < 3) return null;
  const segs = []; px.forEach(r => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) segs.push([r[j].x, r[j].y, r[i].x, r[i].y]); });
  const near = (x, y) => 1 - .45 * Math.min(1, Math.hypot(x - (vb.x0 + vb.x1) / 2, y - (vb.y0 + vb.y1) / 2) / (Math.max(vb.x1, vb.y1) * .6));   // rather near the middle than in a corner
  const score = (x, y) => {
    let d = Infinity, ins = false;
    for (const [ax, ay, bx, by] of segs) {
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) ins = !ins;
      const vx = bx - ax, vy = (by - ay) * 1.9, wx = x - ax, wy = (y - ay) * 1.9, L2 = vx * vx + vy * vy;   // height counts double: labels are wide
      const t = L2 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / L2)) : 0, ex = wx - t * vx, ey = wy - t * vy, q = ex * ex + ey * ey;
      if (q < d) d = q;
    }
    return ins ? Math.min(Math.sqrt(d), x - vb.x0 + 6, vb.x1 - x + 6, (y - vb.y0) * 1.9 + 6, (vb.y1 - y) * 1.9 + 6) : -1;
  };
  let best = null, N = 11, sx = (x1 - x0) / N, sy = (y1 - y0) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = x0 + (i + .5) * sx, y = y0 + (j + .5) * sy, d = score(x, y); if (d > 0 && (!best || d * near(x, y) > best.v)) best = { x, y, d, v: d * near(x, y) }; }
  if (!best) return null;
  for (let n = 0; n < 3; n++) { sx /= 2.2; sy /= 2.2; const c = best; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const x = c.x + a * sx, y = c.y + b * sy, d = score(x, y); if (d > 0 && d * near(x, y) > best.v) best = { x, y, d, v: d * near(x, y) }; } }
  best.w = x1 - x0; best.hgt = y1 - y0;
  return best;
}
let showCities = true;
const cityName = (c, y) => { let n = c.names[0][1]; c.names.forEach(([f, t]) => { if (f <= y) n = t; }); return n; };
const cityHere = (c, y) => (c.from === undefined || y >= c.from) && (c.to === undefined || y < c.to);
const cityHold = (c, y) => { for (const f of c.fix || []) if (y >= f[0] && y < f[1]) return f[2]; return STATES[changeAt(y)][c.z]; };
function drawLabels() {
  const size = map.getSize(), org = map.containerPointToLayerPoint([0, 0]);
  if (!size.x || !size.y) return;
  const vb = { x0: 6, y0: 8, x1: size.x - 6, y1: size.y - 20 };
  const boxes = [], hits = b => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  // keep clear of the buttons on the map
  [".leaflet-control-zoom", "#layersBtn", "#chips > *"].forEach(s => { const e = document.querySelector(s), m = $("map").getBoundingClientRect(); if (e) { const b = e.getBoundingClientRect(); if (b.width) boxes.push([b.left - m.left - 4, b.top - m.top - 4, b.right - m.left + 4, b.bottom - m.top + 4]); } });
  let html = "";
  const z = map.getZoom(), out = [];
  // town dots are reserved first so that names of states do not cover them
  const towns = !showCities ? [] : CITIES.filter(c => cityHere(c, year)).map(c => {
    const rank = c.rankFrom && year >= c.rankFrom[0] ? c.rankFrom[1] : c.rank, p = map.latLngToContainerPoint(c.at);
    return { c, rank, p, name: cityName(c, year) };
  }).filter(t => (z >= [0, 5, 7.6, 8.9][t.rank] || (sel.k === "city" && sel.id === t.c.id)) && t.p.x > 0 && t.p.y > 0 && t.p.x < size.x && t.p.y < size.y).sort((a, b) => a.rank - b.rank);
  towns.forEach(t => boxes.push([t.p.x - 6, t.p.y - 6, t.p.x + 6, t.p.y + 6]));
  // the most important towns get their names before anything else
  const place = t => {
    const f = `600 ${t.rank === 3 ? 12 : 12.5}px system-ui, sans-serif`, w = textW(t.name, f) + 4, { x, y } = t.p;
    const tries = [["right", x + 7, y - 8], ["lft", x - 7 - w, y - 8], ["down", x - w / 2, y + 6], ["up", x - w / 2, y - 22]];
    if (t.p.x < size.x * .5 && ["jaffa", "telaviv", "gaza", "ashkelon", "caesarea", "acre", "haifa", "tyre", "sidon", "beirut", "tripoli"].includes(t.c.id)) tries.unshift(tries.splice(1, 1)[0]);
    let side = "";
    for (const [s, bx, by] of tries) { const b = [bx, by, bx + w, by + 16]; if (b[0] < 2 || b[2] > size.x - 2 || b[1] < 2 || b[3] > size.y - 2 || hits(b)) continue; boxes.push(b); side = s; break; }
    html += `<button class="city r${t.rank} ${side}${sel.k === "city" && sel.id === t.c.id ? " sel" : ""}" data-city="${t.c.id}" style="left:${t.p.x + org.x}px;top:${t.p.y + org.y}px" aria-label="${esc(t.name)}"><i></i>${side ? `<b>${esc(t.name)}</b>` : ""}</button>`;
  };
  towns.filter(t => t.rank === 1).forEach(place);
  groups.forEach(g => {
    if (g.h.id === "tribes" && z < 6.2) return;
    const only = g.zones.every(q => q === "gaza_w" || q === "gaza_e"), far = z < 8;
    if (only && far && g.zones[0] === "gaza_e" && g.zones.length === 1) return;      // too small to name both halves from afar
    if (only && z < 9.6) {                    // Gaza is too narrow: write its name in the sea
      const at = map.latLngToContainerPoint(g.zones.length > 1 ? [31.40, 34.24] : g.zones[0] === "gaza_w" ? [31.47, 34.30] : [31.30, 34.17]);
      out.push({ g, x: at.x, y: at.y, left: true, d: 20, pr: 1e6, t: far && g.zones.length === 1 ? "Gaza Strip" : "" }); return;
    }
    const r = roomiest(g.rings, vb); if (!r) return;
    const foc = g.zones.some(q => FOCUS.has(q));
    if (r.w < 14 || r.hgt < 9 || r.d < (foc ? 6 : 12)) return;
    out.push({ g, x: r.x, y: r.y, d: r.d, pr: r.d * (foc ? 6 : 1) });
  });
  out.sort((a, b) => b.pr - a.pr).forEach(o => {
    const t = o.t || o.g.h.label, big = Math.max(11.5, Math.min(phone() ? 19 : 24, o.d * .42)), words = t.split(" ");
    const lays = [[t]];
    if (words.length > 1 && !o.left) { let b = null; for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(" "), words.slice(i).join(" ")], m = Math.max(...l.map(s => s.length)); if (!b || m < b.m) b = { l, m }; } lays.push(b.l); }
    for (const fs of [big, Math.max(11.5, big * .75), 11.5]) for (const l of lays) {
      const w = Math.max(...l.map(s => textW(s, `600 ${fs}px ${SERIF}`))) + 6, hh = l.length * fs * 1.12;
      if (!o.left && w > o.d * 2 + (o.g.zones.some(q => FOCUS.has(q)) ? 60 : 24) && fs > 11.5) continue;
      if (!o.left && w > o.d * 2 + 90) continue;
      for (const dy of o.left ? [0, -14, 14, 26] : [0, -hh * .8, hh * .8, -hh * 1.6, hh * 1.6]) {
        const b = o.left ? [o.x - w, o.y + dy - hh / 2, o.x, o.y + dy + hh / 2] : [o.x - w / 2, o.y + dy - hh / 2, o.x + w / 2, o.y + dy + hh / 2];
        if (b[0] < 2 || b[2] > size.x - 2 || b[1] < 2 || b[3] > size.y - 4 || hits(b)) continue;
        if (dy && !o.left && !inside(((q) => [q.lat, q.lng])(map.containerPointToLatLng([o.x, o.y + dy])), o.g.rings)) continue;
        boxes.push(b);
        html += `<div class="lbl${o.left ? " left" : ""}" style="left:${o.x + org.x}px;top:${o.y + dy + org.y}px;font-size:${fs.toFixed(1)}px">${l.map(esc).join("<br>")}</div>`;
        return;
      }
    }
  });
  towns.filter(t => t.rank !== 1).forEach(place);
  labelLayer.innerHTML = html;
}
let lblReq = 0;
const labelsSoon = () => { if (!lblReq) lblReq = requestAnimationFrame(() => { lblReq = 0; drawLabels(); }); };
map.on("moveend zoomend resize", labelsSoon);
map.on("zoomstart", () => labelLayer.style.opacity = 0);
map.on("zoomend", () => labelLayer.style.opacity = 1);
L.DomEvent.disableClickPropagation(labelLayer);
labelLayer.addEventListener("click", e => { const b = e.target.closest("[data-city]"); if (b) select({ k: "city", id: b.dataset.city }); });
map.on("click", () => { $("layersBox").hidden = true; $("layersBtn").setAttribute("aria-expanded", "false"); });

/* highlight and pin */
let hl = null, pin = null;
function mark() {
  if (hl) { hl.forEach(l => l.remove()); hl = null; }
  if (pin) { pin.remove(); pin = null; }
  if (sel.k === "zone") {
    const g = groups.find(q => q.zones.includes(sel.z));
    if (g) hl = [["#fff7df", 5, .9], ["#1f1a14", 2, 1]].map(([color, weight, opacity]) => L.polygon(g.rings, { renderer: R.sel, fill: false, color, weight, opacity, interactive: false }).addTo(map));
  }
  if (sel.k === "event" && EVENTS[sel.i].at) pin = L.marker(EVENTS[sel.i].at, { pane: "sel", interactive: false, keyboard: false, icon: L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [0, 0] }) }).addTo(map);
}

/* extra layers */
const OV_STYLE = { part: { jewish: "#3f7ad6", arab: "#58a86b", jerusalem: "#b06fc4" }, oslo: { B: "#a5d19b", A: "#2f7d46" } };
const ov = {}, ovOn = { part: false, oslo: false };
function toggleLayer(id, on) {
  ovOn[id] = on; $(id === "part" ? "lyPart" : "lyOslo").checked = on;
  if (on && !ov[id]) ov[id] = L.layerGroup(Object.entries(OV_STYLE[id]).flatMap(([k, color]) => (GEO.overlays[id][k] || []).map(r =>
    L.polygon(r.map(dec), { renderer: R.layer, color: id === "part" ? "#1f1a14" : "#1f4a2c", weight: id === "part" ? 1.3 : .6, fillColor: color, fillOpacity: id === "part" ? .8 : .85, interactive: false }))));
  if (ov[id]) on ? ov[id].addTo(map) : ov[id].remove();
  chips();
}
function chips() {
  $("chips").innerHTML = Object.entries(LAYERS).map(([id, l]) => {
    if (ovOn[id]) return `<div class="lykey"><b>${esc(l.name)}<button data-ly="${id}" data-on="" aria-label="Hide this layer">✕</button></b>${l.key.map(([, t, c]) => `<div>${c ? `<span class="chip" style="background:${c}"></span>` : ""}${esc(t)}</div>`).join("")}</div>`;
    return year >= l.from && year <= l.to ? `<button class="lychip" data-ly="${id}" data-on="1">Show ${esc(l.name.replace(/^(\d)/, "the $1"))}</button>` : "";
  }).join("");
}
$("chips").addEventListener("click", e => { const b = e.target.closest("[data-ly]"); if (b) toggleLayer(b.dataset.ly, !!b.dataset.on); });
$("lyPart").onchange = e => toggleLayer("part", e.target.checked);
$("lyOslo").onchange = e => toggleLayer("oslo", e.target.checked);
$("lyCities").onchange = e => { showCities = e.target.checked; labelsSoon(); };
$("lyRelief").onchange = e => { map.getPane("relief").style.display = e.target.checked ? "" : "none"; };
$("layersBtn").onclick = () => { const b = $("layersBox"); b.hidden = !b.hidden; $("layersBtn").setAttribute("aria-expanded", String(!b.hidden)); };

/* ============================================================ side panel */
const panel = $("panel"), body = $("panel-content");
let year = null, ki = -1, sel = { k: "welcome" }, shown = "";
function openPanel(on) {
  if (panel.classList.contains("open") === on) return;
  panel.classList.toggle("open", on);
  map.invalidateSize({ animate: false });
  if (!touched) home();
  labelsSoon();
}
$("panelClose").onclick = () => { openPanel(false); sel = { k: "now" }; shown = ""; mark(); labelsSoon(); };
$("aboutBtn").onclick = () => select({ k: "about" });
$("yearBox").onclick = () => select({ k: "now" });

const wikiUrl = t => "https://en.wikipedia.org/wiki/" + encodeURIComponent(t.replace(/ /g, "_"));
const wikiCache = {};
function wikiSummary(title) {
  return wikiCache[title] = wikiCache[title] || fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_")))
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete wikiCache[title]; throw e; });
}
function fillWiki(title) {
  const slot = body.querySelector(".wikislot"); if (!slot) return;
  slot.innerHTML = '<p class="loading">Loading from Wikipedia…</p>';
  wikiSummary(title).then(d => {
    if (!slot.isConnected) return;
    let h = "";
    if (d.thumbnail && d.thumbnail.source) {
      const o = d.originalimage || d.thumbnail, big = o.width > 520 && /\/\d+px-/.test(d.thumbnail.source) ? d.thumbnail.source.replace(/\/\d+px-/, "/500px-") : o.source;
      h += `<img alt="" src="${esc(big)}" data-small="${esc(d.thumbnail.source)}">`;
    }
    if (d.extract) h += `<p class="wiki">${esc(d.extract)}</p>`;
    slot.innerHTML = h && `<section class="wikibox"><div class="wikihead">From Wikipedia: <a href="${wikiUrl(title)}" target="_blank" rel="noopener">${esc(title)}</a></div>${h}<div class="wikifoot">Text by Wikipedia authors, CC BY-SA. Not written for this map.</div></section>`;
    const img = slot.querySelector("img"); if (img) img.onerror = () => { img.onerror = () => img.remove(); img.src = img.dataset.small; };
  }).catch(() => { slot.innerHTML = '<p class="note">The Wikipedia summary could not be loaded.</p>'; });
}
const sources = (w, s = []) => `<h3>Sources</h3><ul class="src">${[...new Set(s)].map(k => `<li><a href="${esc(SOURCES[k][1])}" target="_blank" rel="noopener">${esc(SOURCES[k][0])}</a></li>`).join("")}${[...new Set([].concat(w))].map(t => `<li><a href="${wikiUrl(t)}" target="_blank" rel="noopener">Wikipedia: ${esc(t)}</a></li>`).join("")}</ul>`;
const rulerRows = list => `<div class="rows">${list.map(r => { const h = hold(r.h), end = r.end; return `<button class="row${year >= r.y && (end === null || year < end) ? " now" : ""}" data-year="${r.y}">${chip(h)}<span>${esc(h.name)}<span class="y">${span(r.y, end)}${r.h.includes("<") ? ", " + esc(h.status.replace(/^V/, "v")) : ""}</span></span></button>`; }).join("")}</div>`;

const VIEWS = {
  welcome: () => ({ id: "welcome", html: `<h2>Who ruled this land?</h2>
    <p>Move the timeline to see who controlled each part of Israel, Palestine and their neighbours, from 1000 BCE to today.</p>
    <p>Tap a coloured area, a town or an event to read about it. Towns show everyone who has ruled them, in order.</p>
    <div class="steps"><button data-year="-1000"><span>1000 BCE</span>Start at the beginning</button><button class="next" data-year="${LAST_YEAR}"><span>${LAST_YEAR}</span>Start with today</button></div>` }),
  about: () => ({ id: "about", html: `<h2>About this map</h2>
    <p>The borders are simplified. Ancient frontiers were often vague and are debated by historians, and many modern ones are disputed. Where the extent is uncertain, the area has pale lines and a dashed border.</p>
    <p>Stripes mean that a place was held by, or answered to, another power: a military occupation, an annexation that most states do not recognise, or a client kingdom.</p>
    <p>The outer borders of the region are today's borders, used as building blocks for earlier times as well. Each date is the year in which control changed for most of the area.</p>
    <p>The present-day situation was last checked on ${LAST_CHECKED}. The lines inside Gaza and southern Lebanon are schematic.</p>
    <h3>Data</h3>
    <ul class="src"><li>Coastlines, borders and relief: <a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a></li>
    <li>1947 plan: traced from a <a href="https://commons.wikimedia.org/wiki/File:Palaestina_1947.svg" target="_blank" rel="noopener">Wikimedia Commons map</a></li>
    <li>Oslo areas: traced from a <a href="https://commons.wikimedia.org/wiki/File:Oslo_Areas_and_barrier_projection_2005.png" target="_blank" rel="noopener">UN OCHA map</a></li>
    <li>Pictures and summaries: Wikipedia, loaded live</li>
    <li><a href="https://github.com/nrbernier/interactive-promised-land" target="_blank" rel="noopener">Source code</a></li></ul>` }),
  now: () => {
    const c = CHANGES[ki], n = CHANGES[ki + 1], p = CHANGES[ki - 1], seen = new Set();
    const order = Object.entries(STATES[ki]).sort((a, b) => FOCUS.has(b[0]) - FOCUS.has(a[0]));
    const rows = order.filter(([, h]) => h !== "tribes" && !seen.has(h) && seen.add(h)).map(([z, h]) => `<button class="row" data-zone="${z}">${chip(hold(h))}<span>${esc(hold(h).name)}${h.includes("<") ? `<span class="y">${esc(hold(h).status)}</span>` : ""}</span></button>`).join("");
    const today = year === LAST_YEAR, exact = c.y === year && !today;
    return { id: "now" + ki + exact, wiki: c.w, html: (exact ? `<div class="years" style="margin-bottom:2px">${fmt(c.y)}</div><h2>${esc(c.t)}</h2><p>${esc(c.n)}</p>`
      : `<h2>${today ? "Today" : esc(periodAt(year).name)}</h2>${today ? `<p>${esc(TODAY.n)}</p><p class="note">Checked on ${LAST_CHECKED}.</p>` : ""}<p>Latest change, ${fmt(c.y)}: <b>${esc(c.t)}</b>. ${esc(c.n)}</p>`) + `<h3>On the map</h3><div class="rows">${rows}</div>
      <div class="steps">${p ? `<button data-year="${p.y}" data-now="1"><span>${fmt(p.y)}</span>${esc(p.t)}</button>` : "<i></i>"}${n ? `<button class="next" data-year="${n.y}" data-now="1"><span>${fmt(n.y)}</span>${esc(n.t)}</button>` : ""}</div>
      <div class="wikislot"></div>${sources(c.w, today ? [...TODAY.s, ...c.s] : c.s)}` };
  },
  zone: () => {
    const list = rulers(sel.z), r = list.find((q, i) => year >= q.y && (q.end === null || year < q.end)), h = hold(r.h);
    return { id: "zone" + sel.z + r.y, wiki: h.w, html: `<div class="where">${esc(ZONE_NAMES[sel.z])}</div><h2>${chip(h)}${esc(h.name)}</h2><div class="years">${span(r.y, r.end)} here</div>
      ${h.status ? `<p class="status">${esc(h.status)}</p>` : h.debated ? '<p class="status">Extent uncertain or contested</p>' : ""}<p>${esc(h.text)}</p><div class="wikislot"></div>
      <h3>Everyone who ruled this area</h3>${rulerRows(list)}${sources([h.w, CHANGES[changeAt(r.y)].w], [...(h.src || []), ...(CHANGES[changeAt(r.y)].s || [])])}` };
  },
  city: () => {
    const c = CITIES.find(q => q.id === sel.id), list = rulers(c.z, c.fix, c.from === undefined ? FIRST_YEAR : c.from, c.to === undefined ? null : c.to);
    const now = list.find(q => year >= q.y && (q.end === null || year < q.end)), h = now && hold(now.h), nm = c.names.map(q => q[1]).filter((q, i, a) => a.indexOf(q) === i);
    const nameNow = cityName(c, year);
    return { id: "city" + c.id + (now ? now.y : "x") + nameNow, wiki: c.w, html: `<h2>${esc(nameNow)}</h2>
      ${nm.length > 1 || c.also ? `<div class="where">${[nm.length > 1 ? "Names over time: " + nm.map(esc).join(", ") : "", c.also ? esc(c.also) : ""].filter(Boolean).join(". ")}</div>` : ""}
      ${now ? `<p class="status">${chip(h)} ${esc(h.name)}, ${span(now.y, now.end)}</p>` : `<p class="status">Not on the map in ${fmt(year)}</p>`}<p>${esc(c.text)}</p><div class="wikislot"></div>
      <h3>Everyone who ruled ${esc(nameNow)}</h3>${rulerRows(list)}${sources(c.w, c.s)}` };
  },
  event: () => {
    const e = EVENTS[sel.i];
    return { id: "event" + sel.i, wiki: e.w, html: `<div class="years" style="margin-bottom:2px">${fmt(e.y)}</div><h2>${esc(e.t)}</h2><p>${esc(e.n)}</p>
      ${e.layer ? `<p><button class="lychip" data-ly="${e.layer}">Show the ${esc(LAYERS[e.layer].name.replace(/^the /i, ""))} on the map</button></p>` : ""}<div class="wikislot"></div>
      <div class="steps">${sel.i ? `<button data-event="${sel.i - 1}"><span>${fmt(EVENTS[sel.i - 1].y)}</span>${esc(EVENTS[sel.i - 1].t)}</button>` : "<i></i>"}${EVENTS[sel.i + 1] ? `<button class="next" data-event="${sel.i + 1}"><span>${fmt(EVENTS[sel.i + 1].y)}</span>${esc(EVENTS[sel.i + 1].t)}</button>` : ""}</div>${sources(e.w, e.s)}` };
  }
};
let wikiTimer;
function render(scroll) {
  if (!panel.classList.contains("open")) return;
  const v = VIEWS[sel.k]();
  if (v.id === shown) return;
  const same = !scroll && shown.slice(0, 4) === v.id.slice(0, 4), top = panel.scrollTop;
  shown = v.id; body.innerHTML = v.html; panel.scrollTop = same ? top : 0;
  clearTimeout(wikiTimer);
  if (v.wiki) { if (wikiCache[v.wiki]) fillWiki(v.wiki); else wikiTimer = setTimeout(() => fillWiki(v.wiki), 250); }   // wait while the timeline is moving
}
function select(s, keepYear) {
  sel = s; shown = "";
  if (s.k === "event" && !keepYear) setYear(EVENTS[s.i].y, { from: "event" });
  openPanel(true); render(true); mark(); labelsSoon(); link();
  if (s.k === "event" && EVENTS[s.i].at) map.panInside(EVENTS[s.i].at, { padding: [50, 50] });
}
body.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.zone) return select({ k: "zone", z: b.dataset.zone });
  if (b.dataset.event !== undefined) return select({ k: "event", i: +b.dataset.event });
  if (b.dataset.ly) return toggleLayer(b.dataset.ly, true);
  if (b.dataset.year !== undefined) { if (sel.k === "welcome" || b.dataset.now) sel = { k: "now" }; stop(); setYear(+b.dataset.year, { from: "row" }); if (sel.k === "now") panel.scrollTop = 0; }
});

/* ============================================================ timeline */
const strip = $("strip"), track = $("track"), slider = $("slider");
const ZOOMS = [2200, 3400, 5200, 8000, 12500, 19000]; let zi = 2, W = ZOOMS[zi];
PERIODS.forEach((p, i) => { const a = yearToPos(p.y), b = i + 1 < PERIODS.length ? yearToPos(PERIODS[i + 1].y) : 1; $("miniBands").insertAdjacentHTML("beforeend", `<i style="left:${a * 100}%;width:${(b - a) * 100}%;background:${p.color}"></i>`); });
let evEls = [];
function buildTrack() {
  const half = strip.clientWidth / 2, X = y => half + yearToPos(y) * W;
  track.style.width = W + half * 2 + "px";
  let h = "";
  PERIODS.forEach((p, i) => { const a = X(p.y), b = i + 1 < PERIODS.length ? X(PERIODS[i + 1].y) : half + W; h += `<div class="band" style="left:${a}px;width:${b - a}px;background:${p.color}"><span>${esc(p.name)}</span></div>`; });
  CHANGES.forEach(c => { h += `<div class="chg" style="left:${X(c.y)}px"></div>`; });
  const ticks = []; for (const st of [500, 100, 50, 20, 10, 5, 1]) for (let y = -1000; y <= LAST_YEAR; y += st) { if (!y) continue; const x = X(y); if (ticks.every(t => Math.abs(t.x - x) >= (y < 1000 ? 62 : 46))) ticks.push({ x, y }); }
  ticks.forEach(t => { h += `<div class="tick" style="left:${t.x}px">${fmt(t.y)}</div>`; });
  const lanes = phone() ? [-1e9, -1e9] : [-1e9, -1e9, -1e9], F = "12.5px system-ui, -apple-system, sans-serif";
  EVENTS.forEach((e, i) => {
    const x = X(e.y), w = textW(e.t, F) + 34;
    let l = lanes.findIndex(r => r < x - 9), dot = "";
    if (l < 0) { l = lanes.length; dot = " dot"; } else lanes[l] = x + w;          // no room for the name: a plain dot in the row below
    h += `<button class="ev${dot}" data-i="${i}" title="${esc(fmt(e.y) + ": " + e.t)}" aria-label="${esc(fmt(e.y) + ": " + e.t)}" style="left:${x}px;top:${3 + l * 20}px">${dot ? "" : esc(e.t)}</button>`;
  });
  track.innerHTML = h; evEls = [...track.querySelectorAll(".ev")];
  paintEvents(); syncStrip();
}
function paintEvents() { evEls.forEach((el, i) => { el.classList.toggle("past", EVENTS[i].y <= year); el.classList.toggle("cur", sel.k === "event" && sel.i === i); }); }
let want = -1;
function syncStrip() { want = yearToPos(year) * W; strip.scrollLeft = want; }
strip.addEventListener("scroll", () => { if (Math.abs(strip.scrollLeft - want) < 1.5) return; want = strip.scrollLeft; stop(); setYear(posToYear(strip.scrollLeft / W), { from: "strip" }); }, { passive: true });
track.addEventListener("click", e => { const b = e.target.closest(".ev"); if (b && !moved) { stop(); select({ k: "event", i: +b.dataset.i }); } });
// drag with the mouse, wheel to move, ctrl + wheel or pinch to zoom
let grab = null, moved = false;
strip.addEventListener("pointerdown", e => { moved = false; if (e.pointerType === "mouse" && e.button === 0) grab = { x: e.clientX, s: strip.scrollLeft }; });
addEventListener("pointermove", e => { if (!grab) return; const d = e.clientX - grab.x; if (Math.abs(d) > 4) { moved = true; strip.classList.add("drag"); } if (moved) strip.scrollLeft = grab.s - d; });
addEventListener("pointerup", () => { grab = null; strip.classList.remove("drag"); setTimeout(() => moved = false, 0); });
strip.addEventListener("wheel", e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) return zoomStrip(e.deltaY < 0 ? 1 : -1); strip.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; }, { passive: false });
let pinch = null;
const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
strip.addEventListener("touchstart", e => { if (e.touches.length === 2) pinch = gap(e.touches); }, { passive: true });
strip.addEventListener("touchmove", e => { if (!pinch || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const r = gap(e.touches) / pinch; if (r > 1.3 || r < .77) { zoomStrip(r > 1 ? 1 : -1); pinch = gap(e.touches); } }, { passive: false });
strip.addEventListener("touchend", e => { if (e.touches.length < 2) pinch = null; });
function zoomStrip(d) { const n = Math.max(0, Math.min(ZOOMS.length - 1, zi + d)); if (n === zi) return; zi = n; W = ZOOMS[n]; buildTrack(); $("zoomIn").disabled = n === ZOOMS.length - 1; $("zoomOut").disabled = !n; }
$("zoomIn").onclick = () => zoomStrip(1); $("zoomOut").onclick = () => zoomStrip(-1);

slider.addEventListener("input", () => { stop(); setYear(posToYear(slider.value / 4000), { from: "slider" }); });
const stepYear = d => { const o = ord(year) + d; return unord(Math.max(ord(FIRST_YEAR), Math.min(LAST_YEAR, o))); };
function stepEvent(d) {
  let i;
  if (sel.k === "event") i = sel.i + d;
  else if (d > 0) i = EVENTS.findIndex(e => e.y > year); else { i = -1; EVENTS.forEach((e, k) => { if (e.y < year) i = k; }); }
  if (i >= 0 && i < EVENTS.length) { stop(); select({ k: "event", i }); }
}
$("prevBtn").onclick = () => stepEvent(-1); $("nextBtn").onclick = () => stepEvent(1);
addEventListener("keydown", e => {
  if (e.target.matches("input[type=checkbox]") || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest("#map"))) return;
  const go = { ArrowLeft: () => setYear(stepYear(-1), { from: "key" }), ArrowRight: () => setYear(stepYear(1), { from: "key" }), PageUp: () => stepEvent(-1), PageDown: () => stepEvent(1) }[e.key];
  if (go) { e.preventDefault(); stop(); go(); }
});

/* play */
let raf = 0, last = 0, pos = 0;
function stop() { if (!raf) return; cancelAnimationFrame(raf); raf = 0; $("playBtn").innerHTML = "▶&#xFE0E;"; $("playBtn").setAttribute("aria-label", "Play"); $("playBtn").title = "Play"; }
function tick(t) {
  const dt = Math.min(.1, (t - last) / 1000); last = t; pos += dt / 110;
  if (pos >= 1) { pos = 1; }
  setYear(posToYear(pos), { from: "play" }); want = pos * W; strip.scrollLeft = want;
  if (pos >= 1) return stop();
  raf = requestAnimationFrame(tick);
}
$("playBtn").onclick = () => {
  if (raf) return stop();
  pos = yearToPos(year); if (pos >= 1) pos = 0;
  if (sel.k !== "zone" && sel.k !== "city") { sel = { k: "now" }; mark(); }
  $("playBtn").innerHTML = "⏸&#xFE0E;"; $("playBtn").setAttribute("aria-label", "Pause"); $("playBtn").title = "Pause";
  last = performance.now(); raf = requestAnimationFrame(tick);
};

/* ============================================================ the year */
let linkTimer;
function link() {                            // keep the address shareable
  clearTimeout(linkTimer);
  linkTimer = setTimeout(() => { try { const q = new URLSearchParams(); q.set("year", year); if (sel.k === "city") q.set("place", sel.id); history.replaceState(null, "", "?" + q); } catch (e) { /* opened as a file */ } }, 300);
}
function setYear(y, { from } = {}) {
  if (y === year && from !== "event") return;
  const k = changeAt(y), moved = k !== ki;
  year = y;
  $("yearLabel").textContent = y === LAST_YEAR ? "Today" : fmt(y); $("eraLabel").textContent = y === LAST_YEAR ? "Checked on " + LAST_CHECKED : CHANGES[k].y === y ? CHANGES[k].t : periodAt(y).name;
  slider.value = Math.round(yearToPos(y) * 4000); slider.setAttribute("aria-valuetext", fmt(y));
  if (from !== "strip" && from !== "play") syncStrip();
  if (sel.k === "event" && from !== "event" && EVENTS[sel.i].y !== y) { sel = { k: "now" }; mark(); }
  if (sel.k === "welcome" && from !== "init") sel = { k: "now" };
  if (moved) { ki = k; drawState(k); mark(); }
  (GEO._canal || []).forEach(l => l.setStyle(y >= 1869 ? { opacity: .9, fillOpacity: 1 } : { opacity: 0, fillOpacity: 0 }));
  if (from !== "init") link();
  paintEvents(); chips(); labelsSoon(); render();
}

const qs = new URLSearchParams(location.search);
let y0 = parseInt(qs.get("year"), 10); if (!Number.isFinite(y0) || !y0) y0 = FIRST_YEAR; y0 = Math.max(FIRST_YEAR, Math.min(LAST_YEAR, y0));
const c0 = CITIES.find(c => c.id === qs.get("place"));
panel.classList.add("open"); map.invalidateSize({ animate: false }); home();
if (c0) sel = { k: "city", id: c0.id }; else if (qs.has("year")) sel = { k: "now" };
setYear(y0, { from: "init" });
buildTrack();
let rw = strip.clientWidth;
addEventListener("resize", () => { map.invalidateSize({ animate: false }); if (!touched) home(); if (strip.clientWidth !== rw) { rw = strip.clientWidth; buildTrack(); } });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(labelsSoon);
window.__app = { setYear, select, rulers, zoneAt, CITIES, hold, STATES, get year() { return year; }, get sel() { return sel; }, map, drawLabels };   // used by tools/shots.py
})();
