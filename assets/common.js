// Shared helpers: data loading (static JSON, as published to the Pages repo), theme, formatting.
// Where the published feeds are: data/ (the demo copy) unless <meta name="dm-data"> says otherwise.
// On the Pages repo the site sits beside the feeds, so the publisher sets it to ".".
const DATA = (document.querySelector('meta[name="dm-data"]')?.content || "data").replace(/\/$/, "");

// A short memory of what was fetched, so going back, switching tabs or opening a log again is instant. Only feeds that
// don't change by the second are kept: a log (and its replay) for 10 minutes, rankings and the like for a minute.
// Live fights, field timers, the market and recent logs are always fetched (their pages poll).
const JSON_TTL = [[/^v1\/logs\/[0-9a-f]{12}(\.replay)?\.json(\.gz)?$/, 600],
  [/^(ranks|guide|shared|meta)\/|^(allstars|latest|shared)\.json|^v1\/(logs\/(boss|deaths|healing)\/|builds\/|records|dungeons|pvp|progress|meta|armory|db)/, 60]];
const _json = new Map();  // key -> { at, p }
function remembered(key, path, load) {
  const rule = JSON_TTL.find(([re]) => re.test(path));
  if (!rule) return load();
  const hit = _json.get(key), now = Date.now();
  if (hit && now - hit.at < rule[1] * 1000) return hit.p;
  const p = load(); _json.set(key, { at: now, p });
  p.catch(() => { if (_json.get(key)?.p === p) _json.delete(key); });
  if (_json.size > 80) _json.delete(_json.keys().next().value);  // the oldest goes
  return p;
}
// warm the memory for a link you're about to open (hover): a log's summary
function prefetchJSON(path, api = true) { (api ? apiJSON(path) : getJSON(path)).catch(() => {}); }

function getJSON(path) { return remembered(`d:${path}`, path, () => fetchJSON(path)); }
async function fetchJSON(path) {
  const r = await fetch(`${DATA}/${path}`, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  // Published files are raw gzip (Content-Type application/gzip, no Content-Encoding), as on Pages —
  // decompress them in the browser. NotMeter's site does the same.
  if (path.endsWith(".gz")) {
    const stream = r.body.pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(stream).text());
  }
  return r.json();
}

// Combat logs live on the server, not the Pages snapshot. Point the site at it with
// <meta name="dm-api" content="https://your-server/">; without one, the demo copy under data/ is used
// (it mirrors the server's /v1/logs/... paths).
const API = (document.querySelector('meta[name="dm-api"]')?.content || "").replace(/\/?$/, "/");
// a link to paste into a chat: the server's short link (/s/..., which carries a preview for Discord and the like and
// sends people on here) when the site has a server, else this page's own address. kind: "log" id, or "char" [server, name]
function shareLink(kind, a, b) {
  const own = `${location.origin}${location.pathname}`;
  if (API === "/") return kind === "log" ? `${own}#/log/${a}` : `${own}#/character/${a}/${encodeURIComponent(b)}`;
  return kind === "log" ? `${API}s/${a}` : `${API}s/c/${a}/${encodeURIComponent(b)}`;
}
function apiJSON(path) {
  if (API === "/") return getJSON(path);
  return remembered(`a:${path}`, path, () => fetchAPI(path));
}
async function fetchAPI(path) {
  const r = await fetch(API + path, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  if (path.endsWith(".gz")) {
    return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text());
  }
  return r.json();
}

// Every boss the feeds know: ranked (latest.json), with pulls players shared (shared.json), and named by
// the boss guide (guide/all.json.gz) or else by its rankings file. Rankings and pulls are keyed by the
// difficulty variant's npc; the guide by a base npc with its variants.
let _bosses = null;
function bossIndex() {
  return _bosses || (_bosses = (async () => {
    const none = { files: {} };
    const [ranks, shared, guide] = await Promise.all([getJSON("latest.json").catch(() => none),
      getJSON("shared.json").catch(() => none), getJSON("guide/all.json.gz").catch(() => ({ bosses: [] }))]);
    const ids = (doc, dir) => Object.keys(doc.files || {}).map((p) => (p.match(new RegExp(`^${dir}/([0-9]+)\\.json\\.gz$`)) || [])[1]).filter(Boolean);
    const ranked = new Set(ids(ranks, "ranks")), pulled = new Set(ids(shared, "shared"));
    const known = new Map();
    for (const b of guide.bosses || []) {
      known.set(String(b.npc), { name: b.name, skills: b.skills, enrage: b.enrage, base: b.npc });
      for (const [v, enrage] of b.variants || []) known.set(String(v), { name: b.name, skills: b.skills, enrage, base: b.npc });
    }
    const npcs = [...new Set([...ranked, ...pulled])];
    const docs = await Promise.all(npcs.map((n) => ranked.has(n) ? loadRanks(n) : null));
    const out = npcs.map((n, i) => {
      const g = known.get(n), d = docs[i];
      return { npc: +n, name: (g && g.name) || (d && d.name) || null, where: (d && d.where) || "",
        skills: g ? g.skills : null, enrage: g ? g.enrage : 0, guide: !!g, ranked: ranked.has(n), pulled: pulled.has(n),
        fights: d ? d.fights : 0, fastest: d && d.fastest && d.fastest[0] ? d.fastest[0].secs : 0 };
    });
    return out.sort((a, b) => (b.fights - a.fights) || String(a.name).localeCompare(String(b.name)));
  })());
}

// how a pull ended, in words. Every pull that ended with the boss alive is a wipe, as Warcraft Logs counts them:
// back to full health, gone without dying (some bosses reset by vanishing) or nobody hitting it any more.
// why: the client's own reason, for a hover
const FAILED = { wipe: "It went back to full health", left: "It reset (vanished without dying)", timeout: "Nobody hit it for a while" };
function failed(result) { return result in FAILED; }
function resultWord(result) {
  return result === "kill" ? "Kill" : failed(result) ? "Wipe" : result === "unfinished" ? "Unfinished" : "No result";
}
function resultWhy(result) { return FAILED[result] || (result === "unfinished" ? "The meter closed during the pull" : ""); }

function mmss(s) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "html") n.innerHTML = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const c of [].concat(kids)) if (c != null) n.append(c);
  return n;
}

// SVG helper (namespaced)
const NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v);
  return n;
}

// Threat tier -> css class / order. 'none' and minor casts are the quiet background.
const TIER = { red: "deadly", orange: "danger", blue: "watch", none: "none", "": "none" };
const TIER_RANK = { deadly: 3, danger: 2, watch: 1, none: 0 };

// -- your settings: theme (dark by default, never an auto-flip), accent, density, class colours, headings.
// Each is remembered in this browser and set on <html> as data-<name>, which style.css reads.
const PREFS = {
  theme: { key: "dm-theme", label: "Theme", def: "dark", opts: [["dark", "Dark"], ["light", "Light"]] },
  accent: { key: "dm-accent", label: "Accent", def: "amber", opts: [["amber", "Amber"], ["aether", "Aether"], ["violet", "Violet"],
    ["crimson", "Crimson"], ["jade", "Jade"], ["silver", "Silver"]], swatch: true },
  density: { key: "dm-density", label: "Tables", def: "cozy", opts: [["cozy", "Comfortable"], ["compact", "Compact"]] },
  cc: { key: "dm-cc", label: "Class colours", def: "on", opts: [["on", "On"], ["off", "Off"]] },
  heads: { key: "dm-heads", label: "Headings", def: "carved", opts: [["carved", "Carved"], ["plain", "Plain"]] },
};
const pref = (name) => localStorage.getItem(PREFS[name].key) || PREFS[name].def;
function setPref(name, v) {
  localStorage.setItem(PREFS[name].key, v);
  document.documentElement.setAttribute(`data-${name}`, v);
}
for (const name of Object.keys(PREFS)) document.documentElement.setAttribute(`data-${name}`, pref(name));

// the header's two buttons: the theme flips at once; the gear opens every setting
addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("theme");
  if (btn) btn.addEventListener("click", () => setPref("theme", pref("theme") === "light" ? "dark" : "light"));
  const gear = document.getElementById("gear");
  if (!gear) return;
  const box = el("div", { class: "prefs", id: "prefs", role: "dialog", "aria-label": "Settings", hidden: "" });
  function draw() {
    box.replaceChildren(el("div", { class: "prefs-hd", text: "Settings" }),
      ...Object.entries(PREFS).map(([name, p]) => el("div", { class: "pref" }, [
        el("span", { class: "pref-k", text: p.label }),
        el("div", { class: "pref-v" + (p.swatch ? " sw" : ""), role: "radiogroup", "aria-label": p.label }, p.opts.map(([v, t]) =>
          el("button", { class: "pref-o" + (pref(name) === v ? " on" : ""), role: "radio", "aria-checked": String(pref(name) === v),
            title: t, "data-v": v, onclick: () => { setPref(name, v); draw(); } }, p.swatch ? [el("i", { class: `swatch a-${v}` }), el("span", { text: t })] : [t]))),
      ])),
      el("p", { class: "prefs-note", text: "Kept in this browser." }));
  }
  draw();
  gear.after(box);
  const open = (on) => { box.hidden = !on; gear.setAttribute("aria-expanded", String(on)); if (on) draw(); };
  gear.addEventListener("click", (e) => { e.stopPropagation(); open(box.hidden); });
  document.addEventListener("click", (e) => { if (!box.hidden && !e.composedPath().includes(box) && e.target.isConnected) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) { open(false); gear.focus(); } });
});

// -- game pictures (assets/game/, made by site/tools/import_art.py; NCSOFT's, see the footer) ---------
// index.json says which exist, so a missing one is a text badge, not a broken image.
const GAME = { bosses: new Set(), skills: new Set(), classes: new Set(), ranks: new Set(), alias: {}, maps: {}, homes: {},
  ready: null, more: null, pics: [], items: {}, mobs: {} };
function loadGameArt() {
  GAME.ready = GAME.ready || fetch("assets/game/index.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
    .then((d) => { for (const k of ["bosses", "skills", "classes", "ranks"]) GAME[k] = new Set(d[k] || []);
      GAME.alias = d.alias || {}; GAME.maps = d.maps || {}; GAME.homes = d.homes || {}; });
  return GAME.ready;
}
// Game servers by name, and the server groups they're in (the hundreds digit of the number, as the game and the client
// count them). The same names are in every group, so a server is shown with its group: "NAE Siel".
const SERVER_GROUPS = [
  { d: 1, name: "NA East", short: "NAE" }, { d: 2, name: "NA West", short: "NAW" }, { d: 3, name: "Europe", short: "EU" },
  { d: 4, name: "Latin America", short: "LA" }, { d: 5, name: "Asia", short: "AS" }, { d: 0, name: "Korea & Taiwan", short: "KR" }];
const SRV = new Map();
let _srv = null;
function loadServers() {
  return _srv || (_srv = fetch("assets/game/field.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
    .then((d) => { for (const [id, n] of d.servers || []) SRV.set(id, n); }));
}
const groupOf = (id) => SERVER_GROUPS.find((g) => g.d === Math.floor(+id / 100) % 10);
function srvLabel(id, long = false) {
  if (id == null || id === "") return "";
  const n = SRV.get(+id), g = groupOf(id);
  return n && g ? `${long ? g.name : g.short} ${n}` : `server ${id}`;
}
// the server group you read boards for ("" for all), kept between visits
const regionPref = { get: () => localStorage.getItem("dm-region") ?? "", set: (v) => localStorage.setItem("dm-region", v) };
function regionSelect(onChange, extra = "") {
  const s = el("select", { class: "srv rg-pick " + extra, "aria-label": "Server group" }, [el("option", { value: "", text: "All regions" }),
    ...SERVER_GROUPS.map((g) => el("option", { value: String(g.d), text: g.name }))]);
  s.value = regionPref.get();
  s.addEventListener("change", () => { regionPref.set(s.value); onChange(s.value); });
  return s;
}
const inRegion = (server, r) => r === "" || (server != null && groupOf(server)?.d === +r);

// gear icons and names, and monsters' portraits: only log pages need them, so only they load them
function loadLookup() {
  GAME.more = GAME.more || fetch("assets/game/lookup.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
    .then((d) => { GAME.pics = d.pics || []; GAME.items = d.items || {}; GAME.mobs = d.mobs || {}; });
  return GAME.more;
}
const gamePic = (folder, name, cls) => el("img", { class: cls, src: `assets/game/${folder}/${name}.webp`, alt: "", loading: "lazy",
  decoding: "async" });
function itemPic(id) {  // a piece of gear's icon, or null
  const it = GAME.items[id];
  return it && GAME.pics[it[0]] ? gamePic("item", GAME.pics[it[0]], "ipic") : null;
}
const itemName = (id) => (GAME.items[id] || [])[1] || "";
const slugOf = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function mobPic(name) {  // a monster's portrait by its name, or null
  const i = GAME.mobs[slugOf(name)];
  return i != null && GAME.pics[i] ? gamePic("mob", GAME.pics[i], "mpic") : null;
}
// The client's rank stone for a placing (emblem.cpp markOf): the first three their own, the rest of the top ten
// one, then by how far up the share they are
function rankKind(place, of) {
  if (place === 1) return "first";
  if (place === 2) return "second";
  if (place === 3) return "third";
  if (place <= 10) return "ten";
  const top = Math.ceil((100 * place) / Math.max(of || place, 1));
  return top <= 1 ? "red" : top <= 5 ? "orange" : top <= 25 ? "gold" : top <= 50 ? "blue" : top <= 75 ? "green" : "iron";
}
const RANK_WORD = { first: "1st", second: "2nd", third: "3rd", ten: "Top 10", red: "Top 1%", orange: "Top 5%", gold: "Top 25%",
  blue: "Top 50%", green: "Top 75%", iron: "Ranked" };
function rankPic(place, of) {  // the stone with the place on it; the number stays text
  const k = rankKind(place, of);
  return el("span", { class: "rk" + (GAME.ranks.has(k) ? " pic" : ""), title: RANK_WORD[k] }, [
    GAME.ranks.has(k) ? gamePic("rank", k, "") : null, el("b", { text: String(place) })]);
}
// Parses, as on Warcraft Logs: where a DPS falls among the ranked kills of the boss by the same class
// (ranks/<npc>.json.gz's P0..P100 for the class, any combat power), 0..100. Null with too few to say.
const RANKS = {};
// a boss's rankings: asked for only when the publisher's list (latest.json) has them, so a boss nobody's ranked on yet
// costs no failed request
const loadRanks = (npc) => RANKS[npc] || (RANKS[npc] = getJSON("latest.json").catch(() => null)
  .then((l) => (l && l.files && !l.files[`ranks/${npc}.json.gz`] ? null : getJSON(`ranks/${npc}.json.gz`))).catch(() => null));
const PARSE_FROM = 5;  // ranked kills of the class before a parse means anything
// power: compare only with the kills of their combat-power bracket (as the client does; Warcraft Logs' item-level parse)
function bracketOf(doc, cls, power, period = "all") {
  return power > 0 && doc ? (doc.groups || []).find((x) => x.cls === cls && x.cp && x.period === period && power >= x.cp[0] && power < x.cp[1]) || null : null;
}
function parseOf(doc, cls, dps, period = "all", power = 0) {
  const g = power > 0 ? bracketOf(doc, cls, power, period)
    : doc && (doc.groups || []).find((x) => x.cls === cls && x.cp === null && x.period === period);
  if (!g || g.n < PARSE_FROM || !(dps > 0)) return null;
  const p = g.p;
  if (dps >= p[100]) return 100;
  if (dps <= p[0]) return 0;
  let k = 0;
  while (k < 99 && p[k + 1] <= dps) k++;
  return Math.floor(k + (p[k + 1] > p[k] ? (dps - p[k]) / (p[k + 1] - p[k]) : 0));
}
// a parse's tier, as Warcraft Logs colours them: grey under 25, green, blue from 50, purple from 75, orange from 95,
// pink at 99, gold at 100. The number always goes with the colour.
function pzTier(pct) {
  return pct >= 100 ? "gold" : pct >= 99 ? "pink" : pct >= 95 ? "orange" : pct >= 75 ? "purple" : pct >= 50 ? "blue" : pct >= 25 ? "green" : "grey";
}
function parseEl(pct, what = "") {
  if (pct == null) return el("span", { class: "parse none", title: "Too few ranked kills of this class to compare", text: "—" });
  return el("span", { class: `parse pz-${pzTier(pct)}`, title: `${what ? what + ": " : ""}better than ${pct}% of ranked kills by this class` }, [
    el("b", { text: String(pct) })]);
}
// where a replay took place: its own map, else the boss's home map (as the client does)
function mapOf(map, npc) {
  const id = map && GAME.maps[map] ? map : GAME.homes[GAME.alias[npc] || npc] || GAME.homes[npc];
  return id && GAME.maps[id] ? { id, rect: GAME.maps[id], src: `assets/game/map/${id}.webp` } : null;
}
function bossPic(npc, extra = "") {
  npc = GAME.alias[npc] || npc;  // another difficulty of a boss: its picture
  return GAME.bosses.has(+npc) ? el("img", { class: `bpic ${extra}`.trim(), src: `assets/game/boss/${+npc}.webp`, alt: "",
    loading: "lazy", decoding: "async" }) : null;
}
function skillPic(id, keepRoom = true) {  // icons are per skill family: the id rounded down to 10,000
  const fam = Math.floor(+id / 10000) * 10000;
  if (GAME.skills.has(fam)) return el("img", { class: "spic", src: `assets/game/skill/${fam}.webp`, alt: "", loading: "lazy",
    decoding: "async" });
  return keepRoom ? el("span", { class: "spic none", "aria-hidden": "true" }) : null;  // the names still line up
}
// A class badge: the emblem when there is one, else two letters. The class's name is its label either way.
// A class's colour (WCL-style), as a --cc custom property for whatever holds its name or bar.
const ccStyle = (name) => name && /^[A-Za-z]+$/.test(name) ? `--cc:var(--c-${name})` : "";
// a class's emblem alone, in its colour for the theme (tabs, on the page's own background): null if there's no picture
function classIcon(name, cls = "tab-ic") {
  return GAME.classes.has(name) ? el("span", { class: `${cls} ci-emb`, "aria-hidden": "true",
    style: `--emb:url("${new URL(`assets/game/class/${name}.webp`, location.href).href}");--cb:var(--c-${name})` }) : null;
}
function classBadge(name, letters, extra = "") {
  const pic = GAME.classes.has(name);
  // the emblem tinted with the class's colour, as the client draws it: the white glyph is a mask over the colour
  const tint = pic ? `;--emb:url("${new URL(`assets/game/class/${name}.webp`, location.href).href}");--cb:var(--cb-${name})` : "";
  return el("span", { class: `ci${pic ? " pic" : ""}${extra ? " " + extra : ""}`, title: name || "", role: "img",
    "aria-label": name || "Unknown class", style: (ccStyle(name) + tint).replace(/^;/, "") || null }, pic
    ? [el("span", { class: "ci-emb", "aria-hidden": "true" })] : [letters || "?"]);
}

// a boss's arena behind a header or a card (the class "art" and --art: style.css draws it under a fade)
function withArt(node, npc, map) {
  const m = mapOf(map, npc);
  if (m) { node.classList.add("art"); node.style.setProperty("--art", `url("${new URL(m.src, location.href).href}")`); }
  return node;
}

// Confidence, as NotMeter grades its class figures: how many ranked kills they stand on.
// A from 250, B from 100, C from 40, D under that (a rough guide only).
const GRADES = [[250, "A"], [100, "B"], [40, "C"], [0, "D"]];
function gradeEl(n) {
  const g = GRADES.find(([m]) => n >= m)[1];
  return el("span", { class: `grade g-${g}`, text: g,
    title: `Confidence ${g}: ${n} ranked kills (A from 250, B from 100, C from 40)` });
}
// A class's week on week (ranks doc "trend"): the same named characters' best DPS this week against last week.
// Up or down only when a sign test says the change is real; otherwise inconclusive. Arrow and number, never colour alone.
function trendEl(t) {
  if (!t) return el("span", { class: "trend none", text: "—", title: "Too few of the same characters ranked both weeks to compare" });
  const sign = t.change > 0 ? "+" : "", ch = `${sign}${t.change}%`;
  const word = t.verdict === "up" ? "Up" : t.verdict === "down" ? "Down" : "Inconclusive";
  return el("span", { class: `trend t-${t.verdict}`,
    title: `${word} week on week: median ${ch} across ${t.n} characters ranked both weeks (${t.up} better, ${t.down} worse)` }, [
    el("i", { "aria-hidden": "true", text: t.verdict === "up" ? "▲" : t.verdict === "down" ? "▼" : "~" }),
    el("span", { text: t.verdict === "inconclusive" ? `${ch}?` : ch })]);
}

// what the parse colours mean
function pzLegend() {
  const tiers = [["grey", "0–24"], ["green", "25–49"], ["blue", "50–74"], ["purple", "75–94"], ["orange", "95–98"], ["pink", "99"], ["gold", "100"]];
  return el("div", { class: "pz-legend" }, [el("span", { text: "Parse colours:" }),
    ...tiers.map(([t, r]) => el("span", { class: `parse pz-${t}` }, [el("b", { text: r })]))]);
}

// characters you follow (your own, your static's): kept in this browser, shown on the home page and in the finder
const FOLLOW_KEY = "dm-follow";
const follows = {
  list() { try { return JSON.parse(localStorage.getItem(FOLLOW_KEY) || "[]"); } catch { return []; } },
  has(server, name) { return follows.list().some((f) => f.server === +server && f.name === name); },
  toggle(server, name, cls) {
    const l = follows.list(), i = l.findIndex((f) => f.server === +server && f.name === name);
    if (i >= 0) l.splice(i, 1); else l.unshift({ server: +server, name, cls: cls || "" });
    localStorage.setItem(FOLLOW_KEY, JSON.stringify(l.slice(0, 24)));
    dispatchEvent(new Event("dm-follow"));
    return i < 0;
  },
};
function followBtn(server, name, cls, extra = "") {
  const b = el("button", { class: "follow " + extra, type: "button" });
  const paint = () => { const on = follows.has(server, name); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "★ Following" : "☆ Follow"; b.title = on ? "Stop following" : "Follow: their latest logs on the home page"; };
  b.addEventListener("click", () => { follows.toggle(server, name, cls); });
  addEventListener("dm-follow", () => { if (b.isConnected) paint(); });
  paint();
  return b;
}
