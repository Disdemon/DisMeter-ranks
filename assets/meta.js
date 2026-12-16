// DisMeter Global meta: what the strongest characters of each class on NCSoft's Global servers wear and use.
// The server's collector (vigilranks/meta.py) reads their public character pages, slowly, and keeps no names:
// GET /v1/meta.json (how far it has got, each class's CP) and /v1/meta/<Class>.json (one class's meta).
(function () {
  const A = () => DMArmory._;
  const CLASSES = ["Gladiator", "Templar", "Assassin", "Ranger", "Sorcerer", "Spiritmaster", "Cleric", "Chanter", "Brawler"];
  const n0 = (v) => Math.round(v).toLocaleString();
  const pctTxt = (v) => `${+(+v).toFixed(v >= 10 ? 0 : 1)}%`;
  const ago = (t) => A().ago(t);

  const panel = (title, kids, right) => el("section", { class: "pf-panel" }, [
    el("div", { class: "pf-hd" }, [el("h3", { text: title }), right || null]), ...kids.filter(Boolean)]);
  const share = (v, cls = "") => el("span", { class: `mt-share ${cls}` }, [el("span", { class: "mt-bar" }, [el("i", { style: `width:${Math.max(1, v)}%` })]),
    el("b", { class: "n", text: pctTxt(v) })]);

  async function viewMeta(view, clsArg, DM) {
    const status = await apiJSON("v1/meta.json").catch(() => null);
    const cls = CLASSES.includes(clsArg) ? clsArg : "";
    const tabs = el("nav", { class: "mt-tabs", "aria-label": "Class" }, [
      el("a", { class: "mt-tab" + (cls ? "" : " on"), href: "#/meta" }, [el("span", { text: "All classes" })]),
      ...CLASSES.map((c) => el("a", { class: "mt-tab" + (c === cls ? " on" : ""), href: `#/meta/${c}`, style: ccStyle(c) }, [classIcon(c, "pf-ci"), el("span", { text: c })]))]);
    view.append(el("h1", { text: cls ? `${cls} meta` : "Global meta" }),
      el("p", { class: "lead", text: "What the strongest characters on NCSoft's Global servers wear and use, class by class: read slowly from "
        + "their public character pages and added up. No names are kept, only what they carry." }),
      collected(status), tabs);
    const body = el("div", { class: "mt-body" });
    view.append(body);
    if (!cls) { body.append(...overview(status, DM)); return; }
    const d = await apiJSON(`v1/meta/${cls}.json`).catch(() => null);
    if (!d) { body.append(el("p", { class: "muted", text: `Not enough ${cls}s read yet: the collector reads a few a minute, every class in turn.` })); return; }
    const names = window.DMProgress ? await DMProgress.serverNames().catch(() => new Map()) : new Map();
    body.append(...classPage(d, DM, names));
  }

  // the home page's card: each class's median CP among its strongest
  function teaser() {
    const box = el("section", { class: "panel", style: "margin-top:18px", hidden: true });
    apiJSON("v1/meta.json").then((s) => {
      const rows = CLASSES.map((c) => [c, (s.classes || {})[c]]).filter(([, k]) => k && k.top && k.top.n).sort((a, b) => b[1].top.median - a[1].top.median);
      if (!rows.length) return;
      const hi = rows[0][1].top.median || 1;
      box.append(el("div", { class: "hd" }, [el("span", { text: "Global meta" }), el("a", { class: "sub", href: "#/meta", text: "By class ›" })]),
        el("div", { class: "bd" }, rows.map(([c, k]) => el("a", { class: "mt5", href: `#/meta/${c}`, style: ccStyle(c) }, [
          classIcon(c, "pf-ci"), el("span", { class: "nm", text: c }),
          el("span", { class: "mt5-bar", title: `median CP of the ${k.top.n} strongest` }, [el("i", { style: `width:${(100 * k.top.median) / hi}%` })]),
          el("b", { class: "n", text: `${Math.round(k.top.median / 1000)}k` })])).concat(
          el("p", { class: "muted pf-small mt5-note", text: "Median combat power of each class's strongest on the Global servers" }))));
      box.hidden = false;
    }).catch(() => {});
    return box;
  }

  // how far the collector has got
  function collected(s) {
    if (!s) return el("p", { class: "muted pf-small", text: "The meta collector isn't running on this server." });
    const geared = Object.values(s.classes || {}).reduce((t, c) => t + (c.geared || 0), 0);
    const [done, of] = s.searched || [0, 0];
    return el("div", { class: "mt-status" }, [
      el("span", {}, [el("b", { text: n0(s.found || 0) }), ` characters at level ${s.cap || "cap"} found`]),
      el("span", {}, [el("b", { text: n0(geared) }), " gear sets read"]),
      el("span", {}, [el("b", { text: of ? pctTxt((100 * done) / of) : "—" }), " of the search done"]),
      s.paused ? el("span", { class: "mt-paused", text: "paused: NCSoft asked us to slow down" }) : null,
      el("span", { class: "muted", text: `updated ${ago(s.built)}` })]);
  }

  // every class: its strongest's CP, lowest to highest, the median marked
  function overview(s, DM) {
    const rows = CLASSES.map((c) => [c, (s && s.classes || {})[c]]).filter(([, k]) => k && k.top && k.top.n);
    if (!rows.length) return [el("p", { class: "muted", text: "Nothing read yet: the collector starts with a search of every Global region." })];
    rows.sort((a, b) => b[1].top.median - a[1].top.median);
    const hi = Math.max(...rows.map(([, k]) => k.power[1])), lo = Math.min(...rows.map(([, k]) => k.top.lowest));
    const span = Math.max(1, hi - lo), x = (v) => `${(100 * (v - lo)) / span}%`;
    const list = el("div", { class: "mt-cp" }, rows.map(([c, k]) => {
      const row = el("a", { class: "mt-cp-row", href: `#/meta/${c}`, style: ccStyle(c) }, [
        el("span", { class: "mt-cp-name" }, [classIcon(c, "pf-ci"), el("b", { text: c })]),
        el("span", { class: "mt-cp-track" }, [
          el("i", { class: "rng", style: `left:${x(k.top.lowest)};width:calc(${x(k.power[1])} - ${x(k.top.lowest)})` }),
          el("i", { class: "med", style: `left:${x(k.top.median)}` })]),
        el("span", { class: "n", text: n0(k.top.median) }), el("span", { class: "n muted", text: n0(k.power[1]) }),
        el("span", { class: "n muted", text: `${k.geared || 0}` })]);
      row.addEventListener("mousemove", (e) => DM.showTip(e, `<b>${c}</b><br>${k.top.n} strongest: ${n0(k.top.lowest)} – ${n0(k.power[1])} CP<br>median ${n0(k.top.median)}<br>${k.profiled} profiled · ${k.geared} gear sets read`));
      row.addEventListener("mouseleave", () => DM.hideTip());
      return row;
    }));
    return [panel("Combat power by class", [
      el("div", { class: "mt-cp-row head" }, ["Class", "Strongest, lowest to highest (│ median)", "Median", "Top", "Read"].map((t, i) => el("span", { class: i > 1 ? "n" : "", text: t }))),
      list], el("span", { class: "pf-hint", text: `each class's ${s.top} strongest found` }))];
  }

  // one class
  function classPage(d, DM, names) {
    const { pic, gradeColor, SLOT, KIND } = A();
    const med = (v) => { const s = v.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
    const tiles = el("div", { class: "mt-tiles" }, [
      ["Read", d.players, d.source === "meta" ? "strongest found" : "from DisMeter's logs"],
      ["Top CP", n0(d.power[0]), ""], ["Median CP", n0(med(d.power)), ""],
      ["Median item level", n0(med(d.ilvl)), ""], ["Titles", d.titles ? n0(d.titles) : "—", "median collected"]].map(([k, v, s]) =>
      el("div", { class: "mt-tile" }, [el("span", { class: "k", text: k }), el("b", { text: String(v) }), s ? el("span", { class: "s", text: s }) : null])));
    const out = [d.source === "logs" ? el("p", { class: "mt-note", text: "No Global meta read yet for this class: this is the best of DisMeter's own logs instead." }) : null, tiles];
    out.push(el("div", { class: "pf-two" }, [el("div", {}, [histogram(d, DM), servers(d, names)]), el("div", {}, [sets(d), boards(d)])]));
    // gear, slot by slot
    const slots = d.slots.filter((s) => s.items.length);
    out.push(panel("What they wear", [el("div", { class: "mt-gear" }, slots.map((s) => el("div", { class: "mt-slot" }, [
      el("span", { class: "mt-slot-k", text: SLOT[s.slot] || `Slot ${s.slot}` }),
      ...s.items.map((it, i) => el("div", { class: "mt-item" + (i ? " alt" : ""), style: `--gc:${gradeColor(it.grade)}` }, [
        pic(it.icon, "ac-ic sm", it.grade),
        el("span", { class: "pf-eq-tx" }, [el("span", { class: "pf-eq-nm", text: it.name, title: it.name }),
          el("span", { class: "pf-eq-sub", text: `typically +${Math.round(it.enchant)}${it.exceed ? ` ★${Math.round(it.exceed)}` : ""}` })]),
        share(it.share)]))])))], el("span", { class: "pf-hint", text: "share of those who wear the slot · median enchant" })));
    if ((d.grids || []).length) out.push(heatmap(d, DM));
    // skills
    const skillList = (rows, what) => rows.length ? el("div", { class: "mt-skills" }, rows.map((k) => el("div", { class: "mt-skill" }, [
      k.icon ? el("img", { class: "mt-sk-ic", src: k.icon, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : el("span", { class: "mt-sk-ic" }),
      el("span", { class: "pf-eq-tx" }, [el("span", { class: "mt-sk-nm", text: k.name, title: k.name }),
        el("span", { class: "pf-eq-sub", text: k.level ? `Lv ${+k.level.toFixed(1)} · best ${k.top}` : what, title: k.level ? `median level ${+k.level.toFixed(1)}, highest ${k.top}` : null }) ]),
      share(k.share)]))) : el("p", { class: "muted pf-small", text: "None read yet." });
    out.push(el("div", { class: "pf-two" }, [
      el("div", {}, [panel("Skills they level", [skillList(d.skills, "")], el("span", { class: "pf-hint", text: "learned actives, most common first" }))]),
      el("div", {}, [panel("Stigmas they slot", [skillList(d.stigmas, "slotted")]), panel("Passives", [skillList(d.passives.slice(0, 10), "")])])]));
    // lines
    if (d.lists) {
      const kinds = Object.entries(d.lists).filter(([, k]) => k.lines.length).sort((a, b) => b[1].pieces - a[1].pieces);
      out.push(panel("Lines they carry", [el("div", { class: "mt-lines" }, kinds.map(([kind, k]) => el("div", { class: "mt-line" }, [
        el("div", { class: "mt-line-k" }, [el("b", { text: kind }), el("span", { class: "muted pf-small", text: `${k.pieces} pieces` })]),
        ...k.lines.slice(0, 6).map((l) => el("div", { class: "mt-line-r" }, [el("span", { class: "nm", text: l.name, title: l.name }), share(l.share)]))])))],
        el("span", { class: "pf-hint", text: "random lines and skill lines, by the kind of piece: what a profile's line score measures against" })));
    }
    if (d.lines && d.lines.lines && d.lines.lines.length) {
      out.push(panel("Over all their gear", [el("div", { class: "mt-tot" }, d.lines.lines.slice(0, 12).map((l) => el("div", { class: "mt-tot-r" }, [
        el("span", { class: "nm", text: l.name }), el("b", { class: "n", text: l.pct ? `${l.value}%` : n0(l.value) }),
        el("span", { class: "muted pf-small", text: `${l.have} of ${d.players}` })])))], el("span", { class: "pf-hint", text: "each line summed over a character's gear: the median" })));
    }
    if ((d.pets || []).length || (d.wings || []).length) {
      const few = (rows) => rows.map((r) => el("div", { class: "mt-line-r" }, [el("span", { class: "nm", text: r.name }), share(r.share)]));
      out.push(el("div", { class: "pf-two" }, [el("div", {}, [panel("Pets", few(d.pets || []))]), el("div", {}, [panel("Wings", few(d.wings || []))])]));
    }
    out.push(el("p", { class: "muted pf-small", text: `Worked out ${ago(d.built)} from ${d.players} characters${d.withBuild < d.players ? ` (skills and sets from ${d.withBuild})` : ""}. `
      + "Open a character's profile and its Upgrades tab to check their gear against this." }));
    return out.filter(Boolean);
  }

  // CP of the strongest: how many in each band (one series: no legend)
  function histogram(d, DM) {
    const v = d.power.filter((x) => x > 0);
    if (v.length < 3) return null;
    const lo = Math.min(...v), hi = Math.max(...v), bins = Math.min(12, Math.max(5, Math.round(Math.sqrt(v.length))));
    const w = Math.max(1, (hi - lo) / bins), counts = Array(bins).fill(0);
    for (const x of v) counts[Math.min(bins - 1, Math.floor((x - lo) / w))]++;
    const top = Math.max(...counts), W = 520, H = 150, L = 8, B = 22, bw = (W - 2 * L) / bins;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "mt-hist", role: "img", "aria-label": `Combat power of the ${v.length} strongest, ${n0(lo)} to ${n0(hi)}` });
    svg.append(svgEl("line", { x1: L, x2: W - L, y1: H - B, y2: H - B, class: "ax" }));
    counts.forEach((c, i) => {
      const h = c ? Math.max(2, ((H - B - 14) * c) / top) : 0, x = L + i * bw;
      const r = svgEl("rect", { x: x + 1, y: H - B - h, width: bw - 2, height: h, rx: 3, class: "bar" });
      const hit = svgEl("rect", { x, y: 0, width: bw, height: H - B, class: "hit" });
      const from = lo + i * w, to = from + w;
      hit.addEventListener("mousemove", (e) => { r.classList.add("on"); DM.showTip(e, `<b>${c}</b> at ${n0(from)} – ${n0(to)} CP`); });
      hit.addEventListener("mouseleave", () => { r.classList.remove("on"); DM.hideTip(); });
      svg.append(r, hit);
    });
    for (const [t, anchor, x] of [[n0(lo), "start", L], [n0(hi), "end", W - L]]) {
      const tx = svgEl("text", { x, y: H - 6, "text-anchor": anchor, class: "lbl" }); tx.textContent = t; svg.append(tx);
    }
    return panel("Combat power", [svg], el("span", { class: "pf-hint", text: `${v.length} strongest, by band` }));
  }

  // each Daevanion board: how many of the strongest have each node open (one hue, light to dark: magnitude)
  function heatmap(d, DM) {
    const { esc } = A();
    const icons = new Map([...d.skills, ...d.passives, ...d.stigmas].map((k) => [k.name, k.icon]));
    const nodeSkill = (eff, name) => ((/^(.+?) \+\d/.exec(eff || "") || [])[1]) || (name || "").replace(/^Skill Level Up - /, "");
    const tabs = el("div", { class: "mt-btabs", role: "tablist" }), host = el("div", { class: "mt-heat-wrap" });
    let cut = 50;
    const show = (g) => {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.b === g.name);
      const rows = Math.max(...g.nodes.map((n) => n[0])), cols = Math.max(...g.nodes.map((n) => n[1]));
      const grid = el("div", { class: "pf-dv mt-heat", style: `grid-template-columns:repeat(${cols},1fr)` }, g.nodes.map(([r, c, kind, grade, name, eff, share]) => {
        const sk = kind === "skill" ? nodeSkill(eff, name) : null;
        const n = el("span", { class: `pf-node ${kind} g-${(grade || "").toLowerCase()} mt-h${share >= cut ? " on" : ""}`, style: `grid-row:${r};grid-column:${c};--h:${share / 100}` },
          sk && icons.get(sk) ? [el("img", { src: icons.get(sk), alt: "", loading: "lazy", referrerpolicy: "no-referrer" })] : []);
        n.addEventListener("mousemove", (ev) => DM.showTip(ev, `<b>${esc(sk || name || (kind === "start" ? "Start" : "Node"))}</b>${eff ? `<br>${esc(eff)}` : ""}<br><b>${share}%</b> <span class="muted">have it open</span>`));
        n.addEventListener("mouseleave", () => DM.hideTip());
        return n;
      }));
      const by = new Map();  // skill nodes this common, by skill: how many such nodes, and the most taken
      for (const n of g.nodes) if (n[2] === "skill" && n[6] >= cut) { const k = nodeSkill(n[5], n[4]); const t = by.get(k) || { n: 0, top: 0 }; t.n++; t.top = Math.max(t.top, n[6]); by.set(k, t); }
      const taken = [...by].sort((x, y) => y[1].n - x[1].n || y[1].top - x[1].top);
      host.replaceChildren(el("div", { class: "mt-heat-grid" }, [grid, el("div", { class: "mt-heat-key" }, [
        el("span", { class: "muted pf-small", text: "Open by" }), el("span", { class: "mt-heat-scale" }), el("span", { class: "muted pf-small", text: "0% → 100%" })])]),
        el("div", { class: "mt-heat-side" }, [el("h4", { class: "pf-sub", text: `Skill nodes ${cut}%+ open` }),
          el("p", { class: "muted pf-small", text: "×: nodes of the skill this common · the most opened of them" }),
          taken.length ? el("div", {}, taken.map(([sk, t]) => el("div", { class: "mt-line-r" }, [
            el("span", { class: "nm" }, [icons.get(sk) ? el("img", { class: "mt-sk-ic xs", src: icons.get(sk), alt: "", referrerpolicy: "no-referrer" }) : null, sk,
              el("span", { class: "muted pf-small", text: ` ×${t.n}` })]), share(t.top)])))
            : el("p", { class: "muted pf-small", text: "None this common." }),
          el("p", { class: "muted pf-small", text: `From the ${g.read} whose board was read. Nodes at ${cut}% or more are outlined.` })]));
    };
    d.grids.forEach((g, i) => tabs.append(el("button", { class: "mt-btab" + (i ? "" : " on"), "data-b": g.name, role: "tab", onclick: () => show(g) }, [g.name])));
    const cutSel = el("select", { "aria-label": "Outline nodes open by at least", onchange: (e) => { cut = +e.target.value; show(d.grids.find((g) => g.name === tabs.querySelector(".on").dataset.b)); } },
      [25, 50, 75].map((v) => el("option", { value: String(v), text: `${v}%+`, selected: v === cut ? "" : null })));
    show(d.grids[0]);
    return panel("Daevanion paths", [tabs, host], el("span", { class: "pf-hint" }, [el("label", {}, ["Outline at ", cutSel]), " · ",
      el("a", { href: `#/daevanion/${d.cls}`, text: "Plan your own ›" })]));
  }

  function servers(d, names) {
    if (!(d.servers || []).length) return null;
    const total = d.servers.reduce((t, s) => t + s[1], 0);
    return panel("Where they play", d.servers.slice(0, 8).map(([sv, c]) => el("div", { class: "mt-line-r" }, [
      el("span", { class: "nm", text: names.get(sv) || `Server ${sv}` }), share((100 * c) / total)])), el("span", { class: "pf-hint", text: "share of the strongest" }));
  }

  function sets(d) {
    if (!(d.sets || []).length) return null;
    return panel("Arcana sets", d.sets.map((s) => el("div", { class: "mt-line-r" }, [
      el("span", { class: "nm" }, [el("b", { text: s.name }), el("span", { class: "muted pf-small", text: ` · ${Math.round(s.worn)} worn` })]), share(s.share)])),
      el("span", { class: "pf-hint", text: "share who wear any of it · median pieces" }));
  }

  function boards(d) {
    if (!(d.boards || []).length) return null;
    const most = Math.max(...d.boards.map((b) => b.most), 1);
    return panel("Daevanion", d.boards.map((b) => el("div", { class: "mt-line-r" }, [el("span", { class: "nm", text: b.name }),
      el("span", { class: "mt-share" }, [el("span", { class: "mt-bar" }, [el("i", { style: `width:${(100 * b.open) / most}%` })]),
        el("b", { class: "n", text: `${Math.round(b.open)}` })])])), el("span", { class: "pf-hint", text: "nodes open, median" }));
  }

  window.DMMeta = { viewMeta, teaser };
})();
