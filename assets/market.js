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

  // a pet in the shop: your Insight level on it, from the pet tracker (this browser)
  function petLevel(it) {
    if (!it.pet || !window.DMPets) return null;
    const l = DMPets.levels().get(it.pet) || 0;
    return el("span", { class: "mk-pet" + (l ? " own" : ""), text: l >= 3 ? " · yours, Max" : l ? ` · yours, Level ${l}` : " · not yours yet" });
  }
  function picture(c, it) {
    const kids = [];
    if (it.pet) kids.push(el("img", { src: `assets/game/pet/${it.pet}.webp`, alt: "", loading: "lazy", decoding: "async" }));
    else if (it.pic >= 0 && c.pics[it.pic]) kids.push(el("img", { src: `assets/game/item/${c.pics[it.pic]}.webp`, alt: "", loading: "lazy", decoding: "async" }));
    kids.push(el("span", { class: "mk-grade", style: `background:${gradeColor(it.grade)}` }));
    return el("span", { class: "mk-pic" + (kids.length > 1 ? "" : " none"), title: it.grade ? `Grade ${it.grade}` : "" }, kids);
  }

  async function viewMarket(view, DM) {
    const [c, shared, prices] = await Promise.all([loadCat(), getJSON("shared/all.json.gz").catch(() => null),
      apiJSON("v1/market/prices.json").catch(() => null)]);
    const priceRows = new Map();  // item -> [[item, currency, n, lo, avg, full, day]]
    for (const r of (prices && prices.items) || []) { if (!priceRows.has(r[0])) priceRows.set(r[0], []); priceRows.get(r[0]).push(r); }
    // a thing's price over its ids (an item and its "(Bound)" twin), in the currency it's most often sold for
    function priceOf(ids) {
      const by = new Map();
      for (const id of ids) for (const [, cur, n, lo, avg, full] of priceRows.get(id) || []) {
        const p = by.get(cur) || { n: 0, lo: Infinity, sum: 0, full: 0 };
        p.n += n; p.lo = Math.min(p.lo, lo); p.sum += avg * n; p.full += full * n; by.set(cur, p);
      }
      const best = [...by.values()].sort((a, b) => b.n - a.n)[0];
      return best ? { n: best.n, lo: best.lo, avg: Math.round(best.sum / best.n), full: Math.round(best.full / best.n) } : null;
    }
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
      it.price = priceOf(it.ids);
    }
    const priced = rows.some((it) => it.price);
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
      list.classList.toggle("priced", priced);
      list.replaceChildren(el("div", { class: "mk-row mk-head" }, [el("span"), el("span", { text: "Item" }),
        el("span", { class: "mk-bar-h", text: odds ? "How often it's in a shop" : "Times seen" }),
        priced ? el("span", { class: "mk-n", text: "Price, 30 days" }) : null, el("span", { class: "mk-n", text: odds ? "Odds" : "" })]),
      ...hit.slice(0, upto).map((it) => el("div", { class: "mk-row" + (it.price ? " has-price" : ""), tabindex: it.price ? "0" : null,
        "aria-expanded": it.price ? "false" : null, title: `${it.name}${it.kind ? ` (${it.kind})` : ""}: in ${num(it.times)} of ${num(it.of)} shops${it.price ? " · open for its prices" : ""}`,
        onclick: it.price ? (e) => toggle(e.currentTarget, it) : null,
        onkeydown: it.price ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(e.currentTarget, it); } } : null }, [
        picture(c, it),
        el("div", { class: "mk-name" }, [el("b", { text: it.name }), el("span", {}, [it.kind || "Item", petLevel(it)])]),
        el("div", { class: "mk-bar" }, [el("span", { class: "mk-track" }, [el("span", { class: "mk-fill", style: `width:${Math.max(2, (it.share / most) * 100)}%` })]),
          el("span", { class: "mk-times", text: `${num(it.times)} time${it.times === 1 ? "" : "s"}` })]),
        !priced ? null : it.price ? el("span", { class: "mk-price" }, [el("b", { text: num(it.price.avg) }),
          el("span", { text: `low ${num(it.price.lo)}${it.price.full > it.price.avg ? ` · ${Math.round(((it.price.full - it.price.avg) * 100) / it.price.full)}% off` : ""}` })])
          : el("span", { class: "mk-price none", text: "—" }),
        el("span", { class: "mk-n", text: !odds ? "" : it.share >= 0.5 ? `${Math.round(it.share * 100)}%`  // "1 in 1" says less
          : `1 in ${num(Math.round(it.of / it.times))}` }),
      ])));
      if (!hit.length) list.append(el("p", { class: "muted", text: "Nothing like that was in a shop yet." }));
      count.textContent = `${Math.min(upto, hit.length)} of ${hit.length}`;
      more.hidden = hit.length <= upto;
    }
    // an item's prices day by day (GET /v1/market/<item>.json): the average, and the lowest to highest that day
    async function toggle(row, it) {
      const open = row.nextElementSibling && row.nextElementSibling.classList.contains("mk-hist");
      if (open) { row.nextElementSibling.remove(); row.setAttribute("aria-expanded", "false"); return; }
      row.setAttribute("aria-expanded", "true");
      const box = el("div", { class: "mk-hist" }, [el("p", { class: "muted", text: "Loading…" })]);
      row.after(box);
      const docs = await Promise.all(it.ids.map((id) => apiJSON(`v1/market/${id}.json`).catch(() => null)));
      const days = new Map();  // day -> {n, lo, hi, sum}, in the thing's most seen currency
      let cur = null, most = 0;
      const counts = new Map();
      for (const d of docs) for (const [k, v] of Object.entries((d && d.currencies) || {})) counts.set(k, (counts.get(k) || 0) + v.reduce((a, r) => a + r[1], 0));
      for (const [k, n] of counts) if (n > most) { most = n; cur = k; }
      for (const d of docs) for (const [day, n, lo, hi, avg] of ((d && d.currencies) || {})[cur] || []) {
        const x = days.get(day) || { n: 0, lo: Infinity, hi: 0, sum: 0 };
        x.n += n; x.lo = Math.min(x.lo, lo); x.hi = Math.max(x.hi, hi); x.sum += avg * n; days.set(day, x);
      }
      const pts = [...days.entries()].sort((a, b) => a[0] - b[0]).map(([day, x]) => ({ day, n: x.n, lo: x.lo, hi: x.hi, avg: x.sum / x.n }));
      if (!pts.length) { box.replaceChildren(el("p", { class: "muted", text: "No prices seen." })); return; }
      box.replaceChildren(priceChart(pts, Math.max(300, Math.min(640, box.clientWidth || 640))));
    }
    function priceChart(pts, W = 640) {
      const H = 150, L = 56, R = 10, T = 10, B = 22;
      const d0 = pts[0].day, d1 = Math.max(pts[pts.length - 1].day, d0 + 1);
      const top = Math.max(...pts.map((p) => p.hi)) * 1.08, X = (d) => L + ((d - d0) / (d1 - d0)) * (W - L - R), Y = (v) => T + (1 - v / top) * (H - T - B);
      const ns = "http://www.w3.org/2000/svg", mk = (tag, at) => { const n = document.createElementNS(ns, tag); for (const k in at) n.setAttribute(k, at[k]); return n; };
      const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "mk-chart", role: "img", "aria-label": "Price by day" });
      for (const f of [0, .5, 1]) {
        svg.append(mk("line", { x1: L, x2: W - R, y1: Y(top * f / 1.08), y2: Y(top * f / 1.08), class: "g" }));
        const t = mk("text", { x: L - 6, y: Y(top * f / 1.08) + 4, class: "ax", "text-anchor": "end" }); t.textContent = num(top * f / 1.08); svg.append(t);
      }
      for (const p of [pts[0], pts[pts.length - 1]]) {
        const t = mk("text", { x: X(p.day), y: H - 5, class: "ax", "text-anchor": p === pts[0] ? "start" : "end" });
        t.textContent = new Date(p.day * 86400e3).toLocaleDateString(undefined, { month: "short", day: "numeric" }); svg.append(t);
      }
      for (const p of pts) svg.append(mk("line", { x1: X(p.day), x2: X(p.day), y1: Y(p.lo), y2: Y(p.hi), class: "rng" }));
      svg.append(mk("polyline", { points: pts.map((p) => `${X(p.day)},${Y(p.avg)}`).join(" "), class: "avg" }));
      for (const p of pts) {
        const dot = mk("circle", { cx: X(p.day), cy: Y(p.avg), r: 4, class: "dot" });
        const hit = mk("rect", { x: X(p.day) - 8, y: T, width: 16, height: H - T - B, class: "hit" });
        hit.addEventListener("mousemove", (ev) => DM.showTip(ev, `<div class="tt">${new Date(p.day * 86400e3).toLocaleDateString()}</div>`
          + `<div class="row">Average <b>${num(p.avg)}</b></div><div class="row">Lowest to highest <b>${num(p.lo)}–${num(p.hi)}</b></div>`
          + `<div class="row">Shops <b>${num(p.n)}</b></div>`));
        hit.addEventListener("mouseleave", () => DM.hideTip());
        svg.append(dot, hit);
      }
      return el("div", {}, [svg, el("div", { class: "legend" }, [
        el("span", { class: "it" }, [el("span", { class: "mk-k avg" }), "Average price that day"]),
        el("span", { class: "it" }, [el("span", { class: "mk-k rng" }), "Lowest to highest"])])]);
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
