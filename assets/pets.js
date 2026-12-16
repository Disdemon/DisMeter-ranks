// The pet tracker (#/field/pets): where to farm the pets you still need, on the game's map, and how far along each is.
// A pet's Insight goes 0 (not owned) -> Level 1 -> Level 2 -> Max, paid in its souls: 5 to unlock, 25 to reach
// Level 2, 75 to reach Max (the client's world_pets / world_petcosts tables). Pets are grouped by genus, as the game
// names them: Cogni, Fera, Natura, Varian, and the Special ones that don't come from souls.
// Kept in this browser (dm-pets-insight); a short code carries it to another browser or shows it to a friend.
(function () {
  "use strict";
  // the data's kind -> the game's genus name and colour
  const GENUS = {
    Intellect: { name: "Cogni", c: "#4F7BFF" }, Feral: { name: "Fera", c: "#FF6B6B" }, Nature: { name: "Natura", c: "#4CC38A" },
    Trans: { name: "Varian", c: "#F2C94C" }, Special: { name: "Special", c: "#7DD8F5" } };
  const ORDER = ["Intellect", "Feral", "Nature", "Trans", "Special"];
  const genus = (k) => GENUS[k] || GENUS.Special;
  const genusName = (k) => genus(k).name;
  const COST = [5, 25, 75], TOP = 3;           // souls for the next level, from 0, 1 and 2; level 3 is Max
  const LEVEL = ["Not owned", "Level 1", "Level 2", "Max"];
  const KEY = "dm-pets-insight", OLD = "dm-pets-owned";
  const SOULS = "dm-pets-souls";  // { petId: souls held toward the next level }, when DisMeter's export said
  const soulsLeft = (l, have = 0) => Math.max(0, COST.slice(l).reduce((a, b) => a + b, 0) - (l < TOP ? have : 0));
  function soulsHeld() { try { return new Map(Object.entries(JSON.parse(localStorage.getItem(SOULS) || "{}")).map(([k, v]) => [+k, v | 0])); } catch { return new Map(); } }
  const fmt = (n) => n.toLocaleString();

  // -- this browser's levels: { petId: level }, the old owned ticks read as Level 1 until something is set
  function levels() {
    try { const raw = localStorage.getItem(KEY);
      if (raw) return new Map(Object.entries(JSON.parse(raw)).map(([k, v]) => [+k, Math.max(0, Math.min(TOP, v | 0))]).filter((x) => x[1])); } catch { /* fall through */ }
    try { return new Map(JSON.parse(localStorage.getItem(OLD) || "[]").map((id) => [+id, 1])); } catch { return new Map(); }
  }
  function save(m, souls) {
    if (souls) localStorage.setItem(SOULS, JSON.stringify(Object.fromEntries([...souls].filter((x) => x[1] > 0))));
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...m].filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]))));
    dispatchEvent(new Event("dm-pets"));
  }
  const ownedCount = (d, m = levels()) => d.pets.filter((p) => (m.get(p[0]) || 0) > 0).length;

  // -- a collection as a code: "i." then two bits a pet in the pet list's order, base64url. A code without the "i."
  // is the old one-bit kind (owned or not): its pets read as Level 1.
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64 = (s) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  function codeOf(d, m) {
    const bytes = new Uint8Array(Math.ceil(d.pets.length / 4));
    d.pets.forEach((p, i) => { bytes[i >> 2] |= (m.get(p[0]) || 0) << ((i & 3) * 2); });
    let n = bytes.length; while (n > 1 && !bytes[n - 1]) n--;
    return "i." + b64(bytes.subarray(0, n));
  }
  // DisMeter's own export ("dmpets:" then id=level or id=level/souls, comma separated): from what the game sent
  // the meter; levels as the game counts them (3 is Max), souls held toward the next level
  function levelsOf(d, code) {
    try {
      const out = new Map();
      if (/^dmpets:/i.test(code)) {
        const known = new Set(d.pets.map((p) => p[0])); out.souls = new Map();
        for (const part of code.slice(7).split(/[,;\s]+/)) {
          const m = part.match(/^(\d+)=(\d+)(?:\/(\d+))?$/); if (!m || !known.has(+m[1])) continue;
          const l = Math.min(TOP, +m[2]); if (l) out.set(+m[1], l);
          if (m[3] && l < TOP) out.souls.set(+m[1], +m[3]);
        }
        return out;
      }
      if (code.startsWith("i.")) {
        const raw = unb64(code.slice(2));
        d.pets.forEach((p, i) => { const l = ((raw.charCodeAt(i >> 2) || 0) >> ((i & 3) * 2)) & 3; if (l) out.set(p[0], l); });
      } else {
        const raw = unb64(code);
        d.pets.forEach((p, i) => { if (((raw.charCodeAt(i >> 3) || 0) >> (i & 7)) & 1) out.set(p[0], 1); });
      }
      return out;
    } catch { return null; }
  }

  let mapLoad = null;
  const loadPetMap = () => mapLoad || (mapLoad = fetch("assets/game/petmap.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch((e) => { mapLoad = null; throw e; }));

  // what a pet still needs, in words
  function status(p, l, have) {
    if (p[3]) return l ? `${LEVEL[l]} · special` : "Not owned · special, not from souls";
    if (l >= TOP) return "Max";
    const to = l ? LEVEL[l + 1] : "unlock";
    return have ? `${LEVEL[l]} · ${Math.min(have, COST[l])}/${COST[l]} souls to ${to}` : `${LEVEL[l]} · ${COST[l]} souls to ${to}`;
  }
  // the level setter: Not owned, 1, 2, Max
  function setter(p, l, onSet, locked) {
    return el("span", { class: "pt-set", role: "group", "aria-label": `${p[1]}'s Insight level` }, ["–", "1", "2", "Max"].map((t, i) =>
      el("button", { type: "button", class: i === l ? "on" : "", text: t, disabled: locked ? "" : null, "aria-pressed": String(i === l),
        title: locked ? LEVEL[i] : `Set to ${LEVEL[i]}`, onclick: (e) => { e.stopPropagation(); onSet(p[0], i); } })));
  }
  const portrait = (p, cls = "") => el("span", { class: "pt-pic " + cls, style: `--gc:${genus(p[2]).c}` },
    [p[5] ? el("img", { src: `assets/game/pet/${p[0]}.webp`, alt: "", loading: "lazy", decoding: "async" }) : null]);

  // -- a pet's farming plan on one map, as the client's route(): its spots in patches (spots within PATCH metres of each
  // other are one patch), each walked as a loop from the Kibelisk nearest it (nearest neighbour, then 2-opt), so you
  // know where to travel to and which way round to go. Biggest patch first.
  const PATCH = 400;
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function route(at, from) {
    at = at.slice();
    for (let i = 0; i < at.length; i++) {
      const here = i ? at[i - 1] : from; let best = i;
      for (let k = i + 1; k < at.length; k++) if (gap(here, at[k]) < gap(here, at[best])) best = k;
      [at[i], at[best]] = [at[best], at[i]];
    }
    if (at.length > 300) return at;
    for (let round = 0, better = true; better && round < 30; round++) {
      better = false;
      for (let i = 0; i + 2 < at.length; i++)
        for (let k = i + 2; k < at.length; k++) {
          if (k + 1 === at.length && i === 0) continue;
          const after = at[(k + 1) % at.length];
          if (gap(at[i], at[k]) + gap(at[i + 1], after) + .01 < gap(at[i], at[i + 1]) + gap(at[k], after)) {
            const mid = at.slice(i + 1, k + 1).reverse(); at.splice(i + 1, mid.length, ...mid); better = true;
          }
        }
    }
    return at;
  }
  const plans = new Map();
  function planOf(M, mapId, id) {
    const key = `${mapId}:${id}`; if (plans.has(key)) return plans.get(key);
    const a = M.pets[id] || [], pts = [];
    for (let i = 0; i < a.length; i += 2) pts.push([a[i], a[i + 1]]);
    // patches: one link at most PATCH apart
    const up = pts.map((_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < pts.length; i++) for (let k = i + 1; k < pts.length; k++) if (gap(pts[i], pts[k]) <= PATCH) up[top(i)] = top(k);
    const groups = new Map();
    pts.forEach((p, i) => { const r = top(i); (groups.get(r) || groups.set(r, []).get(r)).push(p); });
    const out = [...groups.values()].sort((x, y) => y.length - x.length).map((g) => {
      let from = null, far = Infinity;
      for (const [name, x, y] of M.statues) { const d = Math.min(...g.map((p) => gap(p, [x, y]))); if (d < far) { far = d; from = { name, at: [x, y] }; } }
      const loop = route(g, from ? from.at : g[0]);
      let len = 0; for (let i = 0; i < loop.length; i++) { const s = gap(loop[i], loop[(i + 1) % loop.length]); if (s <= PATCH) len += s; }
      return { spots: g.length, loop, len, from, far };
    });
    plans.set(key, out);
    return out;
  }
  // -- hotspots: the places on a map where the most pets you still need are found together (distinct pets within HOT
  // metres), best first and apart from each other, each with its nearest Kibelisk
  const HOT = 250;
  let hotMemo = { key: "", out: [] };
  function hotspots(M, rows, lv, held) {
    const want = rows.filter((p) => !p[3] && (lv.get(p[0]) || 0) < TOP && M.pets[p[0]]);
    const key = M.name + ":" + want.map((p) => p[0] + "." + (lv.get(p[0]) || 0)).join(",");
    if (hotMemo.key === key) return hotMemo.out;
    const C = HOT / 2, cells = new Map(), cellOf = (x, y) => `${Math.floor(x / C)},${Math.floor(y / C)}`;
    for (const p of want) { const a = M.pets[p[0]]; for (let i = 0; i < a.length; i += 2) { const k = cellOf(a[i], a[i + 1]); (cells.get(k) || cells.set(k, []).get(k)).push([p, a[i], a[i + 1]]); } }
    const cand = [];
    for (const k of cells.keys()) {
      const [cx, cy] = k.split(",").map(Number), here = new Map(); let sx = 0, sy = 0, n = 0;
      const ox = (cx + .5) * C, oy = (cy + .5) * C;
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (const [p, x, y] of cells.get(`${cx + dx},${cy + dy}`) || []) {
        if (Math.hypot(x - ox, y - oy) > HOT) continue;
        here.set(p[0], p); sx += x; sy += y; n++;
      }
      if (here.size >= 2) cand.push({ x: sx / n, y: sy / n, pets: [...here.values()], souls: [...here.values()].reduce((a, p) => a + soulsLeft(lv.get(p[0]) || 0, held.get(p[0])), 0) });
    }
    cand.sort((a, b) => b.pets.length - a.pets.length || b.souls - a.souls);
    const out = [];
    for (const c of cand) {
      if (out.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < HOT * 2.4)) continue;
      let far = Infinity; for (const [name, x, y] of M.statues) { const d = Math.hypot(x - c.x, y - c.y); if (d < far) { far = d; c.from = name; c.fromAt = [x, y]; } }
      c.far = far; out.push(c);
      if (out.length >= 5) break;
    }
    // a loop through every spot of its pets inside the ring, from the Kibelisk: one round clears them all
    for (const c of out) {
      const inside = [];
      const stops = new Map();  // spots within 50 m are one stop: the loop is a walk, not a dot to dot
      for (const p of c.pets) { const a = M.pets[p[0]]; for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - c.x, a[i + 1] - c.y) <= HOT) {
        inside.push([a[i], a[i + 1]]); const k = `${Math.floor(a[i] / 50)},${Math.floor(a[i + 1] / 50)}`, s = stops.get(k) || stops.set(k, [0, 0, 0]).get(k);
        s[0] += a[i]; s[1] += a[i + 1]; s[2]++; } }
      c.loop = route([...stops.values()].map((s) => [s[0] / s[2], s[1] / s[2]]), c.fromAt || inside[0]); c.spots = inside.length;
      c.len = c.loop.reduce((t, q, i) => t + gap(q, c.loop[(i + 1) % c.loop.length]), 0);
    }
    hotMemo = { key, out };
    return out;
  }
  const near = (h) => h.far < 600 ? `by ${h.from}` : `${metres(h.far)} from ${h.from}`;  // its Kibelisk, honestly
  const metres = (m) => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;

  // -- the map: a portrait on every spot of the pets in the list, in its genus's ring, thinned out where they crowd;
  // the Kibelisks to find your way. Drag, wheel or pinch; a pet picked lights its spots alone.
  function mapView(o) {
    const canvas = el("canvas", { class: "pm-canvas", role: "img", "aria-label": "Where the pets are found" });
    const tip = el("div", { class: "pm-tip", hidden: true });
    const zoom = el("div", { class: "pm-zoom" }, [
      el("button", { type: "button", "aria-label": "Zoom in", text: "+", onclick: () => zoomAt(W / 2, H / 2, 1.5) }),
      el("button", { type: "button", "aria-label": "Zoom out", text: "−", onclick: () => zoomAt(W / 2, H / 2, 1 / 1.5) }),
      el("button", { type: "button", "aria-label": "Show everything", title: "Show everything", text: "⤢", onclick: () => { o.onPick(0); } })]);
    const kibLegend = el("img", { class: "pm-kib sm", src: "assets/game/item/kibelisk-light.webp", alt: "" });
    const legend = el("div", { class: "pm-legend" }, [...ORDER.map((k) => el("span", {}, [el("i", { style: `--dc:${GENUS[k].c}` }), GENUS[k].name])),
      el("span", {}, [el("i", { class: "boss", style: "--dc:#E8C15A" }), "Field boss"]), el("span", {}, [kibLegend, "Kibelisk"])]);
    const stage = el("div", { class: "pm-stage pt-stage" }, [canvas, tip, zoom, legend]);
    let bossLive = new Map(), cubes = [], cubesOn = true, cubeAt = [], area = null, held = new Map(), M = null, mapId = "", ground = null, rect = null, rows = [], pick = 0, statues = true, lv = new Map();
    let W = 0, H = 0, cx = 0, cy = 0, z = 1, patch = -1, drawn = [], statueAt = [], hover = null, queued = 0;
    const ink = {}, sprites = new Map(), pics = new Map();
    const readInk = () => { const cs = getComputedStyle(stage); ink.ink = cs.getPropertyValue("--ink").trim() || "#eee";
      ink.panel = cs.getPropertyValue("--panel").trim() || "#111"; ink.muted = cs.getPropertyValue("--muted").trim() || "#999"; };
    const later = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; paint(); }); };
    const spots = (id) => (M && M.pets[id]) || [];
    // a pet's marker, drawn once a size
    // a pet's marker, as the client's map draws it: its picture, round, ringed in its genus colour (white when picked,
    // gold with a skull for a field boss's pet), on a soft shadow; made once a size
    const GOLD = "#E8C15A";
    function sprite(p, R, mode) {
      const dpr = devicePixelRatio || 1, k = `${p[0]}:${R}:${mode}:${dpr}`;
      let s = sprites.get(k); if (s) return s;
      let img = pics.get(p[0]);
      if (!img && p[5]) { img = new Image(); img.decoding = "async"; img.src = `assets/game/pet/${p[0]}.webp`; pics.set(p[0], img);
        img.onload = () => { for (const key of [...sprites.keys()]) if (key.startsWith(p[0] + ":")) sprites.delete(key); later(); }; }
      const P = R + 9, size = Math.ceil(P * 2 * dpr); s = document.createElement("canvas"); s.width = s.height = size;
      const g = s.getContext("2d"); g.scale(dpr, dpr); const c = P, ok = img && img.complete && img.naturalWidth;
      g.beginPath(); g.arc(c, c + 1, R + 1.5, 0, Math.PI * 2); g.fillStyle = "rgba(5,7,10,.7)"; g.fill();
      // the art has no background: a light wash of its genus colour behind it, so the creature reads on any map
      g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fillStyle = "#d9dde3"; g.fill();
      g.globalAlpha = .45; g.fillStyle = mode === "boss" ? GOLD : genus(p[2]).c; g.fill(); g.globalAlpha = 1;
      if (ok) { g.save(); g.clip(); const e = R * 1.12; g.drawImage(img, c - e, c - e, e * 2, e * 2); g.restore(); }
      else { g.fillStyle = genus(p[2]).c; g.fill(); }
      g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2);
      g.lineWidth = mode === "n" ? 2 : 2.5; g.strokeStyle = mode === "boss" ? GOLD : mode === "pick" ? "#fff" : genus(p[2]).c; g.stroke();
      if (mode === "boss") {  // a skull on a gold badge at its shoulder
        const mx = c + R * .72, my = c - R * .72;
        g.beginPath(); g.arc(mx, my, 7, 0, Math.PI * 2); g.fillStyle = GOLD; g.fill();
        g.fillStyle = "#1A1408"; g.beginPath(); g.arc(mx, my - 1, 3.6, 0, Math.PI * 2); g.fill(); g.fillRect(mx - 2.2, my + 1, 4.4, 3);
        g.fillStyle = GOLD; g.beginPath(); g.arc(mx - 1.4, my - 1, 1, 0, Math.PI * 2); g.arc(mx + 1.4, my - 1, 1, 0, Math.PI * 2); g.fill();
      }
      if (ok || !p[5]) sprites.set(k, s);
      return s;
    }
    // the Kibelisk statue: the light one in Elyos lands (and Reshanta), the dark one in Asmodian
    const statuePic = { light: Object.assign(new Image(), { src: "assets/game/item/kibelisk-light.webp" }), dark: Object.assign(new Image(), { src: "assets/game/item/kibelisk-dark.webp" }) };
    statuePic.light.onload = statuePic.dark.onload = () => later();
    const cubePic = { gold: Object.assign(new Image(), { src: "assets/game/item/cube-gold.webp" }), red: Object.assign(new Image(), { src: "assets/game/item/cube-red.webp" }) };
    cubePic.gold.onload = cubePic.red.onload = () => later();
    function bounds(ids) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of ids) { const a = spots(id); for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } }
      return isFinite(x0) ? [x0, y0, x1, y1] : null;
    }
    function fit(ids) {
      if (!M || !W) return;
      const b = bounds(ids.length ? ids : Object.keys(M.pets)) || (M.corner ? [M.corner[0], M.corner[1], M.corner[0] + M.part[0], M.corner[1] + M.part[1]] : [0, 0, M.part[0], M.part[1]]);
      const pad = 50; cx = (b[0] + b[2]) / 2; cy = (b[1] + b[3]) / 2;
      z = Math.min(1, Math.max(.02, Math.min((W - pad * 2) / Math.max(120, b[2] - b[0]), (H - pad * 2) / Math.max(120, b[3] - b[1]))));
    }
    const sx = (x) => W / 2 + (x - cx) * z, sy = (y) => H / 2 + (y - cy) * z;
    function zoomAt(px, py, by) {
      const wx = cx + (px - W / 2) / z, wy = cy + (py - H / 2) / z;
      z = Math.min(6, Math.max(.02, z * by)); cx = wx - (px - W / 2) / z; cy = wy - (py - H / 2) / z; paint();
    }
    function size() {
      const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      if (!r.width) return false;
      W = r.width; H = r.height; canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }
    function paint() {
      if (!M || (!W && !size())) return;
      readInk();
      const g = canvas.getContext("2d"), light = document.documentElement.dataset.theme === "light";
      g.clearRect(0, 0, W, H);
      if (ground && ground.complete && ground.naturalWidth) {
        g.globalAlpha = light ? .6 : .8; g.imageSmoothingQuality = "high";
        g.drawImage(ground, sx(rect[0]), sy(rect[1]), rect[2] * z, rect[3] * z); g.globalAlpha = 1;
      } else {
        const step = z > .3 ? 100 : 500; g.strokeStyle = ink.ink; g.globalAlpha = .07; g.lineWidth = 1;
        const [w0, h0] = M.part, ox = M.corner ? M.corner[0] : 0, oy = M.corner ? M.corner[1] : 0;
        for (let x = 0; x <= w0; x += step) { g.beginPath(); g.moveTo(sx(ox + x), sy(oy)); g.lineTo(sx(ox + x), sy(oy + h0)); g.stroke(); }
        for (let y = 0; y <= h0; y += step) { g.beginPath(); g.moveTo(sx(ox), sy(oy + y)); g.lineTo(sx(ox + w0), sy(oy + y)); g.stroke(); }
        g.globalAlpha = 1;
      }
      // the pets: every spot of every pet in the list, as NotMeter shows them; a picked pet alone, larger and ringed white;
      // a field boss's pets on top, in gold
      const R = Math.max(9.5, Math.min(16, 6 + z * 16)) + (pick ? 2 : 0);
      drawn = []; statueAt = [];
      const lay = (p, mode, r) => {
        const a = spots(p[0]), sp = sprite(p, r, mode), P = r + 9, cell = r * 1.6, own = new Set(), put = [];
        for (let i = 0; i < a.length; i += 2) {
          const X = sx(a[i]), Y = sy(a[i + 1]); if (X < -P || Y < -P || X > W + P || Y > H + P) continue;
          const key = Math.floor(X / cell) * 100003 + Math.floor(Y / cell);  // a pet over itself says nothing more: once a patch
          if (own.has(key)) continue; own.add(key);
          g.drawImage(sp, X - P, Y - P, P * 2, P * 2); drawn.push([p, X, Y]); put.push([X, Y]);
        }
        return put;
      };
      const shown = pick ? rows.filter((p) => p[0] === pick) : rows;
      if (pick && M.pets[pick]) {  // the loops: from the Kibelisk (dashed), then round the patch
        g.lineJoin = "round"; g.lineCap = "round";
        for (const [n, pt] of planOf(M, mapId, pick).entries()) {
          const L = pt.loop, focus = patch < 0 || patch === n;
          g.globalAlpha = focus ? 1 : .35;
          if (pt.from && pt.far < 1500) {
            g.setLineDash([5, 6]); g.strokeStyle = "rgba(191,234,248,.9)"; g.lineWidth = 2;
            g.beginPath(); g.moveTo(sx(pt.from.at[0]), sy(pt.from.at[1])); g.lineTo(sx(L[0][0]), sy(L[0][1])); g.stroke(); g.setLineDash([]);
          }
          for (const [w, c] of [[5, "rgba(5,7,10,.55)"], [2.2, "rgba(255,255,255,.85)"]]) {
            g.strokeStyle = c; g.lineWidth = w; g.beginPath();
            for (let i = 0; i < L.length && L.length > 1; i++) {
              const p0 = L[i], p1 = L[(i + 1) % L.length]; if (L.length === 2 && i === 1) break;
              if (gap(p0, p1) > PATCH) continue;
              g.moveTo(sx(p0[0]), sy(p0[1])); g.lineTo(sx(p1[0]), sy(p1[1]));
            }
            g.stroke();
          }
        }
        g.globalAlpha = 1;
      }
      for (const p of shown) if (!o.bossPets.has(p[0])) lay(p, pick ? "pick" : "n", R);
      // the Kibelisks: the game's statue, named once close enough to read
      if (statues) {
        const pic = Math.floor(+mapId / 100) === 11 ? statuePic.dark : statuePic.light, r = z < .3 ? 14 : 19, ok = pic.complete && pic.naturalWidth;
        g.font = "700 12px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        for (const [name, x, y] of M.statues) {
          const X = sx(x), Y = sy(y); if (X < -80 || Y < -30 || X > W + 80 || Y > H + 40) continue;
          g.beginPath(); g.arc(X, Y + 1, r * .8, 0, Math.PI * 2); g.fillStyle = "rgba(5,7,10,.55)"; g.fill();
          if (ok) g.drawImage(pic, pic.naturalWidth * .1, 0, pic.naturalWidth * .8, pic.naturalHeight * .8, X - r, Y - r, r * 2, r * 2);
          else { g.fillStyle = "#7DD8F5"; g.beginPath(); g.moveTo(X, Y - 7); g.lineTo(X + 7, Y); g.lineTo(X, Y + 7); g.lineTo(X - 7, Y); g.fill(); }
          statueAt.push([name, X, Y, r]);
          if (z >= .45) {
            const nw = g.measureText(name).width;
            g.fillStyle = light ? "rgba(255,255,255,.9)" : "rgba(17,19,23,.85)"; g.beginPath(); g.roundRect(X - nw / 2 - 6, Y + r + 4, nw + 12, 18, 5); g.fill();
            g.fillStyle = light ? "#1d5d74" : "#BFEAF8"; g.fillText(name, X, Y + r + 13.5);
          }
        }
        g.textBaseline = "alphabetic";
      }
      if (area && !pick && area.loop && area.loop.length > 1) {  // the hotspot's round, from its Kibelisk
        const L = area.loop; g.lineJoin = "round"; g.lineCap = "round";
        if (area.fromAt && area.far < 1500) { g.setLineDash([5, 6]); g.strokeStyle = "rgba(191,234,248,.9)"; g.lineWidth = 2;
          g.beginPath(); g.moveTo(sx(area.fromAt[0]), sy(area.fromAt[1])); g.lineTo(sx(L[0][0]), sy(L[0][1])); g.stroke(); g.setLineDash([]); }
        for (const [w, c] of [[4.5, "rgba(5,7,10,.6)"], [2, "rgba(255,255,255,.95)"]]) {
          g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(sx(L[0][0]), sy(L[0][1]));
          for (let i = 1; i <= L.length; i++) g.lineTo(sx(L[i % L.length][0]), sy(L[i % L.length][1]));
          g.stroke();
        }
      }
      // the Hidden Cubes players have found: one turns up there now and then
      cubeAt = [];
      if (cubesOn) for (const c of cubes) {
        const X = sx(c[0]), Y = sy(c[1]), r = z < .3 ? 8 : 11; if (X < -r || Y < -r || X > W + r || Y > H + r) continue;
        const pic = cubePic[c[2]] || cubePic.gold;
        g.fillStyle = "rgba(17,19,23,.92)"; g.strokeStyle = "#58A6FF"; g.lineWidth = 1.5;
        g.beginPath(); g.roundRect(X - r, Y - r, r * 2, r * 2, 5); g.fill(); g.stroke();
        if (pic.complete && pic.naturalWidth) g.drawImage(pic, X - r + 1, Y - r + 1, r * 2 - 2, r * 2 - 2);
        cubeAt.push([c, X, Y, r]);
      }
      // a field boss's pet: its boss's time on your server under it, when the server knows it
      const now = Date.now();
      g.font = "700 11px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      for (const p of shown) if (o.bossPets.has(p[0])) for (const [X, Y] of lay(p, "boss", 15)) {
        const r = bossLive.get(p[0]); if (!r || (!r.up && r.at <= now)) continue;
        const t = r.up ? "Up now" : `in ${o.left((r.at - now) / 1000)}`, w = g.measureText(t).width + 12;
        g.fillStyle = r.up ? "#2ea043" : "rgba(17,19,23,.92)"; g.beginPath(); g.roundRect(X - w / 2, Y + 18, w, 17, 8); g.fill();
        if (!r.up) { g.strokeStyle = GOLD; g.lineWidth = 1; g.stroke(); }
        g.fillStyle = r.up ? "#fff" : GOLD; g.fillText(t, X, Y + 26.5);
      }
      g.textBaseline = "alphabetic";
      if (area) {  // a hotspot: a ring round it
        const X = sx(area.x), Y = sy(area.y), r = Math.max(24, HOT * z);
        g.setLineDash([8, 6]); g.lineWidth = 2.5; g.strokeStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(X, Y, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        g.fillStyle = "rgba(255,255,255,.06)"; g.fill();
      }
      if (hover && typeof hover[0] !== "string") { g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(hover[1], hover[2], R + 4, 0, Math.PI * 2); g.stroke(); }
    }
    function nearest(px, py) {
      let best = null, bd = 18 * 18;
      for (const h of drawn) { const dd = (h[1] - px) ** 2 + (h[2] - py) ** 2; if (dd <= bd) { bd = dd; best = h; } }  // the last drawn is on top
      if (best) return best;
      for (const [name, X, Y, r] of statueAt) if (Math.abs(px - X) + Math.abs(py - Y) < r + 3) return ["k", X, Y, name];
      for (const [c, X, Y, r] of cubeAt) if (Math.abs(px - X) < r + 2 && Math.abs(py - Y) < r + 2) return ["c", X, Y, c];
      return null;
    }
    // moving about: drag, wheel, pinch; a tap on a portrait picks its pet
    const pts = new Map(); let pinch = 0, moved = 0;
    canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); moved = 0; canvas.classList.add("drag"); });
    canvas.addEventListener("pointermove", (e) => {
      const was = pts.get(e.pointerId);
      if (was) {
        if (pts.size === 2) {
          const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
          pts.set(e.pointerId, [e.offsetX, e.offsetY]);
          const [c, f] = [...pts.values()], d1 = Math.hypot(c[0] - f[0], c[1] - f[1]);
          if (d0 > 0) zoomAt((c[0] + f[0]) / 2, (c[1] + f[1]) / 2, d1 / d0); pinch = 1;
        } else { moved += Math.abs(e.offsetX - was[0]) + Math.abs(e.offsetY - was[1]); cx -= (e.offsetX - was[0]) / z; cy -= (e.offsetY - was[1]) / z; pts.set(e.pointerId, [e.offsetX, e.offsetY]); paint(); }
        tip.hidden = true; return;
      }
      const n = nearest(e.offsetX, e.offsetY);
      if (n !== hover) { hover = n; paint(); }
      if (!n) { tip.hidden = true; return; }
      if (n[0] === "c") {
        tip.replaceChildren(el("img", { class: "pm-kib", src: `assets/game/item/cube-${n[3][2] === "red" ? "red" : "gold"}.webp`, alt: "" }),
          el("div", {}, [el("b", { text: "Hidden Cube" }), el("span", { text: "found here by DisMeter players: one turns up now and then" })]));
        tip.hidden = false; tip.style.left = `${Math.max(4, Math.min(n[1] + 16, W - 240))}px`; tip.style.top = `${Math.max(4, Math.min(n[2] + 16, H - 76))}px`;
        return;
      }
      if (n[0] === "k") {
        tip.replaceChildren(el("img", { class: "pm-kib", src: `assets/game/item/kibelisk-${Math.floor(+mapId / 100) === 11 ? "dark" : "light"}.webp`, alt: "" }),
          el("div", {}, [el("b", { text: n[3] }), el("span", { text: "Kibelisk · quick travel" })]));
        tip.hidden = false; tip.style.left = `${Math.max(4, Math.min(n[1] + 16, W - 240))}px`; tip.style.top = `${Math.max(4, Math.min(n[2] + 16, H - 76))}px`;
        return;
      }
      const p = n[0], here = p[4].find((w) => String(w[0]) === String(mapId)), l = lv.get(p[0]) || 0;
      tip.replaceChildren(portrait(p, "sm"), el("div", {}, [el("b", { text: p[1] }), el("span", { text: `${genusName(p[2])} · ${status(p, l, held.get(p[0]))}` }),
        here ? el("span", { class: "muted", text: `From ${here[1]}` }) : null]));
      tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(n[1] + 16, W - 240))}px`; tip.style.top = `${Math.max(4, Math.min(n[2] + 16, H - 76))}px`;
    });
    const up = (e) => { pts.delete(e.pointerId); if (!pts.size) { canvas.classList.remove("drag"); pinch = 0; } };
    canvas.addEventListener("pointerup", (e) => {
      const tap = !pinch && moved < 6; up(e);
      if (tap) { const n = nearest(e.offsetX, e.offsetY); if (n && n[0] !== "k" && n[0] !== "c") o.onPick(n[0][0] === pick ? 0 : n[0][0]); }
    });
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", () => { if (hover) { hover = null; paint(); } tip.hidden = true; });
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.pow(1.2, -Math.sign(e.deltaY))); }, { passive: false });
    canvas.addEventListener("dblclick", (e) => zoomAt(e.offsetX, e.offsetY, 2));
    let fitNext = true;
    const ro = new ResizeObserver(() => { if (!stage.isConnected) return; if (size()) { if (fitNext) { fit(pick ? [pick] : rows.map((p) => p[0])); fitNext = false; } paint(); } });
    ro.observe(stage);
    const mo = new MutationObserver(() => { if (!stage.isConnected) { mo.disconnect(); ro.disconnect(); return; } sprites.clear(); paint(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return {
      node: stage,
      show(pm, id, list, picked, opts) {
        const changed = id !== mapId;
        if (changed) {
          mapId = id; M = pm.maps[id]; rect = M.corner && GAME.maps[id] ? GAME.maps[id] : null;
          ground = rect ? Object.assign(new Image(), { src: `assets/game/map/${id}.webp` }) : null;
          if (ground) ground.onload = later;
          canvas.setAttribute("aria-label", `Where the pets are found on ${M.name}`);
          kibLegend.src = `assets/game/item/kibelisk-${Math.floor(+id / 100) === 11 ? "dark" : "light"}.webp`;
        }
        const repick = picked !== pick;
        if (changed || repick) patch = -1;
        const reArea = (opts.area || null) !== area;
        cubes = opts.cubes || []; cubesOn = opts.cubesOn !== false; bossLive = opts.live || new Map();
        rows = list; pick = picked; statues = opts.statues; lv = opts.levels; held = opts.held; area = opts.area || null;
        if (reArea && area && !pick && W) {  // the ring and its Kibelisk in view
          const fx = area.fromAt && area.far < 1500 ? area.fromAt : [area.x, area.y];
          const x0 = Math.min(area.x - HOT, fx[0]), x1 = Math.max(area.x + HOT, fx[0]), y0 = Math.min(area.y - HOT, fx[1]), y1 = Math.max(area.y + HOT, fx[1]);
          z = Math.min(1.2, Math.max(.02, Math.min((W - 80) / (x1 - x0), (H - 140) / (y1 - y0)))); cx = (x0 + x1) / 2; cy = (y0 + y1) / 2 + 20 / z; paint(); return;
        }
        if (changed || repick || (reArea && !area)) { if (W) fit(pick ? [pick] : rows.map((p) => p[0])); else fitNext = true; }
        paint();
      },
      // one patch of the picked pet: lit, and the view on it and its Kibelisk
      // once a second: only when a boss's countdown is on the map
      tick() { if (rows.some((p) => o.bossPets.has(p[0]) && bossLive.has(p[0]) && M && M.pets[p[0]])) paint(); },
      patch(n) {
        patch = n; const pt = M && pick ? planOf(M, mapId, pick)[n] : null;
        if (pt && W) {
          const xs = pt.loop.map((p) => p[0]).concat(pt.from && pt.far < 1500 ? [pt.from.at[0]] : []), ys = pt.loop.map((p) => p[1]).concat(pt.from && pt.far < 1500 ? [pt.from.at[1]] : []);
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          z = Math.min(1.2, Math.max(.02, Math.min((W - 120) / Math.max(150, x1 - x0), (H - 170) / Math.max(150, y1 - y0))));
          cx = (x0 + x1) / 2; cy = (y0 + y1) / 2 + 22 / z;  // a little up: the legend and the statue's name below
        }
        paint();
      },
    };
  }

  // -- the tracker
  function panel(d, ctx) {
    const want = location.hash.match(/^#\/field\/pet\/(\d+)/);
    const theirs = location.hash.match(/^#\/field\/pets\/(i\.[A-Za-z0-9_-]+|[A-Za-z0-9_-]{4,})/);
    const other = theirs && theirs[1] !== "map" ? levelsOf(d, theirs[1]) : null;  // someone else's, to look at
    let mine = levels(), mineSouls = soulsHeld();
    const lvOf = () => other || mine;
    const heldOf = () => other ? other.souls || new Map() : mineSouls;
    const byId = new Map(d.pets.map((p) => [p[0], p]));
    const byBoss = new Map(d.bosses.filter((b) => b[4]).map((b) => [b[4], b]));
    const homeMap = ctx.server < 2000 ? "1010" : "1110";
    const away = ctx.server < 2000 ? [1110, 1111] : [1010, 1011];
    let pm = null, mapId = homeMap, insight = "left", genusOn = new Set(), find = "", pick = want ? +want[1] : 0, statues = true;
    let live = new Map(), hot = null, cardsWere = "";  // hot: the hotspot looked at, its pets alone in the list

    const setLevel = (id, l) => {
      if (other) return;
      mine = levels(); mineSouls = soulsHeld(); l ? mine.set(id, l) : mine.delete(id);
      mineSouls.delete(id);  // the souls counted were toward the old level
      save(mine, mineSouls); draw();
    };
    const passes = (p, lv, q) => {
      const l = lv.get(p[0]) || 0;
      if (insight === "left" ? l >= TOP : insight === "max" ? l < TOP : l !== +insight) return false;
      if (genusOn.size && !genusOn.has(p[2])) return false;
      return !q || p[1].toLowerCase().includes(q) || p[4].some((w) => w[1].toLowerCase().includes(q));
    };

    // the controls
    const tabs = el("div", { class: "pt-tabs", role: "tablist", "aria-label": "Map" });
    const others = el("select", { class: "srv pt-other", "aria-label": "Other locations" });
    const levelSeg = el("div", { class: "seg", role: "group", "aria-label": "Insight" }, [["left", "Still to level"], ["0", "Not owned"], ["1", "Level 1"], ["2", "Level 2"], ["max", "Max"]].map(([k, t]) =>
      el("button", { class: "seg-b" + (k === insight ? " on" : ""), "data-k": k, type: "button", text: t, onclick: () => { insight = k; for (const x of levelSeg.children) x.classList.toggle("on", x.dataset.k === k); draw(); } })));
    const chips = el("div", { class: "pt-genus", role: "group", "aria-label": "Genus" }, ORDER.map((k) =>
      el("button", { class: "pt-chip", type: "button", "data-k": k, "aria-pressed": "false", style: `--gc:${GENUS[k].c}`, onclick: (e) => {
        genusOn.has(k) ? genusOn.delete(k) : genusOn.add(k); e.currentTarget.setAttribute("aria-pressed", String(genusOn.has(k))); draw(); } },
      [el("i"), GENUS[k].name])));
    let finds = [], cubesOn = true;  // the Hidden Cube spots the server has (shared/all.json.gz)
    const cubeBox = el("input", { type: "checkbox", checked: "" });
    cubeBox.addEventListener("change", () => { cubesOn = cubeBox.checked; draw(); });
    const cubeLabel = el("label", { class: "pt-kib pt-cubes", hidden: true }, [cubeBox, "Hidden Cubes"]);
    const kib = el("input", { type: "checkbox", checked: "" });
    kib.addEventListener("change", () => { statues = kib.checked; draw(); });
    const search = el("input", { type: "search", class: "pet-find", placeholder: "Find a pet or a monster", "aria-label": "Find a pet" });
    let wait = 0;
    search.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(() => { find = search.value.trim().toLowerCase(); draw(); }, 150); });
    const listHead = el("div", { class: "pt-lh" }), list = el("div", { class: "pt-list" });
    const hint = el("p", { class: "pt-hint", hidden: true });
    const hotBar = el("div", { class: "pt-hot" });
    const view = mapView({ left: ctx.left, bossPets: new Set(byBoss.keys()), onPick: (id) => { pick = id; draw(); if (id) { const r = list.querySelector(`[data-id="${id}"]`); if (r) r.scrollIntoView({ block: "nearest" }); } } });
    const prog = el("div", { class: "pt-prog" }), grid = el("div", { class: "pets pt-cards" }), cardsCount = el("span", { class: "sub" });

    const liveEl = (id) => {
      const r = live.get(id); if (!r) return null;
      const now = Date.now();
      return r.up ? el("span", { class: "pc-live up" }, [el("span", { class: "dot", text: "●" }), `${r.name} is up`])
        : r.at > now ? el("span", { class: "pc-live due", "data-id": id }, [el("span", { class: "dot", text: "◷" }), `${r.name} back in ${ctx.left((r.at - now) / 1000)}`]) : null;
    };
    function row(p, lv) {
      const l = lv.get(p[0]) || 0, here = p[4].find((w) => String(w[0]) === String(mapId)), n = ((pm.maps[mapId].pets[p[0]] || []).length / 2);
      return el("div", { class: "pt-row" + (p[0] === pick ? " on" : "") + (l >= TOP ? " max" : ""), "data-id": p[0], role: "button", tabindex: "0",
        "aria-pressed": String(p[0] === pick), onclick: () => { pick = pick === p[0] ? 0 : p[0]; draw(); },
        onkeydown: (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); e.currentTarget.click(); } } }, [
        portrait(p),
        el("span", { class: "pt-nm" }, [el("b", { text: p[1] }),
          el("span", { class: "pt-st" + (l ? "" : " no") }, [el("i", { class: "pt-dot", style: `--gc:${genus(p[2]).c}` }), `${genusName(p[2])} · ${status(p, l, heldOf().get(p[0]))}`]),
          here ? el("span", { class: "muted", text: `From ${here[1]}` }) : null, liveEl(p[0])]),
        el("span", { class: "pt-n", title: `${n} spots on this map` }, [el("b", { text: String(n) }), el("span", { text: n === 1 ? "spot" : "spots" })]),
        setter(p, l, setLevel, !!other),
        p[0] === pick ? planEl(p) : null]);
    }
    // the picked pet's patches: how many spots, the loop's length, and the Kibelisk to travel to
    function planEl(p) {
      const pl = planOf(pm.maps[mapId], mapId, p[0]); if (!pl.length) return null;
      const box = el("div", { class: "pt-plan", onclick: (e) => e.stopPropagation() }, [
        el("span", { class: "pt-plan-h", text: pl.length === 1 ? "One patch" : `${pl.length} patches · tap one to go to it` }),
        ...pl.slice(0, 6).map((pt, n) => el("button", { type: "button", class: "pt-patch", onclick: (e) => {
          for (const b of box.querySelectorAll(".pt-patch")) b.classList.toggle("on", b === e.currentTarget);
          view.patch(n); } }, [
          el("b", { text: `${pt.spots} spot${pt.spots === 1 ? "" : "s"}` }),
          el("span", { text: pt.len ? `loop ${metres(pt.len)}` : "one spot" }),
          pt.from ? el("span", { class: "pt-from", title: `The nearest Kibelisk, ${metres(pt.far)} from the patch` }, [kibIcon(), `${pt.from.name} · ${metres(pt.far)}`]) : null])),
        pl.length > 6 ? el("span", { class: "muted", text: `and ${pl.length - 6} small one${pl.length - 6 === 1 ? "" : "s"} more` }) : null]);
      return box;
    }
    const kibIcon = () => el("img", { class: "pm-kib sm", alt: "", src: `assets/game/item/kibelisk-${Math.floor(+mapId / 100) === 11 ? "dark" : "light"}.webp` });
    function card(p, lv) {
      const l = lv.get(p[0]) || 0, boss = byBoss.get(p[0]);
      const whereText = p[4].length ? p[4].map((w) => `${d.maps[w[0]] || w[0]}: ${w[1]}`).join(" · ") : p[3] ? "Not from monsters" : "";
      const onMap = pm ? p[4].filter((w) => pm.maps[w[0]] && pm.maps[w[0]].pets[p[0]]) : [];
      return el("div", { class: "pet pt-card" + (l ? " own" : "") + (l >= TOP ? " max" : "") + (want && +want[1] === p[0] ? " picked" : ""), id: `pet-${p[0]}` }, [
        portrait(p, "lg"),
        el("div", { class: "pet-tx" }, [el("b", { text: p[1] }),
          el("span", { class: "pet-kind" }, [el("i", { class: "pt-dot", style: `--gc:${genus(p[2]).c}` }), `${genusName(p[2])}${boss ? " · field boss" : ""}`]),
          el("span", { class: "pet-where", title: whereText, text: whereText }), liveEl(p[0]),
          el("span", { class: "pt-cardfoot" }, [setter(p, l, setLevel, !!other),
            onMap.length ? el("button", { class: "pc-where", type: "button", title: "Show it on the map", "aria-label": `${p[1]} on the map`, onclick: () => {
              const m = onMap.find((w) => !away.includes(+w[0])) || onMap[0]; mapId = String(m[0]); pick = p[0];
              if (insight !== "left" && insight !== String(Math.min(l, 2)) && !(insight === "max" && l >= TOP)) { insight = "left"; for (const x of levelSeg.children) x.classList.toggle("on", x.dataset.k === "left"); }
              draw(); view.node.scrollIntoView({ block: "center", behavior: "smooth" }); } }, [pinIcon()]) : null])]),
        boss && window.DMAlarms && l < TOP ? DMAlarms.bell(`fb:${boss[0]}`, boss[3], "sm") : null]);
    }

    function draw() {
      const lv = lvOf(), q = find;
      const match = d.pets.filter((p) => passes(p, lv, q));
      // progress by genus: owned, at Max, and the souls still to farm
      const bar = (label, c, of) => {
        const own = of.filter((p) => (lv.get(p[0]) || 0) > 0).length, max = of.filter((p) => (lv.get(p[0]) || 0) >= TOP).length;
        return el("div", { class: "pt-bar" }, [el("span", { class: "pt-k" }, [c ? el("i", { class: "pt-dot", style: `--gc:${c}` }) : null, label]),
          el("span", { class: "pt-track", title: `${own} owned, ${max} at Max, of ${of.length}` }, [
            el("span", { class: "own", style: `width:${(own / (of.length || 1)) * 100}%;${c ? `--gc:${c}` : ""}` }),
            el("span", { class: "max", style: `width:${(max / (of.length || 1)) * 100}%;${c ? `--gc:${c}` : ""}` })]),
          el("b", { class: "n", text: `${own}/${of.length}` }), el("span", { class: "n muted", text: `${max} Max` })]);
      };
      const owned = ownedCount(d, lv), maxed = d.pets.filter((p) => (lv.get(p[0]) || 0) >= TOP).length;
      const souls = d.pets.filter((p) => !p[3]).reduce((a, p) => a + soulsLeft(lv.get(p[0]) || 0, heldOf().get(p[0])), 0);
      prog.replaceChildren(
        el("div", { class: "pt-big" }, [
          el("div", {}, [el("b", { text: String(owned) }), el("span", { class: "muted", text: ` / ${d.pets.length} owned` })]),
          el("div", {}, [el("b", { text: String(maxed) }), el("span", { class: "muted", text: " at Max" })]),
          el("div", {}, [el("b", { text: fmt(souls) }), el("span", { class: "muted", text: " souls to go" })])]),
        ...ORDER.map((k) => bar(GENUS[k].name, GENUS[k].c, d.pets.filter((p) => p[2] === k))));
      // the cards and the totals change with levels and filters, not with what the map looks at: built again only then
      const cardKey = [insight, [...genusOn].join(), q, JSON.stringify([...lv]), JSON.stringify([...heldOf()]), live.size, !!pm].join("|");
      if (cardKey !== cardsWere) { cardsWere = cardKey;
        grid.replaceChildren(...(match.length ? match.map((p) => card(p, lv)) : [el("p", { class: "muted", text: insight === "left" ? "Every pet here is at Max. ✓" : "No pets match." })])); }
      cardsCount.textContent = `${match.length} shown`;
      if (!pm) return;
      // the map tabs: the big three, then the rest in one
      const ids = Object.keys(pm.maps), big = ["1010", "1110", "20"].filter((x) => pm.maps[x]), rest = ids.filter((x) => !big.includes(x));
      if (!pm.maps[mapId]) mapId = big[0] || ids[0];
      const on = (m) => match.filter((p) => pm.maps[m].pets[p[0]]);
      tabs.replaceChildren(...big.map((m) => tab(m, pm.maps[m].name, on(m))),
        ...(rest.length ? [tab(rest.includes(mapId) ? mapId : rest[0], "Other locations", rest.flatMap(on), rest)] : []));
      others.hidden = !rest.includes(mapId);
      others.replaceChildren(...rest.map((m) => el("option", { value: m, text: `${pm.maps[m].name} (${on(m).length})` })));
      if (rest.includes(mapId)) others.value = mapId;
      // the list and the map
      const rows = on(mapId).sort((a, b) => ((lv.get(a[0]) || 0) - (lv.get(b[0]) || 0)) || (pm.maps[mapId].pets[b[0]].length - pm.maps[mapId].pets[a[0]].length) || a[1].localeCompare(b[1]));
      const spotsHere = hotspots(pm.maps[mapId], rows, lv, heldOf());
      if (hot) hot = spotsHere.find((h) => h.x === hot.x && h.y === hot.y) || null;
      hotBar.replaceChildren(...(spotsHere.length ? [el("span", { class: "pt-fl", text: "Hotspots" }), ...spotsHere.map((h) =>
        el("button", { type: "button", class: "pt-hs" + (hot === h ? " on" : ""), "aria-pressed": String(hot === h),
          title: `${h.pets.map((p) => p[1]).join(", ")}${h.from ? ` · ${metres(h.far)} from the Kibelisk ${h.from}` : ""}`,
          onclick: () => { hot = hot === h ? null : h; pick = 0; draw(); } }, [
          el("span", { class: "pt-hs-pics" }, h.pets.slice(0, 5).map((p) => portrait(p, "xs"))),
          el("span", { class: "pt-hs-tx" }, [el("b", { text: `${h.pets.length} pets` }), el("span", { text: `${h.from ? `${near(h)} · ` : ""}loop ${metres(h.len)}` })])]))] : []));
      hotBar.hidden = !spotsHere.length;
      if (hot) { const ids = new Set(hot.pets.map((p) => p[0])); rows.splice(0, rows.length, ...rows.filter((p) => ids.has(p[0]))); }
      if (pick && !rows.some((p) => p[0] === pick)) pick = 0;
      const spots = rows.reduce((a, p) => a + pm.maps[mapId].pets[p[0]].length / 2, 0);
      listHead.replaceChildren(el("span", {}, ["Pets ", el("b", { text: String(rows.length) })]), el("span", {}, ["Locations ", el("b", { text: fmt(spots) })]),
        ...(pick || hot ? [el("button", { type: "button", class: "pt-clear", text: hot && !pick ? "Leave the hotspot" : "Show all", onclick: () => { if (pick) pick = 0; else hot = null; draw(); } })] : []));
      list.replaceChildren(...(rows.length ? rows.map((p) => row(p, lv)) : [el("p", { class: "muted pt-empty", text: insight === "left" ? "Nothing left to level on this map. ✓" : "No pets match on this map." })]));
      hint.hidden = !!other || lv.size > 0;
      hint.textContent = "Set each pet's Insight level (– 1 2 Max) as you go: pets at Max drop off the map, and the list keeps the ones that need the most at the top.";
      const kinds = pm.cubes || {}, M0 = pm.maps[mapId];
      const cubesHere = M0.corner ? finds.filter((f) => String(f[0]) === String(mapId) && kinds[f[1]]).map((f) => [f[2], f[3], kinds[f[1]]]) : [];
      cubeLabel.hidden = !cubesHere.length; cubeLabel.lastChild.textContent = `Hidden Cubes (${cubesHere.length})`;
      view.show(pm, mapId, rows, pick, { statues, levels: lv, held: heldOf(), area: hot, cubes: cubesHere, cubesOn, live });
    }
    function tab(m, label, ps, group) {
      const selected = group ? group.includes(mapId) : m === mapId;
      const souls = ps.filter((p) => !p[3] && !away.includes(+m)).reduce((a, p) => a + soulsLeft(lvOf().get(p[0]) || 0, heldOf().get(p[0])), 0);
      return el("button", { class: "pt-tab" + (selected ? " on" : ""), role: "tab", type: "button", "aria-selected": String(selected),
        onclick: () => { if (mapId !== m) { mapId = m; pick = 0; hot = null; draw(); } } }, [
        el("b", { text: label }), el("span", { class: "muted", text: `${ps.length} pet${ps.length === 1 ? "" : "s"}${souls && !group ? ` · ${fmt(souls)} souls` : ""}` })]);
    }
    others.addEventListener("change", () => { mapId = others.value; pick = 0; hot = null; draw(); });

    // carry it: a link to show a friend, a code for another browser, and taking one in
    const said = el("span", { class: "muted pc-said", role: "status" });
    const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); said.textContent = `${what} copied`; } catch { prompt(`Copy the ${what.toLowerCase()}`, text); } };
    const tools = other ? el("div", { class: "pt-tools" }, [el("span", { class: "pc-them", text: "You're looking at someone else's pets." }),
      el("button", { class: "seg-b", type: "button", text: "Make it mine", title: "Replace your levels with these", onclick: () => {
        if (!confirm("Replace your pet levels in this browser with these?")) return;
        save(other, other.souls || new Map()); location.hash = "#/field/pets"; } }),
      el("a", { class: "seg-b", href: "#/field/pets", text: "Back to mine" })])
      : el("div", { class: "pt-tools" }, [
        el("button", { class: "seg-b", type: "button", text: "Share", title: "A link that shows your pets to a friend", onclick: () => copy(`${location.origin}${location.pathname}#/field/pets/${codeOf(d, levels())}`, "Link") }),
        el("button", { class: "seg-b", type: "button", text: "Copy code", title: "To bring your levels to another browser", onclick: () => copy(codeOf(d, levels()), "Code") }),
        el("button", { class: "seg-b", type: "button", text: "Import", title: "Paste a code from Copy code or a shared link", onclick: () => {
          let c = (prompt("Paste DisMeter's pet export, a pet code, or a shared link") || "").trim(); if (!c) return;
          const m = c.match(/#\/field\/pets\/([^/?#\s]+)/); if (m) c = m[1];
          const ours = /^dmpets:/i.test(c), got = (ours || /^(i\.)?[A-Za-z0-9_-]+$/.test(c)) && levelsOf(d, c);
          if (!got || (ours && !got.size && !got.souls.size)) { said.textContent = "That isn't a pet code"; return; }
          if (!confirm(`Replace your levels with these (${got.size} pets owned${ours ? `, souls for ${got.souls.size}` : ""})?`)) return;
          mineSouls = got.souls || new Map(); save(got, mineSouls); mine = got; draw();
          said.textContent = `${got.size} pets taken in${ours ? " from DisMeter" : ""}`; } }),
        said]);

    const node = el("div", { class: "pt" }, [
      el("section", { class: "panel pt-where" }, [
        el("div", { class: "hd" }, [el("span", { text: other ? "Their pets: where to farm next" : "Where to farm next" }),
          el("span", { class: "sub", text: "every spot the game puts each pet, for the ones still short of Max" }), el("span", { class: "spacer" }), tools]),
        el("div", { class: "bd" }, [
          el("div", { class: "pt-mapbar" }, [tabs, others]),
          el("div", { class: "pt-filters" }, [el("span", { class: "pt-fl", text: "Insight" }), levelSeg, el("span", { class: "pt-fl", text: "Genus" }), chips,
            el("label", { class: "pt-kib" }, [kib, "Kibelisks"]), cubeLabel]),
          hint, hotBar,
          el("div", { class: "pt-body" }, [el("div", { class: "pt-side" }, [search, listHead, list]), view.node])])]),
      el("section", { class: "panel" }, [
        el("div", { class: "hd" }, [el("span", { text: other ? "Their collection" : "Your collection" }), cardsCount]),
        el("div", { class: "bd" }, [prog, grid])])]);

    draw();
    loadPetMap().then((x) => {
      pm = x;
      if (want) { const p = byId.get(+want[1]), w = p && p[4].filter((v) => pm.maps[v[0]] && pm.maps[v[0]].pets[p[0]]);
        if (w && w.length) mapId = String((w.find((v) => !away.includes(+v[0])) || w[0])[0]); }
      draw();
    }).catch(() => { list.replaceChildren(el("p", { class: "muted", text: "The pet map couldn't be loaded." })); });
    getJSON("shared/all.json.gz").then((x) => { finds = (x && Array.isArray(x.spots)) ? x.spots : []; if (finds.length && node.isConnected) draw(); }).catch(() => {});
    addEventListener("storage", (e) => { if ((e.key === KEY || e.key === OLD || e.key === SOULS) && node.isConnected) { mine = levels(); mineSouls = soulsHeld(); draw(); } });
    // the field bosses' live times on your server, for the pets they give
    ctx.summary().then((sm) => {
      if (!sm) return;
      live = new Map(sm.rows.map((r) => { const b = d.bosses.find((x) => x[0] === r.code); return b && b[4] ? [b[4], r] : null; }).filter(Boolean));
      if (live.size && node.isConnected) draw();
    }).catch(() => {});
    let seen = false;  // the panel is built before it's on the page: stop once it has been and gone
    const tick = setInterval(() => { if (!node.isConnected) { if (seen) clearInterval(tick); return; } seen = true; if (!view.node.closest("[hidden]")) view.tick();
      for (const x of node.querySelectorAll(".pc-live.due")) { const r = live.get(+x.dataset.id);
        if (r && r.at > Date.now()) x.lastChild.textContent = `${r.name} back in ${ctx.left((r.at - Date.now()) / 1000)}`; } }, 1000);
    if (want) requestAnimationFrame(() => { const c = document.getElementById(`pet-${want[1]}`); if (c) c.classList.add("picked"); });
    return node;
  }
  const pinIcon = () => { const n = svgEl("svg", { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
    n.append(svgEl("path", { d: "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z", fill: "none", stroke: "currentColor", "stroke-width": 2 }),
      svgEl("circle", { cx: 12, cy: 10, r: 2.5, fill: "currentColor" })); return n; };

  // -- the home page's card, once you've used the tracker: how far along, by genus, and where to go next on your side
  function teaser() {
    if (!localStorage.getItem(KEY) && !localStorage.getItem(OLD)) return null;
    const bd = el("div", { class: "bd pt-tz" }, [el("p", { class: "muted", text: "Loading…" })]);
    const box = el("section", { class: "panel", style: "margin-top:18px" }, [el("div", { class: "hd" }, [el("span", { text: "Your pets" }),
      el("a", { class: "sub", href: "#/field/pets", text: "Where to farm next ›" })]), bd]);
    Promise.all([fetch("assets/game/field.json").then((r) => r.json()), loadPetMap()]).then(([d, pm]) => {
      const lv = levels(), held = soulsHeld(), owned = ownedCount(d, lv), max = d.pets.filter((p) => (lv.get(p[0]) || 0) >= TOP).length;
      const souls = d.pets.filter((p) => !p[3]).reduce((a, p) => a + soulsLeft(lv.get(p[0]) || 0, held.get(p[0])), 0);
      const server = +localStorage.getItem("dm-field-server") || 1001, home = server >= 2000 ? "1110" : "1010";
      const M = pm.maps[home], hs = M ? hotspots(M, d.pets.filter((p) => M.pets[p[0]]), lv, held)[0] : null;
      bd.replaceChildren(
        el("div", { class: "pt-tz-big" }, [el("span", {}, [el("b", { text: String(owned) }), ` / ${d.pets.length} owned`]),
          el("span", {}, [el("b", { text: String(max) }), " at Max"]), el("span", {}, [el("b", { text: fmt(souls) }), " souls to go"])]),
        el("div", { class: "pt-tz-bars" }, ORDER.map((k) => { const of = d.pets.filter((p) => p[2] === k), n = of.filter((p) => (lv.get(p[0]) || 0) > 0).length;
          return el("span", { class: "pt-tz-bar", title: `${GENUS[k].name}: ${n} of ${of.length}`, style: `--gc:${GENUS[k].c}` }, [el("i", { style: `width:${(n / (of.length || 1)) * 100}%` }), el("em", { text: GENUS[k].name })]); })),
        hs ? el("a", { class: "pt-tz-hs", href: "#/field/pets" }, [el("span", { class: "pt-hs-pics" }, hs.pets.slice(0, 5).map((p) => portrait(p, "xs"))),
          el("span", {}, [el("b", { text: `Next: ${hs.pets.length} pets you need together` }), el("span", { class: "muted", text: `${M.name}${hs.from ? `, ${near(hs)}` : ""}` })])]) : null);
    }).catch(() => box.remove());
    return box;
  }

  window.DMPets = { teaser,  panel, genusName, GENUS, ORDER, levels, soulsHeld, ownedCount, codeOf, levelsOf, soulsLeft, COST };
})();
