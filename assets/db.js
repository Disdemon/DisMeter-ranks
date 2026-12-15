// #/db: the game database. Skills by class, dungeons and their bosses, and every item, from the DisMeter client's
// own tables (assets/game/db.json, written by tools/import_db.py). Skill names are SkeeveTV's (MIT licence).
(function () {
  "use strict";
  const PAGE = 60;
  const KIND_NAME = { active: "Active", stigma: "Stigma", passive: "Passive" };
  // the game's grade colours (the client's page.cpp gradeColor), and the names its loot filter uses
  const gradeColor = (g) => g >= 71 ? "#04DDD9" : g >= 61 ? "#FF5C7A" : g >= 51 ? "#FF8A3C" : g >= 41 ? "#F3C64B"
    : g >= 31 ? "#58A6FF" : g >= 21 ? "#6FCF7F" : g >= 11 ? "#E3E8ED" : "#B3BDC8";
  const GRADES = [[71, "Top grade"], [41, "Unique"], [31, "Legend"], [21, "Rare"], [11, "Common"], [0, "No grade"]];
  const gradeName = (g) => (GRADES.find(([n]) => g >= n) || GRADES[GRADES.length - 1])[1];
  const KOREAN = /[가-힣]/;

  let db = null;
  const load = () => db || (db = fetch("assets/game/db.json").then((r) => (r.ok ? r.json() : null)).catch(() => null));

  const cd = (ms) => !ms ? "—" : ms < 60000 ? `${ms / 1000} s` : mmss(ms / 1000);

  function itemPic(d, it) {
    const kids = [];
    if (it[4] >= 0) kids.push(el("img", { src: `assets/game/item/${d.pics[it[4]]}.webp`, alt: "", loading: "lazy", decoding: "async" }));
    kids.push(el("span", { class: "mk-grade", style: `background:${gradeColor(it[3])}` }));
    return el("span", { class: "mk-pic" + (kids.length > 1 ? "" : " none") }, kids);
  }

  function tabsFor(here) {
    const t = (id, label, href) => el("a", { class: "tab" + (here === id ? " on" : ""), href, text: label });
    return el("div", { class: "tabs db-tabs" }, [t("", "Search", "#/db"), t("skills", "Skills", "#/db/skills"),
      t("dungeons", "Dungeons & bosses", "#/db/dungeons"), t("items", "Items", "#/db/items")]);
  }

  function head(view, here, lead) {
    view.append(el("h1", { text: "Game database" }), el("p", { class: "lead", text: lead }), tabsFor(here));
  }

  async function viewDb(view, part, arg, DM) {
    const [d] = await Promise.all([load(), loadLookup().catch(() => null)]);
    if (!d) { view.append(el("h1", { text: "Game database" }), el("p", { class: "muted", text: "The database file is missing (assets/game/db.json)." })); return; }
    if (part === "skills") return skillsView(view, d, arg);
    if (part === "dungeons") return dungeonsView(view, d, arg);
    if (part === "items") return itemsView(view, d, arg);
    return searchView(view, d, arg);
  }

  // -- search: one box over all of it -----------------------------------------------------------------------
  function searchView(view, d, q0) {
    const skills = Object.entries(d.skills).flatMap(([cls, list]) => list.map((s) => ({ cls, s })));
    const bosses = d.dungeons.flatMap((g) => g[3].map((b) => ({ g, b })));
    head(view, "", `${num(skills.length)} skills, ${num(d.dungeons.length)} dungeons and areas with ${num(bosses.length)} bosses, and `
      + `${num(d.items.length)} items, from DisMeter's own game tables.`);
    const box = el("input", { type: "search", class: "db-q", placeholder: "Search a skill, boss, dungeon or item…", "aria-label": "Search the database",
      value: q0 ? decodeURIComponent(q0) : "", autocomplete: "off", spellcheck: "false" });
    const out = el("div", { class: "db-results" });
    view.append(el("section", { class: "panel" }, [el("div", { class: "bd" }, [box]), el("div", { class: "bd db-res-bd" }, [out])]));
    const draw = () => {
      const q = box.value.trim().toLowerCase();
      history.replaceState(null, "", q ? `#/db/search/${encodeURIComponent(q)}` : "#/db");
      if (q.length < 2) {
        out.replaceChildren(el("div", { class: "db-doors" }, [
          door("#/db/skills", "Skills", `${num(skills.length)} for the nine classes: cooldowns, charges, stigmas`),
          door("#/db/dungeons", "Dungeons & bosses", `${num(d.dungeons.length)} places and the bosses in them`),
          door("#/db/items", "Items", `${num(d.items.length)} weapons, armour, skins, pets, titles and more`)]));
        return;
      }
      const has = (s) => String(s).toLowerCase().includes(q);
      const rows = [];
      for (const { cls, s } of skills) if (has(s[1])) rows.push(el("a", { class: "db-hit", href: `#/db/skills/${cls}` }, [
        skillPic(s[0]), el("span", { class: "db-hit-tx" }, [el("b", { text: s[1] }), el("span", { text: `${cls} skill · ${KIND_NAME[s[4]] || s[4]}` })])]));
      for (const { g, b } of bosses) if (has(b[0])) rows.push(el("a", { class: "db-hit", href: `#/db/dungeons/${encodeURIComponent(g[0])}` }, [
        picOf(b[1], b[0]) || el("span", { class: "bpic db-bp none" }), el("span", { class: "db-hit-tx" }, [el("b", { text: b[0] }), el("span", { text: `Boss · ${g[0]}` })])]));
      for (const g of d.dungeons) if (has(g[0])) rows.push(el("a", { class: "db-hit", href: `#/db/dungeons/${encodeURIComponent(g[0])}` }, [
        el("span", { class: "db-ic", text: g[1] === "Field" ? "⛰" : "⚔", "aria-hidden": "true" }),
        el("span", { class: "db-hit-tx" }, [el("b", { text: g[0] }), el("span", { text: `${g[1]} · ${g[3].length} boss${g[3].length === 1 ? "" : "es"}` })])]));
      for (const it of d.items) if (has(it[1]) && rows.length < 150) rows.push(el("a", { class: "db-hit", href: `#/db/items/${encodeURIComponent(it[1])}` }, [
        itemPic(d, it), el("span", { class: "db-hit-tx" }, [el("b", { text: it[1] }), el("span", { text: `${it[2]} · ${gradeName(it[3])}` })])]));
      out.replaceChildren(rows.length ? el("div", { class: "db-hits" }, rows.slice(0, 150))
        : el("p", { class: "muted", text: "Nothing by that name." }));
      if (rows.length > 150) out.append(el("p", { class: "note", text: "The first 150: type more to narrow it down." }));
    };
    let t = 0;
    box.addEventListener("input", () => { clearTimeout(t); t = setTimeout(draw, 120); });
    draw();
    setTimeout(() => box.focus(), 0);
  }

  function door(href, t, s) {
    return el("a", { class: "door", href }, [el("span", { class: "door-tx" }, [el("b", { text: t }), el("span", { text: s })]),
      el("span", { class: "door-go", "aria-hidden": "true", text: "›" })]);
  }

  // a boss's portrait by any of its npcs (its difficulties share one)
  const picOf = (npcs, name) => {
    for (const n of npcs) { const p = bossPic(n, "db-bp"); if (p) return p; }
    const m = name && mobPic(name);
    if (m) m.classList.add("db-bp");
    return m;
  };

  // -- skills: one class at a time ----------------------------------------------------------------------------
  function skillsView(view, d, clsArg) {
    const classes = Object.keys(d.skills);
    const cls = classes.includes(clsArg) ? clsArg : classes[0];
    head(view, "skills", "Every class's skills: active ones, stigmas and passives, with their cooldowns and how many charges they hold.");
    const tabs = el("div", { class: "tabs" }, classes.map((c) => el("a", { class: "tab" + (c === cls ? " on" : ""), href: `#/db/skills/${c}` }, [
      GAME.classes.has(c) ? el("img", { class: "tab-ic", src: `assets/game/class/${c}.webp`, alt: "" }) : null, el("span", { text: c })])));
    const list = d.skills[cls];
    const panels = ["active", "stigma", "passive"].map((k) => {
      const of = list.filter((s) => s[4] === k);
      if (!of.length) return null;
      return el("section", { class: "panel db-sp" }, [
        el("div", { class: "hd" }, [el("span", { text: `${KIND_NAME[k]} skills` }), el("span", { class: "sub", text: String(of.length) })]),
        el("div", { class: "bd" }, [el("div", { class: "db-skills" }, of.map((s) => el("div", { class: "db-skill", title: `Skill ${s[0]}` }, [
          skillPic(s[0]),
          el("div", { class: "db-skill-tx" }, [el("b", { text: s[1] }),
            el("span", { class: "muted", text: k === "passive" ? "Always on" : `Cooldown ${cd(s[2])}${s[3] > 1 ? ` · ${s[3]} charges` : ""}` })]),
        ])))])]);
    });
    view.append(el("section", { class: "panel db-sp" }, [el("div", { class: "bd tabs-bd" }, [tabs])]), ...panels.filter(Boolean));
    if (list.some((s) => KOREAN.test(s[1]))) view.append(el("p", { class: "note", text: `${cls} skill names are in Korean: the English list DisMeter uses doesn't have them yet.` }));
    view.append(el("p", { class: "note", text: "Skill names: SkeeveTV's list (MIT licence). Cooldowns and charges as DisMeter's skill book knows them." }));
  }

  // -- dungeons and the bosses in them -----------------------------------------------------------------------
  async function dungeonsView(view, d, atArg) {
    head(view, "dungeons", "Every dungeon, raid and trial, the modes it comes in and the bosses in it; and the field bosses of each region.");
    const index = await bossIndex();
    const known = new Set(index.map((b) => b.npc));
    const kinds = [...new Set(d.dungeons.map((g) => g[1]))];
    for (const kind of kinds) {
      view.append(el("h2", { class: "group-hd", text: kind === "Field" ? "Field bosses" : `${kind}${/s$/.test(kind) ? "" : "s"}` }));
      view.append(el("div", { class: "db-dgs" }, d.dungeons.filter((g) => g[1] === kind).map((g) => el("section", { class: "panel db-dg", id: `dg-${g[0]}` }, [
        el("div", { class: "hd" }, [el("span", { text: g[0] }), el("span", { class: "sub", text: `${g[3].length} boss${g[3].length === 1 ? "" : "es"}` })]),
        el("div", { class: "bd" }, [
          g[2].length ? el("div", { class: "db-modes" }, g[2].map((m) => el("span", { class: "db-mode", text: m }))) : null,
          el("div", { class: "db-bosses" }, g[3].map(([name, npcs]) => {
            const link = npcs.find((n) => known.has(n));
            const kids = [picOf(npcs, name) || el("span", { class: "bpic db-bp none" }), el("span", { class: "db-bn", text: name })];
            return link ? el("a", { class: "db-boss", href: `#/boss/${link}`, title: "Rankings and logs" }, [...kids, el("span", { class: "db-go", text: "›" })])
              : g[1] === "Field" ? el("a", { class: "db-boss", href: "#/field", title: "Field boss timers" }, [...kids, el("span", { class: "db-go", text: "›" })])
                : el("div", { class: "db-boss" }, kids);
          })),
        ]),
      ]))));
    }
    const at = atArg ? decodeURIComponent(atArg) : "";
    if (at) setTimeout(() => { const n = document.getElementById(`dg-${at}`); if (n) { n.scrollIntoView({ block: "start" }); n.classList.add("hl"); } }, 0);
  }

  // -- items: filter by kind and grade, search by name ----------------------------------------------------------
  function itemsView(view, d, q0) {
    head(view, "items", "Every item DisMeter knows: gear by slot, skins, pets, titles, consumables and more. Names and grades as the game has them.");
    const kinds = [...new Set(d.items.map((it) => it[2].split(":")[0]))].sort();
    const f = { q: q0 ? decodeURIComponent(q0) : "", kind: "", slot: "", grade: -1, page: 0 };
    const box = el("input", { type: "search", placeholder: "Name…", "aria-label": "Item name", value: f.q, autocomplete: "off", spellcheck: "false" });
    const kindSel = el("select", { "aria-label": "Kind" }, [el("option", { value: "", text: "Every kind" }), ...kinds.map((k) => el("option", { value: k, text: k }))]);
    const slotSel = el("select", { "aria-label": "Slot" });
    const gradeSel = el("select", { "aria-label": "Grade" }, [el("option", { value: "-1", text: "Every grade" }),
      ...GRADES.map(([g, n]) => el("option", { value: String(g), text: n }))]);
    const count = el("span", { class: "sub" }), grid = el("div", { class: "db-items" }), more = el("div", { class: "db-more" });
    view.append(el("section", { class: "panel" }, [
      el("div", { class: "hd" }, [el("span", { text: "Items" }), count]),
      el("div", { class: "bd db-filters" }, [box, kindSel, slotSel, gradeSel]),
      el("div", { class: "bd" }, [grid, more])]));
    const slots = () => {
      const s = [...new Set(d.items.filter((it) => it[2].startsWith(f.kind + ":")).map((it) => it[2].split(": ")[1]))].sort();
      slotSel.replaceChildren(el("option", { value: "", text: "Every slot" }), ...s.map((x) => el("option", { value: x, text: x })));
      slotSel.hidden = !s.length;
      f.slot = "";
    };
    const draw = () => {
      const q = f.q.trim().toLowerCase();
      const want = d.items.filter((it) => (!q || it[1].toLowerCase().includes(q)) && (!f.kind || it[2].split(":")[0] === f.kind)
        && (!f.slot || it[2] === `${f.kind}: ${f.slot}`) && (f.grade < 0 || gradeName(it[3]) === gradeName(f.grade)));
      count.textContent = `${num(want.length)} of ${num(d.items.length)}`;
      const shown = want.slice(0, (f.page + 1) * PAGE);
      grid.replaceChildren(...shown.map((it) => el("div", { class: "db-item", title: `Item ${it[0]}` }, [itemPic(d, it),
        el("div", { class: "db-item-tx" }, [el("b", { text: it[1] }),
          el("span", { class: "muted" }, [el("span", { class: "db-gr", style: `--g:${gradeColor(it[3])}` }), `${gradeName(it[3])} · ${it[2]}`])]),
      ])));
      if (!want.length) grid.append(el("p", { class: "muted", text: "No items like that." }));
      more.replaceChildren(want.length > shown.length ? el("button", { class: "btn", text: `Show ${Math.min(PAGE, want.length - shown.length)} more`,
        onclick: () => { f.page++; draw(); } }) : null);
    };
    let t = 0;
    box.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { f.q = box.value; f.page = 0; draw(); }, 120); });
    kindSel.addEventListener("change", () => { f.kind = kindSel.value; f.page = 0; slots(); draw(); });
    slotSel.addEventListener("change", () => { f.slot = slotSel.value; f.page = 0; draw(); });
    gradeSel.addEventListener("change", () => { f.grade = +gradeSel.value; f.page = 0; draw(); });
    slots();
    draw();
  }

  const num = (n) => Math.round(n).toLocaleString("en-US");
  window.DMDb = { viewDb };
})();
