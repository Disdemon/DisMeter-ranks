// #/field: the open world's field bosses on one game server (when they're up or back, from what DisMeter
// players' games told the server: GET /v1/field/<server>.json) and the pets you collect there.
// What doesn't change (bosses, pets, maps, servers) is assets/game/field.json, made by tools/import_art.py.
(function () {
  "use strict";
  const FRESH = 300, GONE = 1800;  // seconds, as the client's shared.cpp: up but not seen lately; nobody knows
  const ASK_EVERY = 60;            // seconds between asking the server again (the client's kFieldEvery)
  const KINDS = ["Feral", "Intellect", "Nature", "Trans", "Special"];
  const ELYOS = [1010, 1011], ASMO = [1110, 1111];  // their home regions; Reshanta's are everyone's
  const SERVER_KEY = "dm-field-server", CLOCK_KEY = "dm-field-clock";

  // Server groups, as the game numbers its servers (the hundreds digit; the client's lookup.cpp) and keeps their hours
  // (its events.cpp). The same names repeat in every group: NA East Siel and Europe Siel are two servers.
  const REGIONS = [
    { d: 1, key: "nae", name: "NA East", short: "NAE", zone: "America/New_York", world: true },
    { d: 2, key: "naw", name: "NA West", short: "NAW", zone: "America/Los_Angeles", world: true },
    { d: 3, key: "eu", name: "Europe", short: "EU", zone: "Europe/Berlin", world: true },
    { d: 4, key: "la", name: "Latin America", short: "LA", zone: "America/Sao_Paulo", world: true },
    { d: 5, key: "as", name: "Asia", short: "AS", zone: "Asia/Tokyo", world: true },
    { d: 0, key: "kr", name: "Korea & Taiwan", short: "KR", zone: "Asia/Seoul", world: false }];
  const regionOf = (server) => REGIONS.find((r) => r.d === Math.floor(server / 100) % 10) || REGIONS[0];
  const serverName = (names, server) => `${regionOf(server).name} · ${names.get(server) || `Server ${server}`}`;
  function guessRegion() {  // from this PC's time zone, as the client guesses it
    let z = "";
    try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { /* old browser */ }
    const any = (xs) => xs.some((x) => z.includes(x));
    if (z === "Asia/Seoul" || z === "Asia/Taipei") return 0;
    if (any(["Los_Angeles", "Vancouver", "Tijuana", "Denver", "Phoenix", "Boise", "Edmonton", "Anchorage", "Juneau", "Honolulu"])) return 2;
    if (any(["Sao_Paulo", "Argentina", "Buenos_Aires", "Santiago", "Bogota", "Lima", "Caracas", "Montevideo", "Asuncion", "La_Paz", "Fortaleza", "Recife", "Bahia", "Belem", "Manaus", "Mexico"])) return 4;
    if (z.startsWith("America/")) return 1;
    if (z.startsWith("Asia/") || z.startsWith("Australia/") || z.startsWith("Pacific/")) return 5;
    return 3;
  }
  // the server you picked, else the first Elyos server of your guessed group
  function chosenServer(d) {
    const names = new Map(d.servers);
    let server = +localStorage.getItem(SERVER_KEY) || 0;
    if (names.has(server)) return server;
    const g = guessRegion(), first = d.servers.find((x) => x[0] < 2000 && Math.floor(x[0] / 100) % 10 === g);
    return first ? first[0] : d.servers[0] ? d.servers[0][0] : 1101;
  }

  // -- wall clocks in a time zone, without a library: the offset is read back from Intl
  const fmts = new Map();
  function partsIn(ms, zone) {
    let f = fmts.get(zone);
    if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }); fmts.set(zone, f); }
    const o = {}; for (const p of f.formatToParts(ms)) o[p.type] = +p.value;
    return o;
  }
  const offsetOf = (ms, zone) => { const p = partsIn(ms, zone); return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  function zoned(y, m, d, minute, zone) {  // that day's minute on the zone's clock, as a time; the first one when clocks go back
    const guess = Date.UTC(y, m - 1, d, 0, minute);
    let t = guess - offsetOf(guess, zone);
    t = guess - offsetOf(t, zone);
    const earlier = t - 3600e3;
    return offsetOf(earlier, zone) !== offsetOf(t, zone) && guess - offsetOf(earlier, zone) === earlier ? earlier : t;
  }

  // -- the game's timetable (the client's events.cpp, rule for rule): minutes into the day on the group's clock
  const EVERY_DAY = 0x7f, day = (n) => 1 << n;  // 0: Sunday
  const EVENTS = [
    { id: "kaira", name: "Watcher Kaira", when: "a few times a day", boss: true },
    { id: "argo", name: "Argo, the Spirit King", when: "twice a day", boss: true },
    { id: "nahma", name: "Guardian Lord Nahma", when: "Friday and Sunday", boss: true },
    { id: "siege", name: "Siege bosses", when: "twice a week", boss: true },
    { id: "artifacts", name: "Artifact Siege", when: "twice a week" },
    { id: "middle", name: "Middle Reshanta siege", when: "some evenings" },
    { id: "rift", name: "Spacetime Rift", when: "every three hours" },
    { id: "invasion", name: "Dimensional Invasion", when: "every hour at half past" },
    { id: "shugo", name: "Shugo Festival", when: "every hour" },
    { id: "battlefield", name: "Battlefield", when: "twice a day" },
    { id: "market", name: "Black Market", when: "new stock every hour" },
    { id: "daily", name: "Daily reset", when: "every day" },
    { id: "weekly", name: "Weekly reset", when: "on Wednesday" }];
  function ruleOf(world, id) {
    switch (id) {
      case "shugo": return { first: 0, every: 60, mins: 10 };
      case "invasion": return { first: 30, every: 60, mins: 13 };
      case "rift": return { first: 120, every: 180, mins: 60 };
      case "battlefield": return { first: 11 * 60, mins: 180, second: (world ? 19 : 20) * 60, secondMins: 120 };
      case "daily": case "weekly": return { days: id === "weekly" ? day(3) : EVERY_DAY, first: world ? 16 * 60 : 5 * 60, zone: world ? "Asia/Seoul" : null };
      case "market": return { first: 0, every: 60 };
      case "kaira": return { first: 60, every: world ? 180 : 240 };
      case "argo": return { first: world ? 10 * 60 + 30 : 9 * 60, every: 720 };
      case "artifacts": return { days: world ? day(4) | day(6) : day(3) | day(6), first: world ? 21 * 60 : 21 * 60 + 30, mins: 30 };
      case "siege": return { days: world ? day(4) | day(6) : day(3) | day(6), first: world ? 21 * 60 + 30 : 21 * 60 + 45, mins: 30 };
      case "middle": return { days: world ? day(1) | day(4) | day(6) : day(3) | day(6), first: world ? 21 * 60 + 30 : 21 * 60 + 45, mins: 30 };
      case "nahma": return { days: day(0) | day(5), first: world ? 21 * 60 : 22 * 60, mins: 30 };
    }
    return null;
  }
  // when an event is on in [from, to): [{start, end}] in ms
  function happenings(region, id, from, to) {
    const r = ruleOf(region.world, id); if (!r) return [];
    const zone = r.zone || region.zone, days = r.days ?? EVERY_DAY, out = [];
    const a = partsIn(from, zone);
    for (let i = -1; ; i++) {
      const dt = new Date(Date.UTC(a.year, a.month - 1, a.day + i)), y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, dd = dt.getUTCDate();
      if (zoned(y, m, dd, 0, zone) > to) break;
      if (!(days >> dt.getUTCDay() & 1)) continue;
      const add = (minute, mins) => { const start = zoned(y, m, dd, minute, zone), end = mins ? start + mins * 60e3 : 0;
        if ((end || start) > from && start < to) out.push({ start, end }); };
      for (let mi = r.first; mi < 1440; mi += r.every || 1440) add(mi, r.mins || 0);
      if (r.second != null) add(r.second, r.secondMins || 0);
    }
    return out.sort((x, y) => x.start - y.start);
  }
  // what's on now or next of each event, for a group
  function timetable(region, now = Date.now()) {
    return EVENTS.map((e) => {
      const list = happenings(region, e.id, now - 4 * 3600e3, now + 8 * 86400e3);
      const on = list.find((h) => h.end && h.start <= now && h.end > now), next = list.find((h) => h.start > now);
      return { ...e, on, next };
    }).filter((x) => x.on || x.next);
  }

  let data = null;
  const loadField = () => data || (data = fetch("assets/game/field.json").then((r) => (r.ok ? r.json() : null)).catch(() => null));

  const ago = (s) => s < 90 ? `${Math.max(0, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
  const left = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
  const until = (s) => s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : left(s);  // far off: days and hours
  const at = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  function petPic(id, has, cls = "petpic") {
    return has ? el("img", { class: cls, src: `assets/game/pet/${id}.webp`, alt: "", loading: "lazy", decoding: "async" })
      : el("span", { class: cls + " none", "aria-hidden": "true" });
  }

  const ICON_PIN = () => { const n = svgEl("svg", { viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
    n.append(svgEl("path", { d: "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z", fill: "none", stroke: "currentColor", "stroke-width": 2 }),
      svgEl("circle", { cx: 12, cy: 10, r: 2.5, fill: "currentColor" })); return n; };
  let petMapLoad = null;
  const loadPetMap = () => petMapLoad || (petMapLoad = fetch("assets/game/petmap.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch((e) => { petMapLoad = null; throw e; }));
  const KIND_HUE = { Feral: "--k1", Intellect: "--k2", Nature: "--k3", Trans: "--k4", Special: "--k5" };

  // The pet map: every spot each pet is found at on one map, coloured by kind, over the game's own picture of it when
  // its spots line up with it (else on a 100 m grid); the Kibelisks for finding your way. Drag to move, wheel or pinch to
  // zoom; a pet in the list lights its spots alone and the view goes to them.
  function petMapView(d, pm, mapId, o) {
    const M = pm.maps[mapId], rect = M.corner && GAME.maps[mapId] ? GAME.maps[mapId] : null;
    const byId = new Map(d.pets.map((p) => [p[0], p]));
    const canvas = el("canvas", { class: "pm-canvas", "aria-label": `Where pets are found on ${M.name}`, role: "img" });
    const tip = el("div", { class: "pm-tip", hidden: true }), list = el("div", { class: "pm-list" });
    const legend = el("div", { class: "pm-legend" }, Object.entries(KIND_HUE).map(([k, v]) => el("span", {}, [el("i", { style: `--dc:var(${v})` }), k])));
    const zoomBtns = el("div", { class: "pm-zoom" }, [
      el("button", { type: "button", "aria-label": "Zoom in", text: "+", onclick: () => zoomAt(W / 2, H / 2, 1.5) }),
      el("button", { type: "button", "aria-label": "Zoom out", text: "−", onclick: () => zoomAt(W / 2, H / 2, 1 / 1.5) }),
      el("button", { type: "button", "aria-label": "Fit", title: "Show everything", text: "⤢", onclick: () => { pick = 0; fit(shown); paintList(); paint(); } })]);
    const stage = el("div", { class: "pm-stage" }, [canvas, tip, zoomBtns, legend]);
    const node = el("div", { class: "pm" }, [stage, list]);
    const ground = rect ? Object.assign(new Image(), { src: `assets/game/map/${mapId}.webp` }) : null;
    if (ground) ground.onload = () => paint();
    let W = 0, H = 0, cx = 0, cy = 0, z = 1, pick = o.focus && M.pets[o.focus] ? o.focus : 0, shown = [], owned = new Set(), hover = null;
    const colour = {};
    const readColours = () => { const cs = getComputedStyle(node); for (const [k, v] of Object.entries(KIND_HUE)) colour[k] = cs.getPropertyValue(v).trim() || "#888";
      colour.ink = cs.getPropertyValue("--ink").trim() || "#eee"; colour.panel = cs.getPropertyValue("--panel").trim() || "#111"; colour.muted = cs.getPropertyValue("--muted").trim() || "#999"; };
    const spotsOf = (id) => M.pets[id] || [];
    function bounds(ids) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of ids) { const a = spotsOf(id); for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } }
      return isFinite(x0) ? [x0, y0, x1, y1] : null;
    }
    function fit(ids) {
      const b = bounds(ids.length ? ids : Object.keys(M.pets)); if (!b || !W) return;
      const pad = 60; cx = (b[0] + b[2]) / 2; cy = (b[1] + b[3]) / 2;
      z = Math.min(8, Math.max(.02, Math.min((W - pad * 2) / Math.max(40, b[2] - b[0]), (H - pad * 2) / Math.max(40, b[3] - b[1]))));
    }
    const sx = (x) => W / 2 + (x - cx) * z, sy = (y) => H / 2 + (y - cy) * z;
    function zoomAt(px, py, by) {
      const wx = cx + (px - W / 2) / z, wy = cy + (py - H / 2) / z;
      z = Math.min(8, Math.max(.02, z * by));
      cx = wx - (px - W / 2) / z; cy = wy - (py - H / 2) / z; paint();
    }
    function size() {
      const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      if (!r.width) return false;
      const first = !W; W = r.width; H = r.height; canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      if (first) fit(pick ? [pick] : shown);
      return true;
    }
    function paint() {
      if (!W && !size()) return;
      readColours();
      const g = canvas.getContext("2d");
      g.clearRect(0, 0, W, H);
      if (ground && ground.complete && ground.naturalWidth) {
        g.globalAlpha = document.documentElement.dataset.theme === "light" ? .5 : .75; g.imageSmoothingQuality = "high";
        g.drawImage(ground, sx(rect[0]), sy(rect[1]), rect[2] * z, rect[3] * z); g.globalAlpha = 1;
      } else {
        const step = z > .3 ? 100 : 500; g.strokeStyle = colour.ink; g.globalAlpha = .07; g.lineWidth = 1;
        const [w0, h0] = M.part, ox = M.corner ? M.corner[0] : 0, oy = M.corner ? M.corner[1] : 0;
        for (let x = 0; x <= w0; x += step) { g.beginPath(); g.moveTo(sx(ox + x), sy(oy)); g.lineTo(sx(ox + x), sy(oy + h0)); g.stroke(); }
        for (let y = 0; y <= h0; y += step) { g.beginPath(); g.moveTo(sx(ox), sy(oy + y)); g.lineTo(sx(ox + w0), sy(oy + y)); g.stroke(); }
        g.globalAlpha = 1;
      }
      // the Kibelisks: a diamond, named once close enough
      g.font = "600 11px system-ui, sans-serif"; g.textAlign = "center";
      for (const [name, x, y] of M.statues) {
        const X = sx(x), Y = sy(y); if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
        g.fillStyle = colour.ink; g.globalAlpha = .85; g.beginPath(); g.moveTo(X, Y - 5); g.lineTo(X + 4, Y); g.lineTo(X, Y + 5); g.lineTo(X - 4, Y); g.closePath(); g.fill();
        if (z > .45) { g.globalAlpha = .9; g.lineWidth = 3; g.strokeStyle = colour.panel; g.strokeText(name, X, Y - 9); g.fillText(name, X, Y - 9); }
        g.globalAlpha = 1;
      }
      const r = Math.max(2.5, Math.min(6, 1.2 + z * 3));
      const one = (id, big) => {
        const p = byId.get(+id); if (!p) return;
        const a = spotsOf(id); g.fillStyle = colour[p[2]] || colour.muted;
        for (let i = 0; i < a.length; i += 2) {
          const X = sx(a[i]), Y = sy(a[i + 1]); if (X < -8 || Y < -8 || X > W + 8 || Y > H + 8) continue;
          g.beginPath(); g.arc(X, Y, big ? r + 1.5 : r, 0, Math.PI * 2); g.fill();
          if (big) { g.lineWidth = 1.5; g.strokeStyle = colour.ink; g.stroke(); }
        }
      };
      g.lineWidth = 1; g.globalAlpha = pick ? .18 : .9;
      for (const id of shown) if (+id !== pick) one(id, false);
      g.globalAlpha = 1;
      if (pick) one(pick, true);
      if (hover) { g.strokeStyle = colour.ink; g.lineWidth = 2; g.beginPath(); g.arc(hover.X, hover.Y, r + 4, 0, Math.PI * 2); g.stroke(); }
    }
    function nearest(px, py) {
      let best = null, bd = 14 * 14;
      for (const id of pick ? [pick] : shown) {
        const a = spotsOf(id);
        for (let i = 0; i < a.length; i += 2) { const X = sx(a[i]), Y = sy(a[i + 1]), dd = (X - px) ** 2 + (Y - py) ** 2; if (dd < bd) { bd = dd; best = { id: +id, X, Y }; } }
      }
      return best;
    }
    function paintList() {
      const rows = shown.map((id) => byId.get(+id)).filter(Boolean)
        .sort((a, b) => (owned.has(a[0]) - owned.has(b[0])) || spotsOf(b[0]).length - spotsOf(a[0]).length);
      list.replaceChildren(el("div", { class: "pm-lh" }, [el("b", { text: M.name }), el("span", { class: "muted", text: `${rows.length} pets · ${rows.filter((p) => !owned.has(p[0])).length} missing` })]),
        ...rows.map((p) => {
          const here = p[4].find((w) => String(w[0]) === String(mapId));
          return el("button", { class: "pm-row" + (p[0] === pick ? " on" : "") + (owned.has(p[0]) ? " own" : ""), type: "button", style: `--dc:var(${KIND_HUE[p[2]] || "--k0"})`,
            onclick: () => { pick = pick === p[0] ? 0 : p[0]; if (pick) fit([pick]); paintList(); paint(); } }, [
            el("i"), o.petPic(p[0], p[5], "petpic xs"),
            el("span", { class: "pm-nm" }, [el("b", { text: p[1] }), el("span", { class: "muted", text: here ? here[1] : p[2] })]),
            owned.has(p[0]) ? el("span", { class: "pm-own", text: "✓", title: "Owned" }) : el("span", { class: "n muted", text: String(spotsOf(p[0]).length / 2), title: "Spots" })]);
        }));
    }
    // moving about: drag, wheel, pinch
    const pts = new Map(); let pinch = 0;
    canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); canvas.classList.add("drag"); });
    canvas.addEventListener("pointermove", (e) => {
      const was = pts.get(e.pointerId);
      if (was) {
        if (pts.size === 2) {
          const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
          pts.set(e.pointerId, [e.offsetX, e.offsetY]);
          const [c, e2] = [...pts.values()], d1 = Math.hypot(c[0] - e2[0], c[1] - e2[1]);
          if (d0 > 0) zoomAt((c[0] + e2[0]) / 2, (c[1] + e2[1]) / 2, d1 / d0); pinch = 1;
        } else { cx -= (e.offsetX - was[0]) / z; cy -= (e.offsetY - was[1]) / z; pts.set(e.pointerId, [e.offsetX, e.offsetY]); paint(); }
        tip.hidden = true; return;
      }
      const n = nearest(e.offsetX, e.offsetY);
      hover = n; paint();
      if (!n) { tip.hidden = true; return; }
      const p = byId.get(n.id), here = p[4].find((w) => String(w[0]) === String(mapId));
      tip.replaceChildren(o.petPic(p[0], p[5], "petpic xs"), el("div", {}, [el("b", { text: p[1] }), el("span", { text: `${p[2]}${owned.has(p[0]) ? " · owned" : ""}` }),
        here ? el("span", { class: "muted", text: here[1] }) : null]));
      tip.hidden = false;
      tip.style.left = `${Math.min(n.X + 14, W - 220)}px`; tip.style.top = `${Math.min(n.Y + 14, H - 70)}px`;
    });
    const up = (e) => { pts.delete(e.pointerId); if (!pts.size) { canvas.classList.remove("drag"); pinch = 0; } };
    canvas.addEventListener("pointerup", (e) => {
      const was = pts.get(e.pointerId), moved = !was;
      up(e);
      if (!pinch && !moved) { const n = nearest(e.offsetX, e.offsetY); if (n && n.id !== pick) { pick = n.id; paintList(); paint(); } }
    });
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", () => { hover = null; tip.hidden = true; paint(); });
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.pow(1.2, -Math.sign(e.deltaY))); }, { passive: false });
    canvas.addEventListener("dblclick", (e) => zoomAt(e.offsetX, e.offsetY, 2));
    const ro = new ResizeObserver(() => { if (!node.isConnected) return; const had = W; size(); if (!had) fit(pick ? [pick] : shown); paint(); });
    ro.observe(stage);
    const mo = new MutationObserver(() => { if (!node.isConnected) { mo.disconnect(); ro.disconnect(); return; } paint(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return {
      node, map: mapId,
      draw(pets, set) {
        owned = set;
        shown = pets.filter((p) => M.pets[p[0]]).map((p) => p[0]);
        if (pick && !shown.includes(pick)) pick = 0;
        if (W && !pick) fit(shown);
        paintList(); paint();
      },
      focus(id) { if (M.pets[id]) { pick = id; if (W) fit([id]); paintList(); paint(); } },
    };
  }

  async function viewField(view) {
    const d = await loadField();
    view.append(el("h1", { text: "Field bosses" }),
      el("p", { class: "lead", text: "When the open world's bosses are up or due back on your server, from what DisMeter "
        + "players' games saw, and the pets you can collect there." }));
    if (!d) { view.append(el("p", { class: "muted", text: "The field boss list isn't on this site (assets/game/field.json)." })); return; }
    const pets = new Map(d.pets.map((p) => [p[0], p]));
    const names = new Map(d.servers);
    let server = chosenServer(d);

    // -- the server picker: the server group first (the same names are in every group), then the server
    const groups = REGIONS.filter((g) => d.servers.some((x) => Math.floor(x[0] / 100) % 10 === g.d));
    const gPick = el("select", { class: "srv", "aria-label": "Server group" }, groups.map((g) => el("option", { value: g.d, text: g.name })));
    const pick = el("select", { class: "srv", "aria-label": "Game server" });
    const fillServers = () => {
      const g = +gPick.value, here = d.servers.filter((x) => Math.floor(x[0] / 100) % 10 === g);
      pick.replaceChildren(el("optgroup", { label: "Elyos" }, here.filter((x) => x[0] < 2000).map((x) => el("option", { value: x[0], text: x[1] }))),
        el("optgroup", { label: "Asmodians" }, here.filter((x) => x[0] >= 2000).map((x) => el("option", { value: x[0], text: x[1] }))));
    };
    gPick.value = String(regionOf(server).d); fillServers(); pick.value = String(server);
    let clockMode = localStorage.getItem(CLOCK_KEY) === "server" ? "server" : "mine";
    const clockEl = el("span", { class: "fb-clock" });
    const clockSeg = el("div", { class: "seg", role: "group", "aria-label": "Times in" }, [["mine", "My time"], ["server", "Server time"]].map(([k, label]) =>
      el("button", { class: "seg-b" + (clockMode === k ? " on" : ""), "data-k": k, text: label, onclick: () => { clockMode = k; localStorage.setItem(CLOCK_KEY, k);
        for (const b of clockSeg.children) b.classList.toggle("on", b.dataset.k === k); draw(); drawSched(); } })));
    const note = el("span", { class: "muted fb-note" });
    const board = el("div", { class: "fb-board" });
    const sched = el("section", { class: "panel fb-sched" });
    const timers = el("div", {}, [el("div", { class: "fb-bar" }, [el("label", { class: "muted", text: "Server" }), gPick, pick, clockEl, el("span", { class: "spacer" }), clockSeg]),
      note, sched, board]);
    // a time as the picked clock shows it
    const fmtAt = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", ...(clockMode === "server" ? { timeZone: regionOf(server).zone } : {}) });
    const fmtDay = (ms) => new Date(ms).toLocaleDateString([], { weekday: "short", ...(clockMode === "server" ? { timeZone: regionOf(server).zone } : {}) });
    const zoneShort = () => { try { return new Intl.DateTimeFormat("en-US", { timeZone: regionOf(server).zone, timeZoneName: "short" }).formatToParts(Date.now()).find((p) => p.type === "timeZoneName").value; } catch { return ""; } };
    function drawClock() {
      clockEl.textContent = `Server time ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: regionOf(server).zone })} ${zoneShort()}`;
    }
    // -- the timetable: bosses and events on a fixed schedule, on the group's clock
    function drawSched() {
      const now = Date.now(), rows = timetable(regionOf(server), now);
      const row = (x) => el("div", { class: "fs-row" + (x.on ? " on" : "") + (x.boss ? " boss" : "") }, [
        el("b", {}, [window.DMAlarms && x.id !== "market" ? DMAlarms.bell(`ev:${x.id}`, x.name, "sm") : null, x.name]), el("span", { class: "muted fs-when", text: x.when }),
        x.on ? el("span", { class: "fs-st on", "data-end": x.on.end }, [el("span", { class: "dot", text: "●" }), `On now · ends in ${left((x.on.end - now) / 1000)}`])
          : el("span", { class: "fs-st", "data-at": x.next.start }, [`in ${until((x.next.start - now) / 1000)}`]),
        el("span", { class: "fs-at", text: x.next ? `${x.next.start - now > 20 * 3600e3 ? fmtDay(x.next.start) + " " : ""}${fmtAt(x.next.start)}` : "" })]);
      sched.replaceChildren(el("div", { class: "hd" }, [el("span", { text: "On a schedule" }),
        el("span", { class: "sub", text: `${regionOf(server).name}'s clock · the times the client keeps; bosses first` })]),
        window.DMAlarms ? DMAlarms.controls() : null,
        el("div", { class: "fs-grid" }, [...rows.filter((x) => x.boss), ...rows.filter((x) => !x.boss)].map(row)));
    }
    const petsBox = el("div", { hidden: "" });
    const showPets = /^#\/field\/pets?(\/|$)/.test(location.hash);
    const tabs = el("div", { class: "tabs fb-tabs", role: "tablist" }, [
      el("button", { class: "tab", "data-t": "timers", role: "tab", text: "Boss timers" }),
      el("button", { class: "tab", "data-t": "history", role: "tab", text: "History" }),
      el("button", { class: "tab", "data-t": "pets", role: "tab", text: `Pets (${d.pets.length})` }),
    ]);
    const histBox = el("div", { hidden: "" });
    let histFor = null;
    function pickTab(t) {
      for (const b of tabs.children) { b.classList.toggle("on", b.dataset.t === t); b.setAttribute("aria-selected", String(b.dataset.t === t)); }
      timers.hidden = t !== "timers"; petsBox.hidden = t !== "pets"; histBox.hidden = t !== "history";
      if (t === "history" && histFor !== server) { histFor = server; historyPanel(histBox, d, server, serverName(names, server)); }
    }
    tabs.addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) pickTab(b.dataset.t); });
    view.append(tabs, timers, histBox, petsBox);
    pickTab(showPets ? "pets" : /^#\/field\/history/.test(location.hash) ? "history" : "timers");

    // -- live state
    let feed = null, skew = 0, timer = 0, asked = 0;
    const cells = [];  // [{boss, status el}] to tick each second
    async function ask() {
      asked = Date.now();
      try {
        const f = await apiJSON(`v1/field/${server}.json`);
        if (f && f.server === server && Array.isArray(f.bosses)) { feed = f; skew = Date.now() - f.now; }
        else feed = null;
      } catch (e) { feed = null; }
      draw();
    }
    function said(code) {  // what's known of one boss: {up, at, seen, players} in this PC's ms, or null
      const r = feed && feed.bosses.find((b) => b[0] === code);
      if (!r) return null;
      const t = { up: !!r[1], at: r[2] + skew, seen: r[3] + skew, players: r[4] }, now = Date.now();
      if (t.up ? now - t.seen > GONE * 1000 : now - t.at > GONE * 1000) return null;  // nobody knows any more
      return t;
    }
    function status(t) {
      const now = Date.now();
      if (!t) return { order: 3, kids: [el("span", { class: "fb-st none", text: "— no report" })] };
      const by = `${t.players} player${t.players === 1 ? "" : "s"}`;
      if (t.up) {
        const stale = now - t.seen > FRESH * 1000;
        return { order: 0, kids: [el("span", { class: "fb-st up" + (stale ? " stale" : "") }, [
          el("span", { class: "dot", "aria-hidden": "true", text: "●" }), stale ? "Up, maybe" : "Up"]),
        el("span", { class: "fb-sub", text: `${stale ? `not seen for ${ago((now - t.seen) / 1000)}` : `for ${ago((now - t.at) / 1000)}`} · ${by}` })] };
      }
      if (t.at > now) return { order: 1, at: t.at, kids: [el("span", { class: "fb-st due" }, [
        el("span", { class: "dot", "aria-hidden": "true", text: "◷" }), `Back in ${left((t.at - now) / 1000)}`]),
      el("span", { class: "fb-sub", text: `at ${fmtAt(t.at)} · ${by}` })] };
      return { order: 2, kids: [el("span", { class: "fb-st late" }, [
        el("span", { class: "dot", "aria-hidden": "true", text: "!" }), `Due ${ago((now - t.at) / 1000)} ago`]),
      el("span", { class: "fb-sub", text: `not seen up yet · ${by}` })] };
    }
    function draw() {
      board.replaceChildren(); cells.length = 0;
      const home = server < 2000 ? ELYOS : ASMO;
      const maps = [...home, ...Object.keys(d.maps).map(Number).filter((m) => !ELYOS.includes(m) && !ASMO.includes(m))];
      let known = 0, up = 0;
      for (const m of maps) {
        const here = d.bosses.filter((b) => b[2] === m);
        if (!here.length) continue;
        const rows = here.map((b) => ({ b, t: said(b[0]) }));
        rows.forEach((r) => { r.s = status(r.t); if (r.t) known++; if (r.t && r.t.up) up++; });
        rows.sort((a, c) => a.s.order - c.s.order || (a.s.at || 0) - (c.s.at || 0) || a.b[3].localeCompare(c.b[3]));
        const list = el("div", { class: "fb-list" });
        for (const { b, s } of rows) {
          const pet = b[4] && pets.get(b[4]);
          const st = el("div", { class: "fb-status" }, s.kids);
          cells.push({ b, st });
          list.append(el("div", { class: "fb-row" }, [
            bossPic(b[1], "fb-pic") || el("span", { class: "bpic fb-pic none", "aria-hidden": "true" }),
            el("div", { class: "fb-name" }, [el("b", { text: b[3] }),
              pet ? el("a", { class: "fb-pet", href: `#/field/pet/${pet[0]}`, title: `Gives the pet ${pet[1]}` },
                [petPic(pet[0], pet[5], "petpic sm"), `Pet: ${pet[1]}`]) : null]),
            st,
            window.DMAlarms ? DMAlarms.bell(`fb:${b[0]}`, b[3], "fb-bell") : null,
          ]));
        }
        board.append(el("section", { class: "panel fb-map" }, [
          el("div", { class: "hd" }, [el("span", { text: d.maps[m] || `Map ${m}` }),
            el("span", { class: "sub", text: `${here.length} boss${here.length === 1 ? "" : "es"}` })]),
          list]));
      }
      note.textContent = feed ? `${known} of the bosses known · ${up} up · asked ${ago((Date.now() - asked) / 1000)} ago`
        : "No live times: this site isn't connected to a DisMeter server, or it knows nothing of this one yet.";
    }
    function tick() {
      if (!view.isConnected) { clearInterval(timer); return; }
      if (Date.now() - asked > ASK_EVERY * 1000) { ask(); return; }
      for (const c of cells) c.st.replaceChildren(...status(said(c.b[0])).kids);
      drawClock();
      const now = Date.now(); let stale = false;
      for (const x of sched.querySelectorAll(".fs-st")) {
        if (x.dataset.end) { const s = (x.dataset.end - now) / 1000; if (s <= 0) stale = true; else x.lastChild.textContent = `On now · ends in ${left(s)}`; }
        else { const s = (x.dataset.at - now) / 1000; if (s <= 0) stale = true; else x.textContent = `in ${until(s)}`; }
      }
      if (stale) drawSched();
    }
    gPick.addEventListener("change", () => { fillServers(); pick.value = pick.querySelector("option").value; pick.dispatchEvent(new Event("change")); });
    pick.addEventListener("change", () => { server = +pick.value; localStorage.setItem(SERVER_KEY, server); feed = null; sumP = null; ask(); drawClock(); drawSched();
      if (!histBox.hidden) { histFor = server; historyPanel(histBox, d, server, serverName(names, server)); } else histFor = null;
      dispatchEvent(new Event("dm-field-server")); });
    drawClock(); drawSched();
    await ask();
    timer = setInterval(tick, 1000);

    petsBox.append(petsPanel(d, pets, server));
    const petTab = tabs.querySelector('[data-t="pets"]'), paintTab = () => { const n = d.pets.filter((p) => ownedSet().has(p[0])).length;
      petTab.textContent = n ? `Pets ${n}/${d.pets.length}` : `Pets (${d.pets.length})`; };
    addEventListener("dm-pets", paintTab); paintTab();
  }

  // -- history: when each boss spawned and was first seen dead on a server, 14 days (GET /v1/field/<server>/history.json).
  // Each spawn is a bar to when it was first seen dead (at most that long up), ticks where nobody saw it die.
  async function historyPanel(box, d, server, serverName) {
    box.replaceChildren(el("p", { class: "muted", text: "Loading…" }));
    const h = await apiJSON(`v1/field/${server}/history.json`).catch(() => null);
    if (!h || h.server !== server) {
      box.replaceChildren(el("p", { class: "muted", text: "No history: this site isn't connected to a DisMeter server, or it has none for this server yet." }));
      return;
    }
    const skew = Date.now() - h.now;
    const known = new Map(d.bosses.map((b) => [b[0], b]));
    let span = innerWidth < 700 ? 1 : 3;
    const seg = el("div", { class: "seg" }, [[1, "24 hours"], [3, "3 days"], [h.days, `${h.days} days`]].map(([k, label]) =>
      el("button", { class: "seg-b", "data-k": k, text: label, onclick: () => { span = k; draw(); } })));
    const body = el("div", { class: "fh-body" });
    box.replaceChildren(el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: `History · ${serverName || server}` }),
        el("span", { class: "sub", text: "spawns, and when players first saw each boss dead" }), el("span", { class: "spacer" }), seg]),
      body]));
    function draw() {
      for (const b of seg.children) b.classList.toggle("on", +b.dataset.k === span);
      const end = Date.now(), start = end - span * 86400e3, X = (t) => `${Math.max(0, Math.min(100, ((t + skew - start) / (end - start)) * 100))}%`;
      const days = [];
      for (let t = new Date(start).setHours(24, 0, 0, 0); t < end; t += 86400e3) days.push(t);
      const rows = h.bosses.filter((b) => b.spawns.length || b.deaths.length).map((b) => ({ b, info: known.get(b.boss) }))
        .sort((a, c) => (a.info ? a.info[3] : "").localeCompare(c.info ? c.info[3] : ""));
      if (!rows.length) { body.replaceChildren(el("p", { class: "muted", text: "Nothing reported on this server in the last two weeks." })); return; }
      body.replaceChildren(el("div", { class: "fh-row fh-head" }, [el("span", { text: "Boss" }),
        el("span", { class: "fh-axis" }, days.map((t) => el("span", { style: `left:${X(t - skew)}`, text: new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric" }) }))),
        el("span", { class: "n", text: "Up, median" }), el("span", { class: "n", text: "Spawns" })]),
        ...rows.map(({ b, info }) => {
          const marks = [];
          for (const [at, n] of b.spawns) {
            if (at + skew < start - 86400e3) continue;
            const dead = b.deaths.map((x) => x[0]).filter((t) => t >= at).sort((p, q) => p - q)[0];
            const until = dead && dead - at <= 86400e3 ? dead : null;
            marks.push(el("i", { class: "fh-up" + (n < 2 ? " one" : ""), style: `left:${X(at)};width:calc(${until ? X(until) : X(at)} - ${X(at)} + 3px)`,
              title: `Spawned ${new Date(at + skew).toLocaleString()}${until ? `, seen dead ${new Date(until + skew).toLocaleTimeString()} (up at most ${left((until - at) / 1000)})` : ""} · ${n} player${n === 1 ? "" : "s"}` }));
          }
          for (const [seen, back, n] of b.deaths) {
            if (seen + skew < start) continue;
            marks.push(el("i", { class: "fh-dead", style: `left:${X(seen)}`, title: `Seen dead ${new Date(seen + skew).toLocaleString()} · back ${new Date(back + skew).toLocaleString()} · ${n} player${n === 1 ? "" : "s"}` }));
          }
          const inSpan = b.spawns.filter(([at]) => at + skew >= start).length;
          return el("div", { class: "fh-row" }, [
            el("span", { class: "fh-name" }, [info ? bossPic(info[1], "fb-pic sm") : null, el("span", { text: info ? info[3] : `Boss ${b.boss}` })]),
            el("span", { class: "fh-strip" }, [...days.map((t) => el("i", { class: "fh-day", style: `left:${X(t - skew)}` })), ...marks]),
            el("span", { class: "n", text: b.up != null ? left(b.up / 1000) : "—" }),
            el("span", { class: "n", text: String(inSpan) })]);
        }),
        el("div", { class: "legend" }, [
          el("span", { class: "it" }, [el("span", { class: "fh-k up" }), "Up: spawn to first seen dead"]),
          el("span", { class: "it" }, [el("span", { class: "fh-k one" }), "Seen by one player only"]),
          el("span", { class: "it" }, [el("span", { class: "fh-k dead" }), "First seen dead"])]));
    }
    draw();
  }

  // -- the pets: every one, where it's found, by kind
  // -- the pet collection: every pet, where it comes from, and (kept in this browser) which you have. Progress by kind
  // and by map, what to farm next (the maps with the most you're missing, a field boss's live time and an alarm),
  // and a code to carry your collection to another browser or show it to a friend (#/field/pets/<code>).
  const OWN_KEY = "dm-pets-owned";
  const ownedSet = () => { try { return new Set(JSON.parse(localStorage.getItem(OWN_KEY) || "[]")); } catch { return new Set(); } };
  const saveOwned = (set) => localStorage.setItem(OWN_KEY, JSON.stringify([...set].sort((a, b) => a - b)));
  // a collection as a short code: one bit a pet, in the order of the pet list, base64url
  function codeOf(d, set) {
    const bytes = new Uint8Array(Math.ceil(d.pets.length / 8));
    d.pets.forEach((p, i) => { if (set.has(p[0])) bytes[i >> 3] |= 1 << (i & 7); });
    let n = bytes.length; while (n > 1 && !bytes[n - 1]) n--;  // the pets you don't have at the end: left off
    return btoa(String.fromCharCode(...bytes.subarray(0, n))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function setOf(d, code) {
    try {
      const raw = atob(code.replace(/-/g, "+").replace(/_/g, "/")), out = new Set();
      d.pets.forEach((p, i) => { if ((raw.charCodeAt(i >> 3) || 0) >> (i & 7) & 1) out.add(p[0]); });
      return out;
    } catch { return null; }
  }

  function petsPanel(d, pets, server) {
    const want = location.hash.match(/^#\/field\/pet\/(\d+)/);
    const theirs = location.hash.match(/^#\/field\/pets\/([A-Za-z0-9_-]{4,})/);
    const other = theirs ? setOf(d, theirs[1]) : null;  // someone else's collection, to look at (yours isn't touched)
    let owned = ownedSet();
    const mine = () => other || owned;
    let kind = "", find = "", show = "all", map = "", layout = /^#\/field\/pet(s\/map|\/\d+\/map)/.test(location.hash) ? "map" : "cards";
    let pm = null, viewer = null, want2 = 0;  // the pet map's data (fetched the first time it's shown) and its view
    const byBoss = new Map(d.bosses.filter((b) => b[4]).map((b) => [b[4], b]));  // pet -> the field boss that gives it
    const grid = el("div", { class: "pets" });
    const count = el("span", { class: "sub" });
    const input = el("input", { type: "search", class: "pet-find", placeholder: "Find a pet or a monster", "aria-label": "Find a pet" });
    const chips = el("div", { class: "ev-chips" }, ["", ...KINDS].map((k) => el("button", { class: "evc" + (k ? "" : " on"),
      "data-k": k, text: k || "All", "aria-pressed": String(!k) })));
    const seg = el("div", { class: "seg", role: "group", "aria-label": "Show" }, [["all", "All"], ["missing", "Missing"], ["owned", "Owned"]].map(([k, t]) =>
      el("button", { class: "seg-b" + (k === show ? " on" : ""), "data-k": k, text: t, onclick: () => { show = k; for (const x of seg.children) x.classList.toggle("on", x.dataset.k === k); draw(); } })));
    const mapIds = [...new Set(d.pets.flatMap((p) => p[4].map((w) => w[0])))].sort((a, b) => String(d.maps[a] || a).localeCompare(String(d.maps[b] || b)));
    const mapPick = el("select", { class: "srv", "aria-label": "Map" }, [el("option", { value: "", text: "Every map" }),
      ...mapIds.map((m) => el("option", { value: m, text: d.maps[m] || `Map ${m}` }))]);
    mapPick.addEventListener("change", () => { map = mapPick.value; draw(); });
    const looks = el("div", { class: "seg", role: "group", "aria-label": "Layout" }, [["cards", "Cards"], ["map", "Map"]].map(([k, t]) =>
      el("button", { class: "seg-b" + (k === layout ? " on" : ""), "data-k": k, text: t, onclick: () => setLayout(k) })));
    const setLayout = (k) => { layout = k; for (const x of looks.children) x.classList.toggle("on", x.dataset.k === k);
      mapPick.firstChild.hidden = k === "map"; draw(); };
    if (layout === "map") mapPick.firstChild.hidden = true;
    const prog = el("div", { class: "pc-prog" }), next = el("div", { class: "pc-next" });
    let live = new Map();  // pet id -> its field boss's live row on your server

    const toggle = (id) => {
      if (other) return;
      owned = ownedSet();
      owned.has(id) ? owned.delete(id) : owned.add(id);
      saveOwned(owned); draw();
      dispatchEvent(new Event("dm-pets"));
    };
    const whereText = (p) => p[4].length ? p[4].map((w) => `${d.maps[w[0]] || w[0]}: ${w[1]}`).join(" · ") : "Not from monsters";
    const liveEl = (id) => {
      const r = live.get(id); if (!r) return null;
      const now = Date.now();
      return r.up ? el("span", { class: "pc-live up" }, [el("span", { class: "dot", text: "●" }), `${r.name} is up`])
        : r.at > now ? el("span", { class: "pc-live due" }, [el("span", { class: "dot", text: "◷" }), `${r.name} back in ${left((r.at - now) / 1000)}`]) : null;
    };
    function card(p) {
      const has = mine().has(p[0]), boss = byBoss.get(p[0]);
      const c = el("div", { class: "pet" + (has ? " own" : "") + (want && +want[1] === p[0] ? " picked" : ""), id: `pet-${p[0]}` }, [
        el("button", { class: "pc-check", type: "button", "aria-pressed": String(has), disabled: other ? "" : null,
          title: other ? "Their collection" : has ? "You have it: click if you don't" : "Click when you have it", "aria-label": `${p[1]}: ${has ? "owned" : "not owned"}`,
          onclick: () => toggle(p[0]) }, [has ? "✓" : ""]),
        petPic(p[0], p[5]),
        el("div", { class: "pet-tx" }, [
          el("b", { text: p[1] }),
          el("span", { class: "pet-kind", text: p[2] + (p[3] ? " · special" : "") + (boss ? " · field boss" : "") }),
          el("span", { class: "pet-where", title: whereText(p), text: whereText(p) }),
          liveEl(p[0]),
        ]),
        boss && window.DMAlarms && !has ? DMAlarms.bell(`fb:${boss[0]}`, boss[3], "sm") : null,
        p[4].length ? el("button", { class: "pc-where", type: "button", title: "Where it's found, on the map", "aria-label": `${p[1]} on the map`,
          onclick: () => { const m = String((p[4].find((w) => !(server < 2000 ? ASMO : ELYOS).includes(+w[0])) || p[4][0])[0]);
            map = m; mapPick.value = m; if (viewer) viewer.focus(p[0]); else want2 = p[0]; setLayout("map"); if (viewer && want2) { viewer.focus(want2); want2 = 0; }
            grid.scrollIntoView({ block: "start", behavior: "smooth" }); } }, [ICON_PIN()]) : null,
      ]);
      return c;
    }
    const passes = (p, set, q) => (!kind || p[2] === kind) && (show === "all" || (show === "owned") === set.has(p[0]))
      && (!q || p[1].toLowerCase().includes(q) || p[4].some((w) => w[1].toLowerCase().includes(q)));
    function draw() {
      const set = mine(), q = find.toLowerCase();
      if (layout === "map") {
        if (!pm) { grid.replaceChildren(el("p", { class: "muted", text: "Loading the map…" })); loadPetMap().then((x) => { pm = x; if (grid.isConnected) draw(); }).catch(() => { grid.replaceChildren(el("p", { class: "muted", text: "The pet map couldn't be loaded." })); }); }
        else {
          if (!pm.maps[map]) { map = String(pm.maps[server < 2000 ? 1010 : 1110] ? (server < 2000 ? 1010 : 1110) : Object.keys(pm.maps)[0]); mapPick.value = map; }
          if (!viewer || viewer.map !== map) viewer = petMapView(d, pm, map, { petPic, toggle, other: !!other, focus: (want && +want[1]) || 0 });
          viewer.draw(d.pets.filter((p) => passes(p, set, q)), set);
          if (want2) { viewer.focus(want2); want2 = 0; }
          if (grid.firstChild !== viewer.node) grid.replaceChildren(viewer.node);
        }
        grid.classList.add("as-map");
      } else {
        grid.classList.remove("as-map");
        const list = d.pets.filter((p) => passes(p, set, q) && (!map || p[4].some((w) => String(w[0]) === map)));
        grid.replaceChildren(...(list.length ? list.map(card) : [el("p", { class: "muted", text: show === "missing" ? "Nothing missing here. ✓" : "No pets match." })]));
        count.textContent = `${list.length} shown`;
      }
      // progress: all, then each kind
      const bar = (label, have, of, cls = "") => el("div", { class: "pc-bar " + cls }, [el("span", { class: "pc-k", text: label }),
        el("span", { class: "pc-track" }, [el("span", { style: `width:${of ? (have / of) * 100 : 0}%` })]), el("b", { class: "n", text: `${have}/${of}` })]);
      const got = d.pets.filter((p) => set.has(p[0])).length;
      prog.replaceChildren(el("div", { class: "pc-big" }, [el("b", { text: `${got}` }), el("span", { class: "muted", text: ` of ${d.pets.length} pets` }),
        el("span", { class: "pc-pct", text: `${Math.round((got / (d.pets.length || 1)) * 100)}%` })]),
      bar("All", got, d.pets.length, "all"),
      ...KINDS.map((k) => { const of = d.pets.filter((p) => p[2] === k); return of.length ? bar(k, of.filter((p) => set.has(p[0])).length, of.length) : null; }).filter(Boolean));
      // farm next: the maps with the most pets you're missing
      const missing = new Map();
      const away = server < 2000 ? ASMO : ELYOS;  // the other side's home maps: not yours to farm
      for (const p of d.pets) if (!set.has(p[0])) for (const w of p[4]) if (!away.includes(+w[0])) (missing.get(w[0]) || missing.set(w[0], []).get(w[0])).push(p);
      const top = [...missing].sort((a, b) => b[1].length - a[1].length).slice(0, 4);
      next.replaceChildren(el("h4", { text: other ? "They could farm next" : "Farm next" }), ...(top.length ? top.map(([m, ps]) =>
        el("button", { class: "pc-map", type: "button", title: `Show ${d.maps[m] || m}'s missing pets`, onclick: () => { map = String(m); mapPick.value = map; show = "missing";
          for (const x of seg.children) x.classList.toggle("on", x.dataset.k === "missing"); draw(); grid.scrollIntoView({ block: "start", behavior: "smooth" }); } }, [
          el("b", { text: d.maps[m] || `Map ${m}` }), el("span", { class: "muted", text: `${ps.length} missing` }),
          el("span", { class: "pc-pics" }, ps.slice(0, 6).map((p) => petPic(p[0], p[5], "petpic xs")))])) : [el("p", { class: "muted", text: "Every pet from monsters collected. ✓" })]));
    }

    chips.addEventListener("click", (e) => {
      const b = e.target.closest(".evc"); if (!b) return;
      kind = b.dataset.k;
      for (const c of chips.children) { c.classList.toggle("on", c === b); c.setAttribute("aria-pressed", String(c === b)); }
      draw();
    });
    let wait = 0;
    input.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(() => { find = input.value.trim(); draw(); }, 150); });
    addEventListener("storage", (e) => { if (e.key === OWN_KEY && grid.isConnected) { owned = ownedSet(); draw(); } });

    // carry it: a code for another browser, a link to show a friend, and taking a code in
    const said = el("span", { class: "muted pc-said", role: "status" });
    const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); said.textContent = `${what} copied`; } catch { prompt(`Copy ${what.toLowerCase()}`, text); } };
    const tools = other ? el("div", { class: "pc-tools" }, [el("span", { class: "pc-them", text: "You're looking at someone else's collection." }),
      el("button", { class: "seg-b", type: "button", text: "Make it mine", title: "Replace your collection with this one", onclick: () => {
        if (!confirm("Replace your pet collection in this browser with this one?")) return;
        saveOwned(other); location.hash = "#/field/pets"; } }),
      el("a", { class: "seg-b", href: "#/field/pets", text: "Back to mine" })])
      : el("div", { class: "pc-tools" }, [
        el("button", { class: "seg-b", type: "button", text: "Share my collection", onclick: () => copy(`${location.origin}${location.pathname}#/field/pets/${codeOf(d, ownedSet())}`, "Link") }),
        el("button", { class: "seg-b", type: "button", text: "Copy code", title: "To bring your collection to another browser", onclick: () => copy(codeOf(d, ownedSet()), "Code") }),
        el("button", { class: "seg-b", type: "button", text: "Paste code", onclick: () => {
          const c = (prompt("Paste a collection code (from Copy code)") || "").trim(); if (!c) return;
          const set = setOf(d, c); if (!set) { said.textContent = "That isn't a collection code"; return; }
          if (!confirm(`Replace your collection with this one (${set.size} pets)?`)) return;
          saveOwned(set); owned = set; draw(); dispatchEvent(new Event("dm-pets")); said.textContent = `${set.size} pets taken in`; } }),
        said]);

    draw();
    const panel = el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: other ? "Their pet collection" : "Pet collection" }), count]),
      el("div", { class: "bd" }, [el("div", { class: "pc-top" }, [prog, next]), tools,
        el("div", { class: "pet-bar" }, [looks, input, seg, mapPick, chips]), grid]),
    ]);
    // the field bosses' live times on your server, for the pets they give
    summary().then((sm) => {
      if (!sm || !grid.isConnected) return;
      live = new Map(sm.rows.map((r) => { const b = d.bosses.find((x) => x[0] === r.code); return b && b[4] ? [b[4], r] : null; }).filter(Boolean));
      if (live.size) draw();
    }).catch(() => {});
    const tick = setInterval(() => { if (!grid.isConnected) { clearInterval(tick); return; }
      for (const x of grid.querySelectorAll(".pc-live.due")) { const id = +x.closest(".pet").id.slice(4), r = live.get(id);
        if (r && r.at > Date.now()) x.lastChild.textContent = `${r.name} back in ${left((r.at - Date.now()) / 1000)}`; } }, 1000);
    if (want) requestAnimationFrame(() => { const p = document.getElementById(`pet-${want[1]}`); if (p) p.scrollIntoView({ block: "center" }); });
    return panel;
  }

  // -- what's up and what's next on the remembered server, for the home page and the header's pill.
  // One ask a minute however many places want it.
  let sumAt = 0, sumP = null;
  function summary() {
    if (sumP && Date.now() - sumAt < ASK_EVERY * 1000) return sumP;
    sumAt = Date.now();
    return (sumP = (async () => {
      const d = await loadField();
      if (!d) return null;
      const names = new Map(d.servers), server = chosenServer(d);
      const out = { server, name: serverName(names, server), rows: [], live: false };
      const f = await apiJSON(`v1/field/${server}.json`).catch(() => null);
      if (!f || f.server !== server || !Array.isArray(f.bosses)) return out;
      out.live = true;
      const skew = Date.now() - f.now, now = Date.now();
      const of = new Map(d.bosses.map((b) => [b[0], b]));
      const pets = new Map(d.pets.map((p) => [p[0], p]));
      for (const r of f.bosses) {
        const b = of.get(r[0]);
        if (!b) continue;
        const t = { up: !!r[1], at: r[2] + skew, seen: r[3] + skew, players: r[4] };
        if (t.up ? now - t.seen > GONE * 1000 : t.at <= now) continue;  // gone quiet, or late: not worth a line here
        const pet = b[4] && pets.get(b[4]);
        out.rows.push({ ...t, code: b[0], npc: b[1], name: b[3], where: d.maps[b[2]] || "", pet: pet ? pet[1] : "" });
      }
      out.rows.sort((a, c) => (c.up - a.up) || (a.up ? c.at - a.at : a.at - c.at));
      return out;
    })());
  }

  // the group of the server you picked (or guessed from this PC's time zone), without loading field.json
  function myRegion() {
    const s = +localStorage.getItem(SERVER_KEY) || 0;
    return s ? regionOf(s) : REGIONS.find((r) => r.d === guessRegion()) || REGIONS[0];
  }

  window.DMField = { viewField, summary, ago, left, until, at, timetable, happenings, regionOf, myRegion, REGIONS, EVENTS };
})();
