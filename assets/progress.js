// #/progress[/<dungeon>]: the race, as Warcraft Logs' and raider.io's progress pages. The server's /v1/progress.json:
// each boss's first kill on record and by which legion, and each legion's progress through the bosses. A legion has
// a pull when at least half the group were its members; and the fastest full clears of each dungeon. Server names are assets/game/field.json's.
(function () {
  "use strict";
  const day = (t) => new Date(t * 1000).toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
  let servers = null;
  const serverNames = () => servers || (servers = fetch("assets/game/field.json").then((r) => (r.ok ? r.json() : {}))
    .then((d) => new Map(d.servers || [])).catch(() => new Map()));

  // the race within one server group (NA East, Europe...): its legions, characters and clears, and each boss's first
  // kill there, worked out from those (a region's "realm first"). Kill counts are the world's only, so they go.
  function regional(d, r) {
    if (r === "") return d;
    const legions = d.legions.filter((L) => inRegion(L.server, r)), characters = (d.characters || []).filter((c) => inRegion(c.server, r));
    const bosses = d.bosses.map((b) => {
      const k = String(b.npc);
      let first = null, firstAny = null, best = null, n = 0;
      for (const L of legions) {
        const got = L.bosses[k];
        if (!got) continue;
        if (got[0] != null) {
          n++;
          if (!first || got[0] < first.start) first = { start: got[0], log: got[1], server: L.server, legion: L.legion };
        } else if (got[1] != null) best = best == null ? got[1] : Math.min(best, got[1]);
      }
      for (const c of characters) {
        const got = c.bosses[k];
        if (got && (!firstAny || got[0] < firstAny.start)) firstAny = { start: got[0], log: got[1] };
      }
      const killed = !!(first || firstAny);
      return { ...b, first, firstAny, kills: killed ? 1 : 0, legions: n, best: killed ? null : best, regional: true };
    });
    return { ...d, bosses, legions, characters, clears: (d.clears || []).filter((c) => c.server != null && inRegion(c.server, r)), region: r };
  }

  async function viewProgress(view, DM, place) {
    const [world, names] = await Promise.all([apiJSON("v1/progress.json").catch(() => null), serverNames(), loadLookup(), loadServers()]);
    const server = (id) => srvLabel(id, true);
    view.append(el("div", { class: "crumbs" }, [el("a", { href: "#/rankings", text: "Rankings" }), document.createTextNode(" › "),
      el("span", { text: "Progression" })]));
    view.append(el("h1", { text: "Progression" }), el("p", { class: "lead", text: "Which legion killed each boss first, and how far "
      + "every legion has got, from DisMeter players' logs. A legion has a pull when at least half the group were its members." }));
    if (!world || !world.bosses.length) { view.append(el("p", { class: "muted", text: "No logs yet, or this site isn't connected to a DisMeter server." })); return; }
    const at = el("div"), body = el("div");
    view.append(el("div", { class: "pg-region" }, [el("span", { class: "muted", text: "Race in" }), regionSelect(() => show())]), at, body);
    const show = () => { at.replaceChildren(); body.replaceChildren(); race(at, body, regional(world, regionPref.get()), DM, decodeURIComponent(location.hash.split("/")[2] || place || "")); };
    show();
  }

  function race(view, body, d, DM, place) {
    const server = (id) => srvLabel(id, true);
    const places = [...new Set(d.bosses.map((b) => b.place || "Elsewhere"))];
    const pick = { place: places.includes(place) ? place : "" };
    const killed = d.bosses.filter((b) => b.kills);
    const firstOf = (b) => b.first || b.firstAny;
    const latest = killed.filter(firstOf).sort((a, b) => firstOf(b).start - firstOf(a).start)[0];
    view.append(el("div", { class: "tiles pg-tiles" }, [
      DM.tile("Bosses killed", `${killed.length} of ${d.bosses.length}`),
      DM.tile("Legions racing", String(d.legions.length)),
      DM.tile(d.region ? `Latest ${groupOf(d.region * 100).name} first` : "Latest first kill", latest ? latest.name : "—", latest ? `${latest.first ? latest.first.legion : "a pick-up group"} · ${day(firstOf(latest).start)}` : ""),
    ]));

    const draw = () => {
      history.replaceState(null, "", `#/progress${pick.place ? "/" + encodeURIComponent(pick.place) : ""}`);
      body.replaceChildren(racePanel(d, pick, places, server, draw), playersPanel(d, pick, server, DM), speedPanel(d, pick, server, DM), firstsPanel(d, pick, server));
    };
    draw();
  }

  // each legion's progress through the chosen dungeon's bosses (or every boss): ranked by bosses killed, then by
  // who got there first
  function racePanel(d, pick, places, server, redraw) {
    const bosses = d.bosses.filter((b) => !pick.place || (b.place || "Elsewhere") === pick.place);
    const rows = d.legions.map((L) => {
      const mine = bosses.map((b) => ({ b, got: L.bosses[b.npc] || null }));
      const kills = mine.filter((m) => m.got && m.got[0] != null);
      return { L, mine, kills: kills.length, reached: kills.length ? Math.max(...kills.map((m) => m.got[0])) : Infinity };
    }).filter((r) => r.mine.some((m) => m.got)).sort((a, b) => b.kills - a.kills || a.reached - b.reached || a.L.legion.localeCompare(b.L.legion));
    const filter = el("label", { class: "rp-sel" }, [el("span", { text: "Dungeon" }), el("select", { onchange: (e) => { pick.place = e.target.value; redraw(); } },
      [el("option", { value: "", text: "Every dungeon" }), ...places.map((p) => el("option", { value: p, text: p, selected: pick.place === p ? "" : null }))])]);
    const box = el("section", { class: "panel" }, [el("div", { class: "hd pg-hd" }, [el("span", { text: "Legion progress" }),
      el("span", { class: "sub", text: `${bosses.length} boss${bosses.length === 1 ? "" : "es"}` }), filter])]);
    if (!rows.length) { box.append(el("div", { class: "bd" }, [el("p", { class: "muted", text: "No legion group has pulled these bosses yet: a pull counts for a legion when at least half the group, "
      + "and two or more, are its members. Pick-up groups' kills are in the first kills below." })])); return box; }
    const list = el("div", { class: "pg-list", role: "table", "aria-label": "Legion progress" }, [el("div", { class: "pg-row pg-head", role: "row" }, [
      el("span", { class: "r", role: "columnheader", text: "#" }), el("span", { role: "columnheader", text: "Legion" }),
      el("span", { class: "n", role: "columnheader", text: "Killed" }), el("span", { role: "columnheader", text: "Bosses", title: "One segment a boss: full, killed; part full, how far their best wipe got" }),
      el("span", { class: "n pg-when", role: "columnheader", text: "Reached" })])]);
    rows.forEach((r, i) => {
      const segs = r.mine.map(({ b, got }, k) => {
        const dead = got && got[0] != null, left = got && got[0] == null ? got[1] : null;
        const fill = dead ? 100 : left != null ? Math.max(0, 100 - left) : 0;
        const tip = `<b>${esc(b.name)}</b><br>${dead ? `Killed ${day(got[0])}` : left != null ? `Not killed · best wipe ${left}% left` : "Not pulled"}`;
        const next = k > 0 && (r.mine[k - 1].b.place || "") !== (b.place || "");  // a new dungeon starts: a wider gap
        const s = el(dead ? "a" : "span", { class: "pg-seg" + (dead ? " dead" : "") + (next ? " pg-next" : ""), href: dead ? `#/log/${got[1]}` : null,
          "aria-label": `${b.name}: ${dead ? "killed " + day(got[0]) : left != null ? `best wipe ${left}% left` : "not pulled"}` },
        [el("span", { class: "pg-fill", style: `width:${fill}%` })]);
        s.addEventListener("pointermove", (e) => DM.showTip(e, tip));
        s.addEventListener("pointerleave", () => DM.hideTip());
        return s;
      });
      list.append(el("div", { class: "pg-row", role: "row" }, [
        el("span", { class: "r", text: String(i + 1) }),
        el("span", { class: "pg-who" }, [el("a", { href: DMLog.legionHref(r.L.server, r.L.legion), text: r.L.legion }),
          el("span", { class: "muted", text: `${server(r.L.server)} · ${r.L.members} seen` })]),
        el("span", { class: "n b", text: `${r.kills}/${bosses.length}` }),
        el("span", { class: "pg-segs", style: `grid-template-columns:repeat(${bosses.length}, minmax(0, 1fr))` }, segs),
        el("span", { class: "n muted pg-when", text: r.kills ? day(r.reached) : "—" })]));
    });
    box.append(el("div", { class: "bd" }, [list, el("p", { class: "note", text: "Each segment is a boss, by dungeon, in the order they first fell: "
      + "full when the legion killed it (click for the log), part full by how far their best wipe got. Ranked by bosses killed, then by who got there first." })]));
    return box;
  }

  // the characters' race (raider.io's): each named character by bosses killed, then by who got there first. Groups
  // are often pick-up groups of many legions, whose players race here
  function playersPanel(d, pick, server, DM) {
    const bosses = d.bosses.filter((b) => !pick.place || (b.place || "Elsewhere") === pick.place);
    const rows = (d.characters || []).map((c) => {
      const got = bosses.map((b) => ({ b, at: c.bosses[b.npc] || null })), mine = got.filter((g) => g.at);
      return { c, got, kills: mine.length, reached: mine.length ? Math.max(...mine.map((g) => g.at[0])) : Infinity };
    }).filter((r) => r.kills).sort((a, b) => b.kills - a.kills || a.reached - b.reached || a.c.name.localeCompare(b.c.name)).slice(0, 25);
    if (!rows.length) return el("div");
    const list = el("div", { class: "pg-list", role: "table", "aria-label": "Characters' progress" }, [el("div", { class: "pg-row pg-head", role: "row" }, [
      el("span", { class: "r", role: "columnheader", text: "#" }), el("span", { role: "columnheader", text: "Character" }),
      el("span", { class: "n", role: "columnheader", text: "Killed" }), el("span", { role: "columnheader", text: "Bosses" }),
      el("span", { class: "n pg-when", role: "columnheader", text: "Reached" })])]);
    rows.forEach((r, i) => {
      const segs = r.got.map(({ b, at }, k) => {
        const next = k > 0 && (r.got[k - 1].b.place || "") !== (b.place || "");
        const s = el(at ? "a" : "span", { class: "pg-seg" + (at ? " dead" : "") + (next ? " pg-next" : ""), href: at ? `#/log/${at[1]}` : null,
          "aria-label": `${b.name}: ${at ? "killed " + day(at[0]) : "not killed"}` }, [el("span", { class: "pg-fill", style: `width:${at ? 100 : 0}%` })]);
        const tip = `<b>${esc(b.name)}</b><br>${at ? `First killed ${day(at[0])}` : "Not killed in a log yet"}`;
        s.addEventListener("pointermove", (e) => DM.showTip(e, tip)); s.addEventListener("pointerleave", () => DM.hideTip());
        return s;
      });
      list.append(el("div", { class: "pg-row", role: "row" }, [el("span", { class: "r", text: String(i + 1) }),
        el("span", { class: "pg-who" }, [el("a", { href: DMLog.charHref(r.c.server, r.c.name), style: ccStyle(r.c.class) || null, class: "pg-char" },
          [classBadge(r.c.class, ""), el("span", { text: r.c.name })]), el("span", { class: "muted", text: `${r.c.class || "Unknown class"} · ${server(r.c.server)}` })]),
        el("span", { class: "n b", text: `${r.kills}/${bosses.length}` }),
        el("span", { class: "pg-segs", style: `grid-template-columns:repeat(${bosses.length}, minmax(0, 1fr))` }, segs),
        el("span", { class: "n muted pg-when", text: day(r.reached) })]));
    });
    return el("section", { class: "panel rp-sp" }, [el("div", { class: "hd" }, [el("span", { text: "Characters' progress" }),
      el("span", { class: "sub", text: "every group counts, pick-up groups too" })]),
      el("div", { class: "bd" }, [list, el("p", { class: "note", text: "Each named character's bosses killed in public logs, whatever group they were in; "
        + "ranked by bosses killed, then by who got there first. The top 25." })])]);
  }

  // Warcraft Logs' speed rankings: each legion's fastest full clear of a dungeon in one night, the fastest first
  function speedPanel(d, pick, server, DM) {
    const clears = (d.clears || []).filter((c) => !pick.place || c.place === pick.place);
    if (!clears.length) return el("div");
    const groups = new Map();
    for (const c of clears) (groups.get(c.place) || groups.set(c.place, []).get(c.place)).push(c);
    const long = (s) => s >= 3600 ? `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m` : mmss(s);
    const table = (place, list) => {
      const most = Math.max(...list.map((c) => c.secs)), bosses = d.bosses.filter((b) => b.place === place && b.kills).length;
      return el("div", { class: "pg-group" }, [el("h3", { class: "rp-h3" }, [document.createTextNode(place),
        el("span", { class: "muted", text: ` · ${bosses} bosses` })]),
        el("div", { class: "sp-list", role: "table", "aria-label": `Fastest clears of ${place}` }, [
          el("div", { class: "sp-row pg-head", role: "row" }, ["#", "Group", "Time", "", "Pulls", "Date"].map((t, i) =>
            el("span", { role: "columnheader", class: ["r", "", "n", "sp-barh", "n sp-pulls", "n pg-when"][i], text: t }))),
          ...list.map((c, i) => {
            const row = el("a", { class: "sp-row" + (i === 0 ? " top" : ""), role: "row", href: `#/report/${c.log}` }, [
              el("span", { class: "r", text: String(i + 1) }),
              el("span", { class: "pg-who" }, c.legion ? [el("b", { text: c.legion }), el("span", { class: "muted", text: server(c.server) })]
                : [el("b", { text: "Pick-up group" }), el("span", { class: "muted", text: "players of many legions" })]),
              el("span", { class: "n b", text: long(c.secs) }),
              el("span", { class: "sp-bar" }, [el("span", { style: `width:${(c.secs / most) * 100}%` })]),
              el("span", { class: "n sp-pulls" }, [String(c.pulls), c.wipes ? el("span", { class: "muted sp-w", text: ` (${c.wipes} wipe${c.wipes === 1 ? "" : "s"})` }) : null]),
              el("span", { class: "n muted pg-when", text: day(c.start) })]);
            const tip = `<b>${esc(c.legion || "A pick-up group")}</b> · ${esc(place)}<br>${long(c.secs)} from the first pull to the last kill<br>`
              + `${c.pulls} pulls, ${c.wipes} wipe${c.wipes === 1 ? "" : "s"}${i ? ` · +${long(c.secs - list[0].secs)} behind the fastest` : " · the fastest"}`;
            row.addEventListener("pointermove", (e) => DM.showTip(e, tip));
            row.addEventListener("pointerleave", () => DM.hideTip());
            return row;
          })])]);
    };
    return el("section", { class: "panel rp-sp" }, [el("div", { class: "hd" }, [el("span", { text: "Fastest clears" }),
      el("span", { class: "sub", text: "every boss of a dungeon in one night, by a legion or a pick-up group" })]),
      el("div", { class: "bd" }, [...[...groups].map(([p, l]) => table(p, l)), el("p", { class: "note", text: "Timed from a group's first pull "
        + "of the night to the kill of the dungeon's last boss, trash and wipes included; a night ends after 40 minutes without a pull. Click for the night's report." })])]);
  }

  // each boss's first kill on record, by dungeon
  function firstsPanel(d, pick, server) {
    const groups = new Map();
    for (const b of d.bosses) if (!pick.place || (b.place || "Elsewhere") === pick.place) {
      const k = b.place || "Elsewhere";
      (groups.get(k) || groups.set(k, []).get(k)).push(b);
    }
    const card = (b) => el("div", { class: "pg-first" + (b.kills ? "" : " none") }, [
      bossPic(b.npc, "pg-pic") || mobPic(b.name) || el("span", { class: "bpic pg-pic none" }),
      el("div", { class: "pg-ft" }, [
        el("a", { class: "pg-bn", href: `#/boss/${b.npc}`, text: b.name }),
        b.first ? el("span", {}, [el("span", { class: "muted", text: "First: " }), el("a", { href: DMLog.legionHref(b.first.server, b.first.legion), text: b.first.legion }),
          el("span", { class: "muted", text: ` · ${server(b.first.server)}` })])
          : el("span", { class: "muted", text: b.kills ? "First: a pick-up group" : b.best != null ? `Not killed yet · best wipe ${b.best}% left` : "Not killed yet" }),
        el("span", { class: "muted pg-meta" }, [(b.first || b.firstAny) ? el("a", { href: `#/log/${(b.first || b.firstAny).log}`, text: day((b.first || b.firstAny).start) }) : null,
          b.kills && !b.regional ? document.createTextNode(`${b.first || b.firstAny ? " · " : ""}${b.kills} kill${b.kills === 1 ? "" : "s"}${b.legions ? ` · ${b.legions} legion${b.legions === 1 ? "" : "s"}` : ""}`) : null]),
      ])]);
    return el("section", { class: "panel rp-sp" }, [el("div", { class: "hd" }, [el("span", { text: "First kills" }), el("span", { class: "sub", text: d.region ? `on ${groupOf(d.region * 100).name} servers` : "on record" })]),
      el("div", { class: "bd" }, [...groups].map(([place, list]) => el("div", { class: "pg-group" }, [el("h3", { class: "rp-h3", text: place }),
        el("div", { class: "pg-firsts" }, list.map(card))])))]);
  }

  // the home page's: the top five legions, each with bosses killed and a bar of them; fills itself in
  function raceTeaser() {
    const box = el("section", { class: "panel", style: "margin-top:18px", hidden: true });
    Promise.all([apiJSON("v1/progress.json"), serverNames(), loadServers()]).then(([d, names]) => {
      const r = regionPref.get(), legions = d ? d.legions.filter((L) => inRegion(L.server, r)) : [];  // the chosen region's race
      if (!legions.length) return;
      const all = d.bosses.length;
      box.append(el("div", { class: "hd" }, [el("span", { text: r === "" ? "Legion race" : `Legion race · ${groupOf(r * 100).name}` }), el("a", { class: "sub", href: "#/progress", text: "Progression ›" })]),
        el("div", { class: "bd" }, legions.slice(0, 5).map((L, i) => el("a", { class: "pg5", href: DMLog.legionHref(L.server, L.legion) }, [
          el("span", { class: "r", text: String(i + 1) }),
          el("span", { class: "pg5-who" }, [el("b", { text: L.legion }), el("span", { class: "muted", text: srvLabel(L.server) })]),
          el("span", { class: "pg5-bar", title: `${L.kills} of ${all} bosses killed` }, [el("span", { style: `width:${(L.kills / (all || 1)) * 100}%` })]),
          el("b", { class: "n", text: `${L.kills}/${all}` })]))));
      box.hidden = false;
    }).catch(() => {});
    return box;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // a legion's place in the race: {rank, of, kills, bosses} or null
  async function placeOf(server, legion) {
    const d = await apiJSON("v1/progress.json").catch(() => null);
    const i = d ? d.legions.findIndex((L) => L.server === +server && L.legion === legion) : -1;
    return i < 0 ? null : { rank: i + 1, of: d.legions.length, kills: d.legions[i].kills, bosses: d.bosses.length };
  }
  const serverName = async (id) => (await loadServers(), srvLabel(id, true));

  window.DMProgress = { viewProgress, raceTeaser, placeOf, serverName, serverNames };
})();
