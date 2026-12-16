// #/checklist: your dailies and weeklies, on the game's own resets (the client's account.cpp: Global servers at 16:00
// Seoul time, weekly on Wednesday; Korea and Taiwan at 05:00), for each of your characters. Tasks the game counts per
// account or per server are one count for all of them. Kept in this browser. The DisMeter app counts these for you
// as you play; this is for keeping track by hand, on your phone or at work.
(function () {
  "use strict";
  const KEY = "dm-check", DAY = 86400e3;
  // the client's account_tasks.tsv and account_tickets.tsv: [id, name, cadence, target, shared (account/server-wide), group]
  const TASKS = [
    ["duty", "Duty Missions", "daily", 5, 1, "Missions"],
    ["supply", "Abyss Supply Requests", "daily", 10, 0, "Missions"],
    ["t-nightmare", "Nightmare runs", "daily", 2, 0, "Dungeons"],
    ["t-shugo", "Shugo Festival entries", "daily", 3, 0, "Dungeons"],
    ["t-invasion", "Dimensional Invasion", "daily", 1, 0, "Dungeons"],
    ["t-ascension", "Ascension runs", "weekly", 3, 0, "Dungeons"],
    ["t-daily", "Daily dungeon runs", "weekly", 14, 1, "Dungeons"],
    ["transcendence", "Transcendence clears", "weekly", 10, 0, "Dungeons"],
    ["shugo", "Shugo Festival games", "weekly", 9, 0, "Dungeons"],
    ["supply-week", "Supply Requests", "weekly", 10, 0, "Missions"],
    ["commands", "Commands", "weekly", 12, 1, "Missions"],
    ["abyss", "Abyss Commands", "weekly", 5, 1, "Abyss"],
    ["abyss-veteran", "Abyss Commands: Veteran", "weekly", 5, 1, "Abyss"],
    ["abyss-elite", "Abyss Commands: Elite", "weekly", 5, 1, "Abyss"],
    ["abyss-special", "Abyss Commands: Special Mission", "weekly", 5, 1, "Abyss"],
    ["arena-solo-join", "Arena of Solitude: played", "weekly", 10, 0, "Arena"],
    ["arena-solo-win", "Arena of Solitude: won", "weekly", 30, 0, "Arena"],
    ["arena-team-join", "Arena of Cooperation: played", "weekly", 10, 0, "Arena"],
    ["arena-team-win", "Arena of Cooperation: won", "weekly", 30, 0, "Arena"],
    ["arena-tactics-join", "Arena of Tactics: played", "weekly", 3, 0, "Arena"],
    ["arena-tactics-win", "Arena of Tactics: won", "weekly", 3, 0, "Arena"],
    ["odyle-buy", "Buy Odyle Energy", "weekly", 4, 0, "Odyle"],
    ["odyle-buy-server", "Buy Odyle Energy (per server)", "weekly", 16, 1, "Odyle"],
    ["odyle-morph", "Morph Odyle Energy", "weekly", 4, 0, "Odyle"],
    ["odyle-morph-server", "Morph Odyle Energy (per server)", "weekly", 16, 1, "Odyle"]];
  const GROUPS = ["Dungeons", "Missions", "Abyss", "Arena", "Odyle", "Mine"];

  // -- resets: the last and next, as times. Seoul and Taipei keep no summer time: a fixed offset will do
  function resets(now = Date.now()) {
    const world = !window.DMField || DMField.myRegion().world;
    const off = (world ? 9 : 8) * 3600e3, at = (world ? 16 : 5) * 3600e3;  // the zone's offset, the minute of the day it resets
    let day = Math.floor((now + off - at) / DAY) * DAY + at - off;  // the last daily reset
    let week = day;
    while (new Date(week + off).getUTCDay() !== 3) week -= DAY;  // back to Wednesday's, on the zone's calendar
    return { day, week, nextDay: day + DAY, nextWeek: week + 7 * DAY };
  }

  // -- the state: {chars: [{id, name, cls}], custom: [[id, name, cadence, target, shared, "Mine"]], hide: [id],
  //    counts: {"<char or *>|<task>": [count, period start]}}
  const read = () => { try { return { chars: [], custom: [], hide: [], counts: {}, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { chars: [], custom: [], hide: [], counts: {} }; } };
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const keyOf = (t, ch) => `${t[4] ? "*" : ch}|${t[0]}`;
  function countOf(s, t, ch, r) {
    const v = s.counts[keyOf(t, ch)], start = t[2] === "daily" ? r.day : r.week;
    return v && v[1] === start ? v[0] : 0;  // from before the reset: done with
  }
  function setCount(s, t, ch, r, n) { s.counts[keyOf(t, ch)] = [Math.max(0, Math.min(t[3], n)), t[2] === "daily" ? r.day : r.week]; }

  const until = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`; };

  async function viewChecklist(view) {
    let s = read();
    if (!s.chars.length) {  // start with the characters you follow, else one to rename
      const f = typeof follows !== "undefined" ? follows.list().slice(0, 4) : [];
      s.chars = f.length ? f.map((x, i) => ({ id: `c${i}`, name: x.name, cls: x.cls })) : [{ id: "c0", name: "My character", cls: "" }];
      save(s);
    }
    let ch = s.chars[0].id, cad = "all";
    view.append(el("h1", { text: "Checklist" }), el("p", { class: "lead", text: "Your dailies and weeklies, reset on the game's own clock, for each of your characters. "
      + "Tasks the game counts across your account or server are shared by them all. Kept in this browser." }));
    const clocks = el("div", { class: "ck-clocks" });
    const charBar = el("div", { class: "ck-chars", role: "tablist", "aria-label": "Characters" });
    const body = el("div", { class: "ck-body" });
    const seg = el("div", { class: "seg", role: "group" }, [["all", "All"], ["daily", "Daily"], ["weekly", "Weekly"]].map(([k, t]) =>
      el("button", { class: "seg-b" + (k === cad ? " on" : ""), "data-k": k, text: t, onclick: () => { cad = k; for (const b of seg.children) b.classList.toggle("on", b.dataset.k === k); draw(); } })));
    const tools = el("div", { class: "ck-tools" }, [seg, el("span", { class: "spacer" }),
      el("button", { class: "seg-b", type: "button", text: "+ Task", onclick: addTask }),
      el("button", { class: "seg-b", type: "button", text: "+ Character", onclick: addChar }),
      el("button", { class: "seg-b", type: "button", text: "Show hidden", onclick: () => { s = read(); s.hide = []; save(s); draw(); } })]);
    view.append(clocks, el("section", { class: "panel" }, [el("div", { class: "bd" }, [charBar, tools, body])]));

    function tasks() { return [...TASKS, ...s.custom].filter((t) => !s.hide.includes(t[0])); }
    function pct(c, r) { const ts = tasks(); let done = 0, all = 0;
      for (const t of ts) { all += t[3]; done += countOf(s, t, c, r); } return all ? done / all : 0; }
    function drawClocks() {
      const r = resets(), now = Date.now();
      clocks.replaceChildren(
        el("div", { class: "ck-clock" }, [el("span", { class: "muted", text: "Daily reset in" }), el("b", { text: until(r.nextDay - now) }),
          el("span", { class: "faint", text: new Date(r.nextDay).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) })]),
        el("div", { class: "ck-clock" }, [el("span", { class: "muted", text: "Weekly reset in" }), el("b", { text: until(r.nextWeek - now) }),
          el("span", { class: "faint", text: new Date(r.nextWeek).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) })]));
    }
    function drawChars() {
      const r = resets();
      charBar.replaceChildren(...s.chars.map((c) => el("button", { class: "ck-char" + (c.id === ch ? " on" : ""), role: "tab", "aria-selected": String(c.id === ch),
        style: ccStyle(c.cls) || null, onclick: () => { ch = c.id; draw(); }, ondblclick: () => renameChar(c) }, [
        c.cls ? classIcon(c.cls, "ck-ci") : null, el("span", { class: "ck-cn", text: c.name }),
        el("span", { class: "ck-pc", text: `${Math.round(pct(c.id, r) * 100)}%` }),
        el("span", { class: "ck-cbar" }, [el("i", { style: `width:${pct(c.id, r) * 100}%` })])])));
    }
    function row(t, r) {
      const n = countOf(s, t, ch, r), done = n >= t[3];
      const set = (v) => { s = read(); setCount(s, t, ch, r, v); save(s); draw(); };
      return el("div", { class: "ck-row" + (done ? " done" : "") }, [
        el("button", { class: "ck-box", type: "button", "aria-pressed": String(done), "aria-label": `${t[1]}: ${done ? "done" : "mark done"}`,
          onclick: () => set(done ? 0 : t[3]) }, [done ? "✓" : ""]),
        el("div", { class: "ck-tx" }, [el("b", { text: t[1] }), el("span", { class: "faint", text: [t[2] === "daily" ? "Daily" : "Weekly", t[4] ? "shared by your characters" : null].filter(Boolean).join(" · ") })]),
        t[3] > 1 ? el("div", { class: "ck-n" }, [
          el("button", { class: "ck-step", type: "button", "aria-label": "One less", text: "−", onclick: () => set(n - 1) }),
          el("span", { class: "ck-v" }, [el("b", { text: String(n) }), `/${t[3]}`]),
          el("button", { class: "ck-step", type: "button", "aria-label": "One more", text: "+", onclick: () => set(n + 1) })]) : el("span"),
        el("span", { class: "ck-pbar" }, [el("i", { style: `width:${(n / t[3]) * 100}%` })]),
        el("button", { class: "ck-x", type: "button", title: t[5] === "Mine" ? "Delete this task" : "Hide this task", text: "×", onclick: () => {
          s = read(); if (t[5] === "Mine") s.custom = s.custom.filter((x) => x[0] !== t[0]); else s.hide.push(t[0]); save(s); draw(); } })]);
    }
    function draw() {
      s = read();
      if (!s.chars.some((c) => c.id === ch)) ch = s.chars[0].id;
      drawClocks(); drawChars();
      const r = resets(), ts = tasks().filter((t) => cad === "all" || t[2] === cad);
      const me = s.chars.find((c) => c.id === ch);
      body.replaceChildren(el("div", { class: "ck-who" }, [el("b", { text: me.name, style: ccStyle(me.cls) || null }),
        el("button", { class: "linkish", type: "button", text: "Rename", onclick: () => renameChar(me) }),
        s.chars.length > 1 ? el("button", { class: "linkish", type: "button", text: "Remove", onclick: () => {
          if (!confirm(`Remove ${me.name} from the checklist?`)) return; s = read(); s.chars = s.chars.filter((c) => c.id !== me.id); save(s); draw(); } }) : null]),
      ...GROUPS.map((g) => { const list = ts.filter((t) => t[5] === g); if (!list.length) return null;
        const done = list.filter((t) => countOf(s, t, ch, r) >= t[3]).length;
        return el("div", { class: "ck-group" }, [el("h3", { class: "ck-gh" }, [g === "Mine" ? "Your tasks" : g, el("span", { class: "faint", text: ` ${done}/${list.length}` })]),
          ...list.map((t) => row(t, r))]); }).filter(Boolean));
    }
    function addChar() {
      const name = (prompt("Character name") || "").trim(); if (!name) return;
      s = read(); const id = `c${Date.now().toString(36)}`; s.chars.push({ id, name: name.slice(0, 30), cls: "" }); save(s); ch = id; draw();
    }
    function renameChar(c) {
      const name = (prompt("Name", c.name) || "").trim(); if (!name) return;
      s = read(); const x = s.chars.find((y) => y.id === c.id); if (x) x.name = name.slice(0, 30); save(s); draw();
    }
    function addTask() {
      const name = (prompt("Task (e.g. Kill Nahma, Craft 5 potions)") || "").trim(); if (!name) return;
      const weekly = confirm("Reset weekly? (OK: weekly, Cancel: daily)");
      const target = Math.max(1, Math.min(999, parseInt(prompt("How many times?", "1"), 10) || 1));
      s = read(); s.custom.push([`m${Date.now().toString(36)}`, name.slice(0, 60), weekly ? "weekly" : "daily", target, 0, "Mine"]); save(s); draw();
    }
    draw();
    const tick = setInterval(() => { if (!view.isConnected) { clearInterval(tick); return; } drawClocks(); }, 1000);
    let lastDay = resets().day;
    const roll = setInterval(() => { if (!view.isConnected) { clearInterval(roll); return; } if (resets().day !== lastDay) { lastDay = resets().day; draw(); } }, 30000);
  }

  // the home page's: how far through today you are, on each character
  function teaser() {
    const s = read();
    if (!s.chars.length) return null;
    const r = resets(), ts = [...TASKS, ...s.custom].filter((t) => !s.hide.includes(t[0]) && t[2] === "daily");
    const rows = s.chars.slice(0, 5).map((c) => { const all = ts.reduce((a, t) => a + t[3], 0), done = ts.reduce((a, t) => a + countOf(s, t, c.id, r), 0);
      return el("div", { class: "ck-t-row", style: ccStyle(c.cls) || null }, [el("span", { class: "ck-cn", text: c.name }),
        el("span", { class: "ck-cbar" }, [el("i", { style: `width:${all ? (done / all) * 100 : 0}%` })]), el("b", { class: "n", text: `${all ? Math.round((done / all) * 100) : 0}%` })]); });
    return el("section", { class: "panel", style: "margin-top:18px" }, [el("div", { class: "hd" }, [el("span", { text: "Today's dailies" }),
      el("a", { class: "sub", href: "#/checklist", text: `resets in ${until(r.nextDay - Date.now())} ›` })]), el("div", { class: "bd" }, rows)]);
  }

  window.DMChecklist = { viewChecklist, teaser, resets, TASKS };
})();
