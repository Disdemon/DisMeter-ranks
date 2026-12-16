// #/report/<log id>: a night of pulls, as Warcraft Logs' reports. The server's /v1/logs/<id>/report.json: the logs
// the uploaders of that log sent before and after it, while no more than 40 minutes pass between pulls. Also the
// strip on a log page that places it in its night.
(function () {
  "use strict";
  const ABBR = { Gladiator: "Gl", Templar: "Te", Assassin: "As", Ranger: "Ra", Sorcerer: "So", Spiritmaster: "Sp",
    Cleric: "Cl", Chanter: "Ch", Brawler: "Br" };
  const num = (n) => n == null ? "—" : Math.round(n).toLocaleString("en-US");
  const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const long = (s) => s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : `${Math.round(s / 60)} min`;
  const resWord = (p) => resultWord(p.result) + (failed(p.result) && p.hp != null ? ` · ${p.hp}%` : "");
  const resCls = (p) => p.result === "kill" ? "ok" : failed(p.result) ? "bad" : "off";

  async function viewReport(view, id, DM, tab) {
    const d = await apiJSON(`v1/logs/${id}/report.json`).catch(() => null);
    if (!d) { view.append(el("p", { class: "muted", text: "No such report, or this site isn't connected to a DisMeter server." })); return; }
    if (d.id !== id) history.replaceState(null, "", `#/report/${d.id}${tab ? "/" + tab : ""}`);
    const kills = d.pulls.filter((p) => p.result === "kill").length;
    const names = d.bosses.map((b) => b.name);
    view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/bosses", text: "Logs" }), document.createTextNode(" › "),
      el("span", { text: "Report" })]));
    view.append(withArt(el("div", { class: "boss-head" }, [
      bossPic(d.bosses[0].npc, "head-pic"),
      el("div", {}, [el("h1", { text: names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ") }),
        el("div", { class: "where", text: [d.pulls[0].place, `${new Date(d.start * 1000).toLocaleDateString()} ${clock(d.start)}–${clock(d.end)}`].filter(Boolean).join(" · ") })]),
    ]), d.bosses[0].npc));
    view.append(el("div", { class: "tiles" }, [DM.tile("Pulls", String(d.pulls.length)), DM.tile("Kills", String(kills)),
      DM.tile("Wipes", String(d.pulls.filter((p) => failed(p.result)).length)), DM.tile("In combat", long(d.fight)),
      DM.tile("Night", long(d.end - d.start)), DM.tile("Players", String(d.roster.length))]));
    view.append(timeline(d, DM));
    // the summary, or the night's tables (Warcraft Logs' Damage Done, Healing, Damage Taken and Deaths), as tabs
    const body = el("div");
    const night = apiJSON(`v1/logs/${d.id}/night.json`).catch(() => null);
    const pick = { tab: TABS.some(([k]) => k === tab) ? tab : "summary", boss: 0, which: "all" };
    const bar = el("div", { class: "rp-tabs", role: "tablist" });
    const show = async () => {
      history.replaceState(null, "", `#/report/${d.id}${pick.tab === "summary" ? "" : "/" + pick.tab}`);
      bar.replaceChildren(...TABS.map(([k, label, brief]) => el("button", { class: "rp-tab" + (pick.tab === k ? " on" : ""), role: "tab",
        "aria-selected": String(pick.tab === k), "aria-label": label, onclick: () => { pick.tab = k; show(); } },
      brief ? [el("span", { class: "rp-long", text: label }), el("span", { class: "rp-brief", text: brief })] : [label])));
      if (pick.tab === "summary") {
        const curves = el("div"), minis = el("div"), pulls = pullsPanel(d);
        body.replaceChildren(el("div", { class: "rp-bosses" }, d.bosses.map((b) => bossCard(b, DM))), minis, curves, pulls, rosterPanel(d));
        night.then((n) => {
          if (!n || !n.pulls.length) return;
          minis.replaceWith(miniMeters(n, (k) => { pick.tab = k; show(); }));
          curves.replaceWith(healthPanel(d, n, DM));
          pulls.replaceWith(pullsPanel(d, n));
        });
        return;
      }
      const n = await night;
      if (!n || !n.pulls.length) { body.replaceChildren(el("p", { class: "muted", text: "This night's tables aren't on this server yet." })); return; }
      if (!n.ranks) {  // each killed boss's rankings, for parses: a kill compares with ranked kills of the class
        const npcs = [...new Set(n.pulls.filter((p) => p.result === "kill").map((p) => p.boss))];
        const docs = await Promise.all(npcs.map((b) => loadRanks(b).catch(() => null)));
        n.ranks = new Map(npcs.map((b, i) => [b, docs[i]]));
      }
      body.replaceChildren(tablesPanel(d, n, pick, show));
    };
    view.append(bar, body);
    await show();
  }

  // -- Warcraft Logs' report summary: the night's top damage, healing and damage taken side by side ---------------
  function miniMeters(n, go) {
    const box = (tab, title, at) => {
      const by = new Map(), secs = new Map();
      for (const p of n.pulls) for (const r of p.rows) { by.set(r[0], (by.get(r[0]) || 0) + r[at]); secs.set(r[0], (secs.get(r[0]) || 0) + p.secs); }
      const rows = [...by].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), top = rows.length ? rows[0][1] : 1;
      const all = rows.reduce((s, [, v]) => s + v, 0) || 1;
      return el("section", { class: "panel rp-mini" }, [el("div", { class: "hd" }, [el("span", { text: title }),
        el("span", { class: "sub", text: "the night" }), el("button", { class: "rp-more", text: "All ›", onclick: () => go(tab) })]),
      el("div", { class: "bd" }, rows.length ? rows.slice(0, 8).map(([pl, v]) => el("div", { class: "rp-mrow", style: ccStyle((n.players[pl] || {}).cls) || null }, [
        whoOf(n, pl), el("span", { class: "n b", text: short(v), title: `${short(v / (secs.get(pl) || 1))} a second · ${Math.round((v / all) * 100)}% of the group's` }),
        el("span", { class: "rp-mbar" }, [el("span", { style: `width:${Math.max(2, (v / top) * 100)}%` })])]))
        : [el("p", { class: "muted", text: "Nothing yet." })])]);
    };
    return el("div", { class: "rp-minis" }, [box("damage", "Damage done", 1), box("healing", "Healing", 3), box("taken", "Damage taken", 5)]);
  }

  // -- the boss's health, pull over pull: where the group keeps wiping -------------------------
  function healthPanel(d, n, DM) {
    const counts = new Map();
    for (const p of n.pulls) if (p.health && p.health.hp.length > 1) counts.set(p.boss, (counts.get(p.boss) || 0) + 1);
    const bosses = d.bosses.filter((b) => (counts.get(b.npc) || 0) >= 2);
    if (!bosses.length) return el("div");
    let pick = bosses.slice().sort((a, b) => counts.get(b.npc) - counts.get(a.npc))[0].npc;
    const host = el("div", { class: "bd" });
    const seg = bosses.length > 1 ? el("div", { class: "seg" }, bosses.map((b) => el("button", { class: "seg-b" + (b.npc === pick ? " on" : ""),
      text: b.name, onclick: (e) => { pick = b.npc; seg.querySelectorAll(".seg-b").forEach((x) => x.classList.toggle("on", x === e.target)); draw(); } }))) : null;
    const draw = () => host.replaceChildren(healthChart(n.pulls.filter((p) => p.boss === pick && p.health && p.health.hp.length > 1), DM));
    draw();
    return el("section", { class: "panel rp-sp" }, [el("div", { class: "hd rp-hd" }, [el("span", { text: "Boss health, pull by pull" }),
      el("span", { class: "sub", text: "where the group keeps wiping" }), seg ? el("span", { class: "rp-hseg" }, [seg]) : null]), host]);
  }

  function healthChart(pulls, DM) {
    const NS = "http://www.w3.org/2000/svg", phone = innerWidth < 700;
    const W = phone ? 360 : 1000, H = phone ? 230 : 260, L = 40, R = phone ? 34 : 64, T = 12, B = 26;
    const end = Math.max(...pulls.map((p) => p.secs), 1);
    const x = (t) => L + (t / end) * (W - L - R), y = (hp) => T + (1 - hp / 1000) * (H - T - B);
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "rp-hc"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Boss health over time in ${pulls.length} pulls`);
    const add = (tag, at, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); if (text != null) e.textContent = text; svg.append(e); return e; };
    for (const v of [0, 250, 500, 750, 1000]) {
      add("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "rp-hg" });
      add("text", { x: L - 6, y: y(v) + 3.5, class: "rp-ht", "text-anchor": "end" }, `${v / 10}%`);
    }
    const stepT = end > 600 ? 120 : end > 240 ? 60 : 30;
    for (let t = 0; t <= end; t += stepT * (phone ? 2 : 1)) add("text", { x: x(t), y: H - 8, class: "rp-ht", "text-anchor": "middle" }, mmss(t));
    const pts = (p) => p.health.hp.map((v, i) => [Math.min(i * p.health.step, p.secs), v]);
    const lines = pulls.map((p) => {
      const ps = pts(p), kill = p.result === "kill";
      const path = add("polyline", { points: ps.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(" "),
        class: "rp-hl" + (kill ? " kill" : failed(p.result) ? " wipe" : "") });
      const [lt, lv] = ps[ps.length - 1];
      if (!kill) add("text", { x: x(lt), y: y(lv) + 4, class: "rp-hx", "text-anchor": "middle" }, "✕");
      return { p, ps, path };
    });
    const k = lines.find((l) => l.p.result === "kill");
    if (k) { k.path.parentNode.append(k.path); add("text", { x: x(k.ps[k.ps.length - 1][0]) + 6, y: y(0) - 6, class: "rp-hk" }, phone ? "Kill" : `Kill · pull ${k.p.n}`); }
    const hpAt = (l, t) => { const ps = l.ps; if (t > ps[ps.length - 1][0]) return null; let i = 0; while (i + 1 < ps.length && ps[i + 1][0] <= t) i++; return ps[i][1]; };
    const hit = add("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
    hit.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect(), sx = ((e.clientX - r.left) / r.width) * W, sy = ((e.clientY - r.top) / r.height) * H;
      const t = Math.max(0, ((sx - L) / (W - L - R)) * end);
      let best = null, gap = Infinity;
      for (const l of lines) { const v = hpAt(l, t); if (v == null) continue; const dd = Math.abs(y(v) - sy); if (dd < gap) { gap = dd; best = { l, v }; } }
      lines.forEach((l) => l.path.classList.toggle("on", best && l === best.l));
      if (best) DM.showTip(e, `<b>Pull ${best.l.p.n}</b> · ${resultWord(best.l.p.result)}<br>${mmss(t)}: ${(best.v / 10).toFixed(1)}% left`);
    });
    hit.addEventListener("pointerleave", () => { lines.forEach((l) => l.path.classList.remove("on")); DM.hideTip(); });
    return el("div", {}, [svg, el("div", { class: "rp-hlg" }, [el("span", { class: "rp-sw ok" }), "Kill", el("span", { class: "rp-sw wipe-l" }), "Wipe (✕ where it ended)",
      el("span", { class: "muted", text: "· each line a pull; hover for which" })])]);
  }

  // -- the night's tables ----------------------------------------------------------------------
  const TABS = [["summary", "Summary", "Night"], ["damage", "Damage done", "Damage"], ["healing", "Healing"], ["taken", "Damage taken", "Taken"],
    ["deaths", "Deaths"], ["stagger", "Stagger"]];  // [key, label, a phone's shorter label]
  // a night row: [player, damage, to boss, healing, overhealing, taken, deaths, active secs]
  const MODE = { damage: { at: 1, rate: "DPS", last: "Active", lastOf: (t, secs) => pct(t.active, secs) },
    healing: { at: 3, rate: "HPS", last: "Overheal", lastOf: (t) => pct(t.overheal, t.amount + t.overheal) },
    taken: { at: 5, rate: "DTPS", last: "Deaths", lastOf: (t) => String(t.deaths) } };
  const pct = (a, b) => b ? `${Math.round((a / b) * 100)}%` : "—";
  const short = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : num(n);
  const whoOf = (n, i) => {
    const w = n.players[i] || { cls: "" };
    return el("span", { class: "who", style: ccStyle(w.cls) || null }, [classBadge(w.cls, ABBR[w.cls]),
      w.name ? el("a", { class: "nm", href: DMLog.charHref(w.server, w.name), text: w.name, onclick: (e) => e.stopPropagation() })
        : el("span", { class: "nm anon", text: `Hidden ${w.cls}` })]);
  };

  function tablesPanel(d, n, pick, redraw) {
    const names = new Map(d.bosses.map((b) => [b.npc, b.name]));
    const chosen = n.pulls.filter((p) => (!pick.boss || p.boss === pick.boss)
      && (pick.which === "all" || (pick.which === "kills" ? p.result === "kill" : failed(p.result))));
    const filters = el("div", { class: "rp-filters" }, [
      el("label", { class: "rp-sel" }, [el("span", { text: "Boss" }), el("select", { onchange: (e) => { pick.boss = +e.target.value; redraw(); } },
        [el("option", { value: "0", text: "Every boss" }), ...d.bosses.map((b) => el("option", { value: String(b.npc), text: b.name,
          selected: pick.boss === b.npc ? "" : null }))])]),
      el("div", { class: "seg" }, [["all", "All pulls"], ["kills", "Kills"], ["wipes", "Wipes"]].map(([k, label]) =>
        el("button", { class: "seg-b" + (pick.which === k ? " on" : ""), text: label, onclick: () => { pick.which = k; redraw(); } }))),
      el("span", { class: "muted rp-count", text: `${chosen.length} pull${chosen.length === 1 ? "" : "s"} · ${long(chosen.reduce((s, p) => s + p.secs, 0))} in combat` }),
    ]);
    const box = el("section", { class: "panel rp-sp" }, [el("div", { class: "hd rp-hd" }, [filters])]);
    if (!chosen.length) { box.append(el("div", { class: "bd" }, [el("p", { class: "muted", text: "No pulls match." })])); return box; }
    box.append(el("div", { class: "bd" }, pick.tab === "deaths" ? [deathsView(n, chosen, names)] : pick.tab === "stagger" ? [staggerView(n, chosen, names)]
      : [meter(n, chosen, pick.tab, pick), pick.tab === "taken" ? hurtBy(n, chosen) : null]));
    return box;
  }

  // each player's sum over the chosen pulls; the rate is per second of the pulls they were in
  const TABLE = { damage: "done", healing: "healing", taken: "taken" };
  // one player's abilities summed over the chosen pulls (or everyone's, who = null): [{skill, name, amount, hits, crits, biggest}]
  function abilitiesOf(n, chosen, tab, who) {
    const by = new Map();
    for (const p of chosen) {
      const t = (p.abilities || {})[TABLE[tab]] || {};
      for (const [pl, list] of Object.entries(t)) {
        if (who != null && +pl !== who) continue;
        for (const [sk, amount, hits, crits, biggest] of list) {
          const a = by.get(sk) || by.set(sk, { skill: sk, name: (n.skills || {})[sk] || "Unknown", amount: 0, hits: 0, crits: 0, biggest: 0 }).get(sk);
          a.amount += amount; a.hits += hits; a.crits += crits; a.biggest = Math.max(a.biggest, biggest);
        }
      }
    }
    return [...by.values()].sort((a, b) => b.amount - a.amount);
  }
  function abilityTable(list, extra) {
    const all = list.reduce((s, a) => s + a.amount, 0) || 1, top = list.length ? list[0].amount : 1;
    return el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table rp-ab" }, [
      el("thead", {}, [el("tr", {}, [el("th", { text: "Ability" }), el("th", { class: "n", text: "Amount" }), el("th", { class: "rp-wide" }),
        el("th", { class: "n", text: "Share" }), el("th", { class: "n rp-wide", text: "Hits" }), el("th", { class: "n rp-wide", text: "Crit" }),
        el("th", { class: "n", text: "Biggest" }), extra ? el("th", { class: "n", text: extra.label, title: extra.title }) : null])]),
      el("tbody", {}, list.map((a) => el("tr", {}, [
        el("td", {}, [el("span", { class: "rp-sk" }, [skillPic(a.skill), el("span", { text: a.name })])]),
        el("td", { class: "n b", text: short(a.amount) }),
        el("td", { class: "rp-wide rp-abar" }, [el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (a.amount / top) * 100)}%` })])]),
        el("td", { class: "n", text: pct(a.amount, all) }), el("td", { class: "n rp-wide", text: num(a.hits) }),
        el("td", { class: "n rp-wide", text: pct(a.crits, a.hits) }), el("td", { class: "n", text: short(a.biggest) }),
        extra ? el("td", { class: "n" + (extra.of(a) ? " kd" : ""), text: extra.of(a) ? String(extra.of(a)) : "—" }) : null])))])]);
  }

  // what hit the group, every player's damage taken by ability, with the killing blows each dealt (Warcraft Logs'
  // Damage Taken by ability)
  // the boss's stagger bars (Aion 2's break bars): how many the group broke and how fast, whose points broke them,
  // and the guards (defensive skills) used against its big attacks
  function staggerView(n, chosen, names) {
    const bars = [], points = new Map(), guards = new Map(), dealt = new Map();
    for (const p of chosen) {
      for (const [at, secs, broken, who, unknown, down = 0, downBy = []] of p.stagger || []) {
        bars.push({ p, at, secs, broken, who, unknown, down, downBy });
        for (const [pl, pts] of who) {
          const t = points.get(pl) || points.set(pl, { p: pl, points: 0, bars: 0 }).get(pl);
          t.points += pts; t.bars += 1;
        }
        for (const [pl, dmg] of downBy) {
          const t = dealt.get(pl) || dealt.set(pl, { p: pl, dmg: 0, windows: 0, secs: 0 }).get(pl);
          t.dmg += dmg; t.windows += 1; t.secs += down;
        }
      }
      for (const [, pl, sk] of p.guards || []) {
        const k = `${pl}:${sk}`;
        const g = guards.get(k) || guards.set(k, { p: pl, skill: sk, n: 0, pulls: new Set() }).get(k);
        g.n += 1; g.pulls.add(p.n);
      }
    }
    const out = el("div", { class: "rp-stg" });
    if (!bars.length && !guards.size) { out.append(el("p", { class: "muted", text: "No stagger bars or guards in these pulls." })); return out; }
    const broke = bars.filter((b) => b.broken), downAll = bars.reduce((s, b) => s + b.down, 0);
    const dealtAll = [...dealt.values()].reduce((s, t) => s + t.dmg, 0);
    out.append(el("div", { class: "rp-stg-sum" }, [
      el("span", {}, [el("b", { text: `${broke.length} of ${bars.length}` }), " stagger bars broken"]),
      downAll ? el("span", {}, [el("b", { text: `${downAll.toFixed(1)}s` }), " with the boss down"]) : null,
      dealtAll ? el("span", {}, [el("b", { text: short(dealtAll) }), ` dealt while down (${short(dealtAll / (downAll || 1))}/s)`]) : null,
      el("span", {}, [el("b", { text: String([...guards.values()].reduce((s, g) => s + g.n, 0)) }), " guards used"])]));
    const burst = [...dealt.values()].sort((a, b) => b.dmg - a.dmg);
    if (burst.length) {
      const top = burst[0].dmg;
      out.append(el("h3", { class: "rp-h3", text: "Damage while down", title: "What each player dealt while the boss was staggered: the burst window" }),
        el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table rp-ab" }, [
          el("thead", {}, [el("tr", {}, [el("th", { text: "Player" }), el("th", { class: "n", text: "Damage" }), el("th", { class: "rp-wide" }),
            el("th", { class: "n", text: "Share" }), el("th", { class: "n", text: "DPS", title: "Per second of the boss being down" }),
            el("th", { class: "n rp-wide", text: "Windows" })])]),
          el("tbody", {}, burst.map((t) => el("tr", {}, [el("td", {}, [whoOf(n, t.p)]), el("td", { class: "n b", text: short(t.dmg) }),
            el("td", { class: "rp-wide" }, [el("span", { class: "rp-abar" }, [el("span", { style: `width:${Math.max(2, (t.dmg / top) * 100)}%` })])]),
            el("td", { class: "n", text: pct(t.dmg, dealtAll) }), el("td", { class: "n", text: short(t.dmg / (t.secs || 1)) }),
            el("td", { class: "n rp-wide", text: String(t.windows) })])))])]));
    }
    const people = [...points.values()].sort((a, b) => b.points - a.points);
    if (people.length) {
      const all = people.reduce((s, t) => s + t.points, 0) || 1, top = people[0].points;
      out.append(el("h3", { class: "rp-h3", text: "Stagger points" }), el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table rp-ab" }, [
        el("thead", {}, [el("tr", {}, [el("th", { text: "Player" }), el("th", { class: "n", text: "Points" }), el("th", { class: "rp-wide" }),
          el("th", { class: "n", text: "Share" }), el("th", { class: "n", text: "Bars", title: "Stagger bars they put points into" }),
          el("th", { class: "n rp-wide", text: "A bar", title: "Their points per bar they hit" })])]),
        el("tbody", {}, people.map((t) => el("tr", {}, [el("td", {}, [whoOf(n, t.p)]), el("td", { class: "n b", text: num(t.points) }),
          el("td", { class: "rp-wide" }, [el("span", { class: "rp-abar" }, [el("span", { style: `width:${Math.max(2, (t.points / top) * 100)}%` })])]),
          el("td", { class: "n", text: pct(t.points, all) }), el("td", { class: "n", text: String(t.bars) }),
          el("td", { class: "n rp-wide", text: num(Math.round(t.points / t.bars)) })])))])]));
    }
    if (guards.size) {  // one row a player: each guard skill they used and how often
      const byP = new Map();
      for (const g of guards.values()) (byP.get(g.p) || byP.set(g.p, { p: g.p, n: 0, pulls: new Set(), skills: [] }).get(g.p)).skills.push(g);
      for (const t of byP.values()) { t.n = t.skills.reduce((s, g) => s + g.n, 0); t.skills.forEach((g) => g.pulls.forEach((x) => t.pulls.add(x))); t.skills.sort((a, b) => b.n - a.n); }
      const list = [...byP.values()].sort((a, b) => b.n - a.n);
      out.append(el("h3", { class: "rp-h3", text: "Guards", title: "Defensive skills used against the boss's big attacks" }),
        el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table rp-gd" }, [
          el("thead", {}, [el("tr", {}, [el("th", { text: "Player" }), el("th", { text: "Skills, times used" }), el("th", { class: "n", text: "Used" }),
            el("th", { class: "n rp-wide", text: "Pulls" })])]),
          el("tbody", {}, list.map((t) => el("tr", {}, [el("td", {}, [whoOf(n, t.p)]),
            el("td", {}, [el("span", { class: "rp-gchips" }, t.skills.map((g) => el("span", { class: "rp-gchip", title: (n.skills || {})[g.skill] || "Unknown" }, [
              skillPic(g.skill), el("span", { class: "nm", text: (n.skills || {})[g.skill] || "Unknown" }), el("b", { text: `×${g.n}` })])))]),
            el("td", { class: "n b", text: String(t.n) }), el("td", { class: "n rp-wide", text: `${t.pulls.size} of ${chosen.length}` })])))])]));
    }
    if (bars.length) {
      const rows = [];
      for (const p of chosen) {
        const mine = bars.filter((b) => b.p === p);
        if (!mine.length) continue;
        rows.push(el("tr", { class: "rp-group" }, [el("td", { colspan: "4" }, [el("a", { href: `#/log/${p.id}`, text: `Pull ${p.n} · ${names.get(p.boss) || "Boss"}` }),
          el("span", { class: `rp-res ${p.result === "kill" ? "ok" : failed(p.result) ? "bad" : "off"}`, text: ` ${resultWord(p.result)}` })])]));
        for (const b of mine) rows.push(el("tr", {}, [el("td", { class: "n faint", text: mmss(b.at) }),
          el("td", { class: b.broken ? "rp-ok" : "rp-bad" }, [el("span", { class: "rp-long", text: b.broken ? (b.secs >= .5 ? `✓ Broken in ${b.secs.toFixed(1)}s` : "✓ Broken") : `✕ Not broken (${b.secs.toFixed(1)}s)` }),
            el("span", { class: "rp-brief", text: b.secs >= .5 ? `${b.broken ? "✓" : "✕"} ${b.secs.toFixed(1)}s` : b.broken ? "✓" : "✕" })]),
          el("td", { class: "rp-most" }, b.who.slice(0, innerWidth < 700 ? 1 : 3).flatMap(([pl, pts], i) => [i ? document.createTextNode(", ") : null, whoOf(n, pl), el("span", { class: "muted", text: ` ${num(pts)}` })])),
          el("td", { class: "n muted rp-wide", text: b.down ? `down ${b.down.toFixed(1)}s · ${short(b.downBy.reduce((s, w) => s + w[1], 0))} dealt` : "" })]));
      }
      out.append(el("h3", { class: "rp-h3", text: "Every stagger bar" }), el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table" }, [
        el("thead", {}, [el("tr", {}, [el("th", { class: "n", text: "At" }), el("th", { text: "Bar" }), el("th", { text: "Most break points" }),
          el("th", { class: "n rp-wide", text: "" })])]), el("tbody", {}, rows)])]));
    }
    out.append(el("p", { class: "note", text: "A stagger bar fills as players hit the boss with staggering skills; broken, the boss is down for a while, "
      + "the time to burst it. Break points the capture couldn't tie to a player are left out." }));
    return out;
  }

  function hurtBy(n, chosen) {
    const at = new Set(chosen.map((p) => p.n)), blows = new Map();
    for (const x of n.deaths) if (at.has(x[0])) blows.set(x[3], (blows.get(x[3]) || 0) + 1);
    const list = abilitiesOf(n, chosen, "taken", null);
    if (!list.length) return null;
    return el("div", { class: "rp-hurt" }, [el("h3", { class: "rp-h3", text: "What hit the group" }),
      abilityTable(list.slice(0, 25), { label: "Killed", title: "Killing blows it dealt", of: (a) => blows.get(a.name) || 0 })]);
  }

  function meter(n, chosen, tab, pick) {
    const m = MODE[tab], by = new Map();
    for (const p of chosen) for (const r of p.rows) {
      const t = by.get(r[0]) || by.set(r[0], { p: r[0], amount: 0, overheal: 0, deaths: 0, active: 0, secs: 0, pulls: 0 }).get(r[0]);
      t.amount += r[m.at]; t.overheal += r[4]; t.deaths += r[6]; t.active += r[7]; t.secs += p.secs; t.pulls += 1;
    }
    const rows = [...by.values()].filter((t) => t.amount > 0).sort((a, b) => b.amount - a.amount);
    const all = rows.reduce((s, t) => s + t.amount, 0) || 1, top = rows.length ? rows[0].amount : 1;
    // Warcraft Logs' parse column: each player's kills of ranked bosses against their class's, averaged over the kills
    const parses = new Map();
    if (tab === "damage" && n.ranks) for (const p of chosen) {
      const doc = p.result === "kill" && n.ranks.get(p.boss);
      if (doc) for (const r of p.rows) {
        const v = parseOf(doc, (n.players[r[0]] || {}).cls, r[1] / (p.secs || 1));
        if (v != null) (parses.get(r[0]) || parses.set(r[0], []).get(r[0])).push(v);
      }
    }
    const pz = parses.size > 0;
    const parseCell = (t) => {
      const list = parses.get(t.p);
      if (!list) return el("span", { class: "pz" }, [parseEl(null)]);
      const avg = Math.floor(list.reduce((s, v) => s + v, 0) / list.length);
      const e = parseEl(avg, list.length > 1 ? `Average of ${list.length} kills` : "This kill");
      return el("span", { class: "pz" }, [e]);
    };
    const wrap = el("div", { class: "mt rp-mt" + (pz ? " pz-on" : "") }, [el("div", { class: "mt-row mt-head" }, [el("span", { class: "r" }),
      pz ? el("span", { text: "Parse", title: "Better than this many percent of ranked kills by the class; averaged over the kills chosen" }) : null, el("span", { text: "Player" }),
      el("span", { class: "n", text: "Amount" }), el("span"), el("span", { class: "n", text: m.rate }), el("span", { class: "n", text: "Share" }),
      el("span", { class: "n", text: m.last })])]);
    if (!rows.length) wrap.append(el("p", { class: "muted", text: "Nothing in this table." }));
    rows.forEach((t, i) => {
      const open = pick.open === t.p;
      wrap.append(el("button", { class: "mt-row" + (open ? " open" : ""), "aria-expanded": String(open), style: ccStyle((n.players[t.p] || {}).cls) || null,
        title: `${t.pulls} pull${t.pulls === 1 ? "" : "s"}, ${mmss(t.secs)} in combat · click for their abilities`,
        onclick: () => { pick.open = open ? null : t.p; wrap.replaceWith(meter(n, chosen, tab, pick)); } }, [
      el("span", { class: "r", text: String(i + 1) }), pz ? parseCell(t) : null, el("span", {}, [whoOf(n, t.p)]),
      el("span", { class: "n", text: short(t.amount) }),
      el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (t.amount / top) * 100)}%` })]),
      el("span", { class: "n b", text: short(t.amount / (t.secs || 1)) }), el("span", { class: "n", text: pct(t.amount, all) }),
      el("span", { class: "n" + (tab === "taken" && t.deaths ? " kd" : ""), text: m.lastOf(t, t.secs) })]));
      if (open) {
        const list = abilitiesOf(n, chosen, tab, t.p);
        wrap.append(el("div", { class: "rp-open" }, list.length ? [abilityTable(list)] : [el("p", { class: "muted", text: "No abilities recorded." })]));
      }
    });
    wrap.append(el("p", { class: "note", text: `Summed over the chosen pulls. ${m.rate}: per second of the pulls each player was in.`
      + (pz ? " Parse: a kill against ranked kills of the boss by the same class, averaged over the kills; wipes have none." : "") }));
    return wrap;
  }

  // who died, how often, how often first; then every pull's deaths in order (Warcraft Logs' Deaths)
  function deathsView(n, chosen, names) {
    const at = new Map(chosen.map((p) => [p.n, p]));
    const list = n.deaths.filter((x) => at.has(x[0]));
    const per = new Map();
    const tally = (i) => per.get(i) || per.set(i, { p: i, deaths: 0, first: 0, pulls: 0 }).get(i);
    for (const p of chosen) for (const r of p.rows) tally(r[0]).pulls += 1;
    for (const x of list) tally(x[1]).deaths += 1;
    for (const p of chosen) {
      const f = list.filter((x) => x[0] === p.n).sort((a, b) => a[2] - b[2])[0];
      if (f && failed(p.result)) tally(f[1]).first += 1;
    }
    const people = [...per.values()].filter((t) => t.deaths).sort((a, b) => b.deaths - a.deaths || b.first - a.first);
    const out = el("div", { class: "rp-deaths" });
    if (!list.length) { out.append(el("p", { class: "muted", text: "Nobody died in these pulls." })); return out; }
    out.append(el("h3", { class: "rp-h3", text: "Who died" }), el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table" }, [
      el("thead", {}, [el("tr", {}, [el("th", { text: "Player" }), el("th", { class: "n", text: "Deaths" }),
        el("th", { class: "n", text: "First to die", title: "Wipes in which they died first" }), el("th", { class: "n", text: "Pulls" })])]),
      el("tbody", {}, people.map((t) => el("tr", {}, [el("td", {}, [whoOf(n, t.p)]), el("td", { class: "n b", text: String(t.deaths) }),
        el("td", { class: "n", text: t.first ? String(t.first) : "—" }), el("td", { class: "n", text: String(t.pulls) })])))])]));
    out.append(el("h3", { class: "rp-h3", text: "Every death" }));
    const rows = [];
    for (const p of chosen) {
      const ds = list.filter((x) => x[0] === p.n).sort((a, b) => a[2] - b[2]);
      if (!ds.length) continue;
      rows.push(el("tr", { class: "rp-group" }, [el("td", { colspan: "4" }, [el("a", { href: `#/log/${p.id}`, text: `Pull ${p.n} · ${names.get(p.boss) || "Boss"}` }),
        el("span", { class: `rp-res ${p.result === "kill" ? "ok" : failed(p.result) ? "bad" : "off"}`, text: ` ${resultWord(p.result)}` })])]));
      ds.forEach((x, k) => rows.push(el("tr", {}, [el("td", { class: "n faint", text: mmss(x[2]) }), el("td", {}, [whoOf(n, x[1]),
        k === 0 && failed(p.result) ? el("span", { class: "rp-first", text: "first" }) : null]),
      el("td", { text: x[3] || "—" }), el("td", { class: "muted rp-wide", text: x[4] && x[4] !== "???" ? x[4] : "Unknown" })])));
    }
    out.append(el("div", { class: "rp-scroll" }, [el("table", { class: "rp-table rp-dl" }, [el("thead", {}, [el("tr", {}, [el("th", { class: "n", text: "Time" }),
      el("th", { text: "Player" }), el("th", { text: "Killing blow" }), el("th", { class: "rp-wide", text: "By" })])]), el("tbody", {}, rows)])]));
    return out;
  }

  // the night from the first pull to the last: each pull where and how long it was, kills and wipes told apart by word too
  function timeline(d, DM) {
    const span = Math.max(1, d.end - d.start);
    const track = el("div", { class: "rp-track", role: "list", "aria-label": "Pulls through the night" });
    for (const p of d.pulls) {
      const a = el("a", { class: `rp-pull ${resCls(p)}`, href: `#/log/${p.id}`, role: "listitem",
        "aria-label": `Pull ${p.n}: ${p.boss.name}, ${resWord(p)}, ${mmss(p.secs)}`,
        style: `left:${((p.start - d.start) / span) * 100}%;width:max(4px, ${(p.secs / span) * 100}%)` });
      a.addEventListener("pointermove", (e) => DM.showTip(e, `<b>Pull ${p.n} · ${p.boss.name}</b><br>${resWord(p)} · ${mmss(p.secs)}<br>${clock(p.start)}`));
      a.addEventListener("pointerleave", () => DM.hideTip());
      track.append(a);
    }
    const ticks = el("div", { class: "rp-ticks" });
    const step = (span > 4 * 3600 ? 3600 : span > 1800 ? 900 : 300) * (innerWidth < 700 ? 2 : 1);
    for (let t = Math.ceil(d.start / step) * step; t <= d.end; t += step) {
      ticks.append(el("span", { style: `left:${((t - d.start) / span) * 100}%`, text: clock(t) }));
    }
    return el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "The night" }), el("span", { class: "rp-key" }, [
        el("span", { class: "rp-sw ok" }), "Kill", el("span", { class: "rp-sw bad" }), "Wipe", el("span", { class: "rp-sw off" }), "Other"])]),
      el("div", { class: "bd" }, [track, ticks])]);
  }

  // a boss's tries in order: how far down each got it (a kill: all the way)
  function bossCard(b, DM) {
    const bars = el("div", { class: "rp-tries", role: "img", "aria-label": `${b.name}: ${b.tries.length} pulls, best ${b.best == null ? "unknown" : b.best + "% left"}` },
      b.tries.map(([n, left]) => {
        const done = left == null ? 0 : 100 - left;
        const bar = el("span", { class: "rp-try" + (left === 0 ? " ok" : left == null ? " off" : ""), style: `--h:${Math.max(3, done)}%` });
        bar.addEventListener("pointermove", (e) => DM.showTip(e, `<b>Pull ${n}</b><br>${left === 0 ? "Kill" : left == null ? "Health not known" : `${left}% left`}`));
        bar.addEventListener("pointerleave", () => DM.hideTip());
        return bar;
      }));
    return el("section", { class: "panel rp-boss" }, [
      el("div", { class: "hd" }, [el("a", { href: `#/boss/${b.npc}`, class: "rp-bn" }, [bossPic(b.npc, "rp-bp"), el("span", { text: b.name })]),
        el("span", { class: "sub", text: b.kills ? `killed on pull ${b.firstKill}` : b.best != null ? `best ${b.best}% left` : "" })]),
      el("div", { class: "bd" }, [
        el("div", { class: "rp-facts" }, [fact("Pulls", b.pulls), fact("Kills", b.kills), fact("Wipes", b.wipes), fact("Time", long(b.secs))]),
        el("div", { class: "rp-chart" }, [el("span", { class: "rp-y", text: "100%" }), bars]),
        el("p", { class: "note", text: "Each bar is a pull: how much of the boss's health it took off. Green: the kill." })])]);
  }
  const fact = (k, v) => el("span", { class: "rp-fact" }, [el("b", { text: String(v) }), el("span", { text: k })]);

  // the night's pulls; with its tables (n), each wipe's first death: who, to what, when
  function pullsPanel(d, n) {
    const first = new Map();
    if (n) for (const x of n.deaths) if (!first.has(x[0]) || x[2] < first.get(x[0])[2]) first.set(x[0], x);
    const firstOf = (p) => {
      const x = failed(p.result) && first.get(p.n);
      return x ? el("span", { class: "rp-fd" }, [whoOf(n, x[1]), el("span", { class: "muted", text: ` · ${x[3] || "Unknown"} · ${mmss(x[2])}` })]) : null;
    };
    const heads = ["#", "Boss", "Result", "Length", "Started", "Players", ...(n ? ["First death"] : []), ""];
    const t = el("table", { class: "rp-table" }, [el("thead", {}, [el("tr", {}, heads
      .map((h, i) => el("th", { class: (i > 2 && h !== "First death" ? "n" : "") + (i === 4 || i === 5 || h === "First death" ? " rp-wide" : ""), text: h })))]),
    el("tbody", {}, d.pulls.map((p) => el("tr", {}, [
      el("td", { class: "faint", text: String(p.n) }),
      el("td", {}, [el("a", { href: `#/log/${p.id}`, text: p.boss.name })]),
      el("td", {}, [el("span", { class: `rp-res ${resCls(p)}`, text: (p.result === "kill" ? "✓ " : failed(p.result) ? "✕ " : "") + resWord(p), title: resultWhy(p.result) })]),
      el("td", { class: "n", text: mmss(p.secs) }), el("td", { class: "n rp-wide", text: clock(p.start) }),
      el("td", { class: "n rp-wide", text: String(p.players) }),
      n ? el("td", { class: "rp-wide" }, [firstOf(p)]) : null,
      el("td", { class: "n" }, [p.replay ? el("a", { href: `#/log/${p.id}/replay`, "aria-label": `Replay pull ${p.n}`, title: "Replay" },
        ["▶", el("span", { class: "rp-wide", text: " Replay" })]) : null])])))]);
    return el("section", { class: "panel rp-sp" }, [el("div", { class: "hd" }, [el("span", { text: "Pulls" })]),
      el("div", { class: "bd rp-scroll" }, [t])]);
  }

  function rosterPanel(d) {
    const rows = d.roster.map((r) => el("tr", { style: ccStyle(r.cls) || null }, [
      el("td", {}, [el("span", { class: "who" }, [classBadge(r.cls, ABBR[r.cls]),
        r.name ? el("a", { class: "nm", href: DMLog.charHref(r.server, r.name), text: r.name }) : el("span", { class: "nm anon", text: `Hidden ${r.cls}` })])]),
      el("td", { class: "n", text: String(r.pulls) }), el("td", { class: "n", text: String(r.kills) }),
      el("td", { class: "n b", text: num(r.dps) })]));
    return el("section", { class: "panel rp-sp" }, [el("div", { class: "hd" }, [el("span", { text: "Who was there" }),
      el("span", { class: "sub", text: "DPS: their median in the kills" })]),
    el("div", { class: "bd rp-scroll" }, [el("table", { class: "rp-table" }, [
      el("thead", {}, [el("tr", {}, [el("th", { text: "Player" }), el("th", { class: "n", text: "Pulls" }), el("th", { class: "n", text: "Kills" }),
        el("th", { class: "n", text: "DPS" })])]), el("tbody", {}, rows)])])]);
  }

  // On a log page: the night's pulls as a fight list (as WCL's): grouped by boss, each pull a tile with its result,
  // how far down the boss got (the bar fills with the progress, coloured by how close it came), length and time.
  // Sortable by order, boss % left or length; past a dozen, the rest behind "Show all". Empty when it was the only one.
  function nightStrip(id) {
    const box = el("div", { class: "fln", hidden: true });
    apiJSON(`v1/logs/${id}/report.json`).then((d) => {
      if (!d || d.pulls.length < 2) return;
      const me = d.pulls.find((p) => p.id === id);
      let sort = "n", all = false, whole = localStorage.getItem("dm-night-whole") === "1";
      const SORTS = { n: ["Order", (a, b) => a.n - b.n], hp: ["Boss %", (a, b) => (a.result === "kill" ? 0 : a.hp ?? 101) - (b.result === "kill" ? 0 : b.hp ?? 101) || a.n - b.n],
        secs: ["Length", (a, b) => b.secs - a.secs || a.n - b.n] };
      const tile = (p) => {
        const kill = p.result === "kill", left = kill ? 0 : p.hp, done = left == null ? 0 : 100 - left;
        const tier = kill ? "kill" : left == null ? "grey" : pzTier(done);
        return el("a", { class: `fl-t ${kill ? "ok" : failed(p.result) ? "bad" : "off"}${p.id === id ? " me" : ""}`, href: `#/log/${p.id}`,
          title: `Pull ${p.n}: ${p.boss.name}, ${resWord(p)}, ${mmss(p.secs)}, ${clock(p.start)}`, "aria-current": p.id === id ? "page" : null }, [
          el("span", { class: "fl-l" }, [kill ? el("b", { class: "fl-kill", text: "✓ Kill" }) : el("b", { class: `fl-pct pzc-${tier}`, text: left == null ? resultWord(p.result) : `${left}%` })]),
          el("span", { class: "fl-r" }, [el("span", { class: "fl-n", text: `#${p.n}` }), el("span", { text: mmss(p.secs) }), el("span", { class: "muted", text: clock(p.start) })]),
          el("span", { class: "fl-bar" }, [el("span", { class: `pzb-${tier}`, style: `width:${kill ? 100 : Math.max(2, done)}%` })])]);
      };
      const draw = () => {
        const groups = new Map();
        for (const p of d.pulls) (groups.get(p.boss.npc) || groups.set(p.boss.npc, { boss: p.boss, pulls: [] }).get(p.boss.npc)).pulls.push(p);
        const kills = d.pulls.filter((p) => p.result === "kill").length;
        box.replaceChildren(...[
          el("div", { class: "fl-hd" }, [
            el("span", { class: "fl-k" }, [el("b", { text: `Pull ${me ? me.n : "?"}` }), ` of ${d.pulls.length} this night · ${kills} kill${kills === 1 ? "" : "s"}, ${d.pulls.length - kills} other`]),
            el("span", { class: "spacer" }),
            el("div", { class: "seg", role: "group", "aria-label": "Sort pulls" }, Object.entries(SORTS).map(([k, [label]]) =>
              el("button", { class: "seg-b" + (sort === k ? " on" : ""), text: label, "aria-pressed": String(sort === k), onclick: () => { sort = k; draw(); } }))),
            el("a", { class: "fl-go", href: `#/report/${d.id}`, text: "The night's report ›" })]),
          ...[...groups.values()].filter((g) => whole || groups.size < 3 || !me || g.boss.npc === me.boss.npc).map((g) => {
            const list = g.pulls.slice().sort(SORTS[sort][1]), cut = all ? list : list.slice(0, 12);
            if (!all && me && !cut.includes(me) && list.includes(me)) cut[cut.length - 1] = me;  // this pull always shows
            return el("div", { class: "fl-g" }, [
              el("div", { class: "fl-gh" }, [bossPic(g.boss.npc, "fl-bp"), el("b", { text: g.boss.name }),
                el("span", { class: "muted", text: `${g.pulls.length} pull${g.pulls.length === 1 ? "" : "s"}` })]),
              el("div", { class: "fl-tiles" }, [...cut.map(tile),
                list.length > cut.length ? el("button", { class: "fl-more", text: `Show all ${list.length}`, onclick: () => { all = true; draw(); } }) : null].filter(Boolean))]);
          }),
          // a long night folds to this boss's pulls, the other bosses as one row of chips (each opens its kill, or its best pull)
          !whole && groups.size >= 3 && me ? el("div", { class: "fl-others" }, [
            ...[...groups.values()].filter((g) => g.boss.npc !== me.boss.npc).map((g) => {
              const best = g.pulls.find((p) => p.result === "kill") || g.pulls.slice().sort(SORTS.hp[1])[0], kill = best.result === "kill";
              return el("a", { class: "fl-oc" + (kill ? " ok" : ""), href: `#/log/${best.id}`, title: `${g.boss.name}: ${g.pulls.length} pull${g.pulls.length === 1 ? "" : "s"}, ${resWord(best)}` }, [
                bossPic(g.boss.npc, "fl-bp"), el("span", { text: g.boss.name }), el("b", { text: kill ? "✓" : best.hp != null ? `${best.hp}%` : "–" })]);
            }),
            el("button", { class: "fl-more", text: `Every pull (${d.pulls.length})`, onclick: () => { whole = true; localStorage.setItem("dm-night-whole", "1"); draw(); } })]) : null,
          whole && groups.size >= 3 && me ? el("button", { class: "fl-more fl-fold", text: `Just ${me.boss.name}`, onclick: () => { whole = false; localStorage.removeItem("dm-night-whole"); draw(); } }) : null].filter(Boolean));
      };
      draw(); box.hidden = false;
    }).catch(() => {});
    return box;
  }

  // The latest nights as cards: their bosses, pulls and kills. For the Logs page.
  async function reportsPanel() {
    const d = await apiJSON("v1/logs/reports.json").catch(() => null);
    const list = (d && d.reports) || [];
    const card = (r) => el("a", { class: "rp-card", href: `#/report/${r.id}` }, [
      el("span", { class: "rp-card-pics" }, r.bosses.slice(0, 3).map((b) => bossPic(b.npc, "rp-card-pic") || el("span", { class: "bpic rp-card-pic none" }))),
      el("span", { class: "rp-card-tx" }, [
        el("b", { text: r.bosses.map((b) => b.name).join(", ") }),
        el("span", { class: "muted", text: `${r.place ? r.place + " · " : ""}${new Date(r.start * 1000).toLocaleDateString()} ${clock(r.start)}` }),
        el("span", { class: "rp-card-m" }, [
          el("span", { text: `${r.pulls} pull${r.pulls === 1 ? "" : "s"}` }),
          el("span", { class: r.kills ? "rp-res ok" : "rp-res bad", text: r.kills ? `✓ ${r.kills} kill${r.kills === 1 ? "" : "s"}` : "✕ no kill" }),
          el("span", { text: long(r.end - r.start) }), el("span", { text: `${r.players} player${r.players === 1 ? "" : "s"}` })])]),
    ]);
    return el("section", { class: "panel", style: "margin-bottom:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Recent reports" }), el("span", { class: "sub", text: "a night of pulls each" })]),
      el("div", { class: "bd" }, list.length ? [el("div", { class: "rp-cards" }, list.slice(0, 8).map(card))]
        : [el("p", { class: "muted", text: "No reports yet." })])]);
  }

  window.DMReport = { viewReport, nightStrip, reportsPanel };
})();
