// Share cards: a parse as a 1200x630 picture (the size Discord, X and Reddit preview), drawn here on a canvas from
// the game's art already on the site: the boss, the class emblem in its colour, DPS and the parse in its tier's
// colour. Copy it straight into a chat, or save it. Nothing leaves the browser.
(function () {
  "use strict";
  const W = 1200, H = 630;
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const load = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.decoding = "async";
    i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  const fonts = () => Promise.all(["700 40px Cinzel", "600 40px Cinzel", "400 20px Inter", "700 20px Inter"].map((f) => document.fonts.load(f).catch(() => null)));

  function fit(ctx, text, max) {  // shorten with an ellipsis to fit max px
    if (ctx.measureText(text).width <= max) return text;
    let s = text; while (s.length > 1 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
    return s + "…";
  }
  function tinted(img, color, size) {  // the class emblem's white glyph, in the class's colour
    const c = document.createElement("canvas"); c.width = c.height = size;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0, size, size);
    x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, size, size);
    return c;
  }
  const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };

  // d: {boss: {npc, name}, place, result ("Kill"...), secs, when (ms), name, cls (class name), server (label), dps, hps,
  //     parse, week, bracket: {pct, range}, rank: [i, n], cp, link}
  async function draw(d) {
    await fonts();
    if (d.kind === "profile") return drawProfile(d);
    const npc = d.boss && (GAME.alias[d.boss.npc] || d.boss.npc);
    const [boss, emb, logo] = await Promise.all([
      load(npc && GAME.bosses.has(+npc) ? `assets/game/boss/${+npc}.webp` : null),
      load(d.cls && GAME.classes.has(d.cls) ? `assets/game/class/${d.cls}.webp` : null),
      load("assets/brand/app-64.png")]);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const ink = "#f2f2f3", muted = "#a2a2ab", faint = "#6c6c75", accent = css("--accent", "#e8a33d");
    const cc = (d.cls && css(`--c-${d.cls}`, "")) || accent;

    // the ground: near black, the boss's portrait large on the right, fading into it
    ctx.fillStyle = "#0b0b0c"; ctx.fillRect(0, 0, W, H);
    if (boss) {
      const s = H * 1.15, x = W - s + 90, y = (H - s) / 2;
      ctx.globalAlpha = 0.45; ctx.drawImage(boss, x, y, s, s); ctx.globalAlpha = 1;
      const g = ctx.createLinearGradient(x, 0, x + s * 0.7, 0);
      g.addColorStop(0, "#0b0b0c"); g.addColorStop(1, "rgba(11,11,12,0)");
      ctx.fillStyle = g; ctx.fillRect(x - 1, 0, s * 0.7 + 1, H);
    }
    const vg = ctx.createLinearGradient(0, H - 220, 0, H);  // the foot, for the numbers to sit on
    vg.addColorStop(0, "rgba(11,11,12,0)"); vg.addColorStop(1, "rgba(11,11,12,.92)");
    ctx.fillStyle = vg; ctx.fillRect(0, H - 220, W, 220);
    // a band of the class's colour down the left edge
    ctx.fillStyle = cc; ctx.fillRect(0, 0, 8, H);

    const L = 64;
    // the brand
    if (logo) ctx.drawImage(logo, L, 46, 36, 36);
    ctx.fillStyle = ink; ctx.font = "700 24px Cinzel"; ctx.textBaseline = "middle"; ctx.fillText("DisMeter", L + 48, 65);
    const bw = ctx.measureText("DisMeter").width;
    ctx.fillStyle = faint; ctx.font = "500 15px Inter"; ctx.fillText("AION 2 COMBAT LOGS", L + 48 + bw + 16, 66);

    // the boss and the pull
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = ink; ctx.font = "700 54px Cinzel"; ctx.fillText(fit(ctx, d.boss ? d.boss.name : "Combat log", 760), L, 170);
    const sub = [d.place, d.result, d.secs ? mmss(d.secs) : null, d.when ? new Date(d.when).toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" }) : null].filter(Boolean).join("  ·  ");
    ctx.fillStyle = muted; ctx.font = "500 22px Inter"; ctx.fillText(fit(ctx, sub, 760), L, 210);

    // who
    const ey = 262;
    if (emb) ctx.drawImage(tinted(emb, cc, 128), L, ey, 64, 64);
    const nx = L + (emb ? 82 : 0);
    ctx.fillStyle = cc; ctx.font = "700 48px Inter"; ctx.fillText(fit(ctx, d.name || "Anonymous", 640), nx, ey + 42);
    ctx.fillStyle = muted; ctx.font = "500 20px Inter";
    ctx.fillText(fit(ctx, [d.cls, d.server, d.cp ? `${num(d.cp)} CP` : null].filter(Boolean).join("  ·  "), 640), nx, ey + 72);

    // the numbers: DPS, then the parses as tier-coloured tiles
    const by = 440;
    const stat = (x, label, value, color, w) => {
      ctx.fillStyle = faint; ctx.font = "600 15px Inter"; ctx.fillText(label.toUpperCase(), x, by);
      const lw = ctx.measureText(label.toUpperCase()).width;
      ctx.fillStyle = color; ctx.font = "800 64px Inter"; ctx.fillText(value, x, by + 66);
      return x + Math.max(w || 0, lw, ctx.measureText(value).width) + 48;
    };
    let x = L;
    if (d.dps) x = stat(x, "DPS", num(d.dps), ink);
    else if (d.hps) x = stat(x, "HPS", num(d.hps), ink);
    const tier = (p) => css(`--pz-${pzTier(p)}`, ink);
    if (d.parse != null) x = stat(x, "Parse", String(d.parse), tier(d.parse), 70);
    if (d.week != null) x = stat(x, "This week", String(d.week), tier(d.week), 70);
    if (d.bracket && d.bracket.pct != null) x = stat(x, d.bracket.range ? `At ${d.bracket.range} CP` : "Same CP", String(d.bracket.pct), tier(d.bracket.pct), 70);
    if (d.rank && x < W - 160) stat(x, "In group", `#${d.rank[0]}`, ink);

    // the foot: where to find it
    ctx.fillStyle = faint; ctx.font = "500 17px Inter";
    ctx.fillText(fit(ctx, d.link || location.host, W - 2 * L - 300), L, H - 36);
    ctx.textAlign = "right"; ctx.fillText("Unofficial · Aion 2 art © NCSOFT", W - L, H - 36); ctx.textAlign = "left";
    return c;
  }

  // a character's card: who, their performance averages, and their best parse on up to five bosses
  async function drawProfile(d) {
    const bosses = (d.bosses || []).slice(0, 5);
    const pics = await Promise.all(bosses.map((b) => { const n = GAME.alias[b.npc] || b.npc; return load(GAME.bosses.has(+n) ? `assets/game/boss/${+n}.webp` : null); }));
    const [emb, logo] = await Promise.all([load(d.cls && GAME.classes.has(d.cls) ? `assets/game/class/${d.cls}.webp` : null), load("assets/brand/app-64.png")]);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const ink = "#f2f2f3", muted = "#a2a2ab", faint = "#6c6c75", accent = css("--accent", "#e8a33d");
    const cc = (d.cls && css(`--c-${d.cls}`, "")) || accent, tier = (p) => css(`--pz-${pzTier(p)}`, ink);
    ctx.fillStyle = "#0b0b0c"; ctx.fillRect(0, 0, W, H);
    if (emb) { ctx.globalAlpha = 0.07; ctx.drawImage(tinted(emb, cc, 512), -60, 140, 520, 520); ctx.globalAlpha = 1; }  // the emblem, huge and faint
    ctx.fillStyle = cc; ctx.fillRect(0, 0, 8, H);
    const L = 64;
    if (logo) ctx.drawImage(logo, L, 46, 36, 36);
    ctx.fillStyle = ink; ctx.font = "700 24px Cinzel"; ctx.textBaseline = "middle"; ctx.fillText("DisMeter", L + 48, 65);
    const bw = ctx.measureText("DisMeter").width;
    ctx.fillStyle = faint; ctx.font = "500 15px Inter"; ctx.fillText("AION 2 COMBAT LOGS", L + 48 + bw + 16, 66);
    ctx.textBaseline = "alphabetic";
    // who
    if (emb) ctx.drawImage(tinted(emb, cc, 160), L, 128, 80, 80);
    const nx = L + (emb ? 100 : 0);
    ctx.fillStyle = cc; ctx.font = "700 52px Inter"; ctx.fillText(fit(ctx, d.name, 470 - (nx - L)), nx, 180);
    ctx.fillStyle = muted; ctx.font = "500 20px Inter";
    ctx.fillText(fit(ctx, [d.cls, d.server].filter(Boolean).join("  ·  "), 470 - (nx - L)), nx, 212);
    if (d.legion || d.cp) { ctx.fillStyle = faint; ctx.font = "500 18px Inter"; ctx.fillText(fit(ctx, [d.legion ? `⚑ ${d.legion}` : null, d.cp ? `${num(d.cp)} CP` : null].filter(Boolean).join("  ·  "), 470), L, 262); }
    // the averages
    const avg = (y, label, v) => {
      ctx.fillStyle = faint; ctx.font = "600 15px Inter"; ctx.fillText(label.toUpperCase(), L, y);
      ctx.fillStyle = tier(Math.floor(v)); ctx.font = "800 72px Inter"; ctx.fillText(v.toFixed(1), L, y + 74);
    };
    if (d.bpa != null) avg(342, "Best perf. average", d.bpa);
    if (d.mpa != null) { const x0 = L + 240; ctx.save(); ctx.translate(x0 - L, 0); avg(342, "Median perf. average", d.mpa); ctx.restore(); }
    // the bosses, on the right
    const R = 600, rw = W - R - L, rh = 78;
    ctx.fillStyle = faint; ctx.font = "600 15px Inter"; ctx.fillText("BEST PARSE ON EACH BOSS", R, 120);
    bosses.forEach((b, i) => {
      const y = 140 + i * rh;
      ctx.fillStyle = "#151518"; rr(ctx, R, y, rw, rh - 10, 12); ctx.fill();
      if (pics[i]) { ctx.save(); rr(ctx, R + 10, y + 9, 50, 50, 9); ctx.clip(); ctx.drawImage(pics[i], R + 10, y + 9, 50, 50); ctx.restore(); }
      ctx.fillStyle = ink; ctx.font = "600 21px Inter"; ctx.fillText(fit(ctx, b.name, rw - 190), R + 76, y + 31);
      ctx.fillStyle = muted; ctx.font = "500 15px Inter"; ctx.fillText(b.dps ? `${num(b.dps)} DPS` : "", R + 76, y + 53);
      ctx.textAlign = "right"; ctx.fillStyle = b.parse != null ? tier(b.parse) : faint; ctx.font = "800 40px Inter";
      ctx.fillText(b.parse != null ? String(b.parse) : "—", R + rw - 18, y + 49); ctx.textAlign = "left";
    });
    if (!bosses.length) { ctx.fillStyle = muted; ctx.font = "500 20px Inter"; ctx.fillText("No ranked kills yet", R, 170); }
    ctx.fillStyle = faint; ctx.font = "500 17px Inter";
    ctx.fillText(fit(ctx, d.link || location.host, 520), L, H - 36);
    ctx.textAlign = "right"; ctx.fillText("Unofficial · Aion 2 art © NCSOFT", W - L, H - 36); ctx.textAlign = "left";
    return c;
  }

  const blobOf = (c) => new Promise((ok) => c.toBlob(ok, "image/png"));

  // the preview, with copy and save
  async function open(d, file = "dismeter-parse") {
    const back = el("div", { class: "sh-back", role: "dialog", "aria-modal": "true", "aria-label": "Share card" });
    const close = () => { back.remove(); removeEventListener("keydown", esc); };
    const esc = (e) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", esc);
    back.addEventListener("click", (e) => { if (e.target === back) close(); });
    const box = el("div", { class: "sh-box" }, [el("div", { class: "sh-hd" }, [el("b", { text: "Share card" }),
      el("span", { class: "muted", text: "1200 × 630, the size chats and socials preview" }), el("span", { class: "spacer" }),
      el("button", { class: "al-x", type: "button", "aria-label": "Close", text: "×", onclick: close })]),
    el("p", { class: "muted", text: "Drawing…" })]);
    back.append(box); document.body.append(back);
    const c = await draw(d), blob = await blobOf(c), url = URL.createObjectURL(blob);
    const said = el("span", { class: "muted sh-said", role: "status" });
    const copyable = !!(navigator.clipboard && window.ClipboardItem);
    box.replaceChildren(box.firstChild, el("img", { class: "sh-img", src: url, alt: `Share card: ${d.name || "a player"} on ${d.boss ? d.boss.name : "a boss"}` }),
      el("div", { class: "sh-acts" }, [
        copyable ? el("button", { class: "btn-acc", type: "button", text: "Copy image", onclick: async () => {
          try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); said.textContent = "Copied: paste it into Discord"; }
          catch { said.textContent = "Your browser wouldn't copy it: save it instead"; } } }) : null,
        el("a", { class: copyable ? "seg-b" : "btn-acc", href: url, download: `${file}.png`, text: "Save PNG" }),
        d.link ? el("button", { class: "seg-b", type: "button", text: "Copy link", onclick: async () => {
          try { await navigator.clipboard.writeText(d.link); said.textContent = "Link copied"; } catch { said.textContent = d.link; } } }) : null,
        said]));
  }

  function button(get, label = "Share card") {
    return el("button", { class: "seg-b sh-btn", type: "button", title: "A picture of this parse to paste into Discord", onclick: async (e) => {
      e.preventDefault(); const d = await get(); if (d) open(d.card, d.file); } }, [
      el("span", { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' }),
      label]);
  }

  window.DMShare = { draw, open, button };
})();
