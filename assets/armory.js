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
        g.exceed || g.maxExceed ? el("div", { class: "ac-stars", text: "★".repeat(g.exceed || 0) + "☆".repeat(Math.max(0, (g.maxExceed || 0) - (g.exceed || 0))),
          title: `Surpassed ${g.exceed || 0} of ${g.maxExceed || 0}` }) : null])]),
      sec("Stats", (g.main || []).map((m) => row(m.name, m.min ? `${m.min}–${m.value}` : m.value, "")).map((r, i) => {
        const m = g.main[i]; if (m.extra) r.append(el("span", { class: "ac-x", text: `+${m.extra}` })); return r; })),
      sec(`Lines${g.subCount ? ` · ${(g.sub || []).filter((x) => !x.added).length} of ${g.subCount}` : ""}${(g.sub || []).some((x) => x.added) ? ` · ${(g.sub || []).filter((x) => x.added).length} added` : ""}`, (g.sub || []).map((s) => row(s.name, s.value, s.added ? "add" : ""))),
      sec(`Manastones${g.stoneSlots ? ` · ${(g.stones || []).length} of ${g.stoneSlots}` : ""}`, (g.stones || []).map((s) =>
        el("div", { class: "ac-ln", style: `--gc:${gradeColor(s.grade)}` }, [el("span", { class: "ac-st" }, [pic(s.icon, "ac-ic sm", s.grade), s.name]), el("b", { text: s.value })]))),
      sec("Theostone", (g.godstones || []).map((s) => el("div", { class: "ac-god", style: `--gc:${gradeColor(s.grade)}` }, [
        el("div", { class: "ac-st" }, [pic(s.icon, "ac-ic sm", s.grade), el("b", { text: s.name })]), el("p", { text: s.desc })]))),
      g.soulBind || (g.sources || []).length ? el("p", { class: "ac-foot muted",
        text: [g.soulBind ? `Soul bound ${g.soulBind}%` : "", (g.sources || []).length ? `From ${g.sources.join(", ")}` : ""].filter(Boolean).join(" · ") }) : null,
    ]);
  }

  function itemRow(g, pick, DM) {
    const lines = (g.sub || []).map((s) => `${s.name} ${s.value}`).join(" · ");
    const b = el("button", { class: "ac-it", style: `--gc:${gradeColor(g.grade)}`, "aria-label": `${g.name}, ${SLOT[g.slot] || g.slotName}`,
      onclick: () => pick(g) }, [
      pic(g.icon, "ac-ic", g.grade),
      el("span", { class: "ac-tx" }, [
        el("span", { class: "ac-sl", text: SLOT[g.slot] || g.slotName }),
        el("span", { class: "ac-nm" }, [g.name, el("span", { class: "ac-pl", text: plus(g) })]),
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
  async function gearCheck(a, host) {
    if (!/^[A-Z][a-z]+$/.test(a.class || "")) return;
    const best = await apiJSON(`v1/builds/lines/${a.class}.json`).catch(() => null);
    if (!best || !(best.lines || []).length) return;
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
    host.replaceChildren(el("h4", { text: `Gear check · against the best ${a.class}s (${best.players} looked up)` }),
      el("div", { class: "gc" }, [0, 1].map(() => el("div", { class: "gc-row gc-head" }, [el("span", { text: "Line" }), el("span", { class: "gc-have", text: "Carry" }),
        el("span", { text: "vs median" }), el("span", { class: "gc-v", text: "Theirs" }), el("span", { class: "gc-of", text: "Median" })])).concat(rows)),
      el("p", { class: "muted note", text: `Each line's total over their gear (arcana aside), against the median total among the best ${a.class}s on every boss `
        + "who carry it (the tick); the share is how many of them carry it. A line most of them carry that this character lacks reads missing." }));
  }

  async function panel(server, name, DM) {
    let a;
    try { a = await apiJSON(`v1/armory/${server}/${encodeURIComponent(name)}.json`); } catch (e) { return null; }
    if (!a || !(a.gear || []).length) return null;
    const by = new Map(a.gear.map((g) => [g.slot, g]));
    const detail = el("div", { class: "ac-detail" });
    const pick = (g, user = true) => { detail.replaceChildren(itemCard(g)); if (user && innerWidth <= 1100) detail.scrollIntoView({ block: "nearest", behavior: "smooth" }); for (const x of gearBox.querySelectorAll(".ac-it")) x.classList.toggle("on", x.dataset.slot === String(g.slot)); };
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

    const check = el("div", { class: "ac-check" });
    const box = el("div", { class: "panel ac", style: "margin-bottom:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "Armory" }),
        el("span", { class: "sub", text: `from NCSoft's character page · ${ago(a.fetched)}` })]),
      el("div", { class: "bd" }, [
        el("div", { class: "ar-stats" }, facts.map(([k, v]) => el("span", {}, [el("span", { class: "muted", text: k }), el("b", { text: String(v) })]))),
        gearBox,
        arcana.length ? el("div", { class: "ac-arc" }, [el("h4", { text: "Arcana" }), el("div", { class: "ac-arc-row" },
          arcana.map((g) => { const r = itemRow(g, pick, DM); r.dataset.slot = g.slot; return r; }))]) : null,
        el("div", { class: "ac-low" }, [
          sum.length ? (() => {
            const SHOWN = 14, rows = sum.map((t, i) => el("div", { class: "ac-ln", hidden: i >= SHOWN ? "" : null }, [el("span", { text: t.name }),
              el("b", { text: t.pct ? `${+t.n.toFixed(1)}%` : num(t.n) }), el("span", { class: "muted", title: `On ${t.from} item${t.from === 1 ? "" : "s"}`, text: `×${t.from}` })]));
            const more = sum.length > SHOWN ? el("button", { class: "linkish ac-more", text: `All ${sum.length} ›`, onclick: () => {
              rows.forEach((r) => r.removeAttribute("hidden")); more.remove(); } }) : null;
            return el("div", {}, [el("h4", { text: "Lines, added up", title: "Every item's random lines and manastones, summed by stat; the most common first" }),
              el("div", { class: "ac-sum" }, rows), more]);
          })() : null,
          prim.length ? el("div", {}, [el("h4", { text: "Stats" }), el("div", { class: "ac-stats" }, prim.map((s) => el("div", { class: "ac-stat" }, [
            el("div", { class: "ac-ln" }, [el("span", { text: s.name }), el("b", { text: num(s.value) })]),
            (s.lines || []).length ? el("div", { class: "muted ac-2nd", text: s.lines.join(" · ") }) : null])))]) : null,
          (a.boards || []).length ? el("div", {}, [el("h4", { text: "Daevanion" }), ...a.boards.map((b) => el("div", { class: "ac-board" }, [
            pic(b.icon, "ac-ic sm"), el("span", { text: b.name }), el("span", { class: "lb-track" }, [el("span", { class: "lb-fill", style: `width:${Math.min(100, b.percent)}%` })]),
            el("span", { class: "muted", text: `${b.open}/${b.total}` })]))]) : null,
        ]),
        (a.skills || []).length || (a.stigmas || []).length ? el("div", { class: "ac-skills" }, [
          (a.skills || []).length ? el("div", {}, [el("h4", { text: "Skills" }), el("div", { class: "ac-sks" }, a.skills.map(chip))]) : null,
          (a.stigmas || []).length ? el("div", {}, [el("h4", { text: "Stigmas" }), el("div", { class: "ac-sks" }, a.stigmas.map(chip))]) : null]) : null,
        a.pet || a.wing || (a.skins || []).length ? el("div", { class: "ac-cos" }, [el("h4", { text: "Pet, wings and cosmetics" }), el("div", { class: "ac-cos-row" }, [
          small("Pet", a.pet), small("Wings", a.wing), small("Wing look", a.wingSkin),
          ...(a.skins || []).map((s) => small(s.slot.replace(/([a-z])([A-Z])/g, "$1 $2"), s))])]) : null,
        check,
        historyPart(a),
      ]),
    ]);
    pick(by.get(1) || a.gear[0], false);
    gearCheck(a, check);
    return box;
  }

  // #/gear[/<Class>]: the gear leaderboard (the server's /v1/armory/top.json): looked-up characters by item level
  async function viewGear(view, clsArg, DM) {
    view.append(el("h1", { text: "Gear" }),
      el("p", { class: "lead", text: "The best-geared characters by item level, from NCSoft's character pages: every character in the public "
        + "logs someone has looked up, and the top players of every build. Open one for their armory." }));
    const d = await apiJSON("v1/armory/top.json").catch(() => null);
    if (!d || !(d.all || []).length) { view.append(el("p", { class: "muted", text: "Nobody looked up yet, or this site isn't connected to a DisMeter server." })); return; }
    const classes = Object.keys(d.classes || {}).sort();
    let cls = classes.includes(clsArg) ? clsArg : "", shown = 50;
    const body = el("div", { class: "bd" });
    const tabs = el("div", { class: "tabs" }, ["", ...classes].map((c) => el("button", { class: "tab", "data-c": c,
      onclick: () => { cls = c; shown = 50; history.replaceState(null, "", c ? `#/gear/${c}` : "#/gear"); draw(); } },
      c ? [classIcon(c), el("span", { text: c })] : [el("span", { text: "Every class" })])));
    const draw = () => {
      for (const t of tabs.children) t.classList.toggle("on", t.dataset.c === cls);
      const rows = cls ? d.classes[cls] || [] : d.all;
      const topI = rows.length ? rows[0].ilvl : 1, low = rows.length ? Math.min(...rows.map((r) => r.ilvl)) * 0.98 : 0;
      body.replaceChildren(el("div", { class: "gt" }, [
        el("div", { class: "gt-row gt-head" }, [el("span"), el("span", { text: "Character" }), el("span", { class: "n", text: "Item level" }), el("span", { class: "gt-bar" }),
          el("span", { class: "n", text: "Combat power" }), el("span", { class: "n gt-when", text: "Looked up" })]),
        ...rows.slice(0, shown).map((r, i) => el("a", { class: "gt-row", href: DMLog.charHref(r.server, r.name), style: ccStyle(r.class) || null }, [
          el("span", { class: "r", text: String(i + 1) }),
          el("span", { class: "gt-who" }, [r.class ? classIcon(r.class, "gt-ic") : null, el("span", { class: "nm", text: r.name }),
            el("span", { class: "muted", text: `${r.class ? r.class + " · " : ""}${r.server}` })]),
          el("span", { class: "n b", text: num(r.ilvl) }),
          el("span", { class: "lb-track gt-bar" }, [el("span", { class: "lb-fill", style: `width:${Math.max(3, ((r.ilvl - low) / (topI - low || 1)) * 100)}%` })]),
          el("span", { class: "n", text: r.power ? num(r.power) : "—" }),
          el("span", { class: "n muted gt-when", text: ago(r.at) })])),
        rows.length > shown ? el("button", { class: "ac-more", text: `Show ${Math.min(50, rows.length - shown)} more ›`, onclick: () => { shown += 50; draw(); } }) : null]),
        el("p", { class: "note", text: `${num(d.characters)} characters looked up in all. Only characters in the public logs, and names their players `
          + "haven't hidden; each as of their latest lookup." }));
    };
    view.append(el("section", { class: "panel" }, [el("div", { class: "bd tabs-bd" }, [tabs]), body]));
    draw();
  }

  window.DMArmory = { panel, gradeColor, SLOT, viewGear };
})();
