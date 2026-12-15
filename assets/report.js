// #/report/<log id>: a night of pulls, as Warcraft Logs' reports. The server's /v1/logs/<id>/report.json: the logs
// the uploaders of that log sent before and after it, while no more than 40 minutes pass between pulls. Also the
// strip on a log page that places it in its night.
(function () {
  "use strict";
  const ABBR = { Gladiator: "Gl", Templar: "Te", Assassin: "As", Ranger: "Ra", Sorcerer: "So", Spiritmaster: "Sp",
    Cleric: "Cl", Chanter: "Ch", Brawler: "Br" };
  const num = (n) => n == null ? "—" : Math.round(n).toLocaleString("en-US");
  const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const long = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`;
  const resWord = (p) => p.result === "kill" ? "Kill" : p.result === "wipe" ? `Wipe${p.hp != null ? ` · ${p.hp}%` : ""}`
    : p.result === "timeout" ? "Out of time" : p.result === "left" ? "Left" : "Unfinished";
  const resCls = (p) => p.result === "kill" ? "ok" : p.result === "wipe" ? "bad" : "off";

  async function viewReport(view, id, DM) {
    const d = await apiJSON(`v1/logs/${id}/report.json`).catch(() => null);
    if (!d) { view.append(el("p", { class: "muted", text: "No such report, or this site isn't connected to a DisMeter server." })); return; }
    if (d.id !== id) history.replaceState(null, "", `#/report/${d.id}`);
    const kills = d.pulls.filter((p) => p.result === "kill").length;
    const names = d.bosses.map((b) => b.name);
    view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/bosses", text: "Logs" }), document.createTextNode(" › "),
      el("span", { text: "Report" })]));
    view.append(withArt(el("div", { class: "boss-head" }, [
      bossPic(d.bosses[0].npc, "head-pic"),
      el("div", {}, [el("h1", { text: names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ") }),
        el("div", { class: "where", text: `${d.pulls[0].place || ""} · ${new Date(d.start * 1000).toLocaleDateString()} ${clock(d.start)}–${clock(d.end)}` })]),
    ]), d.bosses[0].npc));
    view.append(el("div", { class: "tiles" }, [DM.tile("Pulls", String(d.pulls.length)), DM.tile("Kills", String(kills)),
      DM.tile("Wipes", String(d.pulls.filter((p) => p.result === "wipe").length)), DM.tile("In combat", long(d.fight)),
      DM.tile("Night", long(d.end - d.start)), DM.tile("Players", String(d.roster.length))]));
    view.append(timeline(d, DM));
    view.append(el("div", { class: "rp-bosses" }, d.bosses.map((b) => bossCard(b, DM))));
    view.append(pullsPanel(d));
    view.append(rosterPanel(d));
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

  function pullsPanel(d) {
    const t = el("table", { class: "rp-table" }, [el("thead", {}, [el("tr", {}, ["#", "Boss", "Result", "Length", "Started", "Players", ""]
      .map((h, i) => el("th", { class: (i > 2 ? "n" : "") + (i === 4 || i === 5 ? " rp-wide" : ""), text: h })))]),
    el("tbody", {}, d.pulls.map((p) => el("tr", {}, [
      el("td", { class: "faint", text: String(p.n) }),
      el("td", {}, [el("a", { href: `#/log/${p.id}`, text: p.boss.name })]),
      el("td", {}, [el("span", { class: `rp-res ${resCls(p)}`, text: (p.result === "kill" ? "✓ " : p.result === "wipe" ? "✕ " : "") + resWord(p) })]),
      el("td", { class: "n", text: mmss(p.secs) }), el("td", { class: "n rp-wide", text: clock(p.start) }),
      el("td", { class: "n rp-wide", text: String(p.players) }),
      el("td", { class: "n" }, [p.replay ? el("a", { href: `#/log/${p.id}/replay`, text: "▶ Replay" }) : null])])))]);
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

  // On a log page: where this pull was in its night, and a link to the report. Empty when it was the only one.
  function nightStrip(id) {
    const box = el("div", { class: "rp-strip", hidden: true });
    apiJSON(`v1/logs/${id}/report.json`).then((d) => {
      if (!d || d.pulls.length < 2) return;
      const me = d.pulls.find((p) => p.id === id);
      box.append(el("span", { class: "rp-strip-k", text: `Pull ${me ? me.n : "?"} of ${d.pulls.length} this night` }),
        el("span", { class: "rp-dots" }, d.pulls.map((p) => el("a", { class: `rp-dot ${resCls(p)}${p.id === id ? " me" : ""}`, href: `#/log/${p.id}`,
          title: `Pull ${p.n}: ${p.boss.name}, ${resWord(p)}`, "aria-label": `Pull ${p.n}: ${p.boss.name}, ${resWord(p)}`, text: String(p.n) }))),
        el("a", { class: "rp-strip-go", href: `#/report/${d.id}`, text: "The night's report ›" }));
      box.hidden = false;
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
          el("span", { text: long(r.end - r.start) }), el("span", { text: `${r.players} players` })])]),
    ]);
    return el("section", { class: "panel", style: "margin-bottom:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Recent reports" }), el("span", { class: "sub", text: "a night of pulls each" })]),
      el("div", { class: "bd" }, list.length ? [el("div", { class: "rp-cards" }, list.slice(0, 8).map(card))]
        : [el("p", { class: "muted", text: "No reports yet." })])]);
  }

  window.DMReport = { viewReport, nightStrip, reportsPanel };
})();
