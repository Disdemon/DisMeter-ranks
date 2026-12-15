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
  function parts() { return (location.hash.replace(/^#/, "") || "/").split("/").filter(Boolean); }

  function markNav() {
    const path = "/" + parts().join("/");
    for (const a of nav.children) {
      const on = (a.dataset.match || "").split(" ").some((m) => m && path.startsWith(m));
      a.classList.toggle("on", on);
    }
  }

  // what log.js needs from the shell; cleanup is set by a view that runs (the replay player)
  const DM = { view: null, tile: (k, v) => tile(k, v), showTip: (e, h) => showTip(e, h), hideTip: () => hideTip(), cleanup: null };

  async function render() {
    if (DM.cleanup) { DM.cleanup(); DM.cleanup = null; }
    markNav();
    hideTip();
    const p = parts();
    const view = DM.view = el("div");  // this render's own: a slower one before it can't write into it
    host.replaceChildren(view);
    try {
      await loadGameArt();  // which game pictures exist (fetched once)
      const head = p[0] || "bosses";
      if (head === "bosses") await viewBosses(view);
      else if (head === "rankings") await viewRankings(view);
      else if (head === "boss") await viewBoss(view, p[1]);
      else if (head === "log" && p[2] === "replay") await DMLog.viewReplay(p[1], DM, p[3]);
      else if (head === "log") await DMLog.viewLog(p[1], DM);
      else if (head === "character") await DMLog.viewCharacter(p[1], p[2], DM);
      else if (head === "legion") await DMLog.viewLegion(p[1], p[2], DM);
      else if (head === "compare") await DMLog.viewCompare(p[1], p[2], p[3], p[4], DM);
      else if (head === "search") await DMLog.viewSearch(p.slice(1).join("/"), DM);
      else if (head === "field") await DMField.viewField(view);
      else if (head === "market") await DMMarket.viewMarket(view, DM);
      else view.append(el("p", { class: "muted", text: "Page not found." }));
    } catch (e) {
      view.append(el("p", { class: "muted", text: `Couldn't load that: ${e.message}` }));
    }
    scrollTo(0, 0);
  }

  // -- bosses grid ---------------------------------------------------------------------
  async function viewBosses(view) {
    view.append(
      el("h1", { text: "Bosses" }),
      el("p", { class: "lead", text: "Every dungeon boss DisMeter has learned from real pulls — "
        + "its cast timeline, what kills groups, and how your run ranks." }),
    );
    const all = await bossIndex();
    const named = all.filter((b) => b.name);
    if (!named.length) view.append(el("p", { class: "muted", text: "No bosses yet." }));
    // grouped by dungeon ("Krao Cave, Conquest [Normal]" -> "Krao Cave"), the busiest first
    const groups = new Map();
    for (const b of named) {
      const place = (b.where || "").split(",")[0].trim() || "Other bosses";
      if (!groups.has(place)) groups.set(place, []);
      groups.get(place).push(b);
    }
    for (const [place, bosses] of groups) {
      view.append(el("h2", { class: "group-hd", text: place }));
      view.append(el("div", { class: "boss-cards" }, bosses.map(bossCard)));
    }
    const unnamed = all.length - named.length;
    if (unnamed) view.append(el("p", { class: "note", text: `${unnamed} more boss${unnamed > 1 ? "es" : ""} with shared `
      + "pulls but no name yet: they get one when the boss guide or a ranked kill names them." }));
    view.append(await DMLog.logsPanel("v1/logs/recent.json", "Recent logs"));
  }

  function bossCard(b) {
    const tier = (b.where || "").split(",").slice(1).join(",").trim();
    const pic = bossPic(b.npc, "bc-pic");
    return el("a", { class: "bcard" + (pic ? " has-pic" : ""), href: `#/boss/${b.npc}` }, [
      pic,
      el("div", { class: "bc-text" }, [
      el("h3", { text: b.name }),
      tier ? el("div", { class: "tier", text: tier }) : null,
      el("div", { class: "meta" }, [
        b.ranked ? el("span", { text: `${num(b.fights)} kill${b.fights === 1 ? "" : "s"} ranked` }) : null,
        b.fastest ? el("span", { text: `Fastest ${mmss(b.fastest)}` }) : null,
        b.enrage ? el("span", { text: `Enrage ${mmss(b.enrage)}` }) : null,
        b.pulled && b.guide ? el("span", { text: "▶ Mechanics" }) : null,
      ]),
      ]),
    ]);
  }

  // -- rankings landing ----------------------------------------------------------------
  async function viewRankings(view) {
    view.append(
      el("h1", { text: "Rankings" }),
      el("p", { class: "lead", text: "Public ranked parses, by boss. DPS percentiles per class and "
        + "combat-power bracket, the fastest kills, and the best run of every character." }),
    );
    const ranked = (await bossIndex()).filter((b) => b.ranked);
    if (!ranked.length) { view.append(el("p", { class: "muted", text: "No ranked bosses yet." })); return; }
    view.append(el("div", { class: "boss-cards" }, ranked.map((b) => bossCard({ ...b, name: b.name || `Boss ${b.npc}` }))));
    const stars = await getJSON("allstars.json.gz").catch(() => null);
    if (stars) view.append(allStars(stars));
  }

  // WCL's all stars: points over every ranked boss (each boss gives the parse of the character's best run)
  function allStars(doc) {
    const bosses = Object.keys(doc.bosses || {});
    const classes = Object.keys(doc.classes || {}).sort();
    let cls = "", shown = 25;
    const body = el("div", { class: "bd" });
    const tabs = el("div", { class: "tabs" }, ["", ...classes].map((c) => el("button", { class: "tab" + (c === cls ? " on" : ""), "data-c": c,
      onclick: () => { cls = c; shown = 25; draw(); } }, c ? [GAME.classes.has(CLS[c] || c) ? el("img", { class: "tab-ic", src: `assets/game/class/${CLS[c] || c}.webp`, alt: "" }) : null,
        el("span", { text: CLS[c] || c })] : [el("span", { text: "Every class" })])));
    const cols = `26px minmax(150px, 1.4fr) 70px ${bosses.map(() => "52px").join(" ")}`;
    function draw() {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      const rows = cls ? (doc.classes[cls] || []).map((r) => ({ ...r, cls })) : doc.all || [];
      body.replaceChildren(el("div", { class: "as-wrap" }, [el("div", { class: "as" }, [
        el("div", { class: "as-row as-head", style: `grid-template-columns:${cols}` }, [el("span"), el("span", { text: "Character" }),
          el("span", { class: "n", text: "Points" }),
          ...bosses.map((b) => el("span", { class: "n as-b", title: doc.bosses[b] }, [bossPic(b, "as-pic")]))]),
        ...rows.slice(0, shown).map((r, i) => el("div", { class: "as-row", style: `grid-template-columns:${cols}` }, [
          el("span", { class: "rank" }, [rankPic(i + 1, rows.length)]),
          el("a", { class: "as-who", href: DMLog.charHref(r.server, r.name) }, [classBadge(CLS[r.cls] || r.cls, INITIAL[r.cls]),
            el("span", { class: "nm", text: r.name }), el("span", { class: "muted", text: `· ${r.server}` })]),
          el("span", { class: "n b", text: r.points.toFixed(1) }),
          ...bosses.map((b) => el("span", { class: "n" }, [r.bosses[b] != null ? parseEl(Math.floor(r.bosses[b]), doc.bosses[b]) : el("span", { class: "faint", text: "—" })]))])),
      ])]), rows.length > shown ? el("button", { class: "btn more", text: `Show more (${rows.length - shown})`, onclick: () => { shown += 25; draw(); } }) : null,
      el("p", { class: "note", text: `Each ranked boss gives a character the parse of their best run on it (0–100: the share of their class's `
        + `ranked kills it beat), so ${doc.most} points is the most there is. Names that are off are left out.` }));
    }
    draw();
    return el("div", { class: "panel", style: "margin-top:22px" }, [
      el("div", { class: "hd" }, [el("span", { text: "All stars" }), el("span", { class: "sub", text: "points over every ranked boss" })]),
      el("div", { class: "bd tabs-bd" }, [tabs]), body]);
  }

  // -- boss detail + leaderboard -------------------------------------------------------
  async function viewBoss(view, npcStr) {
    const npc = npcStr;
    const [doc, index] = await Promise.all([getJSON(`ranks/${npc}.json.gz`).catch(() => null), bossIndex()]);
    const entry = index.find((b) => String(b.npc) === String(npc)) || {};
    const name = (doc && doc.name) || entry.name || `Boss ${npc}`;
    const where = doc && doc.where;

    view.append(el("div", { class: "crumbs" }, [
      el("a", { href: "#/bosses", text: "Bosses" }), document.createTextNode(" › "),
      el("span", { text: name }),
    ]));

    const head = el("div", { class: "boss-head" }, [
      bossPic(npc, "head-pic"),
      el("div", {}, [el("h1", { text: name }), where ? el("div", { class: "where", text: where }) : null]),
    ]);
    if (entry.enrage) head.append(el("span", { class: "badge enrage", text: `⏱ Enrage ${mmss(entry.enrage)}` }));
    view.append(head);

    // the mechanics replay lives on its own page: it needs the boss guide and players' shared pulls
    if (entry.pulled && entry.guide) view.append(el("div", { class: "cta-row" }, [
      el("a", { class: "cta", href: `boss.html?npc=${npc}` }, [
        el("span", { class: "ic", text: "▶" }),
        el("span", {}, [el("b", { text: "Watch mechanics replay" }),
          el("span", { class: "sub", text: "Boss cast timeline & what kills groups" })]),
      ]),
    ]));

    const logsP = DMLog.logsPanel(`v1/logs/boss/${npc}.json`, "Logs");
    if (!doc) {
      view.append(el("div", { class: "panel" }, [el("div", { class: "bd" },
        [el("p", { class: "muted", text: "No ranked parses for this boss yet." })])]));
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
        onclick: () => { cls = c; sync(); } }, [GAME.classes.has(CLS[c] || c)
        ? el("img", { class: "tab-ic", src: `assets/game/class/${CLS[c] || c}.webp`, alt: "" }) : null,
        el("span", { text: CLS[c] || c })])));
    const periods = el("div", { class: "seg" }, [
      segBtn("all", "All-time"), segBtn("week", "Last 7 days"),
    ]);
    function segBtn(id, label) {
      return el("button", { class: "seg-b" + (id === period ? " on" : ""), "data-p": id, text: label,
        onclick: () => { period = id; sync(); } });
    }
    function sync() {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      for (const s of periods.children) s.classList.toggle("on", s.dataset.p === period);
      renderBoard(board, doc, cls, period);
    }

    view.append(el("div", { class: "panel" }, [
      el("div", { class: "hd" }, [
        el("span", { text: "Leaderboard" }),
        el("span", { class: "sub", text: "best run per character" }),
        el("span", { class: "spacer" }), periods,
      ]),
      el("div", { class: "bd tabs-bd" }, [tabs]),
      board,
    ]));
    renderBoard(board, doc, cls, period);

    view.append(classStats(doc));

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
      if (!gs.length) { body.append(el("p", { class: "muted", text: "No ranked kills here." })); return; }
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
            el("span", { class: "n", text: num(g.n) })]);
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
    const rows = doc.top[cls] || [];
    const g = doc.groups.find((x) => x.cls === cls && x.cp === null && x.period === period);

    // top players — horizontal magnitude bars, one accent hue, value direct-labelled
    const max = rows.length ? rows[0].dps : 1;
    const list = el("div", { class: "lb" });
    rows.forEach((r, i) => {
      list.append(el(r.log ? "a" : "div", { class: "lb-row" + (r.log ? " linked" : ""),
        href: r.log ? `#/log/${r.log}` : null, title: r.log ? "Open this run's combat log" : null }, [
        el("span", { class: "lb-rank" }, [rankPic(i + 1, g ? g.n : rows.length)]),
        el("span", { class: "lb-who" }, [
          r.name && r.server != null && !r.log
            ? el("a", { class: "lb-name", href: DMLog.charHref(r.server, r.name), text: r.name })
            : el("span", { class: "lb-name" + (r.name ? "" : " anon"), text: r.name || "Anonymous" }),
          r.server ? el("span", { class: "lb-srv", text: `· ${r.server}` }) : null,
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
  function tile(k, v) { return el("div", { class: "tile" }, [el("div", { class: "k", text: k }),
    el("div", { class: "v", text: v })]); }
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
  if (!location.hash) location.replace("#/bosses");  // a hashchange: that renders
  else render();
})();
