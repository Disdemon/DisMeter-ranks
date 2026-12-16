// A character's profile: a hero (portrait, title, class, server, CP and item level with where they stand) over tabs,
// built from the armory (the server's /v1/armory/<server>/<name>.json, NCSoft's own character page) and, under
// "Raids & logs", what DisMeter saw of them (log.js). Overview: equipment, appearance, attributes, Daevanion and
// skills at a glance; Daevanion: each board's grid; Upgrades: the line score and what to do next; Skills; Titles;
// History: CP over time and what changed. Without the armory the character page stays as log.js draws it.
(function () {
  "use strict";
  const H = () => DMArmory._;
  const ARMOUR = [1, 2, 3, 4, 5, 6, 7, 8, 19], JEWELS = [10, 11, 12, 13, 14, 15, 16, 17, 22, 23, 24], ARCANA = [41, 42, 43, 44, 45];
  const PRIMARY = ["STR", "DEX", "INT", "CON", "AGI", "WIL"];
  const CATEGORY = { Defense: "Defense", Attack: "Attack", Etc: "Utility" };
  const fmtDay = (t) => new Date(t * 1000).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const fmtTime = (t) => new Date(t * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const signed = (n, f = (x) => H().num(x)) => `${n >= 0 ? "+" : "−"}${f(Math.abs(n))}`;
  const effect = (t) => { const m = /^(.+?) \+([\d.]+)(%?)$/.exec(t || ""); return m ? { name: m[1], v: +m[2], pct: m[3] } : null; };

  // a piece as a small card: icon with its enchant, name in its grade's colour, slot and grade; its tooltip on hover
  function eqCard(g, DM, open, sub) {
    const { gradeColor, pic, SLOT, itemCard } = H();
    const b = el("button", { class: "pf-eq", style: `--gc:${gradeColor(g.grade)}`, "data-slot": g.slot, onclick: () => open && open(g) }, [
      el("span", { class: "pf-eq-ic" }, [pic(g.icon, "ac-ic", g.grade),
        g.enchant ? el("b", { class: "pf-badge" + (g.exceed ? " x" : ""), text: g.exceed ? `+${g.enchant}★${g.exceed}` : `+${g.enchant}` }) : null]),
      el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", text: g.name }),
        el("span", { class: "pf-eq-sub", text: sub || [SLOT[g.slot] || g.slotName || g.slot, g.grade].filter(Boolean).join(" · ") })]),
      el("span", { class: "ac-score" })]);
    if (g.main || g.sub || g.skills) {
      b.addEventListener("mousemove", (ev) => DM.showTip(ev, itemCard(g).outerHTML));
      b.addEventListener("mouseleave", () => DM.hideTip());
    }
    return b;
  }

  // the item's whole card in a dialog (a tap on a phone, a click anywhere)
  function openItem(g) {
    const close = () => { box.remove(); removeEventListener("keydown", key); };
    const key = (e) => { if (e.key === "Escape") close(); };
    const box = el("div", { class: "pf-modal", role: "dialog", "aria-modal": "true", "aria-label": g.name, onclick: (e) => { if (e.target === box) close(); } }, [
      el("div", { class: "pf-modal-in" }, [el("button", { class: "pf-x", "aria-label": "Close", text: "×", onclick: close }), H().itemCard(g)])]);
    addEventListener("keydown", key);
    document.body.append(box);
    box.querySelector(".pf-x").focus();
  }

  const panel = (title, kids, right) => el("section", { class: "pf-panel" }, [
    el("div", { class: "pf-hd" }, [el("h3", { text: title }), right || null]), ...kids]);

  // ---- the hero ----
  function hero(a, c, extras) {
    const { num, ago, gradeColor } = H();
    const r = a.ranks || {};
    const rankLine = r.class ? el("div", { class: "pf-rank", title: "Among the level-cap characters DisMeter's collector has read on Global servers, by combat power" }, [
      `#${num(r.class[0])} of ${num(r.class[1])} ${a.class}s`, r.server ? ` · #${num(r.server[0])} on ${a.serverName || "the server"}` : ""]) : null;
    const card = (k, v, sub, cls = "") => el("div", { class: "pf-card " + cls }, [el("span", { class: "pf-card-k", text: k }), el("b", { class: "pf-card-v", text: v }), sub || null]);
    const ilvl = (a.stats || []).find((s) => s.type === "ItemLevel");
    return el("section", { class: "pf-hero", style: ccStyle(a.class) || null }, [
      a.picture ? el("img", { class: "pf-pic", src: a.picture, alt: "", referrerpolicy: "no-referrer" }) : el("div", { class: "pf-pic none" }, [classIcon(a.class, "pf-pic-ci")]),
      el("div", { class: "pf-id" }, [
        a.title ? el("div", { class: "pf-title", style: `--gc:${gradeColor(a.title.grade)}`, text: a.title.name }) : null,
        el("h1", { class: "pf-name", text: a.name }),
        el("div", { class: "pf-meta" }, [classIcon(a.class, "pf-ci"), el("b", { text: a.class || "Unknown" }), el("span", { text: `Lv. ${a.level}` }),
          a.race ? el("span", { class: "pf-race " + a.race.toLowerCase(), text: a.race }) : null]),
        el("div", { class: "pf-meta sub" }, [el("span", { text: SRV.has(+a.server) ? srvLabel(a.server, true) : [a.serverName, a.region].filter(Boolean).join(" · ") }),
          a.legion ? el("a", { href: extras.legionHref(a.server, a.legion), text: `⚑ ${a.legion}` }) : null,
          el("span", { class: "muted", text: `Looked up ${ago(a.fetched)}` })])]),
      el("div", { class: "pf-cards" }, [
        card("Combat power", num(a.power || 0), rankLine, "cp"),
        ilvl ? card("Item level", num(ilvl.value)) : null,
        extras.bpa != null ? card("Best perf. avg", extras.bpa.toFixed(1), el("div", { class: "pf-rank", text: "parse, ranked bosses" }), `pz pz-${extras.pz}`) : null])]);
  }

  // ---- Overview ----
  function overview(a, DM, go) {
    const by = new Map(a.gear.map((g) => [g.slot, g]));
    const order = [...ARMOUR, ...JEWELS, ...ARCANA].filter((s) => by.has(s)).map((s) => by.get(s));
    const extra = [a.wing && Object.assign({ slot: "wing", sub: `Wings · ${a.wing.grade || ""}` }, a.wing), a.pet && Object.assign({ slot: "pet", sub: `Pet · Lv ${a.pet.level || 1}` }, a.pet)].filter(Boolean);
    const equipment = panel("Equipment", [el("div", { class: "pf-eqs" }, [...order.map((g) => eqCard(g, DM, openItem)),
      ...extra.map((x) => eqCard(x, DM, null, x.sub))])], el("span", { class: "pf-hint", text: "Point at a piece to inspect it; click to open" }));
    const skins = (a.skins || []).map((s) => eqCard(s, DM, null, `${s.slot.replace(/([a-z])([A-Z])/g, "$1 $2")} · ${s.grade || ""}`));
    // on a phone the skins fold away behind their count: the gear above matters more and is already a long list
    const look = skins.length ? (() => {
      const list = el("div", { class: "pf-eqs" }, skins), folded = matchMedia("(max-width: 560px)").matches;
      const btn = el("button", { class: "pf-hint pf-fold", type: "button", "aria-expanded": String(!folded), text: `${skins.length} skins${folded ? " ›" : ""}`,
        onclick: () => { const open = list.hidden; list.hidden = !open; btn.setAttribute("aria-expanded", String(open)); btn.textContent = `${skins.length} skins${open ? "" : " ›"}`; } });
      list.hidden = folded;
      return panel("Appearance", [list], btn);
    })() : null;

    const stats = a.stats || [];
    const prim = stats.filter((s) => PRIMARY.includes(s.type)), divine = stats.filter((s) => /\[/.test(s.name));
    const top = Math.max(1, ...divine.map((s) => s.value));
    const attrs = panel("Attributes", [
      el("div", { class: "pf-attrs" }, prim.map((s) => el("div", { class: "pf-attr" + (s.value ? "" : " zero"), title: (s.lines || []).join(" · ") }, [
        el("span", { text: s.name }), el("b", { text: H().num(s.value) })]))),
      divine.length ? el("h4", { class: "pf-sub", text: "Divine stats" }) : null,
      ...divine.map((s) => { const [n, god] = s.name.split(/ \[|\]/); return el("div", { class: "pf-div" }, [
        el("div", {}, [el("b", { text: n }), god ? el("span", { class: "muted", text: ` · ${god}` }) : null, el("div", { class: "muted pf-div-2", text: (s.lines || []).join(" · ") })]),
        el("span", { class: "pf-bar" }, [el("i", { style: `width:${(100 * s.value) / top}%` })]), el("b", { class: "n", text: String(s.value) })]); })]);
    const boards = (a.boards || []).length ? panel("Daevanion", a.boards.map((b) => el("div", { class: "pf-bd" }, [
      el("div", { class: "pf-bd-top" }, [el("b", { text: b.name }), el("span", { class: "muted n", text: `${b.open} / ${b.total} · ${b.percent}%` })]),
      el("span", { class: "pf-bar dv" }, [el("i", { style: `width:${Math.min(100, b.percent)}%` })])])), el("button", { class: "linkish", text: "Open boards →", onclick: () => go("daev") })) : null;
    const best = [...(a.skills || [])].filter((s) => s.category === "Active").sort((x, y) => y.level - x.level).slice(0, 6);
    const skills = best.length ? panel("Skills", best.map((s) => el("div", { class: "pf-sk-row" }, [H().pic(s.icon, "ac-ic sm"), el("span", { text: s.name }),
      el("b", { text: `Lv ${s.level}` })])), el("button", { class: "linkish", text: "All skills →", onclick: () => go("skills") })) : null;
    return [equipment, look, el("div", { class: "pf-two" }, [el("div", {}, [attrs]), el("div", {}, [boards, skills])])];
  }

  // ---- Daevanion ----
  function daevanion(a, DM, mt) {
    const { pic, num, esc } = H();
    const metaOfBoard = new Map(((mt && mt.grids) || []).map((g) => [g.name, new Map(g.nodes.map((n) => [`${n[0]},${n[1]}`, n[6]]))]));
    let vsMeta = false, current = null;
    const boards = (a.boards || []).filter((b) => (b.nodes || []).length);
    if (!(a.boards || []).length) return [el("p", { class: "muted", text: "No Daevanion boards on their page." })];
    const icon = new Map([...(a.skills || []), ...(a.stigmas || [])].map((s) => [s.name, s.icon]));
    const nodeSkill = (eff, name) => (effect(eff) || {}).name || (name || "").replace(/^Skill Level Up - /, "");
    const allOpen = (a.boards || []).reduce((t, b) => t + (b.open || 0), 0);
    const list = el("div", { class: "pf-boards" }, [el("p", { class: "muted pf-small", text: `${num(allOpen)} nodes open across every board` }),
      ...(a.boards || []).map((b) => el("button", { class: "pf-board", "data-id": b.id, disabled: (b.nodes || []).length ? null : "", onclick: () => show(b) }, [
        el("div", { class: "pf-bd-top" }, [el("b", { text: b.name }), el("span", { class: "n", text: `${b.percent}%` })]),
        el("span", { class: "pf-bar dv" }, [el("i", { style: `width:${Math.min(100, b.percent)}%` })]),
        el("span", { class: "muted pf-small", text: `${b.open} / ${b.total} nodes` })]))]);
    const mid = el("section", { class: "pf-panel pf-grid-p" }), side = el("section", { class: "pf-panel" });
    const effRow = (t, withIcon) => { const e = effect(t); if (!e) return el("div", { class: "pf-eff", text: t });
      return el("div", { class: "pf-eff" }, [withIcon ? pic(icon.get(e.name), "ac-ic xs") : null, el("span", { text: e.name }), el("b", { text: `+${e.v}${e.pct}` })]); };
    function show(b) {
      current = b;
      for (const x of list.querySelectorAll(".pf-board")) x.classList.toggle("on", x.dataset.id === String(b.id));
      const rows = Math.max(...b.nodes.map((n) => n[0])), cols = Math.max(...b.nodes.map((n) => n[1]));
      const shares = metaOfBoard.get(b.name);
      const grid = el("div", { class: "pf-dv" + (vsMeta && shares ? " vs-meta" : ""), style: `grid-template-columns:repeat(${cols},1fr)` }, b.nodes.map(([r, cl, kind, grade, open, name, eff]) => {
        const sk = kind === "skill" ? nodeSkill(eff, name) : null, share = shares ? shares.get(`${r},${cl}`) : null;
        const miss = vsMeta && share != null && !open && share >= 50, extra = vsMeta && open && kind !== "start" && share != null && share < 25;
        const n = el("span", { class: `pf-node ${kind} g-${(grade || "").toLowerCase()}${open ? " on" : ""}${miss ? " miss" : ""}${extra ? " rare-pick" : ""}`, style: `grid-row:${r};grid-column:${cl}` },
          sk && icon.get(sk) ? [el("img", { src: icon.get(sk), alt: "", loading: "lazy", referrerpolicy: "no-referrer" })] : []);
        n.addEventListener("mousemove", (ev) => DM.showTip(ev, `<b>${esc(sk || name || (kind === "start" ? "Start" : "Node"))}</b>${eff ? `<br>${esc(eff)}` : ""}`
          + `<br><span class="muted">${open ? "Open" : "Not open"}${grade && grade !== "None" ? " · " + esc(grade) : ""}</span>`
          + (share != null ? `<br><span class="muted">${share}% of the meta have it open</span>` : "")));
        n.addEventListener("mouseleave", () => DM.hideTip());
        return n;
      }));
      const toggle = shares ? el("label", { class: "pf-hint pf-vsm" }, [el("input", { type: "checkbox", checked: vsMeta ? "" : null, onchange: (e) => { vsMeta = e.target.checked; show(current); } }), " Against the meta"]) : null;
      const missing = shares ? b.nodes.filter((n) => !n[4] && (shares.get(`${n[0]},${n[1]}`) || 0) >= 50) : [];
      mid.replaceChildren(el("div", { class: "pf-hd" }, [el("h3", { text: `${b.name} board` }), el("span", { class: "pf-hint", text: `${b.open} of ${b.total} nodes · ${rows}×${cols}` }), toggle,
        a.class ? el("a", { class: "pf-hint", href: `#/daevanion/${a.class}/@${a.server}/${encodeURIComponent(a.name)}`, title: "These boards in the Daevanion planner: plan from here" }, ["Open in planner ›"]) : null]),
        grid, vsMeta && shares ? el("div", { class: "pf-key" }, [el("i", { class: "pf-node stat miss" }), `Not open, but half the meta or more has it (${missing.length})`,
          el("i", { class: "pf-node stat on rare-pick" }), "Open, but under a quarter of the meta has it"])
          : el("div", { class: "pf-key" }, [el("i", { class: "pf-node stat on" }), "Stat", el("i", { class: "pf-node stat g-unique on" }), "Rare stat",
          el("i", { class: "pf-node skill g-rare on" }), "Skill", el("i", { class: "pf-node stat" }), "Not open"]));
      if (vsMeta && shares && missing.length) {
        const by = new Map();
        for (const n of missing) if (n[2] === "skill") { const k = nodeSkill(n[6], n[5]), v = shares.get(`${n[0]},${n[1]}`), t = by.get(k) || { n: 0, top: 0 }; t.n++; t.top = Math.max(t.top, v); by.set(k, t); }
        const sk = [...by].sort((x, y) => y[1].top - x[1].top);
        if (sk.length) mid.append(el("h4", { class: "pf-sub", text: "Skill nodes the meta takes that they don't" }),
          el("div", { class: "pf-chips" }, sk.slice(0, 10).map(([n, t]) => el("span", { class: "pf-chip", title: `${t.n} node${t.n === 1 ? "" : "s"}; the most taken by ${t.top}% of the meta` }, [
            icon.get(n) ? pic(icon.get(n), "ac-ic xs") : null, el("span", { text: t.n > 1 ? `${n} ×${t.n}` : n }), el("b", { text: `${t.top}%` })]))));
      }
      side.replaceChildren(el("div", { class: "pf-hd" }, [el("h3", { text: "This board" })]),
        ...(b.stats || []).map((t) => effRow(t)), (b.skills || []).length ? el("h4", { class: "pf-sub", text: "Skill levels" }) : null,
        ...(b.skills || []).map((t) => effRow(t, true)));
    }
    const sum = (key) => { const m = new Map(); for (const b of a.boards || []) for (const t of b[key] || []) { const e = effect(t); if (e) { const k = e.name + "|" + e.pct; m.set(k, (m.get(k) || 0) + e.v); } }
      return [...m].sort((x, y) => y[1] - x[1]).map(([k, v]) => { const [n, pct] = k.split("|"); return `${n} +${+v.toFixed(2)}${pct}`; }); };
    const stats = sum("stats"), skills = sum("skills");
    if (boards.length) show(boards[0]);
    return [el("div", { class: "pf-dv-wrap" }, [list, boards.length ? mid : null, boards.length ? side : null]),
      stats.length || skills.length ? panel("Every board, added up", [
        stats.length ? el("h4", { class: "pf-sub", text: "Stats" }) : null,
        el("div", { class: "pf-chips" }, stats.map((t) => { const e = effect(t); return el("span", { class: "pf-chip" }, [el("span", { text: e.name }), el("b", { text: `+${e.v}${e.pct}` })]); })),
        skills.length ? el("h4", { class: "pf-sub", text: "Skill levels" }) : null,
        el("div", { class: "pf-cols" }, skills.map((t) => effRow(t, true)))], el("span", { class: "pf-hint", text: `${num(allOpen)} nodes on ${(a.boards || []).length} boards` })) : null];
  }

  // ---- Upgrades ----
  const VAL = { top: 1, listed: 0.75, off: 0 };
  function plan(g) {  // what rerolling the weakest lines for the best missing ones would bring
    const s = g._score, names = [...s.marks.keys()];
    const replace = names.filter((n) => s.marks.get(n) !== "top").sort((x, y) => VAL[s.marks.get(x)] - VAL[s.marks.get(y)]);
    const swaps = Math.min(replace.length, s.wanted.length);
    let sum = names.reduce((t, n) => t + VAL[s.marks.get(n)], 0);
    for (let i = 0; i < swaps; i++) sum += 1 - VAL[s.marks.get(replace[i])];
    const target = Math.min(100, Math.round((100 * sum) / s.cap));
    return { replace: replace.slice(0, swaps), target, gain: target - s.score };
  }

  function upgrades(a, DM, best, mt) {
    const { bandOf, BANDS, scoreGear, pic, gradeColor, SLOT, KIND, MARK, upgradesPart, who, checkPart, totals, num } = H();
    if (!best || !best.lists) return [el("p", { class: "muted", text: `No line lists for ${a.class || "this class"} yet: they come from the strongest players, once DisMeter has read enough of them.` }),
      upgradesPart(a, []), metaPart(a, mt)].filter(Boolean);
    const scored = scoreGear(a.gear, best.lists), pieces = scored.filter((g) => g.slot < 41), arcs = scored.filter((g) => g.slot >= 41);
    const out = [];
    if (pieces.length) {
      const overall = Math.round(pieces.reduce((t, g) => t + g._score.score, 0) / pieces.length), band = bandOf(overall);
      const plans = new Map(pieces.map((g) => [g, plan(g)]));
      const ranked = pieces.filter((g) => plans.get(g).gain > 0).sort((x, y) => plans.get(y).gain - plans.get(x).gain || x._score.score - y._score.score);
      const reach = Math.round(pieces.reduce((t, g) => t + (ranked.slice(0, 5).includes(g) ? plans.get(g).target : g._score.score), 0) / pieces.length);
      out.push(el("section", { class: "pf-score" }, [
        el("div", { class: `pf-score-n ls-${band.toLowerCase()}` }, [el("b", { text: String(overall) }), el("span", { text: band }), el("small", { text: "Line score" })]),
        el("div", { class: "pf-score-tx" }, [
          el("p", {}, [`How closely their random lines match what ${who(a, best)} carry, each piece against the best lines it can hold. `,
            el("span", { class: "muted", text: "Item level, enchants and manastones aren't part of it." })]),
          el("div", { class: "ls-scale" }, [el("div", { class: "ls-bar" }, [el("i", { style: `left:${Math.min(100, overall)}%` }),
            reach > overall ? el("i", { class: "reach", style: `left:${Math.min(100, reach)}%`, title: `${reach} with the top five done` }) : null]),
            el("div", { class: "ls-bands" }, BANDS.slice().reverse().map(([min, b]) => el("span", { class: b === band ? "on" : "", text: `${b} ${min}+` })))]),
          reach > overall ? el("p", { class: "pf-reach", text: `${reach} within reach: the five pieces below rerolled` }) : null])]));
      const dots = (g) => el("span", { class: "pf-dots" }, [...[...g._score.marks].map(([n, m]) => el("i", { class: "pf-dot " + m, title: `${n}: ${MARK[m]}` })),
        ...Array.from({ length: Math.max(0, g._score.cap - g._score.marks.size) }, () => el("i", { class: "pf-dot empty" }))]);
      out.push(el("div", { class: "pf-pieces" }, pieces.map((g) => el("button", { class: "pf-piece", style: `--gc:${gradeColor(g.grade)}`, onclick: () => openItem(g) }, [
        el("span", { class: "pf-eq-ic" }, [pic(g.icon, "ac-ic", g.grade), g.enchant ? el("b", { class: "pf-badge", text: `+${g.enchant}` }) : null]),
        el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", text: g.name }), el("span", { class: "pf-eq-sub", text: `${SLOT[g.slot]} · ${g.grade}` }), dots(g)]),
        el("b", { class: `pf-pill ls-${bandOf(g._score.score).toLowerCase()}`, text: `${g._score.score}` })]))));
      const share = (kind, name) => { const l = ((best.lists[kind] || {}).lines || []).find((x) => x.name === name); return l ? l.share : 0; };
      const rankOf = (kind, name) => ((best.lists[kind] || {}).lines || []).findIndex((x) => x.name === name) + 1;
      const row = (g, i, open) => {
        const p = plans.get(g), kind = KIND[g.slot], body = el("div", { class: "pf-prio-bd", hidden: open ? null : "" });
        const mine = [...g._score.marks].map(([n, m]) => el("div", { class: "pf-line " + m }, [
          el("span", { class: "pf-mk", text: m === "top" ? "★" : m === "listed" ? "☆" : "✕" }), el("span", { class: "pf-line-n", text: n }),
          el("span", { class: "pf-bar" }, [el("i", { style: `width:${share(kind, n)}%` })]), el("span", { class: "n", text: `${share(kind, n)}%` }),
          p.replace.includes(n) ? el("b", { class: "pf-rep", text: `${p.replace.indexOf(n) + 1} Replace` }) : el("span", { class: "pf-ok", text: m === "top" ? "✓" : "" })]));
        const aim = g._score.wanted.map((l) => el("div", { class: "pf-line aim" }, [el("span", { class: "pf-mk", text: `#${rankOf(kind, l.name)}` }),
          el("span", { class: "pf-line-n", text: l.name }), el("span", { class: "pf-bar" }, [el("i", { style: `width:${l.share}%` })]), el("span", { class: "n", text: `${l.share}%` })]));
        body.append(el("div", { class: "pf-prio-cols" }, [
          el("div", {}, [el("div", { class: "pf-prio-h" }, [el("span", { text: "Their lines" }), el("span", { text: `share of top ${kind.toLowerCase()} pieces` })]), ...mine]),
          el("div", {}, [el("div", { class: "pf-prio-h" }, [el("span", { text: "Aim for, best first" }), el("span", { text: "share" })]), ...aim,
            el("p", { class: "muted pf-small", text: "The share is how many of the strongest players' pieces of this kind carry the line." })])]));
        const head = el("button", { class: "pf-prio-top", "aria-expanded": open ? "true" : "false", onclick: () => {
          const on = body.hidden; body.hidden = !on; head.setAttribute("aria-expanded", on ? "true" : "false"); } }, [
          el("span", { class: "pf-prio-i", text: String(i + 1) }),
          el("span", { class: "pf-eq-ic" }, [pic(g.icon, "ac-ic", g.grade), g.enchant ? el("b", { class: "pf-badge", text: `+${g.enchant}` }) : null]),
          el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", style: `color:${gradeColor(g.grade)}`, text: g.name }),
            el("span", { class: "pf-eq-sub", text: `${SLOT[g.slot]} · reroll ${p.replace.join(", ")}` })]),
          el("span", { class: "pf-prio-bar" }, [el("span", { class: "pf-bar" }, [el("i", { class: `ls-bg-${bandOf(g._score.score).toLowerCase()}`, style: `width:${g._score.score}%` }),
            el("i", { class: "to", style: `left:${g._score.score}%;width:${p.target - g._score.score}%` })]),
            el("span", { class: "n", text: `${g._score.score} → ${p.target}` })]),
          el("b", { class: "pf-pill gain", text: `+${p.gain}` }), el("span", { class: "pf-chev", text: "⌄" })]);
        return el("div", { class: "pf-prio" + (i < 5 ? " hot" : "") }, [head, body]);
      };
      if (ranked.length) {
        out.push(panel("Upgrade priority", ranked.slice(0, 5).map((g, i) => row(g, i, i === 0)), el("span", { class: "pf-hint", text: "Most line score to gain first" })));
        if (ranked.length > 5) out.push(panel("Other pieces", ranked.slice(5).map((g, i) => row(g, i + 5, false)), el("span", { class: "pf-hint", text: `${ranked.length - 5} more` })));
      }
    }
    if (arcs.length) out.push(arcanaPart(a, arcs, best));
    out.push(metaPart(a, mt));
    out.push(panel("Next steps", [upgradesPart(a, [])]));
    out.push(el("section", { class: "pf-panel" }, [checkPart(a, best)]));
    const sum = totals(a.gear.filter((g) => g.slot < 41));
    if (sum.length) out.push(panel("Lines, added up", [el("div", { class: "pf-cols" }, sum.map((t) => el("div", { class: "pf-eff sum" }, [el("span", { text: t.name }),
      el("b", { text: t.pct ? `${+t.n.toFixed(1)}%` : num(t.n) }), el("span", { class: "muted", text: `×${t.from}` })])))], el("span", { class: "pf-hint", text: "random lines and manastones over the gear" })));
    return out.filter(Boolean);
  }

  // their gear, sets, Daevanion and skills against what the class's strongest use (GET /v1/meta/<Class>.json)
  function metaPart(a, mt) {
    if (!mt || !(mt.slots || []).length) return null;
    const { pic, gradeColor, SLOT, num } = H();
    const whose = mt.source === "meta" ? `the ${mt.players} strongest Global ${a.class}s` : `the best ${a.class}s in DisMeter's logs`;
    const bySlot = new Map(mt.slots.map((s) => [s.slot, s]));
    const rows = [];
    let same = 0;
    for (const g of a.gear) {
      const m = bySlot.get(g.slot);
      if (!m || !m.items.length) continue;
      const top = m.items[0], mine = m.items.find((x) => x.name === g.name);
      const under = mine ? Math.round(mine.enchant) - (g.enchant || 0) : 0;
      if (mine && mine === top && under < 2) { same++; continue; }  // a level under typical isn't worth a row
      const what = !mine ? ["swap", `${top.share}% wear ${top.name}`] : mine !== top ? ["alt", `${mine.share}% wear this · ${top.share}% ${top.name}`] : ["enc", `Most wear it, typically at +${Math.round(mine.enchant)}`];
      rows.push([what[0] === "swap" ? 0 : what[0] === "enc" ? 1 : 2, el("div", { class: `pf-mt-row k-${what[0]}` }, [
        el("span", { class: "pf-mt-sl", text: SLOT[g.slot] || g.slot }),
        el("span", { class: "pf-mt-it", style: `--gc:${gradeColor(g.grade)}` }, [pic(g.icon, "ac-ic sm", g.grade), el("span", { class: "pf-eq-tx" }, [
          el("span", { class: "pf-eq-nm", text: g.name, title: g.name }), el("span", { class: "pf-eq-sub", text: `+${g.enchant || 0}${g.exceed ? ` ★${g.exceed}` : ""}` })])]),
        el("span", { class: "pf-mt-arrow", text: "→" }),
        what[0] === "enc" ? el("span", { class: "pf-mt-it to" }, [el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-mt-enc", text: `+${Math.round(mine.enchant)}` }),
          el("span", { class: "pf-eq-sub", text: `${top.share}% wear it: their typical enchant` })])])
          : el("span", { class: "pf-mt-it to", style: `--gc:${gradeColor(top.grade)}` }, [pic(top.icon, "ac-ic sm", top.grade), el("span", { class: "pf-eq-tx" }, [
          el("span", { class: "pf-eq-nm", text: top.name, title: top.name }), el("span", { class: "pf-eq-sub", text: what[1] })])]),
        el("b", { class: "pf-pill " + (what[0] === "swap" ? "warn" : what[0] === "enc" ? "enc" : "alt"), text: what[0] === "swap" ? "Off meta" : what[0] === "enc" ? `+${under} to go` : "Alternative" })])]);
    }
    rows.sort((x, y) => x[0] - y[0]);
    const extra = [];
    const mySets = new Map();
    for (const g of a.gear) if (g.set && g.set.name) mySets.set(g.set.name, Math.max(mySets.get(g.set.name) || 0, g.set.worn || 0));
    const topSet = (mt.sets || [])[0];
    if (topSet) extra.push(el("div", { class: "pf-kv" }, [el("span", { text: "Arcana set" }), el("b", { class: mySets.has(topSet.name) ? "pf-ok" : "pf-gap", text: mySets.has(topSet.name) ? `✓ ${topSet.name}, like ${topSet.share}%` : `${topSet.share}% wear ${topSet.name}` })]));
    const myBoards = new Map((a.boards || []).map((b) => [b.name, b.open || 0]));
    const behind = (mt.boards || []).map((b) => [b.name, Math.round(b.open) - (myBoards.get(b.name) || 0)]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]);
    if ((mt.boards || []).length) extra.push(el("div", { class: "pf-kv" }, [el("span", { text: "Daevanion" }),
      el("b", { class: behind.length ? "pf-gap" : "pf-ok", text: behind.length ? behind.slice(0, 3).map(([n, d]) => `${n} ${d} nodes behind`).join(" · ") : "✓ At or past the median on every board" })]));
    const levels = new Map((mt.skills || []).map((k) => [k.name, k.level]));
    const low = (a.skills || []).filter((s) => s.category === "Active" && levels.get(s.name) && s.level < levels.get(s.name) - 0.5);
    if (levels.size) extra.push(el("div", { class: "pf-kv" }, [el("span", { text: "Skill levels" }),
      el("b", { class: low.length ? "pf-gap" : "pf-ok", text: low.length ? `${low.length} below the median: ${low.sort((x, y) => (levels.get(y.name) - y.level) - (levels.get(x.name) - x.level)).slice(0, 3).map((s) => `${s.name} ${s.level}/${Math.round(levels.get(s.name))}`).join(", ")}` : "✓ At or past the median" })]));
    if (!rows.length && !extra.length) return null;
    return panel("Against the meta", [
      el("p", { class: "muted pf-small", text: `What ${whose} use, piece by piece. ${same} of their pieces already match the most worn, at or near its typical enchant.` }),
      rows.length ? el("div", { class: "pf-mt" }, rows.map((r) => r[1])) : null, ...extra,
      el("a", { class: "linkish pf-small", href: `#/meta/${a.class}`, text: `The whole ${a.class} meta ›` })],
      el("span", { class: "pf-hint", text: mt.source === "meta" ? "Global" : "DisMeter's logs" }));
  }

  function arcanaPart(a, arcs, best) {
    const { pic, KIND } = H();
    const detail = el("div", { class: "pf-arc-detail" });
    const cards = arcs.map((g) => {
      const list = ((best.lists[KIND[g.slot]] || {}).lines || []).slice(0, 4), names = list.map((l) => l.name);
      const skills = g.skills || [], onTop = skills.filter((s) => names.includes(s.name)).length;
      const verdict = (g.enchant || 0) < (g.maxEnchant || 0) ? ["enchant", `Enchant to +${g.maxEnchant}`] : onTop >= 3 ? ["meta", "✓ On the meta"] : ["keep", "Keep, or try a new one"];
      g._arc = { list, onTop, verdict };
      return el("button", { class: `pf-arc v-${verdict[0]}`, "data-slot": g.slot, onclick: () => show(g) }, [
        el("div", { class: "pf-arc-art" }, [g.icon ? el("img", { src: g.icon, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
          g.enchant ? el("b", { class: "pf-badge", text: `+${g.enchant}` }) : null]),
        el("div", { class: "pf-arc-bd" }, [el("div", { class: "pf-arc-nm", text: g.name }),
          el("div", { class: "pf-arc-k" }, [el("span", { class: "pf-gems" }, Array.from({ length: 4 }, (_, i) => el("i", { class: i < onTop ? "on" : "" }))),
            `${onTop} of 4 best skills`]),
          ...skills.map((s) => el("div", { class: "pf-arc-sk" + (names.includes(s.name) ? " top" : "") }, [pic(s.icon, "ac-ic xs"), el("span", { text: s.name }),
            el("span", { class: "pf-lv", text: "▮".repeat(Math.min(5, s.level || 1)) })]))]),
        el("div", { class: "pf-arc-v", text: verdict[1] })]);
    });
    function show(g) {
      for (const c of cards) c.classList.toggle("on", c.dataset.slot === String(g.slot));
      const mine = new Set((g.skills || []).map((s) => s.name)), icons = new Map((g.skills || []).map((s) => [s.name, s.icon]));
      const pool = new Map([...(a.skills || [])].map((s) => [s.name, s.icon]));
      detail.replaceChildren(el("h4", { class: "pf-sub", text: `Best 4 on a ${KIND[g.slot]}` }), el("div", { class: "pf-arc-best" }, g._arc.list.map((l) => el("div", { class: "pf-arc-b" + (mine.has(l.name) ? " on" : "") }, [
        H().pic(icons.get(l.name) || pool.get(l.name), "ac-ic sm"), el("b", { text: l.name }),
        el("span", { class: "pf-bar" }, [el("i", { style: `width:${l.share}%` })]), el("span", { class: "n", text: `${l.share}%` }),
        el("span", { class: mine.has(l.name) ? "pf-ok" : "muted", text: mine.has(l.name) ? "✓ On theirs" : "Missing" })]))));
    }
    if (arcs[0]._arc || true) setTimeout(() => show(arcs[0]));
    const counts = { meta: 0, enchant: 0, keep: 0 };
    for (const g of arcs) counts[g._arc.verdict[0]]++;
    return panel("Arcana", [el("div", { class: "pf-arcs" }, cards), detail],
      el("span", { class: "pf-hint" }, [el("i", { class: "pf-led meta" }), ` ${counts.meta} on the meta  `, el("i", { class: "pf-led enchant" }), ` ${counts.enchant} to enchant  `,
        el("i", { class: "pf-led keep" }), ` ${counts.keep} to keep`]));
  }

  // ---- Skills ----
  function skills(a, mt) {
    const { pic, num } = H();
    const meta = new Map([...((mt && mt.skills) || []), ...((mt && mt.passives) || [])].map((k) => [k.name, k.level]));
    const daev = new Map();
    for (const b of a.boards || []) for (const t of b.skills || []) { const e = effect(t); if (e) daev.set(e.name, (daev.get(e.name) || 0) + e.v); }
    const tile = (s, stigma) => el("div", { class: "pf-skill" + (s.equipped ? " eq" : "") + (s.learned === false ? " no" : ""), title: s.name }, [
      el("span", { class: "pf-skill-ic" }, [pic(s.icon, "ac-ic"), s.level ? el("b", { text: String(s.level) }) : null, stigma && s.equipped ? el("i", { class: "pf-check", text: "✓" }) : null]),
      el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", text: s.name }),
        el("span", { class: "pf-eq-sub", text: daev.get(s.name) ? `incl. +${daev.get(s.name)} Daevanion` : s.learned === false ? `Unlocks at Lv ${s.needLevel || "?"}` : s.needLevel ? `Learned at Lv ${s.needLevel}` : "" }),
        meta.get(s.name) && s.learned !== false ? el("span", { class: "pf-meta-lv" + (s.level < meta.get(s.name) - 0.5 ? " low" : ""), text: `meta ${+meta.get(s.name).toFixed(1)}` }) : null])]);
    const act = (a.skills || []).filter((s) => s.category === "Active"), pas = (a.skills || []).filter((s) => s.category !== "Active"), stg = a.stigmas || [];
    const sorted = (xs) => xs.slice().sort((x, y) => (y.learned !== false) - (x.learned !== false) || y.equipped - x.equipped || y.level - x.level);
    const sec = (t, xs, sub, stigma) => xs.length ? panel(t, [el("div", { class: "pf-skills" }, sorted(xs).map((s) => tile(s, stigma)))], el("span", { class: "pf-hint", text: sub })) : null;
    return [el("div", { class: "pf-legend" }, [el("span", {}, [el("i", { class: "pf-sw eq" }), "On the skill bar"]), el("span", {}, [el("i", { class: "pf-sw" }), "Learned"]),
      el("span", {}, [el("i", { class: "pf-sw no" }), "Not learned yet"]), el("span", {}, [el("i", { class: "pf-check", text: "✓" }), "Equipped stigma"]),
      el("span", { class: "pf-hint" }, [el("b", { class: "pf-lvb", text: "16" }), " Skill level, Daevanion included"]),
      meta.size ? el("span", { class: "pf-hint" }, [el("span", { class: "pf-meta-lv low", text: "meta 18" }), " the class's median: red when theirs is below"]) : null]),
      sec("Active skills", act, `${act.length} skills · ${act.filter((s) => s.equipped).length} on the bar`),
      sec("Passive skills", pas, `${pas.length} skills`),
      sec("Stigmas", stg, `${stg.length} · ${stg.filter((s) => s.equipped).length} equipped${stg.some((s) => s.learned === false) ? ` · ${stg.filter((s) => s.learned === false).length} not learned` : ""}`, true)]
      .filter(Boolean).concat((act.length + pas.length + stg.length) ? [] : [el("p", { class: "muted", text: "No skills on their page." })]);
  }

  // ---- Titles ----
  function titles(a) {
    const { num, gradeColor } = H();
    const t = a.titles || {};
    if (!t.total) return [el("p", { class: "muted", text: "No titles on their page." })];
    const pct = Math.round((100 * t.owned) / t.total);
    const rows = (xs) => xs.map((s) => { const e = effect(s); return e ? el("div", { class: "pf-kv" }, [el("span", { text: e.name }), el("b", { text: `+${e.v}${e.pct}` })]) : el("div", { class: "pf-kv", text: s }); });
    return [el("section", { class: "pf-panel pf-titles-top" }, [
      el("div", { class: "pf-tc-n" }, [el("span", { class: "pf-card-k", text: "Titles collected" }), el("div", {}, [el("b", { class: "pf-big", text: `${num(t.owned)}` }), el("span", { class: "muted", text: ` / ${num(t.total)}` })])]),
      el("div", { class: "pf-grow" }, [el("span", { class: "pf-bar dv" }, [el("i", { style: `width:${pct}%` })]), el("span", { class: "muted pf-small", text: `${pct}% of every title in the game` })]),
      a.title ? el("div", { class: "pf-small" }, [el("span", { class: "muted", text: "Shown title " }), el("b", { style: `color:${gradeColor(a.title.grade)}`, text: a.title.name })]) : null]),
      el("div", { class: "pf-tcats" }, (t.categories || []).map((c) => el("section", { class: "pf-panel pf-tcat" }, [
        el("div", { class: "pf-hd" }, [el("h3", { text: `${CATEGORY[c.category] || c.category} titles` }), el("span", { class: "n", text: `${c.owned} / ${c.total}` })]),
        el("span", { class: "pf-bar dv" }, [el("i", { style: `width:${c.total ? (100 * c.owned) / c.total : 0}%` })]),
        el("div", { class: "pf-teq", style: `--gc:${gradeColor(c.grade)}` }, [el("span", { class: "pf-card-k", text: "Equipped" }), el("b", { class: "pf-tname", text: c.name }),
          el("span", { class: "muted pf-small", text: `${c.grade} title` }), ...rows(c.equipped)]),
        c.collection.length ? el("h4", { class: "pf-sub", text: "Collection bonus" }) : null, ...rows(c.collection)]))),
      el("p", { class: "muted pf-small", text: "One equipped title per category, its bonuses active while it's equipped; collection bonuses are always active." })];
  }

  // ---- History ----
  function historyTab(a, DM) {
    const { num, pic, gradeColor, SLOT, esc } = H();
    const tl = a.timeline || [], ch = (a.history || []).filter((e) => !e.first);
    if (tl.length < 2 && !ch.length) return [el("p", { class: "muted", text: "Nothing changed yet between lookups. Each lookup keeps a snapshot when their gear, CP, Daevanion or titles changed." })];
    const host = el("div", { class: "pf-tabbody" });
    const latest = Math.max(a.fetched || 0, ...tl.map((p) => p[0]), ...ch.map((e) => e.at));  // ranges count back from the latest lookup
    let days = 30;
    const seg = el("div", { class: "seg" }, [[7, "7 days"], [30, "30 days"], [90, "90 days"], [0, "All"]].map(([d, t]) => el("button", { class: "seg-b", "data-d": d, text: t,
      onclick: () => { days = d; draw(); } })));
    const boardTotal = new Map((a.boards || []).map((b) => [b.name, b.total]));
    function draw() {
      for (const b of seg.children) b.classList.toggle("on", +b.dataset.d === days);
      const from = days ? latest - days * 86400 : 0;
      const pts = tl.filter((p) => p[0] >= from), evs = ch.filter((e) => e.at >= from);
      const first = pts[0] || tl[0], last = tl[tl.length - 1] || first;
      const nodes = evs.reduce((t, e) => t + (e.boards || []).reduce((s, b) => s + (b.now - b.was), 0), 0);
      const swaps = evs.reduce((t, e) => t + e.items.filter((x) => x.kind === "new").length, 0);
      const enchants = evs.reduce((t, e) => t + e.items.filter((x) => x.kind === "enchant").reduce((s, x) => s + (x.now[0] + x.now[1]) - (x.was[0] + x.was[1]), 0), 0);
      const titleUp = evs.reduce((t, e) => t + (e.titles ? e.titles[1] - e.titles[0] : 0), 0);
      const count = evs.reduce((t, e) => t + e.items.length + (e.boards || []).length + (e.titles ? 1 : 0), 0);
      const stat = (k, v, sub) => el("div", { class: "pf-card" }, [el("span", { class: "pf-card-k", text: k }), el("b", { class: "pf-card-v", text: v }), el("div", { class: "pf-rank", text: sub })]);
      const did = (k, v, sub, cls) => el("div", { class: "pf-did " + cls }, [el("span", { class: "pf-card-k", text: k }), el("b", { text: v }), el("span", { class: "muted pf-small", text: sub })]);
      host.replaceChildren(
        el("div", { class: "pf-hcards" }, [
          stat("Combat power", first && last ? signed(last[1] - first[1]) : "—", first ? `${num(first[1])} → ${num(last[1])}` : ""),
          stat("Item level", first && last ? signed(last[2] - first[2]) : "—", first ? `${num(first[2])} → ${num(last[2])}` : ""),
          stat("Snapshots", String(pts.length), pts.length ? `since ${new Date(pts[0][0] * 1000).toLocaleDateString()}` : ""),
          stat("Changes", String(count), "gear, enchants, Daevanion, titles")]),
        panel("In this range", [el("div", { class: "pf-dids" }, [did("Daevanion nodes", signed(nodes), "opened", "dv"), did("Gear pieces", signed(swaps), "equipped or replaced", "gear"),
          did("Enchant levels", signed(enchants), "enchants and surpasses", "ench"), did("Titles", signed(titleUp), "collected", "title")])]),
        el("div", { class: "pf-two" }, [panel("Combat power", [chart(pts.length >= 2 ? pts : tl, DM)]), panel("What changed", [changeList(evs)])]));
    }
    function changeList(evs) {
      if (!evs.length) return el("p", { class: "muted", text: "Nothing in this range." });
      const days = new Map();
      for (const e of evs) { const k = new Date(e.at * 1000).toDateString(); (days.get(k) || days.set(k, []).get(k)).push(e); }
      const KINDS = [["new", "Equipped"], ["enchant", "Enchanted"], ["lines", "New lines on"], ["stones", "Manastones on"], ["gone", "Took off"]];
      const out = [];
      for (const [, list] of days) {
        const rows = [];
        for (const e of list) {
          for (const [k, verb] of KINDS) {
            const xs = e.items.filter((x) => x.kind === k);
            if (!xs.length) continue;
            const names = xs.map((x) => k === "enchant" ? `${SLOT[x.slot] || x.slot} +${x.was[0]}→+${x.now[0]}${x.now[1] ? ` ★${x.now[1]}` : ""}` : `${x.name}`);
            rows.push(el("div", { class: "pf-ch" }, [el("span", { class: "pf-eq-ic" }, [pic(xs[0].icon, "ac-ic sm", xs[0].grade), xs.length > 1 ? el("b", { class: "pf-badge", text: String(xs.length) }) : null]),
              el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", text: xs.length > 1 ? `${verb} ${xs.length} pieces` : `${verb} ${k === "enchant" ? xs[0].name : names[0]}` }),
                el("span", { class: "pf-eq-sub", text: names.slice(0, 4).join(" · ") + (names.length > 4 ? ` · +${names.length - 4} more` : "") })]),
              el("span", { class: "muted pf-small", text: fmtTime(e.at) })]));
          }
          for (const b of e.boards || []) rows.push(el("div", { class: "pf-ch" }, [el("span", { class: "pf-ch-l dv", text: "D" }), el("span", { class: "pf-eq-tx" }, [
            el("span", { class: "pf-eq-nm", text: `${b.name} ${signed(b.now - b.was)}` }), el("span", { class: "pf-eq-sub", text: `Daevanion · ${b.name} ${b.now}${boardTotal.get(b.name) ? "/" + boardTotal.get(b.name) : ""}` })]),
            el("span", { class: "muted pf-small", text: fmtTime(e.at) })]));
          if (e.titles) rows.push(el("div", { class: "pf-ch" }, [el("span", { class: "pf-ch-l title", text: "T" }), el("span", { class: "pf-eq-tx" }, [
            el("span", { class: "pf-eq-nm", text: `${signed(e.titles[1] - e.titles[0])} title${Math.abs(e.titles[1] - e.titles[0]) === 1 ? "" : "s"}` }),
            el("span", { class: "pf-eq-sub", text: `${e.titles[1]} collected` })]), el("span", { class: "muted pf-small", text: fmtTime(e.at) })]));
          if (e.was && e.power !== e.was.power && !rows.length) rows.push(el("div", { class: "pf-ch" }, [el("span", { class: "pf-ch-l", text: "CP" }), el("span", { class: "pf-eq-tx" }, [
            el("span", { class: "pf-eq-nm", text: `Combat power ${signed(e.power - e.was.power)}` }), el("span", { class: "pf-eq-sub", text: `${num(e.was.power)} → ${num(e.power)}` })]),
            el("span", { class: "muted pf-small", text: fmtTime(e.at) })]));
        }
        out.push(el("div", { class: "pf-day" }, [el("span", { text: fmtDay(list[0].at) }), el("span", { class: "muted", text: `${rows.length} change${rows.length === 1 ? "" : "s"}` })]), ...rows);
      }
      return el("div", { class: "pf-chs" }, out);
    }
    draw();
    return [seg, host];
  }

  // combat power over time: one line, recessive grid, a crosshair and tooltip on hover (dataviz: single series, no legend)
  function chart(pts, DM) {
    const { num } = H();
    if (pts.length < 2) return el("p", { class: "muted", text: "One snapshot so far." });
    const W = 560, Hh = 220, L = 8, R = 64, T = 12, B = 26;
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0], ys = pts.map((p) => p[1]);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (hi === lo) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const X = (t) => L + ((t - x0) / (x1 - x0 || 1)) * (W - L - R), Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (Hh - T - B);
    const ns = "http://www.w3.org/2000/svg", s = (tag, at) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
    const svg = s("svg", { viewBox: `0 0 ${W} ${Hh}`, class: "pf-chart", role: "img", "aria-label": `Combat power from ${num(ys[0])} to ${num(ys[ys.length - 1])}` });
    for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) * i) / 3, y = Y(v);
      svg.append(s("line", { x1: L, x2: W - R, y1: y, y2: y, class: "grid" }));
      const t = s("text", { x: W - R + 6, y: y + 4, class: "ax" }); t.textContent = num(v); svg.append(t); }
    for (const t of [x0, (x0 + x1) / 2, x1]) { const tx = s("text", { x: X(t), y: Hh - 6, class: "ax", "text-anchor": t === x0 ? "start" : t === x1 ? "end" : "middle" });
      tx.textContent = new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" }); svg.append(tx); }
    const d = pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
    svg.append(s("path", { d: `${d}L${X(x1)},${Hh - B}L${X(x0)},${Hh - B}Z`, class: "area" }), s("path", { d, class: "line" }));
    const cross = s("line", { y1: T, y2: Hh - B, class: "cross", visibility: "hidden" }), dot = s("circle", { r: 4.5, class: "dot", visibility: "hidden" });
    svg.append(cross, dot, s("rect", { x: L, y: 0, width: W - L - R, height: Hh, fill: "transparent", class: "hit" }));
    svg.addEventListener("mousemove", (ev) => {
      const r = svg.getBoundingClientRect(), t = x0 + ((((ev.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (x1 - x0);
      const p = pts.reduce((b, q) => Math.abs(q[0] - t) < Math.abs(b[0] - t) ? q : b);
      for (const e of [cross]) { e.setAttribute("x1", X(p[0])); e.setAttribute("x2", X(p[0])); e.setAttribute("visibility", "visible"); }
      dot.setAttribute("cx", X(p[0])); dot.setAttribute("cy", Y(p[1])); dot.setAttribute("visibility", "visible");
      DM.showTip(ev, `<div class="tt">${new Date(p[0] * 1000).toLocaleDateString()}</div><div class="row"><b>${num(p[1])}</b> CP · item level ${num(p[2])}</div>`);
    });
    svg.addEventListener("mouseleave", () => { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); DM.hideTip(); });
    return svg;
  }


  // ---- Compare: side by side with another character DisMeter knows ----
  function compareTab(a, DM, bestA, query) {
    const { num, pic, gradeColor, SLOT, scoreGear, bandOf, totals } = H();
    const host = el("div", { class: "pf-tabbody" });
    const input = el("input", { class: "pf-vs-in", type: "search", placeholder: "Another character's name", "aria-label": "Another character's name", autocomplete: "off", spellcheck: "false" });
    const list = el("div", { class: "pf-vs-list", role: "listbox" });
    let timer = 0;
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(find, 200); });
    async function find() {
      const q = input.value.trim();
      if (q.length < 2) { list.replaceChildren(); return; }
      const d = await apiJSON(`v1/search.json?q=${encodeURIComponent(q)}`).catch(() => null);
      const low = q.toLocaleLowerCase();
      const rows = ((d && d.characters) || []).filter((c) => c.name.toLocaleLowerCase().startsWith(low) && !(c.server === a.server && c.name === a.name)).slice(0, 8);
      list.replaceChildren(...(rows.length ? rows.map((c) => el("button", { class: "pf-vs-opt", role: "option", style: ccStyle(c.class) || null, onclick: () => load(c.server, c.name) }, [
        c.class ? classIcon(c.class, "pf-ci") : null, el("b", { text: c.name }), el("span", { class: "muted", text: `${c.class || ""} · ${srvLabel(c.server)}` })]))
        : [el("p", { class: "muted pf-small", text: "Nobody by that name in DisMeter's logs." })]));
    }
    const out = el("div", { class: "pf-tabbody" });
    host.append(el("section", { class: "pf-panel pf-vs-pick" }, [el("div", { class: "pf-hd" }, [el("h3", { text: "Compare with" }),
      el("span", { class: "pf-hint", text: "anyone in DisMeter's logs whose name isn't hidden" })]), input, list]), out);
    async function load(server, name) {
      list.replaceChildren(); input.value = name;
      out.replaceChildren(el("p", { class: "muted", text: `Looking up ${name}…` }));
      let b;
      try { b = await armoryOf(server, name); } catch (e) { b = null; }
      if (!b || !(b.gear || []).length) { out.replaceChildren(el("p", { class: "muted", text: `No armory for ${name}: NCSoft's page didn't answer, or they can't be looked up.` })); return; }
      const bestB = b.class === a.class ? bestA : await linesOf(b.class);
      query.vs = `${server}/${encodeURIComponent(name)}`;
      history.replaceState(null, "", location.hash.split("?")[0] + `?tab=vs&vs=${query.vs}`);
      out.replaceChildren(...sideBySide(a, b, bestA, bestB, DM));
    }
    if (query.vs) { const [sv, ...nm] = query.vs.split("/"); if (/^\d+$/.test(sv) && nm.length) setTimeout(() => load(+sv, decodeURIComponent(nm.join("/")))); }
    return [host];

    function sideBySide(a, b, la, lb, DM) {
      const score = (x, l) => { if (!l || !l.lists) return { all: null, by: new Map() };
        const sc = scoreGear(x.gear.map((g) => Object.assign({}, g)), l.lists).filter((g) => g.slot < 41);
        return { all: sc.length ? Math.round(sc.reduce((t, g) => t + g._score.score, 0) / sc.length) : null, by: new Map(sc.map((g) => [g.slot, g._score.score])) }; };
      const sa = score(a, la), sb = score(b, lb);
      const stat = (x, t) => ((x.stats || []).find((s) => s.type === t) || {}).value;
      const nodes = (x) => (x.boards || []).reduce((t, bd) => t + (bd.open || 0), 0);
      const who = (x, side) => el("a", { class: `pf-vs-who ${side}`, href: DMLog.charHref(x.server, x.name), style: ccStyle(x.class) || null }, [
        x.picture ? el("img", { class: "pf-vs-pic", src: x.picture, alt: "", referrerpolicy: "no-referrer" }) : el("span", { class: "pf-vs-pic none" }, [classIcon(x.class, "pf-ci")]),
        el("span", { class: "pf-eq-tx" }, [el("b", { class: "pf-vs-nm", text: x.name }), el("span", { class: "pf-eq-sub", text: `${x.class} · Lv ${x.level} · ${SRV.has(+x.server) ? srvLabel(x.server) : x.serverName || x.server}` })])]);
      // a measure, both sides: each its bar against the larger, the better one bold, and the gap
      const row = (k, va, vb, f = num, higher = true) => {
        if (va == null && vb == null) return null;
        const top = Math.max(Math.abs(va || 0), Math.abs(vb || 0)) || 1, wa = va != null && vb != null && (higher ? va > vb : va < vb), wb = va != null && vb != null && (higher ? vb > va : vb < va);
        return el("div", { class: "pf-vs-row" }, [el("span", { class: "pf-vs-k", text: k, title: k }),
          el("b", { class: "n a" + (wa ? " win" : ""), text: va != null ? f(va) : "—" }),
          el("span", { class: "pf-vs-bars" }, [el("i", { class: "a", style: `width:${(100 * Math.abs(va || 0)) / top}%` }), el("i", { class: "b", style: `width:${(100 * Math.abs(vb || 0)) / top}%` })]),
          el("b", { class: "n b" + (wb ? " win" : ""), text: vb != null ? f(vb) : "—" }),
          el("span", { class: "n pf-vs-d", text: va != null && vb != null && va !== vb ? `${va > vb ? "+" : "−"}${f(Math.abs(va - vb))}` : "" })]);
      };
      const head = el("div", { class: "pf-vs-head" }, [who(a, "a"), el("span", { class: "pf-vs-x", text: "vs" }), who(b, "b")]);
      const main = panel("At a glance", [row("Combat power", a.power, b.power), row("Item level", stat(a, "ItemLevel"), stat(b, "ItemLevel")),
        row("Line score", sa.all, sb.all), row("Daevanion nodes", nodes(a), nodes(b)), row("Titles", (a.titles || {}).owned, (b.titles || {}).owned)].filter(Boolean),
        el("span", { class: "pf-hint" }, [el("i", { class: "pf-led", style: "background:var(--cmp-a)" }), ` ${a.name}  `, el("i", { class: "pf-led", style: "background:var(--cmp-b)" }), ` ${b.name}`]));
      const names = [...new Set([...(a.stats || []), ...(b.stats || [])].filter((s) => s.type !== "ItemLevel").map((s) => s.name))];
      const val = (x, n) => ((x.stats || []).find((s) => s.name === n) || {}).value;
      const attrs = panel("Attributes", names.map((n) => row(n.replace(/ \[.*\]$/, ""), val(a, n), val(b, n))).filter(Boolean));
      const byA = new Map(a.gear.map((g) => [g.slot, g])), byB = new Map(b.gear.map((g) => [g.slot, g]));
      const slots = [...new Set([...byA.keys(), ...byB.keys()])].sort((x, y) => x - y);
      const mini = (g, sc, other) => g ? el("button", { class: "pf-vs-eq", style: `--gc:${gradeColor(g.grade)}`, onclick: () => openItem(g) }, [
        el("span", { class: "pf-eq-ic" }, [pic(g.icon, "ac-ic sm", g.grade)]),
        el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", text: g.name }),
          el("span", { class: "pf-eq-sub" }, [el("span", { class: other && (g.enchant || 0) + (g.exceed || 0) > (other.enchant || 0) + (other.exceed || 0) ? "pf-up" : "",
            text: `+${g.enchant || 0}${g.exceed ? ` ★${g.exceed}` : ""}` }), sc != null ? el("span", { class: `ls-${bandOf(sc).toLowerCase()}`, text: ` · lines ${sc}` }) : null])])])
        : el("span", { class: "muted pf-small", text: "—" });
      const gear = panel("Gear, slot by slot", [el("div", { class: "pf-vs-gear" }, slots.map((sl) => el("div", { class: "pf-vs-slot" }, [
        mini(byA.get(sl), sa.by.get(sl), byB.get(sl)), el("span", { class: "pf-vs-sl", text: SLOT[sl] || sl }), mini(byB.get(sl), sb.by.get(sl), byA.get(sl))])))],
        el("span", { class: "pf-hint", text: "green: the higher enchant" }));
      const bnames = [...new Set([...(a.boards || []), ...(b.boards || [])].map((x) => x.name))];
      const open = (x, n) => ((x.boards || []).find((bd) => bd.name === n) || {}).open;
      const daev = bnames.length ? panel("Daevanion", bnames.map((n) => row(n, open(a, n), open(b, n)))) : null;
      const ta = new Map(totals(a.gear.filter((g) => g.slot < 41)).map((t) => [t.name + (t.pct ? " %" : ""), t]));
      const tb = new Map(totals(b.gear.filter((g) => g.slot < 41)).map((t) => [t.name + (t.pct ? " %" : ""), t]));
      const keys = [...new Set([...ta.keys(), ...tb.keys()])].sort((x, y) => ((tb.get(y) || {}).from || 0) + ((ta.get(y) || {}).from || 0) - ((tb.get(x) || {}).from || 0) - ((ta.get(x) || {}).from || 0)).slice(0, 16);
      const lines = keys.length ? panel("Lines, added up", keys.map((k) => { const pct = k.endsWith(" %"), f = (v) => pct ? `${+v.toFixed(1)}%` : num(v);
        return row(k.replace(/ %$/, ""), ta.has(k) ? ta.get(k).n : 0, tb.has(k) ? tb.get(k).n : 0, f); }), el("span", { class: "pf-hint", text: "random lines and manastones over the gear, the most common first" })) : null;
      return [head, main, el("div", { class: "pf-two" }, [el("div", {}, [gear]), el("div", {}, [attrs, daev, lines])])];
    }
  }

  // the whole page: replaces log.js's head and wraps its sections under "Raids & logs"
  const armoryOf = (server, name, fresh) => apiJSON(`v1/armory/${server}/${encodeURIComponent(name)}.json${fresh ? "?fresh=1" : ""}`);
  const linesOf = (cls) => /^[A-Z][a-z]+$/.test(cls || "") ? apiJSON(`v1/builds/lines/${cls}.json`).catch(() => null) : Promise.resolve(null);
  const metaOf = (cls) => /^[A-Z][a-z]+$/.test(cls || "") ? apiJSON(`v1/meta/${cls}.json`).catch(() => null) : Promise.resolve(null);
  const REFRESH = 300;  // the server looks again once what it has is this old (armory.REFRESH)

  async function render(server, name, DM, parts) {
    let a;
    try { a = await armoryOf(server, name, parts.fresh); } catch (e) { return false; }
    if (!a || !(a.gear || []).length) return false;
    const [best, mt] = await Promise.all([linesOf(a.class), metaOf(a.class)]);
    const tabs = [["overview", "Overview", () => overview(a, DM, go)]];
    if (parts.perf) tabs.push(["logs", "Raids & logs", () => [parts.perf]]);
    tabs.push(["daev", "Daevanion", () => daevanion(a, DM, mt)], ["up", "Upgrades", () => upgrades(a, DM, best, mt)], ["skills", "Skills", () => skills(a, mt)],
      ["titles", "Titles", () => titles(a)], ["hist", "History", () => historyTab(a, DM)], ["vs", "Compare", () => compareTab(a, DM, best, query)]);
    const made = new Map(), pane = el("div", { class: "pf-pane" });
    const bar = el("nav", { class: "pf-tabs", role: "tablist" }, tabs.map(([id, label]) => el("button", { class: "pf-tab", role: "tab", "data-tab": id, onclick: () => go(id) }, [
      el("span", { text: label }), id === "up" ? el("span", { class: "pf-tc" }) : null])));
    const query = { vs: (/[?&]vs=([^&]+)/.exec(location.hash) || [])[1] || "", set(k, v) { this[k] = v; go(current); } };
    let current = "overview";
    function go(id) {
      current = id;
      for (const t of bar.children) { const on = t.dataset.tab === id; t.classList.toggle("on", on); t.setAttribute("aria-selected", on ? "true" : "false"); }
      if (!made.has(id)) made.set(id, el("div", { class: "pf-tabbody" }, tabs.find((t) => t[0] === id)[2]().filter(Boolean)));
      pane.replaceChildren(made.get(id));
      const q = [id === "overview" ? "" : `tab=${id}`, id === "vs" && query.vs ? `vs=${query.vs}` : ""].filter(Boolean).join("&");
      history.replaceState(null, "", location.hash.split("?")[0] + (q ? `?${q}` : ""));
    }
    // look them up again on NCSoft's page (the server allows it once what it has is REFRESH old)
    const age = () => Date.now() / 1000 - (a.fetched || 0);
    const refresh = el("button", { class: "pf-act", onclick: async () => {
      refresh.disabled = true; refresh.textContent = "Refreshing…";
      const again = Object.assign({}, parts, { head: page, fresh: true });
      const ok = await render(server, name, DM, again).catch(() => false);
      if (!ok) { refresh.disabled = false; refresh.textContent = "Couldn't refresh: try later"; }
    } }, ["↻ Refresh"]);
    if (age() < REFRESH) { refresh.disabled = true; refresh.title = `Looked up ${H().ago(a.fetched)}: it can be looked up again in ${Math.ceil((REFRESH - age()) / 60)} min`; }
    else refresh.title = "Look them up again on NCSoft's character page";
    const acts = el("div", { class: "pf-acts" }, [followBtn(server, a.name || name, a.class, "pf-act"), refresh]);
    const page = el("div", { class: "pf" }, [hero(a, parts.c, parts), el("div", { class: "pf-tabrow" }, [bar, acts]), pane]);
    parts.head.replaceWith(page);
    if (parts.perf) parts.perf.remove();  // shown under "Raids & logs" only
    const want = (/[?&]tab=([a-z]+)/.exec(location.hash) || [])[1];
    go(tabs.some((t) => t[0] === want) ? want : "overview");
    if (best && best.lists) {  // the line score on the Upgrades tab's label and every piece's card
      const { scoreGear, bandOf } = H();
      const sc = scoreGear(a.gear.map((g) => Object.assign({}, g)), best.lists).filter((g) => g.slot < 41);
      if (sc.length) { const o = Math.round(sc.reduce((t, g) => t + g._score.score, 0) / sc.length), b = bar.querySelector(".pf-tc");
        b.textContent = String(o); b.className = `pf-tc ls-${bandOf(o).toLowerCase()}`; }
      for (const g of sc) for (const s of page.querySelectorAll(`.pf-eq[data-slot="${g.slot}"] .ac-score`)) {
        s.textContent = String(g._score.score); s.className = `ac-score ls-${bandOf(g._score.score).toLowerCase()}`; s.title = `Line score ${g._score.score}`; }
    }
    return true;
  }

  window.DMProfile = { render };
})();
