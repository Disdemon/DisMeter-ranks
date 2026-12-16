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
  const soulsLeft = (l) => COST.slice(l).reduce((a, b) => a + b, 0);
  const fmt = (n) => n.toLocaleString();

  // -- this browser's levels: { petId: level }, the old owned ticks read as Level 1 until something is set
  function levels() {
    try { const raw = localStorage.getItem(KEY);
      if (raw) return new Map(Object.entries(JSON.parse(raw)).map(([k, v]) => [+k, Math.max(0, Math.min(TOP, v | 0))]).filter((x) => x[1])); } catch { /* fall through */ }
    try { return new Map(JSON.parse(localStorage.getItem(OLD) || "[]").map((id) => [+id, 1])); } catch { return new Map(); }
  }
  function save(m) {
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
  function levelsOf(d, code) {
    try {
      const out = new Map();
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
  function status(p, l) {
    if (p[3]) return l ? `${LEVEL[l]} · special` : "Not owned · special, not from souls";
    if (l >= TOP) return "Max";
    return `${LEVEL[l]} · ${COST[l]} souls to ${l ? LEVEL[l + 1] : "unlock"}`;
  }
  // the level setter: Not owned, 1, 2, Max
  function setter(p, l, onSet, locked) {
    return el("span", { class: "pt-set", role: "group", "aria-label": `${p[1]}'s Insight level` }, ["–", "1", "2", "Max"].map((t, i) =>
      el("button", { type: "button", class: i === l ? "on" : "", text: t, disabled: locked ? "" : null, "aria-pressed": String(i === l),
        title: locked ? LEVEL[i] : `Set to ${LEVEL[i]}`, onclick: (e) => { e.stopPropagation(); onSet(p[0], i); } })));
  }
  const portrait = (p, cls = "") => el("span", { class: "pt-pic " + cls, style: `--gc:${genus(p[2]).c}` },
    [p[5] ? el("img", { src: `assets/game/pet/${p[0]}.webp`, alt: "", loading: "lazy", decoding: "async" }) : null]);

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
    let M = null, mapId = "", ground = null, rect = null, rows = [], pick = 0, statues = true, lv = new Map();
    let W = 0, H = 0, cx = 0, cy = 0, z = 1, drawn = [], statueAt = [], hover = null, queued = 0;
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
    function bounds(ids) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of ids) { const a = spots(id); for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } }
      return isFinite(x0) ? [x0, y0, x1, y1] : null;
    }
    function fit(ids) {
      if (!M || !W) return;
      const b = bounds(ids.length ? ids : Object.keys(M.pets)) || (M.corner ? [M.corner[0], M.corner[1], M.corner[0] + M.part[0], M.corner[1] + M.part[1]] : [0, 0, M.part[0], M.part[1]]);
      const pad = 50; cx = (b[0] + b[2]) / 2; cy = (b[1] + b[3]) / 2;
      z = Math.min(3, Math.max(.02, Math.min((W - pad * 2) / Math.max(120, b[2] - b[0]), (H - pad * 2) / Math.max(120, b[3] - b[1]))));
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
        const a = spots(p[0]), sp = sprite(p, r, mode), P = r + 9, cell = r * 1.6, own = new Set();
        for (let i = 0; i < a.length; i += 2) {
          const X = sx(a[i]), Y = sy(a[i + 1]); if (X < -P || Y < -P || X > W + P || Y > H + P) continue;
          const key = Math.floor(X / cell) * 100003 + Math.floor(Y / cell);  // a pet over itself says nothing more: once a patch
          if (own.has(key)) continue; own.add(key);
          g.drawImage(sp, X - P, Y - P, P * 2, P * 2); drawn.push([p, X, Y]);
        }
      };
      const shown = pick ? rows.filter((p) => p[0] === pick) : rows;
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
      for (const p of shown) if (o.bossPets.has(p[0])) lay(p, "boss", 15);
      if (hover && hover[0] !== "k") { g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(hover[1], hover[2], R + 4, 0, Math.PI * 2); g.stroke(); }
    }
    function nearest(px, py) {
      let best = null, bd = 18 * 18;
      for (const h of drawn) { const dd = (h[1] - px) ** 2 + (h[2] - py) ** 2; if (dd <= bd) { bd = dd; best = h; } }  // the last drawn is on top
      if (best) return best;
      for (const [name, X, Y, r] of statueAt) if (Math.abs(px - X) + Math.abs(py - Y) < r + 3) return ["k", X, Y, name];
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
      if (n[0] === "k") {
        tip.replaceChildren(el("img", { class: "pm-kib", src: `assets/game/item/kibelisk-${Math.floor(+mapId / 100) === 11 ? "dark" : "light"}.webp`, alt: "" }),
          el("div", {}, [el("b", { text: n[3] }), el("span", { text: "Kibelisk · quick travel" })]));
        tip.hidden = false; tip.style.left = `${Math.max(4, Math.min(n[1] + 16, W - 240))}px`; tip.style.top = `${Math.max(4, Math.min(n[2] + 16, H - 76))}px`;
        return;
      }
      const p = n[0], here = p[4].find((w) => String(w[0]) === String(mapId)), l = lv.get(p[0]) || 0;
      tip.replaceChildren(portrait(p, "sm"), el("div", {}, [el("b", { text: p[1] }), el("span", { text: `${genusName(p[2])} · ${status(p, l)}` }),
        here ? el("span", { class: "muted", text: `From ${here[1]}` }) : null]));
      tip.hidden = false;
      tip.style.left = `${Math.max(4, Math.min(n[1] + 16, W - 240))}px`; tip.style.top = `${Math.max(4, Math.min(n[2] + 16, H - 76))}px`;
    });
    const up = (e) => { pts.delete(e.pointerId); if (!pts.size) { canvas.classList.remove("drag"); pinch = 0; } };
    canvas.addEventListener("pointerup", (e) => {
      const tap = !pinch && moved < 6; up(e);
      if (tap) { const n = nearest(e.offsetX, e.offsetY); if (n && n[0] !== "k") o.onPick(n[0][0] === pick ? 0 : n[0][0]); }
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
        rows = list; pick = picked; statues = opts.statues; lv = opts.levels;
        if (changed || repick) { if (W) fit(pick ? [pick] : rows.map((p) => p[0])); else fitNext = true; }
        paint();
      },
    };
  }

  // -- the tracker
  function panel(d, ctx) {
    const want = location.hash.match(/^#\/field\/pet\/(\d+)/);
    const theirs = location.hash.match(/^#\/field\/pets\/(i\.[A-Za-z0-9_-]+|[A-Za-z0-9_-]{4,})/);
    const other = theirs && theirs[1] !== "map" ? levelsOf(d, theirs[1]) : null;  // someone else's, to look at
    let mine = levels();
    const lvOf = () => other || mine;
    const byId = new Map(d.pets.map((p) => [p[0], p]));
    const byBoss = new Map(d.bosses.filter((b) => b[4]).map((b) => [b[4], b]));
    const homeMap = ctx.server < 2000 ? "1010" : "1110";
    const away = ctx.server < 2000 ? [1110, 1111] : [1010, 1011];
    let pm = null, mapId = homeMap, insight = "left", genusOn = new Set(), find = "", pick = want ? +want[1] : 0, statues = true;
    let live = new Map();

    const setLevel = (id, l) => {
      if (other) return;
      mine = levels(); l ? mine.set(id, l) : mine.delete(id); save(mine); draw();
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
    const kib = el("input", { type: "checkbox", checked: "" });
    kib.addEventListener("change", () => { statues = kib.checked; draw(); });
    const search = el("input", { type: "search", class: "pet-find", placeholder: "Find a pet or a monster", "aria-label": "Find a pet" });
    let wait = 0;
    search.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(() => { find = search.value.trim().toLowerCase(); draw(); }, 150); });
    const listHead = el("div", { class: "pt-lh" }), list = el("div", { class: "pt-list" });
    const hint = el("p", { class: "pt-hint", hidden: true });
    const view = mapView({ bossPets: new Set(byBoss.keys()), onPick: (id) => { pick = id; draw(); if (id) { const r = list.querySelector(`[data-id="${id}"]`); if (r) r.scrollIntoView({ block: "nearest" }); } } });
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
          el("span", { class: "pt-st" + (l ? "" : " no") }, [el("i", { class: "pt-dot", style: `--gc:${genus(p[2]).c}` }), `${genusName(p[2])} · ${status(p, l)}`]),
          here ? el("span", { class: "muted", text: `From ${here[1]}` }) : null, liveEl(p[0])]),
        el("span", { class: "pt-n", title: `${n} spots on this map` }, [el("b", { text: String(n) }), el("span", { text: n === 1 ? "spot" : "spots" })]),
        setter(p, l, setLevel, !!other)]);
    }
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
      const souls = d.pets.filter((p) => !p[3]).reduce((a, p) => a + soulsLeft(lv.get(p[0]) || 0), 0);
      prog.replaceChildren(
        el("div", { class: "pt-big" }, [
          el("div", {}, [el("b", { text: String(owned) }), el("span", { class: "muted", text: ` / ${d.pets.length} owned` })]),
          el("div", {}, [el("b", { text: String(maxed) }), el("span", { class: "muted", text: " at Max" })]),
          el("div", {}, [el("b", { text: fmt(souls) }), el("span", { class: "muted", text: " souls to go" })])]),
        ...ORDER.map((k) => bar(GENUS[k].name, GENUS[k].c, d.pets.filter((p) => p[2] === k))));
      grid.replaceChildren(...(match.length ? match.map((p) => card(p, lv)) : [el("p", { class: "muted", text: insight === "left" ? "Every pet here is at Max. ✓" : "No pets match." })]));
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
      if (pick && !rows.some((p) => p[0] === pick)) pick = 0;
      const spots = rows.reduce((a, p) => a + pm.maps[mapId].pets[p[0]].length / 2, 0);
      listHead.replaceChildren(el("span", {}, ["Pets ", el("b", { text: String(rows.length) })]), el("span", {}, ["Locations ", el("b", { text: fmt(spots) })]),
        ...(pick ? [el("button", { type: "button", class: "pt-clear", text: "Show all", onclick: () => { pick = 0; draw(); } })] : []));
      list.replaceChildren(...(rows.length ? rows.map((p) => row(p, lv)) : [el("p", { class: "muted pt-empty", text: insight === "left" ? "Nothing left to level on this map. ✓" : "No pets match on this map." })]));
      hint.hidden = !!other || lv.size > 0;
      hint.textContent = "Set each pet's Insight level (– 1 2 Max) as you go: pets at Max drop off the map, and the list keeps the ones that need the most at the top.";
      view.show(pm, mapId, rows, pick, { statues, levels: lv });
    }
    function tab(m, label, ps, group) {
      const selected = group ? group.includes(mapId) : m === mapId;
      const souls = ps.filter((p) => !p[3] && !away.includes(+m)).reduce((a, p) => a + soulsLeft(lvOf().get(p[0]) || 0), 0);
      return el("button", { class: "pt-tab" + (selected ? " on" : ""), role: "tab", type: "button", "aria-selected": String(selected),
        onclick: () => { if (mapId !== m) { mapId = m; pick = 0; draw(); } } }, [
        el("b", { text: label }), el("span", { class: "muted", text: `${ps.length} pet${ps.length === 1 ? "" : "s"}${souls && !group ? ` · ${fmt(souls)} souls` : ""}` })]);
    }
    others.addEventListener("change", () => { mapId = others.value; pick = 0; draw(); });

    // carry it: a link to show a friend, a code for another browser, and taking one in
    const said = el("span", { class: "muted pc-said", role: "status" });
    const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); said.textContent = `${what} copied`; } catch { prompt(`Copy the ${what.toLowerCase()}`, text); } };
    const tools = other ? el("div", { class: "pt-tools" }, [el("span", { class: "pc-them", text: "You're looking at someone else's pets." }),
      el("button", { class: "seg-b", type: "button", text: "Make it mine", title: "Replace your levels with these", onclick: () => {
        if (!confirm("Replace your pet levels in this browser with these?")) return;
        save(other); location.hash = "#/field/pets"; } }),
      el("a", { class: "seg-b", href: "#/field/pets", text: "Back to mine" })])
      : el("div", { class: "pt-tools" }, [
        el("button", { class: "seg-b", type: "button", text: "Share", title: "A link that shows your pets to a friend", onclick: () => copy(`${location.origin}${location.pathname}#/field/pets/${codeOf(d, levels())}`, "Link") }),
        el("button", { class: "seg-b", type: "button", text: "Copy code", title: "To bring your levels to another browser", onclick: () => copy(codeOf(d, levels()), "Code") }),
        el("button", { class: "seg-b", type: "button", text: "Import", title: "Paste a code from Copy code or a shared link", onclick: () => {
          let c = (prompt("Paste a pet code, or a shared link") || "").trim(); if (!c) return;
          const m = c.match(/#\/field\/pets\/([^/?#\s]+)/); if (m) c = m[1];
          const got = levelsOf(d, c); if (!got || !/^(i\.)?[A-Za-z0-9_-]+$/.test(c)) { said.textContent = "That isn't a pet code"; return; }
          if (!confirm(`Replace your levels with these (${got.size} pets owned)?`)) return;
          save(got); mine = got; draw(); said.textContent = `${got.size} pets taken in`; } }),
        said]);

    const node = el("div", { class: "pt" }, [
      el("section", { class: "panel pt-where" }, [
        el("div", { class: "hd" }, [el("span", { text: other ? "Their pets: where to farm next" : "Where to farm next" }),
          el("span", { class: "sub", text: "every spot the game puts each pet, for the ones still short of Max" }), el("span", { class: "spacer" }), tools]),
        el("div", { class: "bd" }, [
          el("div", { class: "pt-mapbar" }, [tabs, others]),
          el("div", { class: "pt-filters" }, [el("span", { class: "pt-fl", text: "Insight" }), levelSeg, el("span", { class: "pt-fl", text: "Genus" }), chips,
            el("label", { class: "pt-kib" }, [kib, "Kibelisks"])]),
          hint,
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
    addEventListener("storage", (e) => { if ((e.key === KEY || e.key === OLD) && node.isConnected) { mine = levels(); draw(); } });
    // the field bosses' live times on your server, for the pets they give
    ctx.summary().then((sm) => {
      if (!sm) return;
      live = new Map(sm.rows.map((r) => { const b = d.bosses.find((x) => x[0] === r.code); return b && b[4] ? [b[4], r] : null; }).filter(Boolean));
      if (live.size && node.isConnected) draw();
    }).catch(() => {});
    let seen = false;  // the panel is built before it's on the page: stop once it has been and gone
    const tick = setInterval(() => { if (!node.isConnected) { if (seen) clearInterval(tick); return; } seen = true;
      for (const x of node.querySelectorAll(".pc-live.due")) { const r = live.get(+x.dataset.id);
        if (r && r.at > Date.now()) x.lastChild.textContent = `${r.name} back in ${ctx.left((r.at - Date.now()) / 1000)}`; } }, 1000);
    if (want) requestAnimationFrame(() => { const c = document.getElementById(`pet-${want[1]}`); if (c) c.classList.add("picked"); });
    return node;
  }
  const pinIcon = () => { const n = svgEl("svg", { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
    n.append(svgEl("path", { d: "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z", fill: "none", stroke: "currentColor", "stroke-width": 2 }),
      svgEl("circle", { cx: 12, cy: 10, r: 2.5, fill: "currentColor" })); return n; };

  window.DMPets = { panel, genusName, GENUS, ORDER, levels, ownedCount, codeOf, levelsOf, soulsLeft, COST };
})();
