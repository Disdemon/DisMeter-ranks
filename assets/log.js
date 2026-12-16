// Combat log pages: #/log/<id> (WCL-style tables, player detail, deaths, boss casts) and
// #/log/<id>/replay (top-down playback). Both read what the server serves at /v1/logs/…
// (dismeter-log-1 / dismeter-replay-1); the demo copy sits under data/v1/logs/.
// Class identity is always a text label (nine classes is past the categorical cap), so every
// bar is the one accent hue; status colours (deadly/danger) only mean death and boss threat
// and always carry a shape + label.
(function () {
  const MODES = [
    { id: "done", label: "Damage done", rate: "DPS" },
    { id: "healing", label: "Healing", rate: "HPS" },
    { id: "taken", label: "Damage taken", rate: "DTPS" },
  ];
  const ABBR = ["", "Gl", "Te", "As", "Ra", "So", "Sp", "Cl", "Ch", "Br"];
  const CLASSES = ["", "Gladiator", "Templar", "Assassin", "Ranger", "Sorcerer", "Spiritmaster",
    "Cleric", "Chanter", "Brawler"];
  // what the game shows of anyone, in the client's order (gearpart.cpp kSlotNames)
  const SLOTS = ["", "Weapon", "Helm", "Shoulders", "Chest", "Legs", "Gloves", "Boots", "Cloak", "Necklace", "Earring", "Earring"];
  // the uploader's own gear comes from their inventory, its slots numbered another way (the client's seenSlot)
  const OWN_SLOTS = { 1: "Weapon", 2: "Off hand", 3: "Helm", 4: "Shoulders", 5: "Chest", 6: "Legs", 7: "Gloves", 8: "Boots",
    10: "Necklace", 11: "Earring", 12: "Earring", 13: "Ring", 14: "Ring", 15: "Bracelet", 16: "Bracelet", 17: "Belt", 19: "Cloak",
    22: "Amulet", 23: "Rune", 24: "Rune", 41: "Arcana", 42: "Arcana", 43: "Arcana", 44: "Arcana", 45: "Arcana" };
  const ownGear = (worn) => worn.some((w) => w.level > 0);
  // an item's grade colour, as the game's (the client's gradeColor)
  const gradeHex = (g) => g >= 71 ? "#04DDD9" : g >= 61 ? "#FF5C7A" : g >= 51 ? "#FF8A3C" : g >= 41 ? "#F3C64B" : g >= 31 ? "#58A6FF"
    : g >= 21 ? "#6FCF7F" : g >= 11 ? "#E3E8ED" : "#B3BDC8";
  const NOBODY = 65535;
  let DMtip = { show() {}, hide() {} };  // the page's tooltip, for helpers that aren't handed DM

  const num = (n) => n == null ? "—" : Math.round(n).toLocaleString("en-US");
  const short = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M`
    : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : num(n);
  const pct = (a, b) => a != null && b ? `${((a / b) * 100).toFixed(1)}%` : "—";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const clock = (s) => `${mmss(s)}.${Math.floor((Math.abs(s) % 1) * 10)}`;

  // a pull's result as listed; a wipe with how much health the boss had left (WCL's "Wipe 34%")
  const resText = (l) => l.result === "kill" ? "✓ Kill"
    : `✕ ${resultWord(l.result)}${l.hp != null && l.hp > 0 ? ` · ${l.hp}%` : ""}`;

  // a log's replay, fetched once for all who want it
  const REPLAYS = new Map();
  function loadReplay(id) {
    if (!REPLAYS.has(id)) REPLAYS.set(id, apiJSON(`v1/logs/${id}.replay.json.gz`).catch((e) => { REPLAYS.delete(id); throw e; }));
    return REPLAYS.get(id);
  }

  // who a player is, as shown. A hidden name keeps its class: the numbers stay public (WCL-style).
  // Summons on our side (a Spiritmaster's spirits, pets whose owner wasn't known yet): the client writes them as
  // monsters, as it can't always tie them to their owner. They're ours if they deal the party's damage or heals and never
  // hit us, or by name. Not drawn on the replay (their owner doesn't steer them and they clutter it), nor listed as enemies.
  function oursOf(rp) {
    if (rp._ours) return rp._ours;
    const U = rp.units, H = rp.hits, ours = new Set(), hostile = new Set(), helps = new Set();
    for (let i = 0; i < H.t.length; i++) { if (H.kind[i] === 2) hostile.add(H.who[i]); else helps.add(H.who[i]); }
    U.forEach((u, k) => {
      if (u.kind === 0 && u.p == null && /'s pet$/.test(u.name || "")) ours.add(k);
      else if (u.kind === 3 && !hostile.has(k) && (helps.has(k) || /spirit/i.test(u.name || ""))) ours.add(k);
    });
    return (rp._ours = ours);
  }
  // "Fire Spirit (Kryos)" when the party has just the one Spiritmaster to own it
  function summonName(log, rp, k) {
    const u = rp.units[k], sm = log.players.map((pl, p) => (pl.cls === 6 ? p : -1)).filter((p) => p >= 0);
    return /'s pet$/.test(u.name || "") || sm.length !== 1 ? u.name || "Summon" : `${u.name || "Spirit"} (${who(log, sm[0]).name})`;
  }
  function who(log, p) {
    const pl = log.players[p];
    if (!pl) return { name: "Unknown", hidden: true, cls: 0 };
    return { name: pl.name || `Hidden ${pl.class || "player"}`, hidden: !pl.name, cls: pl.cls, pl };
  }
  function whoEl(log, p, extra = "") {
    const w = who(log, p);
    return el("span", { class: "who " + extra, style: ccStyle(CLASSES[w.cls]) || null }, [
      classBadge(CLASSES[w.cls], ABBR[w.cls]),
      el("span", { class: "nm" + (w.hidden ? " anon" : ""), text: w.name }),
      w.pl && w.pl.uploader ? el("span", { class: "up", title: "Uploaded this log", text: "uploader" }) : null,
    ]);
  }

  // -- the log page ----------------------------------------------------------------------
  let shell = null;  // the app's DM, for helpers drawn outside viewLog (tooltips)
  async function viewLog(id, DM) {
    DMtip = { show: DM.showTip, hide: DM.hideTip };
    auraF.by = auraF.on = -1;  // a new report starts unfiltered
    shell = DM;
    const { view } = DM;
    if (!/^[0-9a-f]{12}$/.test(id || "")) throw new Error("not a log id");
    const [log] = await Promise.all([apiJSON(`v1/logs/${id}.json.gz`), loadLookup()]);
    const secs = log.secs || 1;
    // parses: only a kill compares with ranked kills
    log.parses = {};
    const ranks = log.result === "kill" ? await loadRanks(log.boss.npc) : null;
    log.ranksDoc = ranks;
    if (ranks) for (const r of log.tables.done || []) {
      const cls = CLASSES[who(log, r.p).cls];
      const power = (log.players[r.p] || {}).power || 0, g = bracketOf(ranks, cls, power);
      log.parses[r.p] = { all: parseOf(ranks, cls, r.amount / secs), week: parseOf(ranks, cls, r.amount / secs, "week"),
        bracket: parseOf(ranks, cls, r.amount / secs, "all", power), range: g ? g.cp : null };
    }
    const parsed = Object.values(log.parses).some((x) => x.all != null);

    view.append(el("div", { class: "crumbs" }, [
      el("a", { href: "#/bosses", text: "Bosses" }), document.createTextNode(" › "),
      el("a", { href: `#/boss/${log.boss.npc}`, text: log.boss.name }), document.createTextNode(" › "),
      el("span", { text: `Log ${id}` }),
    ]));

    const kill = log.result === "kill";
    const when = new Date(log.start * 1000);
    view.append(withArt(el("div", { class: "boss-head" }, [
      bossPic(log.boss.npc, "head-pic"),
      el("div", {}, [
        el("h1", { text: log.boss.name }),
        el("div", { class: "where", text: [log.place, when.toLocaleString()].filter(Boolean).join(" · ") }),
      ]),
      el("span", { class: "badge " + (kill ? "kill-ok" : "enrage"),
        text: kill ? "✓ Kill" : resText({ result: log.result, hp: (log.meter.health || []).length ? log.meter.health[log.meter.health.length - 1] / 10 : null }) }),
      el("span", { class: "spacer" }),
      el("button", { class: "seg-b lk-copy", type: "button", title: "A link that shows this log's boss, result and top DPS when pasted into Discord",
        onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(shareLink("log", id)); b.textContent = "✓ Link copied"; }
          catch { prompt("Copy this link", shareLink("log", id)); } setTimeout(() => { b.textContent = "🔗 Copy link"; }, 2000); } }, ["🔗 Copy link"]),
      log.replay ? el("a", { class: "cta small", href: `#/log/${id}/replay` }, [
        el("span", { class: "ic", text: "▶" }), el("b", { text: "Watch replay" })]) : null,
    ]), log.boss.npc, log.map));
    view.append(DMReport.nightStrip(id));

    const deaths = log.deaths || [];
    const tot = log.meter.total;
    view.append(el("div", { class: "tiles" }, [
      DM.tile("Duration", mmss(secs)),
      DM.tile("Party DPS", short(tot[0] / secs)),
      DM.tile("Party HPS", short(tot[1] / secs)),
      DM.tile("Deaths", String(deaths.length)),
      DM.tile("Players", String(log.players.length)),
      parsed ? (() => { const bp = Math.max(...Object.values(log.parses).map((x) => x.all ?? -1)), t = DM.tile("Best parse", bp < 0 ? "—" : String(bp));
        if (bp >= 0) t.querySelector(".v").classList.add("pv", `pz-${pzTier(bp)}`); return t; })() : null,
    ]));

    // ---- the report: view tabs over one filter (a part of the fight, a player), as Warcraft Logs' report pages.
    // The filter is kept in the address (?view=&from=&to=&src=), so a link opens the same view.
    const VIEWS = [["summary", "Summary"], ["done", "Damage done"], ["healing", "Healing"], ["taken", "Damage taken"],
      ...(log.replay ? [["casts", "Casts"], ["buffs", "Buffs"], ["debuffs", "Debuffs"], ["timeline", "Timeline"], ["interrupts", "Interrupts"], ["health", "Health"]] : []),
      ["deaths", deaths.length ? `Deaths ${deaths.length}` : "Deaths"], ["mech", "Mechanics"], ...(log.replay ? [["events", "Events"]] : [])];
    const q = new URLSearchParams(location.hash.split("?")[1] || "");
    let current = VIEWS.some((v) => v[0] === q.get("view")) ? q.get("view") : "summary";
    let src = q.has("src") && log.players[+q.get("src")] ? +q.get("src") : null;  // a player the views are about
    let win = null, rp = null;  // a part of the fight picked on the graph; the replay, fetched for it
    if (q.has("from") && q.has("to")) { const f = Math.max(0, +q.get("from")), t = Math.min(secs, +q.get("to")); if (t - f >= 0.5) win = [f, t]; }
    let open = src, by = "player", metric = "dps", sub = null;  // the open row; by player or ability; DPS or rDPS; casts' / auras' open row
    let fEnemy = q.get("en") || null, fAb = q.get("ab") || null, cut = Math.max(0, Math.min(9, +q.get("cut") || 0));  // WCL's target, ability, deaths cut-off
    const deathsAt = (log.deaths || []).map((d) => d.at).sort((x, y) => x - y);
    const cutAt = () => (cut && deathsAt.length >= cut ? deathsAt[cut - 1] : Infinity);
    const filtered = () => !!(win || fEnemy || fAb || cutAt() < secs);
    let pins = (q.get("pins") || "").split(".").filter((x) => x !== "" && log.players[+x]).map(Number);  // players drawn over the graph
    const pin = (p) => { pins = pins.includes(p) ? pins.filter((x) => x !== p) : [...pins, p].slice(-6); draw(); };
    let phases = [];  // [{label, a, b, title}]: the guide's HP phases and the stagger down windows, as one-click parts
    const needsRp = (v) => ["casts", "buffs", "debuffs", "events", "deaths", "timeline", "interrupts", "health"].includes(v) || (win && ["summary", "done", "healing", "taken"].includes(v))
      || (open != null && by === "player" && ["done", "healing", "taken"].includes(v))
      || ((fEnemy || fAb) && ["summary", "done", "healing", "taken"].includes(v));  // a player's skills: casts and hit spreads
    const tabBar = el("nav", { class: "rv-tabs", role: "tablist", "aria-label": "Report views" }, [
      ...VIEWS.map(([k, label]) => el("button", { class: "rv-tab", role: "tab", "data-v": k, text: label, onclick: () => setView(k) })),
      log.replay ? el("a", { class: "rv-tab rv-replay", href: `#/log/${id}/replay${win ? `/${win[0].toFixed(1)}` : ""}` }, ["▶ Replay"]) : null,
      (log.tables.done || []).length >= 2 ? el("a", { class: "rv-tab rv-cmp", title: "Two players side by side" }, ["⇄ Compare"]) : null]);
    const filterBar = el("div", { class: "rv-filter" }), pane = el("div", { class: "rv-pane" });
    view.append(el("div", { class: "rv" }, [tabBar, filterBar, pane]));
    function writeUrl() {
      const p = new URLSearchParams();
      if (current !== "summary") p.set("view", current);
      if (win) { p.set("from", win[0].toFixed(1)); p.set("to", win[1].toFixed(1)); }
      if (src != null) p.set("src", String(src));
      if (pins.length) p.set("pins", pins.join("."));
      if (fEnemy) p.set("en", fEnemy); if (fAb) p.set("ab", fAb); if (cut) p.set("cut", String(cut));
      const str = p.toString();
      history.replaceState(null, "", location.hash.split("?")[0] + (str ? `?${str}` : ""));
      const rl = tabBar.querySelector(".rv-replay");
      if (rl) rl.setAttribute("href", `#/log/${id}/replay${win ? `/${win[0].toFixed(1)}` : ""}`);
      const cl = tabBar.querySelector(".rv-cmp");
      if (cl) {  // the chosen player (else the top) against the next of their class, else the next biggest
        const rows = (log.tables.done || []).slice().sort((x, y) => y.amount - x.amount), me = src != null && rows.some((r) => r.p === src) ? src : rows[0].p;
        const cls = who(log, me).cls, mate = rows.find((r) => r.p !== me && who(log, r.p).cls === cls) || rows.find((r) => r.p !== me);
        cl.setAttribute("href", compareHref(id, me, id, mate.p));
      }
    }
    function setView(v) { current = v; open = src; sub = null; draw(); }
    function setWin(w) { win = w; open = src; sub = null; draw(); }
    function setSrc(p) { src = p; open = p; sub = null; draw(); }
    function filters() {
      const sel = el("select", { "aria-label": "Player", onchange: (e) => setSrc(e.target.value === "" ? null : +e.target.value) }, [
        el("option", { value: "", text: "Everyone" }),
        ...log.players.map((pl, k) => [k, who(log, k)]).sort((x, y) => x[1].name.localeCompare(y[1].name))
          .map(([k, w]) => el("option", { value: String(k), text: `${w.name} · ${CLASSES[w.cls] || "?"}`, selected: k === src ? "" : null }))]);
      return [
        phases.length ? el("div", { class: "ph-chips", role: "group", "aria-label": "Phases" }, [
          el("button", { class: "evc" + (win ? "" : " on"), text: "Whole fight", "aria-pressed": String(!win), onclick: () => setWin(null) }),
          ...phases.map((ph) => {
            const on = !!win && Math.abs(win[0] - ph.a) < 0.05 && Math.abs(win[1] - ph.b) < 0.05;
            return el("button", { class: "evc" + (on ? " on" : "") + (ph.down ? " down" : ""), text: ph.label, title: ph.title, "aria-pressed": String(on),
              onclick: () => setWin(on ? null : [ph.a, ph.b]) });
          })]) : null,
        el("div", { class: "rv-frow" }, [
          win ? el("span", { class: "win-on" }, [el("span", { class: "win-sw" }), "Showing ", el("b", { text: `${clock(win[0])} – ${clock(win[1])}` }),
            ` (${(win[1] - win[0]).toFixed(1)} s)`, el("button", { class: "btn-x", text: "✕ Whole fight", onclick: () => setWin(null) })])
            : el("span", { class: "muted win-hint", text: "Drag across the graph to look at part of the fight; every view follows." }),
          fEnemy || fAb || cut ? el("button", { class: "btn-x", title: "Take off the enemy, ability and death filters",
            text: `✕ ${[fEnemy, fAb, cut ? `to death ${cut}` : null].filter(Boolean).join(" · ")}`, onclick: () => { fEnemy = fAb = null; cut = 0; open = src; draw(); } }) : null,
          el("span", { class: "spacer" }),
          ...moreFilters(),
          el("label", { class: "rv-who" }, [el("span", { class: "muted", text: "Player" }), sel])])];
    }
    function moreFilters() {  // the other side, an ability, and a deaths cut-off (as WCL's), on the views they mean something for
      if (!["summary", "done", "healing", "taken"].includes(current)) return [];
      const out = [];
      if (log.replay && rp) {
        const enemies = [...new Set(rp.units.filter((u) => u.kind >= 2 && u.name).map((u) => u.name))].sort();
        const abil = [...new Set([...rp.hits.what].filter((w, i) => ["done", "healing", "taken"][rp.hits.kind[i]] === (current === "summary" ? "done" : current))
          .map((w) => (rp.whats[w] || {}).name || "?"))].sort();
        if (current !== "healing") out.push(el("label", { class: "rv-who" }, [el("span", { class: "muted", text: current === "taken" ? "From" : "Against" }),
          el("select", { "aria-label": current === "taken" ? "From which enemy" : "Against which enemy", onchange: (e) => { fEnemy = e.target.value || null; open = src; draw(); } }, [
            el("option", { value: "", text: "All enemies" }), ...enemies.map((n) => el("option", { value: n, text: n, selected: n === fEnemy ? "" : null }))])]));
        out.push(el("label", { class: "rv-who" }, [el("span", { class: "muted", text: "Ability" }),
          el("select", { "aria-label": "Ability", onchange: (e) => { fAb = e.target.value || null; open = src; draw(); } }, [
            el("option", { value: "", text: "All abilities" }), ...abil.map((n) => el("option", { value: n, text: n, selected: n === fAb ? "" : null }))])]));
      } else if (log.replay) out.push(el("button", { class: "btn sm", text: "More filters", title: "Load the replay for the enemy and ability filters",
        onclick: async () => { try { rp = await loadReplay(id); } catch (e) { rp = false; } draw(); } }));
      if (deathsAt.length) out.push(el("label", { class: "rv-who", title: "Leave out everything after this many deaths (WCL's cut-off)" }, [el("span", { class: "muted", text: "Stop at" }),
        el("select", { "aria-label": "Stop at a death", onchange: (e) => { cut = +e.target.value; open = src; draw(); } }, [
          el("option", { value: "0", text: "No cut-off" }), ...deathsAt.map((t, i) => el("option", { value: String(i + 1), text: `death ${i + 1} (${clock(t)})`, selected: cut === i + 1 ? "" : null }))])]));
      return out;
    }
    let drawn = 0;
    async function draw() {
      const mine = ++drawn;
      for (const t of tabBar.querySelectorAll(".rv-tab[data-v]")) { const on = t.dataset.v === current; t.classList.toggle("on", on); t.setAttribute("aria-selected", String(on)); }
      writeUrl();
      filterBar.replaceChildren(...filters().filter(Boolean));
      if (needsRp(current) && log.replay && !rp) {
        pane.replaceChildren(el("p", { class: "muted", text: "Loading the replay…" }));
        try { rp = await loadReplay(id); } catch (e) { rp = false; }
        if (mine !== drawn) return;
      }
      pane.replaceChildren(...viewOf(current).filter(Boolean));
    }
    const chartPanel = (mode) => el("div", { class: "panel rv-chart" }, [el("div", { class: "bd" }, [timeChart(log, MODES.some((m) => m.id === mode) ? mode : "done", DM, win, setWin, pins, pin)])]);
    const a0 = () => (win ? win[0] : 0), b0 = () => Math.min(win ? win[1] : secs, cutAt());
    function viewOf(v) {
      if (v === "summary") return summaryView();
      if (v === "done" || v === "healing" || v === "taken") return meterView(v);
      if (v === "interrupts" || v === "health") {
        if (!rp) return [el("p", { class: "muted", text: "Couldn't load the replay." })];
        return [el("div", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: v === "health" ? "Health" : "Interrupts" }),
          el("span", { class: "sub", text: v === "health" ? "everyone's health over the fight (WCL's Resources: hit points); pick a player to see just them" : "the other side's casts with a cast bar: how many went off and how many were stopped" })]),
          el("div", { class: "bd" }, [v === "health" ? healthView(log, rp, a0(), b0(), src, id, DMtip) : interruptsView(log, rp, a0(), b0(), id)])])];
      }
      if (v === "timeline") {
        if (!rp) return [el("p", { class: "muted", text: "Couldn't load the replay." })];
        return [el("div", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: src != null ? `${who(log, src).name}'s timeline` : "Timeline" }),
          el("span", { class: "sub", text: src != null ? "each skill's casts, and the buffs and debuffs on them" : "everyone's casts, the boss's casts and the deaths; pick a player for their skills one by one" })]),
          el("div", { class: "bd" }, [timelineView(log, rp, a0(), b0(), src, id)])])];
      }
      if (v === "casts" || v === "buffs" || v === "debuffs") {
        if (!rp) return [el("p", { class: "muted", text: "Couldn't load the replay." })];
        const toggle = (k) => { sub = sub === k ? null : k; draw(); };
        const body = v === "casts" ? castsView(log, rp, a0(), b0(), sub != null ? sub : src, toggle) : auraView(log, rp, a0(), b0(), v === "debuffs", sub, toggle);
        return [chartPanel("done"), el("div", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: VIEWS.find((x) => x[0] === v)[1] }),
          el("span", { class: "sub", text: win ? `${clock(win[0])} – ${clock(win[1])}` : "the whole fight" })]), el("div", { class: "bd" }, [body])])];
      }
      if (v === "deaths") {
        const ds = deaths.filter((d) => (src == null || d.p === src) && d.at >= a0() && d.at <= b0());
        return [chartPanel("taken"), el("div", { class: "panel" }, [
          el("div", { class: "hd" }, [el("span", { text: "Deaths" }), el("span", { class: "sub", text: "the last hits and heals before each one" })]),
          el("div", { class: "bd" }, ds.length ? ds.map((d) => deathCard(log, d, id, rp || null)) : [el("p", { class: "muted", text: deaths.length ? "No deaths in this filter." : "Nobody died." })])])];
      }
      if (v === "mech") {
        const casts = (log.meter.casts || []).filter((c) => c.at >= a0() && c.at <= b0()).sort((x, y) => x.at - y.at);
        return [chartPanel("done"), el("div", { class: "panel" }, [
          el("div", { class: "hd" }, [el("span", { text: "Boss casts" }), el("span", { class: "sub", text: `${casts.length} casts · big ones marked ◆` })]),
          el("div", { class: "bd casts" }, casts.length ? casts.map((c) => {
            const raw = (log.raw || []).find((x) => x[1] === c.skill && Math.abs(x[2] - c.at) < 1);
            return el("div", { class: "crow" + (c.big ? " big" : "") }, [
              log.replay ? el("a", { class: "t", href: `#/log/${id}/replay/${Math.max(0, c.at - 2).toFixed(1)}`, title: "Watch it", text: clock(c.at) }) : el("span", { class: "t", text: clock(c.at) }),
              el("span", { class: "mk", text: c.big ? "◆" : "·" }),
              el("span", { class: "nm", text: c.name || `Skill ${c.skill}` }),
              el("span", { class: "hp", title: "The boss's health when it began the cast", text: raw && raw[4] >= 0 ? `${(raw[4] / 10).toFixed(1)}% HP` : "" }),
              el("span", { class: "s", text: c.secs ? `${c.secs.toFixed(1)}s cast` : "instant" })]);
          }) : [el("p", { class: "muted", text: "No boss casts in this part." })])]), hitByPanel(log), staggerPanel(log)];
      }
      if (v === "events") {
        if (!rp) return [el("p", { class: "muted", text: "Couldn't load the replay." })];
        return [chartPanel("done"), el("div", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: "Events" }),
          el("span", { class: "sub", text: "every hit, heal, cast and buff the uploader's DisMeter saw" })]), el("div", { class: "bd" }, [eventsView(log, id, rp, { a: a0(), b: b0(), src })])])];
      }
      return [];
    }
    // the damage, healing or taken view: the graph, then the table by player or by ability
    function meterView(mode) {
      const rOk = mode === "done" && log.meter.rated && !filtered() && by === "player";
      let L = filtered() ? windowed(log, rp || null, a0(), b0(), { enemy: fEnemy, ability: fAb }) : log;
      const noAb = filtered() && !L.full;
      if (rOk && metric === "rdps") L = { ...log, rdps: true, tables: { ...log.tables, done: log.tables.done.map((r) => ({ ...r, dealt: r.amount, amount: r.rated || 0 })) } };
      const bar = el("div", { class: "win-bar" }, [
        el("div", { class: "seg by-seg" }, [["player", "By player"], ["ability", "By ability"]].map(([k, label]) =>
          el("button", { class: "seg-b" + (by === k || (k === "player" && noAb) ? " on" : ""), text: label, disabled: k === "ability" && noAb ? "" : null,
            title: k === "ability" && noAb ? "Needs the replay, which this log doesn't have" : "", onclick: () => { by = k; open = src; draw(); } }))),
        rOk ? el("div", { class: "seg by-seg", title: "rDPS: their damage plus what their buffs added to others' hits, less what others' buffs added to theirs" },
          [["dps", "DPS"], ["rdps", "rDPS"]].map(([k, label]) => el("button", { class: "seg-b" + (metric === k ? " on" : ""), text: label,
            onclick: () => { metric = k; open = src; draw(); } }))) : null,
        noAb ? el("span", { class: "muted", text: "amounts only: this log has no replay" }) : null]);
      const table = by === "ability" && !noAb ? abilityTable(L, mode, open, (k) => { open = open === k ? null : k; draw(); })
        : meterTable(L, mode, open, (p) => { open = open === p ? null : p; draw(); }, pins, pin, rp || null, [a0(), b0()]);
      return [el("div", { class: "panel rv-chart" }, [el("div", { class: "bd" }, [timeChart(log, mode, DM, win, setWin, pins, pin)]),
        el("div", { class: "bd", style: "padding-top:4px" }, [bar, table])])];
    }
    // the summary: the graph, the top of each table, deaths, boss casts and who was there
    function summaryView() {
      const L = filtered() ? windowed(log, rp || null, a0(), b0(), { enemy: fEnemy, ability: fAb }) : log, span = b0() - a0() || 1;
      const top = (mode, label, rate) => {
        const rows = (L.tables[mode] || []).slice().sort((x, y) => y.amount - x.amount).filter((r) => r.amount > 0);
        const most = rows.length ? rows[0].amount : 1, all = rows.reduce((t, r) => t + r.amount, 0);
        return el("div", { class: "panel rv-top" }, [
          el("div", { class: "hd" }, [el("button", { class: "rv-link", onclick: () => setView(mode), text: `${label} ›` }), el("span", { class: "sub", text: `${short(all / span)} ${rate}` })]),
          el("div", { class: "bd" }, rows.length ? rows.slice(0, 8).map((r) => el("button", { class: "rv-tr" + (r.p === src ? " on" : ""), style: ccStyle(CLASSES[who(log, r.p).cls]) || null,
            onclick: () => { src = r.p; setView(mode); } }, [whoEl(log, r.p), el("span", { class: "rv-bar" }, [el("i", { style: `width:${(100 * r.amount) / most}%` })]),
            el("b", { class: "n", text: short(r.amount / span) })])) : [el("p", { class: "muted", text: "Nothing in this part." })])]);
      };
      const ds = deaths.filter((d) => d.at >= a0() && d.at <= b0());
      const comp = new Map();
      for (const pl of log.players) comp.set(pl.cls, (comp.get(pl.cls) || 0) + 1);
      const casts = (log.meter.casts || []).filter((c) => c.big && c.at >= a0() && c.at <= b0()).sort((x, y) => x.at - y.at);
      return [chartPanel("done"),
        el("div", { class: "rv-tops" }, [top("done", "Damage done", "DPS"), top("healing", "Healing", "HPS"), top("taken", "Damage taken", "DTPS")]),
        el("div", { class: "rv-tops" }, [
          el("div", { class: "panel rv-top" }, [el("div", { class: "hd" }, [el("button", { class: "rv-link", onclick: () => setView("deaths"), text: "Deaths ›" }), el("span", { class: "sub", text: String(ds.length) })]),
            el("div", { class: "bd" }, ds.length ? ds.map((d) => el("button", { class: "rv-tr", onclick: () => { src = d.p; setView("deaths"); } }, [
              el("span", { class: "t muted", text: clock(d.at) }), whoEl(log, d.p), el("span", { class: "muted rv-why", text: d.what || "" })])) : [el("p", { class: "muted", text: "Nobody died." })])]),
          el("div", { class: "panel rv-top" }, [el("div", { class: "hd" }, [el("button", { class: "rv-link", onclick: () => setView("mech"), text: "Big boss casts ›" }), el("span", { class: "sub", text: String(casts.length) })]),
            el("div", { class: "bd" }, casts.length ? casts.slice(0, 10).map((c) => el("div", { class: "rv-tr" }, [el("span", { class: "t muted", text: clock(c.at) }),
              el("span", { text: c.name || `Skill ${c.skill}` }), el("span", { class: "muted rv-why", text: c.secs ? `${c.secs.toFixed(1)}s` : "" })])) : [el("p", { class: "muted", text: "None marked." })])]),
          el("div", { class: "panel rv-top" }, [el("div", { class: "hd" }, [el("span", { text: "Composition" }), el("span", { class: "sub", text: `${log.players.length} players` })]),
            el("div", { class: "bd rv-comp" }, [...comp].sort((x, y) => y[1] - x[1]).map(([c, n]) => el("span", { class: "rv-cc", style: ccStyle(CLASSES[c]) || null }, [
              classBadge(CLASSES[c], ABBR[c]), el("span", { text: CLASSES[c] || "Unknown" }), el("b", { text: `×${n}` })])))])])];
    }
    draw();
    phasesOf(log).then((ph) => { if (ph.length) { phases = ph; filterBar.replaceChildren(...filters().filter(Boolean)); } });

    // resist + capture footnotes
    const st = log.meter.stagger || [];
    if (st.length || log.resist) {
      const bits = [];
      if (log.resist && log.resist.hits) bits.push(`Boss resist sample: ${log.resist.strong} strong / `
        + `${log.resist.perfect} perfect of ${log.resist.hits} hits`);
      if (log.meter.caught != null) bits.push(`Capture caught ${(log.meter.caught * 100).toFixed(0)}% of the fight`);
      if (log.meter.lost) bits.push(`The capture dropped messages ${log.meter.lost} time${log.meter.lost === 1 ? "" : "s"}: numbers may run a little low`);
      if (log.uploaded) bits.push(`Uploaded ${new Date(log.uploaded * 1000).toLocaleString()}`);
      view.append(el("p", { class: "note", text: bits.join(" · ") }));
    }
  }

  // A fight's parts, as Warcraft Logs' phase filter: the boss guide's HP phases (guide/<base>.json.gz "hp": the
  // percents where a phase warning comes), cut where the boss's health first fell to each, and every stagger
  // window where it went down. Only parts the fight reached.
  async function phasesOf(log) {
    const out = [], m = log.meter, step = m.step || 1, hp = m.health || [], end = log.secs || hp.length * step;
    try {
      const all = await getJSON("guide/all.json.gz");
      const npc = log.boss.npc, entry = all.bosses.find((b) => b.npc == npc || (b.variants || []).some((v) => v[0] == npc));
      const g = entry && await getJSON(`guide/${entry.npc}.json.gz`);
      const cuts = ((g && g.hp) || []).map((h) => h[0]).filter((v) => v > 0 && v < 100).sort((a, b) => b - a);
      if (cuts.length && hp.length) {
        let from = 0, top = 100;
        cuts.forEach((c, i) => {
          if (from == null) return;
          const k = hp.findIndex((v) => v <= c * 10);
          const at = k < 0 ? null : Math.min(end, k * step);
          out.push({ label: `P${i + 1} · ${top}–${c}%`, a: from, b: at == null ? end : at, title: `Boss from ${top}% to ${c}% health` });
          from = at; top = c;
        });
        if (from != null && from < end) out.push({ label: `P${cuts.length + 1} · ${top}–0%`, a: from, b: end, title: `Boss from ${top}% health to the end` });
      }
    } catch (e) { /* no guide: no HP phases */ }
    (m.stagger || []).slice().sort((a, b) => a.at - b.at).forEach((s, i, st) => {
      if (!s.broken || !s.down) return;
      const a = Math.min(end, s.at + s.secs), b = Math.min(end, a + s.down);
      if (b > a) out.push({ label: `Down${st.length > 1 ? ` ${i + 1}` : ""} · ${s.down.toFixed(0)}s`, a, b, down: true, title: "The boss staggered: down after its break bar filled" });
    });
    return out.filter((p) => p.b - p.a >= 1);
  }

  // stagger windows (who filled the break bar, who hit hardest while the boss was down) and guard skills
  // WCL's "damage taken by ability" turned on its side: each enemy ability against each player, how many times it hit
  // them and for how much. Where some were hit and others weren't, it could be dodged: marked, the mechanic to learn.
  function hitByPanel(log) {
    const rows = (log.tables.taken || []).filter((r) => r.p != null && log.players[r.p]);
    if (!rows.length) return null;
    const by = new Map();
    for (const r of rows) for (const k of r.skills || []) {
      if (!k.hits && !k.amount) continue;
      const a = by.get(k.skill) || by.set(k.skill, { skill: k.skill, name: k.name || `Skill ${k.skill}`, total: 0, hits: 0, on: new Map() }).get(k.skill);
      a.total += k.amount || 0; a.hits += k.hits || 0; a.on.set(r.p, { hits: k.hits || 0, amount: k.amount || 0 });
    }
    const list = [...by.values()].sort((a, b) => b.total - a.total).slice(0, 20);
    if (!list.length) return null;
    const people = rows.map((r) => r.p).sort((a, b) => (log.players[a].cls - log.players[b].cls) || a - b);
    const kk = (v) => v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : String(Math.round(v));
    // one player alone: a tank's blows or a targeted cast, not something the rest dodged
    const dodged = (a) => a.on.size >= 2 && a.on.size < people.length, aimed = (a) => a.on.size === 1 && people.length > 2;
    const head = el("div", { class: "hb-row hb-head", style: `--n:${people.length}` }, [el("span", { text: "Ability" }),
      ...people.map((p) => { const w = who(log, p); return el("span", { class: "hb-p", title: w.name, style: ccStyle(CLASSES[w.cls]) || null }, [classBadge(CLASSES[w.cls], ABBR[w.cls])]); }),
      el("span", { class: "n", text: "Damage" }), el("span", { class: "n", text: "Hit" })]);
    const body = list.map((a) => {
      const top = Math.max(...[...a.on.values()].map((x) => x.amount), 1);
      return el("div", { class: "hb-row" + (dodged(a) ? " dodge" : ""), style: `--n:${people.length}` }, [
        el("span", { class: "hb-nm" }, [skillPic(a.skill, false), el("span", { text: a.name }),
          dodged(a) ? el("span", { class: "hb-flag", title: "Some were hit and some weren't: likely avoidable", text: "avoidable?" })
            : aimed(a) ? el("span", { class: "hb-flag aim", title: "Only ever hit one player: aimed at them (a tank's blows, a targeted cast)", text: "targeted" }) : null]),
        ...people.map((p) => {
          const x = a.on.get(p), w = who(log, p);
          return x ? el("span", { class: "hb-c", style: `--h:${(0.15 + 0.85 * x.amount / top).toFixed(2)}`, title: `${w.name}: hit ${x.hits}× for ${num(x.amount)}` }, [String(x.hits)])
            : el("span", { class: "hb-c none", title: `${w.name}: never hit`, text: "·" });
        }),
        el("span", { class: "n b", text: kk(a.total) }),
        el("span", { class: "n" + (dodged(a) ? " hb-part" : ""), text: `${a.on.size}/${people.length}` })]);
    });
    const n = list.filter(dodged).length;
    return el("div", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Who got hit" }), el("span", { class: "sub", text: `${list.length} enemy abilit${list.length === 1 ? "y" : "ies"}${n ? ` · ${n} some players avoided` : ""}` })]),
      el("div", { class: "bd" }, [el("div", { class: "hb-scroll" }, [head, ...body]),
        el("p", { class: "note", text: "Times each enemy ability hit each player in the pull (a cell's shade: how much it did to them, against the most it did to anyone). "
          + "Where several were hit and others never were, it could be dodged; one player alone, it was aimed at them." })])]);
  }

  function staggerPanel(log) {
    const st = (log.meter.stagger || []).slice().sort((a, b) => a.at - b.at), guards = (log.meter.guards || []).slice().sort((a, b) => a.at - b.at);
    if (!st.length && !guards.length) return null;
    const whoOf = (w) => w.p != null && log.players[w.p] ? whoEl(log, w.p)
      : el("span", { class: "who" }, [classBadge(CLASSES[w.cls], ABBR[w.cls]), el("span", { class: "nm" + (w.name ? "" : " anon"), text: w.name || `Hidden ${CLASSES[w.cls] || "player"}` })]);
    const bars = (rows, total, fmt, extra) => {
      const top = rows.length ? rows[0].points || 1 : 1;
      return el("div", { class: "sg-list" }, [
        ...rows.map((w) => el("div", { class: "sg-row" }, [whoOf(w),
          el("span", { class: "sk-bar" }, [el("span", { style: `width:${(w.points / top) * 100}%` })]),
          el("span", { class: "n b", text: fmt(w.points) }), el("span", { class: "n", text: pct(w.points, total) })])),
        extra ? el("div", { class: "sg-row other" }, [el("span", { class: "nm anon", text: extra[0] }), el("span"),
          el("span", { class: "n", text: extra[1] }), el("span", { class: "n", text: extra[2] })]) : null]);
    };
    const windows = st.map((s, i) => {
      const who = (s.who || []).slice().sort((a, b) => b.points - a.points), filled = who.reduce((t, w) => t + w.points, 0) + (s.unknown || 0);
      const down = (s.downBy || []).slice().sort((a, b) => b.points - a.points), dealt = down.reduce((t, w) => t + w.points, 0);
      const state = s.broken ? el("span", { class: "sg-tag ok", text: "✓ broken" }) : el("span", { class: "sg-tag no", text: "✕ held" });
      const head = el("div", { class: "sg-hd" }, [el("b", { text: `Stagger ${st.length > 1 ? i + 1 : ""}`.trim() }),
        el("span", { class: "muted", text: `at ${clock(s.at)}` }), state,
        el("span", { class: "muted", text: s.broken ? `bar filled in ${s.secs.toFixed(1)}s` : `${num(s.left || 0)} of ${num(s.max || 0)} left after ${s.secs.toFixed(1)}s` }),
        s.down ? el("span", { class: "muted", text: `· down ${s.down.toFixed(1)}s · ${short(dealt)} dealt (${short(dealt / s.down)}/s)` }) : null]);
      return el("div", { class: "sg-win" }, [head, el("div", { class: "sg-grid" }, [
        el("div", {}, [el("h4", { text: "Break points" }), who.length ? bars(who, filled || 1, (v) => num(v),
          s.unknown ? ["Not seen by the capture", num(s.unknown), pct(s.unknown, filled || 1)] : null) : el("p", { class: "muted", text: "Nobody seen filling it." })]),
        el("div", {}, [el("h4", { text: "Damage while down" }), down.length ? bars(down, dealt || 1, short)
          : el("p", { class: "muted", text: s.broken ? "No damage seen in the down phase." : "Never went down." })]),
      ])]);
    });
    const byWho = new Map();
    for (const g of guards) { const k = g.p != null ? `p${g.p}` : `${g.who}#${g.cls}`; (byWho.get(k) || byWho.set(k, { w: g, uses: [] }).get(k)).uses.push(g); }
    const guardEl = guards.length ? el("div", { class: "sg-win" }, [el("div", { class: "sg-hd" }, [el("b", { text: "Guards" }),
        el("span", { class: "muted", text: `${guards.length} used · skills that shield the group` })]),
      el("div", { class: "sg-guards" }, [...byWho.values()].map(({ w, uses }) => el("div", { class: "sg-g" }, [whoOf(w),
        el("span", { class: "sg-uses" }, uses.map((g) => el("span", { class: "sg-use" }, [skillPic(g.skill, false),
          el("span", { text: `${g.name || `Skill ${g.skill}`} ${clock(g.at)}` })])))])))]) : null;
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Stagger & guards" }),
        el("span", { class: "sub", text: "who broke the boss, who used the down time, who shielded the group" })]),
      el("div", { class: "bd" }, [...windows, guardEl])]);
  }

  // per-second curve of one mode (5s rolling mean), boss health as its own strip below —
  // two measures, two charts, one shared x. Death ticks + big casts annotate the x.
  let pinMode = "over";  // pinned players: drawn over the graph, or each on a small graph of their own under it
  function timeChart(log, mode, DM, win = null, onWin = null, pins = [], pin = null) {
    const m = log.meter, step = m.step || 1, raw = m.curve[mode] || [], n = raw.length;
    const smooth = raw.map((_, i) => {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s += raw[j]; c++; }
      return s / c / step;
    });
    const W = 1000, H = 200, HH = 46, padL = 58, padR = 14, padT = 12, gap = 18, padB = 22;
    const total = H + gap + HH + padB;
    const secs = log.secs || n * step;
    const X = (t) => padL + (t / secs) * (W - padL - padR);
    const hi = Math.max(1, ...smooth) * 1.08;
    const Y = (v) => padT + (1 - v / hi) * (H - padT);
    const hy0 = H + gap, Yh = (v) => hy0 + (1 - v / 1000) * HH;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${total}`, class: "logsvg", role: "img",
      "aria-label": `${mode} per second over the fight, with boss health below` });

    const grid = svgEl("g", { class: "tl-grid" }), ax = svgEl("g", { class: "tl-axis" });
    for (let i = 0; i <= 3; i++) {
      const v = (hi * i) / 3, y = Y(v);
      grid.append(svgEl("line", { x1: padL, y1: y, x2: W - padR, y2: y }));
      const t = svgEl("text", { x: padL - 8, y: y + 4, "text-anchor": "end" }); t.textContent = short(v); ax.append(t);
    }
    const tick = secs > 240 ? 60 : 30;
    for (let s = 0; s <= secs; s += tick) {
      const t = svgEl("text", { x: X(s), y: total - 6, "text-anchor": "middle" }); t.textContent = mmss(s); ax.append(t);
    }
    grid.append(svgEl("line", { x1: padL, y1: hy0 + HH, x2: W - padR, y2: hy0 + HH }));
    const hl = svgEl("text", { x: padL - 8, y: hy0 + HH / 2 + 4, "text-anchor": "end" }); hl.textContent = "Boss HP"; ax.append(hl);
    svg.append(grid, ax);
    // downtime (WCL's grey bands): 3 s or more in which the party did no damage at all, so the boss was away,
    // untargetable or between phases; shown on every graph, from the damage curve
    const dmg = m.curve.done || [], down = [];
    for (let i = 0, st = -1; i <= dmg.length; i++) {
      if (i < dmg.length && !(dmg[i] > 0)) { if (st < 0) st = i; continue; }
      if (st >= 0 && (i - st) * step >= 3 && st > 0) down.push([st * step, i * step]);
      st = -1;
    }
    for (const [a, b] of down) { const r = svgEl("rect", { class: "dt-band", x: X(a), y: padT, width: Math.max(1, X(b) - X(a)), height: hy0 + HH - padT });
      r.append(Object.assign(svgEl("title"), { textContent: `Downtime ${mmss(a)}–${mmss(b)}: no damage on anything for ${Math.round(b - a)} s` })); svg.append(r); }

    let d = "";
    smooth.forEach((v, i) => { d += `${i ? " L" : "M"} ${X(i * step).toFixed(1)} ${Y(v).toFixed(1)}`; });
    svg.append(svgEl("path", { class: "dist-area", d: `${d} L ${X((n - 1) * step)} ${Y(0)} L ${X(0)} ${Y(0)} Z` }));
    svg.append(svgEl("path", { class: "dist-line", d }));
    // players pinned over it ("+" on their row): their own per-second curve, in their class's colour
    const over = (pins || []).map((p) => {
      const r = (log.tables[mode] || []).find((x) => x.p === p); if (!r || !r.curve) return null;
      const c = r.curve, sm = c.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(c.length - 1, i + 2); j++) { s += c[j]; k++; } return s / k / step; });
      let od = ""; sm.forEach((v, i) => { od += `${i ? " L" : "M"} ${X(i * step).toFixed(1)} ${Y(Math.min(v, hi)).toFixed(1)}`; });
      if (pinMode === "over") svg.append(svgEl("path", { class: "ov-line", d: od, style: ccStyle(CLASSES[who(log, p).cls]) || "" }));
      return { p, sm, total: r.amount };
    }).filter(Boolean);

    const hp = m.health || [];
    let dh = "";
    hp.forEach((v, i) => { dh += `${i ? " L" : "M"} ${X(i * step).toFixed(1)} ${Yh(v).toFixed(1)}`; });
    svg.append(svgEl("path", { class: "hp-area", d: `${dh} L ${X((hp.length - 1) * step)} ${Yh(0)} L ${X(0)} ${Yh(0)} Z` }));
    svg.append(svgEl("path", { class: "hp-line", d: dh }));

    // big casts as faint guides, deaths as red X ticks on the baseline
    for (const c of (m.casts || []).filter((c) => c.big)) {
      svg.append(svgEl("line", { class: "cast-guide", x1: X(c.at), x2: X(c.at), y1: padT, y2: hy0 + HH }));
    }
    for (const dd of log.deaths || []) {
      const x = X(dd.at), y = Y(0);
      const g = svgEl("g", { class: "death-x" });
      g.append(svgEl("line", { x1: x - 5, y1: y - 5, x2: x + 5, y2: y + 5 }), svgEl("line", { x1: x - 5, y1: y + 5, x2: x + 5, y2: y - 5 }));
      svg.append(g);
    }

    const cross = svgEl("g", { class: "dist-cross", style: "opacity:0" });
    const cl = svgEl("line", { y1: padT, y2: hy0 + HH }), cd = svgEl("circle", { r: 4 });
    cross.append(cl, cd); svg.append(cross);
    const hit = svgEl("rect", { x: padL, y: 0, width: W - padL - padR, height: hy0 + HH, fill: "transparent" });
    svg.append(hit);
    const rate = MODES.find((x) => x.id === mode).rate;
    hit.addEventListener("mousemove", (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(n - 1, Math.round(((px - padL) / (W - padL - padR)) * secs / step)));
      cross.style.opacity = 1;
      cl.setAttribute("x1", X(i * step)); cl.setAttribute("x2", X(i * step));
      cd.setAttribute("cx", X(i * step)); cd.setAttribute("cy", Y(smooth[i]));
      const near = (m.casts || []).filter((c) => Math.abs(c.at - i * step) < 2.5).map((c) => c.name);
      const died = (log.deaths || []).filter((x) => Math.abs(x.at - i * step) < 2.5).map((x) => who(log, x.p).name);
      DM.showTip(ev, `<div class="tt">${mmss(i * step)}</div>`
        + `<div class="row"><b>${short(smooth[i])}</b> ${rate} (5s avg)</div>`
        + over.map((o) => `<div class="row" style="${ccStyle(CLASSES[who(log, o.p).cls]) || ""}"><span class="ov-sw"></span>${esc(who(log, o.p).name)} <b>${short(o.sm[i] || 0)}</b></div>`).join("")
        + (hp[i] != null ? `<div class="row">Boss <b>${(hp[i] / 10).toFixed(1)}%</b></div>` : "")
        + (near.length ? `<div class="row">Cast: ${near.map(esc).join(", ")}</div>` : "")
        + (died.length ? `<div class="onyou">✕ ${died.map(esc).join(", ")} died</div>` : ""));
    });
    hit.addEventListener("mouseleave", () => { cross.style.opacity = 0; DM.hideTip(); });

    // drag to pick a part of the fight (the tables follow); the picked part stays shaded
    const sel = svgEl("rect", { class: "win-sel", y: padT, height: hy0 + HH - padT, x: 0, width: 0 });
    if (win) { sel.setAttribute("x", X(win[0])); sel.setAttribute("width", Math.max(1, X(win[1]) - X(win[0]))); }
    else sel.style.display = "none";
    svg.insertBefore(sel, cross);
    if (onWin) {
      const tAt = (ev) => { const r = svg.getBoundingClientRect(); return Math.max(0, Math.min(secs, (((ev.clientX - r.left) / r.width) * W - padL) / (W - padL - padR) * secs)); };
      let from = null;
      hit.style.cursor = "crosshair";
      hit.addEventListener("pointerdown", (ev) => { if (ev.button) return; from = tAt(ev); hit.setPointerCapture(ev.pointerId); });
      hit.addEventListener("pointermove", (ev) => {
        if (from == null) return;
        const to = tAt(ev), a = Math.min(from, to), b = Math.max(from, to);
        sel.style.display = ""; sel.setAttribute("x", X(a)); sel.setAttribute("width", Math.max(1, X(b) - X(a)));
      });
      hit.addEventListener("pointerup", (ev) => {
        if (from == null) return;
        const to = tAt(ev), a = Math.min(from, to), b = Math.max(from, to);
        from = null;
        if (b - a >= 2) onWin([Math.round(a * 10) / 10, Math.round(b * 10) / 10]);
        else if (!win) sel.style.display = "none";
      });
    }
    const box = el("div", { class: "logchart" });
    const redraw = () => box.replaceWith(timeChart(log, mode, DM, win, onWin, pins, pin));
    const legend = over.length && pin ? el("div", { class: "ov-legend" }, [el("span", { class: "muted", text: "Pinned:" }),
      ...over.map((o) => el("button", { class: "ov-chip", style: ccStyle(CLASSES[who(log, o.p).cls]) || null, title: "Take it off", onclick: () => pin(o.p) },
        [el("span", { class: "ov-sw" }), who(log, o.p).name, " ✕"])),
      el("span", { class: "spacer" }),
      el("div", { class: "seg", role: "group", "aria-label": "Show pinned players" }, [["over", "Over the graph"], ["own", "Own graphs"]].map(([k, label]) =>
        el("button", { class: "seg-b" + (pinMode === k ? " on" : ""), "aria-pressed": String(pinMode === k), text: label, onclick: () => { pinMode = k; redraw(); } })))]) : null;
    // small multiples: one strip a pinned player on one shared scale, so heights compare; the same time axis as above
    let own = null;
    if (pinMode === "own" && over.length) {
      const SH = 64, top = Math.max(1, ...over.flatMap((o) => o.sm)) * 1.05;
      own = el("div", { class: "ov-own" }, over.map((o) => {
        const sv = svgEl("svg", { viewBox: `0 0 ${W} ${SH}`, class: "logsvg ov-sm", role: "img", "aria-label": `${who(log, o.p).name}: ${mode} per second` });
        for (const [a, b] of down) sv.append(svgEl("rect", { class: "dt-band", x: X(a), y: 0, width: Math.max(1, X(b) - X(a)), height: SH }));
        sv.append(svgEl("line", { class: "ov-base", x1: padL, x2: W - padR, y1: SH - 1, y2: SH - 1 }));
        let dd = ""; o.sm.forEach((v, i) => { dd += `${i ? " L" : "M"} ${X(i * step).toFixed(1)} ${(SH - 2 - (v / top) * (SH - 8)).toFixed(1)}`; });
        const st = ccStyle(CLASSES[who(log, o.p).cls]) || "";
        sv.append(svgEl("path", { class: "ov-sm-a", d: `${dd} L ${X((o.sm.length - 1) * step)} ${SH - 1} L ${X(0)} ${SH - 1} Z`, style: st }),
          svgEl("path", { class: "ov-line", d: dd, style: st }));
        for (const x of log.deaths || []) if (x.p === o.p) sv.append(svgEl("line", { class: "hp-death", x1: X(x.at), x2: X(x.at), y1: 0, y2: SH }));
        const peak = Math.max(...o.sm);
        return el("div", { class: "ov-sm-r" }, [el("div", { class: "ov-sm-h" }, [whoEl(log, o.p),
          el("span", { class: "muted", text: `${short((o.total || 0) / secs)} ${rate} · peak ${short(peak)}` })]), sv]);
      }));
    }
    box.append(...[legend, svg, own].filter(Boolean));
    return box;
  }

  // damage taken by ability (WCL-style): what hurt the group, who it hit, and who it killed
  function abilities(log, mode) {
    const by = new Map();
    const get = (skill, name) => by.get(skill) || by.set(skill, { skill, name, amount: 0, hits: 0, crits: 0, biggest: 0, kept: 0, who: [], deaths: [] }).get(skill);
    for (const r of log.tables[mode] || []) for (const s of r.skills || []) {
      const a = get(s.skill, s.name);
      a.amount += s.amount; a.hits += s.hits || 0; a.crits += s.crits || 0; a.biggest = Math.max(a.biggest, s.biggest || 0);
      a.kept += (s.guard && s.guard.kept) || 0; a.name = a.name || s.name;
      a.who.push({ p: r.p, amount: s.amount, hits: s.hits || 0, biggest: s.biggest || 0, crits: s.crits || 0 });
    }
    if (mode === "taken") for (const d of log.deaths || []) {
      if (d.self || d.skill == null) continue;
      if (log.win && (d.at < log.win[0] || d.at >= log.win[1])) continue;
      get(d.skill, d.what).deaths.push(d);
    }
    return [...by.values()].sort((x, y) => y.amount - x.amount || y.deaths.length - x.deaths.length);
  }
  function abilityTable(log, mode, open, toggle) {
    const taken = mode === "taken", rate = MODES.find((x) => x.id === mode).rate;
    const rows = abilities(log, mode), all = rows.reduce((s, r) => s + r.amount, 0) || 1, max = rows.length ? rows[0].amount || 1 : 1;
    const secs = log.secs || 1, n = log.players.filter((p) => p.side === 1).length || log.players.length;
    const wrap = el("div", { class: "mt ab" }, [el("div", { class: "mt-row mt-head" }, [
      el("span", { class: "r" }), el("span", { text: "Ability" }), el("span", { class: "n", text: "Amount" }), el("span"),
      el("span", { class: "n", text: rate }), el("span", { class: "n", text: "Share" }),
      taken ? el("span", { class: "n", text: "Hit", title: "Players it hit" }) : el("span", { class: "n", text: "Users", title: "Players who used it" }),
      taken ? el("span", { class: "n", text: "Killed" }) : el("span", { class: "n", text: "Crit" })])]);
    if (!rows.length) wrap.append(el("p", { class: "muted", text: "Nothing in this table." }));
    rows.forEach((a, i) => {
      wrap.append(el("button", { class: "mt-row" + (open === a.skill ? " open" : ""), "aria-expanded": String(open === a.skill), onclick: () => toggle(a.skill) }, [
        el("span", { class: "r", text: String(i + 1) }),
        el("span", { class: "sk-nm" }, [skillPic(a.skill), el("span", { text: a.name || `Skill ${a.skill}` }),
          !taken && a.who.length === 1 ? el("span", { class: "ab-by", text: who(log, a.who[0].p).name }) : null]),
        el("span", { class: "n", text: short(a.amount) }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(a.amount ? 2 : 0, (a.amount / max) * 100)}%` })]),
        el("span", { class: "n b", text: short(a.amount / secs) }),
        el("span", { class: "n", text: pct(a.amount, all) }),
        el("span", { class: "n", text: taken ? `${a.who.length}/${n}` : String(a.who.length) }),
        taken ? el("span", { class: "n" + (a.deaths.length ? " kd" : ""), text: a.deaths.length ? `✕ ${a.deaths.length}` : "—" })
          : el("span", { class: "n", text: pct(a.crits, a.hits) }),
      ]));
      if (open === a.skill) wrap.append(abilityDetail(log, mode, a));
    });
    wrap.append(el("p", { class: "note", text: taken
      ? "Every hit the group took, put together by the ability that dealt it. Hit: how many of the players it hit. "
        + "Killed: the deaths it dealt the killing blow of. Click one for who it hit."
      : `Every ${mode === "done" ? "hit" : "heal"}, put together by ability across the group. Click one for who used it.` }));
    return wrap;
  }
  function abilityDetail(log, mode, a) {
    const taken = mode === "taken";
    const killed = new Map();  // a death names the player; hidden ones by class
    for (const d of a.deaths) killed.set(d.who || `#${d.cls}`, (killed.get(d.who || `#${d.cls}`) || 0) + 1);
    const deadOf = (p) => { const w = who(log, p); return killed.get(w.hidden ? `#${w.cls}` : w.name) || 0; };
    const rows = a.who.slice().sort((x, y) => y.amount - x.amount), top = rows.length ? rows[0].amount || 1 : 1;
    const per = a.who.length ? a.amount / a.who.length : 0;
    const facts = [["Hits", num(a.hits)], ["Biggest hit", num(a.biggest)], ["Each hit", a.hits ? short(a.amount / a.hits) : "—"],
      [taken ? "Per player hit" : "Per player", short(per)], ["Crits", pct(a.crits, a.hits)]];
    if (taken) facts.push(["Kept off by guards", short(a.kept)]);
    const side = (log.players[a.who[0] ? a.who[0].p : 0] || {}).side;
    const missed = taken ? log.players.map((_, p) => p).filter((p) => !a.who.some((w) => w.p === p) && log.players[p].side === side) : [];
    const head = ["Player", "", "Amount", "Hits", taken ? "Biggest" : "Crit", taken ? "Died" : "Biggest"];
    return el("div", { class: "pd" }, [el("div", { class: "pd-grid" }, [
      el("div", {}, [el("h4", { text: taken ? "Who it hit" : "Who used it" }), el("table", { class: "sk ab-who" }, [
        el("thead", {}, [el("tr", {}, head.map((h, i) => el("th", { class: (i > 1 ? "n" : "") + (i === 4 ? " big" : ""), text: h })))]),
        el("tbody", {}, rows.map((w) => el("tr", {}, [
          el("td", {}, [whoEl(log, w.p)]),
          el("td", { class: "bar" }, [el("span", { class: "sk-bar" }, [el("span", { style: `width:${(w.amount / top) * 100}%` })])]),
          el("td", { class: "n", text: short(w.amount) }), el("td", { class: "n", text: num(w.hits) }),
          taken ? el("td", { class: "n big", text: num(w.biggest) }) : el("td", { class: "n big", text: pct(w.crits, w.hits) }),
          taken ? el("td", { class: "n" + (deadOf(w.p) ? " kd" : ""), text: deadOf(w.p) ? "✕" : "" }) : el("td", { class: "n", text: num(w.biggest) }),
        ]))),
      ])]),
      el("div", { class: "pd-side" }, [el("h4", { text: "Numbers" }), el("dl", { class: "facts" },
        facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])),
        missed.length && a.who.length > 1 ? el("h4", { text: `Not hit (${missed.length})` }) : null,
        missed.length && a.who.length > 1 ? el("div", { class: "ab-miss" }, missed.map((p) => whoEl(log, p))) : null,
        a.deaths.length ? el("h4", { text: "Deaths" }) : null,
        ...a.deaths.map((d) => el("p", { class: "ab-death" }, [el("span", { class: "kd", text: `✕ ${clock(d.at)}` }),
          el("span", { text: d.who || `a hidden ${CLASSES[d.cls] || "player"}` })])),
      ]),
    ])]);
  }

  // A part of the fight (WCL's selected time range): the tables again for [a, b) only. With the
  // replay, from every hit and heal in it (amounts, hits, crits, skills); without one, from the
  // players' per-second curves (amounts and active time only).
  // f: { enemy: a name (the other side: whom they hit, or who hit them), ability: a name }, WCL's target / ability filters
  function windowed(log, rp, a, b, f = {}) {
    const modes = ["done", "healing", "taken"], tables = {};
    if (rp && rp.hits) {
      const H = rp.hits, U = rp.units, by = { done: new Map(), healing: new Map(), taken: new Map() };
      for (let i = 0; i < H.t.length; i++) {
        const t = H.t[i];
        if (t < a || t >= b) continue;
        const mode = modes[H.kind[i]];
        if (!mode) continue;
        if (f.enemy != null && mode !== "healing") { const o = U[mode === "taken" ? H.who[i] : H.to[i]]; if (!o || o.name !== f.enemy) continue; }
        if (f.ability != null && ((rp.whats[H.what[i]] || {}).name || "?") !== f.ability) continue;
        const u = U[mode === "taken" ? H.to[i] : H.who[i]];
        if (!u || u.p == null || !log.players[u.p]) continue;
        const m = by[mode];
        const r = m.get(u.p) || m.set(u.p, { p: u.p, cls: log.players[u.p].cls, amount: 0, hits: 0, crits: 0, toBoss: 0, ticks: 0,
          overheal: null, skills: new Map(), secs: new Set() }).get(u.p);
        const amt = H.amount[i], k = H.n[i] || 1, w = rp.whats[H.what[i]] || {};
        r.amount += amt; r.hits += k; if (H.crit[i]) r.crits += k; r.secs.add(Math.floor(t));
        if (mode === "done" && U[H.to[i]] && U[H.to[i]].kind === 2) r.toBoss += amt;
        const key = w.skill != null ? w.skill : -1 - H.what[i];
        const s = r.skills.get(key) || r.skills.set(key, { skill: w.skill, name: w.name, amount: 0, hits: 0, crits: 0, ticks: 0, biggest: 0 }).get(key);
        s.amount += amt; s.hits += k; if (H.crit[i]) s.crits += k; s.biggest = Math.max(s.biggest, amt / k);
      }
      for (const mode of modes) tables[mode] = [...by[mode].values()].map((r) => Object.assign(r, { active: r.secs.size, skills: [...r.skills.values()] }));
    } else {
      const step = log.meter.step || 1, i0 = Math.floor(a / step), i1 = Math.ceil(b / step);
      for (const mode of modes) tables[mode] = (log.tables[mode] || []).map((r) => {
        const c = (r.curve || []).slice(i0, i1);
        return { p: r.p, cls: r.cls, amount: c.reduce((s, v) => s + v, 0), active: c.filter((v) => v > 0).length * step,
          hits: null, crits: null, overheal: null, skills: [] };
      }).filter((r) => r.amount > 0);
    }
    for (const mode of modes) for (const r of tables[mode]) r.dead = (log.deaths || []).some((d) => d.at >= a && d.at < b && who(log, r.p).name === (d.who || null));
    return Object.assign({}, log, { tables, secs: b - a, win: [a, b], parses: null, full: !!rp });
  }

  // the meter: one row per player, click for detail
  const rangeText = (r) => r ? `${Math.round(r[0] / 1000)}k–${Math.round(r[1] / 1000)}k` : "";
  function bracketEl(pp) {
    return pp && pp.bracket != null ? parseEl(pp.bracket, `Bracket ${rangeText(pp.range)} CP`) : el("span", { class: "parse none", text: "—",
      title: "Too few ranked kills of this class at this combat power" });
  }

  function csv(name, rows) {  // a table as a CSV download
    const q = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const a = el("a", { href: URL.createObjectURL(new Blob([rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" })), download: name.replace(/[^\w.-]+/g, "_") });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function meterTable(log, mode, open, toggle, pins = null, pin = null, rp = null, span = null) {
    const rows = (log.tables[mode] || []).slice().sort((a, b) => b.amount - a.amount);
    const all = rows.reduce((s, r) => s + r.amount, 0) || 1;
    const max = rows.length ? rows[0].amount : 1;
    const rate = MODES.find((x) => x.id === mode).rate;
    const secs = log.secs || 1;
    const pz = mode === "done" && !log.rdps && Object.values(log.parses || {}).some((x) => x.all != null);
    const bz = pz && Object.values(log.parses).some((x) => x.bracket != null);
    const wrap = el("div", { class: "mt" + (pz ? " pz-on" : "") + (bz ? " bz-on" : "") + (pin ? " pin-on" : "") }, [el("div", { class: "mt-row mt-head" }, [
      el("span", { class: "r" }), pz ? el("span", { class: "pz", text: "Parse", title: "Better than this % of ranked kills by the class" }) : null,
      bz ? el("span", { class: "pz bz", text: "Bracket", title: "Better than this % of ranked kills by the class at the same combat power" }) : null,
      el("span", { text: "Player" }), el("span", { class: "n", text: "Amount" }),
      el("span"), el("span", { class: "n", text: log.rdps ? "rDPS" : rate }), el("span", { class: "n", text: "Share" }),
      el("span", { class: "n", text: mode === "done" ? "Active" : mode === "healing" ? "Overheal" : "Avoided",
        title: mode === "taken" ? "Hits parried, blocked, endured, resisted or dodged" : mode === "done" ? "Share of the fight they were doing something" : "" }),
    ])]);
    if (!rows.length) wrap.append(el("p", { class: "muted", text: "Nothing in this table." }));
    rows.forEach((r, i) => {
      const last = mode === "done" ? pct(r.active, secs) : mode === "healing"
        ? pct(r.overheal, r.amount + r.overheal) : pct(guarded(r), r.hits + guarded(r));
      const top5 = (r.skills || []).slice().sort((a, b) => b.amount - a.amount).slice(0, 5);
      const tip = top5.length ? `<div class="tt">${esc(who(log, r.p).name)}: top skills</div><table class="tt-t">${top5.map((x) =>
        `<tr><td>${esc(x.name || "Skill")}</td><td>${short(x.amount)}</td><td>${((x.amount / (r.amount || 1)) * 100).toFixed(1)}%</td></tr>`).join("")}</table>` : null;
      const row = el("button", { class: "mt-row" + (open === r.p ? " open" : ""), "aria-expanded": String(open === r.p), style: ccStyle(CLASSES[who(log, r.p).cls]) || null,
        onclick: () => toggle(r.p), onpointermove: tip && open !== r.p ? (e) => DMtip.show(e, tip) : null, onpointerleave: () => DMtip.hide() }, [
        el("span", { class: "r", text: String(i + 1) }),
        pz ? el("span", { class: "pz" }, [parseEl((log.parses[r.p] || {}).all, who(log, r.p).name)]) : null,
        bz ? el("span", { class: "pz bz" }, [bracketEl(log.parses[r.p])]) : null,
        el("span", {}, [whoEl(log, r.p), r.dead ? el("span", { class: "dead", title: "Died", text: "✕ died" }) : null]),
        el("span", { class: "n", text: short(r.amount) }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (r.amount / max) * 100)}%` })]),
        el("span", { class: "n b", text: short(r.amount / secs) }),
        el("span", { class: "n", text: pct(r.amount, all) }),
        el("span", { class: "n", text: last }),
        pin ? el("span", { class: "pin-b" + (pins.includes(r.p) ? " on" : ""), role: "button", tabindex: "0", "aria-pressed": String(pins.includes(r.p)),
          title: pins.includes(r.p) ? "Take their line off the graph" : "Draw their line on the graph",
          text: pins.includes(r.p) ? "−" : "+", onclick: (e) => { e.stopPropagation(); pin(r.p); },
          onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); pin(r.p); } } }) : null,
      ]);
      wrap.append(row);
      if (open === r.p) wrap.append(playerDetail(log, mode, r, rp, span));
    });
    if (rows.length) wrap.append(el("div", { class: "mt-tools" }, [el("button", { class: "btn sm", text: "CSV", title: "Download this table",
      onclick: () => csv(`${(log.boss && log.boss.name) || "log"}-${mode}.csv`, [["Player", "Class", "Amount", rate, "Share", "Hits", "Crits"],
        ...rows.map((r) => [who(log, r.p).name, CLASSES[who(log, r.p).cls] || "", r.amount, Math.round(r.amount / secs), (r.amount / all * 100).toFixed(1), r.hits ?? "", r.crits ?? ""])]) })]));
    if (pz) wrap.append(el("p", { class: "note", text: "Parse: better than this % of the ranked kills of this boss by the same "
      + "class, all time, coloured by Warcraft Logs' tiers. Only kills are compared."
      + (bz ? " Bracket: the same, against only the kills at the player's combat power (a 100k-wide bracket), as the meter does." : "") }));
    if (log.rdps) wrap.append(el("p", { class: "note", text: "rDPS credits buffs to whoever cast them: each player's damage, plus what their buffs "
      + "added to everyone else's hits, less what others' buffs added to theirs. Parses are of plain DPS, so they're hidden here." }));
    return wrap;
  }

  const GUARDS = ["Parried", "Shield blocked", "Perfect blocked", "Endured", "Resisted", "Dodged"];
  const guarded = (r) => ((r.guard && r.guard.by) || []).reduce((a, b) => a + b, 0);
  const DEATH_WHY = { 1: "a skill", 2: "a fall", 3: "a player", 4: "falling off the map" };

  // from the replay, for one player and part of the fight: each skill's casts and the spread of its hits, normal and crit
  function skillSpread(log, rp, p, mode, a, b) {
    const out = new Map(); if (!rp) return out;
    const U = rp.units, me = new Set(U.map((u, k) => (u.p === p && u.kind <= 1 ? k : -1)).filter((k) => k >= 0)), H = rp.hits;
    const kind = mode === "done" ? 0 : mode === "healing" ? 1 : 2;
    const get = (skill) => out.get(skill) || out.set(skill, { casts: 0, hit: { n: 0, min: Infinity, max: 0, sum: 0 }, crit: { n: 0, min: Infinity, max: 0, sum: 0 } }).get(skill);
    for (let i = 0; i < H.t.length; i++) {
      if (H.t[i] < a || H.t[i] >= b || H.kind[i] !== kind || !me.has(kind === 2 ? H.to[i] : H.who[i])) continue;
      const w = rp.whats[H.what[i]] || {}, n = Math.max(1, H.n[i] || 1), per = H.amount[i] / n, g = get(w.skill)[H.crit[i] ? "crit" : "hit"];
      g.n += n; g.sum += H.amount[i]; g.min = Math.min(g.min, per); g.max = Math.max(g.max, per);
    }
    if (kind !== 2 && rp.uses) for (let i = 0; i < rp.uses.t.length; i++) {
      if (rp.uses.t[i] < a || rp.uses.t[i] >= b || !me.has(rp.uses.who[i])) continue;
      const w = rp.whats[rp.uses.what[i]] || {}; if (out.has(w.skill) || mode === "done" || mode === "healing") get(w.skill).casts++;
    }
    return out;
  }
  // click a header to sort by it (numbers by value, the first column by name); again to turn it round
  function sortable(table) {
    const ths = [...table.tHead.rows[0].cells];
    ths.forEach((th, c) => {
      th.classList.add("sortable"); th.tabIndex = 0; th.setAttribute("aria-sort", "none");
      const go = () => {
        const dir = th.getAttribute("aria-sort") === "descending" ? 1 : -1;
        ths.forEach((x) => x.setAttribute("aria-sort", "none")); th.setAttribute("aria-sort", dir < 0 ? "descending" : "ascending");
        const val = (tr) => { const tc = tr.cells[c]; const v = tc && (tc.dataset.v ?? tc.textContent); const n = parseFloat(String(v).replace(/[^\d.\-]/g, "")); return c && !isNaN(n) ? n : String(v).toLowerCase(); };
        const body = table.tBodies[0];
        [...body.rows].sort((x, y) => { const a = val(x), b = val(y); return (a > b ? 1 : a < b ? -1 : 0) * dir; }).forEach((tr) => body.append(tr));
      };
      th.addEventListener("click", go); th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
    return table;
  }
  function playerDetail(log, mode, r, rp = null, span = null) {
    const box = el("div", { class: "pd" });
    const skills = (r.skills || []).slice().sort((a, b) => b.amount - a.amount);
    const tot = r.amount || 1;
    const charged = mode === "done" && skills.some((x) => x.charged);
    const [sa, sb] = span || [0, log.secs || 1], secsIn = Math.max(1, sb - sa);
    const spread = skillSpread(log, rp, r.p, mode, sa, sb), hasCasts = mode !== "taken" && spread.size > 0;
    const t = el("table", { class: "sk" }, [el("thead", {}, [el("tr", {}, [
      "Skill", "Amount", "%", hasCasts ? "Casts" : null, hasCasts ? "Avg cast" : null, "Hits", "Crit", "Avg", "Biggest", mode === "taken" ? null : mode === "done" ? "DPS" : "HPS",
      mode === "done" ? "Back" : null, charged ? "Full charge" : null].filter(Boolean).map((h, i) => el("th", { class: i ? "n" : "", text: h,
        title: h === "Crit" ? "Hits that always crit (from what was picked in the skill) are left out" : "" })))])]);
    const tb = el("tbody");
    const tipOf = (s) => { const x = spread.get(s.skill); if (!x) return null;
      const row = (k, g) => g.n ? `<tr><td>${k}</td><td>${num(g.n)}</td><td>${num(g.min)}</td><td>${num(g.max)}</td><td>${num(g.sum / g.n)}</td></tr>` : "";
      return `<div class="tt">${esc(s.name || "Skill")}</div><table class="tt-t"><tr><th></th><th>Count</th><th>Min</th><th>Max</th><th>Avg</th></tr>${row("Hit", x.hit)}${row("Crit", x.crit)}</table>`
        + (x.casts ? `<div class="row">${num(x.casts)} casts · ${num(s.amount / x.casts)} a cast · ${(x.casts / (secsIn / 60)).toFixed(1)} a minute</div>` : ""); };
    for (const s of skills) {
      const tip = tipOf(s);
      tb.append(el("tr", tip ? { onpointermove: (e) => DMtip.show(e, tip), onpointerleave: () => DMtip.hide() } : {}, [
        el("td", {}, [el("div", { class: "sk-nm" }, [skillPic(s.skill), el("span", { text: s.name || `Skill ${s.skill}` })]),
          el("div", { class: "sk-bar" }, [el("span", { style: `width:${(s.amount / tot) * 100}%` })])]),
        el("td", { class: "n", text: num(s.amount) }),
        el("td", { class: "n", text: pct(s.amount, tot), "data-v": s.amount }),
        hasCasts ? el("td", { class: "n", text: (spread.get(s.skill) || {}).casts ? num(spread.get(s.skill).casts) : "—" }) : null,
        hasCasts ? el("td", { class: "n", text: (spread.get(s.skill) || {}).casts ? num(s.amount / spread.get(s.skill).casts) : "—", title: "Amount per cast" }) : null,
        el("td", { class: "n", text: num(s.hits) + (s.ticks ? ` +${s.ticks}` : ""), "data-v": s.hits + (s.ticks || 0) }),
        el("td", { class: "n", text: s.sureHits ? (s.hits > s.sureHits ? pct(s.crits - (s.sureCrits || 0), s.hits - s.sureHits) : "always") : pct(s.crits, s.hits),
          title: s.sureHits ? `${s.sureHits} of ${s.hits} hits always crit; this is the rest` : "" }),
        el("td", { class: "n", text: num(s.amount / Math.max(1, s.hits + s.ticks)) }),
        el("td", { class: "n", text: num(s.biggest) }),
        mode === "taken" ? null : el("td", { class: "n b", text: short(s.amount / secsIn) }),
        mode === "done" ? el("td", { class: "n", text: pct(s.back, s.hits) }) : null,
        charged ? el("td", { class: "n", text: s.charged ? pct(s.full, s.charged) : "", title: s.charged ? `${s.full} of ${s.charged} charged hits fully charged` : "" }) : null,
      ]));
    }
    t.append(tb); sortable(t);
    const left = el("div", {}, [el("h4", { text: "Skills" }), skills.length ? el("div", { class: "sk-wrap" }, [t]) : el("p", { class: "muted", text: "No skills recorded." })]);

    const side = el("div", { class: "pd-side" });
    const facts = [];
    if (mode === "done") {
      const sh = (r.skills || []).reduce((a, x) => a + (x.sureHits || 0), 0), sc = (r.skills || []).reduce((a, x) => a + (x.sureCrits || 0), 0);
      facts.push(["Crit rate", pct(r.crits, r.hits)]);
      if (sh) facts.push(["Crit, without sure crits", pct(r.crits - sc, r.hits - sh)]);
      facts.push(["Back attacks", pct(r.back, r.hits)],
        ["Perfect", pct(r.perfect, r.hits)], ["Strong", pct(r.strong, r.hits)],
        ["Multi-hits", num(r.multi)], ["Missed", num(r.misses)], ["To the boss", pct(r.toBoss, r.amount)],
        ["Active", pct(r.active, log.secs)]);
      if (log.meter.rated && r.rated) facts.push(["rDPS", short(r.rated / (log.secs || 1))], ["Buffs moved", `${r.rated >= (r.dealt ?? r.amount) ? "+" : "−"}${short(Math.abs(r.rated - (r.dealt ?? r.amount)))}`]);
      if (r.stagger) facts.push(["Stagger points", num(r.stagger)]);
    } else if (mode === "healing") {
      facts.push(["Overheal", short(r.overheal)], ["Crit rate", pct(r.crits, r.hits)]);
    } else {
      const g = r.guard || { by: [], kept: 0 };
      facts.push(["Hits taken", num(r.hits)], ["Blocked", num(r.blocked)], ["Kept off by guards", g.kept ? short(g.kept) : "—"]);
    }
    side.append(el("h4", { text: "Numbers" }), el("dl", { class: "facts" },
      facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])));

    if (mode === "taken" && guarded(r)) {
      const by = r.guard.by, all = guarded(r);
      side.append(el("h4", { text: "Hits kept off" }));
      by.forEach((n, i) => { if (n) side.append(el("div", { class: "up-row" }, [
        el("span", { class: "nm", text: GUARDS[i] }),
        el("span", { class: "sk-bar" }, [el("span", { style: `width:${(n / all) * 100}%` })]),
        el("span", { class: "n", text: num(n) })])); });
    }
    const gave = (r.support || []).filter((x) => !x.got).sort((a, b) => b.amount - a.amount);
    const got = (r.support || []).filter((x) => x.got).sort((a, b) => b.amount - a.amount);
    if (gave.length) {
      side.append(el("h4", { text: `Their buffs added ${short(gave.reduce((a, x) => a + x.amount, 0))} to others' damage` }));
      for (const x of gave) side.append(el("div", { class: "up-row" }, [
        el("span", { class: "nm" }, [skillPic(x.skill, false), x.name || `Skill ${x.skill}`, x.debuff ? el("span", { class: "faint", text: " · on the boss" }) : null]),
        el("span"), el("span", { class: "n", text: short(x.amount) })]));
    }
    if (got.length) {
      side.append(el("h4", { text: `Others' buffs added ${short(got.reduce((a, x) => a + x.amount, 0))} to theirs` }));
      for (const x of got) side.append(el("div", { class: "up-row" }, [
        x.p != null ? whoEl(log, x.p) : el("span", { class: "nm", text: x.name || "Someone" }),
        el("span"), el("span", { class: "n", text: short(x.amount) })]));
    }
    if ((r.uptime || []).length) {
      side.append(el("h4", { text: "Buff uptime" }));
      for (const u of r.uptime) side.append(el("div", { class: "up-row", title: `${u.times || 0} times${u.own ? " · their own" : ""}${u.triggered ? " · from a passive or Theostone" : ""}` }, [
        el("span", { class: "nm" }, [u.name || `Effect ${u.skill}`, u.triggered ? el("span", { class: "faint", text: " · proc" }) : null]),
        el("span", { class: "sk-bar" }, [el("span", { style: `width:${Math.min(100, (u.secs / log.secs) * 100)}%` })]),
        el("span", { class: "n", text: pct(u.secs, log.secs) }),
      ]));
    }
    if ((r.healedBy || []).length) {
      side.append(el("h4", { text: "Healed by" }));
      for (const h of r.healedBy.slice().sort((a, b) => b.amount - a.amount)) side.append(el("div", { class: "up-row" }, [
        h.p != null ? whoEl(log, h.p) : el("span", { text: h.name || "Someone" }),
        el("span"), el("span", { class: "n", text: short(h.amount) }),
      ]));
    }
    const pl = log.players[r.p];
    const pp = log.parses && log.parses[r.p];
    if (mode === "done" && pp && pp.all != null) side.prepend(el("div", { class: "pd-parse" }, [
      el("span", { class: "k", text: "Parse" }), parseEl(pp.all, "All time"), el("span", { class: "m", text: "all time" }),
      pp.week != null ? parseEl(pp.week, "This week") : null, pp.week != null ? el("span", { class: "m", text: "this week" }) : null,
      pp.bracket != null ? bracketEl(pp) : null, pp.bracket != null ? el("span", { class: "m", text: `at ${rangeText(pp.range)} CP` }) : null]));
    if ((mode === "done" || mode === "healing") && window.DMShare) side.prepend(el("p", { class: "pd-link" }, [DMShare.button(() => {
      const me = who(log, r.p), list = (log.tables[mode] || []).slice().sort((x, y) => y.amount - x.amount), secs = log.secs || 1;
      const srv = pl && pl.server != null && typeof srvLabel === "function" ? srvLabel(pl.server) : "";
      return { file: `dismeter-${slugOf(log.boss.name)}-${slugOf(me.name)}`, card: {
        boss: log.boss, place: log.place, result: log.result === "kill" ? "Kill" : resText({ result: log.result, hp: null }), secs: log.secs, when: log.start * 1000,
        name: me.hidden ? "Anonymous" : me.name, cls: CLASSES[me.cls], server: me.hidden ? "" : srv, cp: pl && pl.power,
        dps: mode === "done" ? r.amount / secs : null, hps: mode === "healing" ? r.amount / secs : null,
        parse: mode === "done" && pp ? pp.all : null, week: mode === "done" && pp ? pp.week : null,
        bracket: mode === "done" && pp && pp.bracket != null ? { pct: pp.bracket, range: rangeText(pp.range) } : null,
        rank: [list.findIndex((x) => x.p === r.p) + 1, list.length],
        link: shareLink("log", log.id) } };
    })]));
    if (mode === "done") {  // compare: with another of the class here, else the next biggest; and with the class's best ranked log
      const done = (log.tables.done || []).slice().sort((x, y) => y.amount - x.amount).filter((x) => x.p !== r.p);
      const me = who(log, r.p), mate = done.find((x) => who(log, x.p).cls === me.cls) || done[0];
      const best = log.ranksDoc && ((log.ranksDoc.top || {})[CLASSES[me.cls]] || []).find((x) => x.log && x.name);
      const links = [];
      if (mate) links.push(el("a", { href: compareHref(log.id, r.p, log.id, mate.p), text: `Compare with ${who(log, mate.p).name} ›` }));
      if (best && !(best.log === log.id && best.name === me.name))
        links.push(el("a", { href: compareHref(log.id, r.p, best.log, "n." + encodeURIComponent(best.name)), text: `vs the top ${CLASSES[me.cls]} ›` }));
      if (links.length) side.prepend(el("p", { class: "pd-link cmp-links" }, links));
    }
    if (pl && pl.legion && pl.server != null) side.prepend(el("p", { class: "pd-link" },
      [el("a", { href: legionHref(pl.server, pl.legion), text: `⚑ ${pl.legion} ›` })]));
    if (pl && pl.name && pl.server != null) side.prepend(el("p", { class: "pd-link" },
      [el("a", { href: charHref(pl.server, pl.name), text: `${pl.name}'s other logs ›` })]));
    if (pl && (pl.worn || []).length) {
      side.append(el("h4", { text: `Gear · ${num(pl.gear)} gear score · ${num(pl.power)} CP` }));
      side.append(gearGrid(pl.worn));
    }
    const lv = skillLevels(pl && pl.skillLevels);
    if (lv) side.append(el("h4", { text: "Skill levels seen" }), lv);
    if (mode === "done") { const slot = el("div"); box.append(slot);
      insights(log, r).then((x) => { if (x) slot.replaceWith(x); else slot.remove(); }).catch(() => slot.remove()); }
    box.append(el("div", { class: "pd-grid" }, [left, side]));
    const tl = skillTimeline(log, r, skills);
    if (tl) box.append(el("h4", { class: "tl-hd", text: "Timeline" }), tl);
    return box;
  }

  // Insights: what to work on, from this pull against the best of the class on this boss: the ranked kills' DPS
  // spread (what a better parse takes), the top players' skill shares (the builds), and the class's best ranked log
  // (active time, back attacks, crits). Each line says what, by how much, and what the best did.
  async function insights(log, r) {
    const me = who(log, r.p), cls = CLASSES[me.cls];
    if (!cls) return null;
    const secs = log.secs || 1, dps = r.amount / secs, pp = log.parses && log.parses[r.p];
    const kill = log.result === "kill", doc = log.ranksDoc;
    const g = doc && (doc.groups || []).find((x) => x.cls === cls && x.cp === null && x.period === "all");
    const best = doc && ((doc.top || {})[cls] || []).find((x) => x.log && x.name);
    const [build, top] = await Promise.all([
      apiJSON(`v1/builds/${log.boss.npc}/${cls}.json`).catch(() => null),
      best && !(best.log === log.id && best.name === me.name) ? apiJSON(`v1/logs/${best.log}.json.gz`).catch(() => null) : null]);
    let tr = null, tsecs = 1;  // the best player's row in their log
    if (top) { const tp = Object.entries(top.players || {}).find(([, x]) => x.name === best.name); tsecs = top.secs || 1;
      if (tp) tr = (top.tables.done || []).find((x) => String(x.p) === tp[0]); }
    const out = [];  // [level: "good" | "warn" | "bad" | "info", title, detail]
    const pc = (a, b) => (b ? (100 * a) / b : 0);
    // the parse: what the next tier takes
    if (kill && g && g.p && pp && pp.all != null && pp.all < 99) {
      const goal = pp.all < 50 ? 50 : pp.all < 75 ? 75 : pp.all < 95 ? 95 : 99, need = g.p[goal];
      if (need > dps) out.push(["info", `${num(need - dps)} more DPS for a ${goal} parse`, `You did ${num(dps)} DPS (a ${pp.all}). The ${goal}th percentile of ranked ${cls} kills here is ${num(need)}: +${pc(need - dps, dps).toFixed(1)}%.`]);
    } else if (kill && pp && pp.all >= 99) out.push(["good", `A ${pp.all} parse`, `Among the very best ${cls} kills of ${log.boss.name}.`]);
    // active time
    const died = (log.deaths || []).filter((x) => x.p === r.p).map((x) => x.at).sort((a, b) => a - b)[0];
    const alive = died != null ? Math.max(1, died) : secs;  // dead time is the death's to answer for, not idling
    const act = Math.min(100, pc(r.active, alive)), tact = tr ? pc(tr.active, tsecs) : null;
    if (act < 88 || (tact != null && tact - act > 6)) out.push([act < 75 ? "bad" : "warn", `Active ${act.toFixed(0)}% of ${died != null ? "the time alive" : "the fight"}`,
      `${Math.max(0, Math.round(alive - r.active))} s without dealing damage.${tact != null ? ` ${best.name}, the top ranked ${cls}, was active ${tact.toFixed(0)}%.` : ""} Keep casting through movement and mechanics where you can.`]);
    else if (act >= 95) out.push(["good", `Active ${act.toFixed(0)}% of ${died != null ? "the time alive" : "the fight"}`, "Almost no time without damage."]);
    // back attacks and crits against the best
    if (tr) {
      const back = pc(r.back, r.hits), tback = pc(tr.back, tr.hits);
      if (tback - back > 10) out.push(["warn", `Back attacks: ${back.toFixed(0)}% of hits`, `${best.name} landed ${tback.toFixed(0)}% from behind. Positioning behind the boss is free damage.`]);
      const crit = pc(r.crits, r.hits), tcrit = pc(tr.crits, tr.hits);
      if (tcrit - crit > 8) out.push(["warn", `Crit rate: ${crit.toFixed(0)}%`, `${best.name} crit ${tcrit.toFixed(0)}% of hits. Critical Hit lines and stones are worth a look (the Builds page lists what the best carry).`]);
    }
    // skills: what the best lean on that you barely used, and the reverse
    if (build && (build.skills || []).length) {
      const mine = new Map((r.skills || []).map((x) => [Math.floor(x.skill / 10000), pc(x.amount, r.amount)]));
      const theirs = build.skills.filter((x) => x.share >= 6 && x.used >= Math.max(1, build.players / 2));
      for (const x of theirs.slice(0, 6)) {
        const m = mine.get(Math.floor(x.skill / 10000)) || 0;
        if (m < x.share / 2) out.push([m ? "warn" : "bad", `${x.name}: ${m.toFixed(1)}% of your damage`,
          `${build.players === 1 ? `The top ${cls} here gets` : `The top ${build.players} ${cls}s here get`} ${x.share}% from it${x.level ? `, at skill level ${x.level}` : ""}.${m ? "" : " You didn't use it."}`]);
      }
      const known = new Set(build.skills.map((x) => Math.floor(x.skill / 10000)));
      const odd = (r.skills || []).filter((x) => pc(x.amount, r.amount) >= 12 && !known.has(Math.floor(x.skill / 10000)));
      for (const x of odd.slice(0, 2)) out.push(["info", `${x.name || "A skill"}: ${pc(x.amount, r.amount).toFixed(0)}% of your damage`, `The top ${cls}s here don't use it much: check what they take instead on the Builds page.`]);
    }
    // deaths
    for (const d of (log.deaths || []).filter((x) => x.p === r.p)) {
      const lost = Math.max(0, secs - d.at);
      out.push(["bad", `Died at ${mmss(d.at)} to ${d.what || d.killer || "something"}`, `${lost > 1 ? `${Math.round(lost)} s of the fight after it.` : ""} The death recap shows the hits before it.`]);
    }
    if (!out.length) return null;
    const rank = { bad: 0, warn: 1, info: 2, good: 3 };
    out.sort((a, b) => rank[a[0]] - rank[b[0]]);
    const ic = { bad: "!", warn: "▲", info: "i", good: "✓" };
    return el("div", { class: "ins" }, [el("h4", {}, ["Insights", el("span", { class: "muted", text: ` · against the best ${cls}s on this boss` })]),
      el("ul", { class: "ins-list" }, out.map(([lv, t, d]) => el("li", { class: `ins-it ${lv}` }, [el("span", { class: "ins-ic", "aria-hidden": "true", text: ic[lv] }),
        el("div", {}, [el("b", { text: t }), el("p", { text: d })])]))),
      best ? el("p", { class: "ins-foot" }, [el("a", { href: compareHref(log.id, r.p, best.log, "n." + encodeURIComponent(best.name)), text: `Side by side with ${best.name} ›` }),
        el("a", { href: `#/builds/${log.boss.npc}/${cls}`, text: `${cls} build ›` })]) : null]);
  }

  // what someone wore, slot by slot, in the item's grade colour
  function gearGrid(worn) {
    const g = el("div", { class: "gear" }), own = ownGear(worn);
    for (const w of worn.slice().sort((a, b) => a.slot - b.slot)) {
      const icon = itemPic(w.item), name = w.name || itemName(w.item) || `Item ${w.item}`;
      g.append(el("div", { class: "gi" + (icon ? " has-pic" : ""), style: `--gc:${gradeHex(w.grade)}`,
        title: `${name}${w.level ? ` · item level ${w.level}` : ""}${w.stones ? ` · ${w.stones} stones` : ""}` }, [
        icon,
        el("span", { class: "sl", text: (own ? OWN_SLOTS[w.slot] : SLOTS[w.slot]) || `Slot ${w.slot}` }),
        el("span", { class: "nm", text: `${name}${w.enchant ? ` +${w.enchant}` : ""}${w.surpass ? ` ★${w.surpass}` : ""}` }),
      ]));
    }
    return g;
  }
  // their skills' levels as the log saw them, highest first; null when none
  function skillLevels(list) {
    const lv = (list || []).filter((k) => k.level).sort((a, b) => b.level - a.level || (a.name || "").localeCompare(b.name || ""));
    return lv.length ? el("div", { class: "lv" }, lv.map((k) => el("span", { class: "lv-i",
      title: k.own && k.own !== k.level ? `${k.own} without gear` : "" }, [
      el("span", { class: "nm", text: k.name || `Skill ${k.skill}` }), el("b", { text: String(k.level) })]))) : null;
  }

  // One row per skill the client kept a curve for (a saved fight keeps the biggest few): a tick for
  // each second it landed, darker the more it did. The boss's big casts are guides across all rows,
  // the player's death an X on the time axis.
  function skillTimeline(log, r, skills) {
    const step = log.meter.step || 1, secs = log.secs || 1;
    const rows = skills.filter((s) => (s.curve || []).some((v) => v > 0)).slice(0, 10);
    if (!rows.length) return null;
    const W = 900, RH = 18, padL = 150, padR = 10, padT = 4, axis = 20;
    const H = padT + rows.length * RH + axis;
    const X = (t) => padL + (t / secs) * (W - padL - padR);
    const svg = svgEl("svg", { class: "tl", viewBox: `0 0 ${W} ${H}`, role: "img",
      "aria-label": `When ${who(log, r.p).name}'s biggest skills landed over the fight` });
    rows.forEach((s, i) => {
      const y = padT + i * RH;
      if (i % 2 === 0) svg.append(svgEl("rect", { class: "tl-band", x: 0, y, width: W, height: RH }));
      const t = svgEl("text", { class: "tl-nm", x: padL - 8, y: y + RH / 2 + 4, "text-anchor": "end" });
      const nm = s.name || `Skill ${s.skill}`;
      t.textContent = nm.length > 22 ? nm.slice(0, 21) + "…" : nm;
      svg.append(t);
      const top = Math.max(...s.curve) || 1;
      s.curve.forEach((v, k) => {
        if (v <= 0) return;
        const w = Math.max(2, X(step) - X(0) - 1);
        svg.append(svgEl("rect", { class: "tl-tick", x: X(k * step), y: y + 3, width: w, height: RH - 6, rx: 1,
          style: `opacity:${(0.35 + 0.65 * v / top).toFixed(2)}` }));
      });
    });
    const y1 = padT, y2 = padT + rows.length * RH;
    for (const c of (log.meter.casts || []).filter((c) => c.big)) {
      svg.append(svgEl("line", { class: "cast-guide", x1: X(c.at), x2: X(c.at), y1, y2 }));
    }
    for (let m = 0; m <= secs; m += secs > 240 ? 60 : 30) {
      const t = svgEl("text", { class: "tl-ax", x: X(m), y: H - 6, "text-anchor": m ? "middle" : "start" });
      t.textContent = mmss(m);
      svg.append(svgEl("line", { class: "tl-grid", x1: X(m), x2: X(m), y1, y2 }), t);
    }
    for (const d of (log.deaths || []).filter((d) => d.p === r.p)) {
      const x = X(d.at), y = y2 + 1;
      const g = svgEl("g", { class: "death-x" });
      g.append(svgEl("line", { x1: x - 4, y1: y, x2: x + 4, y2: y + 8 }), svgEl("line", { x1: x - 4, y1: y + 8, x2: x + 4, y2: y }));
      svg.append(g);
    }
    const hit = svgEl("rect", { x: padL, y: y1, width: W - padL - padR, height: y2 - y1, fill: "transparent" });
    svg.append(hit);
    hit.addEventListener("mousemove", (ev) => {
      const b = svg.getBoundingClientRect(), sx = W / b.width;
      const px = (ev.clientX - b.left) * sx, py = (ev.clientY - b.top) * sx;
      const i = Math.floor((py - padT) / RH), k = Math.floor(((px - padL) / (W - padL - padR)) * secs / step);
      const s = rows[i];
      if (!s || k < 0) return shell.hideTip();
      const v = s.curve[k] || 0;
      const near = (log.meter.casts || []).filter((c) => Math.abs(c.at - k * step) < 2.5).map((c) => c.name);
      shell.showTip(ev, `<div class="tt">${mmss(k * step)} · ${esc(s.name || `Skill ${s.skill}`)}</div>`
        + `<div class="row">${v ? `<b>${num(v)}</b> landed` : "Nothing landed"}</div>`
        + (near.length ? `<div class="row">Boss: ${near.map(esc).join(", ")}</div>` : ""));
    });
    hit.addEventListener("mouseleave", () => shell.hideTip());
    return el("div", { class: "tl-wrap" }, [svg]);
  }

  // the health line over a death recap: every hit and heal (relative seconds, health after), to 0
  function deathLine(lines) {
    const W = 600, H = 56, a = Math.min(-1, ...lines.map((l) => l.at)), X = (t) => ((t - a) / -a) * W, Y = (v) => H - 4 - (Math.max(0, Math.min(1000, v)) / 1000) * (H - 8);
    let d = `M0 ${Y(lines.length ? 1000 : 0)}`;
    for (const l of lines) d += ` H${X(l.at).toFixed(1)} V${Y(l.health).toFixed(1)}`;
    d += ` H${W} V${Y(0)}`;
    const svg = svgEl("svg", { class: "dl", viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", role: "img", "aria-label": "Health before the death" });
    svg.append(svgEl("path", { class: "dl-area", d: `${d} V${H} H0 Z` }), svgEl("path", { class: "dl-line", d, "vector-effect": "non-scaling-stroke" }));
    for (const l of lines) {
      const m = svgEl("path", { class: l.heal ? "dl-heal" : "dl-hit", d: `M${X(l.at).toFixed(1)} ${Y(l.health).toFixed(1)}h0`, "vector-effect": "non-scaling-stroke" });
      m.append(Object.assign(svgEl("title"), { textContent: `${l.at.toFixed(1)}s ${l.what || "?"} ${l.heal ? "+" : "−"}${num(l.amount)}` }));
      svg.append(m);
    }
    return el("div", { class: "dl-wrap" }, [svg, el("div", { class: "dl-ax" }, [el("span", { text: `${a.toFixed(0)}s` }), el("span", { text: "death" })])]);
  }
  // WCL's "Over": how long the death took, from the last time they were near full health; "1-Shot" from (near) full
  function deathOver(lines) {
    const hits = lines.filter((l) => !l.heal); if (!hits.length) return null;
    let k = -1; lines.forEach((l, i) => { if (l.health >= 900) k = i; });
    const rest = lines.slice(k + 1).filter((l) => !l.heal);
    if (k >= 0 && rest.length <= 1) return "1-Shot";
    const from = rest.length ? rest[0].at : hits[0].at;
    return `${(-from).toFixed(1)}s`;
  }
  function lastHits(lines, n = 3) {  // the last few hits by name, repeats merged: "Drana Wave (x2)"
    const out = [];
    for (const l of lines.filter((x) => !x.heal).reverse()) {
      const name = l.what || "?", o = out.find((x) => x.name === name);
      if (o) o.n++; else if (out.length < n) out.push({ name, n: 1, skill: l.skill }); else break;
    }
    return out;
  }
  function deathCard(log, d, id, rp = null) {
    const card = el("div", { class: "death" });
    const L0 = d.lines || [], over = deathOver(L0), last3 = lastHits(L0);
    const head = el("button", { class: "death-hd", "aria-expanded": "false" }, [
      el("span", { class: "t", text: clock(d.at) }),
      el("span", { class: "x", text: "✕" }),
      whoEl(log, d.p),
      el("span", { class: "by" }, [d.reason === 2 || d.reason === 4 ? `died from ${DEATH_WHY[d.reason]}` : `killed by ${d.what || "something"}`,
        ...(d.killerP != null ? [" (", whoEl(log, d.killerP), ")"] : d.killer && d.killer !== "???" ? [" (", mobPic(d.killer), d.killer, ")"] : [])]),
      el("span", { class: "spacer" }),
      last3.length ? el("span", { class: "d-last", title: "The last hits" }, last3.map((h) => el("span", { class: "d-hit" }, [skillPic(h.skill, false), `${h.name}${h.n > 1 ? ` (x${h.n})` : ""}`]))) : null,
      over ? el("span", { class: "d-over" + (over === "1-Shot" ? " one" : ""), title: "How long the death took, from near full health" }, [over]) : null,
      el("span", { class: "more", text: "Recap ▾" }),
    ]);
    const body = el("div", { class: "recap" }), L = d.lines || [];
    if (L.length) {
      const taken = L.filter((l) => !l.heal).reduce((x, l) => x + l.amount, 0), healed = L.filter((l) => l.heal).reduce((x, l) => x + l.amount, 0);
      const lastHeal = L.filter((l) => l.heal).pop(), last = L.filter((l) => !l.heal).pop();
      body.append(el("div", { class: "dl-facts" }, [
        el("span", {}, ["Taken ", el("b", { text: short(taken) })]), el("span", {}, ["Healed ", el("b", { text: short(healed) })]),
        el("span", { title: "Time from the last heal to the death" }, ["Last heal ", el("b", { text: lastHeal ? `${(-lastHeal.at).toFixed(1)} s before` : "none seen" })]),
        last ? el("span", {}, ["Last hit ", el("b", { text: `${num(last.amount)}` }), ` from ${last.what || "?"}`]) : null,
        id && log.replay ? el("a", { class: "btn sm", href: `#/log/${id}/replay/${Math.max(0, d.at - 8).toFixed(1)}?u=${d.p}`, title: "Watch the 8 s before, following them" }, ["▶ Watch"]) : null]),
        deathLine(L));
    }
    // what they had: their last guard skill, and (from the replay) the buffs up on them as they died
    const guard = (log.meter.guards || []).filter((g) => g.p === d.p && g.at <= d.at).pop();
    const ups = [];
    if (rp && rp.auras) {
      const k = rp.units.findIndex((u) => u.p === d.p && u.kind <= 1), A = rp.auras;
      for (let i = 0; i < A.from.length; i++) if (A.on[i] === k && !A.bad[i] && A.from[i] <= d.at && A.to[i] >= d.at - 0.2) ups.push(rp.whats[A.what[i]] || {});
    }
    if (guard || ups.length) body.append(el("div", { class: "dl-had" }, [
      el("span", { class: "muted", text: "Last guard skill " }), el("b", { text: guard ? `${guard.name} ${(guard.at - d.at).toFixed(1)}s` : "none seen" }),
      ups.length ? el("span", { class: "dl-ups" }, [el("span", { class: "muted", text: "Up when they died " }), ...ups.slice(0, 10).map((w) =>
        el("span", { class: "dl-up", title: w.name || "?" }, [skillPic(w.skill, false) || el("i", { text: (w.name || "?")[0] })]))]) : null]));
    // the lines: heals in a row folded into one ("Multiple heals (3)"), which opens; or as sentences
    const rows = el("div", { class: "rl-rows" }), text = el("div", { class: "rl-text", hidden: "" });
    // the buffs on them at each line (from the replay), as WCL's recap shows them: did they have a guard up for that hit?
    const me = rp && rp.auras ? rp.units.findIndex((u) => u.p === d.p && u.kind <= 1) : -1;
    const buffsAt = (at) => { if (me < 0) return null; const A = rp.auras, out = [];
      for (let i = 0; i < A.from.length; i++) if (A.on[i] === me && !A.bad[i] && A.from[i] <= at && A.to[i] > at) out.push(rp.whats[A.what[i]] || {});
      return el("span", { class: "rl-bf" }, out.slice(0, 4).map((w) => el("span", { class: "dl-up", title: w.name || "?" }, [skillPic(w.skill, false) || el("i", { text: (w.name || "?")[0] })]))); };
    const line = (l, cls = "") => {
      const src = l.p != null ? who(log, l.p).name : l.who || "?", hp = Math.max(0, Math.min(1000, l.health));
      return el("div", { class: "rl" + (l.heal ? " heal" : "") + cls }, [
        el("span", { class: "t", text: `${l.at.toFixed(1)}s` }),
        el("span", { class: "nm" }, [skillPic(l.skill, false), `${l.what || "?"}`]),
        el("span", { class: "src" }, [el("span", { class: "src-n", text: l.heal ? `from ${src}` : src }), !l.heal && me >= 0 ? buffsAt(d.at + l.at) : null]),
        el("span", { class: "amt", text: `${l.heal ? "+" : "−"}${num(l.amount)}${l.crit ? "*" : ""}` }),
        el("span", { class: "hpbar", title: `${(hp / 10).toFixed(1)}% health after` }, [el("span", { style: `width:${hp / 10}%` })]),
        el("span", { class: "hpn", text: `${(hp / 10).toFixed(0)}%` })]);
    };
    for (let i = 0; i < L.length; ) {
      let j = i; while (j < L.length && L[j].heal) j++;
      if (j - i >= 2) {  // heals in a row: one line, which opens into each
        const run = L.slice(i, j), sum = run.reduce((x, l) => x + l.amount, 0), last = run[run.length - 1], hp = Math.max(0, Math.min(1000, last.health));
        const kids = run.map((l) => line(l, " sub")); kids.forEach((k) => { k.hidden = true; });
        const fold = el("button", { class: "rl heal fold", "aria-expanded": "false", onclick: () => {
          const on = fold.getAttribute("aria-expanded") !== "true"; fold.setAttribute("aria-expanded", String(on)); kids.forEach((k) => { k.hidden = !on; }); } }, [
          el("span", { class: "t", text: `${run[0].at.toFixed(1)}s` }), el("span", { class: "nm", text: `Multiple heals (${run.length}) ▸` }),
          el("span", { class: "src", text: [...new Set(run.map((l) => (l.p != null ? who(log, l.p).name : l.who || "?")))].join(", ") }),
          el("span", { class: "amt", text: `+${num(sum)}` }),
          el("span", { class: "hpbar" }, [el("span", { style: `width:${hp / 10}%` })]), el("span", { class: "hpn", text: `${(hp / 10).toFixed(0)}%` })]);
        rows.append(fold, ...kids); i = j;
      } else { rows.append(line(L[i])); i++; }
    }
    for (const l of L) {  // the same, as sentences
      const src = l.p != null ? who(log, l.p).name : l.who || "?";
      text.append(el("p", { class: l.heal ? "heal" : "" }, [el("span", { class: "t", text: `${l.at.toFixed(1)}s ` }),
        l.heal ? `${src}'s ${l.what || "heal"} healed them for ${num(l.amount)}${l.crit ? " (crit)" : ""}, to ${(l.health / 10).toFixed(0)}%.`
          : `${src}'s ${l.what || "hit"} hit them for ${num(l.amount)}${l.crit ? " (crit)" : ""}, leaving ${(Math.max(0, l.health) / 10).toFixed(0)}%.`]));
    }
    text.append(el("p", { class: "dead-l", text: `0.0s ${who(log, d.p).name} died.` }));
    if (L.length) {
      const tv = el("button", { class: "btn sm rl-tv", text: "Text view", "aria-pressed": "false", onclick: () => {
        const on = text.hidden; text.hidden = !on; rows.hidden = on; tv.setAttribute("aria-pressed", String(on)); tv.textContent = on ? "Table view" : "Text view"; } });
      body.append(el("div", { class: "rl-bar" }, [tv]), rows, text);
    }
    head.addEventListener("click", () => {
      const on = card.classList.toggle("open");
      head.setAttribute("aria-expanded", String(on));
    });
    card.append(head, body);
    return card;
  }

  // logs list (boss page + bosses page)
  async function logsPanel(path, title) {
    const doc = await apiJSON(path).catch(() => ({ logs: [] }));
    const logs = doc.logs || [];
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: title }), el("span", { class: "sub", text: "public combat logs" })]),
      el("div", { class: "bd" }, logs.length ? logs.map((l) => el("a", { class: "lrow", href: `#/log/${l.id}` }, [
        el("span", { class: "res " + (l.result === "kill" ? "ok" : "bad"), text: resText(l), title: l.hp ? `The boss had ${l.hp}% left` : "" }),
        el("span", { class: "nm", text: l.boss.name }),
        el("span", { class: "m", text: mmss(l.secs) }),
        el("span", { class: "m", text: `${l.players} player${l.players === 1 ? "" : "s"}` }),
        el("span", { class: "m", text: l.replay ? "▶ replay" : "" }),
        el("span", { class: "when", text: new Date(l.start * 1000).toLocaleDateString() }),
      ])) : [el("p", { class: "muted", text: "No logs uploaded yet." })]),
    ]);
  }

  // -- the replay player ----------------------------------------------------------------
  async function viewReplay(id, DM, at) {
    const { view } = DM;
    if (!/^[0-9a-f]{12}$/.test(id || "")) throw new Error("not a log id");
    const [log, rp] = await Promise.all([apiJSON(`v1/logs/${id}.json.gz`), apiJSON(`v1/logs/${id}.replay.json.gz`)]);
    const secs = rp.secs || log.secs;
    // the map it was fought on, under everything (the client draws it the same way, mappage.cpp's rect)
    const where = mapOf(rp.map, log.boss.npc);
    let ground = null;
    if (where) {
      ground = new Image(); ground.decoding = "async"; ground.src = where.src;
      ground.onload = () => { if (!playing) frame(performance.now()); };
    }
    const U = rp.units;
    const nameOf = (u) => { const k = U.indexOf(u); if (k >= 0 && oursOf(rp).has(k)) return summonName(log, rp, k);
      return u.kind === 0 || u.kind === 1 ? (u.p != null ? who(log, u.p).name : "Player") : u.name || "?"; };

    view.append(el("div", { class: "crumbs" }, [
      el("a", { href: "#/bosses", text: "Bosses" }), document.createTextNode(" › "),
      el("a", { href: `#/boss/${log.boss.npc}`, text: log.boss.name }), document.createTextNode(" › "),
      el("a", { href: `#/log/${id}`, text: `Log ${id}` }), document.createTextNode(" › "),
      el("span", { text: "Replay" }),
    ]));
    view.append(el("h1", { text: `${log.boss.name} — replay` }),
      el("p", { class: "lead", text: `${mmss(secs)} · ${resultWord(log.result)} · positions from the uploader's capture.` }));

    // world bounds from every known place, padded
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    { const ours = oursOf(rp); U.forEach((u, k) => { if (!ours.has(k)) for (let i = 0; i < u.path.t.length; i++) grow(u.path.x[i], u.path.y[i]); }); }
    for (let i = 0; i < rp.marks.t.length; i++) grow(rp.marks.x[i], rp.marks.y[i]);
    const padM = 6; x0 -= padM; y0 -= padM; x1 += padM; y1 += padM;
    if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = 40; y1 = 40; }
    const act = [x0, y0, x1, y1];  // where things happened: the view starts there
    if (where) {  // with the map under it, show enough of the room for its walls to read
      const least = 70, wx = Math.max(0, least - (x1 - x0)) / 2, wy = Math.max(0, least - (y1 - y0)) / 2;
      x0 -= wx; x1 += wx; y0 -= wy; y1 += wy;
    }

    const canvas = el("canvas", { class: "rp-canvas", role: "img", "aria-label": "Top-down replay of the fight" });
    const side = el("div", { class: "rp-side" });
    const feed = el("div", { class: "rp-feed", "aria-live": "off" });
    const playBtn = el("button", { class: "play", "aria-label": "Play", text: "▶" });
    const clockEl = el("span", { class: "clock" });
    const speeds = el("div", { class: "speeds" }, [1, 2, 4, 8].map((s) =>
      el("button", { class: s === 2 ? "on" : "", "data-s": s, text: `${s}×` })));
    const scrub = el("canvas", { class: "rp-scrub", "aria-label": "Fight timeline: drag to seek" });
    const feedSub = el("span", { class: "sub", text: "biggest hits, heals and casts around now" });
    const followBtn = el("button", { class: "btn sm", "aria-pressed": "false", title: "Keep the selected one in the middle", text: "Follow" });
    const fitBtn = el("button", { class: "btn sm", title: "Back to where the fight is (wheel out for the whole room)", text: "Fit" });
    const atLink = el("a", { class: "btn sm", title: "The report's events around this moment", text: "Events here ›" });
    const layerBox = el("div", { class: "seg rp-layers", role: "group", "aria-label": "Show on the map" }, [["names", "Names"], ["trails", "Trails"], ["effects", "Mechanics"], ["debuffs", "Debuffs"], ["facing", "Facing"]].map(([k, label]) =>
      el("button", { class: "seg-b on", "aria-pressed": "true", text: label, onclick: (e) => { layers[k] = !layers[k]; e.currentTarget.classList.toggle("on", layers[k]);
        e.currentTarget.setAttribute("aria-pressed", String(layers[k])); if (!playing) frame(performance.now()); } })));
    const jumps = el("div", { class: "rp-jumps" }, [
      ...(log.deaths || []).map((d) => ({ at: d.at, b: el("button", { class: "rp-jump dead", title: `${who(log, d.p).name} died: watch from 5 s before`,
        "data-at": Math.max(0, d.at - 5), onclick: () => { const k = U.findIndex((u) => u.p === d.p); if (k >= 0 && k !== sel) select(k); seek(d.at - 5); } }, [`✕ ${clock(d.at)} ${who(log, d.p).name}`]) })),
      ...(log.meter.casts || []).filter((c) => c.big).map((c) => ({ at: c.at, b: el("button", { class: "rp-jump", title: `${c.name}: watch from 2 s before`,
        "data-at": Math.max(0, c.at - 2), onclick: () => seek(c.at - 2) }, [`◆ ${clock(c.at)} ${c.name || "Cast"}`]) }))].sort((a, b) => a.at - b.at).map((x) => x.b));

    view.append(el("div", { class: "panel rp" }, [
      el("div", { class: "bd" }, [
        el("div", { class: "transport" }, [playBtn, clockEl, speeds, el("span", { class: "spacer" }), layerBox, followBtn, fitBtn, atLink]),
        scrub, jumps,
        el("div", { class: "rp-grid" }, [el("div", { class: "rp-stage" }, [canvas]), side]),
        el("div", { class: "legend" }, [
          el("span", { class: "it" }, [el("span", { class: "sw", text: "●" }), "Your party (label = class)"]),
          el("span", { class: "it" }, [el("span", { class: "sw lg-boss", text: "◉" }), "Boss: health ring, cast ring, dotted line = who it's after"]),
          el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "◯" }), "Marked area, with the seconds left (dashed: size not known yet)"]),
          el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "➤" }), "Cast along where it faces"]),
          el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "◌" }), "Hit landing (red) / heal (green)"]),
          el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "▨" }), "Ground hazard"]),
          el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "✕" }), "Dead"]),
          el("span", { class: "it muted", text: "Click someone to follow them · wheel to zoom · drag to look around" }),
        ]),
      ]),
    ]));
    view.append(el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Combat feed" }), feedSub]),
      el("div", { class: "bd" }, [feed]),
    ]));

    // -- lookups
    const bs = (arr, t) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= t) lo = m + 1; else hi = m; } return lo - 1; };
    function place(u, t) {
      const P = u.path; if (!P.t.length || t < u.from || t > u.to) return null;
      const i = bs(P.t, t);
      if (i < 0) return [P.x[0], P.y[0]];
      if (i >= P.t.length - 1) return [P.x[i], P.y[i]];
      const f = (t - P.t[i]) / ((P.t[i + 1] - P.t[i]) || 1);
      return [P.x[i] + (P.x[i + 1] - P.x[i]) * f, P.y[i] + (P.y[i + 1] - P.y[i]) * f];
    }
    function health(u, t) { const i = bs(u.health.t, t); return i < 0 ? (u.health.t.length ? 1000 : -1) : u.health.v[i]; }
    const boss = U.findIndex((u) => u.kind === 2);
    // class emblems for the party's markers; each redraws the frame once it has loaded
    const emblems = {};
    for (const u of U) if ((u.kind === 0 || u.kind === 1) && !emblems[u.cls] && GAME.classes.has(CLASSES[u.cls])) {
      const im = new Image(); im.decoding = "async"; im.src = `assets/game/class/${CLASSES[u.cls]}.webp`;
      const cv = document.createElement("canvas");  // the white emblem tinted with the class's colour, as the client draws it
      im.onload = () => {
        cv.width = im.naturalWidth; cv.height = im.naturalHeight;
        const x = cv.getContext("2d");
        x.drawImage(im, 0, 0); x.globalCompositeOperation = "multiply"; x.fillStyle = C.cb[u.cls]; x.fillRect(0, 0, cv.width, cv.height);
        x.globalCompositeOperation = "destination-in"; x.drawImage(im, 0, 0);
        cv.complete = true; cv.naturalWidth = cv.width;
        if (!playing) frame(performance.now());
      };
      emblems[u.cls] = cv;
    }
    const H = rp.hits, A = rp.aims, M = rp.marks;
    // the boss's portrait for its token on the map
    const bossImg = new Image(); bossImg.decoding = "async";
    { const npc = GAME.alias[log.boss.npc] || log.boss.npc; if (GAME.bosses.has(+npc)) { bossImg.src = `assets/game/boss/${+npc}.webp`; bossImg.onload = () => { if (!playing) frame(performance.now()); }; } }
    // how big each marked area or cast around the boss is, going by whom it hit: the far edge of the hits, per ability
    const sizes = new Map();
    {
      const far = new Map();
      for (let i = 0; i < M.t.length; i++) {
        if (M.kind[i] === 2) continue;
        const end = M.t[i] + (M.secs[i] || 0), skill = (rp.whats[M.what[i]] || {}).skill;
        let cx0 = M.x[i], cy0 = M.y[i];
        if (M.kind[i] === 0 && M.at[i] !== NOBODY && U[M.at[i]]) { const q = place(U[M.at[i]], end); if (q) { cx0 = q[0]; cy0 = q[1]; } }
        else if (M.kind[i] !== 0) { const q = place(U[M.who[i]], end); if (q) { cx0 = q[0]; cy0 = q[1]; } }
        for (let j = Math.max(0, bs(H.t, end - .3) + 1); j < H.t.length && H.t[j] <= end + 1.2; j++) {
          if (H.kind[j] !== 2 || H.who[j] !== M.who[i] || ((rp.whats[H.what[j]] || {}).skill !== skill && H.what[j] !== M.what[i])) continue;
          const q = U[H.to[j]] && place(U[H.to[j]], H.t[j]); if (!q) continue;
          const f = far.get(M.what[i]) || far.set(M.what[i], []).get(M.what[i]); f.push(Math.hypot(q[0] - cx0, q[1] - cy0));
        }
      }
      for (const [w, ds] of far) if (ds.length >= 2) { ds.sort((x, y) => x - y); sizes.set(w, { m: Math.max(2.5, ds[Math.floor(ds.length * .9)] + .8), hits: ds.length }); }
    }
    const castNow = () => { const c = (log.meter.casts || []).find((c) => c.secs && t >= c.at && t < c.at + c.secs); return c ? { big: c.big, f: (t - c.at) / c.secs } : null; };
    // a marked area: a soft disc filling up as it nears, then a flash as it goes off
    function telegraph(g, x, y, r, part, late, known) {
      if (late > 0) {
        const f = late / .6;
        g.globalAlpha = .55 * (1 - f); g.fillStyle = C.deadly; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.globalAlpha = .9 * (1 - f); g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r * (1 + .35 * f), 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1; return;
      }
      const gr = g.createRadialGradient(x, y, r * .2, x, y, r);
      gr.addColorStop(0, "rgba(248,81,73,0.06)"); gr.addColorStop(1, "rgba(248,81,73,0.32)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.globalAlpha = .28; g.fillStyle = C.deadly; g.beginPath(); g.arc(x, y, r * part, 0, Math.PI * 2); g.fill();
      g.globalAlpha = .95; g.strokeStyle = C.deadly; g.lineWidth = 2; if (!known) g.setLineDash([6, 4]);
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.globalAlpha = 1;
    }
    const whatName = (w) => (rp.whats[w] && rp.whats[w].name) || "?";
    // what each player did up to t — prefix sums per unit for done damage
    const doneBy = U.map(() => ({ t: [], c: [] }));
    for (let i = 0; i < H.t.length; i++) if (H.kind[i] === 0 && H.who[i] !== NOBODY && doneBy[H.who[i]]) {
      const d = doneBy[H.who[i]]; d.t.push(H.t[i]); d.c.push((d.c.length ? d.c[d.c.length - 1] : 0) + H.amount[i]);
    }
    const doneAt = (k, t) => { const d = doneBy[k], i = bs(d.t, t); return i < 0 ? 0 : d.c[i]; };
    // the side meter (as WCL's replay meter): damage done, taken or healing done, from the pull to now
    const sumOf = (kind, side) => { const m = U.map(() => ({ t: [], c: [] }));
      for (let i = 0; i < H.t.length; i++) { const k = side === "to" ? H.to[i] : H.who[i]; if (H.kind[i] === kind && k !== NOBODY && m[k]) { const d = m[k]; d.t.push(H.t[i]); d.c.push((d.c.length ? d.c[d.c.length - 1] : 0) + H.amount[i]); } }
      return m; };
    const METERS = { done: { by: doneBy, label: "Done", rate: "DPS" }, taken: { by: sumOf(2, "to"), label: "Taken", rate: "DTPS" }, healing: { by: sumOf(1, "who"), label: "Healing", rate: "HPS" } };
    let meter = "done", order = "";
    const sumAt = (k, t) => { const d = METERS[meter].by[k], i = bs(d.t, t); return i < 0 ? 0 : d.c[i]; };
    // what each unit has on it that hurts: debuff icons over them on the map
    const BAD = []; { const Au = rp.auras || { from: [] }; for (let i = 0; i < Au.from.length; i++) if (Au.bad[i]) BAD.push(i); }
    const pics = new Map();
    const picOf = (skill) => {
      const fam = Math.floor(+skill / 10000) * 10000; if (!GAME.skills.has(fam)) return null;
      if (!pics.has(fam)) { const im = new Image(); im.decoding = "async"; im.src = `assets/game/skill/${fam}.webp`; im.onload = () => { if (!playing) frame(performance.now()); }; pics.set(fam, im); }
      const im = pics.get(fam); return im.complete && im.naturalWidth ? im : null;
    };
    const layers = { names: true, trails: true, effects: true, debuffs: true, facing: true };
    // which way a unit faces, in screen radians: the boss from the aim of its last cast (the capture keeps a yaw on each),
    // a player from where they were heading (the capture has no yaw for them, so standing still shows none)
    function facing(k, t) {
      const u = U[k];
      if (u.kind === 2) {
        for (let i = bs(M.t, t); i >= 0 && M.t[i] > t - 12; i--) if (M.who[i] === k && M.kind[i] !== 0 && M.yaw[i]) {
          const a = (M.yaw[i] * Math.PI) / 180; return Math.atan2(sy(Math.sin(a)) - sy(0), sx(Math.cos(a)) - sx(0)); }
        const ai = bs(A.t, t), tg = ai >= 0 && A.at[ai] !== NOBODY ? U[A.at[ai]] : null;  // else: towards who it's after
        const a0 = place(u, t), a1 = tg && place(tg, t);
        return a0 && a1 ? Math.atan2(sy(a1[1]) - sy(a0[1]), sx(a1[0]) - sx(a0[0])) : null;
      }
      const p1 = place(u, t), p0 = place(u, Math.max(u.from, t - .6));
      if (!p1 || !p0 || Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < .4) return null;
      return Math.atan2(sy(p1[1]) - sy(p0[1]), sx(p1[0]) - sx(p0[0]));
    }
    const wedge = (g, x, y, ang, r, size, color) => {
      g.save(); g.translate(x, y); g.rotate(ang); g.beginPath(); g.moveTo(r + size, 0); g.lineTo(r, -size * .8); g.lineTo(r, size * .8); g.closePath();
      g.fillStyle = color; g.fill(); g.restore(); };
    const deaths = log.deaths || [];
    const OURS = oursOf(rp);
    const party = U.map((u, k) => ({ u, k })).filter((x) => x.u.kind === 0 && !OURS.has(x.k));
    const others = U.map((u, k) => ({ u, k })).filter((x) => (x.u.kind === 1 || x.u.kind === 3 || x.u.kind === 5) && !OURS.has(x.k));  // foes, adds, the boss's objects
    // what a unit is casting now, from the marks: { name, f (0-1), left, stopped }
    function castOf(k, t) {
      let best = null;
      for (let i = Math.max(0, bs(M.t, t - 15)); i < M.t.length && M.t[i] <= t; i++) {
        if (M.who[i] !== k || M.kind[i] === 0 || M.kind[i] === 2 || !(M.secs[i] > .05)) continue;
        const end = M.t[i] + M.secs[i], stopped = M.kind[i] === 3 && t > end;
        if (t <= end || (stopped && t < end + 1.2)) best = { name: whatName(M.what[i]), f: Math.min(1, (t - M.t[i]) / M.secs[i]), left: Math.max(0, end - t), stopped };
      }
      return best;
    }

    // -- side: party list with health + damage so far
    const rowsEl = party.map(({ u, k }) => {
      const hp = el("span", { class: "rp-hp" }, [el("span")]);
      const dn = el("span", { class: "n" });
      const r = el("button", { class: "rp-row", title: "Select and follow", onclick: () => select(k) }, [whoEl(log, u.p), dn, hp]);
      return { r, hp: hp.firstChild, dn, k, u };
    });
    const selBox = el("div", { class: "rp-unit", hidden: "" });
    const meterSeg = el("div", { class: "seg rp-mseg", role: "group", "aria-label": "Meter" }, Object.entries(METERS).map(([k, m]) =>
      el("button", { class: "seg-b" + (k === meter ? " on" : ""), text: m.label, onclick: () => { meter = k; order = ""; for (const b of meterSeg.children) b.classList.toggle("on", b.textContent === m.label); readout(); } })));
    const partyBox = el("div", { class: "rp-party" }, rowsEl.map((x) => x.r));
    // raid frames (as a game's party frames): a tile a player in group order, health as the fill, the debuffs on them, dead greyed
    const frEl = party.map(({ u, k }) => {
      const fill = el("span", { class: "rp-fr-f" }), deb = el("span", { class: "rp-fr-d" }), pct = el("span", { class: "rp-fr-p" });
      const r = el("button", { class: "rp-fr", style: u.p != null ? ccStyle(CLASSES[who(log, u.p).cls]) || null : null, title: "Select and follow", onclick: () => select(k) }, [
        fill, el("span", { class: "rp-fr-n", text: nameOf(u) }), pct, deb]);
      return { r, fill, deb, pct, k, u, key: "" };
    });
    const frameBox = el("div", { class: "rp-frames", hidden: "" }, frEl.map((x) => x.r));
    let frames = false;
    const frBtn = el("button", { class: "btn sm rp-frb", "aria-pressed": "false", text: "Frames", title: "Party as frames (health and debuffs) or as the meter",
      onclick: () => { frames = !frames; frBtn.setAttribute("aria-pressed", String(frames)); frBtn.classList.toggle("on", frames);
        frameBox.hidden = !frames; partyBox.hidden = frames; meterSeg.hidden = frames; readout(); } });
    side.append(el("div", { class: "rp-boss" }), selBox, el("div", { class: "rp-mhd" }, [el("h4", { text: "Party" }), meterSeg, frBtn]), partyBox, frameBox);
    const bossBox = side.firstChild;
    const foeBox = el("div", { class: "rp-foes" }); bossBox.after(foeBox);

    // -- drawing
    const css = () => { const s = getComputedStyle(document.documentElement); const g = (n) => s.getPropertyValue(n).trim(); return {
      surface: g("--surface"), panel: g("--panel-2"), line: g("--line"), ink: g("--ink"), muted: g("--muted"), faint: g("--faint"),
      accent: g("--accent"), danger: g("--danger"), deadly: g("--deadly"), hp: g("--hp"),
      cls: CLASSES.map((c) => (c && g(`--c-${c}`)) || g("--accent")),  // each class's colour, as the client draws them
      cb: CLASSES.map((c) => (c && g(`--cb-${c}`)) || "#fff") }; };  // and on a dark disc, for emblems
    let C = css();
    const themeObs = new MutationObserver(() => { C = css(); draw(); drawScrub(); });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let t = 0, playing = false, speed = 2, last = 0, raf = 0;
    let Wc = 0, Hc = 0, scale = 1, ox = 0, oy = 0, base = 1;
    let zoom = 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, sel = -1, follow = false;  // the camera, and who is selected
    function home() {  // framed on where things happened, the room around it a wheel away
      zoom = Math.max(1, Math.min(3, .95 * Math.min((x1 - x0) / (act[2] - act[0]), (y1 - y0) / (act[3] - act[1]))));
      cx = (act[0] + act[2]) / 2; cy = (act[1] + act[3]) / 2; aim();
    }
    function aim() { scale = base * zoom; ox = Wc / 2 - (cx - x0) * scale; oy = Hc / 2 - (cy - y0) * scale; }
    function select(k) {
      sel = sel === k ? -1 : k; follow = sel >= 0;
      if (follow && zoom < 1.8) zoom = 1.8;
      followBtn.setAttribute("aria-pressed", String(follow)); followBtn.classList.toggle("on", follow);
      for (const x of rowsEl) x.r.classList.toggle("on", x.k === sel);
      lastFeedAt = -1;
      if (!playing) frame(performance.now());
    }
    function fit() {
      const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      Wc = r.width; Hc = r.height; canvas.width = Wc * dpr; canvas.height = Hc * dpr;
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      base = Math.min(Wc / (x1 - x0), Hc / (y1 - y0));
      aim();
      const s = scrub.getBoundingClientRect();
      scrub.width = s.width * dpr; scrub.height = s.height * dpr;
      scrub.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const sx = (x) => ox + (x - x0) * scale, sy = (y) => oy + (y - y0) * scale;  // y grows downwards, as in game

    let placed = [], queued = [];  // label boxes this frame, so names don't print over each other
    function draw() {
      const g = canvas.getContext("2d");
      g.clearRect(0, 0, Wc, Hc);
      placed = []; queued = [];
      if (ground && ground.complete && ground.naturalWidth) {
        const [mx, my, mw, mh] = where.rect;
        g.globalAlpha = document.documentElement.dataset.theme === "light" ? .35 : .6; g.imageSmoothingQuality = "high";
        g.drawImage(ground, sx(mx), sy(my), mw * scale, mh * scale);
        g.globalAlpha = 1;
      }
      // 5 m grid
      g.strokeStyle = ground && ground.naturalWidth ? C.faint : C.line; g.lineWidth = 1; g.globalAlpha = ground && ground.naturalWidth ? .25 : .55;
      for (let x = Math.ceil(x0 / 5) * 5; x <= x1; x += 5) { g.beginPath(); g.moveTo(sx(x), 0); g.lineTo(sx(x), Hc); g.stroke(); }
      for (let y = Math.ceil(y0 / 5) * 5; y <= y1; y += 5) { g.beginPath(); g.moveTo(0, sy(y)); g.lineTo(Wc, sy(y)); g.stroke(); }
      g.globalAlpha = 1;
      g.fillStyle = C.faint; g.font = "11px system-ui, sans-serif"; g.textAlign = "left";
      g.fillText("5 m grid", 8, Hc - 8);

      // ground hazards
      if (layers.effects) for (const u of U) if (u.kind === 4 && t >= u.from && t <= u.to) {
        const p = place(u, t); if (!p) continue;
        const r = 4 * scale;
        g.save(); g.beginPath(); g.arc(sx(p[0]), sy(p[1]), r, 0, Math.PI * 2); g.clip();
        g.strokeStyle = C.deadly; g.globalAlpha = .55; g.lineWidth = 1.5;
        for (let k = -r * 2; k < r * 2; k += 6) { g.beginPath(); g.moveTo(sx(p[0]) + k - r, sy(p[1]) - r); g.lineTo(sx(p[0]) + k + r, sy(p[1]) + r); g.stroke(); }
        g.restore();
        g.strokeStyle = C.deadly; g.lineWidth = 1.5; g.beginPath(); g.arc(sx(p[0]), sy(p[1]), r, 0, Math.PI * 2); g.stroke();
        label(g, u.name, sx(p[0]), sy(p[1]) + r + 12, C.deadly);
      }
      // movement trails: the last 3 s (8 s for the selected one), fading out
      if (layers.trails) for (const { u } of party) {
        const k = U.indexOf(u), back = k === sel ? 8 : 3, P = u.path; if (!P.t.length || t < u.from) continue;
        const cc = C.cls[u.cls] || C.accent, i0 = Math.max(0, bs(P.t, t - back)), i1 = bs(P.t, t);
        let px = null, py = null;
        g.lineWidth = k === sel ? 2.5 : 1.5; g.lineCap = "round"; g.strokeStyle = cc;
        for (let i = i0; i <= i1 + 1 && i < P.t.length; i++) {
          const tt = Math.min(t, P.t[i]), q = place(u, Math.max(t - back, tt)); if (!q) continue;
          const x = sx(q[0]), y = sy(q[1]);
          if (px != null) { g.globalAlpha = .08 + .45 * (1 - (t - tt) / back); g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); }
          px = x; py = y;
        }
        g.globalAlpha = 1; g.lineCap = "butt";
      }
      // what the boss does, where: marked areas, casts aimed along its facing or around itself
      const bp = boss >= 0 ? place(U[boss], t) : null;
      if (layers.effects) for (let i = Math.max(0, bs(M.t, t - 15)); i < M.t.length && M.t[i] <= t; i++) {
        if (i < 0) continue;
        const a = M.t[i], len = M.secs[i] > .05 ? M.secs[i] : 0, since = t - a, part = len ? Math.min(1, since / len) : 1, late = since - len;
        const kind = M.kind[i], isBoss = U[M.who[i]] && U[M.who[i]].kind === 2;
        if (kind === 2 ? !isBoss || since > .5 : late > .6) continue;
        const what = whatName(M.what[i]), on = M.at[i] !== NOBODY && U[M.at[i]] ? U[M.at[i]] : null;
        if (kind === 0) {  // a marked area: on the spot, or on whom it's put on until it goes off
          let x = M.x[i], y = M.y[i];
          if (on && late <= 0) { const q = place(on, t); if (q) { x = q[0]; y = q[1]; } }
          const size = sizes.get(M.what[i]), r = (size ? size.m : 5) * scale;
          telegraph(g, sx(x), sy(y), r, part, late, !!size);
          if (late <= 0) {
            g.fillStyle = "#fff"; g.font = `700 ${Math.max(11, Math.min(18, r / 3))}px system-ui, sans-serif`; g.textAlign = "center";
            g.globalAlpha = .9; g.fillText((len - since).toFixed(1), sx(x), sy(y) + 5); g.globalAlpha = 1;
          }
          label(g, on ? `${what} → ${nameOf(on)}` : what, sx(x), sy(y) - r - 7, C.deadly, true);
          continue;
        }
        let x = M.x[i], y = M.y[i];
        { const q = place(U[M.who[i]], t); if (q) { x = q[0]; y = q[1]; } }
        const al = kind === 2 ? 1 - since / .5 : late > 0 ? 1 - late / .6 : 1, stopped = kind === 3 && late > 0;
        const col = stopped ? C.faint : isBoss ? C.deadly : C.danger, X = sx(x), Y = sy(y);
        if (M.at[i] !== M.who[i]) {  // aimed: along where it faces, as far as whom it's aimed at
          let reach = 9;
          if (on) { const q = place(on, a); if (q) reach = Math.max(4, Math.hypot(q[0] - M.x[i], q[1] - M.y[i])); }
          const yaw = M.yaw[i] * Math.PI / 180, dx = Math.cos(yaw), dy = Math.sin(yaw), from = isBoss ? 24 : 10, wide = Math.max(isBoss ? 14 : 8, 3 * scale);
          const L = Math.max(from + 16, reach * scale);
          const bar = (to, alpha) => {
            const neck = Math.max(from, to - wide * 1.2), pt = (al2, sd) => [X + dx * al2 - dy * sd, Y + dy * al2 + dx * sd];
            g.beginPath(); g.moveTo(...pt(from, -wide / 2)); g.lineTo(...pt(neck, -wide / 2)); g.lineTo(...pt(neck, -wide));
            g.lineTo(...pt(to, 0)); g.lineTo(...pt(neck, wide)); g.lineTo(...pt(neck, wide / 2)); g.lineTo(...pt(from, wide / 2)); g.closePath();
            g.globalAlpha = alpha * al; g.fill();
          };
          g.fillStyle = col; bar(L, .22); if (kind !== 2) bar(from + (L - from) * part, .55);
          g.globalAlpha = .9 * al; g.strokeStyle = col; g.lineWidth = 1.5;
        } else if (kind !== 2) {  // around itself: the reach its hits say, a ring filling as it nears
          const size = sizes.get(M.what[i]), R = size ? size.m * scale : isBoss ? 34 : 14;
          g.globalAlpha = (late > 0 ? .4 : .1) * al; g.fillStyle = col; g.beginPath(); g.arc(X, Y, R, 0, Math.PI * 2); g.fill();
          g.globalAlpha = .45 * al; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(X, Y, R, 0, Math.PI * 2); g.stroke();
          g.globalAlpha = al; g.beginPath(); g.arc(X, Y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part); g.stroke();
        }
        g.globalAlpha = 1;
        if (isBoss) label(g, stopped ? `${what}, stopped` : what, X, Y - (isBoss ? 40 : 18), stopped ? C.faint : C.deadly, true);
      }
      // the boss's aim: a dotted line to whom it's after
      const ai = bs(A.t, t);
      if (bp && ai >= 0 && A.at[ai] !== NOBODY && U[A.at[ai]]) {
        const tp = place(U[A.at[ai]], t);
        if (tp) { g.strokeStyle = C.deadly; g.globalAlpha = .5; g.lineWidth = 1.5; g.setLineDash([2, 4]);
          g.beginPath(); g.moveTo(sx(bp[0]), sy(bp[1])); g.lineTo(sx(tp[0]), sy(tp[1])); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
      }
      // hits landing: a red ripple on whoever the other side hit in the last 0.4 s, green on a heal
      for (let i = Math.max(0, bs(H.t, t - .4) + 1), hi = bs(H.t, t); i <= hi; i++) {
        if (H.kind[i] === 0 || H.to[i] === NOBODY || !U[H.to[i]] || U[H.to[i]].kind > 1) continue;
        const q = place(U[H.to[i]], t); if (!q) continue;
        const f = (t - H.t[i]) / .4, big = H.kind[i] === 2 && H.amount[i] > 30000;
        g.globalAlpha = (1 - f) * (H.kind[i] === 2 ? .8 : .55); g.strokeStyle = H.kind[i] === 2 ? C.deadly : C.up; g.lineWidth = big ? 3 : 2;
        g.beginPath(); g.arc(sx(q[0]), sy(q[1]), 13 + f * (big ? 16 : 9), 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
      // bodies are obstacles for labels
      for (const { u } of party) { const p = place(u, t); if (p) placed.push({ l: sx(p[0]) - 15, r: sx(p[0]) + 15, t: sy(p[1]) - 15, b: sy(p[1]) + 15 }); }
      // the boss: its portrait in a ring, health around it, and its cast filling a second ring
      if (bp) {
        const x = sx(bp[0]), y = sy(bp[1]), R = 20, hpv = health(U[boss], t);
        g.save(); g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = 10;
        g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fillStyle = "#1a0f10"; g.fill(); g.restore();
        if (bossImg.complete && bossImg.naturalWidth) {
          g.save(); g.beginPath(); g.arc(x, y, R - 2, 0, Math.PI * 2); g.clip();
          const iw = bossImg.naturalWidth, ih = bossImg.naturalHeight, k = (2 * R) / Math.min(iw, ih);
          g.drawImage(bossImg, x - (iw * k) / 2, y - (ih * k) / 2 - (ih * k - 2 * R) * .25, iw * k, ih * k); g.restore();
        } else {
          g.fillStyle = C.ink; g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x + 10, y); g.lineTo(x, y + 10); g.lineTo(x - 10, y); g.closePath(); g.fill();
        }
        g.lineWidth = 2.5; g.strokeStyle = C.deadly; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.stroke();
        if (hpv >= 0) {
          g.lineWidth = 3.5; g.strokeStyle = "rgba(0,0,0,.45)"; g.beginPath(); g.arc(x, y, R + 5, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = C.hp; g.beginPath(); g.arc(x, y, R + 5, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * hpv) / 1000); g.stroke();
        }
        if (layers.facing) { const fa = facing(boss, t); if (fa != null) wedge(g, x, y, fa, R + 11, 10, C.deadly); }
        const cst = castNow();
        if (cst) { g.lineWidth = 3; g.strokeStyle = cst.big ? C.deadly : C.danger; g.beginPath(); g.arc(x, y, R + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cst.f); g.stroke(); }
        label(g, `${U[boss].name} ${hpv >= 0 ? (hpv / 10).toFixed(1) + "%" : ""}`, x + R + 14, y + 4, C.ink, true, "left");
      }
      // the other side: adds as squares, enemy players as red-ringed circles, the boss's objects as diamonds; health under each
      for (const { u, k } of others) {
        if (t < u.from || t > u.to + 3) continue;
        const p = place(u, t); if (!p) continue;
        const x = sx(p[0]), y = sy(p[1]), hpv = health(u, t), dead = hpv === 0, gone = t > u.to ? (t - u.to) / 3 : 0;
        g.globalAlpha = dead ? .45 * (1 - gone) : 1;
        if (u.kind === 3) {
          const r = 10; g.fillStyle = "#24161a"; g.fillRect(x - r, y - r, 2 * r, 2 * r);
          g.lineWidth = 2; g.strokeStyle = k === sel ? C.accent : C.deadly; g.strokeRect(x - r, y - r, 2 * r, 2 * r);
          g.fillStyle = C.deadly; g.font = "700 9px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(dead ? "✕" : (u.name || "?").slice(0, 2), x, y + 3);
          if (!dead && hpv >= 0) { g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(x - r, y + r + 2, 2 * r, 3); g.fillStyle = C.up; g.fillRect(x - r, y + r + 2, (2 * r * hpv) / 1000, 3); }
        } else if (u.kind === 1) {
          g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fillStyle = C.cls[u.cls] || C.faint; g.fill();
          g.lineWidth = 2.5; g.strokeStyle = C.deadly; g.stroke();
          if (!dead && hpv >= 0) { g.beginPath(); g.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * hpv) / 1000); g.strokeStyle = C.up; g.lineWidth = 2; g.stroke(); }
        } else {
          g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.closePath();
          g.fillStyle = "rgba(240,168,78,.25)"; g.fill(); g.lineWidth = 1.5; g.strokeStyle = C.danger; g.stroke();
        }
        const c = castOf(k, t);
        if (c && !c.stopped) { g.beginPath(); g.arc(x, y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c.f); g.strokeStyle = C.danger; g.lineWidth = 2.5; g.stroke(); }
        g.globalAlpha = 1;
        placed.push({ l: x - 12, r: x + 12, t: y - 12, b: y + 12 });
        if (layers.names || k === sel) label(g, c ? `${u.name || "?"} · ${c.stopped ? "interrupted" : c.name}` : u.name || "", x, y + 24, c && c.stopped ? C.faint : C.deadly);
      }
      // players: the dead underneath the living
      const order = party.slice().sort((a, b) => (health(b.u, t) === 0) - (health(a.u, t) === 0));
      for (const { u } of order) {
        const p = place(u, t); if (!p) continue;
        const hpv = health(u, t), x = sx(p[0]), y = sy(p[1]);
        const dead = hpv === 0;
        const em = !dead && emblems[u.cls], pic = em && em.complete && em.naturalWidth;
        g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2);
        const cc = C.cls[u.cls] || C.accent;  // the class's colour, as the client's replay has it
        g.fillStyle = dead ? C.panel : pic ? "#1b2028" : cc; g.fill();  // an emblem: dark disc, ring in the class's colour
        g.lineWidth = 2; g.strokeStyle = pic ? cc : C.surface; g.stroke();
        if (!dead && hpv > 0) {  // health ring
          g.beginPath(); g.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * hpv) / 1000);
          g.strokeStyle = C.hp; g.lineWidth = 2.5; g.stroke();
        }
        if (layers.facing && !dead) { const fa = facing(U.indexOf(u), t); if (fa != null) wedge(g, x, y, fa, 15, 6, cc); }
        if (pic) g.drawImage(em, x - 8, y - 8, 16, 16);  // the class's emblem
        else {
          g.fillStyle = dead ? C.deadly : "#fff"; g.font = "600 10px system-ui, sans-serif"; g.textAlign = "center";
          g.fillText(dead ? "✕" : ABBR[u.cls] || "?", x, y + 3.5);
        }
        const w = who(log, u.p);
        if (layers.names || U.indexOf(u) === sel) label(g, w.name, x, y + 26, dead ? C.deadly : C.ink, u.self);
        if (layers.debuffs && !dead) {  // what's on them that hurts: its icon over them, ringed, with the seconds left
          const k = U.indexOf(u), on = BAD.filter((i) => rp.auras.on[i] === k && rp.auras.from[i] <= t && rp.auras.to[i] > t).slice(0, 3);
          on.forEach((i, j) => {
            const ix = x - ((on.length - 1) * 16) / 2 + j * 16, iy = y - 26, im = picOf((rp.whats[rp.auras.what[i]] || {}).skill);
            g.fillStyle = "#1a0f10"; g.fillRect(ix - 7, iy - 7, 14, 14);
            if (im) g.drawImage(im, ix - 7, iy - 7, 14, 14); else { g.fillStyle = C.deadly; g.fillRect(ix - 4, iy - 4, 8, 8); }
            g.strokeStyle = C.deadly; g.lineWidth = 1.5; g.strokeRect(ix - 7, iy - 7, 14, 14);
            placed.push({ l: ix - 8, r: ix + 8, t: iy - 8, b: iy + 8 });
          });
        }
      }
      if (sel >= 0) {  // the selected one: a ring, and lines to what it hit in the last second
        const p = place(U[sel], t);
        if (p) {
          const x = sx(p[0]), y = sy(p[1]);
          const lo = bs(H.t, t - 1) + 1, hi = bs(H.t, t);
          g.lineWidth = 1.5; g.strokeStyle = C.accent; g.globalAlpha = .55;
          for (let i = Math.max(0, lo); i <= hi; i++) if (H.who[i] === sel && H.to[i] !== NOBODY && U[H.to[i]]) {
            const q = place(U[H.to[i]], t); if (q) { g.beginPath(); g.moveTo(x, y); g.lineTo(sx(q[0]), sy(q[1])); g.stroke(); }
          }
          g.globalAlpha = 1; g.strokeStyle = C.accent; g.lineWidth = 2.5; g.setLineDash([4, 3]);
          g.beginPath(); g.arc(x, y, U[sel].kind === 2 ? 24 : 19, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        }
      }
      flushLabels(g);
    }
    function label(g, s, x, y, color, bold, align = "center") {
      g.font = `${bold ? "600 " : ""}11.5px system-ui, sans-serif`; g.textAlign = align;
      const w = g.measureText(s).width, l = align === "left" ? x : x - w / 2, y0 = y;
      let hit = null, first = null;
      for (let k = 0; k < 4; k++) {  // nudge down past any label already there
        hit = placed.find((b) => l < b.r && l + w > b.l && y - 11 < b.b && y + 2 > b.t);
        if (!hit) break;
        if (!first && hit.q != null && queued[hit.q][5] === color && !queued[hit.q][7]) first = hit;  // a name of the same side, not a body
        y = hit.b + 12;
      }
      // still crowded (a group stacked on one spot): no fifth name on top, the first one there counts it as "+1"; a bold one (the boss, a mechanic, you) always shows
      if (!bold && (hit || y - y0 > 48)) {
        const near = first || placed.filter((b) => b.q != null && queued[b.q][5] === color && !queued[b.q][7]).sort((a, b) => Math.hypot(a.l - l, a.t - y0) - Math.hypot(b.l - l, b.t - y0))[0];
        if (near) queued[near.q][6]++; return; }
      placed.push({ l, r: l + w, t: y - 11, b: y + 2, q: queued.length });
      queued.push([g.font, align, s, x, y, color, 0, bold]);  // drawn last, over every mark and body
    }
    function flushLabels(g) {
      for (let [font, align, s, x, y, color, more] of queued) {
        if (more) s += ` +${more}`;
        g.font = font; g.textAlign = align;
        g.lineWidth = 3; g.strokeStyle = C.surface; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
      }
    }

    // scrubber: boss health strip, big casts, deaths, playhead
    function drawScrub() {
      const r = scrub.getBoundingClientRect(), w = r.width, h = r.height, g = scrub.getContext("2d");
      g.clearRect(0, 0, w, h);
      g.fillStyle = C.panel; g.fillRect(0, 0, w, h);
      if (boss >= 0) {
        const hu = U[boss].health; g.beginPath(); g.moveTo(0, h);
        for (let i = 0; i < hu.t.length; i++) g.lineTo((hu.t[i] / secs) * w, h - (hu.v[i] / 1000) * (h - 6));
        if (hu.t.length) g.lineTo((hu.t[hu.t.length - 1] / secs) * w, h);
        g.closePath();
        g.fillStyle = C.hp; g.globalAlpha = .22; g.fill(); g.globalAlpha = 1;
      }
      g.fillStyle = C.danger;
      for (const c of log.meter.casts || []) if (c.big) g.fillRect((c.at / secs) * w - 1, 0, 2, 7);
      g.strokeStyle = C.deadly; g.lineWidth = 1.5;
      for (const d of deaths) { const x = (d.at / secs) * w; g.beginPath(); g.moveTo(x - 4, h - 10); g.lineTo(x + 4, h - 2); g.moveTo(x + 4, h - 10); g.lineTo(x - 4, h - 2); g.stroke(); }
      const px = (t / secs) * w;
      g.fillStyle = C.accent; g.fillRect(px - 1, 0, 2, h);
    }

    let lastFeedAt = -1;
    function readout() {
      clockEl.innerHTML = `${mmss(t)} <span class="sep">/</span> ${mmss(secs)}`;
      if (boss >= 0) {
        const v = health(U[boss], t);
        bossBox.innerHTML = "";
        bossBox.append(el("div", { class: "rp-bn" }, [el("b", { text: U[boss].name }), el("span", { class: "n", text: v >= 0 ? `${(v / 10).toFixed(1)}%` : "" })]),
          el("div", { class: "rp-hp boss" }, [el("span", { style: `width:${Math.max(0, v) / 10}%` })]));
        const ai = bs(A.t, t);
        if (ai >= 0 && A.at[ai] !== NOBODY && U[A.at[ai]]) bossBox.append(el("div", { class: "note", text: `After: ${nameOf(U[A.at[ai]])}` }));
        const cast = (log.meter.casts || []).find((c) => c.secs && t >= c.at && t < c.at + c.secs);
        if (cast) bossBox.append(el("div", { class: "rp-cast" + (cast.big ? " big" : "") }, [el("span", { class: "rp-cast-f", style: `width:${(100 * (t - cast.at)) / cast.secs}%` }),
          el("span", { class: "rp-cast-n", text: cast.name || "Casting" }), el("span", { class: "rp-cast-s", text: `${(cast.at + cast.secs - t).toFixed(1)}s` })]));
      }
      {  // the other enemies up now: health and what they're casting ("Interrupted" when it was stopped)
        const up = others.filter(({ u }) => u.kind !== 5 && t >= u.from && t <= u.to + 3);
        foeBox.replaceChildren(...(up.length ? [el("h4", { text: `Enemies ${up.length}` })] : []), ...up.slice(0, 10).map(({ u, k }) => {
          const v = health(u, t), c = castOf(k, t);
          return el("button", { class: "rp-foe" + (v === 0 ? " dead" : "") + (k === sel ? " on" : ""), onclick: () => select(k), title: "Select" }, [
            el("div", { class: "rp-bn" }, [el("span", { class: "rp-foe-n", text: u.name || (u.kind === 1 ? "Enemy player" : "Add") }), el("span", { class: "n", text: v === 0 ? "Dead" : v >= 0 ? `${(v / 10).toFixed(0)}%` : "" })]),
            el("div", { class: "rp-hp foe" }, [el("span", { style: `width:${Math.max(0, v) / 10}%` })]),
            c ? el("div", { class: "rp-cast sm" + (c.stopped ? " stopped" : "") }, [el("span", { class: "rp-cast-f", style: `width:${c.f * 100}%` }),
              el("span", { class: "rp-cast-n", text: c.name }), el("span", { class: "rp-cast-s", text: c.stopped ? "Interrupted" : `${c.left.toFixed(1)}s` })]) : null]);
        }));
      }
      atLink.setAttribute("href", `#/log/${id}?view=events&from=${Math.max(0, t - 5).toFixed(1)}&to=${Math.min(secs, t + 5).toFixed(1)}`);
      selCard();
            const vals = rowsEl.map((x) => sumAt(x.k, t)), all = vals.reduce((a, b) => a + b, 0) || 1;
      rowsEl.forEach((x, i) => {
        const v = health(x.u, t), d = vals[i];
        x.hp.style.width = `${Math.max(0, v) / 10}%`;
        x.r.classList.toggle("dead", v === 0);
        x.dn.textContent = d ? `${short(d)} · ${Math.round((d / all) * 100)}%` : "—";
        x.r.title = `${short(d)} ${METERS[meter].label.toLowerCase()} (${short(d / Math.max(1, t))} ${METERS[meter].rate}, ${((d / all) * 100).toFixed(0)}%) · click to select`;
      });
      if (frames) for (const x of frEl) {
        const v = health(x.u, t), gone = t < x.u.from || t > x.u.to + 1;
        x.fill.style.width = `${Math.max(0, v) / 10}%`; x.fill.classList.toggle("low", v >= 0 && v < 350);
        x.r.classList.toggle("dead", v === 0); x.r.classList.toggle("gone", gone); x.r.classList.toggle("on", x.k === sel);
        x.pct.textContent = v === 0 ? "Dead" : v >= 0 ? `${Math.round(v / 10)}%` : "";
        const on = BAD.filter((i) => rp.auras.on[i] === x.k && rp.auras.from[i] <= t && rp.auras.to[i] > t).slice(0, 4), key = on.join();
        if (key !== x.key) { x.key = key; x.deb.replaceChildren(...on.map((i) => { const w = rp.whats[rp.auras.what[i]] || {};
          return el("span", { class: "rp-fr-db", title: `${w.name || "Debuff"}` }, [w.skill ? skillPic(w.skill) : el("i", { text: "!" })]); })); }
      }
      const ord = rowsEl.map((x, i) => [i, vals[i]]).sort((a, b) => b[1] - a[1]).map((a) => a[0]);  // the biggest first, as it goes
      if (ord.join() !== order) { order = ord.join(); partyBox.append(...ord.map((i) => rowsEl[i].r)); }
      const key = Math.floor(t * 2);
      if (key !== lastFeedAt) { lastFeedAt = key; fillFeed(); }
    }
    function fillFeed() {
      const items = [];
      const lo = bs(H.t, t - 4) + 1, hi = bs(H.t, t);
      const window = [];
      for (let i = Math.max(0, lo); i <= hi; i++) if (sel < 0 || H.who[i] === sel || H.to[i] === sel) window.push(i);
      feedSub.textContent = sel >= 0 ? `what ${nameOf(U[sel])} did and took around now` : "biggest hits, heals and casts around now";
      window.sort((a, b) => H.amount[b] - H.amount[a]);
      for (const i of window.slice(0, 7)) items.push({ at: H.t[i], kind: H.kind[i], text: `${nameOf(U[H.who[i]] || {})} → ${nameOf(U[H.to[i]] || {})}`, what: whatName(H.what[i]), amount: H.amount[i], crit: H.crit[i] });
      if (sel >= 0 && rp.uses) for (let i = Math.max(0, bs(rp.uses.t, t - 4) + 1); i <= bs(rp.uses.t, t); i++) if (rp.uses.who[i] === sel)
        items.push({ at: rp.uses.t[i], kind: 7, text: `${nameOf(U[sel])} casts`, what: whatName(rp.uses.what[i]) });
      for (const c of log.meter.casts || []) if (c.at <= t && c.at > t - 6) items.push({ at: c.at, kind: 9, text: `${log.boss.name} casts`, what: c.name, big: c.big });
      for (const d of deaths) if (d.at <= t && d.at > t - 8) items.push({ at: d.at, kind: 8, text: `${who(log, d.p).name} died`, what: d.what });
      items.sort((a, b) => b.at - a.at);
      feed.innerHTML = "";
      if (!items.length) feed.append(el("p", { class: "muted", text: "Quiet." }));
      for (const it of items.slice(0, 10)) feed.append(el("div", { class: "fd k" + it.kind }, [
        el("span", { class: "t", text: clock(it.at) }),
        el("span", { class: "ic", text: it.kind === 8 ? "✕" : it.kind === 9 ? (it.big ? "◆" : "·") : it.kind === 7 ? "▸" : it.kind === 1 ? "+" : "−" }),
        el("span", { class: "tx", text: it.text }),
        el("span", { class: "wh", text: it.what }),
        el("span", { class: "n", text: it.amount ? `${num(it.amount)}${it.crit ? "!" : ""}` : "" }),
      ]));
    }

    // the selected one, now: health, what they've done, their buffs and debuffs, what they cast lately
    let selKey = "";
    function selCard() {
      if (sel < 0) { selBox.hidden = true; selKey = ""; return; }
      const u = U[sel], hp = health(u, t), d = doneAt(sel, t);
      const Au = rp.auras || { from: [] }, up = [];
      for (let i = 0; i < Au.from.length; i++) if (Au.on[i] === sel && Au.from[i] <= t && Au.to[i] > t) up.push(i);
      const casts = [];
      if (rp.uses) for (let i = Math.max(0, bs(rp.uses.t, t - 8) + 1); i <= bs(rp.uses.t, t); i++) if (rp.uses.who[i] === sel) casts.push(i);
      // target, and the target's target: who it last hit (or, for the boss, who it's after), as a game's target frames
      const targetOf = (k) => { if (U[k] && U[k].kind === 2) { const ai = bs(A.t, t); if (ai >= 0 && A.at[ai] !== NOBODY && U[A.at[ai]]) return A.at[ai]; }
        for (let i = bs(H.t, t); i >= 0 && H.t[i] > t - 4; i--) if (H.who[i] === k && H.kind[i] !== 1 && H.to[i] !== NOBODY && H.to[i] !== k) return H.to[i];
        return -1; };
      const tg = targetOf(sel), tt = tg >= 0 ? targetOf(tg) : -1;
      const key = `${sel}|${Math.round(hp / 10)}|${Math.floor(d / 1000)}|${up.join(",")}|${casts.join(",")}|${tg}|${tt}|${tg >= 0 ? Math.round(health(U[tg], t) / 20) : ""}`;
      if (key === selKey) return;  // only rebuilt when something shown changed
      selKey = key;
      selBox.hidden = false;
      const name = u.kind === 0 || u.kind === 1 ? (u.p != null ? whoEl(log, u.p) : el("b", { text: "Player" })) : el("b", { text: u.name || "?" });
      selBox.replaceChildren(
        el("div", { class: "rp-unit-hd" }, [name, el("button", { class: "btn-x", title: "Stop following", text: "✕", onclick: () => select(sel) })]),
        hp >= 0 ? el("div", { class: "rp-hp" + (u.kind === 2 ? " boss" : "") }, [el("span", { style: `width:${Math.max(0, hp) / 10}%` })]) : null,
        el("div", { class: "rp-unit-n" }, [el("span", { text: hp === 0 ? "Dead" : hp >= 0 ? `${(hp / 10).toFixed(0)}% health` : "" }),
          d ? el("span", { text: `${short(d)} done · ${short(d / Math.max(1, t))} DPS` }) : null]),
        up.length ? el("div", { class: "rp-auras" }, up.slice(0, 12).map((i) => { const w = rp.whats[Au.what[i]] || {};
          return el("span", { class: "rp-aura" + (Au.bad[i] ? " bad" : ""), title: `${w.name || "?"}: ${(Au.to[i] - t).toFixed(0)}s left` }, [skillPic(w.skill) || el("span", { class: "rp-aura-x", text: (w.name || "?")[0] }),
            el("i", { text: `${Math.max(0, Au.to[i] - t).toFixed(0)}` })]); })) : null,
        tg >= 0 ? el("div", { class: "rp-tgt" }, [el("span", { class: "muted", text: "Target" }),
          el("button", { class: "rp-tgt-b", title: "Select", onclick: () => select(tg) }, [el("span", { text: nameOf(U[tg]) }),
            health(U[tg], t) >= 0 ? el("span", { class: "muted", text: ` ${Math.round(health(U[tg], t) / 10)}%` }) : null]),
          tt >= 0 ? el("span", { class: "muted", text: "→" }) : null,
          tt >= 0 ? el("button", { class: "rp-tgt-b" + (tt === sel ? " me" : ""), title: tt === sel ? "Its target is you" : "Its target", onclick: () => select(tt) }, [nameOf(U[tt])]) : null]) : null,
        casts.length ? el("div", { class: "rp-casts" }, casts.slice(-6).reverse().map((i) => { const w = rp.whats[rp.uses.what[i]] || {};
          return el("span", { class: "rp-c" }, [skillPic(w.skill), el("span", { text: w.name || "?" }), el("span", { class: "muted", text: `${(t - rp.uses.t[i]).toFixed(1)}s ago` })]); })) : null);
    }

    function frame(now) {
      if (follow && sel >= 0) { const p = place(U[sel], t); if (p) { cx = p[0]; cy = p[1]; aim(); } }
      if (playing) {
        t = Math.min(secs, t + ((now - last) / 1000) * speed);
        if (t >= secs) setPlaying(false);
      }
      last = now;
      draw(); drawScrub(); readout();
      if (playing) raf = requestAnimationFrame(frame);
    }
    function setPlaying(on) {
      playing = on; playBtn.textContent = on ? "❚❚" : "▶"; playBtn.setAttribute("aria-label", on ? "Pause" : "Play");
      if (on) { if (t >= secs) t = 0; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
    }
    function seek(nt) { t = Math.max(0, Math.min(secs, nt)); if (!playing) frame(performance.now()); }
    playBtn.addEventListener("click", () => setPlaying(!playing));
    followBtn.addEventListener("click", () => { if (sel < 0) return; follow = !follow; followBtn.setAttribute("aria-pressed", String(follow)); followBtn.classList.toggle("on", follow); if (!playing) frame(performance.now()); });
    fitBtn.addEventListener("click", () => { home(); follow = false; followBtn.classList.remove("on"); followBtn.setAttribute("aria-pressed", "false"); aim(); if (!playing) frame(performance.now()); });
    const world = (ev) => { const r = canvas.getBoundingClientRect(); return [x0 + (ev.clientX - r.left - ox) / scale, y0 + (ev.clientY - r.top - oy) / scale]; };
    canvas.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const [wx, wy] = world(ev), r = canvas.getBoundingClientRect();
      zoom = Math.max(1, Math.min(8, zoom * (ev.deltaY < 0 ? 1.2 : 1 / 1.2)));
      if (!follow) { scale = base * zoom; cx = wx - (ev.clientX - r.left - Wc / 2) / scale; cy = wy - (ev.clientY - r.top - Hc / 2) / scale; }
      aim(); if (!playing) frame(performance.now());
    }, { passive: false });
    let pan = null;
    canvas.addEventListener("pointerdown", (ev) => { pan = { x: ev.clientX, y: ev.clientY, cx, cy, moved: false }; canvas.setPointerCapture(ev.pointerId); });
    canvas.addEventListener("pointermove", (ev) => {
      if (!pan) return;
      const dx = ev.clientX - pan.x, dy = ev.clientY - pan.y;
      if (!pan.moved && Math.hypot(dx, dy) < 4) return;
      pan.moved = true; follow = false; followBtn.classList.remove("on"); followBtn.setAttribute("aria-pressed", "false");
      cx = pan.cx - dx / scale; cy = pan.cy - dy / scale; aim(); if (!playing) frame(performance.now());
    });
    canvas.addEventListener("pointerup", (ev) => {
      const was = pan; pan = null;
      if (!was || was.moved) return;
      const r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let best = -1, bd = 22;  // the nearest one under the click
      U.forEach((u, k) => { if (u.kind > 2 || OURS.has(k)) return; const p = place(u, t); if (!p) return; const d = Math.hypot(sx(p[0]) - mx, sy(p[1]) - my); if (d < bd) { bd = d; best = k; } });
      if (best >= 0) select(best); else if (sel >= 0) select(sel);
    });
    for (const b of speeds.children) b.addEventListener("click", () => {
      speed = +b.dataset.s; for (const x of speeds.children) x.classList.toggle("on", x === b);
    });
    let drag = false;
    const toT = (ev) => { const r = scrub.getBoundingClientRect(); return ((ev.clientX - r.left) / r.width) * secs; };
    scrub.addEventListener("pointerdown", (ev) => { drag = true; scrub.setPointerCapture(ev.pointerId); seek(toT(ev)); });
    scrub.addEventListener("pointermove", (ev) => {
      if (drag) seek(toT(ev));
      const tt = toT(ev), near = (log.meter.casts || []).filter((c) => Math.abs(c.at - tt) < secs / 120);
      const dn = deaths.filter((d) => Math.abs(d.at - tt) < secs / 120);
      DM.showTip(ev, `<div class="tt">${mmss(tt)}</div>` + near.map((c) => `<div class="row">${c.big ? "◆ " : ""}${esc(c.name)}</div>`).join("")
        + dn.map((d) => `<div class="onyou">✕ ${esc(who(log, d.p).name)} died</div>`).join(""));
    });
    scrub.addEventListener("pointerup", () => { drag = false; });
    scrub.addEventListener("pointerleave", () => DM.hideTip());
    const onKey = (ev) => {
      if (ev.target.closest && ev.target.closest("input,select,textarea")) return;
      if (ev.code === "Space") { ev.preventDefault(); setPlaying(!playing); }
      else if (ev.code === "ArrowRight") seek(t + 5);
      else if (ev.code === "ArrowLeft") seek(t - 5);
      else if (ev.key === "Escape" && sel >= 0) select(sel);
      else if (/^[0-9]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) seek((secs * +ev.key) / 10);
      else if (ev.key === "+" || ev.key === "=" || ev.key === "-") {
        const bs2 = [...speeds.children], i = bs2.findIndex((x) => +x.dataset.s === speed), j = Math.max(0, Math.min(bs2.length - 1, i + (ev.key === "-" ? -1 : 1)));
        bs2[j].click();
      } else if (ev.key === "[" || ev.key === "]") {  // the previous / next death or big cast
        const ts = [...jumps.children].map((b) => +b.dataset.at).filter(isFinite);
        const nt = ev.key === "]" ? ts.find((x) => x > t + 0.5) : ts.filter((x) => x < t - 0.5).pop();
        if (nt != null) seek(nt);
      } else if (ev.key === "f" || ev.key === "F") {
        const box = canvas.closest(".rp");
        if (document.fullscreenElement) document.exitFullscreen(); else if (box && box.requestFullscreen) box.requestFullscreen().then(() => { fit(); frame(performance.now()); }, () => {});
      }
    };
    addEventListener("keydown", onKey);
    const onResize = () => { fit(); frame(performance.now()); };
    addEventListener("resize", onResize);
    DM.cleanup = () => {
      playing = false; cancelAnimationFrame(raf); themeObs.disconnect();
      removeEventListener("keydown", onKey); removeEventListener("resize", onResize);
    };
    fit(); home(); frame(performance.now());
    const want = new URLSearchParams((location.hash.split("?")[1] || "")).get("u");  // ?u=<player>: start following them
    if (want != null && want !== "") { const k = U.findIndex((u) => u.p === +want); if (k >= 0) select(k); }
    if (at != null && isFinite(+at)) seek(+at);  // #/log/<id>/replay/<secs>, from a log's events
    view.append(el("p", { class: "note", text: "Space plays and pauses, ← → skip 5 s, 1–9 jump to 10–90%, [ ] the previous or next jump, + − speed, F full screen, Esc lets go of the selected one. Area sizes aren't in the log; rings are an estimate." }));
  }

  // -- every event, from the replay (as Warcraft Logs' Events view) --------------------------
  const EV_TYPES = [
    { id: "done", label: "Damage done", tag: "Dmg" }, { id: "heal", label: "Healing", tag: "Heal" },
    { id: "taken", label: "Damage taken", tag: "Taken" }, { id: "cast", label: "Casts", tag: "Cast" },
    { id: "aura", label: "Buffs & debuffs", tag: "Aura" },
  ];
  const EV_PAGE = 250;

  // -- casts, buffs and debuffs (WCL's Casts / Buffs / Debuffs), from the replay ----------------
  // Follows the part of the fight picked on the graph. Loads the replay when it scrolls into view.
  function unitOf(log, rp, k) {
    const u = rp.units[k];
    if (!u) return el("span", { class: "muted", text: "Someone" });
    if ((u.kind === 0 || u.kind === 1) && u.p != null && log.players[u.p]) return whoEl(log, u.p);
    return el("span", { class: "who" }, [el("span", { class: "nm" + (u.kind === 2 ? " boss-nm" : ""), text: u.name || "Unknown" })]);
  }
  // ticks along [a, b]: one per time in ts
  function tickStrip(ts, a, b, cls = "") {
    const W = 300, H = 14, ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "strip " + cls); svg.setAttribute("preserveAspectRatio", "none");
    const bg = document.createElementNS(ns, "rect"); bg.setAttribute("width", W); bg.setAttribute("height", H); bg.setAttribute("class", "bg"); svg.append(bg);
    for (const t of ts) {
      const r = document.createElementNS(ns, "rect");
      if (Array.isArray(t)) { r.setAttribute("x", ((t[0] - a) / (b - a)) * W); r.setAttribute("width", Math.max(1.5, ((t[1] - t[0]) / (b - a)) * W)); }
      else { r.setAttribute("x", ((t - a) / (b - a)) * W - .75); r.setAttribute("width", 1.5); }
      r.setAttribute("y", 1); r.setAttribute("height", H - 2); r.setAttribute("class", "tk"); svg.append(r);
    }
    return svg;
  }
  // WCL's Timelines: lanes against time. The raid: a lane a player, their casts as icons; one player: a lane a skill, then
  // their buffs and debuffs as bars. The boss's casts on top, deaths as red lines. Scrolls sideways; zoom changes px a second.
  function timelineView(log, rp, a, b, src, id) {
    const U = rp.units, C = rp.uses, A = rp.auras || { from: [] };
    let pxs = 18;
    const wrap = el("div", { class: "tlv" }), tools = el("div", { class: "tlv-tools" }), scroller = el("div", { class: "tlv-scroll" });
    const zoom = (f) => { pxs = Math.max(4, Math.min(80, pxs * f)); draw(); };
    tools.append(el("span", { class: "muted", text: "Zoom" }), el("button", { class: "btn sm", text: "−", "aria-label": "Zoom out", onclick: () => zoom(1 / 1.5) }),
      el("button", { class: "btn sm", text: "+", "aria-label": "Zoom in", onclick: () => zoom(1.5) }), el("span", { class: "muted tlv-hint", text: "Ctrl + wheel zooms, Shift + wheel scrolls; click a mark to watch it in the replay" }));
    wrap.append(tools, scroller);
    const me = (p) => new Set(U.map((u, k) => (u.p === p && u.kind <= 1 ? k : -1)).filter((k) => k >= 0));
    function lanes() {
      const out = [];
      const boss = (log.meter.casts || []).filter((c) => c.at + (c.secs || 0) >= a && c.at <= b);
      out.push({ name: "Boss", cls: "boss", marks: boss.map((c) => ({ at: c.at, len: c.secs || 0, name: c.name, big: c.big })) });
      if (src == null) {
        for (const pl of log.players.map((_, k) => k)) {
          const ks = me(pl), marks = [];
          for (let i = 0; i < C.t.length; i++) if (C.t[i] >= a && C.t[i] <= b && ks.has(C.who[i])) { const w = rp.whats[C.what[i]] || {}; marks.push({ at: C.t[i], skill: w.skill, name: w.name }); }
          out.push({ name: who(log, pl).name, p: pl, marks });
        }
      } else {
        const ks = me(src), by = new Map();
        for (let i = 0; i < C.t.length; i++) if (C.t[i] >= a && C.t[i] <= b && ks.has(C.who[i])) {
          const w = rp.whats[C.what[i]] || {}, key = w.name || "?";
          (by.get(key) || by.set(key, { name: key, skill: w.skill, marks: [] }).get(key)).marks.push({ at: C.t[i], skill: w.skill, name: w.name });
        }
        out.push(...[...by.values()].sort((x, y) => y.marks.length - x.marks.length).map((l) => ({ name: l.name, skill: l.skill, marks: l.marks })));
        const au = new Map();
        for (let i = 0; i < A.from.length; i++) if (ks.has(A.on[i]) && A.to[i] >= a && A.from[i] <= b) {
          const w = rp.whats[A.what[i]] || {}, key = (A.bad[i] ? "1" : "0") + (w.name || "?");
          (au.get(key) || au.set(key, { name: w.name || "?", skill: w.skill, bad: A.bad[i], bars: [] }).get(key)).bars.push([Math.max(a, A.from[i]), Math.min(b, A.to[i])]);
        }
        out.push(...[...au.values()].sort((x, y) => x.bad - y.bad).map((l) => ({ name: l.name, skill: l.skill, aura: l.bad ? "bad" : "good", bars: l.bars })));
      }
      return out;
    }
    function draw() {
      const W = Math.max(600, (b - a) * pxs), L = lanes(), X = (t) => (t - a) * pxs;
      const ruler = el("div", { class: "tlv-ruler", style: `width:${W}px` });
      const step = pxs >= 40 ? 1 : pxs >= 14 ? 5 : pxs >= 6 ? 10 : 30;
      for (let t = Math.ceil(a / step) * step; t <= b; t += step) ruler.append(el("span", { class: t % (step * 2) === 0 ? "maj" : "", style: `left:${X(t)}px`, text: t % (step * 2) === 0 ? clock(t) : "" }));
      const names = el("div", { class: "tlv-names" }, [el("div", { class: "tlv-nm tlv-rh" }),
        ...L.map((l) => el("div", { class: "tlv-nm" + (l.cls ? ` ${l.cls}` : "") + (l.aura ? ` ${l.aura}` : ""), style: l.p != null ? ccStyle(CLASSES[who(log, l.p).cls]) || null : null, title: l.name },
          [l.skill != null ? skillPic(l.skill, false) : null, el("span", { text: l.name })]))]);
      const body = el("div", { class: "tlv-body", style: `width:${W}px` }, [ruler]);
      for (const d of log.deaths || []) if (d.at >= a && d.at <= b) body.append(el("span", { class: "tlv-death", style: `left:${X(d.at)}px`, title: `${who(log, d.p).name} died at ${clock(d.at)}` }));
      for (const l of L) {
        const lane = el("div", { class: "tlv-lane" + (l.cls ? ` ${l.cls}` : "") });
        if (l.bars) for (const [x0, x1] of l.bars) lane.append(el("span", { class: `tlv-bar ${l.aura}`, style: `left:${X(x0)}px;width:${Math.max(2, X(x1) - X(x0))}px`, title: `${l.name}: ${clock(x0)} – ${clock(x1)}` }));
        for (const m of l.marks || []) {
          const go = el("a", { class: "tlv-m" + (l.cls === "boss" ? (m.big ? " big" : "") + " cast" : ""), href: `#/log/${id}/replay/${Math.max(0, m.at - 2).toFixed(1)}${l.p != null ? `?u=${l.p}` : ""}`,
            style: `left:${X(m.at)}px${l.cls === "boss" ? `;width:${Math.max(6, m.len * pxs)}px` : ""}`, title: `${clock(m.at)} ${m.name || "?"}` },
            l.cls === "boss" ? [el("span", { text: m.name || "" })] : [skillPic(m.skill, false) || el("i", { text: (m.name || "?").slice(0, 2) })]);
          lane.append(go);
        }
        body.append(lane);
      }
      scroller.replaceChildren(el("div", { class: "tlv-grid" }, [names, el("div", { class: "tlv-track" }, [body])]));
    }
    scroller.addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8); } }, { passive: false });
    draw();
    return wrap;
  }
  // WCL's Interrupts: each cast the other side began (with a bar) by ability: went off, or stopped (kind 3: interrupted or
  // stunned). Who stopped it isn't in the capture; the last of the party to hit the caster before is given as a lead.
  function interruptsView(log, rp, a, b, id) {
    const M = rp.marks, U = rp.units, H = rp.hits, by = new Map();
    for (let i = 0; i < M.t.length; i++) {
      if ((M.kind[i] !== 1 && M.kind[i] !== 3) || !(M.secs[i] > .05) || M.t[i] < a || M.t[i] > b) continue;
      const caster = U[M.who[i]]; if (!caster || caster.kind === 0 || oursOf(rp).has(M.who[i])) continue;
      const name = (rp.whats[M.what[i]] || {}).name || "?", key = `${caster.name}|${name}`;
      const r = by.get(key) || by.set(key, { caster: caster.name, name, skill: (rp.whats[M.what[i]] || {}).skill, went: 0, stopped: [] }).get(key);
      if (M.kind[i] === 3) {
        const end = M.t[i] + M.secs[i];
        let lead = null;  // the last party hit on the caster in the cast, before it was cut
        for (let j = 0; j < H.t.length && H.t[j] <= end; j++) if (H.t[j] >= M.t[i] && H.kind[j] === 0 && H.to[j] === M.who[i] && U[H.who[j]] && U[H.who[j]].p != null) lead = { p: U[H.who[j]].p, what: (rp.whats[H.what[j]] || {}).name };
        r.stopped.push({ at: M.t[i], lead });
      } else r.went++;
    }
    const rows = [...by.values()].sort((x, y) => y.stopped.length - x.stopped.length || (y.went + y.stopped.length) - (x.went + x.stopped.length));
    const all = rows.reduce((s, r) => s + r.went + r.stopped.length, 0), cut = rows.reduce((s, r) => s + r.stopped.length, 0);
    if (!rows.length) return el("p", { class: "muted", text: "The other side began no casts with a cast bar in this part of the fight." });
    return el("div", {}, [
      el("div", { class: "int-sum" }, [el("span", { text: "Stopped " }), el("b", { text: `${cut} of ${all}` }), el("span", { class: "muted", text: ` (${all ? ((cut / all) * 100).toFixed(1) : 0}%)` })]),
      ...rows.map((r) => { const n = r.went + r.stopped.length;
        return el("div", { class: "int-r" }, [
          el("div", { class: "int-h" }, [skillPic(r.skill, false), el("b", { text: r.name }), el("span", { class: "muted", text: `by ${r.caster}` }), el("span", { class: "spacer" }),
            el("span", { class: r.stopped.length ? "int-ok" : "int-no", text: `Stopped: ${((r.stopped.length / n) * 100).toFixed(0)}% (${r.stopped.length})` }),
            el("span", { class: "muted", text: `Went off: ${r.went}` })]),
          el("div", { class: "int-bar" }, [el("span", { style: `width:${(r.stopped.length / n) * 100}%` })]),
          r.stopped.length ? el("div", { class: "int-list" }, r.stopped.map((x) => el("a", { href: `#/log/${id}/replay/${Math.max(0, x.at - 1).toFixed(1)}`, class: "int-x" }, [
            el("span", { class: "t", text: clock(x.at) }), x.lead ? el("span", {}, ["last hit before: ", whoEl(log, x.lead.p), x.lead.what ? ` (${x.lead.what})` : ""]) : el("span", { class: "muted", text: "no party hit on it first" })]))) : null]); }),
      el("p", { class: "note", text: "The capture sees that a cast was stopped (an interrupt or a stun) but not by whom: \"last hit before\" is who hit the caster last while it cast, a lead and not proof. Click one to watch it." })]);
  }
  // WCL's Resources (hit points): health lines from the replay; everyone, or one player bold with the boss's for context
  function healthView(log, rp, a, b, src, id, tip) {
    const U = rp.units, W = 1000, H = 260, L = 44, R = 12, T = 10, B = 24;
    const X = (t) => L + ((t - a) / Math.max(1, b - a)) * (W - L - R), Y = (v) => T + (1 - v / 1000) * (H - T - B);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "logsvg hp-svg", role: "img", "aria-label": "Health over the fight" });
    for (const v of [0, 250, 500, 750, 1000]) { svg.append(svgEl("line", { class: "hp-grid", x1: L, x2: W - R, y1: Y(v), y2: Y(v) }));
      const tx = svgEl("text", { class: "hp-ax", x: L - 6, y: Y(v) + 4, "text-anchor": "end" }); tx.textContent = `${v / 10}%`; svg.append(tx); }
    const step = b - a > 240 ? 60 : 30;
    for (let t = Math.ceil(a / step) * step; t <= b; t += step) { const tx = svgEl("text", { class: "hp-ax", x: X(t), y: H - 6, "text-anchor": "middle" }); tx.textContent = mmss(t); svg.append(tx); }
    const line = (u) => { let d = "", last = 1000; const hT = u.health.t, hv = u.health.v;
      d = `M${X(Math.max(a, u.from)).toFixed(1)} ${Y(hT.length && hT[0] <= a ? hv[0] : 1000).toFixed(1)}`;
      for (let i = 0; i < hT.length; i++) { if (hT[i] < a) { last = hv[i]; continue; } if (hT[i] > b) break; d += ` H${X(hT[i]).toFixed(1)} V${Y(hv[i]).toFixed(1)}`; last = hv[i]; }
      return d + ` H${X(Math.min(b, u.to)).toFixed(1)}`; };
    const ks = U.map((u, k) => k).filter((k) => U[k].kind === 0 || U[k].kind === 2);
    for (const k of ks) {
      const u = U[k], mine = src != null && u.p === src, isBoss = u.kind === 2;
      svg.append(svgEl("path", { class: "hp-ln" + (isBoss ? " boss" : "") + (src != null && !mine && !isBoss ? " dim" : "") + (mine ? " me" : ""), d: line(u),
        style: u.p != null ? ccStyle(CLASSES[who(log, u.p).cls]) || "" : "" }));
    }
    for (const d of log.deaths || []) if (d.at >= a && d.at <= b) svg.append(svgEl("line", { class: "hp-death", x1: X(d.at), x2: X(d.at), y1: T, y2: H - B }));
    const hit = svgEl("rect", { x: L, y: 0, width: W - L - R, height: H - B, fill: "transparent" }); svg.append(hit);
    const at = (u, t) => { let v = 1000; for (let i = 0; i < u.health.t.length && u.health.t[i] <= t; i++) v = u.health.v[i]; return t < u.from || t > u.to ? null : v; };
    hit.addEventListener("mousemove", (e) => { const r = svg.getBoundingClientRect(), t = a + ((((e.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (b - a);
      const list = ks.map((k) => [U[k], at(U[k], t)]).filter((x) => x[1] != null).sort((x, y) => x[1] - y[1]).slice(0, 9);
      tip.show(e, `<div class="tt">${mmss(t)}</div>` + list.map(([u, v]) => `<div class="row">${esc(u.p != null ? who(log, u.p).name : u.name || "?")} <b>${(v / 10).toFixed(0)}%</b></div>`).join("")); });
    hit.addEventListener("mouseleave", () => tip.hide());
    return el("div", {}, [el("div", { class: "logchart" }, [svg]), el("div", { class: "legend" }, [
      el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "━" }), "Boss"]), el("span", { class: "it" }, [el("span", { class: "sw", text: "━" }), "Players, in their class's colour"]),
      el("span", { class: "it" }, [el("span", { class: "sw lg-deadly", text: "┃" }), "A death"])])]);
  }
  function castsView(log, rp, a, b, open, toggle) {
    const C = rp.uses, by = new Map(), mins = Math.max(1 / 60, (b - a) / 60);
    for (let i = 0; i < C.t.length; i++) {
      const t = C.t[i];
      if (t < a || t >= b) continue;
      const u = rp.units[C.who[i]];
      if (!u || u.p == null || !log.players[u.p]) continue;
      const r = by.get(u.p) || by.set(u.p, { p: u.p, n: 0, skills: new Map() }).get(u.p);
      const w = rp.whats[C.what[i]] || {}, key = w.skill != null ? w.skill : -1 - C.what[i];
      const s = r.skills.get(key) || r.skills.set(key, { skill: w.skill, name: w.name, ts: [] }).get(key);
      r.n++; s.ts.push(t);
    }
    const rows = [...by.values()].sort((x, y) => y.n - x.n), max = rows.length ? rows[0].n : 1;
    const wrap = el("div", { class: "mt cst" }, [el("div", { class: "mt-row mt-head" }, [el("span", { class: "r" }), el("span", { text: "Player" }),
      el("span", { class: "n", text: "Casts" }), el("span"), el("span", { class: "n", text: "Per min" }), el("span", { class: "n", text: "Skills" })])]);
    if (!rows.length) wrap.append(el("p", { class: "muted", text: "No casts seen in this part of the fight." }));
    rows.forEach((r, i) => {
      wrap.append(el("button", { class: "mt-row" + (open === r.p ? " open" : ""), "aria-expanded": String(open === r.p), onclick: () => toggle(r.p) }, [
        el("span", { class: "r", text: String(i + 1) }), el("span", {}, [whoEl(log, r.p)]),
        el("span", { class: "n", text: num(r.n) }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (r.n / max) * 100)}%` })]),
        el("span", { class: "n b", text: (r.n / mins).toFixed(1) }), el("span", { class: "n", text: String(r.skills.size) })]));
      if (open === r.p) {
        const sk = [...r.skills.values()].sort((x, y) => y.ts.length - x.ts.length);
        wrap.append(el("div", { class: "pd" }, [el("div", { class: "sk-wrap" }, [el("table", { class: "sk cst-sk" }, [
          el("thead", {}, [el("tr", {}, ["Skill", "Casts", "Per min", "Every", "First", el("span", { text: "When" })].map((h, k) =>
            el("th", { class: k && k < 5 ? "n" : "" }, [h])))]),
          el("tbody", {}, sk.map((s) => {
            const gaps = s.ts.slice(1).map((t, k) => t - s.ts[k]), every = gaps.length ? gaps.reduce((x, y) => x + y, 0) / gaps.length : null;
            return el("tr", {}, [
              el("td", {}, [el("div", { class: "sk-nm" }, [skillPic(s.skill), el("span", { text: s.name || `Skill ${s.skill}` })])]),
              el("td", { class: "n", text: num(s.ts.length) }), el("td", { class: "n", text: (s.ts.length / mins).toFixed(1) }),
              el("td", { class: "n", text: every != null ? `${every.toFixed(1)} s` : "—" }), el("td", { class: "n", text: clock(s.ts[0]) }),
              el("td", { class: "strip-td" }, [tickStrip(s.ts, a, b)])]);
          }))])])]));
      }
    });
    wrap.append(el("p", { class: "note", text: "Casts the uploader's DisMeter saw (skills used), per minute of the part shown. "
      + "Click a player for each skill: how often, the average time between casts, and when." }));
    return wrap;
  }
  // aura time on each unit, overlapping applications merged, clipped to [a, b]
  // WCL's buff/debuff source and target filters: who put it up, and who it was on (kept while you browse the tabs)
  const auraF = { by: -1, on: -1 };
  function auraView(log, rp, a, b, bad, open, toggle) {
    const box = el("div", {}), A = rp.auras;
    const nm = (k) => { const u = rp.units[k]; return u ? (u.p != null && log.players[u.p] ? who(log, u.p).name : u.name || "?") : "?"; };
    const ks = (arr) => [...new Set(arr.filter((_, i) => !!A.bad[i] === bad))].filter((k) => rp.units[k]).sort((x, y) => (rp.units[x].kind - rp.units[y].kind) || nm(x).localeCompare(nm(y)));
    const pick = (label, list, f) => { const s = el("select", { "aria-label": label }, [el("option", { value: "-1", text: label === "Cast by" ? "Cast by anyone" : "On anyone" }),
      ...list.map((k) => el("option", { value: String(k), text: nm(k), selected: auraF[f] === k ? "" : null }))]);
      s.addEventListener("change", () => { auraF[f] = +s.value; draw(); }); return s; };
    const bar = el("div", { class: "au-f" }, [pick("Cast by", ks(A.by), "by"), pick("On", ks(A.on), "on")]);
    const body = el("div");
    const draw = () => body.replaceChildren(auraTable(log, rp, a, b, bad, open, toggle, auraF));
    draw();
    box.append(bar, body);
    return box;
  }
  function auraTable(log, rp, a, b, bad, open, toggle, flt) {
    const A = rp.auras, by = new Map(), span = b - a || 1;
    for (let i = 0; i < A.from.length; i++) {
      if (!!A.bad[i] !== bad) continue;
      if ((flt.by >= 0 && A.by[i] !== flt.by) || (flt.on >= 0 && A.on[i] !== flt.on)) continue;
      const f = Math.max(a, A.from[i]), t = Math.min(b, A.to[i]);
      if (t <= f) continue;
      const w = rp.whats[A.what[i]] || {}, key = w.skill != null ? `${w.skill}` : `w${A.what[i]}`;
      const g = by.get(key) || by.set(key, { key, skill: w.skill, name: w.name, on: new Map(), by: new Set(), n: 0 }).get(key);
      const on = g.on.get(A.on[i]) || g.on.set(A.on[i], []).get(A.on[i]);
      on.push([f, t]); g.by.add(A.by[i]); g.n++;
    }
    const merged = (xs) => { const s = xs.slice().sort((x, y) => x[0] - y[0]), out = []; for (const x of s) { const l = out[out.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push([...x]); } return out; };
    const rows = [...by.values()].map((g) => {
      const on = [...g.on.entries()].map(([k, xs]) => { const m = merged(xs); return { k, spans: m, secs: m.reduce((s, x) => s + x[1] - x[0], 0) }; })
        .sort((x, y) => y.secs - x.secs);
      return Object.assign(g, { list: on, up: on.reduce((s, x) => s + x.secs, 0) / on.length / span });
    }).sort((x, y) => y.up * y.list.length - x.up * x.list.length);
    const wrap = el("div", { class: "mt au-t" }, [el("div", { class: "mt-row mt-head" }, [el("span", { class: "r" }), el("span", { text: bad ? "Debuff" : "Buff" }),
      el("span", { class: "n", text: "Uptime", title: "Average over those who had it" }), el("span"),
      el("span", { class: "n", text: "On", title: "How many had it" }), el("span", { class: "n", text: "Applied" })])]);
    if (!rows.length) wrap.append(el("p", { class: "muted", text: bad ? "No debuffs seen in this part of the fight." : "No buffs seen in this part of the fight." }));
    rows.forEach((g, i) => {
      wrap.append(el("button", { class: "mt-row" + (open === g.key ? " open" : ""), "aria-expanded": String(open === g.key), onclick: () => toggle(g.key) }, [
        el("span", { class: "r", text: String(i + 1) }),
        el("span", { class: "sk-nm" }, [skillPic(g.skill), el("span", { text: g.name || "Effect" })]),
        el("span", { class: "n b", text: `${(g.up * 100).toFixed(1)}%` }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill" + (bad ? " bad" : ""), style: `width:${Math.max(2, g.up * 100)}%` })]),
        el("span", { class: "n", text: String(g.list.length) }), el("span", { class: "n", text: num(g.n) })]));
      if (open === g.key) wrap.append(el("div", { class: "pd" }, [
        el("h4", { text: `Who had it · from ${[...g.by].map((k) => { const u = rp.units[k]; return u ? (u.p != null && log.players[u.p] ? who(log, u.p).name : u.name || "?") : "?"; }).join(", ")}` }),
        el("div", { class: "au-on" }, g.list.map((x) => el("div", { class: "au-row" }, [unitOf(log, rp, x.k),
          el("span", { class: "strip-td" }, [tickStrip(x.spans, a, b, bad ? "bad" : "")]),
          el("span", { class: "n", text: pct(x.secs, span) })])))]));
    });
    wrap.append(el("p", { class: "note", text: `Uptime: the share of the part shown each one had it, averaged over those who had it. ${bad
      ? "Debuffs: harmful effects, on the boss or on the group." : "Buffs: helpful effects on the group."}` }));
    return wrap;
  }

  // WCL's filter expressions, for the event list: a small language read here (never eval'd).
  //   fields: type (done heal taken cast buff debuff), source, target, ability (text); amount, time, secs (numbers); crit
  //   compare with = != > >= < <= and ~ (contains, text); join with and, or, not and ( ); numbers take k and m: 200k
  function parseExpr(src) {
    const toks = [], re = /\s*(?:(\d+(?:\.\d+)?)([km]?)\b|"([^"]*)"|'([^']*)'|(>=|<=|!=|=|>|<|~|\(|\))|([A-Za-z_][\w.]*))/gy;
    let m, at = 0;
    while (at < src.length) {
      re.lastIndex = at;
      if (!(m = re.exec(src))) { if (!src.slice(at).trim()) break; throw new Error(`can't read "${src.slice(at).trim().slice(0, 12)}"`); }
      at = re.lastIndex;
      if (m[1] != null) toks.push({ k: "num", v: +m[1] * (m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1) });
      else if (m[3] != null || m[4] != null) toks.push({ k: "str", v: (m[3] ?? m[4]).toLocaleLowerCase() });
      else if (m[5]) toks.push({ k: "op", v: m[5] });
      else toks.push({ k: "id", v: m[6].toLocaleLowerCase() });
    }
    let i = 0;
    const peek = () => toks[i], take = () => toks[i++];
    const FIELDS = { type: "s", source: "s", target: "s", ability: "s", amount: "n", time: "n", secs: "n", crit: "b" };
    function or() { let a = and(); while (peek() && peek().k === "id" && peek().v === "or") { take(); const b = and(), x = a; a = (e) => x(e) || b(e); } return a; }
    function and() { let a = not(); while (peek() && peek().k === "id" && peek().v === "and") { take(); const b = not(), x = a; a = (e) => x(e) && b(e); } return a; }
    function not() { if (peek() && peek().k === "id" && peek().v === "not") { take(); const a = not(); return (e) => !a(e); } return atom(); }
    function atom() {
      const t = take();
      if (!t) throw new Error("it ends too soon");
      if (t.k === "op" && t.v === "(") { const a = or(); const c = take(); if (!c || c.v !== ")") throw new Error("a ( is never closed"); return a; }
      if (t.k !== "id" || !FIELDS[t.v]) throw new Error(`no field "${t.v}": use ${Object.keys(FIELDS).join(", ")}`);
      const f = t.v, kind = FIELDS[f];
      const op = peek() && peek().k === "op" && peek().v !== "(" && peek().v !== ")" ? take().v : null;
      if (!op) { if (kind !== "b") throw new Error(`${f} needs a comparison`); return (e) => !!e[f]; }
      const val = take();
      if (!val || (val.k !== "num" && val.k !== "str" && val.k !== "id")) throw new Error(`${f} ${op} what?`);
      if (kind === "n") {
        if (val.k !== "num") throw new Error(`${f} is a number`);
        const v = val.v;
        return { "=": (e) => e[f] === v, "!=": (e) => e[f] !== v, ">": (e) => e[f] > v, ">=": (e) => e[f] >= v, "<": (e) => e[f] < v, "<=": (e) => e[f] <= v }[op]
          || (() => { throw new Error(`${f} can't use ${op}`); })();
      }
      const v = String(val.v).toLocaleLowerCase();
      if (kind === "b") { const b = v === "true" || v === "yes" || v === "1"; if (op === "=") return (e) => !!e[f] === b; if (op === "!=") return (e) => !!e[f] !== b; throw new Error(`crit takes = or !=`); }
      if (op === "=") return (e) => (e[f] || "") === v;
      if (op === "!=") return (e) => (e[f] || "") !== v;
      if (op === "~") return (e) => (e[f] || "").includes(v);
      throw new Error(`${f} is text: use =, != or ~`);
    }
    const fn = or();
    if (i < toks.length) throw new Error(`didn't expect "${toks[i].v}"`);
    return fn;
  }

  function eventsView(log, id, rp, opt = {}) {
    const U = rp.units;
    const unitName = (k) => {
      const u = U[k];
      if (!u) return "";
      if (oursOf(rp).has(k)) return summonName(log, rp, k);
      if (u.kind === 0 || u.kind === 1) return u.p != null ? who(log, u.p).name : "Player";
      return u.name || "?";
    };
    const whatName = (w) => (rp.whats[w] && rp.whats[w].name) || "?";
    const unitStyle = (k) => { const u = U[k]; return u && u.p != null ? ccStyle(CLASSES[who(log, u.p).cls]) || null : null; };
    const evClock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
    const ev = [];
    const H = rp.hits;
    for (let i = 0; i < H.t.length; i++) ev.push({ t: H.t[i], type: ["done", "heal", "taken"][H.kind[i]] || "done",
      src: H.who[i], dst: H.to[i], what: H.what[i], amount: H.amount[i], crit: H.crit[i], n: H.n[i] });
    const C = rp.uses || { t: [] };
    for (let i = 0; i < C.t.length; i++) ev.push({ t: C.t[i], type: "cast", src: C.who[i], dst: NOBODY, what: C.what[i] });
    const Au = rp.auras || { from: [] };
    for (let i = 0; i < Au.from.length; i++) ev.push({ t: Au.from[i], type: "aura", src: Au.by[i], dst: Au.on[i], what: Au.what[i],
      secs: Au.to[i] - Au.from[i], bad: Au.bad[i] });
    ev.sort((a, b) => a.t - b.t);

    for (const e of ev) {  // what an expression reads
      e.type2 = e.type === "aura" ? (e.bad ? "debuff" : "buff") : e.type;
      e.x = { type: e.type2, source: e.src !== NOBODY ? unitName(e.src).toLocaleLowerCase() : "", target: e.dst !== NOBODY ? unitName(e.dst).toLocaleLowerCase() : "",
        ability: whatName(e.what).toLocaleLowerCase(), amount: e.amount || 0, time: e.t, secs: e.secs || 0, crit: !!e.crit };
    }
    const on = new Set(["done", "heal", "taken", "cast", "aura"]);
    let whoF = opt.src != null ? U.findIndex((u) => u.p === opt.src) : -1, text = "", shown = EV_PAGE, expr = null;
    const ta = opt.a != null ? opt.a : -Infinity, tb = opt.b != null ? opt.b : Infinity;
    const chips = el("div", { class: "ev-chips" }, EV_TYPES.map((x) => {
      const b = el("button", { class: "evc on", "aria-pressed": "true", text: x.label });
      b.addEventListener("click", () => {
        if (on.has(x.id)) on.delete(x.id); else on.add(x.id);
        b.classList.toggle("on", on.has(x.id)); b.setAttribute("aria-pressed", String(on.has(x.id)));
        page = 0; shown = EV_PAGE; draw();
      });
      return b;
    }));
    const order = U.map((u, k) => k).filter((k) => ev.some((e) => e.src === k || e.dst === k))
      .sort((a, b) => (U[a].kind - U[b].kind) || unitName(a).localeCompare(unitName(b)));
    const sel = el("select", { "aria-label": "Who" }, [el("option", { value: "-1", text: "Everyone" }),
      ...order.map((k) => el("option", { value: String(k), text: unitName(k), selected: k === whoF ? "" : null }))]);
    sel.addEventListener("change", () => { whoF = +sel.value; page = 0; shown = EV_PAGE; draw(); });
    const find = el("input", { type: "search", placeholder: "Ability", "aria-label": "Ability", autocomplete: "off" });
    let timer = 0;
    find.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => {
      text = find.value.trim().toLocaleLowerCase(); page = 0; shown = EV_PAGE; draw(); }, 150); });
    const count = el("span", { class: "muted ev-count" });
    const exIn = el("input", { type: "search", class: "ev-expr", spellcheck: "false", autocomplete: "off", "aria-label": "Filter expression",
      placeholder: 'Filter expression, e.g.  type = "done" and ability ~ "strike" and amount > 200k and crit' });
    const exMsg = el("span", { class: "ev-exmsg", role: "status" });
    let exT = 0;
    exIn.addEventListener("input", () => { clearTimeout(exT); exT = setTimeout(() => {
      const src = exIn.value.trim();
      try { const f = src ? parseExpr(src) : null; expr = f ? (e) => f(e.x) : null; exMsg.textContent = ""; exIn.classList.remove("bad"); }
      catch (err) { expr = null; exMsg.textContent = `Not read: ${err.message}`; exIn.classList.add("bad"); }
      page = 0; shown = EV_PAGE; draw(); }, 200); });
    const exHelp = el("details", { class: "ev-help" }, [el("summary", { text: "How to write one" }),
      el("p", { text: "Fields: type (done, heal, taken, cast, buff, debuff), source, target, ability: text; amount, time (seconds into the fight), "
        + "secs (how long a buff lasted): numbers; crit. Compare with = != > >= < <=, and ~ for \"contains\". Join with and, or, not and brackets. "
        + "Numbers take k and m (200k). Text is in quotes and any case." }),
      el("p", {}, ["Examples: ", el("code", { text: 'type = "taken" and amount > 50k' }), " · ", el("code", { text: 'source = "Kaelith" and (crit or amount >= 1m)' }),
        " · ", el("code", { text: 'type = "debuff" and target ~ "kryos"' })])]);
    const sum = el("span", { class: "muted ev-sum" });
    const list = el("div", { class: "ev-list", role: "table", "aria-label": "Events" });
    const more = el("button", { class: "btn ev-more" });
    more.addEventListener("click", () => { shown += EV_PAGE; draw(); });
    let page = 0, lastHit = [];
    const pager = el("div", { class: "ev-pager" });
    const csvB = el("button", { class: "btn sm", text: "CSV", title: "Download the filtered events", onclick: () => csv(`dismeter-${id}-events.csv`,
      [["time", "type", "source", "ability", "target", "amount", "crit", "hits", "secs"], ...lastHit.map((e) => [e.t.toFixed(2), e.type2,
        e.src !== NOBODY ? unitName(e.src) : "", whatName(e.what), e.dst !== NOBODY ? unitName(e.dst) : "", e.amount ?? "", e.crit ? 1 : "", e.n ?? "", e.secs != null ? e.secs.toFixed(1) : ""])]) });

    function row(e) {
      const tag = EV_TYPES.find((x) => x.id === e.type).tag;
      let amt = "";
      if (e.type === "done" || e.type === "taken") amt = `${num(e.amount)}${e.crit ? "*" : ""}${e.n > 1 ? ` (×${e.n})` : ""}`;
      else if (e.type === "heal") amt = `+${num(e.amount)}${e.crit ? "*" : ""}${e.n > 1 ? ` (×${e.n})` : ""}`;
      else if (e.type === "aura") amt = `${e.secs.toFixed(1)}s`;
      const dst = e.dst !== NOBODY ? unitName(e.dst) : "";
      return el("div", { class: `ev ev-${e.type}`, role: "row" }, [
        el("a", { class: "t", href: `#/log/${id}/replay/${e.t.toFixed(1)}${e.src !== NOBODY && U[e.src] && U[e.src].p != null ? `?u=${U[e.src].p}` : ""}`, title: "Watch from here", text: evClock(e.t) }),
        el("span", { class: "tag" + (e.type === "aura" && e.bad ? " bad" : ""), text: e.type === "aura" ? (e.bad ? "Debuff" : "Buff") : tag }),
        el("span", { class: "src" + (unitStyle(e.src) ? " pc" : ""), style: unitStyle(e.src), text: e.src !== NOBODY ? unitName(e.src) : "—" }),
        el("span", { class: "what" }, [rp.whats[e.what] ? skillPic(rp.whats[e.what].skill) : null, el("span", { text: whatName(e.what) })]),
        el("span", { class: "dst" + (unitStyle(e.dst) ? " pc" : ""), style: unitStyle(e.dst), text: dst ? `→ ${dst}` : "" }),
        el("span", { class: "amt" + (e.crit ? " crit" : ""), title: e.crit ? "* a critical hit" : null, text: amt }),
      ]);
    }
    function draw() {
      const hit = ev.filter((e) => e.t >= ta && e.t <= tb && on.has(e.type) && (whoF < 0 || e.src === whoF || e.dst === whoF)
        && (!text || e.x.ability.includes(text)) && (!expr || expr(e)));
      count.textContent = `${num(hit.length)} of ${num(ev.length)} events`;
      const amt = (k) => hit.reduce((t, e) => t + (e.type === k ? e.amount : 0), 0);
      const d = amt("done"), h = amt("heal"), tk = amt("taken");
      sum.textContent = [d ? `${num(d)} damage` : "", h ? `${num(h)} healing` : "", tk ? `${num(tk)} taken` : ""].filter(Boolean).join(" · ");
      lastHit = hit;
      // pages of EV_PAGE; "Show more" grows the page you're on, as before
      const pages = Math.max(1, Math.ceil(hit.length / EV_PAGE));
      if (shown === EV_PAGE && page >= pages) page = pages - 1;
      const from = page * EV_PAGE, to = Math.min(hit.length, from + shown);
      list.replaceChildren(...hit.slice(from, to).map(row));
      if (!hit.length) list.append(el("p", { class: "muted", style: "padding:10px 0", text: "No events match." }));
      more.hidden = to >= hit.length || (pages > 1 && to >= Math.min(hit.length, (page + 1) * EV_PAGE));
      more.textContent = `Show ${num(Math.min(EV_PAGE, hit.length - to))} more`;
      const go = (n) => { page = Math.max(0, Math.min(pages - 1, n)); shown = EV_PAGE; draw(); list.scrollIntoView({ block: "nearest" }); };
      pager.replaceChildren(...(pages > 1 ? [
        el("button", { class: "btn sm", text: "‹ Prev", disabled: page === 0 ? "" : null, onclick: () => go(page - 1) }),
        el("span", { class: "muted", text: `Page ${page + 1} of ${pages} · ${num(from + 1)}–${num(Math.min(hit.length, from + EV_PAGE))}` }),
        el("button", { class: "btn sm", text: "Next ›", disabled: page >= pages - 1 ? "" : null, onclick: () => go(page + 1) })] : []));
    }
    draw();
    const auras = auraTimeline(log, id, rp, unitName, whatName);
    return el("div", {}, [
      auras ? el("h4", { class: "ev-h", text: "Buffs & debuffs" }) : null, auras,
      el("h4", { class: "ev-h", text: "Event list" }),
      el("div", { class: "ev-filters" }, [chips, el("div", { class: "ev-pick" }, [sel, find, count])]),
      el("div", { class: "ev-exrow" }, [exIn, exMsg, exHelp, sum, csvB]), pager, list, more,
    ].filter(Boolean));
  }

  // One row per aura on someone: a bar for each time it was up, buffs in the accent, debuffs in red
  // (and labelled so). Players' rows first; the busiest auras first, the rest behind "Show all".
  const AURA_ROWS = 16;
  function auraTimeline(log, id, rp, unitName, whatName) {
    const Au = rp.auras;
    if (!Au || !Au.from.length) return null;
    const secs = rp.secs || log.secs || 1;
    const rows = new Map();
    for (let i = 0; i < Au.from.length; i++) {
      const key = `${Au.on[i]}/${Au.what[i]}`;
      if (!rows.has(key)) rows.set(key, { on: Au.on[i], what: Au.what[i], bad: Au.bad[i], spans: [], up: 0 });
      const r = rows.get(key), a = Math.max(0, Au.from[i]), b = Math.min(secs, Au.to[i]);
      r.spans.push([a, b, Au.by[i]]); r.up += Math.max(0, b - a);
    }
    const isPlayer = (k) => rp.units[k] && (rp.units[k].kind === 0 || rp.units[k].kind === 1);
    const all = [...rows.values()].sort((a, b) => (isPlayer(b.on) - isPlayer(a.on))
      || unitName(a.on).localeCompare(unitName(b.on)) || (b.bad - a.bad) || (b.up - a.up));
    const box = el("div", { class: "au-wrap" });
    const legend = el("div", { class: "legend au-legend" }, [
      el("span", { class: "it" }, [el("span", { class: "sw au-sw" }), "Buff"]),
      el("span", { class: "it" }, [el("span", { class: "sw au-sw bad" }), "Debuff"]),
      el("span", { class: "it muted", text: "Click a bar to watch from there" }),
    ]);
    let showAll = false;
    const toggle = el("button", { class: "btn ev-more" });
    toggle.addEventListener("click", () => { showAll = !showAll; draw(); });
    function draw() {
      const capped = all.length > AURA_ROWS + 4;  // a few over: just show them
      const list = showAll || !capped ? all : all.slice(0, AURA_ROWS);
      const W = 900, RH = 18, padL = 230, padR = 46, padT = 2, axis = 18;
      const H = padT + list.length * RH + axis;
      const X = (t) => padL + (t / secs) * (W - padL - padR);
      const svg = svgEl("svg", { class: "tl au", viewBox: `0 0 ${W} ${H}`, role: "img",
        "aria-label": "When each buff and debuff was up, by who it was on" });
      list.forEach((r, i) => {
        const y = padT + i * RH;
        if (i % 2 === 0) svg.append(svgEl("rect", { class: "tl-band", x: 0, y, width: W, height: RH }));
        const lab = `${unitName(r.on)} · ${whatName(r.what)}${r.bad ? " (debuff)" : ""}`;
        const t = svgEl("text", { class: "tl-nm", x: padL - 8, y: y + RH / 2 + 4, "text-anchor": "end" });
        t.textContent = lab.length > 36 ? lab.slice(0, 35) + "…" : lab;
        const tt = svgEl("title"); tt.textContent = lab; t.append(tt);
        svg.append(t);
        for (const [a, b, by] of r.spans) {
          const bar = svgEl("rect", { class: "au-bar" + (r.bad ? " bad" : ""), x: X(a), y: y + 4,
            width: Math.max(2, X(b) - X(a) - 1), height: RH - 8, rx: 2 });
          bar.addEventListener("mousemove", (ev) => shell.showTip(ev, `<div class="tt">${esc(whatName(r.what))}${r.bad ? " · debuff" : ""}</div>`
            + `<div class="row">on <b>${esc(unitName(r.on))}</b>${by !== NOBODY ? ` from ${esc(unitName(by))}` : ""}</div>`
            + `<div class="row">${mmss(a)} – ${mmss(b)} (${(b - a).toFixed(1)}s)</div>`));
          bar.addEventListener("mouseleave", () => shell.hideTip());
          bar.addEventListener("click", () => { location.hash = `#/log/${id}/replay/${a.toFixed(1)}`; });
          svg.append(bar);
        }
        const pc = svgEl("text", { class: "tl-ax", x: W - 4, y: y + RH / 2 + 4, "text-anchor": "end" });
        pc.textContent = `${Math.round((r.up / secs) * 100)}%`;
        svg.append(pc);
      });
      const y2 = padT + list.length * RH;
      for (let m = 0; m <= secs; m += secs > 240 ? 60 : 30) {
        const t = svgEl("text", { class: "tl-ax", x: X(m), y: H - 5, "text-anchor": m ? "middle" : "start" });
        t.textContent = mmss(m);
        svg.prepend(svgEl("line", { class: "tl-grid", x1: X(m), x2: X(m), y1: padT, y2 }));
        svg.append(t);
      }
      box.replaceChildren(el("div", { class: "tl-wrap" }, [svg]));
      toggle.hidden = !capped;
      toggle.textContent = showAll ? "Show fewer" : `Show all ${all.length}`;
    }
    draw();
    return el("div", {}, [legend, box, toggle]);
  }

  // -- a character's page ------------------------------------------------------------------
  const charHref = (server, name) => `#/character/${server}/${encodeURIComponent(name)}`;

  async function viewCharacter(server, rawName, DM) {
    const { view } = DM;
    const name = decodeURIComponent(rawName || "");
    if (!/^[0-9]{1,5}$/.test(server || "") || !name) throw new Error("not a character");
    let c;
    try {
      c = await apiJSON(`v1/characters/${server}/${encodeURIComponent(name)}.json`);
    } catch (e) {
      view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/rankings", text: "Rankings" })]),
        el("h1", { text: name }),
        el("p", { class: "lead", text: "Nothing public for this character: no ranked runs or logs under this name, or its "
          + "owner took the name off. Its runs still count, without the name (\u201cAnonymous\u201d in the rankings)." }));
      return;
    }
    const kills = c.bosses.reduce((s, b) => s + b.kills, 0);
    const ranked = c.ranked || [];
    const best = c.bosses.filter((b) => b.best).sort((a, b) => b.best.dps - a.best.dps)[0];
    view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/rankings", text: "Rankings" }),
      document.createTextNode(" › "), el("span", { text: c.name })]));
    const srv = document.createTextNode(` ${c.class || "Unknown class"} · ${srvLabel(c.server, true)}`);
    const perf = el("div", { class: "ch-perf" });  // what DisMeter saw of them: under "Raids & logs" once the profile (profile.js) is up
    const head = el("div", { class: "boss-head" }, [el("div", {}, [
      el("h1", { class: "ch-name", text: c.name, style: ccStyle(c.class) || null }),
      el("div", { class: "where" }, [classBadge(CLASSES[c.cls], ABBR[c.cls], "big"), srv,
        ...(c.legion ? [document.createTextNode(" · "), el("a", { href: legionHref(c.server, c.legion), text: `⚑ ${c.legion}` })] : [])]),
    ]), el("span", { class: "spacer" }), followBtn(c.server, c.name, c.class)]);
    view.append(head, perf);
    perf.append(el("div", { class: "tiles" }, [
      DM.tile("Ranked runs", String(ranked.reduce((n, r) => n + r.runs, 0))),
      DM.tile("Logs", String(c.pulls)), DM.tile("Logged kills", String(kills)),
      DM.tile("Best DPS", short(Math.max(0, ...ranked.map((r) => r.best.dps), ...(best ? [best.best.dps] : [])))),
    ]));
    const stars = ranked.length ? await getJSON("allstars.json.gz").catch(() => null) : null;
    if (stars) {  // their place among the class's all stars, when they're in its top
      const list = (stars.classes || {})[c.class] || [], at = list.findIndex((r) => r.name === c.name && r.server === c.server);
      if (at >= 0) perf.querySelector(".tiles").append(DM.tile("All stars", list[at].points.toFixed(1), `#${at + 1} ${c.class}`));
    }

    const docs = await Promise.all(ranked.map((r) => loadRanks(r.npc)));  // for each best run's parse
    // WCL's two headline numbers: the average of their best parse on each boss, and of their median parse there
    // (the median over the kills in their logs, as their class, on that boss)
    const bestP = ranked.map((r, i) => parseOf(docs[i], r.best.class, r.best.dps));
    const medP = ranked.map((r, i) => {
      const ps = c.logs.filter((l) => l.boss.npc === r.npc && l.result === "kill" && l.dps > 0)
        .map((l) => parseOf(docs[i], l.class || r.best.class, l.dps)).filter((x) => x != null).sort((a, b) => a - b);
      return ps.length ? ps[Math.floor((ps.length - 1) / 2)] : null;
    });
    const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const bpa = avg(bestP), mpa = avg(medP);
    if (bpa != null) {
      const big = (v, k, sub) => el("div", { class: "perf" }, [el("span", { class: `perf-v parse pz-${pzTier(Math.floor(v))}` }, [el("b", { text: v.toFixed(1) })]),
        el("span", { class: "perf-k", text: k }), el("span", { class: "perf-s", text: sub })]);
      perf.append(el("div", { class: "perfs" }, [
        big(bpa, "Best performance average", `their best parse on each of ${bestP.filter((x) => x != null).length} ranked bosses`),
        mpa != null ? big(mpa, "Median performance average", "their median parse over their logged kills of each boss") : null,
        el("div", { class: "perf-legend" }, [pzLegend()]),
        window.DMShare ? DMShare.button(() => ({ file: `dismeter-${slugOf(c.name)}`, card: { kind: "profile", name: c.name, cls: c.class || CLASSES[c.cls],
          server: typeof srvLabel === "function" ? srvLabel(c.server, true) : "", legion: c.legion, cp: (ranked[0] && ranked[0].best.cp) || null, bpa, mpa,
          bosses: ranked.map((r, i) => ({ npc: r.npc, name: r.name, parse: bestP[i], dps: r.best.dps })).sort((a, b) => (b.parse ?? -1) - (a.parse ?? -1)),
          link: shareLink("char", c.server, c.name) } })) : null]));
    }
    if (ranked.length) perf.append(el("div", { class: "panel", style: "margin-bottom:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Ranked runs" }), el("span", { class: "sub", text: "kills sent for the rankings, best of each boss" })]),
      el("div", { class: "bd" }, [el("div", { class: "cr cb-head" }, [
        el("span", { text: "Boss" }), el("span", { text: "As" }), el("span", { class: "n", text: "Runs" }),
        el("span", { class: "n", text: "Best DPS" }), el("span", { class: "n", text: "Best" }), el("span", { class: "n", text: "Median" }), el("span", { class: "n", text: "Fastest" }),
      ]), ...ranked.map((r, i) => el("div", { class: "cr" }, [
        el("a", { class: "cr-boss", href: `#/boss/${r.npc}` }, [bossPic(r.npc, "cr-pic"), el("span", { text: r.name }),
          (r.where || "").includes(",") ? el("span", { class: "tier", text: ` · ${r.where.split(",").slice(1).join(",").trim()}` }) : null]),
        el("span", { class: "m", text: `${r.best.class} · ${num(r.best.cp)} CP` }),
        el("span", { class: "n", text: String(r.runs) }),
        r.best.log ? el("a", { class: "n b", href: `#/log/${r.best.log}`, title: "Open its log", text: num(r.best.dps) })
          : el("span", { class: "n b", text: num(r.best.dps) }),
        el("span", { class: "n" }, [parseEl(bestP[i], "Best run")]),
        el("span", { class: "n" }, [parseEl(medP[i], "Median of their logged kills")]),
        r.fastest.log ? el("a", { class: "n", href: `#/log/${r.fastest.log}`, text: mmss(r.fastest.secs) })
          : el("span", { class: "n", text: mmss(r.fastest.secs) }),
      ]))]),
    ]));

    // the armory from NCSoft's character page (armory.js) when the server has it; until then, and without it, the gear their latest log saw
    let fromLog = null, profiled = false;
    if (window.DMProfile && c.server != null && c.name) DMProfile.render(c.server, c.name, DM, { head, perf, c, legionHref,
      bpa, pz: bpa != null ? pzTier(Math.floor(bpa)) : null }).then((ok) => { profiled = ok; if (ok && fromLog) fromLog.remove(); });
    if (c.gear && (c.gear.worn || []).length && !profiled) {  // the armory, as Notmeter's character pages: their gear in their latest log
      const g = c.gear, lv = skillLevels(g.skillLevels);
      perf.append(fromLog = el("div", { class: "panel", style: "margin-bottom:18px" }, [
        el("div", { class: "hd" }, [el("span", { text: "Armory" }),
          el("a", { class: "sub", href: `#/log/${g.log}`, text: `as their latest log saw it${g.start ? ` · ${new Date(g.start * 1000).toLocaleDateString()}` : ""} ›` })]),
        el("div", { class: "bd" }, [
          el("div", { class: "ar-stats" }, [["Level", g.level], ["Gear score", g.gear], ["Combat power", g.power]].filter(([, v]) => v)
            .map(([k, v]) => el("span", {}, [el("span", { class: "muted", text: k }), el("b", { text: num(v) })]))),
          el("div", { class: "ar-grid" }, [gearGrid(g.worn), lv ? el("div", {}, [el("h4", { text: "Skill levels" }), lv]) : null])])]));
    }
    if (c.bosses.length) perf.append(el("div", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Logged bosses" }), el("span", { class: "sub", text: "best kill of each, in uploaded logs" })]),
      el("div", { class: "bd" }, [el("div", { class: "cb cb-head" }, [
        el("span", { text: "Boss" }), el("span", { class: "n", text: "Kills" }), el("span", { class: "n", text: "Best DPS" }),
        el("span", { class: "n", text: "Fastest" }),
      ]), ...c.bosses.map((b) => el("div", { class: "cb" }, [
        el("a", { href: `#/boss/${b.npc}`, text: b.name }),
        el("span", { class: "n", text: `${b.kills} / ${b.pulls}` }),
        b.best ? el("a", { class: "n b", href: `#/log/${b.best.log}`, title: b.best.class, text: num(b.best.dps) }) : el("span", { class: "n", text: "—" }),
        b.fastest ? el("a", { class: "n", href: `#/log/${b.fastest.log}`, text: mmss(b.fastest.secs) }) : el("span", { class: "n", text: "—" }),
      ]))]),
    ]));

    const prog = await progression(c, DM);
    if (prog) perf.append(prog);

    // each kill's parse, as Warcraft Logs lists a character's logs: against the ranked kills of their class on that boss
    const rankDocs = new Map(await Promise.all([...new Set(c.logs.filter((l) => l.result === "kill").map((l) => l.boss.npc))]
      .map(async (npc) => [npc, await loadRanks(npc)])));
    const parseCell = (l) => l.result === "kill" && l.dps > 0
      ? parseEl(parseOf(rankDocs.get(l.boss.npc), l.class, l.dps), l.boss.name) : el("span", { class: "parse none", text: "" });
    if (c.logs.length) perf.append(el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Logs" }), el("span", { class: "sub", text: "latest first · parse: kills only" })]),
      el("div", { class: "bd" }, [el("div", { class: "cl cl-head" }, [
        el("span", { text: "Parse", title: "Better than this % of ranked kills of the boss by the class" }),
        el("span", { text: "When" }), el("span", { text: "Boss" }), el("span", { text: "Result" }), el("span", { class: "n", text: "Time" }),
        el("span", { text: "As" }), el("span", { class: "n", text: "DPS" }), el("span", { class: "n", text: "HPS" }),
        el("span", { class: "n", text: "Party rank" }), el("span"),
      ]), ...c.logs.map((l) => el("a", { class: "cl", href: `#/log/${l.id}` }, [
        el("span", {}, [parseCell(l)]),
        el("span", { class: "m", text: new Date(l.start * 1000).toLocaleDateString() }),
        el("span", { text: l.boss.name }),
        el("span", { class: "res " + (l.result === "kill" ? "ok" : "bad"), text: resText(l), title: l.hp ? `The boss had ${l.hp}% left` : "" }),
        el("span", { class: "n", text: mmss(l.secs) }),
        el("span", { class: "m", text: l.class }),
        el("span", { class: "n b", text: short(l.dps) }),
        el("span", { class: "n", text: l.hps ? short(l.hps) : "—" }),
        el("span", { class: "n", text: l.rank ? `${l.rank} of ${l.party}` : "—" }),
        el("span", { class: "m", text: l.replay ? "▶" : "" }),
      ]))]),
    ]));
  }

  // a character's DPS on a boss, pull after pull (kills joined up, wipes as rings), against the
  // median ranked kill of their class on it
  async function progression(c, DM) {
    const by = new Map();
    for (const l of c.logs) if (l.dps > 0) (by.get(l.boss.npc) || by.set(l.boss.npc, { npc: l.boss.npc, name: l.boss.name, logs: [] }).get(l.boss.npc)).logs.push(l);
    const bosses = [...by.values()].filter((b) => b.logs.length >= 2).sort((a, b) => b.logs.length - a.logs.length);
    if (!bosses.length) return null;
    let pick = bosses[0].npc;
    const host = el("div", { class: "bd" });
    const seg = bosses.length > 1 ? el("div", { class: "seg" }, bosses.map((b) => el("button", { class: "seg-b" + (b.npc === pick ? " on" : ""),
      text: b.name, onclick: (ev) => { pick = b.npc; for (const x of seg.children) x.classList.toggle("on", x === ev.currentTarget); draw(); } }))) : null;
    async function draw() {
      const b = by.get(pick), doc = await loadRanks(b.npc);
      const L = b.logs.slice().sort((x, y) => x.start - y.start), cls = L[L.length - 1].class;
      const g = doc && (doc.groups || []).find((x) => x.cls === cls && x.cp === null && x.period === "all" && x.n >= PARSE_FROM);
      const med = g ? g.p[50] : null;
      const W = 900, H = 230, Lm = 56, R = 96, T = 14, B = 26;
      const t0 = L[0].start, t1 = Math.max(t0 + 86400, L[L.length - 1].start);
      // a night or two of pulls would crowd into a day's width: then one step a pull, in order, the time below
      const byPull = L[L.length - 1].start - t0 < 2 * 86400;
      const top = Math.max(...L.map((l) => l.dps), med || 0) * 1.1;
      const x = (t) => Lm + ((t - t0) / (t1 - t0)) * (W - Lm - R), y = (v) => T + (1 - v / top) * (H - T - B);
      const at = new Map(L.map((l, i) => [l, byPull ? Lm + 10 + (L.length > 1 ? i / (L.length - 1) : .5) * (W - Lm - R - 20) : x(l.start)]));
      const px = (l) => at.get(l);
      const ns = "http://www.w3.org/2000/svg", mk = (tag, at) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
      const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "prog-svg", role: "img", "aria-label": `${c.name}'s DPS on ${b.name}, pull by pull` });
      for (let i = 0; i <= 4; i++) {
        const v = (top / 4) * i;
        svg.append(mk("line", { x1: Lm, x2: W - R, y1: y(v), y2: y(v), class: "grid" }));
        const tx = mk("text", { x: Lm - 8, y: y(v) + 4, class: "ax", "text-anchor": "end" }); tx.textContent = short(v); svg.append(tx);
      }
      const days = (t1 - t0) / 86400, every = days > 60 ? 28 : days > 20 ? 7 : days > 6 ? 2 : 1;
      if (byPull) {
        const k = Math.max(1, Math.ceil(L.length / 7));
        L.forEach((l, i) => {
          if (i % k && i !== L.length - 1) return;
          const tx = mk("text", { x: px(l), y: H - 6, class: "ax", "text-anchor": "middle" });
          tx.textContent = new Date(l.start * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); svg.append(tx);
        });
      } else for (let d = 0; d <= days + .01; d += every) {
        const t = t0 + d * 86400, tx = mk("text", { x: x(t), y: H - 6, class: "ax", "text-anchor": "middle" });
        tx.textContent = new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" }); svg.append(tx);
      }
      if (med) {
        svg.append(mk("line", { x1: Lm, x2: W - R, y1: y(med), y2: y(med), class: "med" }));
        const lastKill = [...L].reverse().find((l) => l.result === "kill");
        const near = lastKill && Math.abs(y(lastKill.dps) - y(med)) < 16 ? (y(lastKill.dps) < y(med) ? 12 : -10) : 0;
        const tx = mk("text", { x: W - R + 8, y: y(med) + 4 + near, class: "lbl m" }); tx.textContent = "median"; svg.append(tx);
      }
      const kills = L.filter((l) => l.result === "kill");
      if (kills.length > 1) svg.append(mk("path", { d: kills.map((l, i) => `${i ? "L" : "M"}${px(l).toFixed(1)},${y(l.dps).toFixed(1)}`).join(""), class: "ln" }));
      for (const l of L) {
        const kill = l.result === "kill", cx = px(l), cy = y(l.dps);
        const a = mk("a", { href: `#/log/${l.id}`, class: "pt" });
        a.append(mk("circle", { cx, cy, r: 12, class: "hit" }), mk("circle", { cx, cy, r: kill ? 5 : 4.5, class: kill ? "dot" : "ring" }));
        const tip = () => {
          const pz = kill ? parseOf(doc, l.class, l.dps) : null;
          const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
          return `<div class="tt">${esc(new Date(l.start * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))} · ${kill ? "Kill" : esc(resText(l).slice(2))}</div>`
            + `<div class="row"><b>${num(l.dps)}</b> DPS · ${mmss(l.secs)}</div>`
            + (pz != null ? `<div class="row">Parse <b>${pz}</b></div>` : "") + (l.rank ? `<div class="row">${l.rank} of ${l.party} in the party</div>` : "");
        };
        a.addEventListener("mousemove", (ev) => DM.showTip(ev, tip()));
        a.addEventListener("mouseleave", () => DM.hideTip());
        svg.append(a);
      }
      const last = kills[kills.length - 1];
      if (last) { const tx = mk("text", { x: px(last) + 10, y: y(last.dps) + 4, class: "lbl" }); tx.textContent = short(last.dps); svg.append(tx); }
      const firstKill = kills[0], gain = firstKill && last && last !== firstKill ? last.dps / firstKill.dps - 1 : null;
      host.innerHTML = "";
      host.append(el("div", { class: "legend" }, [
        el("span", { class: "it" }, [el("span", { class: "prog-k dot" }), "Kill"]),
        el("span", { class: "it" }, [el("span", { class: "prog-k ring" }), "Wipe or other end"]),
        med ? el("span", { class: "it" }, [el("span", { class: "prog-k med" }), `Median ranked kill, ${cls}`]) : null,
        el("span", { class: "it muted", text: `${L.length} pulls · ${kills.length} kills` + (gain != null ? ` · ${gain >= 0 ? "+" : ""}${(gain * 100).toFixed(0)}% since the first kill` : "") }),
      ]), el("div", { class: "cmp-scroll" }, [svg]));
    }
    await draw();
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Progression" }), el("span", { class: "sub", text: "DPS in each logged pull · click one to open it" }), seg]), host]);
  }

  // -- compare two players, skill by skill ------------------------------------------------------
  // #/compare/<log A>/<player A>/<log B>/<player B>: a player is their index in the log's players, or
  // "n.<name>" (the top-ranked run's player, found in its log by name). Damage done only.
  const compareHref = (a, pa, b, pb) => `#/compare/${a}/${pa}/${b}/${pb}`;
  function findPlayer(log, ref) {
    const r = decodeURIComponent(ref || "");
    if (/^\d+$/.test(r)) return +r;
    if (r.startsWith("n.")) return log.players.findIndex((p) => p.name === r.slice(2));
    return -1;
  }

  async function viewCompare(idA, refA, idB, refB, DM) {
    shell = DM;
    const { view } = DM;
    if (![idA, idB].every((x) => /^[0-9a-f]{12}$/.test(x || ""))) throw new Error("not a log id");
    const [A, B] = await Promise.all([apiJSON(`v1/logs/${idA}.json.gz`), idB === idA ? null : apiJSON(`v1/logs/${idB}.json.gz`), loadLookup()])
      .then(([a, b]) => [a, b || a]);
    const side = (log, id, ref) => {
      const p = findPlayer(log, ref);
      const r = (log.tables.done || []).find((x) => x.p === p);
      return r ? { log, id, p, r, w: who(log, p), pl: log.players[p], secs: log.secs || 1 } : null;
    };
    const a = side(A, idA, refA), b = side(B, idB, refB);
    view.append(el("div", { class: "crumbs" }, [
      el("a", { href: `#/boss/${A.boss.npc}`, text: A.boss.name }), document.createTextNode(" › "),
      el("a", { href: `#/log/${idA}`, text: `Log ${idA}` }), document.createTextNode(" › "), el("span", { text: "Compare" })]));
    view.append(el("h1", { text: "Compare" }),
      el("p", { class: "lead", text: "Two players' damage, side by side: over the fight, and skill by skill." }));
    if (!a || !b) { view.append(el("p", { class: "muted", text: "One of those players isn't in that log's damage table." })); return; }

    // pickers: anyone in either log
    const pick = (S, other, isA) => {
      const sel = el("select", { class: "srv", "aria-label": isA ? "First player" : "Second player" },
        (S.log.tables.done || []).slice().sort((x, y) => y.amount - x.amount).map((r) =>
          el("option", { value: r.p, text: `${who(S.log, r.p).name} · ${CLASSES[who(S.log, r.p).cls] || ""}` })));
      sel.value = String(S.p);
      sel.addEventListener("change", () => { location.hash = isA ? compareHref(S.id, sel.value, other.id, other.p) : compareHref(other.id, other.p, S.id, sel.value); });
      return sel;
    };
    const ranks = await Promise.all([a, b].map((S) => S.log.result === "kill" ? loadRanks(S.log.boss.npc) : null));
    const card = (S, k, docR) => {
      const dps = S.r.amount / S.secs;
      const pz = parseOf(docR, CLASSES[S.w.cls], dps), power = (S.pl && S.pl.power) || 0;
      const bg = bracketOf(docR, CLASSES[S.w.cls], power), bp = parseOf(docR, CLASSES[S.w.cls], dps, "all", power);
      return el("div", { class: `panel cmp-card cmp-${k}` }, [el("div", { class: "bd" }, [
        el("div", { class: "cmp-who" }, [el("span", { class: "cmp-key", "aria-hidden": "true" }), whoEl(S.log, S.p),
          S.pl && S.pl.name && S.pl.server != null ? el("a", { class: "muted", href: charHref(S.pl.server, S.pl.name), text: "page ›" }) : null]),
        el("div", { class: "cmp-meta" }, [el("a", { href: `#/log/${S.id}`, text: `${S.log.boss.name} · ${resultWord(S.log.result)}` }),
          ` · ${mmss(S.secs)} · ${new Date(S.log.start * 1000).toLocaleDateString()}`]),
        el("div", { class: "cmp-stats" }, [
          el("div", {}, [el("span", { class: "k", text: "DPS" }), el("b", { text: short(dps) })]),
          el("div", {}, [el("span", { class: "k", text: "Parse" }), parseEl(pz)]),
          el("div", {}, [el("span", { class: "k", text: "Bracket", title: bg ? `${rangeText(bg.cp)} CP` : "" }), bracketEl({ bracket: bp, range: bg && bg.cp })]),
          el("div", {}, [el("span", { class: "k", text: "Crit" }), el("b", { text: pct(S.r.crits, S.r.hits) })]),
          el("div", {}, [el("span", { class: "k", text: "Back" }), el("b", { text: pct(S.r.back, S.r.hits) })]),
          el("div", {}, [el("span", { class: "k", text: "Active" }), el("b", { text: pct(S.r.active, S.secs) })]),
          el("div", {}, [el("span", { class: "k", text: "Gear" }), el("b", { text: S.pl && S.pl.gear ? num(S.pl.gear) : "—" })]),
        ]),
      ])]);
    };
    view.append(el("div", { class: "cmp-pick" }, [pick(a, b, true), el("span", { class: "muted", text: "vs" }), pick(b, a, false)]));
    view.append(el("div", { class: "cmp-cards" }, [card(a, "a", ranks[0]), card(b, "b", ranks[1])]));
    {  // the gap, as WCL's compare lacks: B against A
      const d = (x, y) => (y - x), pc = (x, y) => (x ? ((y - x) / x) * 100 : 0);
      const da = a.r.amount / a.secs, db = b.r.amount / b.secs;
      const row = (k, va, vb, fmt, unit = "") => { const g = d(va, vb), up = g >= 0;
        return el("div", { class: "cmp-gap" }, [el("span", { class: "k", text: k }), el("b", { class: up ? "pos" : "neg", text: `${up ? "+" : "−"}${fmt(Math.abs(g))}${unit}` }),
          unit === "" ? el("span", { class: "muted", text: ` (${up ? "+" : "−"}${Math.abs(pc(va, vb)).toFixed(1)}%)` }) : null]); };
      view.append(el("div", { class: "panel cmp-gaps" }, [el("div", { class: "bd" }, [
        el("span", { class: "muted", text: `${b.w.name} against ${a.w.name}:` }),
        row("DPS", da, db, short), row("Crit", 100 * (a.r.crits / (a.r.hits || 1)), 100 * (b.r.crits / (b.r.hits || 1)), (v) => v.toFixed(1), " pts"),
        row("Back", 100 * (a.r.back / (a.r.hits || 1)), 100 * (b.r.back / (b.r.hits || 1)), (v) => v.toFixed(1), " pts"),
        row("Active", 100 * (a.r.active / a.secs), 100 * (b.r.active / b.secs), (v) => v.toFixed(1), " pts")])]));
    }
    view.append(cmpChart(a, b));
    view.append(cmpSkills(a, b));
    view.append(cmpUptime(a, b));
    const [ra, rb] = await Promise.all([a, b].map((S) => (S.log.replay ? loadReplay(S.id).catch(() => null) : null)));
    if (ra && rb) view.append(cmpRotation(a, b, ra, rb));
    else view.append(el("p", { class: "note", text: "The rotation side by side needs both logs' replays." }));
  }

  // buffs on each: uptime as paired bars, by name
  function cmpUptime(a, b) {
    const by = new Map();
    for (const [S, k] of [[a, "a"], [b, "b"]]) for (const u of S.r.uptime || []) {
      const key = u.name || "?"; if (!by.has(key)) by.set(key, { name: key, skill: u.skill });
      by.get(key)[k] = Math.min(1, (u.secs || 0) / S.secs);
    }
    const rows = [...by.values()].sort((p, q) => Math.max(q.a || 0, q.b || 0) - Math.max(p.a || 0, p.b || 0));
    if (!rows.length) return el("span");
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Buff uptime" }), el("span", { class: "sub", text: "share of the fight each had it" })]),
      el("div", { class: "bd" }, rows.map((r) => el("div", { class: "cmp-up" }, [
        el("span", { class: "sk-nm" }, [skillPic(r.skill, false), el("span", { text: r.name })]),
        el("span", { class: "cmp-up-bars" }, [
          el("span", { class: "cs-bar a", style: `width:${(r.a || 0) * 100}%` }), el("span", { class: "cs-bar b", style: `width:${(r.b || 0) * 100}%` })]),
        el("span", { class: "n", text: r.a != null ? `${(r.a * 100).toFixed(1)}%` : "—" }), el("span", { class: "n", text: r.b != null ? `${(r.b * 100).toFixed(1)}%` : "—" })])))]);
  }

  // the rotation side by side (WCL's compare timeline, but interleaved): a skill a row, A's casts above B's, on one time axis
  function cmpRotation(a, b, ra, rb) {
    const castsOf = (S, rp) => {
      const ks = new Set(rp.units.map((u, k) => (u.p === S.p && u.kind <= 1 ? k : -1)).filter((k) => k >= 0)), m = new Map();
      for (let i = 0; i < rp.uses.t.length; i++) if (ks.has(rp.uses.who[i])) {
        const w = rp.whats[rp.uses.what[i]] || {}, key = w.name || "?";
        (m.get(key) || m.set(key, { skill: w.skill, ts: [] }).get(key)).ts.push(rp.uses.t[i]);
      }
      return m;
    };
    const A = castsOf(a, ra), B = castsOf(b, rb), names = [...new Set([...A.keys(), ...B.keys()])]
      .sort((x, y) => ((B.get(y) || { ts: [] }).ts.length + (A.get(y) || { ts: [] }).ts.length) - ((B.get(x) || { ts: [] }).ts.length + (A.get(x) || { ts: [] }).ts.length));
    const secs = Math.max(a.secs, b.secs);
    let pxs = 8;
    const box = el("div", { class: "cmp-rot" });
    const draw = () => {
      const W = Math.max(600, secs * pxs), X = (t) => t * pxs;
      const ruler = el("div", { class: "tlv-ruler", style: `width:${W}px` });
      const step = pxs >= 14 ? 5 : pxs >= 6 ? 10 : 30;
      for (let t = 0; t <= secs; t += step) ruler.append(el("span", { class: t % (step * 2) === 0 ? "maj" : "", style: `left:${X(t)}px`, text: t % (step * 2) === 0 ? mmss(t) : "" }));
      const nm = [el("div", { class: "tlv-nm tlv-rh" })], body = [ruler];
      for (const n of names) {
        const sk = (A.get(n) || B.get(n)).skill;
        nm.push(el("div", { class: "tlv-nm cmp-rn", title: n }, [skillPic(sk, false), el("span", { text: n }),
          el("span", { class: "cmp-rc" }, [el("i", { class: "a", text: String((A.get(n) || { ts: [] }).ts.length) }), el("i", { class: "b", text: String((B.get(n) || { ts: [] }).ts.length) })])]));
        const lane = el("div", { class: "tlv-lane cmp-lane", style: `width:${W}px` });
        for (const [M, k] of [[A, "a"], [B, "b"]]) for (const t of (M.get(n) || { ts: [] }).ts) lane.append(el("span", { class: `cmp-tick ${k}`, style: `left:${X(t)}px`, title: `${k === "a" ? a.w.name : b.w.name}: ${mmss(t)}` }));
        body.push(lane);
      }
      box.replaceChildren(el("div", { class: "tlv-tools" }, [el("span", { class: "muted", text: "Zoom" }),
        el("button", { class: "btn sm", text: "−", onclick: () => { pxs = Math.max(2, pxs / 1.5); draw(); } }),
        el("button", { class: "btn sm", text: "+", onclick: () => { pxs = Math.min(60, pxs * 1.5); draw(); } }),
        el("span", { class: "legend" }, [el("span", { class: "it" }, [el("span", { class: "sw cmp-a-sw", text: "▮" }), a.w.name]), el("span", { class: "it" }, [el("span", { class: "sw cmp-b-sw", text: "▮" }), b.w.name])])]),
        el("div", { class: "tlv-scroll" }, [el("div", { class: "tlv-grid" }, [el("div", { class: "tlv-names" }, nm), el("div", { class: "tlv-track" }, [el("div", { class: "tlv-body", style: `width:${W}px` }, body)])])]));
    };
    draw();
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Rotation" }), el("span", { class: "sub", text: "each skill's casts over the fight: the first player's above, the second's below; the counts beside the name" })]),
      el("div", { class: "bd" }, [box])]);
  }

  // DPS so far, second by second: two lines, named at their ends, a crosshair reading both
  function cmpChart(a, b) {
    const run = (S) => { let t = 0; return (S.r.curve || []).map((v, k) => (t += v) / (k + 1)); };
    const A = run(a), B = run(b), n = Math.max(A.length, B.length);
    const top = Math.max(1, ...A.slice(5), ...B.slice(5)) * 1.08;
    const W = 900, H = 240, L = 54, R = 110, T = 14, Bm = 26;
    const x = (k) => L + (k / Math.max(1, n - 1)) * (W - L - R), y = (v) => T + (1 - Math.min(v, top) / top) * (H - T - Bm);
    const path = (arr) => arr.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(v).toFixed(1)}`).join("");
    const ns = "http://www.w3.org/2000/svg", mk = (tag, at) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "cmp-svg", role: "img", "aria-label": "DPS so far over the fight, both players" });
    for (let i = 0; i <= 4; i++) {
      const v = (top / 4) * i;
      svg.append(mk("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "grid" }));
      const t = mk("text", { x: L - 8, y: y(v) + 4, class: "ax", "text-anchor": "end" }); t.textContent = short(v); svg.append(t);
    }
    for (let s = 0; s <= n; s += 30) { const t = mk("text", { x: x(s), y: H - 6, class: "ax", "text-anchor": "middle" }); t.textContent = mmss(s); svg.append(t); }
    const end = [];
    for (const [arr, k, S] of [[A, "a", a], [B, "b", b]]) {
      if (!arr.length) continue;
      svg.append(mk("path", { d: path(arr), class: `ln ${k}` }));
      end.push({ y: y(arr[arr.length - 1]), x: x(arr.length - 1), k, name: S.w.name, v: arr[arr.length - 1] });
    }
    end.sort((p, q) => p.y - q.y);
    if (end.length === 2 && end[1].y - end[0].y < 30) { const m = (end[0].y + end[1].y) / 2; end[0].y = m - 15; end[1].y = m + 15; }
    for (const e of end) {
      svg.append(mk("circle", { cx: e.x, cy: e.y, r: 4, class: `dot ${e.k}` }));
      const t = mk("text", { x: e.x + 10, y: e.y + 4, class: "lbl" }); t.textContent = e.name; svg.append(t);
    }
    const cross = mk("line", { y1: T, y2: H - Bm, class: "cross" }); cross.style.display = "none"; svg.append(cross);
    svg.addEventListener("mousemove", (ev) => {
      const r = svg.getBoundingClientRect(), px = ((ev.clientX - r.left) / r.width) * W;
      const k = Math.round(((px - L) / (W - L - R)) * (n - 1));
      if (k < 0 || k >= n) { cross.style.display = "none"; shell.hideTip(); return; }
      cross.style.display = ""; cross.setAttribute("x1", x(k)); cross.setAttribute("x2", x(k));
      shell.showTip(ev, `<b>${mmss(k)}</b><br>${esc(a.w.name)}: ${A[k] != null ? short(A[k]) : "—"} DPS<br>${esc(b.w.name)}: ${B[k] != null ? short(B[k]) : "—"} DPS`);
    });
    svg.addEventListener("mouseleave", () => { cross.style.display = "none"; shell.hideTip(); });
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "DPS over the fight" }), el("span", { class: "sub", text: "damage so far ÷ time so far" })]),
      el("div", { class: "bd" }, [el("div", { class: "legend" }, [
        el("span", { class: "it" }, [el("span", { class: "sw cmp-a-sw", text: "━" }), a.w.name]),
        el("span", { class: "it" }, [el("span", { class: "sw cmp-b-sw", text: "━" }), b.w.name])]), el("div", { class: "cmp-scroll" }, [svg])]),
    ]);
  }

  // every skill either used, by name: each one's DPS, share, hits, crits; the bigger gap first
  function cmpSkills(a, b) {
    const by = new Map();
    for (const [S, k] of [[a, "a"], [b, "b"]]) for (const s of S.r.skills || []) {
      const key = s.name || `Skill ${s.skill}`;
      if (!by.has(key)) by.set(key, { name: key, skill: s.skill });
      by.get(key)[k] = { dps: s.amount / S.secs, share: s.amount / (S.r.amount || 1), hits: s.hits + (s.ticks || 0), crit: s.hits ? s.crits / s.hits : 0,
        perMin: (s.hits / S.secs) * 60 };
    }
    const rows = [...by.values()].sort((p, q) => Math.max(q.a ? q.a.dps : 0, q.b ? q.b.dps : 0) - Math.max(p.a ? p.a.dps : 0, p.b ? p.b.dps : 0));
    const max = Math.max(1, ...rows.map((r) => Math.max(r.a ? r.a.dps : 0, r.b ? r.b.dps : 0)));
    const cell = (v) => v ? [el("span", { class: "n b", text: short(v.dps) }), el("span", { class: "n", text: `${(v.share * 100).toFixed(1)}%` }),
      el("span", { class: "n", text: `${v.perMin.toFixed(1)}/min` }), el("span", { class: "n", text: `${Math.round(v.crit * 100)}%` })]
      : [el("span", { class: "n none", text: "—" }), el("span"), el("span"), el("span")];
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Skill by skill" }), el("span", { class: "sub", text: "DPS, share of their damage, hits a minute, crit rate" })]),
      el("div", { class: "bd sk-wrap" }, [el("div", { class: "cmp-sk" }, [
        el("div", { class: "cs cs-head" }, [el("span", { text: "Skill" }), el("span", { class: "cs-bars" }),
          el("span", { class: "n", text: a.w.name }), el("span", { class: "n", text: "Share" }), el("span", { class: "n", text: "Hits" }), el("span", { class: "n", text: "Crit" }),
          el("span", { class: "n", text: b.w.name }), el("span", { class: "n", text: "Share" }), el("span", { class: "n", text: "Hits" }), el("span", { class: "n", text: "Crit" })]),
        ...rows.map((r) => el("div", { class: "cs" }, [
          el("span", { class: "sk-nm" }, [skillPic(r.skill), el("span", { text: r.name })]),
          el("span", { class: "cs-bars", title: `${a.w.name}: ${r.a ? num(r.a.dps) : 0} · ${b.w.name}: ${r.b ? num(r.b.dps) : 0} DPS` }, [
            el("span", { class: "cs-bar a", style: `width:${((r.a ? r.a.dps : 0) / max) * 100}%` }),
            el("span", { class: "cs-bar b", style: `width:${((r.b ? r.b.dps : 0) / max) * 100}%` })]),
          ...cell(r.a), ...cell(r.b),
        ]))])]),
    ]);
  }

  // -- a legion's page ---------------------------------------------------------------------
  const legionHref = (server, name) => `#/legion/${server}/${encodeURIComponent(name)}`;

  async function viewLegion(server, rawName, DM) {
    const { view } = DM;
    const name = decodeURIComponent(rawName || "");
    if (!/^[0-9]{1,5}$/.test(server || "") || !name) throw new Error("not a legion");
    let g;
    try {
      g = await apiJSON(`v1/legions/${server}/${encodeURIComponent(name)}.json`);
    } catch (e) {
      view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/search", text: "Search" })]), el("h1", { text: name }),
        el("p", { class: "lead", text: "Nothing public for this legion: none of its members is in a log, or they all took their names off." }));
      return;
    }
    view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/search", text: "Search" }), document.createTextNode(" › "),
      el("span", { text: g.legion })]));
    view.append(el("div", { class: "boss-head" }, [el("div", {}, [
      el("h1", { text: g.legion }),
      el("div", { class: "where", text: `Legion · ${srvLabel(g.server, true)}` }),
    ])]));
    const where = view.querySelector(".boss-head .where");
    DMProgress.serverName(g.server).then((n) => { where.textContent = `Legion · ${n}`; });
    const last = g.logs.length ? new Date(g.logs[0].start * 1000).toLocaleDateString() : "—";
    view.append(el("div", { class: "tiles" }, [
      DM.tile("Members seen", String(g.members.length)), DM.tile("Logs", String(g.pulls)),
      DM.tile("Kills", String(g.kills)), DM.tile("Bosses killed", String(g.bosses.filter((b) => b.kills).length)),
      DM.tile("Last log", last),
      ...(() => {  // the members whose armory was looked up: their median CP
        const cp = g.members.map((m) => m.power).filter(Boolean).sort((a, b) => a - b);
        return cp.length ? [DM.tile("Median CP", num(cp[Math.floor(cp.length / 2)]), `of ${cp.length} looked up`)] : [];
      })(),
    ]));
    DMProgress.placeOf(g.server, g.legion).then((p) => {  // its place in the race, when it's in it
      if (!p) return;
      const t = DM.tile("Race", `#${p.rank}`, `of ${p.of} · ${p.kills}/${p.bosses} bosses`);
      view.querySelector(".tiles").append(el("a", { class: "tile-link", href: "#/progress", title: "Progression" }, [t]));
    });

    const grid = el("div", { class: "lg-grid" });
    grid.append(el("div", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Bosses" }), el("span", { class: "sub", text: "the legion's pulls of each" })]),
      el("div", { class: "bd" }, [el("div", { class: "cb cb-head" }, [
        el("span", { text: "Boss" }), el("span", { class: "n", text: "Kills" }), el("span", { class: "n", text: "Pulls" }),
        el("span", { class: "n", text: "Fastest" }),
      ]), ...g.bosses.map((b) => el("div", { class: "cb" }, [
        el("div", { class: "lg-bcell" }, [el("a", { class: "lg-boss", href: `#/boss/${b.npc}` }, [bossPic(b.npc, "lg-pic"), el("span", { text: b.name })]),
          b.first ? el("a", { class: "lg-prog ok", href: `#/log/${b.first.log}`, text: `✓ first kill ${new Date(b.first.start * 1000).toLocaleDateString()}` })
            : b.best ? el("a", { class: "lg-prog", href: `#/log/${b.best.log}`, text: `best pull: ${b.best.hp}% left` }) : null]),
        el("span", { class: "n b", text: String(b.kills) }),
        el("span", { class: "n", text: String(b.pulls) }),
        b.fastest ? el("a", { class: "n", href: `#/log/${b.fastest.log}`, text: mmss(b.fastest.secs) }) : el("span", { class: "n", text: "—" }),
      ]))]),
    ]));
    let byCp = false;
    const memSub = el("span", { class: "sub", text: "seen in logs, most first" }), memList = el("div", { class: "sr-list" });
    grid.append(el("div", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Members" }), memSub, g.members.some((m) => m.power) ? el("span", { class: "spacer" }) : null,
        g.members.some((m) => m.power) ? el("button", { class: "btn sm", onclick: (e) => {
          byCp = !byCp; e.target.textContent = byCp ? "Most logs first" : "Highest CP first"; memSub.textContent = byCp ? "highest CP first" : "seen in logs, most first";
          memList.replaceChildren(...memRows()); } }, ["Highest CP first"]) : null]),
      el("div", { class: "bd" }, [memList]),
    ]));
    memList.append(...memRows());
    function memRows() {
      const ms = byCp ? g.members.slice().sort((a, b) => (b.power || 0) - (a.power || 0) || b.logs - a.logs) : g.members;
      return ms.map((m) => el("a", { class: "sr", href: charHref(g.server, m.name) }, [
        classBadge(m.class, ABBR[m.cls]), el("span", { class: "nm", text: m.name }),
        el("span", { class: "muted cls", text: m.class || "Unknown class" }), el("span", { class: "spacer" }),
        m.power ? el("span", { class: "n lg-cp", title: `item level ${num(m.ilvl)}` }, [el("b", { text: num(m.power) }), el("span", { class: "faint", text: " CP" })]) : null,
        el("span", { class: "n", text: `${m.logs} log${m.logs === 1 ? "" : "s"} · ${new Date(m.last * 1000).toLocaleDateString()}` }),
      ]));
    }
    view.append(grid);

    // attendance, as on a Warcraft Logs guild page: each day the legion has logs (UTC days), who of it was in one
    const days = g.days || [];
    if (days.length && g.members.length) {
      const shown = days.slice(0, innerWidth < 700 ? 8 : days.length).slice().reverse();  // oldest first, left to right
      const fmt = (d) => new Date(d * 86400e3).toLocaleDateString(undefined, { month: "numeric", day: "numeric", timeZone: "UTC" });
      const rows = g.members.map((m) => ({ m, have: new Set(m.days || []) }))
        .sort((a, b) => b.have.size - a.have.size || a.m.name.localeCompare(b.m.name));
      const cols = `minmax(130px, 200px) repeat(${shown.length}, minmax(18px, 40px)) 52px`;
      view.append(el("div", { class: "panel", style: "margin-top:18px" }, [
        el("div", { class: "hd" }, [el("span", { text: "Attendance" }),
          el("span", { class: "sub", text: `the ${days.length} latest days with logs${shown.length < days.length ? ` (the last ${shown.length} shown)` : ""}` })]),
        el("div", { class: "bd at-wrap" }, [
          el("div", { class: "at-row at-head", style: `grid-template-columns:${cols}` }, [el("span", { text: "Member" }),
            ...shown.map((d) => el("span", { class: "at-d", text: fmt(d) })), el("span", { class: "n", text: "Days" })]),
          ...rows.map(({ m, have }) => el("div", { class: "at-row", style: `grid-template-columns:${cols}` }, [
            el("a", { class: "at-nm", href: charHref(g.server, m.name), style: ccStyle(m.class) || null }, [classBadge(m.class, ABBR[m.cls]), el("span", { text: m.name })]),
            ...shown.map((d) => el("span", { class: "at-c" + (have.has(d) ? " on" : ""), title: `${m.name} · ${fmt(d)}: ${have.has(d) ? "in a log" : "not seen"}`,
              "aria-label": have.has(d) ? "present" : "absent" }, [have.has(d) ? "✓" : ""])),
            el("span", { class: "n", text: `${Math.round((100 * have.size) / days.length)}%`, title: `${have.size} of ${days.length} days` })])),
          el("p", { class: "note", text: "A day counts when the member is in any of the legion's public logs that day (UTC). Members who took their names off aren't shown." })]),
      ]));
    }

    if (g.logs.length) view.append(legionNights(g, DM));
    if (g.logs.length) view.append(el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Logs" }), el("span", { class: "sub", text: "latest first" })]),
      el("div", { class: "bd" }, [el("div", { class: "gl cl-head" }, [
        el("span", { text: "When" }), el("span", { text: "Boss" }), el("span", { text: "Result" }), el("span", { class: "n", text: "Time" }),
        el("span", { class: "n", text: "Members", title: "Of the legion, of everyone in the pull" }),
        el("span", { class: "n", text: "Legion DPS", title: "The members' damage per second together" }), el("span"),
      ]), ...g.logs.map((l) => el("a", { class: "gl", href: `#/log/${l.id}` }, [
        el("span", { class: "m", text: new Date(l.start * 1000).toLocaleDateString() }),
        el("span", { text: l.boss.name }),
        el("span", { class: "res " + (l.result === "kill" ? "ok" : "bad"), text: resText(l), title: l.hp ? `The boss had ${l.hp}% left` : "" }),
        el("span", { class: "n", text: mmss(l.secs) }),
        el("span", { class: "n", text: `${l.members} of ${l.players}` }),
        el("span", { class: "n b", text: short(l.dps) }),
        el("span", { class: "m", text: l.replay ? "▶" : "" }),
      ]))]),
    ]));
  }

  // a Warcraft Logs guild page's reports: the legion's logs as nights (no more than 40 minutes between one pull's end
  // and the next's start, as the server's reports), each a strip of its pulls and a link to the night's report
  function legionNights(g, DM) {
    const GAP = 40 * 60, nights = [];
    for (const l of g.logs.slice().sort((a, b) => a.start - b.start)) {
      const cur = nights[nights.length - 1];
      if (cur && l.start - cur.end <= GAP) { cur.pulls.push(l); cur.end = Math.max(cur.end, l.start + l.secs); } else nights.push({ pulls: [l], end: l.start + l.secs });
    }
    nights.reverse();
    const shown = nights.slice(0, 12);
    const when = (t) => new Date(t * 1000).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    const hm = (s) => s >= 3600 ? `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m` : `${Math.max(1, Math.round(s / 60))}m`;
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Reports" }), el("span", { class: "sub", text: `the legion's nights, latest first${nights.length > shown.length ? ` (the last ${shown.length})` : ""}` })]),
      el("div", { class: "bd" }, [el("div", { class: "ln ln-head" }, [el("span", { text: "Night" }), el("span", { class: "ln-where", text: "Where" }), el("span", { text: "Pulls" }),
        el("span", { class: "n", text: "Kills" }), el("span", { class: "n ln-len", text: "Length" })]),
      ...shown.map((nt) => {
        const first = nt.pulls[0], kills = nt.pulls.filter((l) => l.result === "kill");
        const places = [...new Set(nt.pulls.map((l) => l.place).filter(Boolean))];
        const killed = [...new Set(kills.map((l) => l.boss.name))];
        const strip = el("span", { class: "ln-strip", "aria-label": `${nt.pulls.length} pulls, ${kills.length} kills` }, nt.pulls.map((l, i) => {
          const s = el("i", { class: l.result === "kill" ? "ok" : failed(l.result) ? "bad" : "" });
          const tip = `<b>Pull ${i + 1}</b> · ${esc(l.boss.name)}<br>${resText(l)} · ${mmss(l.secs)}`;
          s.addEventListener("pointermove", (e) => DM.showTip(e, tip)); s.addEventListener("pointerleave", () => DM.hideTip());
          return s;
        }));
        return el("a", { class: "ln", href: `#/report/${first.id}`, title: killed.length ? `Killed: ${killed.join(", ")}` : "No kills" }, [
          el("span", { class: "b", text: when(first.start) }),
          el("span", { class: "muted ln-where", text: places.join(", ") || "—" }),
          strip,
          el("span", { class: "n b", text: `${kills.length}` }),
          el("span", { class: "n muted ln-len", text: hm(nt.end - first.start) })]);
      }),
      el("p", { class: "note", text: "A night is the legion's pulls with no more than 40 minutes between them; each square a pull, green a kill, red a wipe. Click for the night's report." })])]);
  }

  // -- character search ------------------------------------------------------------------
  // The server answers GET /v1/search.json?q= with the characters whose name starts with q. The demo
  // copy is one file with everyone, so the list is filtered here as well.
  const fold = (s) => s.normalize("NFC").toLocaleLowerCase();
  async function searchFor(q) {
    const d = await apiJSON(`v1/search.json?q=${encodeURIComponent(q)}`);
    return { characters: (d.characters || []).filter((c) => fold(c.name).startsWith(fold(q))),
      legions: (d.legions || []).filter((g) => fold(g.legion).startsWith(fold(q))) };
  }

  async function viewSearch(raw, DM) {
    const { view } = DM;
    let q = decodeURIComponent(raw || "").trim();
    const input = el("input", { class: "search-big", type: "search", value: q, placeholder: "Character name",
      "aria-label": "Character name", autocomplete: "off", spellcheck: "false" });
    const out = el("div", { class: "panel" });
    view.append(el("h1", { text: "Find a character or legion" }),
      el("p", { class: "lead", text: "Everyone in a public log or a ranked run, unless they took their name off, and the legions they're in." }),
      el("div", { class: "search-row" }, [input]), out);
    let seq = 0, timer = 0;
    async function show() {
      const mine = ++seq;
      out.replaceChildren();
      if ([...q].length < 2) {
        out.append(el("p", { class: "muted pad", text: "Type at least two letters of the name." }));
        return;
      }
      let found, legions;
      try {
        ({ characters: found, legions } = await searchFor(q));
      } catch (e) {
        if (mine === seq) out.append(el("p", { class: "muted pad", text: "Search needs the DisMeter server, and it didn't answer." }));
        return;
      }
      if (mine !== seq) return;  // a newer search is on its way
      if (!found.length && !legions.length) {
        out.append(el("p", { class: "muted pad", text: `No one public, and no legion, whose name starts with “${q}”.` }));
        return;
      }
      if (legions.length) {
        out.append(el("div", { class: "hd" }, [el("span", { text: `Legions · ${legions.length}` })]),
          el("div", { class: "sr-list" }, legions.map((g) => el("a", { class: "sr", href: legionHref(g.server, g.legion) }, [
            el("span", { class: "ci lg", "aria-hidden": "true", text: "⚑" }),
            el("span", { class: "nm", text: g.legion }),
            el("span", { class: "muted", text: srvLabel(g.server) }),
            el("span", { class: "spacer" }),
            el("span", { class: "n", text: `${g.members} member${g.members === 1 ? "" : "s"} seen · ${g.logs} log${g.logs === 1 ? "" : "s"}` }),
          ]))));
      }
      if (!found.length) return;
      out.append(el("div", { class: "hd" }, [el("span", { text: `${found.length}${found.length >= 20 ? "+" : ""} found` }),
        el("span", { class: "sub", text: found.length >= 20 ? "type more of the name to narrow it" : "" })]));
      const list = el("div", { class: "sr-list" });
      for (const c of found) {
        const cls = CLASSES.indexOf(c.class);
        list.append(el("a", { class: "sr", href: charHref(c.server, c.name) }, [
          classBadge(c.class, ABBR[cls]),
          el("span", { class: "nm", text: c.name }),
          el("span", { class: "muted cls", text: c.class || "Unknown class" }),
          el("span", { class: "muted", text: srvLabel(c.server) }),
          el("span", { class: "spacer" }),
          el("span", { class: "n", text: [c.runs ? `${c.runs} ranked` : "", c.logs ? `${c.logs} log${c.logs > 1 ? "s" : ""}` : ""]
            .filter(Boolean).join(" · ") }),
        ]));
      }
      out.append(list);
    }
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        q = input.value.trim();
        history.replaceState(null, "", `#/search/${encodeURIComponent(q)}`);  // no hashchange: no re-render
        show();
      }, 200);
    });
    DM.cleanup = () => clearTimeout(timer);
    await show();
    if (!q) input.focus();
  }

  window.DMLog = { viewLog, viewReplay, viewCharacter, viewSearch, viewLegion, viewCompare, logsPanel, charHref, legionHref, resText, SLOTS, gradeHex, _: { insights } };
})();
