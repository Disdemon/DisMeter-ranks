// #/field: the open world's field bosses on one game server (when they're up or back, from what DisMeter
// players' games told the server: GET /v1/field/<server>.json) and the pets you collect there.
// What doesn't change (bosses, pets, maps, servers) is assets/game/field.json, made by tools/import_art.py.
(function () {
  "use strict";
  const FRESH = 300, GONE = 1800;  // seconds, as the client's shared.cpp: up but not seen lately; nobody knows
  const ASK_EVERY = 60;            // seconds between asking the server again (the client's kFieldEvery)
  const KINDS = ["Feral", "Intellect", "Nature", "Trans", "Special"];
  const ELYOS = [1010, 1011], ASMO = [1110, 1111];  // their home regions; Reshanta's are everyone's
  const SERVER_KEY = "dm-field-server";

  let data = null;
  const loadField = () => data || (data = fetch("assets/game/field.json").then((r) => (r.ok ? r.json() : null)).catch(() => null));

  const ago = (s) => s < 90 ? `${Math.max(0, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
  const left = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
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
    let server = +localStorage.getItem(SERVER_KEY) || 0;
    if (!names.has(server)) server = d.servers[0] ? d.servers[0][0] : 1001;

    // -- the server picker
    const pick = el("select", { class: "srv", "aria-label": "Game server" }, [
      el("optgroup", { label: "Elyos" }, d.servers.filter((s) => s[0] < 2000).map((s) => el("option", { value: s[0], text: s[1] }))),
      el("optgroup", { label: "Asmodians" }, d.servers.filter((s) => s[0] >= 2000).map((s) => el("option", { value: s[0], text: s[1] }))),
    ]);
    pick.value = String(server);
    const note = el("span", { class: "muted fb-note" });
    const board = el("div", { class: "fb-board" });
    const timers = el("div", {}, [el("div", { class: "fb-bar" }, [el("label", { class: "muted", text: "Server" }), pick, note]), board]);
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
      if (t === "history" && histFor !== server) { histFor = server; historyPanel(histBox, d, server, names.get(server)); }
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
      el("span", { class: "fb-sub", text: `at ${at(t.at)} · ${by}` })] };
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
    }
    pick.addEventListener("change", () => { server = +pick.value; localStorage.setItem(SERVER_KEY, server); feed = null; sumP = null; ask();
      if (!histBox.hidden) { histFor = server; historyPanel(histBox, d, server, names.get(server)); } else histFor = null;
      dispatchEvent(new Event("dm-field-server")); });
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
      const names = new Map(d.servers);
      let server = +localStorage.getItem(SERVER_KEY) || 0;
      if (!names.has(server)) server = d.servers[0] ? d.servers[0][0] : 1001;
      const out = { server, name: names.get(server) || `Server ${server}`, rows: [], live: false };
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

  window.DMField = { viewField, summary, ago, left, at };
})();
