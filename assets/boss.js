// Boss-mechanics replay: a scrubber over a real pull's observed cast timeline, the boss HP curve,
// phase markers, and what kills groups. Playback machinery here is the reusable base for full replays.
(async function () {
  const app = document.getElementById("app");
  const tip = document.getElementById("tip");
  const npc = new URLSearchParams(location.search).get("npc");
  if (!npc) { app.append(el("p", { class: "muted", text: "No boss chosen." })); return; }

  let guide, shared, entry;
  try {
    // all.json maps every difficulty variant to its base guide; rankings/pulls are keyed by variant npc
    const [all] = await Promise.all([getJSON("guide/all.json.gz"), loadGameArt()]);
    entry = all.bosses.find((b) => b.npc == npc || (b.variants || []).some((v) => v[0] == npc));
    const base = entry ? entry.npc : npc;
    [guide, shared] = await Promise.all([getJSON(`guide/${base}.json.gz`), getJSON(`shared/${npc}.json.gz`)]);
  } catch (e) {
    app.append(el("p", { class: "muted", text: `Couldn't load this boss: ${e.message}` }));
    return;
  }
  // enrage is per variant; the guide file carries the shared phases, skills and mechanics
  const variant = entry && (entry.variants || []).find((v) => v[0] == npc);
  guide.enrage = variant ? variant[1] : (entry ? entry.enrage : guide.enrage || 0);
  if (entry) guide.name = entry.name;
  const crumb = document.getElementById("crumb-link");
  if (crumb) { crumb.textContent = guide.name; crumb.href = `index.html#/boss/${npc}`; }
  document.title = `${guide.name} — DisMeter`;

  // skill id -> info (from the curated guide)
  const skillOf = new Map();
  for (const s of guide.skills) for (const id of s.ids)
    skillOf.set(id, { name: s.name, do: s.do, onYou: s.onYou, tier: TIER[s.color] || "none", minor: s.minor });
  const info = (id) => skillOf.get(id) || { name: `Skill ${id}`, do: "", onYou: "", tier: "none", minor: true };

  const deaths = shared.deaths || { pulls: 0, wipes: 0, moves: [] };
  const killsBySkill = new Map(deaths.moves.map((m) => [m[0], m[1]]));  // skill -> deaths
  const fights = (shared.fights || []).map((f, i) => ({ ...f, i, casts: [...f.casts].sort((a, b) => a[2] - b[2]) }));
  const kills = fights.filter((f) => f.kill);
  const killTimes = kills.map((f) => f.secs).sort((a, b) => a - b);
  const medianKill = killTimes.length ? killTimes[Math.floor(killTimes.length / 2)] : 0;

  // ---- header + tiles ----
  app.append(
    el("div", { class: "boss-head" }, [
      bossPic(npc, "head-pic") || bossPic(entry && entry.npc, "head-pic"),
      el("div", {}, [
        el("h1", { text: guide.name }),
        el("div", { class: "where", text: "Boss mechanics · learned from players' pulls" }),
      ]),
      guide.enrage ? el("span", { class: "badge enrage", html: `⏱ Enrage ${mmss(guide.enrage)}` }) : null,
    ])
  );
  const killPct = fights.length ? Math.round((kills.length / fights.length) * 100) : 0;
  app.append(el("div", { class: "tiles" }, [
    tile("Pulls seen", String(deaths.pulls || fights.length)),
    tile("Kill rate", `${killPct}<small>%</small>`),
    tile("Wipes", String(deaths.wipes)),
    tile("Median kill", medianKill ? mmss(medianKill) : "—"),
    guide.enrage ? tile("Enrage", mmss(guide.enrage)) : null,
  ]));

  // ---- fight picker + transport ----
  let cur = kills.find((f) => f.secs === medianKill) || fights[0];
  const sel = el("select", { onchange: (e) => pick(fights[+e.target.value]) });
  fights.forEach((f) => sel.append(el("option", { value: f.i, text: `${f.kill ? "Kill" : "Wipe"} ${f.i + 1} · ${mmss(f.secs)} · ${f.casts.length} casts` })));

  const playBtn = el("button", { class: "play", "aria-label": "Play", text: "▶" });
  const clock = el("div", { class: "clock" });
  const speeds = el("div", { class: "speeds" });
  let speed = 1;
  [0.5, 1, 2, 4].forEach((s) => speeds.append(el("button", {
    text: `${s}×`, class: s === speed ? "on" : "", onclick: (e) => {
      speed = s; [...speeds.children].forEach((b) => b.classList.toggle("on", b === e.target));
    },
  })));

  const tlPanel = el("div", { class: "panel" }, [
    el("div", { class: "hd" }, [el("span", { text: "Pull timeline" }), el("span", { class: "sub", text: "drag the playhead · hover a cast" })]),
    el("div", { class: "bd" }, [
      el("div", { class: "picker" }, [el("label", { text: "Pull" }), sel]),
      el("div", { class: "transport" }, [playBtn, clock, speeds]),
      el("div", { class: "timeline", id: "tl" }),
      el("div", { class: "now", id: "now" }),
      el("div", { class: "legend" }, [
        legendItem("deadly", "◆", "Deadly — can wipe"),
        legendItem("danger", "●", "Dangerous — react"),
        legendItem("watch", "○", "Watch"),
        el("span", { class: "it", html: `<span class="sw" style="color:var(--hp)">▬</span> Boss HP` }),
        el("span", { class: "it", html: `<span class="sw" style="color:var(--deadly)">▲</span> Has killed groups` }),
      ]),
    ]),
  ]);

  // ---- what kills you ----
  const killPanel = el("div", { class: "panel" }, [
    el("div", { class: "hd" }, [el("span", { text: "What kills groups" }), el("span", { class: "sub", text: `across ${deaths.pulls} pulls` })]),
    el("div", { class: "bd" }, [el("div", { class: "kill-row", id: "kills" })]),
  ]);

  // ---- mechanics ----
  const mechPanel = guide.mechanics && guide.mechanics.length ? el("div", { class: "panel" }, [
    el("div", { class: "hd" }, [el("span", { text: "Mechanics" })]),
    el("div", { class: "bd" }, [el("div", { class: "mech", id: "mech" })]),
  ]) : null;

  app.append(el("div", { class: "grid" }, [tlPanel, killPanel, mechPanel].filter(Boolean)));
  renderKills();
  renderMech();

  // ---- timeline geometry ----
  const VW = 1000, VH = 320, padL = 46, padR = 18, padT = 14;
  const hpTop = padT, hpBot = 150, castBase = 250, axisY = 288;
  const plotR = VW - padR;
  let axisMax = 1, X = (t) => padL + (t / axisMax) * (plotR - padL);
  const Y = (pct) => hpTop + (1 - pct / 100) * (hpBot - hpTop);
  const tierH = { deadly: 74, danger: 54, watch: 38, none: 22 };

  let t = 0, playing = false, raf = 0, last = 0;
  const tlHost = document.getElementById("tl");
  let svg, playhead, nowBox = document.getElementById("now");

  function hpSeries(f) {
    const pts = [[0, 100]];
    for (const c of f.casts) pts.push([c[2], Math.max(0, Math.min(100, c[4] / 10))]);
    pts.push([f.secs, f.kill ? 0 : (f.casts.length ? f.casts[f.casts.length - 1][4] / 10 : 0)]);
    return pts;
  }
  function hpAt(f, time) {
    const pts = hpSeries(f);
    for (let i = 1; i < pts.length; i++) {
      if (time <= pts[i][0]) {
        const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
        const k = t1 === t0 ? 0 : (time - t0) / (t1 - t0);
        return v0 + (v1 - v0) * k;
      }
    }
    return pts[pts.length - 1][1];
  }
  function crossTime(f, pct) {  // first time HP drops to/below pct
    const pts = hpSeries(f);
    for (let i = 1; i < pts.length; i++) {
      const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
      if (v0 >= pct && v1 <= pct) {
        const k = v0 === v1 ? 0 : (v0 - pct) / (v0 - v1);
        return t0 + (t1 - t0) * k;
      }
    }
    return null;
  }

  function draw() {
    axisMax = cur.secs;
    const phases = (guide.hp || []).map(([pct, note]) => ({ pct, note, t: crossTime(cur, pct) })).filter((p) => p.t != null);
    svg = svgEl("svg", { viewBox: `0 0 ${VW} ${VH}`, role: "img", "aria-label": `${guide.name} pull timeline` });

    // grid + time axis
    const grid = svgEl("g", { class: "tl-grid" });
    const axis = svgEl("g", { class: "tl-axis" });
    const step = axisMax > 180 ? 60 : 30;
    for (let s = 0; s <= axisMax + 0.1; s += step) {
      grid.append(svgEl("line", { x1: X(s), y1: hpTop, x2: X(s), y2: axisY }));
      axis.append(text(X(s), axisY + 14, mmss(s), "middle"));
    }
    // HP gridlines 0/50/100
    [0, 50, 100].forEach((p) => {
      grid.append(svgEl("line", { x1: padL, y1: Y(p), x2: plotR, y2: Y(p) }));
      axis.append(text(padL - 6, Y(p) + 3, `${p}%`, "end"));
    });
    svg.append(grid, axis);

    // HP area + line
    const pts = hpSeries(cur).map(([tt, v]) => [X(tt), Y(v)]);
    let d = `M ${pts[0][0]} ${hpBot} `;
    pts.forEach((p) => (d += `L ${p[0]} ${p[1]} `));
    d += `L ${pts[pts.length - 1][0]} ${hpBot} Z`;
    svg.append(svgEl("path", { class: "hp-area", d }));
    svg.append(svgEl("path", { class: "hp-line", d: "M " + pts.map((p) => `${p[0]} ${p[1]}`).join(" L ") }));

    // phases
    const pg = svgEl("g", { class: "phase" });
    phases.forEach((p) => {
      pg.append(svgEl("line", { x1: X(p.t), y1: hpTop, x2: X(p.t), y2: castBase }));
      pg.append(text(X(p.t) + 4, hpTop + 11, `${p.pct}%`, "start"));
    });
    svg.append(pg);

    // enrage (only if reached within this pull)
    if (guide.enrage && guide.enrage <= axisMax) {
      const g = svgEl("g", { class: "enrage-line" });
      g.append(svgEl("line", { x1: X(guide.enrage), y1: hpTop, x2: X(guide.enrage), y2: axisY }));
      g.append(text(X(guide.enrage) - 4, hpTop + 11, "ENRAGE", "end"));
      svg.append(g);
    }

    // casts — selective labels, status shape as secondary encoding
    const cg = svgEl("g");
    let lastLabelX = -999;
    cur.casts.forEach((c) => {
      const d = info(c[1]);
      const tier = d.tier, x = X(c[2]), h = tierH[tier], top = castBase - h;
      const g = svgEl("g", { class: `cast ${tier}` });
      g.append(svgEl("line", { class: "stem", x1: x, y1: castBase, x2: x, y2: top }));
      g.append(mark(tier, x, top));
      if (killsBySkill.has(c[1])) g.append(text(x, top - 9, "▲", "middle"));  // has killed groups
      // selective direct label: deadly always; others if room
      const want = tier === "deadly" || tier === "danger";
      if (want && !d.minor && x - lastLabelX > 78 && x > padL + 60 && x < plotR - 44) {
        g.append(text(x, top - (killsBySkill.has(c[1]) ? 20 : 11), d.name.replace(/\s*\(.*\)/, ""), "middle", "lbl"));
        lastLabelX = x;
      }
      g.addEventListener("pointerenter", (e) => showTip(e, c, d));
      g.addEventListener("pointermove", moveTip);
      g.addEventListener("pointerleave", hideTip);
      cg.append(g);
    });
    svg.append(cg);

    // playhead
    playhead = svgEl("g", { class: "playhead" });
    playhead.append(svgEl("line", { x1: X(t), y1: hpTop - 2, x2: X(t), y2: axisY }));
    playhead.append(svgEl("circle", { class: "grab", cx: X(t), cy: hpTop - 2, r: 5 }));
    svg.append(playhead);

    tlHost.replaceChildren(svg);
    bindScrub();
    tick(true);
  }

  function mark(tier, x, y) {
    if (tier === "deadly") return svgEl("rect", { class: "mk", x: x - 5, y: y - 5, width: 10, height: 10, transform: `rotate(45 ${x} ${y})` });
    return svgEl("circle", { class: "mk", cx: x, cy: y, r: tier === "none" ? 3 : 5 });
  }
  function text(x, y, s, anchor, cls) {
    const t = svgEl("text", { x, y, "text-anchor": anchor || "start" });
    if (cls) t.setAttribute("class", cls);
    t.textContent = s;
    return t;
  }

  // ---- playhead interaction ----
  function bindScrub() {
    const rect = () => svg.getBoundingClientRect();
    const toT = (clientX) => {
      const r = rect();
      const vx = ((clientX - r.left) / r.width) * VW;
      return Math.max(0, Math.min(axisMax, ((vx - padL) / (plotR - padL)) * axisMax));
    };
    let drag = false;
    const down = (e) => { drag = true; stop(); t = toT(e.clientX); tick(); svg.setPointerCapture(e.pointerId); };
    const move = (e) => { if (drag) { t = toT(e.clientX); tick(); } };
    const up = () => { drag = false; };
    svg.addEventListener("pointerdown", down);
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up);
  }

  function tick(redrawHead) {
    if (playhead) { const x = X(t); playhead.children[0].setAttribute("x1", x); playhead.children[0].setAttribute("x2", x); playhead.children[1].setAttribute("cx", x); }
    clock.innerHTML = `${mmss(t)} <span class="sep">/</span> ${mmss(cur.secs)}`;
    // dim casts after the playhead
    if (svg) svg.querySelectorAll(".cast").forEach((g, i) => g.classList.toggle("dim", cur.casts[i][2] > t + 0.05));
    renderNow();
    if (redrawHead) {}
  }

  function renderNow() {
    const hp = hpAt(cur, t);
    const phases = (guide.hp || []).map(([pct, note]) => ({ pct, note, t: crossTime(cur, pct) })).filter((p) => p.t != null && p.t <= t);
    const phase = phases.length ? phases[phases.length - 1] : null;
    // active cast = last started whose cast window covers t; else most recent; next = first after t
    let active = null, next = null;
    for (const c of cur.casts) {
      if (c[2] <= t) active = c;
      else { next = c; break; }
    }
    const activeOn = active && (t <= active[2] + Math.max(1, active[3]));
    const a = active ? info(active[1]) : null;
    nowBox.replaceChildren(
      ...kv("Boss HP", `<span class="big">${hp.toFixed(0)}%</span>`),
      ...kv("Phase", phase ? phase.note : "<span class='muted'>opening</span>"),
      ...kv(activeOn ? "Casting now" : "Last cast", a ? `<b>${a.name}</b>${a.do ? ` — <span class="do">${a.do}</span>` : ""}${activeOn && a.onYou ? `<div class="onyou">${a.onYou}</div>` : ""}` : "<span class='muted'>—</span>"),
      ...kv("Next", next ? `${info(next[1]).name} <span class="muted">in ${(next[2] - t).toFixed(0)}s</span>` : "<span class='muted'>—</span>"),
    );
  }
  function kv(k, vHtml) { return [el("div", { class: "k", text: k }), el("div", { html: vHtml })]; }

  // ---- playback ----
  function play() { if (playing) return stop(); playing = true; playBtn.textContent = "❚❚"; last = performance.now(); raf = requestAnimationFrame(step); }
  function stop() { playing = false; playBtn.textContent = "▶"; cancelAnimationFrame(raf); }
  function step(now) {
    const dt = (now - last) / 1000; last = now;
    t = Math.min(cur.secs, t + dt * speed);
    tick();
    if (t >= cur.secs) return stop();
    raf = requestAnimationFrame(step);
  }
  playBtn.addEventListener("click", play);

  function pick(f) { stop(); cur = f; t = 0; draw(); }

  // ---- tooltip ----
  function showTip(e, c, d) {
    const hp = (c[4] / 10).toFixed(0);
    tip.innerHTML = `<div class="tt"><span style="color:var(--${d.tier})">${d.tier === "deadly" ? "◆" : d.tier === "danger" ? "●" : "○"}</span>${d.name}</div>`
      + `<div class="row">at <b>${mmss(c[2])}</b> · boss <b>${hp}%</b>${c[3] ? ` · ${c[3]}s cast` : ""}</div>`
      + (d.do ? `<div class="row">${d.do}</div>` : "")
      + (killsBySkill.has(c[1]) ? `<div class="row" style="color:var(--deadly)">▲ ${killsBySkill.get(c[1])} deaths across pulls</div>` : "")
      + (d.onYou ? `<div class="onyou">${d.onYou}</div>` : "");
    tip.classList.add("on"); moveTip(e);
  }
  function moveTip(e) {
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + pad, y = e.clientY + pad;
    if (x + w > innerWidth) x = e.clientX - w - pad;
    if (y + h > innerHeight) y = e.clientY - h - pad;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  function hideTip() { tip.classList.remove("on"); }

  // ---- side panels ----
  function renderKills() {
    const host = document.getElementById("kills");
    if (!deaths.moves.length) { host.append(el("p", { class: "muted", text: "No deaths reported yet." })); return; }
    const max = Math.max(...deaths.moves.map((m) => m[1]));
    for (const [skill, d, pulls, wipesEnded] of deaths.moves) {
      const nm = info(skill).name;
      host.append(el("div", { class: "kbar" }, [
        el("div", { class: "nm", text: nm }),
        el("div", { class: "track" }, [el("div", { class: "fill", style: `width:${Math.round((d / max) * 100)}%` })]),
        el("div", { class: "n", html: `<b>${d}</b> deaths · ${pulls} pulls${wipesEnded ? ` · <span class="wipe-flag">${wipesEnded} wipes</span>` : ""}` }),
      ]));
    }
  }
  function renderMech() {
    if (!mechPanel) return;
    const host = document.getElementById("mech");
    for (const m of guide.mechanics) {
      const tier = TIER[m.color] || "none";
      const card = el("div", { class: `mcard ${tier}` }, [
        el("div", { class: "t" }, [el("span", { text: m.title }), m.at && m.at.length ? el("span", { class: "pct", text: m.at.map((p) => `${p}%`).join(", ") }) : null]),
        m.do ? el("div", { class: "do", text: m.do }) : null,
      ]);
      if (m.more) {
        const more = el("div", { class: "more", text: m.more });
        const tog = el("span", { class: "toggle", text: "More ▾", onclick: () => { card.classList.toggle("open"); tog.textContent = card.classList.contains("open") ? "Less ▴" : "More ▾"; } });
        card.append(tog, more);
      }
      host.append(card);
    }
  }

  function tile(k, vHtml) { return el("div", { class: "tile" }, [el("div", { class: "k", text: k }), el("div", { class: "v", html: vHtml })]); }
  function legendItem(tier, glyph, label) { return el("span", { class: "it" }, [el("span", { class: "sw", html: `<span style="color:var(--${tier})">${glyph}</span>` }), el("span", { text: label })]); }

  draw();
  addEventListener("resize", () => { if (svg) tick(); });
})();
