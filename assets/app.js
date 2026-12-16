// DisMeter SPA shell. Hash-routed, no build step. Browse + rankings read the same signed,
// gzipped feeds the desktop client downloads; the heavy mechanics replay lives on boss.html.
(function () {
  // Each render draws into a fresh container: one that's still loading when you move on keeps writing
  // into its own, which is no longer on the page, instead of into the next page's.
  const host = document.getElementById("view");
  const nav = document.getElementById("nav");
  const tip = document.getElementById("tip");

  // The rankings are keyed by the class names the client sends (className() in units.cpp). Identity is
  // carried by label/badge, never by colour: nine classes is past the categorical-palette cap.
  const CLS = { Gladiator: "Gladiator", Templar: "Templar", Assassin: "Assassin", Ranger: "Ranger",
    Sorcerer: "Sorcerer", Spiritmaster: "Spiritmaster", Cleric: "Cleric", Chanter: "Chanter", Brawler: "Brawler" };
  const INITIAL = { Gladiator: "Gl", Templar: "Te", Assassin: "As", Ranger: "Ra", Sorcerer: "So",
    Spiritmaster: "Sp", Cleric: "Cl", Chanter: "Ch", Brawler: "Br" };
  const num = (n) => Math.round(n).toLocaleString("en-US");

  // -- routing -------------------------------------------------------------------------
  function parts() { return (location.hash.replace(/^#/, "").split("?")[0] || "/").split("/").filter(Boolean); }

  function markNav() {
    const path = "/" + parts().join("/");
    for (const a of nav.querySelectorAll(":scope > .ni > a")) {
      const on = (a.dataset.match || "").split(" ").some((m) => m && path.startsWith(m));
      a.classList.toggle("on", on);
    }
    if (document.activeElement && nav.contains(document.activeElement)) document.activeElement.blur();  // a menu closes once you pick
    for (const a of document.querySelectorAll("#tabbar a")) {  // the phone's tab bar: "=/" is the home page alone
      const on = (a.dataset.match || "").split(" ").some((m) => m && (m[0] === "=" ? path === m.slice(1) : path.startsWith(m)));
      a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
  }

  // what log.js needs from the shell; cleanup is set by a view that runs (the replay player)
  const DM = { view: null, tile: (k, v, sub) => tile(k, v, sub), showTip: (e, h) => showTip(e, h), hideTip: () => hideTip(), cleanup: null };

  async function render() {
    dispatchEvent(new CustomEvent("dm-route", { detail: { phase: "start" } }));  // ui.js: scroll, the loading bar
    if (DM.cleanup) { DM.cleanup(); DM.cleanup = null; }
    markNav();
    hideTip();
    const p = parts();
    const view = DM.view = el("div");  // this render's own: a slower one before it can't write into it
    host.replaceChildren(view);
    try {
      await Promise.all([loadGameArt(), loadServers()]);  // which game pictures exist, the servers' names (fetched once)
      const head = p[0] || "home";
      // the names people type or guess, sent to the page that has it
      const ALIAS = { logs: "bosses", reports: "bosses", raids: "bosses", ranks: "rankings", leaderboard: "rankings", timers: "field",
        pets: "field/pets", player: "search", characters: "search", database: "db", items: "db", progression: "progress" };
      if (ALIAS[head]) { location.replace("#/" + [ALIAS[head], ...p.slice(1)].join("/")); return; }
      if (head === "home") await viewHome(view);
      else if (head === "bosses") await viewBosses(view);
      else if (head === "rankings") await viewRankings(view, p[1]);
      else if (head === "classes") await viewClasses(view, p[1]);
      else if (head === "records") await viewRecords(view);
      else if (head === "builds") await viewBuilds(view, p[1], p[2]);
      else if (head === "meta") await DMMeta.viewMeta(view, p[1], DM);
      else if (head === "daevanion") await DMDaev.viewDaevanion(view, p[1], p.length > 2 ? p.slice(2).join("/") : undefined, DM);
      else if (head === "gear") await DMArmory.viewGear(view, p[1], DM);
      else if (head === "dungeons") await viewDungeons(view);
      else if (head === "pvp") await viewPvp(view);
      else if (head === "live") await DMLive.viewLive(view, p[1], DM);
      else if (head === "report") await DMReport.viewReport(view, p[1], DM, p[2]);
      else if (head === "progress") await DMProgress.viewProgress(view, DM, p[1] ? decodeURIComponent(p[1]) : "");
      else if (head === "db") await DMDb.viewDb(view, p[1], p.slice(2).join("/"), DM);
      else if (head === "boss") await viewBoss(view, p[1]);
      else if (head === "log" && p[2] === "replay") await DMLog.viewReplay(p[1], DM, p[3]);
      else if (head === "log") await DMLog.viewLog(p[1], DM);
      else if (head === "character") await DMLog.viewCharacter(p[1], p[2], DM);
      else if (head === "legion") await DMLog.viewLegion(p[1], p[2], DM);
      else if (head === "compare") await DMLog.viewCompare(p[1], p[2], p[3], p[4], DM);
      else if (head === "search") await DMLog.viewSearch(p.slice(1).join("/"), DM);
      else if (head === "field") await DMField.viewField(view);
      else if (head === "checklist") await DMChecklist.viewChecklist(view);
      else if (head === "market") await DMMarket.viewMarket(view, DM);
      else if (head === "get") viewGet(view);
      else view.append(el("div", { class: "nf" }, [
        el("h1", { text: "Nothing here" }),
        el("p", { class: "muted", text: "That link doesn't go to a DisMeter page. Maybe one of these:" }),
        el("div", { class: "nf-links" }, [["#/rankings", "Rankings"], ["#/bosses", "Logs"], ["#/field", "Field boss timers"], ["#/field/pets", "Pet tracker"],
          ["#/market", "Market"], ["#/db", "Database"], ["#/", "Home"]].map(([h, t]) => el("a", { class: "seg-b", href: h, text: t })))]));
    } catch (e) {
      view.append(el("p", { class: "muted", text: `Couldn't load that: ${e.message}` }));
    }
    // a part of a page (#/rankings/allstars, #/bosses/mechanics): there, else the top
    const part = p[1] && view.querySelector(`[data-anchor="${CSS.escape(p[1])}"]`);
    if (part) part.scrollIntoView({ block: "start" }); else scrollTo(0, 0);
    if (DM.view === view) dispatchEvent(new CustomEvent("dm-route", { detail: { phase: "end" } }));
  }


  // -- get DisMeter: what it is, how to set it up, and what it passes on (from the client's own README) ------
  const DM_RELEASES = "https://github.com/Disdemon/DisMeter/releases/latest", DM_VERSION = "0.1.5";
  function viewGet(view) {
    const step = (n, title, body) => el("li", { class: "get-step" }, [el("span", { class: "get-n", text: String(n) }), el("div", {}, [el("b", { text: title }), el("p", {}, body)])]);
    const card = (title, body) => el("div", { class: "get-card" }, [el("h3", { text: title }), el("p", { text: body })]);
    const kbd = (k) => el("kbd", { text: k });
    view.append(
      el("section", { class: "get-hero" }, [
        el("img", { src: "assets/brand/app-256.png", alt: "", width: 112, height: 112, class: "get-icon" }),
        el("div", {}, [
          el("h1", { text: "DisMeter" }),
          el("p", { class: "lead", text: "A damage meter and overlay for Aion 2. It only listens to what the game's server sends to your PC: it never sends the game anything, never injects or changes anything." }),
          el("div", { class: "get-cta" }, [
            el("a", { class: "btn primary get-dl", href: DM_RELEASES, target: "_blank", rel: "noopener" }, [`Download for Windows`]),
            el("span", { class: "muted", text: `Version ${DM_VERSION} · one exe · updates itself` })])])]),
      el("section", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: "Set it up" })]), el("div", { class: "bd" }, [
        el("ol", { class: "get-steps" }, [
          step(1, "Install Npcap", ["Get it from ", el("a", { href: "https://npcap.com", target: "_blank", rel: "noopener", text: "npcap.com" }), " and keep its default options. DisMeter reads the game's traffic through it."]),
          step(2, "Run DisMeter", ["Download the latest release and start it. Each start it checks for a new version, updates and starts again; if the new one won't start, the old one comes back."]),
          step(3, "Open the menu in game", [kbd("Alt"), "+", kbd("E"), " opens the menu over the game: drag panels, size them, ", kbd("Del"), " hides one. ", kbd("Alt"), "+", kbd("H"), " hides or shows the whole overlay."]),
          step(4, "Fight a boss", ["Your dungeon kills go to the rankings here, and your pulls become logs with a full replay."])])])]),
      el("section", { class: "get-grid" }, [
        card("Meter and overlay", "Damage, healing and taken, live, with each player's skills. Panels for you, your group, your target and the boss, in the look you pick."),
        card("Boss warnings", "What to do, said out loud in a recorded voice, the dangerous ones a few seconds ahead. Boss timings are learned from your own pulls."),
        card("Arena map", "The fight from above while it goes on: areas marked on the ground before they go off, the boss and your group."),
        card("Replays and reports", "Every fight again, moment by moment, with each player's rotation and gear. Uploaded pulls get the same here, for anyone to open."),
        card("Field bosses", "When your server's field bosses are back, with a bell and a voice for those you care about."),
        card("Black Market", "Marks on the shop's own cards: what's new and cheap for you, and what levels your pets.")]),
      el("section", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: "What's passed on" }), el("span", { class: "sub", text: "Settings, Sharing in the app shows all of it" })]), el("div", { class: "bd get-priv" }, [
        el("p", { text: "For the rankings: each boss you kill in a dungeon (when, which boss and stage, how long it took) and, for everyone in the party, name, server, class, combat power and damage, with which one is you." }),
        el("p", { text: "For everyone's use: when field bosses are back, what the Black Market had, where Hidden Cubes are, and which skills a boss used and when. None of it carries names, chat, your account, your bag or your money." }),
        el("ul", {}, [
          el("li", { text: "Only your own character is shown by name. Others in your party only if they send kills themselves." }),
          el("li", {}, ["Take your name off any time: Settings, Sharing, ", el("b", { text: "Take my name off the rankings" }), ". Your kills still count, without it."]),
          el("li", { text: "You're ranked against everyone of your class who did that boss on that difficulty, never against your group. A class needs five kills of a boss before it has percentages." })])])]),
      el("p", { class: "note", text: "DisMeter is an unofficial tool, not affiliated with or endorsed by NCSOFT." }));
  }

  // -- home: the hub for the three things the site is (rankings, combat logs, field timers) ---------
  async function viewHome(view) {
    const all = await bossIndex();
    const ranked = all.filter((b) => b.ranked);
    const [docs, recent, stars] = await Promise.all([
      Promise.all(ranked.map((b) => loadRanks(b.npc))),
      apiJSON("v1/logs/recent.json").catch(() => ({ logs: [] })),
      getJSON("allstars.json.gz").catch(() => null),
    ]);
    const logs = recent.logs || [];
    const kills = ranked.reduce((n, b) => n + (b.fights || 0), 0);

    // the hero: the busiest boss's arena behind a search for any character or legion
    const art = ranked.map((b) => mapOf(null, b.npc)).find(Boolean) || mapOf(1010);
    const box = el("input", { type: "search", placeholder: "Search a character or legion…", "aria-label": "Find a character or legion",
      autocomplete: "off", spellcheck: "false" });
    const form = el("form", { class: "hero-find", role: "search" }, [box, el("button", { class: "btn primary", type: "submit", text: "Search" })]);
    form.addEventListener("submit", (e) => { e.preventDefault(); const q = box.value.trim(); if (q) location.hash = `#/search/${encodeURIComponent(q)}`; });
    const stat = (v, k) => el("div", { class: "hs" }, [el("b", { text: v }), el("span", { text: k })]);
    // the busiest boss and who holds it, on the hero's right
    let feat = null;
    if (ranked[0] && docs[0]) {
      let best = null, bc = "";
      for (const [c, list] of Object.entries(docs[0].top || {})) for (const r of list) if (r.name && (!best || r.dps > best.dps)) { best = r; bc = c; }
      const b = ranked[0];
      feat = el("a", { class: "feat", href: `#/boss/${b.npc}` }, [
        el("span", { class: "feat-k", text: "Most ranked boss" }),
        bossPic(b.npc, "feat-pic"),
        el("b", { class: "feat-nm", text: b.name || docs[0].name || `Boss ${b.npc}` }),
        el("span", { class: "feat-m", text: `${num(b.fights)} kills · fastest ${mmss(b.fastest)}` }),
        best ? el("span", { class: "feat-top", style: ccStyle(CLS[bc] || bc) || null }, [classBadge(CLS[bc] || bc, INITIAL[bc]),
          el("span", { class: "nm", text: best.name }), el("span", { class: "muted", text: `${num(best.dps)} dps` })]) : null,
      ]);
    }
    view.append(el("section", { class: "hero" }, [
      art ? el("img", { class: "hero-art", src: art.src, alt: "", decoding: "async" }) : null,
      feat,
      el("div", { class: "hero-in" }, [
        el("div", { class: "eyebrow", text: "Aion 2 · from DisMeter players' games" }),
        el("h1", { text: "Rankings, combat logs and field boss timers" }),
        el("p", { class: "lead", text: "See how your run ranks against every class, replay a pull hit by hit, and know when the open world's bosses are back." }),
        form,
        el("div", { class: "hero-stats" }, [
          stat(num(kills), "ranked kills"), stat(num(ranked.length), "ranked bosses"),
          stat(num(logs.length), "recent logs"), stars && (stars.all || []).length ? stat(num(stars.all.length), "all stars") : null,
        ]),
      ]),
    ]));

    // the three doors
    const door = (href, ic, t, d) => el("a", { class: "door", href }, [el("span", { class: "door-ic", "aria-hidden": "true", html: ic }),
      el("span", { class: "door-tx" }, [el("b", { text: t }), el("span", { text: d })]), el("span", { class: "door-go", "aria-hidden": "true", text: "›" })]);
    view.append(el("div", { class: "doors" }, [
      door("#/rankings", ICON.trophy, "Rankings", "Parses by class and combat power, the fastest kills and all stars."),
      door("#/bosses", ICON.log, "Combat logs", "Every pull uploaded: damage, healing, deaths, casts and the full replay."),
      door("#/field", ICON.clock, "Field timers", "Which field bosses are up on your server and when the rest are back."),
    ]));

    // left: top of each boss and the latest logs; right: live timers and all stars
    const main = el("div", { class: "home-main" }), side = el("div", { class: "home-side" });
    view.append(el("div", { class: "home" }, [main, side]));
    if (follows.list().length) main.append(followPanel());
    main.append(topPanel(ranked, docs));
    main.append(latestPanel(logs));
    const lv = DMLive.livePanel();
    DM.cleanup = lv.stop;
    side.append(lv.node);
    side.append(timersPanel());
    if (localStorage.getItem("dm-check")) { const ck = DMChecklist.teaser(); if (ck) side.append(ck); }
    if (window.DMPets) { const pt = DMPets.teaser(); if (pt) side.append(pt); }
    if (stars) side.append(starsTeaser(stars));
    // the main column carries the rest, so the two columns end near each other: the race and the meta side by side,
    // then the ranked bosses
    const pair = el("div", { class: "home-pair home-late" }, [DMProgress.raceTeaser(), DMMeta.teaser()]);
    for (const c of pair.children) c.style.marginTop = "0";
    main.append(pair);
    if (ranked.length) {
      main.append(el("div", { class: "sec-hd home-late" }, [el("h2", { text: "Ranked bosses" }), el("a", { href: "#/rankings", text: "All rankings ›" })]),
        el("div", { class: "boss-cards home-bosses home-late" }, ranked.slice(0, 6).map((b) => bossCard({ ...b, name: b.name || `Boss ${b.npc}` }))));
    }
  }

  const ICON = {
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9.5 17h5"/></svg>',
    log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5M4 19h16"/><path d="M7 15l4-5 3 3 5-6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg>',
  };

  // the best run of each ranked boss, whoever's class
  function topPanel(ranked, docs) {
    const rows = [];
    ranked.forEach((b, i) => {
      const d = docs[i];
      if (!d || !d.top) return;
      let best = null, bc = "";
      for (const [c, list] of Object.entries(d.top)) for (const r of list) if (r.name && (!best || r.dps > best.dps)) { best = r; bc = c; }
      if (best) rows.push({ b: { ...b, name: b.name || d.name || `Boss ${b.npc}` }, r: best, cls: bc });
    });
    const more = rows.length - 10;
    const body = rows.length ? rows.slice(0, 10).map(({ b, r, cls }) => el("div", { class: "tp", style: ccStyle(CLS[cls] || cls) || null }, [
      el("a", { class: "tp-boss", href: `#/boss/${b.npc}` }, [bossPic(b.npc, "tp-pic") || el("span", { class: "bpic tp-pic none" }), el("span", { text: b.name })]),
      el("a", { class: "tp-who", href: DMLog.charHref(r.server, r.name) }, [classBadge(CLS[cls] || cls, INITIAL[cls]), el("span", { class: "nm", text: r.name })]),
      el("span", { class: "tp-dps" }, [el("b", { text: num(r.dps) }), el("span", { class: "faint", text: " dps" })]),
      el("span", { class: "tp-when", text: r.when || "" }),
    ])) : [el("p", { class: "muted", text: "No ranked kills yet." })];
    if (more > 0) body.push(el("a", { class: "tp-more", href: "#/rankings", text: `${more} more ranked boss${more === 1 ? "" : "es"} ›` }));
    return el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Top damage on the most ranked bosses" }), el("a", { class: "sub", href: "#/rankings", text: "Rankings ›" })]),
      el("div", { class: "bd tp-list" }, body)]);
  }

  // the latest logs as cards
  // the characters you follow: each one's latest log (its parse, when a kill) and how many logs they have
  function followPanel() {
    const list = follows.list().slice(0, 8);
    const ago = (t) => { const s = Date.now() / 1000 - t; return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`; };
    const rows = list.map((f) => {
      const row = el("div", { class: "fw-row", style: ccStyle(f.cls) || null }, [
        el("a", { class: "fw-who", href: DMLog.charHref(f.server, f.name) }, [classBadge(f.cls, INITIAL[f.cls] || (f.cls || "?")[0]),
          el("span", { class: "fw-tx" }, [el("b", { text: f.name }), el("span", { class: "faint", text: srvLabel(f.server) })])]),
        el("span", { class: "fw-last muted", text: "…" })]);
      apiJSON(`v1/characters/${f.server}/${encodeURIComponent(f.name)}.json`).then(async (c) => {
        const l = c && c.logs && c.logs[0], last = row.lastChild;
        if (!l) { last.textContent = c ? `${(c.ranked || []).reduce((n, r) => n + r.runs, 0)} ranked runs, no logs yet` : "No public logs"; return; }
        const heals = (l.hps || 0) > (l.dps || 0);  // a healer's log: their healing, not a damage parse
        const kill = l.result === "kill", doc = kill && !heals ? await loadRanks(l.boss.npc).catch(() => null) : null;
        const pz = doc ? parseOf(doc, l.class, l.dps) : null;
        last.replaceWith(el("a", { class: "fw-last", href: `#/log/${l.id}`, title: "Their latest log" }, [
          bossPic(l.boss.npc, "fw-pic"), el("span", { class: "fw-tx" }, [el("b", { text: l.boss.name }),
            el("span", { class: "faint" }, [el("span", { class: "res " + (kill ? "ok" : "bad"), text: DMLog.resText(l) }), ` · ${heals ? `${num(l.hps)} HPS` : `${num(l.dps)} DPS`} · ${ago(l.start)}`])]),
          pz != null ? parseEl(pz, l.boss.name) : el("span"),
          el("span", { class: "fw-n faint", text: `${c.pulls} log${c.pulls === 1 ? "" : "s"}` })]));
      }).catch(() => { row.lastChild.textContent = "Couldn't ask the server"; });
      return row;
    });
    return el("section", { class: "panel fw" }, [el("div", { class: "hd" }, [el("span", { text: "Your characters" }),
      el("span", { class: "sub", text: "the ones you follow · ☆ on any character page" })]), el("div", { class: "bd" }, rows)]);
  }

  function latestPanel(logs) {
    const cards = logs.slice(0, 6).map((l) => {
      const kill = l.result === "kill";
      return el("a", { class: "lc", href: `#/log/${l.id}` }, [
        bossPic(l.boss.npc, "lc-pic") || el("span", { class: "bpic lc-pic none" }),
        el("div", { class: "lc-tx" }, [
          el("b", { text: l.boss.name }),
          el("span", { class: "lc-meta" }, [el("span", { class: "res " + (kill ? "ok" : "bad"), text: DMLog.resText(l) }),
            el("span", { text: mmss(l.secs) }), l.replay ? el("span", { class: "lc-rp", text: "▶ Replay" }) : null]),
          el("span", { class: "lc-when", text: `${new Date(l.start * 1000).toLocaleDateString()} · ${l.players} player${l.players === 1 ? "" : "s"}` }),
        ]),
      ]);
    });
    return el("section", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Latest combat logs" }), el("a", { class: "sub", href: "#/bosses", text: "All logs ›" })]),
      el("div", { class: "bd" }, cards.length ? [el("div", { class: "lcs" }, cards)] : [el("p", { class: "muted", text: "No logs uploaded yet." })])]);
  }

  // the live field timers for the server you last picked
  function timersPanel() {
    const sub = el("a", { class: "sub", href: "#/field", text: "All timers ›" });
    const body = el("div", { class: "bd tm-list" }, [el("p", { class: "muted", text: "Asking the server…" })]);
    const head = el("p", { class: "tm-head muted" });
    const sched = el("div", { class: "tm-sched" });  // the group's bosses on a schedule, under the live ones
    const panel = el("section", { class: "panel tm" }, [el("div", { class: "hd" }, [el("span", { text: "Field bosses" }), sub]), head, body, sched]);
    let rows = [], timer = 0, server = null;
    function drawSched() {
      if (server == null || !DMField.timetable) return;
      const seen = new Set(rows.map((r) => r.name));  // a boss players reported: their times win over the timetable's
      const now = Date.now(), list = DMField.timetable(DMField.regionOf(server), now).filter((x) => x.boss && !seen.has(x.name))
        .sort((a, c) => (a.on ? 0 : a.next.start - now) - (c.on ? 0 : c.next.start - now)).slice(0, 4);
      sched.replaceChildren(el("h4", { text: `On a schedule · ${DMField.regionOf(server).name}` }), ...list.map((x) => el("a", { class: "tm-row sm", href: "#/field" }, [
        el("span", { class: "tm-nm" }, [el("b", { text: x.name }), el("span", { class: "faint", text: x.when })]),
        x.on ? el("span", { class: "fb-st up" }, [el("span", { class: "dot", "aria-hidden": "true", text: "●" }), "On now"])
          : el("span", { class: "fb-st due" }, [el("span", { class: "dot", "aria-hidden": "true", text: "◷" }),
            x.next.start - now >= 86400e3 ? `${Math.floor((x.next.start - now) / 86400e3)}d ${Math.floor(((x.next.start - now) % 86400e3) / 3600e3)}h` : DMField.left((x.next.start - now) / 1000)]),
        window.DMAlarms ? DMAlarms.bell(`ev:${x.id}`, x.name, "sm") : null])));
    }
    function draw() {
      if (!panel.isConnected && timer) { clearInterval(timer); return; }
      drawSched();
      const now = Date.now();
      const up = rows.filter((r) => r.up), due = rows.filter((r) => !r.up && r.at > now);
      const shown = [...up.slice(0, due.length ? 3 : 7), ...due.slice(0, 7 - Math.min(up.length, due.length ? 3 : 7))];
      head.textContent = up.length ? `${up.length} up now${up.length > 3 && due.length ? `, ${up.length - 3} more on the timers page` : ""}` : "";
      body.replaceChildren(...(shown.length ? shown.map((r) => el("a", { class: "tm-row", href: "#/field" }, [
        bossPic(r.npc, "tm-pic") || el("span", { class: "bpic tm-pic none" }),
        el("span", { class: "tm-nm" }, [el("b", { text: r.name }), el("span", { class: "faint", text: r.where })]),
        r.up ? el("span", { class: "fb-st up" }, [el("span", { class: "dot", "aria-hidden": "true", text: "●" }), "Up"])
          : el("span", { class: "fb-st due" }, [el("span", { class: "dot", "aria-hidden": "true", text: "◷" }), DMField.left((r.at - now) / 1000)]),
        window.DMAlarms ? DMAlarms.bell(`fb:${r.code}`, r.name, "sm") : null,
      ])) : [el("p", { class: "muted", text: "No live times for this server yet: they come from DisMeter players out in the field." })]));
    }
    DMField.summary().then((s) => {
      if (!s) { body.replaceChildren(el("p", { class: "muted", text: "Field bosses aren't on this site." })); return; }
      sub.textContent = `${s.name} ›`;
      server = s.server; rows = s.rows; draw();
      timer = setInterval(draw, 1000);
    });
    return panel;
  }

  function starsTeaser(doc) {
    const top = (doc.all || []).slice(0, 5);
    return el("section", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "All stars" }), el("a", { class: "sub", href: "#/rankings", text: "Top 100 ›" })]),
      el("div", { class: "bd" }, top.map((r, i) => el("a", { class: "st5", href: DMLog.charHref(r.server, r.name), style: ccStyle(CLS[r.cls] || r.cls) || null }, [
        el("span", { class: "rank" }, [rankPic(i + 1, (doc.all || []).length)]),
        classBadge(CLS[r.cls] || r.cls, INITIAL[r.cls]),
        el("span", { class: "nm", text: r.name }),
        el("b", { class: "n", text: r.points.toFixed(1) }),
      ])))]);
  }

  // the header's pill: what's up, or the next due, on your server; ticks every second
  let pillTimer = 0;
  async function nextUp() {
    const pill = document.getElementById("nextup");
    if (!pill || !window.DMField) return;
    clearInterval(pillTimer);
    const s = await DMField.summary().catch(() => null);
    if (!s || !s.rows.length) { pill.hidden = true; return; }
    const draw = () => {
      const now = Date.now();
      const up = s.rows.filter((r) => r.up), due = s.rows.filter((r) => !r.up && r.at > now);
      if (!up.length && !due.length) { pill.hidden = true; return; }
      pill.hidden = false;
      pill.title = `Field bosses on ${s.name}`;
      pill.replaceChildren(el("span", { class: "pulse" + (up.length ? "" : " due"), "aria-hidden": "true" }),
        up.length ? el("span", {}, [el("b", { text: `${up.length} up` }), due.length ? ` · next ${due[0].name} ${DMField.left((due[0].at - now) / 1000)}` : ""])
          : el("span", {}, [`Next: ${due[0].name} `, el("b", { text: DMField.left((due[0].at - now) / 1000) })]));
    };
    draw();
    pillTimer = setInterval(draw, 1000);
  }
  addEventListener("dm-field-server", nextUp);
  setInterval(nextUp, 60000);

  // -- bosses grid ---------------------------------------------------------------------
  async function viewBosses(view, part) {
    view.append(
      el("h1", { text: "Combat logs" }),
      el("p", { class: "lead", text: "Every pull DisMeter players uploaded, and every dungeon boss learned from them: "
        + "its cast timeline, what kills groups, and how your run ranks." }),
    );
    view.append(await DMReport.reportsPanel());
    view.append(await DMLog.logsPanel("v1/logs/recent.json", "Recent logs"));
    const all = await bossIndex();
    // bosses only the logs know (no ranked kill, no guide yet): from the race's list of every logged boss
    const race = await apiJSON("v1/progress.json").catch(() => null);
    for (const b of (race && race.bosses) || []) if (!all.some((x) => String(x.npc) === String(b.npc)))
      all.push({ npc: b.npc, name: b.name, where: b.place, logged: b.kills });
    const named = all.filter((b) => b.name);
    if (!named.length) view.append(el("p", { class: "muted", text: "No bosses yet." }));
    // grouped by dungeon ("Krao Cave, Conquest [Normal]" -> "Krao Cave"), the busiest first
    const groups = new Map();
    for (const b of named) {
      const place = (b.where || "").split(",")[0].trim() || "Other bosses";
      if (!groups.has(place)) groups.set(place, []);
      groups.get(place).push(b);
    }
    let first = true;
    for (const [place, bosses] of groups) {
      view.append(el("h2", { class: "group-hd", text: place, "data-anchor": first ? "mechanics" : null }));
      first = false;
      view.append(el("div", { class: "boss-cards" }, bosses.map(bossCard)));
    }
    const unnamed = all.length - named.length;
    if (unnamed) view.append(el("p", { class: "note", text: `${unnamed} more boss${unnamed > 1 ? "es" : ""} with shared `
      + "pulls but no name yet: they get one when the boss guide or a ranked kill names them." }));
  }

  function bossCard(b) {
    const tier = (b.where || "").split(",").slice(1).join(",").trim();
    const pic = bossPic(b.npc, "bc-pic");
    return withArt(el("a", { class: "bcard" + (pic ? " has-pic" : ""), href: `#/boss/${b.npc}` }, [
      pic,
      el("div", { class: "bc-text" }, [
      el("h3", { text: b.name }),
      tier ? el("div", { class: "tier", text: tier }) : null,
      el("div", { class: "meta" }, [
        b.ranked ? el("span", { text: `${num(b.fights)} kill${b.fights === 1 ? "" : "s"} ranked` }) : null,
        b.logged != null ? el("span", { text: b.logged ? `${num(b.logged)} kill${b.logged === 1 ? "" : "s"} logged` : "Not killed yet" }) : null,
        b.fastest ? el("span", { text: `Fastest ${mmss(b.fastest)}` }) : null,
        b.enrage ? el("span", { text: `Enrage ${mmss(b.enrage)}` }) : null,
        b.pulled && b.guide ? el("span", { text: "▶ Mechanics" }) : null,
      ]),
      ]),
    ]), b.npc);
  }


  // -- class performance (NotMeter's front page): every class on one boss, or across them all ------------
  // One boss: the class's ranked kills' DPS at the top 10%, top 25%, median and best. Every boss: each
  // class's median as a share of the best class's median on that boss, averaged (100 = led every boss).
  async function viewClasses(view, npcArg) {
    view.append(el("h1", { text: "Class performance" }),
      el("p", { class: "lead", text: "How each class does on a boss: the DPS its ranked kills reach at the top 10%, the top 25%, the median and the best. "
        + "Pick a boss, a combat-power bracket and a period." }));
    const ranked = (await bossIndex()).filter((b) => b.ranked);
    if (!ranked.length) { view.append(el("p", { class: "muted", text: "No ranked bosses yet." })); return; }
    const docs = await Promise.all(ranked.map((b) => loadRanks(b.npc)));
    const nameOf = (b, d) => b.name || (d && d.name) || `Boss ${b.npc}`;
    const f = { boss: npcArg && ranked.some((b) => String(b.npc) === npcArg) ? npcArg : "", period: "all", cp: "" };
    const k = (v) => v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : num(v);
    const cpSel = el("select", { onchange: (e) => { f.cp = e.target.value; draw(); } });
    const bossSel = el("select", { onchange: (e) => { f.boss = e.target.value; f.cp = ""; history.replaceState(null, "", `#/classes${f.boss ? "/" + f.boss : ""}`); draw(); } },
      [el("option", { value: "", text: "Every ranked boss" }), ...ranked.map((b, i) => el("option", { value: String(b.npc), text: nameOf(b, docs[i]) }))]);
    bossSel.value = f.boss;
    const perSel = el("select", { onchange: (e) => { f.period = e.target.value; draw(); } },
      [el("option", { value: "all", text: "All-time" }), el("option", { value: "week", text: "Last 7 days" })]);
    const bar = el("div", { class: "filters" }, [
      el("label", { class: "fl" }, [el("span", { text: "Boss" }), bossSel]),
      el("label", { class: "fl" }, [el("span", { text: "Period" }), perSel]),
      el("label", { class: "fl", id: "cp-fl" }, [el("span", { text: "Combat power" }), cpSel]),
    ]);
    const head = el("div"), body = el("div", { class: "bd" }), sub = el("span", { class: "sub" });
    view.append(el("section", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: "Classes" }), sub]), bar, head, body]));
    view.append(el("p", { class: "note", text: `A class with fewer than ${PARSE_FROM} ranked kills here is greyed: too few to say much. `
      + "Each character counts once per boss (their best run), as on the leaderboards. "
      + "The letter beside the kills is how much to trust the figures: A from 250 kills, B from 100, C from 40, D under. "
      + "Week compares the same named characters' best this week with their best last week; "
      + "it shows ▲ or ▼ only when most of them moved the same way, and otherwise a grey number with a question mark (inconclusive)." }));

    function draw() {
      const one = f.boss ? ranked.findIndex((b) => String(b.npc) === f.boss) : -1;
      cpSel.closest(".fl").hidden = one < 0;
      if (one >= 0) {
        const doc = docs[one] || { groups: [] };
        const brackets = [...new Map((doc.groups || []).filter((g) => g.cp).map((g) => [g.cp.join("-"), g.cp])).values()].sort((a, b) => a[0] - b[0]);
        cpSel.replaceChildren(el("option", { value: "", text: "Any" }), ...brackets.map((b) => el("option", { value: b.join("-"), text: `${num(b[0])}–${num(b[1])}` })));
        cpSel.value = f.cp;
        const gs = (doc.groups || []).filter((g) => g.period === f.period && (f.cp ? g.cp && g.cp.join("-") === f.cp : g.cp === null) && g.n > 0 && g.p)
          .sort((a, c) => (c.n >= PARSE_FROM) - (a.n >= PARSE_FROM) || c.p[50] - a.p[50]);
        sub.textContent = `${nameOf(ranked[one], doc)} · ${gs.reduce((n, g) => n + g.n, 0)} ranked kills`;
        if (!gs.length) { head.replaceChildren(); body.replaceChildren(el("p", { class: "muted", text: "Too few ranked kills yet: a class shows here once it has enough kills for a fair spread." })); return; }
        const top = Math.max(...gs.map((g) => g.p[100])) * 1.02, X = (v) => `${(v / top) * 100}%`;
        head.replaceChildren(el("div", { class: "cp-row cp-head" }, ["#", "Class", "Kills", "Top 10%", "Top 25%", "Median", "Best", "Week", "Spread"]
          .map((t, i) => el("span", { class: i > 1 && i < 8 ? "n" : "", text: t, title: i === 7 ? "The same characters' best DPS this week against last week" : null }))));
        body.replaceChildren(...gs.map((g, i) => {
          const p = g.p, few = g.n < PARSE_FROM, c = CLS[g.cls] || g.cls;
          const row = el("div", { class: "cp-row" + (few ? " few" : ""), style: ccStyle(c) || null }, [
            el("span", { class: "cp-rank", text: few ? "–" : String(i + 1) }),
            el("span", { class: "cp-cls" }, [classBadge(c, INITIAL[g.cls]), el("span", { class: "nm", text: c })]),
            el("span", { class: "n" }, [num(g.n), gradeEl(g.n)]),
            el("span", { class: "n", text: k(p[90]) }), el("span", { class: "n", text: k(p[75]) }),
            el("span", { class: "n b", text: k(p[50]) }), el("span", { class: "n", text: k(p[100]) }),
            el("span", { class: "n" }, [trendEl((doc.trend || {})[g.cls])]),
            el("span", { class: "st-plot cp-plot" }, [
              el("i", { class: "st-wh", style: `left:${X(p[10])};width:calc(${X(p[100])} - ${X(p[10])})` }),
              el("i", { class: "st-box", style: `left:${X(p[25])};width:calc(${X(p[75])} - ${X(p[25])})` }),
              el("i", { class: "st-med", style: `left:${X(p[50])}` })]),
          ]);
          row.addEventListener("mousemove", (ev) => showTip(ev, `<div class="tt">${c} · ${num(g.n)} kills</div>`
            + [[100, "Best"], [90, "Top 10%"], [75, "Top 25%"], [50, "Median"], [25, "Bottom 25%"], [10, "Bottom 10%"]]
              .map(([q, l]) => `<div class="row">${l} <b>${num(p[q])}</b> DPS</div>`).join("")));
          row.addEventListener("mouseleave", () => hideTip());
          return row;
        }), el("div", { class: "legend" }, [
          el("span", { class: "it" }, [el("span", { class: "st-k box" }), "Middle half of ranked kills"]),
          el("span", { class: "it" }, [el("span", { class: "st-k med" }), "Median"]),
          el("span", { class: "it" }, [el("span", { class: "st-k wh" }), "Bottom 10% to best"])]));
        return;
      }
      // every boss: each class's median against the best class's median on the boss
      const score = new Map();
      ranked.forEach((b, i) => {
        const gs = ((docs[i] || {}).groups || []).filter((g) => g.period === f.period && g.cp === null && g.n >= PARSE_FROM && g.p);
        if (!gs.length) return;
        const lead = Math.max(...gs.map((g) => g.p[50]));
        for (const g of gs) {
          const s = score.get(g.cls) || { sum: 0, bosses: 0, kills: 0, wins: 0 };
          s.sum += (100 * g.p[50]) / lead; s.bosses++; s.kills += g.n; if (g.p[50] === lead) s.wins++;
          score.set(g.cls, s);
        }
      });
      const rows = [...score.entries()].map(([cls, s]) => ({ cls, ...s, idx: s.sum / s.bosses })).sort((a, c) => c.idx - a.idx);
      sub.textContent = `${ranked.length} ranked bosses`;
      head.replaceChildren(el("div", { class: "cp-row cp-all cp-head" }, ["#", "Class", "Bosses", "Kills", "Led", "Index", ""]
        .map((t, i) => el("span", { class: i > 1 && i < 6 ? "n" : "", text: t }))));
      body.replaceChildren(...(rows.length ? rows.map((r, i) => {
        const c = CLS[r.cls] || r.cls;
        return el("div", { class: "cp-row cp-all", style: ccStyle(c) || null }, [
          el("span", { class: "cp-rank", text: String(i + 1) }),
          el("span", { class: "cp-cls" }, [classBadge(c, INITIAL[r.cls]), el("span", { class: "nm", text: c })]),
          el("span", { class: "n", text: String(r.bosses) }), el("span", { class: "n", text: num(r.kills) }),
          el("span", { class: "n", text: String(r.wins) }), el("span", { class: "n b", text: r.idx.toFixed(1) }),
          el("span", { class: "lb-track cp-bar" }, [el("span", { class: "lb-fill", style: `width:${r.idx}%` })]),
        ]);
      }) : [el("p", { class: "muted", text: "Not enough ranked kills yet." })]),
      el("p", { class: "note", text: "Index: on each boss, the class's median DPS as a share of the best class's median there, averaged over the bosses it has "
        + `${PARSE_FROM}+ ranked kills on. 100 would mean it led every boss. "Led" counts the bosses where it had the best median. Pick a boss for its numbers.` }));
    }
    draw();
  }

  // every public pull of the boss, summed (the server's /v1/logs/boss/<npc>.json "stats"): how often groups
  // kill it, how close the wipes got, how long kills take, and which classes are in the kills
  async function pullStats(npc) {
    const doc = await apiJSON(`v1/logs/boss/${npc}.json`).catch(() => null);
    const st = doc && doc.stats;
    if (!st || !st.pulls) return null;
    const share = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
    const cls = Object.entries(st.classes || {}).sort((a, b) => b[1] - a[1]);
    const most = cls.length ? cls[0][1] : 1;
    return el("section", { class: "panel ps", style: "margin-bottom:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Pulls" }), el("span", { class: "sub", text: "every public log of this boss" })]),
      el("div", { class: "bd ps-grid" }, [
        el("div", { class: "ps-tiles" }, [
          tile("Pulls", num(st.pulls)), tile("Kill rate", share(st.kills, st.pulls)),
          tile("Closest wipe", st.closest != null ? `${st.closest}% left` : "—"),
          tile("Median kill", st.median ? mmss(st.median) : "—"),
          tile("First kill", st.first ? new Date(st.first * 1000).toLocaleDateString() : "—"),
        ]),
        resistBlock(st.resist),
        wipesBlock(st.wipes_at),
        cls.length ? el("div", { class: "ps-cls" }, [el("h4", { text: "In the kills" }), ...cls.map(([c, n]) =>
          el("div", { class: "ps-row", style: ccStyle(CLS[c] || c) || null }, [
            el("span", { class: "cp-cls" }, [classBadge(CLS[c] || c, INITIAL[c]), el("span", { class: "nm", text: CLS[c] || c })]),
            el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${(n / most) * 100}%` })]),
            el("span", { class: "n", text: `${(n / Math.max(1, st.kills)).toFixed(1)} per kill` })]))]) : null,
      ]),
    ]);
  }


  // -- builds (NotMeter's build guides, from the logs): what the best of a class wear and use on a boss --------
  // The server's /v1/builds/<npc>/<Class>.json: its top characters by DPS in the public kills, summed up.
  async function viewBuilds(view, npcArg, clsArg) {
    view.append(el("h1", { text: "Builds" }),
      el("p", { class: "lead", text: "What the best players of each class use on a boss: their skills and how much of their damage each did, "
        + "the skill levels the game showed, and the gear they wore. From the highest-DPS characters in the public kills." }));
    const all = (await bossIndex()).filter((b) => b.ranked || b.pulled);
    if (!all.length) { view.append(el("p", { class: "muted", text: "No bosses yet." })); return; }
    const f = { boss: all.some((b) => String(b.npc) === npcArg) ? npcArg : String(all[0].npc),
      cls: CLS[clsArg] ? clsArg : "Gladiator" };
    const go = () => { history.replaceState(null, "", `#/builds/${f.boss}/${f.cls}`); draw(); };
    const bossSel = el("select", { onchange: (e) => { f.boss = e.target.value; go(); } },
      all.map((b) => el("option", { value: String(b.npc), text: b.name || `Boss ${b.npc}` })));
    bossSel.value = f.boss;
    const tabs = el("div", { class: "tabs" }, Object.keys(CLS).map((c) => el("button", { class: "tab", "data-c": c, onclick: () => { f.cls = c; go(); } }, [
      classIcon(c), el("span", { text: c })])));
    const body = el("div", { class: "bd" }), sub = el("span", { class: "sub" });
    view.append(el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Build" }), sub, el("span", { class: "spacer" }),
        el("label", { class: "fl inline" }, [el("span", { text: "Boss" }), bossSel])]),
      el("div", { class: "bd tabs-bd" }, [tabs]), body]));
    let ask = 0;
    async function draw() {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === f.cls);
      const mine = ++ask;
      body.replaceChildren(el("p", { class: "muted", text: "Loading…" }));
      const d = await apiJSON(`v1/builds/${f.boss}/${f.cls}.json`).catch(() => null);
      if (mine !== ask) return;
      sub.textContent = d ? `${d.name} · ${d.cls} · the top ${d.players === 1 ? "character" : `${d.players} characters`} by DPS` : "";
      if (!d) { body.replaceChildren(el("p", { class: "muted", text: `No public kill by a ${f.cls} on this boss yet.` })); return; }
      const top = Math.max(...d.skills.map((k) => k.share), 1);
      const skills = el("div", { class: "bu-sk" }, [
        el("div", { class: "bu-row bu-head" }, ["Skill", "Used by", "Share of damage", "", "Level"].map((t, i) => el("span", { class: i === 1 || i > 2 ? "n" : "", text: t }))),
        ...d.skills.map((k) => el("div", { class: "bu-row", style: ccStyle(f.cls) || null }, [
          el("span", { class: "bu-nm" }, [skillPic(k.skill), el("span", { text: k.name || `Skill ${k.skill}` })]),
          el("span", { class: "n", text: `${k.used}/${d.players}` }),
          el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (k.share / top) * 100)}%` })]),
          el("span", { class: "n b", text: `${k.share}%` }),
          el("span", { class: "n", text: k.level != null ? String(k.level) : "—" })]))]);
      const gear = el("div", { class: "bu-gear" }, d.gear.map((g) => {
        const [first, ...rest] = g.items;
        const icon = itemPic(first.item);
        return el("div", { class: "gi" + (icon ? " has-pic" : ""), style: `--gc:${DMLog.gradeHex(first.grade)}` }, [icon,
          el("span", { class: "sl", text: `${DMLog.SLOTS[g.slot] || `Slot ${g.slot}`} · ${first.worn}/${d.players}` }),
          el("span", { class: "nm", text: `${first.name || `Item ${first.item}`}${first.enchant ? ` +${first.enchant}` : ""}` }),
          rest.length ? el("span", { class: "alt", text: "or " + rest.map((it) => `${it.name} (${it.worn})`).join(", ") }) : null]);
      }));
      const A = d.armory, val = (r) => r.pct ? `${+r.value.toFixed(1)}%` : num(r.value);
      const lineRow = (r, of) => el("div", { class: "bl-row", title: `${r.have} of ${of} carry it; median ${val(r)} (each one's total)` }, [
        el("span", { class: "bl-nm", text: r.name }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(3, (r.have / of) * 100)}%` })]),
        el("span", { class: "n", text: `${r.have}/${of}` }), el("span", { class: "n b", text: val(r) })]);
      const lines = A ? el("section", { class: "bu-lines" }, [
        el("h4", { text: A.players <= d.players ? `Lines · ${A.players} of the ${d.players} looked up on NCSoft's character pages`
          : `Lines · ${A.players} characters looked up on NCSoft's character pages` }),
        el("div", { class: "bl-grid" }, [
          el("div", {}, [el("h5", { text: "In all" }), ...A.lines.map((r) => lineRow(r, A.players)),
            A.stones.length ? el("h5", { text: "Manastones" }) : null, ...A.stones.map((r) => lineRow(r, A.players)),
            A.theostones.length ? el("h5", { text: "Theostones" }) : null,
            ...A.theostones.map((t) => el("div", { class: "bl-row" }, [el("span", { class: "bl-nm", text: t.name }),
              el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${(t.have / A.players) * 100}%` })]),
              el("span", { class: "n", text: `${t.have}/${A.players}` }), el("span")]))]),
          el("div", { class: "bl-slots" }, A.slots.map((sl) => el("div", { class: "bl-slot" }, [
            el("h5", { text: (window.DMArmory && DMArmory.SLOT[sl.slot]) || `Slot ${sl.slot}` }),
            ...sl.lines.slice(0, 3).map((r) => el("div", { class: "bl-mini" }, [el("span", { text: r.name }),
              el("span", { class: "muted", text: `${r.have}/${A.players} · ${val(r)}` })]))])))])]) : null;
      body.replaceChildren(
        el("div", { class: "tiles bu-tiles" }, [tile("Players", num(d.players)), tile("Median DPS", num(d.dps)),
          tile("Median combat power", d.power ? num(d.power) : "—"), A && A.ilvl ? tile("Median item level", num(A.ilvl)) : null]),
        el("div", { class: "bu-grid" }, [
          el("div", {}, [el("h4", { text: "Skills" }), skills]),
          el("div", {}, [el("h4", { text: "Gear" }), gear])]),
        lines,
        el("p", { class: "note", text: (A ? "Lines: the random lines and manastones on their gear as NCSoft's character pages last showed it, "
          + "for those someone has looked up; the value is the median of each one's total. " : "")
          + "Share of damage is the median over these players (0 for one who didn't use the skill). Levels are what the game "
          + "showed, gear included. Gear: each slot's most worn pieces and their median enchantment. Names are left out: this is a summary." }));
    }
    draw();
  }

  // -- dungeon runs: every dungeon and tier over 30 days, from the runs DisMeter players' games reported (no names) --
  async function viewDungeons(view) {
    view.append(el("h1", { text: "Dungeons" }),
      el("p", { class: "lead", text: "How runs of each dungeon go: how many clear, how long a clear takes against the time limit, "
        + "and how often people die. From the runs DisMeter players finished in the last 30 days; no names." }));
    const d = await apiJSON("v1/dungeons.json").catch(() => null);
    if (!d || !d.dungeons.length) { view.append(el("p", { class: "muted", text: "No runs reported yet, or this site isn't connected to a DisMeter server." })); return; }
    const all = d.dungeons.reduce((n, x) => n + x.runs, 0), clears = d.dungeons.reduce((n, x) => n + x.clears, 0);
    view.append(el("div", { class: "tiles" }, [tile("Runs", num(all)), tile("Clear rate", `${Math.round((100 * clears) / all)}%`),
      tile("Dungeons", String(new Set(d.dungeons.map((x) => x.dungeon)).size)), tile("Days", String(d.days))]));
    const top = Math.max(...d.dungeons.map((x) => x.limit || x.q75 || 0)) * 1.04 || 1, X = (v) => `${(v / top) * 100}%`;
    view.append(el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Every dungeon" }), el("span", { class: "sub", text: "most run first" })]),
      el("div", { class: "bd" }, [
        el("div", { class: "dg-row dg-head" }, ["Dungeon", "Runs", "Cleared", "Clear time", "Median", "Fastest", "Deaths per run"]
          .map((t, i) => el("span", { class: i && i !== 3 ? "n" : "", text: t }))),
        ...d.dungeons.map((x) => {
          const row = el("div", { class: "dg-row" }, [
            el("span", { class: "dg-nm" }, [el("b", { text: x.name }), el("span", { text: [x.tier, x.category].filter(Boolean).join(" · ") })]),
            el("span", { class: "n", text: num(x.runs) }),
            el("span", { class: "n b", text: `${Math.round((100 * x.clears) / x.runs)}%` }),
            el("span", { class: "st-plot dg-plot" }, x.clears ? [
              el("i", { class: "st-wh", style: `left:${X(x.fastest)};width:calc(${X(x.q75)} - ${X(x.fastest)})` }),
              el("i", { class: "st-box", style: `left:${X(x.q25)};width:calc(${X(x.q75)} - ${X(x.q25)})` }),
              el("i", { class: "st-med", style: `left:${X(x.median)}` }),
              x.limit ? el("i", { class: "dg-limit", style: `left:${X(x.limit)}` }) : null] : []),
            el("span", { class: "n", text: x.median ? mmss(x.median) : "—" }),
            el("span", { class: "n", text: x.fastest ? mmss(x.fastest) : "—" }),
            el("span", { class: "n", text: x.deaths.toFixed(1) })]);
          row.addEventListener("mousemove", (ev) => showTip(ev, `<div class="tt">${x.name}${x.tier ? ` · ${x.tier}` : ""}</div>`
            + [["clear", "Cleared"], ["fail", "Failed"], ["timeout", "Ran out of time"], ["left", "Left"]].map(([k, l]) => `<div class="row">${l} <b>${num(x.ends[k])}</b></div>`).join("")
            + (x.clears ? `<div class="row">Middle half of clears <b>${mmss(x.q25)}–${mmss(x.q75)}</b></div>` : "")
            + (x.limit ? `<div class="row">Time limit <b>${mmss(x.limit)}</b></div>` : "")));
          row.addEventListener("mouseleave", () => hideTip());
          return row;
        }),
        el("div", { class: "legend" }, [
          el("span", { class: "it" }, [el("span", { class: "st-k box" }), "Middle half of clears"]),
          el("span", { class: "it" }, [el("span", { class: "st-k med" }), "Median"]),
          el("span", { class: "it" }, [el("span", { class: "st-k wh" }), "Fastest to the slowest quarter"]),
          el("span", { class: "it" }, [el("span", { class: "dg-k" }), "Time limit"])])])]));
  }

  // -- PvP by class: kills, deaths and damage per class, and each class against each (no names) ------------------
  async function viewPvp(view) {
    view.append(el("h1", { text: "PvP" }),
      el("p", { class: "lead", text: "How each class does in PvP: kills against deaths, damage, Abyss Points, and how it fares against every other class. "
        + "From the PvP sessions DisMeter players had in the last 30 days; no names." }));
    const d = await apiJSON("v1/pvp.json").catch(() => null);
    if (!d || !d.classes.length) { view.append(el("p", { class: "muted", text: "No PvP reported yet, or this site isn't connected to a DisMeter server." })); return; }
    const hours = d.classes.reduce((n, c) => n + c.hours, 0), kills = d.classes.reduce((n, c) => n + c.kills, 0);
    view.append(el("div", { class: "tiles" }, [tile("Sessions", num(d.classes.reduce((n, c) => n + c.sessions, 0))),
      tile("Hours", num(hours)), tile("Kills", num(kills)), tile("Days", String(d.days))]));
    const topKd = Math.max(...d.classes.map((c) => c.kd));
    view.append(el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Classes" }), el("span", { class: "sub", text: "best kill to death ratio first" })]),
      el("div", { class: "bd" }, [
        el("div", { class: "pv-row pv-head" }, ["Class", "Sessions", "K/D", "", "Kills an hour", "Damage a minute", "AP an hour", "Best streak"]
          .map((t, i) => el("span", { class: i > 0 && i !== 3 ? "n" : "", text: t, title: i === 5 ? "Median over sessions" : null }))),
        ...d.classes.map((c) => el("div", { class: "pv-row" + (c.sessions < PARSE_FROM ? " few" : ""), style: ccStyle(c.cls) || null }, [
          el("span", { class: "cp-cls" }, [classBadge(c.cls, INITIAL[c.cls]), el("span", { class: "nm", text: c.cls })]),
          el("span", { class: "n" }, [num(c.sessions), gradeEl(c.sessions)]),
          el("span", { class: "n b", text: c.kd.toFixed(2) }),
          el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${(c.kd / topKd) * 100}%` })]),
          el("span", { class: "n", text: c.killsPerHour.toFixed(1) }),
          el("span", { class: "n", text: num(c.dpm) }),
          el("span", { class: "n", text: num(c.apPerHour) }),
          el("span", { class: "n", text: String(c.longest) })]))])]));

    // each class against each: of the fights between them, the row class's share of the kills (50%: even)
    const names = d.classes.map((c) => c.cls).sort();
    const cell = (a, b) => { const v = (d.versus[a] || {})[b]; return v && v.kills + v.deaths ? v : null; };
    view.append(el("section", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Matchups" }), el("span", { class: "sub", text: "the row class's share of the kills between the two" })]),
      el("div", { class: "bd pv-wrap" }, [
        el("div", { class: "pv-grid", style: `grid-template-columns: 120px repeat(${names.length}, minmax(44px, 1fr))` }, [
          el("span", { class: "pv-corner", text: "vs" }),
          ...names.map((b) => el("span", { class: "pv-colh", title: b }, [classBadge(b, INITIAL[b])])),
          ...names.flatMap((a) => [el("span", { class: "pv-rowh", style: ccStyle(a) || null }, [classBadge(a, INITIAL[a]), el("span", { text: a })]),
            ...names.map((b) => {
              const v = cell(a, b);
              if (!v) return el("span", { class: "pv-c none", text: "—" });
              const share = v.kills / (v.kills + v.deaths), t = Math.round(share * 100);
              return el("span", { class: "pv-c", style: `--t:${(share - 0.5) * 2}`, text: `${t}%`,
                title: `${a} against ${b}: ${v.kills} kills, ${v.deaths} deaths` });
            })])]),
        el("div", { class: "legend" }, [el("span", { class: "it" }, [el("span", { class: "pv-k lo" }), "Loses more often"]),
          el("span", { class: "it" }, [el("span", { class: "pv-k mid" }), "Even"]),
          el("span", { class: "it" }, [el("span", { class: "pv-k hi" }), "Wins more often"])]),
        el("p", { class: "note", text: "Kills and deaths each player's game counted against foes of that class, over all sessions: small-group "
          + "and ranked fights alike. Few fights make a number rough; hover a cell for the counts." })])]));
  }

  // Wipe analysis (WCL's): where wipes ended, by the boss's health left in 10% bands, so a wall shows up
  function wipesBlock(w) {
    if (!w || !w.length) return null;
    const bins = Array.from({ length: 10 }, () => []);
    for (const [hp, secs] of w) bins[Math.min(9, Math.floor((hp ?? 0) / 10))].push(secs);
    const most = Math.max(...bins.map((b) => b.length)), counts = bins.map((b) => b.length).sort((x, y) => y - x);
    // a wall: one band with clearly the most (more than the next, and a third of them at least, from 5 wipes)
    const wall = w.length >= 5 && counts[0] > counts[1] && counts[0] >= w.length / 3 ? bins.findIndex((b) => b.length === most) : -1;
    return el("div", { class: "pw" }, [
      el("h4", { text: "Where wipes end" }),
      el("div", { class: "pw-bars", role: "img", "aria-label": "Wipes by the boss's health left" }, bins.map((b, i) => el("div", { class: "pw-col" + (i === wall ? " wall" : ""),
        title: `${b.length} wipe${b.length === 1 ? "" : "s"} with ${i * 10}–${i * 10 + 10}% left${b.length ? `, after ${mmss(b.sort((x, y) => x - y)[b.length >> 1])} (median)` : ""}` }, [
        el("span", { class: "pw-n", text: b.length ? String(b.length) : "" }),
        el("span", { class: "pw-bar", style: `height:${b.length ? Math.max(4, (b.length / most) * 100) : 0}%` })]))),
      el("div", { class: "pw-axis" }, Array.from({ length: 10 }, (_, i) => el("span", { text: `${i * 10}%` }))),
      el("p", { class: "note", text: `The boss's health left when each of the last ${w.length} wipe${w.length === 1 ? "" : "s"} ended.`
        + (wall >= 0 ? ` Most end with ${wall * 10}–${wall * 10 + 10}% left: the part of the fight to look at.` : "") })]);
  }

  // The boss's resistance to strong and perfect hits, as NotMeter estimates it from one player's fight, but pooled
  // over every log: the chance the game gave each hit against how often it came. The margin is 95%.
  function resistBlock(r) {
    if (!r) return null;
    const one = (label, x) => {
      if (!x) return null;
      const sure = x.resisted > x.margin;
      return el("div", { class: "rs-row" }, [
        el("span", { class: "rs-k", text: label }),
        el("span", { class: "rs-v" + (sure ? "" : " none"), text: sure ? `${x.resisted}% resisted` : "None measurable" }),
        el("span", { class: "rs-m", text: `±${x.margin}` }),
        el("span", { class: "rs-d", text: `${x.expected}% chance · ${x.seen}% landed` })]);
    };
    return el("div", { class: "rs" }, [
      el("h4", { text: "Resistance" }),
      one("Strong hits", r.strong), one("Perfect hits", r.perfect),
      el("p", { class: "note", text: `From ${num(r.hits)} direct hits by the uploaders of ${num(r.logs)} logs: the chance the game gave each hit `
        + "against how often it came. \"None measurable\" when the difference is within the margin of error (95%)." })]);
  }

  // -- records (AionFlex's hall of champions, WCL's speed rankings): each boss's best of everything ----------
  // From the public logs (the server's /v1/records.json: fastest kill, party DPS, one player's DPS, the
  // biggest hit) and, where a boss has no logged kill, from its rankings (fastest ranked kill, top DPS).
  async function viewRecords(view) {
    view.append(el("h1", { text: "Records" }),
      el("p", { class: "lead", text: "The fastest kill, the highest party DPS, the highest DPS of one player and the biggest single hit on every boss. "
        + "A record set in the last 7 days is marked new." }));
    const [rec, all] = await Promise.all([apiJSON("v1/records.json").catch(() => null), bossIndex()]);
    const ranked = all.filter((b) => b.ranked);
    const docs = await Promise.all(ranked.map((b) => loadRanks(b.npc)));
    const byNpc = new Map(((rec && rec.bosses) || []).map((b) => [b.npc, b]));
    const week = Date.now() / 1000 - 7 * 86400;
    const ymd = (w) => (typeof w === "number" ? new Date(w * 1000).toLocaleDateString() : w ? new Date(w + "T12:00:00").toLocaleDateString() : "");
    const isNew = (w) => typeof w === "number" ? w >= week : w && Date.parse(w) / 1000 >= week;
    const rows = [];
    const seen = new Set();
    for (const b of (rec && rec.bosses) || []) { rows.push({ npc: b.npc, name: b.name, logged: b }); seen.add(b.npc); }
    ranked.forEach((b, i) => {
      const d = docs[i];
      if (!d) return;
      let top = null, cls = "";
      for (const [c, list] of Object.entries(d.top || {})) for (const r of list) if (r.name && (!top || r.dps > top.dps)) { top = r; cls = c; }
      const entry = { fast: d.fastest && d.fastest[0], top: top && { ...top, cls } };
      if (seen.has(b.npc)) rows.find((r) => r.npc === b.npc).ranked = entry;
      else rows.push({ npc: b.npc, name: b.name || d.name || `Boss ${b.npc}`, ranked: entry, kills: b.fights });
    });
    if (!rows.length) { view.append(el("p", { class: "muted", text: "No kills yet." })); return; }

    const newTag = (w) => isNew(w) ? el("span", { class: "rec-new", text: "New" }) : null;
    const person = (x, cls) => x && x.name ? el("a", { class: "rec-who", href: DMLog.charHref(x.server, x.name), style: ccStyle(CLS[cls] || cls) || null },
      [classBadge(CLS[cls] || cls, INITIAL[cls]), el("span", { class: "nm", text: x.name })])
      : el("span", { class: "rec-who" }, [cls ? classBadge(CLS[cls] || cls, INITIAL[cls]) : null, el("span", { class: "faint", text: "Anonymous" })]);
    const line = (label, value, sub, extra, when, href) => el(href ? "a" : "div", { class: "rec-line", href: href || null }, [
      el("span", { class: "rec-k", text: label }),
      el("span", { class: "rec-v" }, [el("b", { text: value }), sub ? el("span", { class: "faint", text: ` ${sub}` }) : null]),
      el("span", { class: "rec-x" }, [extra]),
      el("span", { class: "rec-w" }, [newTag(when), el("span", { text: ymd(when) })]),
    ]);
    const card = (r) => {
      const L = r.logged, R = r.ranked || {};
      const lines = [];
      const fast = L ? L.fastest : null, rfast = R.fast;
      if (fast && (!rfast || fast.secs <= rfast.secs)) lines.push(line("Fastest kill", mmss(fast.secs), `· ${fast.players} player${fast.players === 1 ? "" : "s"}`, null, fast.when, `#/log/${fast.log}`));
      else if (rfast) lines.push(line("Fastest kill", mmss(rfast.secs), "ranked", el("span", { class: "rec-cls" }, (rfast.classes || []).slice(0, 8).map((c) => classBadge(CLS[c] || c, INITIAL[c]))), rfast.when));
      if (L && L.party) lines.push(line("Party DPS", num(L.party.dps), "", null, L.party.when, `#/log/${L.party.log}`));
      const top = L && L.dps, rtop = R.top;
      if (top && (!rtop || top.dps >= rtop.dps)) lines.push(line("Player DPS", num(top.dps), "", person(top, top.cls), top.when, `#/log/${top.log}`));
      else if (rtop) lines.push(line("Player DPS", num(rtop.dps), "ranked", person(rtop, rtop.cls), rtop.when, rtop.log ? `#/log/${rtop.log}` : null));
      if (L && L.hit) lines.push(line("Biggest hit", num(L.hit.amount), L.hit.skill ? `· ${L.hit.skill}` : "", person(L.hit, L.hit.cls), L.hit.when, `#/log/${L.hit.log}`));
      return withArt(el("section", { class: "rec-card" }, [
        el("a", { class: "rec-hd", href: `#/boss/${r.npc}` }, [bossPic(r.npc, "rec-pic") || el("span", { class: "bpic rec-pic none" }),
          el("span", { class: "rec-nm" }, [el("b", { text: r.name }), el("span", { class: "faint", text: L ? `${num(L.kills)} logged kills` : `${num(r.kills || 0)} ranked kills` })])]),
        el("div", { class: "rec-body" }, lines),
      ]), r.npc);
    };
    const fresh = rows.flatMap((r) => [r.logged && r.logged.fastest, r.logged && r.logged.party, r.logged && r.logged.dps, r.logged && r.logged.hit]).filter((x) => x && isNew(x.when)).length;
    view.append(el("div", { class: "rec-sum" }, [el("b", { text: String(fresh) }), ` record${fresh === 1 ? "" : "s"} set in the last 7 days, over ${rows.length} boss${rows.length === 1 ? "" : "es"}.`]));
    view.append(el("div", { class: "rec-grid" }, rows.map(card)));
    view.append(el("p", { class: "note", text: "Party DPS, player DPS and biggest hits come from public logs (kills only); a boss with no public kill shows its ranked "
      + "runs instead. A name whose owner took it off shows as Anonymous: the record still stands." }));
  }

  // -- rankings landing ----------------------------------------------------------------
  async function viewRankings(view, part) {
    view.append(
      el("h1", { text: "Rankings" }),
      el("p", { class: "lead", text: "Public ranked parses, by boss. DPS percentiles per class and "
        + "combat-power bracket, the fastest kills, and the best run of every character." }),
    );
    const ranked = (await bossIndex()).filter((b) => b.ranked);
    if (!ranked.length) { view.append(el("p", { class: "muted", text: "No ranked bosses yet." })); return; }
    const docs = await Promise.all(ranked.map((b) => loadRanks(b.npc)));
    view.append(rankTable(ranked, docs));
    view.append(el("div", { class: "legend-row" }, [pzLegend()]));
    const stars = await getJSON("allstars.json.gz").catch(() => null);
    if (stars) { const sp = allStars(stars); sp.dataset.anchor = "allstars"; view.append(sp); }
  }

  // every ranked boss in one table, as WCL's zone rankings: a filter bar over it (dungeon, difficulty, a name, the order)
  function bestOf(doc) {
    let best = null, cls = "";
    for (const [c, list] of Object.entries((doc && doc.top) || {})) for (const r of list) if (r.name && (!best || r.dps > best.dps)) { best = r; cls = c; }
    return best ? { ...best, cls } : null;
  }
  // the part of a difficulty that tells same-named bosses apart: "Conquest [Normal]" -> "Normal", "Stage 4" stays
  const tierShort = (t) => (t.match(/\[(.+?)\]/) || [])[1] || t;
  function rankTable(ranked, docs) {
    const rows = ranked.map((b, i) => {
      const d = docs[i] || {};
      const where = (b.where || d.where || "").split(",");
      return { b, name: b.name || d.name || `Boss ${b.npc}`, place: where[0].trim() || "Other", tier: where.slice(1).join(",").trim(),
        best: bestOf(d), classes: Object.keys(d.top || {}).length };
    });
    const places = [...new Set(rows.map((r) => r.place))].sort();
    const tiers = [...new Set(rows.map((r) => r.tier).filter(Boolean))].sort();
    const f = { place: "", tier: "", q: "", sort: "kills" };
    const sel = (label, key, opts) => el("label", { class: "fl" }, [el("span", { text: label }),
      el("select", { onchange: (e) => { f[key] = e.target.value; draw(); } }, opts.map(([v, t]) => el("option", { value: v, text: t })))]);
    const find = el("input", { type: "search", placeholder: "Find a boss", "aria-label": "Find a boss" });
    find.addEventListener("input", () => { f.q = find.value.trim().toLowerCase(); draw(); });
    const bar = el("div", { class: "filters" }, [
      sel("Dungeon", "place", [["", "All dungeons"], ...places.map((p) => [p, p])]),
      tiers.length ? sel("Difficulty", "tier", [["", "Any"], ...tiers.map((t) => [t, t])]) : null,
      sel("Sort", "sort", [["kills", "Most kills"], ["fast", "Fastest kill"], ["dps", "Best DPS"], ["name", "Name"]]),
      el("label", { class: "fl grow" }, [el("span", { text: "Boss" }), find]),
    ]);
    const body = el("div", { class: "rt-body" });
    const count = el("span", { class: "sub" });
    function draw() {
      let list = rows.filter((r) => (!f.place || r.place === f.place) && (!f.tier || r.tier === f.tier) && (!f.q || r.name.toLowerCase().includes(f.q)));
      const by = { kills: (a, c) => c.b.fights - a.b.fights, fast: (a, c) => (a.b.fastest || 1e9) - (c.b.fastest || 1e9),
        dps: (a, c) => ((c.best && c.best.dps) || 0) - ((a.best && a.best.dps) || 0), name: (a, c) => a.name.localeCompare(c.name) };
      list = list.slice().sort(by[f.sort]);
      count.textContent = `${list.length} of ${rows.length} bosses`;
      body.replaceChildren(...(list.length ? list.map((r) => el("a", { class: "rt-row", href: `#/boss/${r.b.npc}` }, [
        el("span", { class: "rt-boss" }, [bossPic(r.b.npc, "rt-pic") || el("span", { class: "bpic rt-pic none" }),
          el("span", { class: "rt-nm" }, [el("b", { text: r.name }),
            el("span", { class: "rt-nl" }, [r.tier ? el("i", { class: "rt-tier", text: tierShort(r.tier), title: r.tier }) : null,
              el("span", { class: "faint", text: [r.place, r.tier.replace(/\s*\[.+?\]/, "")].filter(Boolean).join(" · ") })].filter(Boolean))])]),
        el("span", { class: "n", text: num(r.b.fights) }),
        el("span", { class: "n", text: r.b.fastest ? mmss(r.b.fastest) : "—" }),
        r.best ? el("span", { class: "rt-who", style: ccStyle(CLS[r.best.cls] || r.best.cls) || null }, [classBadge(CLS[r.best.cls] || r.best.cls, INITIAL[r.best.cls]),
          el("span", { class: "nm", text: r.best.name })]) : el("span", { class: "faint", text: "—" }),
        el("span", { class: "n b", text: r.best ? num(r.best.dps) : "—" }),
        el("span", { class: "n rt-cls", text: `${r.classes}` }),
      ])) : [el("p", { class: "muted pad", text: "No boss matches." })]));
    }
    draw();
    return el("section", { class: "panel rt" }, [
      el("div", { class: "hd" }, [el("span", { text: "Ranked bosses" }), count]),
      bar,
      el("div", { class: "rt-row rt-head" }, [el("span", { text: "Boss" }), el("span", { class: "n", text: "Kills" }), el("span", { class: "n", text: "Fastest" }),
        el("span", { text: "Best run" }), el("span", { class: "n", text: "DPS" }), el("span", { class: "n rt-cls", text: "Classes" })]),
      body]);
  }

  // WCL's all stars: points over every ranked boss (each boss gives the parse of the character's best run)
  function allStars(doc) {
    const bosses = Object.keys(doc.bosses || {});
    const classes = Object.keys(doc.classes || {}).sort();
    let cls = "", shown = 25;
    const body = el("div", { class: "bd" });
    const tabs = el("div", { class: "tabs" }, ["", ...classes].map((c) => el("button", { class: "tab" + (c === cls ? " on" : ""), "data-c": c,
      onclick: () => { cls = c; shown = 25; draw(); } }, c ? [classIcon(CLS[c] || c),
        el("span", { text: CLS[c] || c })] : [el("span", { text: "Every class" })])));
    const cols = `26px minmax(150px, 1.4fr) 70px ${bosses.map(() => "52px").join(" ")}`;
    function draw() {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      const region = regionPref.get();
      const src = region !== "" && doc.regions ? doc.regions[region] || { classes: {}, all: [] } : doc;  // the group's own lists
      const rows = (cls ? (src.classes[cls] || []).map((r) => ({ ...r, cls })) : src.all || []).filter((r) => inRegion(r.server, region));
      body.replaceChildren(el("div", { class: "as-wrap" }, [el("div", { class: "as" }, [
        el("div", { class: "as-row as-head", style: `grid-template-columns:${cols}` }, [el("span"), el("span", { text: "Character" }),
          el("span", { class: "n", text: "Points" }),
          ...bosses.map((b) => el("span", { class: "n as-b", title: doc.bosses[b] }, [bossPic(b, "as-pic")]))]),
        ...rows.slice(0, shown).map((r, i) => el("div", { class: "as-row", style: `grid-template-columns:${cols}` }, [
          el("span", { class: "rank" }, [rankPic(i + 1, rows.length)]),
          el("a", { class: "as-who", href: DMLog.charHref(r.server, r.name), style: ccStyle(CLS[r.cls] || r.cls) || null }, [classBadge(CLS[r.cls] || r.cls, INITIAL[r.cls]),
            el("span", { class: "nm", text: r.name }), el("span", { class: "muted", text: `· ${srvLabel(r.server)}` })]),
          el("span", { class: "n b", text: r.points.toFixed(1) }),
          ...bosses.map((b) => el("span", { class: "n" }, [r.bosses[b] != null ? parseEl(Math.floor(r.bosses[b]), doc.bosses[b]) : el("span", { class: "faint", text: "—" })]))])),
      ])]), rows.length > shown ? el("button", { class: "btn more", text: `Show more (${rows.length - shown})`, onclick: () => { shown += 25; draw(); } }) : null,
      el("p", { class: "note", text: `Each ranked boss gives a character the parse of their best run on it (0–100: the share of their class's `
        + `ranked kills it beat), so ${doc.most} points is the most there is. Names that are off are left out.` }));
    }
    draw();
    return el("div", { class: "panel", style: "margin-top:22px" }, [
      el("div", { class: "hd" }, [el("span", { text: "All stars" }), el("span", { class: "sub", text: "points over every ranked boss" }),
        el("span", { class: "spacer" }), regionSelect(() => { shown = 25; draw(); })]),
      el("div", { class: "bd tabs-bd" }, [tabs]), body]);
  }

  // -- boss detail + leaderboard -------------------------------------------------------
  async function viewBoss(view, npcStr) {
    const npc = npcStr;
    const [doc, index] = await Promise.all([loadRanks(npc), bossIndex()]);
    const entry = index.find((b) => String(b.npc) === String(npc)) || {};
    const name = (doc && doc.name) || entry.name || `Boss ${npc}`;
    const where = doc && doc.where;

    view.append(el("div", { class: "crumbs" }, [
      el("a", { href: "#/rankings", text: "Rankings" }), document.createTextNode(" › "),
      el("span", { text: name }),
    ]));

    const head = el("div", { class: "boss-head" }, [
      bossPic(npc, "head-pic"),
      el("div", {}, [el("h1", { text: name }), where ? el("div", { class: "where", text: where }) : null]),
    ]);
    withArt(head, npc);
    if (entry.enrage) head.append(el("span", { class: "badge enrage", text: `⏱ Enrage ${mmss(entry.enrage)}` }));
    view.append(head);
    if (!(doc && doc.name) && !entry.name) {  // a boss only its logs name (no ranked kills, no guide): their name and dungeon
      apiJSON(`v1/logs/boss/${npc}.json`).then((d) => {
        const l = (d.logs || [])[0];
        if (!l || !l.boss.name) return;
        head.querySelector("h1").textContent = l.boss.name;
        view.querySelector(".crumbs span:last-child").textContent = l.boss.name;
        if (l.place && !head.querySelector(".where")) head.querySelector("h1").after(el("div", { class: "where", text: l.place }));
      }).catch(() => {});
    }

    // the mechanics replay lives on its own page: it needs the boss guide and players' shared pulls
    if (entry.pulled && entry.guide) view.append(el("div", { class: "cta-row" }, [
      el("a", { class: "cta", href: `boss.html?npc=${npc}` }, [
        el("span", { class: "ic", text: "▶" }),
        el("span", {}, [el("b", { text: "Watch mechanics replay" }),
          el("span", { class: "sub", text: "Boss cast timeline & what kills groups" })]),
      ]),
    ]));

    const logsP = DMLog.logsPanel(`v1/logs/boss/${npc}.json`, "Logs");
    const pulls = await pullStats(npc);
    if (pulls) view.append(pulls);
    const deathsHere = el("div");
    view.append(deathsHere);
    killersPanel(npc).then((p) => p && deathsHere.replaceWith(p));
    if (!doc) {
      view.append(el("div", { class: "panel" }, [el("div", { class: "bd" },
        [el("p", { class: "muted", text: "No ranked parses for this boss yet." })])]));
      const heal = await healingPanel(npc);
      if (heal) view.append(heal);
      view.append(await logsP);
      return;
    }

    // tiles
    const classesRanked = Object.keys(doc.top).filter((c) => (doc.top[c] || []).length).length;
    view.append(el("div", { class: "tiles" }, [
      tile("Fights ranked", num(doc.fights)),
      tile("Fastest kill", doc.fastest[0] ? mmss(doc.fastest[0].secs) : "—"),
      tile("Classes ranked", String(classesRanked)),
      entry.skills != null ? tile("Notable casts", String(entry.skills)) : null,
    ]));

    // leaderboard panel (class tabs + period toggle drive an inner re-render)
    const board = el("div", { class: "bd" });
    const classes = Object.keys(doc.top).filter((c) => (doc.top[c] || []).length)
      .sort((a, b) => (doc.top[b][0]?.dps || 0) - (doc.top[a][0]?.dps || 0));
    let cls = classes[0];
    let period = "all";

    const tabs = el("div", { class: "tabs" }, classes.map((c) =>
      el("button", { class: "tab" + (c === cls ? " on" : ""), "data-c": c,
        onclick: () => { cls = c; sync(); } }, [classIcon(CLS[c] || c),
        el("span", { text: CLS[c] || c }), tabTrend((doc.trend || {})[c])])));
    function tabTrend(t) {
      if (!t || t.verdict === "inconclusive") return null;
      return el("span", { class: `tr ${t.verdict}`, text: t.verdict === "up" ? "▲" : "▼",
        title: `${t.verdict === "up" ? "Up" : "Down"} ${t.change > 0 ? "+" : ""}${t.change}% this week (the same ${t.n} characters)` });
    }
    const periods = el("div", { class: "seg" }, [
      segBtn("all", "All-time"), segBtn("week", "Last 7 days"),
    ]);
    function segBtn(id, label) {
      return el("button", { class: "seg-b" + (id === period ? " on" : ""), "data-p": id, text: label,
        onclick: () => { period = id; sync(); } });
    }
    const buildLink = el("a", { class: "hd-link", href: `#/builds/${npc}/${cls}`, text: `${cls} build ›` });
    function sync() {
      buildLink.href = `#/builds/${npc}/${cls}`; buildLink.textContent = `${cls} build ›`;
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      for (const s of periods.children) s.classList.toggle("on", s.dataset.p === period);
      renderBoard(board, doc, cls, period);
    }
    const regionPick = regionSelect(() => sync());

    view.append(el("div", { class: "panel" }, [
      el("div", { class: "hd" }, [
        el("span", { text: "Leaderboard" }),
        el("span", { class: "sub", text: "best run per character" }),
        el("span", { class: "spacer" }), buildLink, regionPick, periods,
      ]),
      el("div", { class: "bd tabs-bd" }, [tabs]),
      board,
    ]));
    renderBoard(board, doc, cls, period);

    view.append(classStats(doc));
    const healHere = el("div");
    view.append(healHere);
    healingPanel(npc).then((p) => p && healHere.replaceWith(p));

    // fastest kills
    view.append(el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Fastest kills" })]),
      el("div", { class: "bd" }, [el("div", { class: "fastest" }, doc.fastest.slice(0, 8).map((f, i) =>
        el(f.log ? "a" : "div", { class: "frow" + (f.log ? " linked" : ""), href: f.log ? `#/log/${f.log}` : null }, [
          el("span", { class: "rank" }, [rankPic(i + 1, doc.fastest.length)]),
          el("span", { class: "ft", text: mmss(f.secs) }),
          el("span", { class: "comp" }, f.classes.map((c) =>
            classBadge(CLS[c] || c, INITIAL[c]))),
          el("span", { class: "when", text: f.when }),
          el("span", { class: "lk", text: f.log ? "View log ›" : "" }),
        ])))]),
    ]));
    view.append(await logsP);
  }

  // what kills players on the boss, over its latest public logs: each ability's deaths, and the wipes it began
  async function killersPanel(npc) {
    const d = await apiJSON(`v1/logs/deaths/${npc}.json`).catch(() => null);
    if (!d || !d.abilities.length) return null;
    const top = d.abilities[0].deaths;
    const rows = d.abilities.slice(0, 15).map((a) => el("div", { class: "kl" }, [
      el("span", { class: "kl-nm" }, [skillPic(a.skill, false), el("span", { text: a.name })]),
      el("span", { class: "n b", text: num(a.deaths) }),
      el("span", { class: "kl-bar" }, [el("span", { style: `width:${Math.max(2, (a.deaths / top) * 100)}%` })]),
      el("span", { class: "n", text: `${Math.round((a.deaths / d.deaths) * 100)}%` }),
      el("span", { class: "n", text: a.first ? num(a.first) : "—", title: "Wipes in which it killed first" }),
      el("span", { class: "n kl-x", text: `${a.pulls} of ${d.logs}` }),
      el("span", { class: "n muted kl-x", text: mmss(a.at) })]));
    const where = deathMap(d, npc);
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "What kills players" }),
        el("span", { class: "sub", text: `${num(d.deaths)} deaths in the latest ${num(d.logs)} logs, ${num(d.wipes)} of them wipes` })]),
      where, el("div", { class: "bd" }, [el("div", { class: "kl kl-head" }, [el("span", { text: "Ability" }), el("span", { class: "n", text: "Deaths" }),
        el("span", { class: "kl-bar" }), el("span", { class: "n", text: "Share" }), el("span", { class: "n", title: "Wipes in which it killed first" }, [el("span", { class: "rp-long", text: "Wipes begun" }), el("span", { class: "rp-brief", text: "Began" })]),
        el("span", { class: "n kl-x", text: "Pulls" }), el("span", { class: "n kl-x", text: "Typically", title: "The median time of its deaths into the pull" })]),
      ...rows, el("p", { class: "note", text: "From the public logs of this boss: every death by the ability that dealt the killing blow. "
        + "Wipes begun: the wipes whose first death it was, the mechanic to learn first." })])]);
  }

  // where on the arena players die: every placed death of the latest logs over the boss's map, the top abilities in
  // their own colours (fixed order, by deaths), a glow where they pile up. A chip isolates one ability.
  const SPOT_HUES = ["--k1", "--k2", "--k3", "--k4", "--k5"];
  function deathMap(d, npc) {
    const S = (d.spots || []).filter((s) => isFinite(s[0]) && isFinite(s[1]));
    if (S.length < 3) return null;
    const keys = d.abilities.slice(0, SPOT_HUES.length).map((a) => a.skill), name = new Map(d.abilities.map((a) => [a.skill, a.name]));
    const slot = (sk) => { const i = keys.indexOf(sk); return i < 0 ? -1 : i; };
    const xs = S.map((s) => s[0]).sort((a, b) => a - b), ys = S.map((s) => s[1]).sort((a, b) => a - b);
    const q = (v, f) => v[Math.floor((v.length - 1) * f)];  // stray deaths far off don't shrink the rest
    let x0 = q(xs, .02), x1 = q(xs, .98), y0 = q(ys, .02), y1 = q(ys, .98);
    const pad = 10, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = Math.max(20, (x1 - x0) / 2 + pad, ((y1 - y0) / 2 + pad) / .62);
    x0 = cx - half; x1 = cx + half; y0 = cy - half * .62; y1 = cy + half * .62;
    const W = x1 - x0, H = y1 - y0, r = Math.max(.8, W / 120);
    const svg = svgEl("svg", { class: "dm-map", viewBox: `${x0} ${y0} ${W} ${H}`, role: "img",
      "aria-label": `Where players died: ${S.length} deaths placed on the arena` });
    const m = mapOf(d.map, npc);
    if (m) { const [mx, my, mw, mh] = m.rect; svg.append(svgEl("image", { href: m.src, x: mx, y: my, width: mw, height: mh, class: "dm-ground", preserveAspectRatio: "none" })); }
    const grid = svgEl("g", { class: "dm-grid" });
    // past the box on every side: a wide screen letterboxes the view, and the grid fills it
    for (let x = Math.ceil((x0 - W) / 10) * 10; x <= x1 + W; x += 10) grid.append(svgEl("line", { x1: x, x2: x, y1: y0 - H, y2: y1 + H }));
    for (let y = Math.ceil((y0 - H) / 10) * 10; y <= y1 + H; y += 10) grid.append(svgEl("line", { x1: x0 - W, x2: x1 + W, y1: y, y2: y }));
    const fid = `dmglow${npc}`;
    const defs = svgEl("defs"), blur = svgEl("filter", { id: fid, x: "-20%", y: "-20%", width: "140%", height: "140%" });
    blur.append(svgEl("feGaussianBlur", { stdDeviation: r * 2.2 })); defs.append(blur);
    const glow = svgEl("g", { class: "dm-glow", filter: `url(#${fid})` }), dots = svgEl("g", { class: "dm-dots" });
    svg.append(defs, grid, glow, dots);
    const tip = el("div", { class: "dm-tip", hidden: true });
    let only = null;
    function draw() {
      glow.replaceChildren(); dots.replaceChildren();
      for (const s of S) {
        const k = slot(s[2]); if (only != null && k !== only) continue;
        glow.append(svgEl("circle", { cx: s[0], cy: s[1], r: r * 2.4 }));
      }
      // the top ability drawn last, on top; a wipe's first death wears a ring
      const order = S.filter((s) => only == null || slot(s[2]) === only).sort((a, b) => (slot(b[2]) + 10) % 10 - (slot(a[2]) + 10) % 10);
      for (const s of order) {
        const k = slot(s[2]);
        const c = svgEl("circle", { cx: s[0], cy: s[1], r: s[3] ? r * 1.35 : r, class: `dm-dot${s[3] ? " first" : ""}`,
          style: `--dc:var(${k < 0 ? "--k0" : SPOT_HUES[k]})` });
        c._s = s; dots.append(c);
      }
      for (const b of chips.children) b.classList.toggle("on", only == null || +b.dataset.k === only);
    }
    const chips = el("div", { class: "dm-chips" }, [...keys.map((sk, i) => el("button", { class: "dm-chip", "data-k": i, style: `--dc:var(${SPOT_HUES[i]})`,
      title: "Show only this ability; again for all", onclick: () => { only = only === i ? null : i; draw(); } },
    [el("i"), skillPic(sk, false), el("span", { text: name.get(sk) || "Unknown" }), el("b", { text: num(S.filter((s) => s[2] === sk).length) })])),
    ...(S.some((s) => slot(s[2]) < 0) ? [el("button", { class: "dm-chip", "data-k": -1, style: "--dc:var(--k0)", onclick: () => { only = only === -1 ? null : -1; draw(); } },
      [el("i"), el("span", { text: "Other" }), el("b", { text: num(S.filter((s) => slot(s[2]) < 0).length) })])] : [])]);
    const box = el("div", { class: "dm-box" }, [svg, tip]);
    svg.addEventListener("pointermove", (e) => {
      const t = e.target._s;
      if (!t) { tip.hidden = true; return; }
      const b = box.getBoundingClientRect();
      tip.replaceChildren(el("b", { text: name.get(t[2]) || "Unknown" }), el("span", { text: `${mmss(t[4])} into the pull${t[3] ? " · began a wipe" : ""}` }));
      tip.hidden = false;
      tip.style.left = `${Math.min(e.clientX - b.left + 12, b.width - 190)}px`; tip.style.top = `${e.clientY - b.top + 12}px`;
    });
    svg.addEventListener("pointerleave", () => { tip.hidden = true; });
    draw();
    return el("div", { class: "bd dm" }, [el("div", { class: "dm-hd" }, [el("b", { text: "Where they die" }),
      el("span", { class: "muted", text: `${num(S.length)} deaths placed from replays · 10 m grid · ringed: the first death of a wipe` })]),
    chips, box]);
  }

  // Warcraft Logs' healing rankings, from the public logs: each character's best HPS in a kill of the boss, by class
  async function healingPanel(npc) {
    const d = await apiJSON(`v1/logs/healing/${npc}.json`).catch(() => null);
    if (!d || !d.top.length) return null;
    const classes = [...new Set(d.top.map((r) => r.class).filter(Boolean))]
      .sort((a, b) => Math.max(...d.top.filter((r) => r.class === b).map((r) => r.hps)) - Math.max(...d.top.filter((r) => r.class === a).map((r) => r.hps)));
    let cls = ["Cleric", "Chanter"].find((c) => classes.includes(c)) || "";
    const body = el("div", { class: "bd" });
    const tabs = el("div", { class: "tabs" }, ["", ...classes].map((c) => el("button", { class: "tab", "data-c": c, onclick: () => { cls = c; draw(); } },
      c ? [classIcon(c), el("span", { text: c })] : [el("span", { text: "Everyone" })])));
    const k = (v) => v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : num(v);
    function draw() {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      const list = d.top.filter((r) => !cls || r.class === cls).slice(0, 25), top = list.length ? list[0].hps : 1;
      body.replaceChildren(el("div", { class: "hl-list" }, [el("div", { class: "hl hl-head" }, [el("span", { class: "r", text: "#" }), el("span", { text: "Character" }),
        el("span", { class: "n", text: "HPS" }), el("span", { class: "hl-bar" }), el("span", { class: "n hl-x", text: "Kill time" }), el("span", { class: "n hl-x", text: "Date" })]),
      ...list.map((r, i) => el("div", { class: "hl" }, [el("span", { class: "r", text: String(i + 1) }),
        el("a", { class: "hl-who", href: DMLog.charHref(r.server, r.name), style: ccStyle(r.class) || null }, [classBadge(r.class, INITIAL[r.class]), el("span", { text: r.name })]),
        el("a", { class: "n b", href: `#/log/${r.log}`, title: "Open the log", text: k(r.hps) }),
        el("span", { class: "hl-bar" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (r.hps / top) * 100)}%;${ccStyle(r.class)}` })]),
        el("span", { class: "n muted hl-x", text: mmss(r.secs) }),
        el("span", { class: "n muted hl-x", text: new Date(r.start * 1000).toLocaleDateString() })]))]),
      el("p", { class: "note", text: `From ${num(d.kills)} logged kill${d.kills === 1 ? "" : "s"}: each character's best healing per second, names on only. `
        + "Ranked kills carry no healing, so this list is the logs'." }));
    }
    draw();
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Healing" }), el("span", { class: "sub", text: "best HPS per character, from the logs" })]),
      el("div", { class: "bd tabs-bd" }, [tabs]), body]);
  }

  // WCL's statistics: every class's spread of ranked DPS on the boss, as a box per class
  // (P25–P75, the median marked, whiskers P10–P95), by period and combat-power bracket
  function classStats(doc) {
    const brackets = [...new Map((doc.groups || []).filter((g) => g.cp).map((g) => [g.cp.join("-"), g.cp])).values()].sort((a, b) => a[0] - b[0]);
    let period = "all", cp = null;
    const body = el("div", { class: "bd" });
    const seg = el("div", { class: "seg" }, [["all", "All-time"], ["week", "Last 7 days"]].map(([k, label]) =>
      el("button", { class: "seg-b" + (k === period ? " on" : ""), "data-p": k, text: label, onclick: () => { period = k; draw(); } })));
    const pick = brackets.length ? el("select", { class: "srv", "aria-label": "Combat power", onchange: (e) => { cp = e.target.value || null; draw(); } },
      [el("option", { value: "", text: "Any CP" }), ...brackets.map((b) => el("option", { value: b.join("-"), text: `${num(b[0])}–${num(b[1])} CP` }))]) : null;
    const k = (v) => v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : num(v);
    function draw() {
      for (const b of seg.children) b.classList.toggle("on", b.dataset.p === period);
      const gs = (doc.groups || []).filter((g) => g.period === period && (cp ? g.cp && g.cp.join("-") === cp : g.cp === null) && g.n > 0 && g.p)
        .sort((a, b) => b.p[50] - a.p[50]);
      body.replaceChildren();
      if (!gs.length) { body.append(el("p", { class: "muted", text: "Too few ranked kills yet: a class shows here once it has enough kills for a fair spread." })); return; }
      const top = Math.max(...gs.map((g) => g.p[95])) * 1.04, X = (v) => `${(v / top) * 100}%`;
      const ticks = [0, .25, .5, .75, 1].map((f) => top * f);
      body.append(el("div", { class: "cs-st" }, [
        el("div", { class: "st-row st-head" }, [el("span", { text: "Class" }), el("span", { class: "st-axis" },
          ticks.map((v, i) => el("span", { style: `left:${(i / 4) * 100}%`, text: k(v) }))), el("span", { class: "n", text: "Median" }),
          el("span", { class: "n", text: "Top 5%" }), el("span", { class: "n", text: "Kills" })]),
        ...gs.map((g) => {
          const p = g.p, few = g.n < PARSE_FROM;
          const row = el("div", { class: "st-row" + (few ? " few" : "") }, [
            el("span", { class: "st-cls" }, [classBadge(CLS[g.cls] || g.cls, INITIAL[g.cls]), el("span", { text: CLS[g.cls] || g.cls })]),
            el("span", { class: "st-plot" }, [
              ...[.25, .5, .75].map((f) => el("i", { class: "st-grid", style: `left:${f * 100}%` })),
              el("i", { class: "st-wh", style: `left:${X(p[10])};width:calc(${X(p[95])} - ${X(p[10])})` }),
              el("i", { class: "st-box", style: `left:${X(p[25])};width:calc(${X(p[75])} - ${X(p[25])})` }),
              el("i", { class: "st-med", style: `left:${X(p[50])}` })]),
            el("span", { class: "n b", text: k(p[50]) }), el("span", { class: "n", text: k(p[95]) }),
            el("span", { class: "n" }, [num(g.n), gradeEl(g.n)])]);
          row.addEventListener("mousemove", (ev) => showTip(ev, `<div class="tt">${CLS[g.cls] || g.cls} · ${num(g.n)} kills</div>`
            + [[95, "Top 5%"], [75, "Top 25%"], [50, "Median"], [25, "Bottom 25%"], [10, "Bottom 10%"]]
              .map(([q, l]) => `<div class="row">${l} <b>${num(p[q])}</b></div>`).join("")
            + (few ? `<div class="row">Few kills: a rough guide</div>` : "")));
          row.addEventListener("mouseleave", () => hideTip());
          return row;
        }),
      ]), el("div", { class: "legend" }, [
        el("span", { class: "it" }, [el("span", { class: "st-k box" }), "Middle half of ranked kills"]),
        el("span", { class: "it" }, [el("span", { class: "st-k med" }), "Median"]),
        el("span", { class: "it" }, [el("span", { class: "st-k wh" }), "Bottom 10% to top 5%"])]));
    }
    draw();
    return el("div", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Class statistics" }), el("span", { class: "sub", text: "DPS of each class's ranked kills" }),
        el("span", { class: "spacer" }), pick, seg]), body]);
  }

  function renderBoard(host, doc, cls, period) {
    host.innerHTML = "";
    // a server group's own board when the server builds one (its top 20, not the world's top 20 filtered)
    const region = regionPref.get(), all = doc.top[cls] || [], own = region !== "" && doc.regions ? doc.regions[region] : null;
    const rows = own ? own[cls] || [] : all.filter((r) => inRegion(r.server, region));
    if (region !== "" && !rows.length) { host.append(el("p", { class: "muted", text: own ? `No ranked ${CLS[cls] || cls} runs on ${groupOf(region * 100).name} servers yet.` : `None of the top ${all.length} are on ${groupOf(region * 100).name} servers yet.` })); return; }
    const g = doc.groups.find((x) => x.cls === cls && x.cp === null && x.period === period);

    // top players — horizontal magnitude bars, one accent hue, value direct-labelled
    const max = rows.length ? rows[0].dps : 1;
    const list = el("div", { class: "lb", style: ccStyle(CLS[cls] || cls) || null });
    rows.forEach((r, i) => {
      list.append(el(r.log ? "a" : "div", { class: "lb-row" + (r.log ? " linked" : ""),
        href: r.log ? `#/log/${r.log}` : null, title: r.log ? "Open this run's combat log" : null }, [
        el("span", { class: "lb-rank" }, [rankPic(i + 1, g ? g.n : rows.length)]),
        el("span", { class: "lb-who" }, [
          r.name && r.server != null && !r.log
            ? el("a", { class: "lb-name", href: DMLog.charHref(r.server, r.name), text: r.name })
            : el("span", { class: "lb-name" + (r.name ? "" : " anon"), text: r.name || "Anonymous" }),
          r.server ? el("span", { class: "lb-srv", text: srvLabel(r.server) }) : null,
        ]),
        el("span", { class: "lb-cp", text: `${num(r.cp)} CP` }),
        el("span", { class: "lb-track" }, [
          el("span", { class: "lb-fill", style: `width:${Math.max(3, (r.dps / max) * 100)}%` })]),
        el("span", { class: "lb-dps", text: num(r.dps) }),
        el("span", { class: "lb-log", text: r.log ? "log ›" : "" }),
      ]));
    });

    const left = el("div", { class: "lb-wrap" }, [
      el("div", { class: "lb-head" }, [
        el("span", { class: "lb-rank" }), el("span", { class: "lb-who", text: "Player" }),
        el("span", { class: "lb-cp", text: "Combat power" }), el("span", { class: "lb-track" }),
        el("span", { class: "lb-dps", text: "DPS" }), el("span", { class: "lb-log" }),
      ]),
      rows.length ? list : el("p", { class: "muted", text: "No ranked runs for this class." }),
    ]);

    // distribution — single-series area+line of P0..P100, with a crosshair readout
    const right = el("div", { class: "dist" });
    right.append(el("div", { class: "dist-hd" }, [
      el("span", { text: `DPS distribution — ${CLS[cls] || cls}` }),
      el("span", { class: "sub", text: period === "week" ? "last 7 days · all CP" : "all-time · all CP" }),
    ]));
    if (g && g.p) right.append(distChart(g));
    else right.append(el("p", { class: "muted", style: "padding:8px 0",
      text: period === "week" ? "Not enough recent fights for a curve." : "Not enough fights for a curve." }));
    if (g) right.append(el("p", { class: "note", text: `${num(g.n)} ranked runs · median ${num(g.p[50])} DPS` }));

    host.append(el("div", { class: "lb-grid" }, [left, right]));
  }

  // percentile curve. x = percentile 0..100, y = DPS. One hue; hover crosshair reads "Pn".
  function distChart(g) {
    const W = 560, H = 240, padL = 52, padR = 16, padT = 14, padB = 26;
    const p = g.p, lo = p[0], hi = p[100] || 1, span = hi - lo || 1;
    const X = (pc) => padL + (pc / 100) * (W - padL - padR);
    const Y = (v) => padT + (1 - (v - lo) / span) * (H - padT - padB);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "distsvg", role: "img",
      "aria-label": "DPS percentile distribution" });

    // y gridlines + labels (4 steps)
    const gy = svgEl("g", { class: "tl-grid" });
    const gyt = svgEl("g", { class: "tl-axis" });
    for (let i = 0; i <= 3; i++) {
      const v = lo + (span * i) / 3, y = Y(v);
      gy.append(svgEl("line", { x1: padL, y1: y, x2: W - padR, y2: y }));
      const t = svgEl("text", { x: padL - 8, y: y + 3, "text-anchor": "end" }); t.textContent = num(v);
      gyt.append(t);
    }
    // x labels at a few percentiles
    for (const pc of [0, 25, 50, 75, 100]) {
      const t = svgEl("text", { x: X(pc), y: H - 8, "text-anchor": "middle" }); t.textContent = `P${pc}`;
      gyt.append(t);
    }
    svg.append(gy, gyt);

    // area + line
    let d = `M ${X(0)} ${Y(p[0])}`;
    for (let pc = 1; pc <= 100; pc++) d += ` L ${X(pc)} ${Y(p[pc])}`;
    svg.append(svgEl("path", { class: "dist-area", d: `${d} L ${X(100)} ${Y(lo)} L ${X(0)} ${Y(lo)} Z` }));
    svg.append(svgEl("path", { class: "dist-line", d }));

    // median marker
    svg.append(svgEl("line", { class: "dist-med", x1: X(50), y1: Y(p[50]), x2: X(50), y2: H - padB }));
    svg.append(svgEl("circle", { class: "dist-dot", cx: X(50), cy: Y(p[50]), r: 3.5 }));

    // crosshair + hover overlay
    const cross = svgEl("g", { class: "dist-cross", style: "opacity:0" });
    const cl = svgEl("line", { y1: padT, y2: H - padB });
    const cd = svgEl("circle", { r: 4 });
    cross.append(cl, cd); svg.append(cross);
    const hit = svgEl("rect", { x: padL, y: padT, width: W - padL - padR, height: H - padT - padB,
      fill: "transparent", style: "cursor:crosshair" });
    svg.append(hit);
    hit.addEventListener("mousemove", (ev) => {
      const r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) / r.width * W;
      let pc = Math.round(((px - padL) / (W - padL - padR)) * 100);
      pc = Math.max(0, Math.min(100, pc));
      cross.style.opacity = 1;
      cl.setAttribute("x1", X(pc)); cl.setAttribute("x2", X(pc));
      cd.setAttribute("cx", X(pc)); cd.setAttribute("cy", Y(p[pc]));
      showTip(ev, `<div class="tt">P${pc}</div><div class="row"><b>${num(p[pc])}</b> DPS</div>`
        + `<div class="row">beats ${pc}% of ranked runs</div>`);
    });
    hit.addEventListener("mouseleave", () => { cross.style.opacity = 0; hideTip(); });
    return svg;
  }



  // -- bits ----------------------------------------------------------------------------
  function tile(k, v, sub) { return el("div", { class: "tile" }, [el("div", { class: "k", text: k }),
    el("div", { class: "v", text: v }), sub ? el("div", { class: "s", text: sub }) : null]); }
  function showTip(ev, html) {
    tip.innerHTML = html; tip.classList.add("on");
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = ev.clientX + pad, y = ev.clientY + pad;
    if (x + w > innerWidth - 8) x = ev.clientX - w - pad;
    if (y + h > innerHeight - 8) y = ev.clientY - h - pad;
    tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${Math.max(8, y)}px`;
  }
  function hideTip() { if (tip) tip.classList.remove("on"); }

  // the header's search box: a name goes to #/search/<name>
  document.getElementById("find")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const box = e.target.querySelector("input"), q = box.value.trim();
    if (q) { location.hash = `#/search/${encodeURIComponent(q)}`; box.value = ""; box.blur(); }
  });

  addEventListener("hashchange", render);
  render();
  nextUp();
})();
