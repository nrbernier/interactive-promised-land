/* Checks js/data.js for mistakes: node tools/check.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const D = require("../js/data.js");
const ctx = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/geo.js"), "utf8").replace("const GEO", "GEO"), ctx);
const zones = ctx.GEO.zones, err = [];
const bad = (...a) => err.push(a.join(" "));
const expand = t => t.split(/\s+/).flatMap(z => D.GROUPS[z] ? expand(D.GROUPS[z]) : [z]);
const okHold = h => D.POWERS[h] || D.HOLDS[h] || (h.includes("<") && h.split("<").every(p => D.POWERS[p]));
const src = (where, s, need) => { (s || []).forEach(k => D.SOURCES[k] || bad(where, "unknown source", k)); };

zones.forEach(z => D.ZONE_NAMES[z] || bad("zone without a name:", z));
Object.keys(D.ZONE_NAMES).forEach(z => zones.includes(z) || bad("name for a zone that does not exist:", z));
for (const [k, p] of Object.entries(D.POWERS)) {
  ["name", "label", "color", "w", "text"].forEach(f => p[f] || bad("power", k, "has no", f)); src("power " + k, p.src);
}
for (const [k, h] of Object.entries(D.HOLDS)) {
  D.POWERS[h.of] || bad("hold", k, "of unknown power", h.of);
  h.by && !D.POWERS[h.by] && bad("hold", k, "by unknown power", h.by); src("hold " + k, h.src);
}
const state = {}, used = new Set(); let last = -Infinity;
for (const c of D.CHANGES) {
  if (c.y <= last) bad("changes out of order at", c.y); last = c.y;
  const seen = new Set(); let moved = 0;
  for (const [h, t] of Object.entries(c.c)) {
    okHold(h) || bad(c.y, "unknown power", h); used.add(h); h.split("<").forEach(p => used.add(p));
    for (const z of expand(t)) {
      zones.includes(z) || bad(c.y, "unknown zone", z);
      seen.has(z) && bad(c.y, "zone listed twice:", z); seen.add(z);
      if (state[z] === h) bad(c.y, z, "is already", h); else moved++;
      state[z] = h;
    }
  }
  moved || bad(c.y, "changes nothing"); src("change " + c.y, c.s); (c.w && c.t && c.n) || bad(c.y, "needs w, t and n");
}
zones.forEach(z => state[z] || bad("zone never assigned:", z));
Object.values(D.HOLDS).forEach(h => { used.add(h.of); h.by && used.add(h.by); });
[...Object.keys(D.POWERS), ...Object.keys(D.HOLDS)].forEach(k => used.has(k) || bad("never used:", k));
last = -Infinity;
for (const e of D.EVENTS) { if (e.y < last) bad("events out of order at", e.y); last = e.y; (e.w && e.t && e.n) || bad("event", e.y, "incomplete"); src("event " + e.y, e.s); }
for (const c of D.CITIES) {
  zones.includes(c.z) || bad("city", c.id, "in unknown zone", c.z); src("city " + c.id, c.s);
  (c.fix || []).forEach(f => okHold(f[2]) || bad("city", c.id, "unknown power", f[2]));
}
src("today", D.TODAY.s);
D.PERIODS.forEach((p, i) => i && p.y <= D.PERIODS[i - 1].y && bad("periods out of order at", p.y));
if (err.length) { console.log(err.join("\n")); process.exit(1); }
console.log(`OK: ${zones.length} zones, ${Object.keys(D.POWERS).length} powers, ${D.CHANGES.length} dated map changes, ${D.EVENTS.length} events, ${D.CITIES.length} towns`);
module.exports = { titles: [...new Set([...Object.values(D.POWERS), ...Object.values(D.HOLDS), ...D.CHANGES, ...D.EVENTS, ...D.CITIES, ...Object.values(D.LAYERS)].map(x => x.w).filter(Boolean))] };
