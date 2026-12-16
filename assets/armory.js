// A character's armory from NCSoft's own character page (the server's /v1/armory/<server>/<name>.json,
// armory.py): every item with its lines (main stats and their enchant extras, the random sub-stats,
// manastones, theostones), the lines added up, their stats, Daevanion boards, skills, stigmas, pet,
// wings and cosmetics. Point at an item for its tooltip; click one to pin it beside the gear.
(function () {
  "use strict";
  const GRADE = { Common: "#B3BDC8", Rare: "#6FCF7F", Legend: "#58A6FF", Unique: "#F3C64B", Special: "#04DDD9",
    Epic: "#FF8A3C", Mythic: "#FF5C7A" };
  const gradeColor = (g) => GRADE[g] || "#B3BDC8";
  const ARMOUR = [1, 2, 3, 4, 5, 6, 7, 8, 19];
  const JEWELS = [10, 11, 12, 13, 14, 15, 16, 17, 22, 23, 24];
  const SLOT = { 1: "Weapon", 2: "Off hand", 3: "Helm", 4: "Shoulders", 5: "Chest", 6: "Legs", 7: "Gloves", 8: "Boots",
    10: "Necklace", 11: "Earring", 12: "Earring", 13: "Ring", 14: "Ring", 15: "Bracelet", 16: "Bracelet", 17: "Belt",
    19: "Cloak", 22: "Amulet", 23: "Rune", 24: "Rune", 41: "Arcana", 42: "Arcana", 43: "Arcana", 44: "Arcana", 45: "Arcana" };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const ago = (t) => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : new Date(t * 1000).toLocaleDateString(); };
  const pic = (src, cls, grade) => src ? el("img", { class: cls, src, alt: "", loading: "lazy", referrerpolicy: "no-referrer",
    style: grade ? `--gc:${gradeColor(grade)}` : null }) : el("span", { class: cls + " none", style: grade ? `--gc:${gradeColor(grade)}` : null });
  const plus = (g) => `${g.enchant ? `+${g.enchant}` : ""}${g.exceed ? ` ★${g.exceed}` : ""}`;

  // an item's tooltip, as the game's: name, kind, main stats (+ enchant extra), lines, manastones, theostones
  function itemCard(g) {
    const sec = (title, rows) => rows.length ? el("div", { class: "ac-sec" }, [el("h5", { text: title }), ...rows]) : null;
    const row = (k, v, cls = "") => el("div", { class: "ac-ln " + cls }, [el("span", { text: k }), el("b", { text: v })]);
    return el("div", { class: "ac-card", style: `--gc:${gradeColor(g.grade)}` }, [
      el("div", { class: "ac-card-hd" }, [pic(g.icon, "ac-ic big", g.grade), el("div", {}, [
        el("div", { class: "ac-nm", text: `${g.name}${g.enchant ? ` +${g.enchant}` : ""}` }),
        el("div", { class: "muted", text: [g.grade, g.category || SLOT[g.slot], g.level ? `item level ${g.level}` : ""].filter(Boolean).join(" · ") }),
        pips(g)])]),
      sec("Stats", (g.main || []).map((m) => row(m.name, m.min ? `${m.min}–${m.value}` : m.value, "")).map((r, i) => {
        const m = g.main[i]; if (m.extra) r.append(el("span", { class: "ac-x", text: `+${m.extra}` })); return r; })),
      (() => {  // lines: stats and skills; once scored (gearCheck), each marked by where it stands on the class's list
        const all = [...(g.sub || []), ...(g.skills || [])], own = all.filter((x) => !x.added).length, added = all.length - own;
        const mark = (n) => { const m = g._score && g._score.marks.get(n); return m ? el("i", { class: `ac-mk ${m}`, title: MARK[m], text: m === "top" ? "★" : m === "listed" ? "☆" : "✕" }) : null; };
        return sec(`Lines${g.subCount ? ` · ${own} of ${g.subCount}` : ""}${added ? ` · ${added} added` : ""}${g._score ? ` · score ${g._score.score}` : ""}`, [
          ...(g.sub || []).map((x) => { const r = row(x.name, x.value, x.added ? "add" : ""); r.prepend(mark(x.name) || ""); return r; }),
          ...(g.skills || []).map((x) => el("div", { class: "ac-ln" + (x.added ? " add" : "") }, [mark(x.name) || "",
            el("span", { class: "ac-st sk" }, [pic(x.icon, "ac-ic sm"), x.name]), el("b", { text: `Lv ${x.level || 1}` })]))]);
      })(),
      sec(`Manastones${g.stoneSlots ? ` · ${(g.stones || []).length} of ${g.stoneSlots}` : ""}`, (g.stones || []).map((s) =>
        el("div", { class: "ac-ln", style: `--gc:${gradeColor(s.grade)}` }, [el("span", { class: "ac-st" }, [pic(s.icon, "ac-ic sm", s.grade), s.name]), el("b", { text: s.value })]))),
      sec("Theostone", (g.godstones || []).map((s) => el("div", { class: "ac-god", style: `--gc:${gradeColor(s.grade)}` }, [
        el("div", { class: "ac-st" }, [pic(s.icon, "ac-ic sm", s.grade), el("b", { text: s.name })]), el("p", { text: s.desc })]))),
      g.set ? sec(`Set · ${g.set.name} · ${g.set.worn} worn`, g.set.bonuses.map((b) => el("div", { class: "ac-bonus" + (g.set.worn >= b.at ? " on" : "") }, [
        el("b", { text: `${b.at}` }), el("span", { text: b.text.join(" · ") })]))) : null,
      g.soulBind && +g.soulBind < 100 ? el("div", { class: "ac-bind", title: `Soul binding ${g.soulBind}%` }, [el("span", { class: "muted", text: "Soul binding" }),
        el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${+g.soulBind}%` })]), el("b", { text: `${g.soulBind}%` })]) : null,
      (g.sources || []).length ? el("p", { class: "ac-foot muted", text: `From ${g.sources.join(", ")}` }) : null,
    ]);
  }

  // enchant (gold) and surpass (blue) progress, a pip each
  function pips(g) {
    const max = g.maxEnchant || 0, xmax = g.maxExceed || 0;
    if (!max && !xmax) return null;
    const row = (n, of, cls) => Array.from({ length: of }, (_, i) => el("i", { class: cls + (i < n ? " on" : "") }));
    return el("div", { class: "ac-pips", title: `Enchanted ${g.enchant || 0} of ${max}${xmax ? ` · surpassed ${g.exceed || 0} of ${xmax}` : ""}` },
      [...row(g.enchant || 0, max, "pe"), ...(xmax ? [el("span", { class: "ac-pgap" }), ...row(g.exceed || 0, xmax, "px")] : [])]);
  }

  const MARK = { top: "On the class's list, high enough for this piece", listed: "On the class's list, lower down", off: "Not on the class's list for this slot" };

  function itemRow(g, pick, DM) {
    const lines = [...(g.sub || []).map((s) => `${s.name} ${s.value}`), ...(g.skills || []).map((s) => `${s.name} Lv${s.level || 1}`)].join(" · ");
    const b = el("button", { class: "ac-it", style: `--gc:${gradeColor(g.grade)}`, "aria-label": `${g.name}, ${SLOT[g.slot] || g.slotName}`,
      onclick: () => pick(g) }, [
      pic(g.icon, "ac-ic", g.grade),
      el("span", { class: "ac-tx" }, [
        el("span", { class: "ac-sl", text: SLOT[g.slot] || g.slotName }),
        el("span", { class: "ac-nm" }, [g.name, el("span", { class: "ac-pl", text: plus(g) }), el("span", { class: "ac-score" })]),
        lines ? el("span", { class: "ac-sub", text: lines }) : null]),
    ]);
    b.addEventListener("mousemove", (ev) => DM.showTip(ev, itemCard(g).outerHTML));
    b.addEventListener("mouseleave", () => DM.hideTip());
    return b;
  }

  // every line and manastone, added up by name (percent and flat apart)
  function totals(gear) {
    const by = new Map();
    for (const g of gear) for (const s of [...(g.sub || []), ...(g.stones || [])]) {
      const v = String(s.value || "").replace("+", ""), pct = v.endsWith("%"), n = parseFloat(v);
      if (!isFinite(n)) continue;
      const k = s.name + (pct ? " %" : "");
      const t = by.get(k) || { name: s.name, pct, n: 0, from: 0 };
      t.n += n; t.from++; by.set(k, t);
    }
    return [...by.values()].sort((a, b) => b.from - a.from || a.name.localeCompare(b.name));
  }

  // what changed between lookups: newest first; each change its CP and item level, and every item that changed
  function historyPart(a) {
    const h = a.history || [];
    if (!h.length) return null;
    const when = (t) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    const delta = (was, now, f = num) => was != null && was !== now
      ? el("span", { class: now > was ? "ac-up" : "ac-down", text: `${now > was ? "+" : "−"}${f(Math.abs(now - was))}` }) : null;
    const KIND = { new: "Swapped", gone: "Took off", enchant: "Enchanted", lines: "New lines", stones: "Manastones" };
    const what = (i) => {
      if (i.kind === "new") return i.was ? `${i.was} → ${i.name}` : i.name;
      if (i.kind === "enchant") return `${i.name} · ${plus({ enchant: i.was[0], exceed: i.was[1] }) || "+0"} → ${plus({ enchant: i.now[0], exceed: i.now[1] })}`;
      if (i.kind === "lines" || i.kind === "stones") return [`${i.name} `, ...i.gone.map((x) => el("s", { class: "ac-was", title: "Gone", text: x })),
        ...i.came.map((x) => el("span", { class: "ac-came", title: "New", text: x }))];
      return i.name;
    };
    const rows = h.map((e) => el("div", { class: "ac-ch" }, [
      el("div", { class: "ac-ch-hd" }, [el("b", { text: when(e.at) }),
        e.first ? el("span", { class: "muted", text: "first looked up" }) : null,
        el("span", { class: "muted" }, [`${num(e.power)} CP `, e.was ? delta(e.was.power, e.power) : null]),
        e.ilvl ? el("span", { class: "muted" }, [`item level ${num(e.ilvl)} `, e.was ? delta(e.was.ilvl, e.ilvl) : null]) : null]),
      e.first ? null : e.items.length ? el("div", { class: "ac-ch-items" }, e.items.map((i) => el("div", { class: "ac-ch-it", style: `--gc:${gradeColor(i.grade)}` }, [
        pic(i.icon, "ac-ic sm", i.grade), el("span", { class: "ac-sl", text: `${KIND[i.kind] || ""} · ${SLOT[i.slot] || ""}` }), el("span", { class: "ac-ch-tx" }, what(i))])))
        : el("div", { class: "muted ac-ch-none", text: "No gear changed: combat power from elsewhere (skills, boards, titles)." }),
    ]));
    const only = h.length === 1;
    return el("div", { class: "ac-hist" }, [el("h4", { text: "Gear changes" }),
      ...rows, only ? el("p", { class: "muted note", text: "Changes show here as the character is looked up again (at most every half hour)." }) : null]);
  }

  // their lines against the best of their class (the server's /v1/builds/lines/<Class>.json): each line most of the best
  // carry, its median total among them, and theirs; a line most of them carry that this character lacks stands out
  // the line score: each piece's lines against what the best of the class carry on that kind of slot (the server's
  // "lists", most carried first). A line within the first N on the list (N: how many lines the piece holds) counts 1,
  // lower on the list 0.75, off it 0; a piece scores the sum over its capacity, out of 100; the character, the mean.
  const KIND = { 1: "Weapon", 2: "Off hand", 3: "Helm", 4: "Shoulders", 5: "Chest", 6: "Legs", 7: "Gloves", 8: "Boots", 19: "Cloak",
    10: "Necklace", 11: "Earring", 12: "Earring", 13: "Ring", 14: "Ring", 15: "Bracelet", 16: "Bracelet", 17: "Belt", 22: "Amulet", 23: "Rune", 24: "Rune",
    41: "Chalice", 42: "Parchment", 43: "Compass", 44: "Bell", 45: "Mirror" };
  const BANDS = [[75, "Excellent"], [55, "Good"], [35, "Fair"], [0, "Weak"]];
  const bandOf = (n) => BANDS.find(([min]) => n >= min)[1];
  function scoreGear(gear, lists) {
    const out = [];
    for (const g of gear) {
      const list = (lists[KIND[g.slot]] || {}).lines, names = [...(g.sub || []), ...(g.skills || [])].map((x) => x.name);
      if (!list || !list.length || !names.length) continue;
      const cap = Math.max(g.subCount || 0, names.length), rank = new Map(list.map((l, i) => [l.name, i + 1])), marks = new Map();
      let sum = 0;
      for (const n of names) {
        const r = rank.get(n), m = r == null ? "off" : r <= cap ? "top" : "listed";
        marks.set(n, m); sum += m === "top" ? 1 : m === "listed" ? 0.75 : 0;
      }
      const wanted = list.slice(0, cap).filter((l) => !names.includes(l.name));
      g._score = { score: Math.round((100 * sum) / cap), marks, wanted, cap };
      out.push(g);
    }
    return out;
  }

  const who = (a, best) => best.source === "meta" ? `the ${best.players} strongest Global ${a.class}s` : `the best ${a.class}s (${best.players} looked up)`;
  function scorePart(a, scored, best) {
    const overall = Math.round(scored.reduce((t, g) => t + g._score.score, 0) / scored.length), band = bandOf(overall);
    const weakest = scored.slice().sort((x, y) => x._score.score - y._score.score);
    return el("div", { class: "ls" }, [
      el("h4", { text: `Line score · against ${who(a, best)}` }),
      el("div", { class: "ls-top" }, [
        el("div", { class: `ls-big ls-${band.toLowerCase()}` }, [el("b", { text: String(overall) }), el("span", { text: band })]),
        el("div", { class: "ls-scale" }, [el("div", { class: "ls-bar" }, [el("i", { style: `left:${Math.min(100, overall)}%` })]),
          el("div", { class: "ls-bands" }, BANDS.slice().reverse().map(([min, b]) => el("span", { class: b === band ? "on" : "", text: `${b} ${min}+` })))])]),
      el("div", { class: "ls-list" }, weakest.map((g) => el("button", { class: "ls-row", style: `--gc:${gradeColor(g.grade)}`, onclick: () => g._pick && g._pick(g) }, [
        pic(g.icon, "ac-ic sm", g.grade),
        el("span", { class: "ls-nm" }, [el("span", { class: "ac-sl", text: SLOT[g.slot] }), el("span", { text: g.name })]),
        el("span", { class: "ls-marks" }, [...g._score.marks].map(([n, m]) => el("span", { class: `ls-mk ${m}`, title: `${n}: ${MARK[m]}`, text: n }))),
        el("span", { class: "ls-want muted", text: g._score.wanted.length ? `wanted: ${g._score.wanted.slice(0, 3).map((l) => l.name).join(", ")}` : "" }),
        el("b", { class: `ls-n ls-${bandOf(g._score.score).toLowerCase()}`, text: String(g._score.score) })]))),
      el("p", { class: "muted note", text: `Each piece's lines (stats and skills) against the lines the best ${a.class}s carry on that kind of slot, most carried first: `
        + "★ within the first as many as the piece holds counts in full, ☆ lower on the list three quarters, ✕ off the list nothing. "
        + "A piece scores out of 100; the character, the mean. Wanted: the top of the list this piece lacks. How high a line rolled doesn't count." })]);
  }

  // each line's total over their gear against the median total among the best of the class
  function checkPart(a, best) {
    const mine = new Map();
    for (const g of a.gear) if (g.slot < 41) for (const x of g.sub || []) {
      const v = String(x.value || "").replace("+", ""), pct = v.endsWith("%"), n = parseFloat(v);
      if (isFinite(n)) mine.set(x.name + "|" + pct, (mine.get(x.name + "|" + pct) || 0) + n);
    }
    const fmt = (r, v) => r.pct ? `${+v.toFixed(1)}%` : num(v);
    const rows = best.lines.slice(0, 12).map((r) => {
      const v = mine.get(r.name + "|" + r.pct) || 0, ratio = r.value ? v / r.value : 0, common = r.have / best.players >= 0.6;
      const tone = !v ? (common ? "miss" : "none") : ratio >= 0.995 ? "good" : ratio >= 0.6 ? "near" : "low";
      return el("div", { class: `gc-row gc-${tone}`, title: `${r.have} of the ${best.players} best ${a.class}s carry it; their median ${fmt(r, r.value)}; yours ${v ? fmt(r, v) : "none"}` }, [
        el("span", { class: "gc-nm", text: r.name }),
        el("span", { class: "muted gc-have", text: `${Math.round((100 * r.have) / best.players)}%` }),
        el("span", { class: "gc-bar" }, [el("i", { style: `width:${Math.min(100, ratio * 66.7)}%` }), el("b", { class: "gc-med", title: "Their median" })]),
        el("span", { class: "gc-v", text: v ? fmt(r, v) : (common ? "missing" : "—") }),
        el("span", { class: "muted gc-of", text: `of ${fmt(r, r.value)}` })]);
    });
    return el("div", { class: "gc-wrap" }, [el("h4", { text: `Gear check · against ${who(a, best)}` }),
      el("div", { class: "gc" }, [0, 1].map(() => el("div", { class: "gc-row gc-head" }, [el("span", { text: "Line" }), el("span", { class: "gc-have", text: "Carry" }),
        el("span", { text: "vs median" }), el("span", { class: "gc-v", text: "Theirs" }), el("span", { class: "gc-of", text: "Median" })])).concat(rows)),
      el("p", { class: "muted note", text: `Each line's total over their gear (arcana aside), against the median total among the best ${a.class}s on every boss `
        + "who carry it (the tick); the share is how many of them carry it. A line most of them carry that this character lacks reads missing." })]);
  }

  async function gearCheck(a, host) {
    if (!/^[A-Z][a-z]+$/.test(a.class || "")) return [];
    const best = await apiJSON(`v1/builds/lines/${a.class}.json`).catch(() => null);
    if (!best || !(best.lines || []).length) return [];
    const scored = best.lists ? scoreGear(a.gear, best.lists) : [];
    for (const g of scored) {
      const b = host.closest(".ac") && host.closest(".ac").querySelector(`[data-slot="${g.slot}"] .ac-score`);
      if (b) { b.textContent = String(g._score.score); b.className = `ac-score ls-${bandOf(g._score.score).toLowerCase()}`; b.title = `Line score ${g._score.score}`; }
    }
    host.replaceChildren(scored.length ? scorePart(a, scored, best) : "", checkPart(a, best));
    return scored;
  }

  // arcana: each card's main stat, skill lines (with the empty ones it could hold) and set; then the sets worn
  function arcPart(arcana, pick, DM) {
    const sets = new Map();
    for (const g of arcana) if (g.set && !sets.has(g.set.name)) sets.set(g.set.name, g.set);
    const card = (g) => {
      const skills = g.skills || [], empty = Math.max(0, (g.skillMax || 0) - skills.length);
      const b = el("button", { class: "arc", style: `--gc:${gradeColor(g.grade)}`, "data-slot": g.slot, onclick: () => pick(g) }, [
        el("div", { class: "arc-hd" }, [pic(g.icon, "ac-ic", g.grade), el("div", {}, [
          el("div", { class: "ac-nm" }, [g.name, el("span", { class: "ac-pl", text: plus(g) }), el("span", { class: "ac-score" })]),
          el("div", { class: "muted arc-cat", text: [g.category, g.grade].filter(Boolean).join(" · ") })])]),
        ...(g.main || []).map((m) => el("div", { class: "arc-main" }, [el("span", { text: m.name }), el("b", { text: m.value }), m.extra ? el("span", { class: "ac-x", text: `+${m.extra}` }) : null])),
        el("div", { class: "arc-sk" }, [...skills.map((x) => el("div", { class: "arc-ln" + (x.added ? " add" : "") }, [pic(x.icon, "ac-ic sm"), el("span", { text: x.name }), el("b", { text: `Lv ${x.level || 1}` })])),
          ...Array.from({ length: empty }, () => el("div", { class: "arc-ln none" }, [el("i", { class: "arc-dot" }), el("span", { class: "muted", text: "Empty line" })]))]),
        g.set ? el("div", { class: "arc-set muted", text: g.set.name }) : null]);
      b.addEventListener("mousemove", (ev) => DM.showTip(ev, itemCard(g).outerHTML));
      b.addEventListener("mouseleave", () => DM.hideTip());
      return b;
    };
    return el("div", { class: "ac-arc" }, [el("h4", { text: "Arcana" }), el("div", { class: "arc-row" }, arcana.map(card)),
      sets.size ? el("div", { class: "arc-sets" }, [...sets.values()].map((st) => el("div", { class: "arc-setc" }, [
        el("div", { class: "arc-setn" }, [el("b", { text: st.name }), el("span", { class: "muted", text: `${st.worn} of ${st.pieces.length || st.worn} worn` })]),
        ...st.bonuses.map((b) => el("div", { class: "ac-bonus" + (st.worn >= b.at ? " on" : "") }, [el("b", { text: `${b.at}` }), el("span", { text: b.text.join(" · ") })]))]))) : null]);
  }

  // what to do next: lines to reroll (once scored), enchants and surpasses short of the most, empty manastone slots,
  // soul binding, Daevanion boards left open
  function upgradesPart(a, scored) {
    const gear = a.gear.filter((g) => g.name);
    const go = (g) => () => g._pick && g._pick(g);
    const item = (g, what, how, tone = "") => el("button", { class: "up-row " + tone, style: `--gc:${gradeColor(g.grade)}`, onclick: go(g) }, [
      pic(g.icon, "ac-ic sm", g.grade), el("span", { class: "up-nm" }, [el("span", { class: "ac-sl", text: SLOT[g.slot] || g.slotName }), el("span", { text: g.name })]),
      el("span", { class: "up-what", text: what }), el("b", { class: "up-how", text: how })]);
    const groups = [];
    const reroll = scored.filter((g) => g._score.score < 75).sort((x, y) => x._score.score - y._score.score);
    if (reroll.length) groups.push(["Reroll lines", "Pieces under 75 on the line score, weakest first, with the best of the class's lines they lack",
      reroll.map((g) => item(g, g._score.wanted.length ? `want ${g._score.wanted.slice(0, 2).map((l) => l.name).join(", ")}` : "lines off the list",
        `${g._score.score}`, `ls-${bandOf(g._score.score).toLowerCase()}`))]);
    const ench = gear.filter((g) => g.maxEnchant && (g.enchant || 0) < g.maxEnchant).sort((x, y) => (x.enchant || 0) - (y.enchant || 0));
    if (ench.length) groups.push(["Enchant", "Short of their most, lowest first", ench.map((g) => item(g, `+${g.enchant || 0} of +${g.maxEnchant}`, `+${g.maxEnchant - (g.enchant || 0)}`))]);
    const surp = gear.filter((g) => g.maxExceed && (g.enchant || 0) >= (g.maxEnchant || 0) && (g.exceed || 0) < g.maxExceed);
    if (surp.length) groups.push(["Surpass", "Fully enchanted, with surpass left", surp.map((g) => item(g, `★${g.exceed || 0} of ${g.maxExceed}`, `★+${g.maxExceed - (g.exceed || 0)}`))]);
    const stones = gear.filter((g) => g.stoneSlots && (g.stones || []).length < g.stoneSlots);
    if (stones.length) groups.push(["Manastones", "Empty slots", stones.map((g) => item(g, `${(g.stones || []).length} of ${g.stoneSlots} socketed`, `${g.stoneSlots - (g.stones || []).length} empty`))]);
    const bind = gear.filter((g) => g.soulBind && +g.soulBind < 100);
    if (bind.length) groups.push(["Soul binding", "Not fully bound", bind.map((g) => item(g, `${g.soulBind}% bound`, `${+(100 - +g.soulBind).toFixed(1)}% left`))]);
    const boards = (a.boards || []).filter((b) => b.total && b.open < b.total).sort((x, y) => x.percent - y.percent);
    if (boards.length) groups.push(["Daevanion", "Boards with nodes left, least open first", boards.map((b) => el("div", { class: "up-row" }, [
      pic(b.icon, "ac-ic sm"), el("span", { class: "up-nm" }, [el("span", { class: "ac-sl", text: "Board" }), el("span", { text: b.name })]),
      el("span", { class: "up-what" }, [el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.min(100, b.percent)}%` })])]),
      el("b", { class: "up-how", text: `${b.total - b.open} left` })]))]);
    if (!groups.length) return el("p", { class: "muted", text: "Nothing left to do that NCSoft's page shows: every piece at its most." });
    const SHOWN = 6;
    return el("div", { class: "up-groups" }, groups.map(([t, sub, rows]) => {
      rows.forEach((r, i) => { if (i >= SHOWN) r.hidden = true; });
      const more = rows.length > SHOWN ? el("button", { class: "linkish ac-more", text: `All ${rows.length} ›`, onclick: () => { rows.forEach((r) => { r.hidden = false; }); more.remove(); } }) : null;
      return el("div", { class: "up-g" }, [el("h4", {}, [t, el("span", { class: "muted up-c", text: ` · ${rows.length}` })]), el("p", { class: "muted up-sub", text: sub }), ...rows, more]);
    }));
  }

  // the Daevanion boards: each a grid of its nodes, open ones lit, and what the open ones give; all boards added up
  function daevPart(a, DM) {
    const boards = (a.boards || []).filter((b) => (b.nodes || []).length);
    const add = (list, into) => { for (const t of list) { const m = /^(.+?) \+([\d.]+)(%?)$/.exec(t); if (!m) continue;
      const k = m[1] + "|" + m[3]; into.set(k, (into.get(k) || 0) + +m[2]); } };
    const total = new Map(), skills = new Map();
    for (const b of a.boards || []) { add(b.stats || [], total); add(b.skills || [], skills); }
    const listOf = (m) => [...m].sort((x, y) => y[1] - x[1]).map(([k, v]) => { const [n, pct] = k.split("|"); return el("div", { class: "ac-ln" }, [el("span", { text: n }), el("b", { text: `+${+v.toFixed(2)}${pct}` })]); });
    const view = el("div", { class: "dv-view" });
    const show = (b) => {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.id === String(b.id));
      const rows = Math.max(...b.nodes.map((n) => n[0])), cols = Math.max(...b.nodes.map((n) => n[1]));
      const grid = el("div", { class: "dv-grid", style: `grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},auto)` },
        b.nodes.map(([r, c, kind, grade, open, name, eff]) => {
          const n = el("i", { class: `dv-n ${kind} g-${(grade || "").toLowerCase()}${open ? " on" : ""}`, style: `grid-row:${r};grid-column:${c}`,
            "aria-label": `${name || kind}${eff ? ": " + eff : ""}${open ? " (open)" : ""}` });
          n.addEventListener("mousemove", (ev) => DM.showTip(ev, `<b>${esc(name || (kind === "start" ? "Start" : kind))}</b>${eff ? `<br>${esc(eff)}` : ""}<br><span class="muted">${open ? "Open" : "Not open"}${grade && grade !== "None" ? " · " + esc(grade) : ""}</span>`));
          n.addEventListener("mouseleave", () => DM.hideTip());
          return n;
        }));
      view.replaceChildren(el("div", { class: "dv-board" }, [grid, el("div", { class: "dv-side" }, [
        el("div", { class: "dv-pct" }, [el("b", { text: `${b.open} / ${b.total}` }), el("span", { class: "muted", text: ` nodes open · ${b.percent}%` })]),
        (b.skills || []).length ? el("div", {}, [el("h5", { text: "Skills" }), el("div", { class: "dv-list" }, b.skills.map((t) => el("span", { class: "dv-chip sk", text: t })))]) : null,
        (b.stats || []).length ? el("div", {}, [el("h5", { text: "Stats" }), el("div", { class: "dv-list" }, b.stats.map((t) => el("span", { class: "dv-chip", text: t })))]) : null,
        el("div", { class: "dv-key muted" }, [el("i", { class: "dv-n stat on" }), " stat ", el("i", { class: "dv-n skill g-legend on" }), " skill ", el("i", { class: "dv-n stat" }), " not open"])])]));
    };
    const tabs = el("div", { class: "dv-tabs" }, boards.map((b) => el("button", { class: "dv-tab", "data-id": b.id, onclick: () => show(b) }, [
      pic(b.icon, "ac-ic sm"), el("span", { text: b.name }), el("span", { class: "muted", text: `${b.percent}%` })])));
    const sums = (a.boards || []).map((b) => el("div", { class: "ac-board" }, [pic(b.icon, "ac-ic sm"), el("span", { text: b.name }),
      el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.min(100, b.percent)}%` })]), el("span", { class: "muted", text: `${b.open}/${b.total}` })]));
    if (boards.length) show(boards[0]);
    return el("div", { class: "dv" }, [
      boards.length ? tabs : null, boards.length ? view : null,
      el("div", { class: "ac-low" }, [el("div", {}, [el("h4", { text: "Boards" }), ...sums]),
        total.size ? el("div", {}, [el("h4", { text: "Stats from every board" }), el("div", { class: "ac-sum" }, listOf(total))]) : null,
        skills.size ? el("div", {}, [el("h4", { text: "Skill levels from every board" }), el("div", { class: "ac-sum" }, listOf(skills))]) : null])]);
  }

  async function panel(server, name, DM) {
    let a;
    try { a = await apiJSON(`v1/armory/${server}/${encodeURIComponent(name)}.json`); } catch (e) { return null; }
    if (!a || !(a.gear || []).length) return null;
    const by = new Map(a.gear.map((g) => [g.slot, g]));
    const detail = el("div", { class: "ac-detail" });
    const pick = (g, user = true) => { detail.replaceChildren(itemCard(g)); if (user && innerWidth <= 1100) detail.scrollIntoView({ block: "nearest", behavior: "smooth" }); for (const x of gearBox.parentNode ? gearBox.parentNode.querySelectorAll(".ac-it, .arc") : []) x.classList.toggle("on", x.dataset.slot === String(g.slot)); };
    const col = (slots) => el("div", { class: "ac-col" }, slots.filter((s) => by.has(s)).map((s) => { const r = itemRow(by.get(s), pick, DM); r.dataset.slot = s; return r; }));
    const arcana = a.gear.filter((g) => g.slot >= 41);
    const gearBox = el("div", { class: "ac-gear" }, [col(ARMOUR), col(JEWELS), detail]);
    const ilvl = (a.stats || []).find((s) => s.type === "ItemLevel");
    const facts = [["Item level", ilvl ? num(ilvl.value) : null], ["Combat power", a.power ? num(a.power) : null], ["Level", a.level || null],
      ["Class", a.class], ["Server", a.serverName], ["Titles", a.titles && a.titles.total ? `${a.titles.owned} / ${a.titles.total}` : null]].filter(([, v]) => v);
    const sum = totals(a.gear);
    const prim = (a.stats || []).filter((s) => s.type !== "ItemLevel");
    const chip = (s) => el("span", { class: "ac-sk" + (s.equipped ? "" : " off"), title: `${s.name}${s.level ? ` · level ${s.level}` : ""}${s.equipped ? "" : " · not slotted"}` },
      [pic(s.icon, "ac-ic sm"), el("span", { text: s.name }), s.level ? el("b", { text: String(s.level) }) : null]);
    const small = (k, x) => x ? el("div", { class: "ac-small", style: x.grade ? `--gc:${gradeColor(x.grade)}` : null }, [pic(x.icon, "ac-ic", x.grade),
      el("span", {}, [el("span", { class: "ac-sl", text: k }), el("span", { class: "ac-nm", text: `${x.name}${x.level ? ` · level ${x.level}` : ""}${x.enchant ? ` +${x.enchant}` : ""}` })])]) : null;

    const check = el("div", { class: "ac-check" }), upgrades = el("div", { class: "ac-upg" });
    const lines = sum.length ? (() => {
      const SHOWN = 14, rows = sum.map((t, i) => el("div", { class: "ac-ln", hidden: i >= SHOWN ? "" : null }, [el("span", { text: t.name }),
        el("b", { text: t.pct ? `${+t.n.toFixed(1)}%` : num(t.n) }), el("span", { class: "muted", title: `On ${t.from} item${t.from === 1 ? "" : "s"}`, text: `×${t.from}` })]));
      const more = sum.length > SHOWN ? el("button", { class: "linkish ac-more", text: `All ${sum.length} ›`, onclick: () => {
        rows.forEach((r) => r.removeAttribute("hidden")); more.remove(); } }) : null;
      return el("div", {}, [el("h4", { text: "Lines, added up", title: "Every item's random lines and manastones, summed by stat; the most common first" }),
        el("div", { class: "ac-sum" }, rows), more]);
    })() : null;
    const statsPart = prim.length ? el("div", {}, [el("h4", { text: "Stats" }), el("div", { class: "ac-stats" }, prim.map((s) => el("div", { class: "ac-stat" }, [
      el("div", { class: "ac-ln" }, [el("span", { text: s.name }), el("b", { text: num(s.value) })]),
      (s.lines || []).length ? el("div", { class: "muted ac-2nd", text: s.lines.join(" · ") }) : null])))]) : null;
    const skillsPart = (a.skills || []).length || (a.stigmas || []).length ? el("div", { class: "ac-skills" }, [
      (a.skills || []).length ? el("div", {}, [el("h4", { text: "Skills" }), el("div", { class: "ac-sks" }, a.skills.map(chip))]) : null,
      (a.stigmas || []).length ? el("div", {}, [el("h4", { text: "Stigmas" }), el("div", { class: "ac-sks" }, a.stigmas.map(chip))]) : null]) : null;
    const cosPart = a.pet || a.wing || (a.skins || []).length ? el("div", { class: "ac-cos" }, [el("div", { class: "ac-cos-row" }, [
      small("Pet", a.pet), small("Wings", a.wing), small("Wing look", a.wingSkin),
      ...(a.skins || []).map((s) => small(s.slot.replace(/([a-z])([A-Z])/g, "$1 $2"), s))])]) : null;
    const hist = historyPart(a);
    const TABS = [
      ["gear", "Gear", [gearBox, arcana.length ? arcPart(arcana, pick, DM) : null]],
      ["up", "Upgrades", [upgrades, check]],
      ["daev", "Daevanion", (a.boards || []).length ? [daevPart(a, DM)] : null],
      ["stats", "Stats", lines || statsPart ? [el("div", { class: "ac-low" }, [lines, statsPart])] : null],
      ["skills", "Skills", skillsPart ? [skillsPart] : null],
      ["cos", "Cosmetics", cosPart ? [cosPart] : null],
      ["hist", "History", hist ? [hist] : null]].filter((t) => t[2]);
    const panes = new Map(TABS.map(([id, , kids]) => [id, el("div", { class: "ac-pane", "data-tab": id }, kids)]));
    const tabBar = el("div", { class: "ac-tabs", role: "tablist" }, TABS.map(([id, label]) => el("button", { class: "ac-tab", role: "tab", "data-tab": id,
      onclick: () => show(id) }, [el("span", { text: label }), el("span", { class: "ac-tc" })])));
    const show = (id) => {
      for (const t of tabBar.children) { const on = t.dataset.tab === id; t.classList.toggle("on", on); t.setAttribute("aria-selected", on); }
      for (const [k, p] of panes) p.hidden = k !== id;
    };
    const box = el("div", { class: "panel ac", style: "margin-bottom:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Armory" }),
        el("span", { class: "sub", text: `from NCSoft's character page · ${ago(a.fetched)}` })]),
      el("div", { class: "bd" }, [
        el("div", { class: "ar-stats" }, facts.map(([k, v]) => el("span", {}, [el("span", { class: "muted", text: k }), el("b", { text: String(v) })]))),
        tabBar, ...panes.values(),
      ]),
    ]);
    show("gear");
    pick(by.get(1) || a.gear[0], false);
    for (const g of a.gear) g._pick = (x) => { show("gear"); pick(x); box.scrollIntoView({ block: "start", behavior: "smooth" }); };
    gearCheck(a, check).then((scored) => {
      upgrades.replaceChildren(el("h4", { text: "Next upgrades" }), upgradesPart(a, scored || []));
      const badge = tabBar.querySelector('[data-tab="up"] .ac-tc');
      if (badge && scored && scored.length) { const o = Math.round(scored.reduce((t, g) => t + g._score.score, 0) / scored.length); badge.textContent = String(o); badge.className = `ac-tc ls-${bandOf(o).toLowerCase()}`; }
      const on = box.querySelector(".ac-it.on, .arc.on"); if (on) pick(by.get(+on.dataset.slot), false);
    });
    return box;
  }

  // #/gear[/<Class>]: the gear leaderboard (the server's /v1/armory/top.json): looked-up characters by item level
  async function viewGear(view, clsArg, DM) {
    view.append(el("h1", { text: "Gear" }),
      el("p", { class: "lead", text: "The best-geared characters by item level, from NCSoft's character pages: every character in the public "
        + "logs someone has looked up, and the top players of every build. Open one for their armory." }));
    const [d] = await Promise.all([apiJSON("v1/armory/top.json").catch(() => null), loadServers()]);
    if (!d || !(d.all || []).length) { view.append(el("p", { class: "muted", text: "Nobody looked up yet, or this site isn't connected to a DisMeter server." })); return; }
    const classes = Object.keys(d.classes || {}).sort();
    let cls = classes.includes(clsArg) ? clsArg : "", shown = 50;
    const body = el("div", { class: "bd" });
    const tabs = el("div", { class: "tabs" }, ["", ...classes].map((c) => el("button", { class: "tab", "data-c": c,
      onclick: () => { cls = c; shown = 50; history.replaceState(null, "", c ? `#/gear/${c}` : "#/gear"); draw(); } },
      c ? [classIcon(c), el("span", { text: c })] : [el("span", { text: "Every class" })])));
    const draw = () => {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      const region = regionPref.get(), rows = (cls ? d.classes[cls] || [] : d.all).filter((r) => inRegion(r.server, region));
      const topI = rows.length ? rows[0].ilvl : 1, low = rows.length ? Math.min(...rows.map((r) => r.ilvl)) * 0.98 : 0;
      body.replaceChildren(el("div", { class: "gt" }, [
        el("div", { class: "gt-row gt-head" }, [el("span"), el("span", { text: "Character" }), el("span", { class: "n", text: "Item level" }), el("span", { class: "gt-bar" }),
          el("span", { class: "n", text: "Combat power" }), el("span", { class: "n gt-when", text: "Looked up" })]),
        ...(rows.length ? [] : [el("p", { class: "muted", style: "padding:10px 0", text: "Nobody on these servers looked up yet." })]),
        ...rows.slice(0, shown).map((r, i) => el("a", { class: "gt-row", href: DMLog.charHref(r.server, r.name), style: ccStyle(r.class) || null }, [
          el("span", { class: "r", text: String(i + 1) }),
          el("span", { class: "gt-who" }, [r.class ? classIcon(r.class, "gt-ic") : null, el("span", { class: "nm", text: r.name }),
            el("span", { class: "muted", text: `${r.class ? r.class + " · " : ""}${srvLabel(r.server)}` })]),
          el("span", { class: "n b", text: num(r.ilvl) }),
          el("span", { class: "lb-track gt-bar" }, [el("span", { class: "lb-fill", style: `width:${Math.max(3, ((r.ilvl - low) / (topI - low || 1)) * 100)}%` })]),
          el("span", { class: "n", text: r.power ? num(r.power) : "—" }),
          el("span", { class: "n muted gt-when", text: ago(r.at) })])),
        rows.length > shown ? el("button", { class: "ac-more", text: `Show ${Math.min(50, rows.length - shown)} more ›`, onclick: () => { shown += 50; draw(); } }) : null]),
        el("p", { class: "note", text: `${num(d.characters)} characters looked up in all. Only characters in the public logs, and names their players `
          + "haven't hidden; each as of their latest lookup." }));
    };
    view.append(el("section", { class: "panel" }, [el("div", { class: "bd tabs-bd gt-tabs" }, [tabs, regionSelect(() => { shown = 50; draw(); })]), body]));
    draw();
  }

  window.DMArmory = { panel, gradeColor, SLOT, viewGear,
    _: { itemCard, pips, pic, plus, num, ago, esc, gradeColor, SLOT, KIND, BANDS, bandOf, scoreGear, MARK, totals, upgradesPart, who, checkPart } };
})();
