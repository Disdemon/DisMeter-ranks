// #/market: the Black Market. What turns up in its Specials, Skins and Pets tabs and how often, from the shops
// DisMeter players opened (shared/all.json.gz's "market", published by the server: shops seen per tab and,
// of each item, in how many). Odds as the client's marketpage.cpp works them out. Names, kinds and icons are
// assets/game/market.json (tools/import_art.py). Your own shop and wish list stay in the app.
(function () {
  "use strict";
  const ENOUGH = 100;  // shops in all before there are odds (the client's kEnoughLooks)
  const TABS = ["Specials", "Skins", "Pets"];
  const SHOW = [["", "Everything"], ["skin", "Skins"], ["Pet", "Pets"], ["Theostone", "Theostones"], ["other", "Other"]];
  // the game's grade colours, as the client draws them (page.cpp gradeColor): only a strip under the icon
  const gradeColor = (g) => g >= 71 ? "#04DDD9" : g >= 61 ? "#FF5C7A" : g >= 51 ? "#FF8A3C" : g >= 41 ? "#F3C64B"
    : g >= 31 ? "#58A6FF" : g >= 21 ? "#6FCF7F" : g >= 11 ? "#E3E8ED" : "#B3BDC8";
  const PAGE = 60;

  let cat = null;
  const loadCat = () => cat || (cat = fetch("assets/game/market.json").then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const kindOf = (k) => k.endsWith(" skin") ? "skin" : k === "Pet" || k === "Theostone" ? k : "other";

  function picture(c, it) {
    const kids = [];
    if (it.pet) kids.push(el("img", { src: `assets/game/pet/${it.pet}.webp`, alt: "", loading: "lazy", decoding: "async" }));
    else if (it.pic >= 0 && c.pics[it.pic]) kids.push(el("img", { src: `assets/game/item/${c.pics[it.pic]}.webp`, alt: "", loading: "lazy", decoding: "async" }));
    kids.push(el("span", { class: "mk-grade", style: `background:${gradeColor(it.grade)}` }));
    return el("span", { class: "mk-pic" + (kids.length > 1 ? "" : " none"), title: it.grade ? `Grade ${it.grade}` : "" }, kids);
  }

  async function viewMarket(view, DM) {
    const [c, shared] = await Promise.all([loadCat(), getJSON("shared/all.json.gz").catch(() => null)]);
    view.append(el("h1", { text: "Black Market" }),
      el("p", { class: "lead", text: "What turns up in the Black Market's Specials, Skins and Pets tabs, and how often, from "
        + "the shops DisMeter players opened. Your own shop, its deals and your wish list are in the DisMeter app." }));
    const m = shared && shared.market;
    const looks = (m && m.looks) || [0, 0, 0];
    const all = looks.reduce((a, b) => a + b, 0);
    if (!c || !m || !all) {
      view.append(el("div", { class: "panel soon" }, [el("div", { class: "bd" }, [
        el("p", { class: "muted", text: !c ? "The item list isn't on this site (assets/game/market.json)."
          : "No shops reported yet. Once DisMeter players open the Black Market, what it had shows up here." })])]));
      return;
    }
    const odds = all >= ENOUGH;

    // one row per thing (an item and its "(Bound)" twin are one), as the client counts them
    const by = new Map();
    for (const [id, times] of m.items) {
      const r = c.items[id];
      const [name, kind, grade, pic, pet] = r || [`Item ${id}`, "", 0, -1, 0];
      const key = `${name}\u0000${kind}`;
      if (!by.has(key)) by.set(key, { name, kind, grade, pic, pet, times: 0, ids: [] });
      const it = by.get(key);
      it.times += times; it.ids.push(id);
      if (it.pic < 0 && pic >= 0) it.pic = pic;
    }
    const rows = [...by.values()];
    for (const it of rows) {  // the shops it could have been in: Specials has everything, the other two their own
      it.of = looks[0] + (it.kind === "Pet" ? looks[2] : it.kind.endsWith(" skin") ? looks[1] : 0);
      it.share = it.of ? it.times / it.of : 0;
    }
    rows.sort((a, b) => b.share - a.share || b.times - a.times || a.name.localeCompare(b.name));
    const most = rows.length ? rows[0].share : 1;

    view.append(el("div", { class: "tiles" }, [
      DM.tile("Shops seen", num(all)),
      ...TABS.map((t, i) => DM.tile(t, num(looks[i]))),
      DM.tile("Things seen", num(rows.length)),
    ]));

    let show = "", find = "", upto = PAGE;
    const list = el("div", { class: "mk-list" });
    const count = el("span", { class: "sub" });
    const more = el("button", { class: "btn", text: "Show more" });
    const input = el("input", { type: "search", class: "pet-find", placeholder: "Find an item, skin or pet", "aria-label": "Find an item" });
    const has = new Set(rows.map((it) => kindOf(it.kind)));
    const chips = el("div", { class: "ev-chips" }, SHOW.filter(([k]) => !k || has.has(k)).map(([k, t]) => el("button", {
      class: "evc" + (k ? "" : " on"), "data-k": k, text: t, "aria-pressed": String(!k) })));
    function draw() {
      const q = find.toLowerCase();
      const hit = rows.filter((it) => (!show || kindOf(it.kind) === show) && (!q || it.name.toLowerCase().includes(q) || it.kind.toLowerCase().includes(q)));
      list.replaceChildren(el("div", { class: "mk-row mk-head" }, [el("span"), el("span", { text: "Item" }),
        el("span", { class: "mk-bar-h", text: odds ? "How often it's in a shop" : "Times seen" }), el("span", { class: "mk-n", text: odds ? "Odds" : "" })]),
      ...hit.slice(0, upto).map((it) => el("div", { class: "mk-row", title: `${it.name}${it.kind ? ` (${it.kind})` : ""}: in ${num(it.times)} of ${num(it.of)} shops` }, [
        picture(c, it),
        el("div", { class: "mk-name" }, [el("b", { text: it.name }), el("span", { text: it.kind || "Item" })]),
        el("div", { class: "mk-bar" }, [el("span", { class: "mk-track" }, [el("span", { class: "mk-fill", style: `width:${Math.max(2, (it.share / most) * 100)}%` })]),
          el("span", { class: "mk-times", text: `${num(it.times)} time${it.times === 1 ? "" : "s"}` })]),
        el("span", { class: "mk-n", text: !odds ? "" : it.share >= 0.5 ? `${Math.round(it.share * 100)}%`  // "1 in 1" says less
          : `1 in ${num(Math.round(it.of / it.times))}` }),
      ])));
      if (!hit.length) list.append(el("p", { class: "muted", text: "Nothing like that was in a shop yet." }));
      count.textContent = `${Math.min(upto, hit.length)} of ${hit.length}`;
      more.hidden = hit.length <= upto;
    }
    chips.addEventListener("click", (e) => {
      const b = e.target.closest(".evc"); if (!b) return;
      show = b.dataset.k; upto = PAGE;
      for (const x of chips.children) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }
      draw();
    });
    let wait = 0;
    input.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(() => { find = input.value.trim(); upto = PAGE; draw(); }, 150); });
    more.addEventListener("click", () => { upto += PAGE; draw(); });
    draw();
    view.append(el("section", { class: "panel", style: "margin-top:18px" }, [
      el("div", { class: "hd" }, [el("span", { text: "What was in the shops" }), count]),
      el("div", { class: "bd" }, [el("div", { class: "pet-bar" }, [input, chips]), list, el("div", { class: "mk-more" }, [more]),
        el("p", { class: "note", text: odds
          ? "Odds: of the shops it could have been in (every Specials tab, and the Skins or Pets tab for a skin or a pet), how many had it."
          : `Fewer than ${ENOUGH} shops seen yet, so these are counts, not odds.` })]),
    ]));
  }

  window.DMMarket = { viewMarket };
})();
