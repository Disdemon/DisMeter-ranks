// #/daevanion[/<Class>[/<plan>]]: a Daevanion planner. Each class's boards come from the meta (the server's
// /v1/meta/<Class>.json "grids": every node's place, grade and effect, and how many of the strongest have it open).
// Open nodes as the game lets you: out from the start, each one beside one already open. What the plan gives is added
// up; the strongest players' choices can be shown on the board or taken whole. A plan is kept in this browser and
// travels as a link (one bit a node, a board after another).
(function () {
  const CLASSES = ["Gladiator", "Templar", "Assassin", "Ranger", "Sorcerer", "Spiritmaster", "Cleric", "Chanter", "Brawler"];
  const KEY = (cls) => `dm-daev-${cls}`;

  // a board's nodes in a fixed order (row, then column), so a plan's bits mean the same whatever order they came in
  const order = (g) => g.nodes.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cell = (n) => `${n[0]},${n[1]}`;

  function encode(boards, plan) {
    return boards.map((g) => {
      const ns = order(g), bytes = new Uint8Array(Math.ceil(ns.length / 8));
      ns.forEach((n, i) => { if (plan[g.name] && plan[g.name].has(cell(n))) bytes[i >> 3] |= 1 << (i & 7); });
      let end = bytes.length; while (end && !bytes[end - 1]) end--;
      return btoa(String.fromCharCode(...bytes.slice(0, end))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }).join(".");
  }
  function decode(boards, code) {
    const parts = String(code || "").split("."), plan = {};
    boards.forEach((g, k) => {
      const ns = order(g), set = new Set();
      try {
        const raw = atob((parts[k] || "").replace(/-/g, "+").replace(/_/g, "/"));
        ns.forEach((n, i) => { if ((raw.charCodeAt(i >> 3) || 0) & (1 << (i & 7))) set.add(cell(n)); });
      } catch { /* not a plan: this board stays empty */ }
      plan[g.name] = set;
    });
    return plan;
  }

  // what's open must hang together: everything reachable from the start through open nodes, side by side
  function connected(g, set) {
    const at = new Map(g.nodes.map((n) => [cell(n), n])), start = g.nodes.find((n) => n[2] === "start");
    if (!start) return new Set(set);
    const keep = new Set([cell(start)]), todo = [start];
    while (todo.length) {
      const [r, c] = todo.pop();
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${r + dr},${c + dc}`;
        if (set.has(k) && !keep.has(k) && at.has(k)) { keep.add(k); todo.push(at.get(k)); }
      }
    }
    return keep;
  }
  const beside = (set, n) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => set.has(`${n[0] + dr},${n[1] + dc}`));

  // "Attack Bonus +3; HP +50" -> [["Attack Bonus", 3, ""], ["HP", 50, ""]]
  const effects = (eff) => String(eff || "").split(/;\s*/).map((e) => /^(.+?)\s*\+\s*([\d.]+)\s*(%?)$/.exec(e.trim())).filter(Boolean).map((m) => [m[1], +m[2], m[3]]);
  const fmt = (v) => (Math.round(v * 10) / 10).toLocaleString();

  async function viewDaevanion(view, clsArg, code, DM) {
    const cls = CLASSES.includes(clsArg) ? clsArg : (localStorage.getItem("dm-daev-last") || "Gladiator");
    localStorage.setItem("dm-daev-last", cls);
    const tabs = el("nav", { class: "mt-tabs", "aria-label": "Class" }, CLASSES.map((c) => el("a", { class: "mt-tab" + (c === cls ? " on" : ""),
      href: `#/daevanion/${c}`, style: ccStyle(c) }, [classIcon(c, "pf-ci"), el("span", { text: c })])));
    view.append(el("h1", { text: "Daevanion planner" }),
      el("p", { class: "lead", text: "Plan your boards before you spend: open nodes out from the start, see what the plan adds up to, and compare it with what the strongest "
        + `${cls}s on the Global servers open. Your plan stays in this browser; Copy link to share it.` }), tabs);
    const d = await apiJSON(`v1/meta/${cls}.json`).catch(() => null);
    const boards = ((d && d.grids) || []).filter((g) => g.nodes && g.nodes.length);
    if (!boards.length) {
      view.append(el("p", { class: "muted", text: `No ${cls} boards read yet: the meta collector learns each board's layout from the characters it reads.` }));
      return;
    }
    const theirs = code != null;  // someone's shared plan: shown, yours left alone until you keep it
    const saved = () => { try { return localStorage.getItem(KEY(cls)) || ""; } catch { return ""; } };
    let plan = decode(boards, theirs && !String(code).startsWith("@") ? decodeURIComponent(code) : theirs ? "" : saved());
    let whose = "";
    const char = /^@(\d+)\/(.+)$/.exec(code || "");  // #/daevanion/<Class>/@<server>/<name>: that character's boards, as they are
    if (char) {
      const a = await apiJSON(`v1/armory/${char[1]}/${encodeURIComponent(decodeURIComponent(char[2]))}.json`).catch(() => null);
      whose = a ? a.name : "";
      for (const g of boards) {
        const b = a && (a.boards || []).find((x) => x.name === g.name);
        const open = new Set(b ? (b.nodes || []).filter((x) => x[4]).map(cell) : []);
        plan[g.name] = new Set(g.nodes.filter((x) => open.has(cell(x)) || x[2] === "start").map(cell));
      }
    }
    for (const g of boards) plan[g.name] = connected(g, plan[g.name]);
    let at = boards[0].name, heat = false, cut = 50;
    const save = () => { if (!theirs) try { localStorage.setItem(KEY(cls), encode(boards, plan)); } catch { /* private mode */ } };

    const icons = new Map([...(d.skills || []), ...(d.passives || []), ...(d.stigmas || [])].map((k) => [k.name, k.icon]));
    const skillOf = (n) => n[2] === "skill" ? (((/^(.+?) \+\d/.exec(n[5] || "") || [])[1]) || (n[4] || "").replace(/^Skill Level Up - /, "")) : null;

    const side = el("div", { class: "dv-side" }), list = el("div", { class: "pf-boards" }), host = el("div", { class: "dv-main" });
    const said = el("span", { class: "muted pf-small", role: "status" });
    const copy = async () => {
      const url = `${location.origin}${location.pathname}#/daevanion/${cls}/${encode(boards, plan)}`;
      try { await navigator.clipboard.writeText(url); said.textContent = "Link copied"; } catch { prompt("Copy the link", url); }
    };
    const top = (g) => connected(g, new Set(g.nodes.filter((n) => n[6] >= cut || n[2] === "start").map(cell)));
    const act = (t, fn, extra = {}) => el("button", { class: "seg-b", type: "button", text: t, onclick: fn, ...extra });
    const tools = el("div", { class: "dv-tools" }, theirs ? [
      el("span", { class: "pc-them", text: whose ? `${whose}'s boards, as they are.` : "A shared plan." }),
      act("Keep as mine", () => { if (!confirm(`Replace your ${cls} plan in this browser with this one?`)) return;
        localStorage.setItem(KEY(cls), encode(boards, plan)); location.hash = `#/daevanion/${cls}`; }),
      el("a", { class: "seg-b", href: `#/daevanion/${cls}`, text: "Back to mine" })] : [
      act("Copy link", copy),
      act("Take the top players' board", () => { const g = boards.find((b) => b.name === at); plan[g.name] = top(g); save(); draw(); },
        { title: `Every node of this board that ${cut}% or more of the strongest have open` }),
      fromChar(),
      act("Clear board", () => { const g = boards.find((b) => b.name === at); plan[g.name] = new Set(g.nodes.filter((n) => n[2] === "start").map(cell)); save(); draw(); }),
      act("Clear all", () => { if (!confirm("Clear every board?")) return; for (const g of boards) plan[g.name] = new Set(g.nodes.filter((n) => n[2] === "start").map(cell)); save(); draw(); }),
      said]);
    const heatBox = el("label", { class: "dv-heat" }, [el("input", { type: "checkbox", onchange: (e) => { heat = e.target.checked; draw(); } }), " Show what the strongest open"]);

    // a character you follow, as they are: their boards' open nodes, from their armory (NCSoft's character page)
    function fromChar() {
      const mine = follows.list().filter((f) => !f.cls || f.cls === cls);
      if (!mine.length) return null;
      const pick = el("select", { class: "srv", "aria-label": "Start from a character you follow" }, [el("option", { value: "", text: "Start from a character…" }),
        ...mine.map((f, i) => el("option", { value: String(i), text: `${f.name}${typeof srvLabel === "function" ? ` · ${srvLabel(f.server)}` : ""}` }))]);
      pick.addEventListener("change", async () => {
        const f = mine[+pick.value]; pick.value = ""; if (!f) return;
        said.textContent = `Reading ${f.name}…`;
        const a = await apiJSON(`v1/armory/${f.server}/${encodeURIComponent(f.name)}.json`).catch(() => null);
        if (!a || !(a.boards || []).length) { said.textContent = `No boards on ${f.name}'s page`; return; }
        if (a.class && a.class !== cls) { said.textContent = `${f.name} is a ${a.class}`; return; }
        if (!confirm(`Replace your ${cls} plan with ${f.name}'s boards?`)) return;
        let n = 0;
        for (const g of boards) {
          const b = a.boards.find((x) => x.name === g.name); if (!b || !b.nodes) continue;
          const open = new Set(b.nodes.filter((x) => x[4] || x[2] === "start").map(cell));
          plan[g.name] = connected(g, new Set(g.nodes.filter((x) => open.has(cell(x)) || x[2] === "start").map(cell))); n++;
        }
        save(); draw(); said.textContent = n ? `${f.name}'s boards taken in` : `${f.name}'s boards don't match these`;
      });
      return pick;
    }

    function toggle(g, n) {
      if (theirs || n[2] === "start") return;
      const set = plan[g.name], k = cell(n);
      if (set.has(k)) { set.delete(k); plan[g.name] = connected(g, set); }
      else if (beside(set, n)) set.add(k);
      else { said.textContent = "Open a node beside one that's open first"; return; }
      said.textContent = ""; save(); draw();
    }

    function board(g) {
      const set = plan[g.name];
      const rows = Math.max(...g.nodes.map((n) => n[0])), cols = Math.max(...g.nodes.map((n) => n[1]));
      return el("div", { class: "pf-dv dv-grid" + (heat ? " heat" : "") + (theirs ? " ro" : ""), style: `grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},auto)`,
        role: "group", "aria-label": `${g.name} board` }, g.nodes.map((n) => {
        const on = set.has(cell(n)), sk = skillOf(n), can = !on && beside(set, n);
        const b = el("button", { type: "button", class: `pf-node ${n[2]} g-${(n[3] || "").toLowerCase()}${on ? " on" : ""}${can ? " can" : ""}`,
          style: `grid-row:${n[0]};grid-column:${n[1]};--h:${(n[6] || 0) / 100}`, "aria-pressed": String(on),
          "aria-label": `${sk || n[4] || (n[2] === "start" ? "Start" : "Node")}${n[5] ? `: ${n[5]}` : ""}${on ? ", open" : ""}`,
          onclick: () => toggle(g, n) }, sk && icons.get(sk) ? [el("img", { src: icons.get(sk), alt: "", loading: "lazy", referrerpolicy: "no-referrer" })] : []);
        b.addEventListener("mousemove", (ev) => DM.showTip(ev, `<b>${esc(sk || n[4] || (n[2] === "start" ? "Start" : "Node"))}</b> <span class="muted">${esc(n[3] && n[3] !== "None" ? n[3] : "")}</span>`
          + `${n[5] ? `<br>${esc(n[5])}` : ""}<br><span class="muted">${n[6] != null ? `${n[6]}% of the strongest have it open` : ""}</span>`));
        b.addEventListener("mouseleave", () => DM.hideTip());
        return b;
      }));
    }

    function totals() {
      const stats = new Map(), skills = new Map();
      let open = 0, all = 0;
      for (const g of boards) {
        for (const n of g.nodes) {
          if (n[2] === "start") continue;
          all++;
          if (!plan[g.name].has(cell(n))) continue;
          open++;
          const sk = skillOf(n);
          for (const [name, v, pct] of effects(n[5])) {
            if (sk && name === sk) skills.set(sk, (skills.get(sk) || 0) + v);
            else { const k = name + (pct ? " %" : ""); stats.set(k, (stats.get(k) || 0) + v); }
          }
        }
      }
      return { stats, skills, open, all };
    }

    function draw() {
      const g = boards.find((b) => b.name === at) || boards[0];
      list.replaceChildren(...boards.map((b) => {
        const n = b.nodes.filter((x) => x[2] !== "start"), o = n.filter((x) => plan[b.name].has(cell(x))).length;
        const most = ((d.boards || []).find((x) => x.name === b.name) || {}).open;
        return el("button", { class: "pf-board" + (b.name === at ? " on" : ""), type: "button", onclick: () => { at = b.name; draw(); } }, [
          el("b", { text: b.name }),
          el("span", { class: "pc-track" }, [el("span", { style: `width:${n.length ? (o / n.length) * 100 : 0}%` })]),
          el("span", { class: "muted pf-small", text: `${o} of ${n.length} open${most != null ? ` · the strongest open ~${Math.round(most)}` : ""}` })]);
      }));
      const t = totals();
      host.replaceChildren(el("div", { class: "dv-bar" }, [el("b", { text: g.name }), heatBox]), board(g),
        el("div", { class: "pf-key dv-key" }, [el("span", {}, [el("span", { class: "pf-node on" }), " open"]), el("span", {}, [el("span", { class: "pf-node can" }), " can open next"]),
          heat ? el("span", { class: "muted" }, ["Shading: how many of the strongest have it open"]) : null]));
      const statRows = [...t.stats].sort((a, b) => a[0].localeCompare(b[0]));
      const skillRows = [...t.skills].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      side.replaceChildren(
        el("div", { class: "dv-sum" }, [el("b", { class: "dv-big", text: String(t.open) }), el("span", { class: "muted", text: ` of ${t.all} nodes open` })]),
        el("h4", { class: "pf-sub", text: "Stats" }),
        statRows.length ? el("div", {}, statRows.map(([k, v]) => el("div", { class: "mt-line-r" }, [el("span", { class: "nm", text: k.replace(/ %$/, "") }),
          el("b", { class: "n", text: `+${fmt(v)}${k.endsWith(" %") ? "%" : ""}` })]))) : el("p", { class: "muted pf-small", text: "Nothing open yet." }),
        el("h4", { class: "pf-sub", text: "Skill levels" }),
        skillRows.length ? el("div", {}, skillRows.map(([k, v]) => el("div", { class: "mt-line-r" }, [
          el("span", { class: "nm" }, [icons.get(k) ? el("img", { class: "mt-sk-ic xs", src: icons.get(k), alt: "", referrerpolicy: "no-referrer" }) : null, k]),
          el("b", { class: "n", text: `+${fmt(v)}` })]))) : el("p", { class: "muted pf-small", text: "No skill nodes open." }));
    }
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    draw();
    view.append(el("section", { class: "panel" }, [el("div", { class: "bd" }, [tools, el("div", { class: "pf-dv-wrap dv-wrap" }, [list, host, side]),
      el("p", { class: "note", text: `Boards as NCSoft's character pages show them, learned from ${boards.map((b) => b.read).reduce((a, b) => Math.max(a, b), 0)} of the strongest ${cls}s. `
        + "Points and costs aren't on those pages, so the planner counts nodes." })])]));
  }

  window.DMDaev = { viewDaevanion, _: { encode, decode, connected, effects } };
})();
