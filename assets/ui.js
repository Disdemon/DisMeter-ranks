// The site's engine, around every page: a quick finder (Ctrl+K or /), the keys (?), the place you were on a page when
// you come back to it, a loading bar, and warming a log's data while you point at its link.
// app.js tells it when a page starts and ends drawing ("dm-route" events).
(() => {
  // -- where you were: each history entry keeps its own scroll, restored on Back / Forward ----------
  let drawing = false, restore = null, saveT = 0;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  addEventListener("scroll", () => {
    if (drawing) return;
    clearTimeout(saveT);
    saveT = setTimeout(() => { try { history.replaceState({ ...(history.state || {}), dmY: Math.round(scrollY) }, ""); } catch { /* too often */ } }, 120);
  }, { passive: true });

  // -- a thin bar at the top while a page loads (only if it takes a moment) ------------------------
  const bar = document.createElement("div");
  bar.className = "route-bar"; bar.setAttribute("aria-hidden", "true");
  document.body.append(bar);
  let barT = 0;

  addEventListener("dm-route", (e) => {
    if (e.detail.phase === "start") {
      drawing = true; clearTimeout(saveT);
      restore = history.state && history.state.dmY != null ? history.state.dmY : null;
      clearTimeout(barT); barT = setTimeout(() => bar.classList.add("on"), 150);
      closeFinder();
    } else {
      drawing = false; clearTimeout(barT);
      if (bar.classList.contains("on")) { bar.classList.add("done"); setTimeout(() => bar.classList.remove("on", "done"), 300); }
      if (restore != null) requestAnimationFrame(() => scrollTo(0, restore));
      remember();
    }
  });

  // -- warm a log's data while you point at its link; the click then opens at once -----------------
  let warmT = 0;
  document.addEventListener("pointerover", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#/log/"]');
    if (!a) return;
    const m = a.getAttribute("href").match(/^#\/log\/([0-9a-f]{12})(\/replay)?/);
    if (!m) return;
    clearTimeout(warmT);
    warmT = setTimeout(() => { prefetchJSON(`v1/logs/${m[1]}.json.gz`); if (m[2]) prefetchJSON(`v1/logs/${m[1]}.replay.json.gz`); }, 90);
  });

  // -- pages you opened lately, for the finder ------------------------------------------------------
  const RECENT = "dm-recent";
  function remember() {
    const h = location.hash || "#/";
    if (h === "#/" || h.startsWith("#/search")) return;
    const head = document.querySelector("#view h1");
    const title = (head ? head.textContent : document.title).trim().replace(/\s+/g, " ").slice(0, 80);
    if (!title) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT) || "[]"); } catch { list = []; }
    const base = h.split("?")[0];
    list = [{ h, title }, ...list.filter((x) => x.h.split("?")[0] !== base)].slice(0, 8);
    try { localStorage.setItem(RECENT, JSON.stringify(list)); } catch { /* private mode */ }
  }
  const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || "[]"); } catch { return []; } };

  // -- the finder: pages, bosses, what you opened lately, a character by name, a log by its id ------
  const pages = () => [...document.querySelectorAll("#nav a[href^='#/']")].map((a) => {
    const b = a.querySelector("b"), s = a.querySelector("span");
    return { kind: "Page", h: a.getAttribute("href"), title: (b || a).textContent.trim(), sub: s ? s.textContent.trim() : "" };
  }).concat([{ kind: "Page", h: "#/get", title: "Get DisMeter", sub: "Download the meter and set it up" },
    { kind: "Page", h: "#/", title: "Home", sub: "" }]).filter((x, i, all) => x.title && all.findIndex((y) => y.h === x.h) === i);
  let bosses = [];
  const loadBosses = () => bossIndex().then((all) => { bosses = all.filter((b) => b.name).map((b) => ({ kind: "Boss", h: `#/boss/${b.npc}`, title: b.name,
    sub: [b.where, b.fights ? `${b.fights} ranked kills` : ""].filter(Boolean).join(" · "), npc: b.npc })); }).catch(() => {});

  // the Field page's own data: pets (to the pet, with where it's found) and field bosses (to the timers), read once
  let world = [];
  const loadWorld = () => fetch("assets/game/field.json").then((r) => r.json()).then((d) => {
    const maps = d.maps || {};
    world = [...d.pets.map((p) => ({ kind: "Pet", h: `#/field/pet/${p[0]}`, title: p[1], pic: p[5] ? `assets/game/pet/${p[0]}.webp` : null,
      sub: [(window.DMPets ? DMPets.genusName(p[2]) : p[2]) + " pet", p[4].length ? p[4].map((w) => maps[w[0]] || w[0]).filter((x, i, a) => a.indexOf(x) === i).join(", ") : ""].filter(Boolean).join(" · "),
      also: p[4].map((w) => w[1]).join(" ") })),
    ...d.bosses.map((b) => ({ kind: "Field boss", h: "#/field", title: b[3], sub: `${maps[b[2]] || ""} · timers`, npc: b[1] }))];
  }).catch(() => {});
  const CLASS_NAMES = ["Gladiator", "Templar", "Assassin", "Ranger", "Sorcerer", "Spiritmaster", "Cleric", "Chanter", "Brawler"];
  const classes = CLASS_NAMES.flatMap((c) => [
    { kind: "Class", h: `#/meta/${c}`, title: `${c} meta`, sub: "what the strongest wear and use", cls: c },
    { kind: "Class", h: `#/daevanion/${c}`, title: `${c} Daevanion planner`, sub: "plan the boards", cls: c },
    { kind: "Class", h: `#/rankings/allstars`, title: `${c} all stars`, sub: "points over every ranked boss", cls: c }]);

  // how well a query fits a text: a word start beats the middle, in order beats scattered; 0 is no fit
  function fit(q, text) {
    const t = text.toLocaleLowerCase();
    if (!q) return 1;
    const at = t.indexOf(q);
    if (at === 0) return 100 - t.length / 100;
    if (at > 0) return (/\W/.test(t[at - 1]) ? 80 : 60) - t.length / 100;
    let i = 0, gaps = 0, last = -1;
    for (const c of q) { const j = t.indexOf(c, i); if (j < 0) return 0; if (last >= 0) gaps += j - last - 1; last = j; i = j + 1; }
    return Math.max(1, 40 - gaps);
  }

  let box = null, input, list, items = [], cur = 0, opener = null;
  function build() {
    input = el("input", { type: "search", class: "fd-in", placeholder: "Find a page, boss, character or log id…", "aria-label": "Find",
      autocomplete: "off", spellcheck: "false", role: "combobox", "aria-expanded": "true", "aria-controls": "fd-list" });
    list = el("div", { class: "fd-list", id: "fd-list", role: "listbox" });
    box = el("div", { class: "fd-back", hidden: "", onclick: (e) => { if (e.target === box) closeFinder(); } }, [
      el("div", { class: "finder", role: "dialog", "aria-modal": "true", "aria-label": "Find" }, [
        el("div", { class: "fd-top" }, [input, el("kbd", { text: "Esc" })]), list,
        el("div", { class: "fd-foot" }, [el("span", {}, [el("kbd", { text: "↑" }), el("kbd", { text: "↓" }), " to move"]), el("span", {}, [el("kbd", { text: "Enter" }), " to open"]),
          el("span", {}, [el("kbd", { text: "?" }), " all keys"])])])]);
    document.body.append(box);
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); }
      else if (e.key === "Enter") { e.preventDefault(); go(items[cur]); }
      else if (e.key === "Escape") { e.preventDefault(); closeFinder(); }
    });
  }
  function draw() {
    const raw = input.value.trim(), q = raw.toLocaleLowerCase();
    let found;
    const mine = (typeof follows !== "undefined" ? follows.list() : []).map((f) => ({ kind: "Following", h: `#/character/${f.server}/${encodeURIComponent(f.name)}`,
      title: f.name, sub: [f.cls, typeof srvLabel === "function" ? srvLabel(f.server) : ""].filter(Boolean).join(" · ") }));
    if (!q) found = [...mine.slice(0, 4), ...recent().map((x) => ({ kind: "Recent", h: x.h, title: x.title, sub: "" })), ...pages().slice(0, 6)];
    else {
      found = [...mine, ...pages(), ...bosses, ...classes, ...world].map((x) => ({ x, s: Math.max(fit(q, x.title), fit(q, x.sub || "") * .5, fit(q, x.also || "") * .4) }))
        .filter((r) => r.s > (q.length > 2 ? 20 : 0)).sort((a, b) => b.s - a.s).slice(0, 10).map((r) => r.x);
      if (/^[0-9a-f]{12}$/i.test(raw)) found.unshift({ kind: "Log", h: `#/log/${raw.toLowerCase()}`, title: `Open log ${raw.toLowerCase()}`, sub: "" });
      found.push({ kind: "Search", h: `#/search/${encodeURIComponent(raw)}`, title: `Find “${raw}”`, sub: "a character or legion, by name" },
        { kind: "Database", h: `#/db/search/${encodeURIComponent(raw)}`, title: `“${raw}” in the game database`, sub: "skills, items, dungeons" });
    }
    items = found; cur = 0;
    list.replaceChildren(...items.map((x, i) => el("a", { class: "fd-it", href: x.h, role: "option", id: `fd-${i}`, "aria-selected": String(i === cur),
      onclick: (e) => { e.preventDefault(); go(x); }, onpointermove: () => { if (cur !== i) { cur = i; mark(); } } }, [
      (x.kind === "Boss" || x.kind === "Field boss") && x.npc && bossPic(x.npc, "fd-pic") || (x.pic ? el("img", { class: "fd-pic", src: x.pic, alt: "", loading: "lazy" }) : null)
        || (x.cls ? classIcon(x.cls, "fd-pic fd-ci") : null) || el("span", { class: "fd-k", text: x.kind }),
      el("span", { class: "fd-t" }, [el("b", { text: x.title }), x.sub ? el("span", { text: x.sub }) : null])])));
    if (!items.length) list.append(el("p", { class: "muted fd-none", text: "Nothing found." }));
    mark();
  }
  function mark() {
    [...list.children].forEach((c, i) => c.setAttribute && c.setAttribute("aria-selected", String(i === cur)));
    input.setAttribute("aria-activedescendant", items.length ? `fd-${cur}` : "");
    const c = list.children[cur]; if (c && c.scrollIntoView) c.scrollIntoView({ block: "nearest" });
  }
  function move(d) { if (!items.length) return; cur = (cur + d + items.length) % items.length; mark(); }
  function go(x) { if (!x) return; closeFinder(); if (location.hash === x.h) dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = x.h; }
  function openFinder(q = "") {
    if (!box) build();
    opener = document.activeElement;
    box.hidden = false; document.documentElement.classList.add("fd-open");
    input.value = q; draw(); input.focus();
    if (!bosses.length) loadBosses().then(() => { if (!box.hidden) draw(); });
    if (!world.length) loadWorld().then(() => { if (!box.hidden) draw(); });
  }
  function closeFinder() {
    if (!box || box.hidden) return;
    box.hidden = true; document.documentElement.classList.remove("fd-open");
    if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true });
  }

  // -- the keys, and a sheet of them on ? ----------------------------------------------------------
  let sheet = null;
  const KEYS = [["Anywhere", [["Ctrl K  or  /", "Find a page, boss, character or log"], ["?", "These keys"], ["T", "Light or dark"], ["Esc", "Close"]]],
    ["Replay", [["Space", "Play or pause"], ["← →", "5 s back or on"], ["1 – 9", "Jump to 10 – 90% of the fight"], ["[  ]", "The previous or next death or big cast"],
      ["+  −", "Faster or slower"], ["F", "Fit the view"], ["Esc", "Stop following"]]]];
  function openSheet() {
    if (!sheet) {
      sheet = el("div", { class: "fd-back", hidden: "", onclick: (e) => { if (e.target === sheet) closeSheet(); } }, [
        el("div", { class: "finder keys", role: "dialog", "aria-modal": "true", "aria-label": "Keys" }, [
          el("div", { class: "keys-hd" }, [el("b", { text: "Keys" }), el("button", { class: "btn-x", text: "✕", "aria-label": "Close", onclick: () => closeSheet() })]),
          ...KEYS.map(([where, rows]) => el("div", { class: "keys-g" }, [el("h4", { text: where }),
            ...rows.map(([k, what]) => el("div", { class: "keys-r" }, [el("span", { class: "keys-k" }, k.split(/\s{2,}/).map((x, i) => [i ? el("span", { class: "muted", text: " or " }) : null,
              ...x.split(" ").map((y) => /^(or)$/.test(y) ? " " : el("kbd", { text: y }))]).flat().filter(Boolean)), el("span", { text: what })]))]))])]);
      document.body.append(sheet);
    }
    sheet.hidden = false; sheet.querySelector(".btn-x").focus();
  }
  function closeSheet() { if (sheet) sheet.hidden = true; }

  addEventListener("keydown", (e) => {
    const typing = e.target.closest && e.target.closest("input, select, textarea, [contenteditable]");
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); box && !box.hidden ? closeFinder() : openFinder(); return; }
    if (e.key === "Escape") { closeSheet(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "/") { e.preventDefault(); openFinder(); }
    else if (e.key === "?") { e.preventDefault(); openSheet(); }
    else if ((e.key === "t" || e.key === "T") && !location.hash.includes("/replay")) document.getElementById("theme")?.click();
  });
  window.DMFinder = { open: openFinder, close: closeFinder };

  // the service worker (sw.js): game pictures from the browser's cache on a second visit. https only.
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost"))
    addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
})();
