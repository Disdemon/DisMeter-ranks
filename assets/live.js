// #/live and #/live/<key>: boss fights as they happen. DisMeter sends the meter every few seconds while a
// boss fight runs (POST /v1/live, live.py); these pages read GET /v1/live.json and /v1/live/<key>.json and
// read them again while the fight goes on. When the fight's log comes in, the page links to it.
(function () {
  "use strict";
  const ABBR = { Gladiator: "Gl", Templar: "Te", Assassin: "As", Ranger: "Ra", Sorcerer: "So", Spiritmaster: "Sp",
    Cleric: "Cl", Chanter: "Ch", Brawler: "Br" };
  const STATE = { going: ["live", "● Live"], kill: ["ok", "✓ Kill"], wipe: ["bad", "✕ Wipe"], stopped: ["off", "Stopped"] };
  const MODES = [["done", "Damage", "DPS"], ["healing", "Healing", "HPS"], ["taken", "Damage taken", "DTPS"]];
  const short = (n) => n >= 1e9 ? (n / 1e9).toFixed(2) + "b" : n >= 1e6 ? (n / 1e6).toFixed(2) + "m" : n >= 1e4 ? (n / 1e3).toFixed(1) + "k"
    : Math.round(n).toLocaleString("en-US");
  const hpText = (hp) => `${(hp / 10).toFixed(hp % 10 ? 1 : 0)}%`;

  function stateChip(s) {
    const [cls, text] = STATE[s] || STATE.stopped;
    return el("span", { class: `lv-state ${cls}`, text });
  }

  function whoEl(r) {
    return el("span", { class: "who" }, [classBadge(r.cls, ABBR[r.cls]),
      el("span", { class: "nm" + (r.name ? "" : " anon"), text: r.name || `Hidden ${r.cls}` })]);
  }

  // the boss's health as a bar: what's left, and the number beside it
  function hpBar(hp) {
    return el("span", { class: "lv-hp", title: `Boss health ${hpText(hp)}` }, [
      el("span", { class: "lv-hp-track" }, [el("span", { class: "lv-hp-fill", style: `width:${hp / 10}%` })]),
      el("span", { class: "lv-hp-n", text: hpText(hp) })]);
  }

  // Read a feed now and again every few seconds while the page is open; stop() when the view goes.
  function poller(path, every, got) {
    let timer = 0, live = true;
    const tick = async () => {
      const d = await apiJSON(path).catch(() => null);
      if (!live) return;
      const again = got(d);
      if (again) timer = setTimeout(tick, Math.max(5, (d && d.every) || every) * 1000);
    };
    tick();
    return () => { live = false; clearTimeout(timer); };
  }

  // one fight in a list: boss, health, time and the party's damage
  function fightCard(f) {
    return el("a", { class: "lv-card" + (f.state === "going" ? " going" : ""), href: `#/live/${f.key}` }, [
      bossPic(f.boss, "lv-pic") || el("span", { class: "bpic lv-pic none" }),
      el("div", { class: "lv-tx" }, [
        el("div", { class: "lv-top" }, [el("b", { text: f.name || `Boss ${f.boss}` }), stateChip(f.state)]),
        el("span", { class: "lv-meta", text: [f.place, mmss(f.secs), `${f.players} player${f.players === 1 ? "" : "s"}`].filter(Boolean).join(" · ") }),
        hpBar(f.hp),
        el("span", { class: "lv-meta" }, [el("b", { text: short(f.dps) }), " party dps",
          f.top ? el("span", { class: "faint", text: ` · top ${f.top.name || f.top.cls} ${short(f.top.dps)}` }) : null]),
      ]),
    ]);
  }

  // Home: what's being fought right now. Returns the panel; stop() ends its reading.
  function livePanel() {
    const body = el("div", { class: "bd" }, [el("p", { class: "muted", text: "Asking the server…" })]);
    const count = el("span", { class: "lv-count" });
    const panel = el("section", { class: "panel lv-panel" }, [
      el("div", { class: "hd" }, [el("span", {}, ["Live now ", count]), el("a", { class: "sub", href: "#/live", text: "All live fights ›" })]), body]);
    const stop = poller("v1/live.json", 10, (d) => {
      if (!d) { body.replaceChildren(el("p", { class: "muted", text: "Live fights show here when this site is connected to a DisMeter server." })); return false; }
      const going = d.fights.filter((f) => f.state === "going");
      count.textContent = going.length ? String(going.length) : "";
      const shown = (going.length ? going : d.fights).slice(0, 4);
      body.replaceChildren(shown.length ? el("div", { class: "lv-cards" }, shown.map(fightCard))
        : el("p", { class: "muted", text: "No boss fights live right now. They show here while DisMeter players are in one." }));
      return true;
    });
    return { node: panel, stop };
  }

  async function viewLive(view, key, DM) {
    if (!key) return viewList(view, DM);
    const head = el("div"), chart = el("div"), meter = el("div");
    view.append(head, chart, meter);
    let mode = "done", last = null, clock = 0;
    const draw = (d) => {
      last = d;
      const tiles = el("div", { class: "tiles" }, [
        DM.tile("Time", mmss(d.secs)), DM.tile("Party DPS", short(d.dps)),
        DM.tile("Players", String(d.players)),
        DM.tile("Deaths", String(d.rows.reduce((n, r) => n + r.deaths, 0)))]);
      head.replaceChildren(el("section", { class: "lv-hero" }, [
        bossPic(d.boss, "lv-hero-pic") || el("span", { class: "bpic lv-hero-pic none" }),
        el("div", { class: "lv-hero-tx" }, [
          el("div", { class: "eyebrow" }, [stateChip(d.state), " ", d.place || ""]),
          el("h1", { text: d.name || `Boss ${d.boss}` }),
          el("p", { class: "muted", text: d.state === "going" ? `Updated ${Math.round(d.updated)} s ago · reads again every ${d.every} s`
            : d.state === "stopped" ? "The meter stopped sending: the game may have closed." : `Ended ${new Date((d.start + d.secs) * 1000).toLocaleTimeString()}` }),
          d.log ? el("a", { class: "btn primary", href: `#/log/${d.log}`, text: "Open the full log ›" })
            : d.state !== "going" ? el("p", { class: "faint", text: "The full log shows here once it's uploaded." }) : null,
        ]),
        el("div", { class: "lv-hero-hp" }, [hpBar(d.hp)]),
      ]), tiles);
      chart.replaceChildren(hpChart(d, DM));
      drawMeter();
    };
    const drawMeter = () => {
      const d = last, [, title, rate] = MODES.find((m) => m[0] === mode);
      const rows = d.rows.filter((r) => r[mode] > 0).sort((a, b) => b[mode] - a[mode]);
      const all = rows.reduce((n, r) => n + r[mode], 0) || 1, max = rows.length ? rows[0][mode] : 1, secs = d.secs || 1;
      const seg = el("div", { class: "seg", role: "group", "aria-label": "Table" }, MODES.map(([id, label]) =>
        el("button", { class: "seg-b" + (id === mode ? " on" : ""), "aria-pressed": String(id === mode), text: label, onclick: () => { mode = id; drawMeter(); } })));
      const table = el("div", { class: "mt lv-mt" }, [el("div", { class: "mt-row mt-head" }, [
        el("span", { class: "r" }), el("span", { text: "Player" }), el("span", { class: "n", text: "Amount" }), el("span"),
        el("span", { class: "n", text: rate }), el("span", { class: "n", text: "Share" }), el("span", { class: "n", text: "Deaths" })])]);
      rows.forEach((r, i) => table.append(el("div", { class: "mt-row", style: ccStyle(r.cls) || null }, [
        el("span", { class: "r", text: String(i + 1) }), el("span", {}, [whoEl(r)]),
        el("span", { class: "n", text: short(r[mode]) }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.max(2, (r[mode] / max) * 100)}%` })]),
        el("span", { class: "n b", text: short(r[mode] / secs) }), el("span", { class: "n", text: `${((r[mode] / all) * 100).toFixed(1)}%` }),
        el("span", { class: "n" + (r.deaths ? " lv-dead" : ""), text: r.deaths ? `✕ ${r.deaths}` : "–" })])));
      if (!rows.length) table.append(el("p", { class: "muted", text: `No ${title.toLowerCase()} yet.` }));
      meter.replaceChildren(el("section", { class: "panel lv-sp" }, [el("div", { class: "hd" }, [el("span", { text: title }), seg]),
        el("div", { class: "bd" }, [table])]));
    };
    const stop = poller(`v1/live/${key}.json`, 5, (d) => {
      if (!d) {
        if (!last) view.replaceChildren(el("p", { class: "muted", text: "That fight isn't live any more." }),
          el("p", {}, [el("a", { href: "#/live", text: "Live fights ›" })]));
        return !!last;  // gone while open: keep what's shown
      }
      if (last && last.state === "going" && d.state !== "going" && d.log) { draw(d); return false; }
      draw(d);
      return d.state === "going" || (d.state !== "stopped" && !d.log);  // ended: read on until its log is linked
    });
    // the time ticks between reads
    clock = setInterval(() => {
      if (!last || last.state !== "going") return;
      last.secs += 1;
      const t = head.querySelector(".tile .v");
      if (t) t.textContent = mmss(last.secs);
    }, 1000);
    DM.cleanup = () => { stop(); clearInterval(clock); };
  }

  // the boss's health over the fight; the party's damage per second in the tooltip
  function hpChart(d, DM) {
    const W = innerWidth < 700 ? 360 : 720, H = innerWidth < 700 ? 140 : 150, L = 34, R = 8, T = 10, B = 22;
    const line = d.line;
    const end = Math.max(d.secs, line.length ? line[line.length - 1][0] : 0, 1);
    const x = (s) => L + (s / end) * (W - L - R), y = (hp) => T + (1 - hp / 1000) * (H - T - B);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "lv-chart", role: "img",
      "aria-label": `Boss health over the fight: ${hpText(d.hp)} left after ${mmss(d.secs)}` });
    for (const p of [0, 250, 500, 750, 1000]) {
      svg.append(svgEl("line", { x1: L, x2: W - R, y1: y(p), y2: y(p), class: "lv-grid" }));
      const t = svgEl("text", { x: L - 6, y: y(p) + 3.5, class: "lv-ax", "text-anchor": "end" }); t.textContent = `${p / 10}%`; svg.append(t);
    }
    const step = (end > 600 ? 120 : end > 240 ? 60 : 30) * (W < 500 ? 2 : 1);
    for (let s = 0; s <= end; s += step) {
      const t = svgEl("text", { x: x(s), y: H - 6, class: "lv-ax", "text-anchor": "middle" }); t.textContent = mmss(s); svg.append(t);
    }
    const pts = [[0, 1000], ...line.map((p) => [p[0], p[1], p[2]])];
    if (pts.length > 1) {
      const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
      svg.append(svgEl("path", { d: `${path}L${x(pts[pts.length - 1][0]).toFixed(1)},${y(0)}L${x(0)},${y(0)}Z`, class: "lv-area" }));
      svg.append(svgEl("path", { d: path, class: "lv-line" }));
      const lastP = pts[pts.length - 1];
      svg.append(svgEl("circle", { cx: x(lastP[0]), cy: y(lastP[1]), r: 4, class: "lv-dot" }));
    }
    const cross = svgEl("line", { y1: T, y2: H - B, class: "lv-cross" });
    cross.style.display = "none";
    svg.append(cross);
    const hit = svgEl("rect", { x: L, y: 0, width: W - L - R, height: H, fill: "transparent" });
    hit.addEventListener("pointermove", (e) => {
      const box = svg.getBoundingClientRect(), s = ((e.clientX - box.left) / box.width * W - L) / (W - L - R) * end;
      let best = pts[0];
      for (const p of pts) if (Math.abs(p[0] - s) < Math.abs(best[0] - s)) best = p;
      cross.setAttribute("x1", x(best[0])); cross.setAttribute("x2", x(best[0])); cross.style.display = "";
      DM.showTip(e, `<b>${mmss(best[0])}</b><br>Boss health ${hpText(best[1])}${best[2] != null ? `<br>Party ${short(best[2])} dps` : ""}`);
    });
    hit.addEventListener("pointerleave", () => { cross.style.display = "none"; DM.hideTip(); });
    svg.append(hit);
    return el("section", { class: "panel" }, [el("div", { class: "hd" }, [el("span", { text: "Boss health" }),
      el("span", { class: "sub faint", text: "hover for the party's damage then" })]), el("div", { class: "bd" }, [svg])]);
  }

  // #/live: every fight going now, then those just ended
  async function viewList(view, DM) {
    view.append(el("h1", { text: "Live fights" }),
      el("p", { class: "lead muted", text: "Boss fights DisMeter players are in right now, read again every few seconds. "
        + "Turn on live sharing in DisMeter's settings to show yours. A fight stays here 10 minutes after it ends." }));
    const host = el("div");
    view.append(host);
    const stop = poller("v1/live.json", 10, (d) => {
      if (!d) { host.replaceChildren(el("p", { class: "muted", text: "This site isn't connected to a DisMeter server." })); return false; }
      const going = d.fights.filter((f) => f.state === "going"), ended = d.fights.filter((f) => f.state !== "going");
      const part = (title, list, none) => el("section", { class: "panel", style: "margin-top:18px" }, [
        el("div", { class: "hd" }, [el("span", { text: `${title} (${list.length})` })]),
        el("div", { class: "bd" }, list.length ? [el("div", { class: "lv-cards" }, list.map(fightCard))] : [el("p", { class: "muted", text: none })])]);
      host.replaceChildren(part("Going now", going, "No boss fights live right now."), part("Just ended", ended, "None in the last 10 minutes."));
      return true;
    });
    DM.cleanup = stop;
  }

  window.DMLive = { viewLive, livePanel };
})();
