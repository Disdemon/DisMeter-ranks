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

    petsBox.append(petsPanel(d, pets));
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
  function petsPanel(d, pets) {
    const want = location.hash.match(/^#\/field\/pet\/(\d+)/);
    let kind = "", find = "";
    const grid = el("div", { class: "pets" });
    const count = el("span", { class: "sub" });
    const input = el("input", { type: "search", class: "pet-find", placeholder: "Find a pet or a monster", "aria-label": "Find a pet" });
    const chips = el("div", { class: "ev-chips" }, ["", ...KINDS].map((k) => el("button", { class: "evc" + (k ? "" : " on"),
      "data-k": k, text: k || "All", "aria-pressed": String(!k) })));
    function show() {
      const q = find.toLowerCase();
      const list = d.pets.filter((p) => (!kind || p[2] === kind) && (!q || p[1].toLowerCase().includes(q)
        || p[4].some((w) => w[1].toLowerCase().includes(q))));
      grid.replaceChildren(...list.map((p) => el("div", { class: "pet" + (want && +want[1] === p[0] ? " picked" : ""), id: `pet-${p[0]}` }, [
        petPic(p[0], p[5]),
        el("div", { class: "pet-tx" }, [
          el("b", { text: p[1] }),
          el("span", { class: "pet-kind", text: p[2] + (p[3] ? " · special" : "") }),
          el("span", { class: "pet-where", title: p[4].map((w) => `${d.maps[w[0]] || w[0]}: ${w[1]}`).join("\n") || "",
            text: p[4].length ? p[4].map((w) => `${d.maps[w[0]] || w[0]}: ${w[1]}`).join(" · ") : "Not from monsters" }),
        ]),
      ])));
      count.textContent = `${list.length} of ${d.pets.length}`;
    }
    chips.addEventListener("click", (e) => {
      const b = e.target.closest(".evc"); if (!b) return;
      kind = b.dataset.k;
      for (const c of chips.children) { c.classList.toggle("on", c === b); c.setAttribute("aria-pressed", String(c === b)); }
      show();
    });
    let wait = 0;
    input.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(() => { find = input.value.trim(); show(); }, 150); });
    show();
    const panel = el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Pets" }), count]),
      el("div", { class: "bd" }, [el("div", { class: "pet-bar" }, [input, chips]), grid]),
    ]);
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
