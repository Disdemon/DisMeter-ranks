// Boss alarms: a bell beside a scheduled boss (Watcher Kaira, Nahma...) or a field boss with a known respawn rings a few
// minutes before it: a desktop notification (through the service worker, so it shows on phones too), a banner on the
// page and a chime. All in this browser (localStorage); nothing goes to the server. Works while a DisMeter tab is open.
// Also the schedule as a calendar file (.ics), for Google, Apple or Outlook calendars.
(function () {
  "use strict";
  const KEY = "dm-alarms", FIRED = "dm-alarms-fired", LEADS = [1, 3, 5, 10, 15, 30];
  const read = () => { try { return { on: {}, lead: 5, sound: true, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { on: {}, lead: 5, sound: true }; } };
  const save = (s) => { localStorage.setItem(KEY, JSON.stringify(s)); dispatchEvent(new Event("dm-alarms")); };
  const isOn = (key) => !!read().on[key];

  // -- the bell: key "ev:<event id>" for the timetable's, "fb:<boss code>" for a field boss
  function bell(key, name, cls = "") {
    const b = el("button", { class: "bell " + cls, type: "button" });
    const paint = () => {
      const on = isOn(key); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      b.title = on ? `Alarm on: ${read().lead} min before ${name}. Click to turn it off` : `Ring ${read().lead} min before ${name}`;
      b.setAttribute("aria-label", b.title); b.innerHTML = on ? ICON_ON : ICON_OFF; };
    b.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const s = read();
      if (s.on[key]) delete s.on[key]; else { s.on[key] = name; ask(); unlock(); }
      save(s); toast(s.on[key] ? `Alarm set: ${s.lead} min before ${name}` : `Alarm off: ${name}`, true);
    });
    b._paint = paint;  // one listener repaints every bell on the page (rows that redraw each second make new ones)
    paint();
    return b;
  }
  const ICON_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  const ICON_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" fill="currentColor"/><path d="M10 20a2 2 0 0 0 4 0M3 9a9 9 0 0 1 3-5M21 9a9 9 0 0 0-3-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  function ask() { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {}); }

  // -- the settings line: how long before, sound, a test, the calendar
  function controls() {
    const s = read();
    const lead = el("select", { class: "srv al-lead", "aria-label": "Ring how long before" }, LEADS.map((m) => el("option", { value: m, text: `${m} min before` })));
    lead.value = String(s.lead);
    lead.addEventListener("change", () => { const x = read(); x.lead = +lead.value; save(x); });
    const snd = el("label", { class: "al-snd" }, [el("input", { type: "checkbox", checked: s.sound ? "" : null }), el("span", { text: "Sound" })]);
    snd.firstChild.addEventListener("change", (e) => { const x = read(); x.sound = e.target.checked; save(x); if (x.sound) chime(); });
    const count = el("span", { class: "muted al-count" });
    const paint = () => { const n = Object.keys(read().on).length; count.textContent = n ? `${n} alarm${n === 1 ? "" : "s"} on` : "No alarms yet: click a bell"; };
    addEventListener("dm-alarms", paint); paint();
    const perm = el("span", { class: "al-perm" });
    const paintPerm = () => {
      const p = "Notification" in window ? Notification.permission : "unsupported";
      perm.replaceChildren(p === "denied" ? el("span", { class: "muted", text: "Notifications are blocked for this site: banners and sound only" })
        : p === "default" ? el("button", { class: "seg-b", type: "button", text: "Allow notifications", onclick: () => Notification.requestPermission().then(paintPerm) }) : "");
    };
    paintPerm();
    return el("div", { class: "al-bar" }, [el("span", { class: "al-ic", html: ICON_ON }), count, lead, snd,
      el("button", { class: "seg-b", type: "button", text: "Test", onclick: () => { unlock(); ask(); ring({ key: "test", name: "Test alarm", start: Date.now() + read().lead * 60e3, where: "Alarms work" }); } }),
      perm, el("span", { class: "spacer" }),
      el("button", { class: "seg-b", type: "button", text: "Add to calendar (.ics)", title: "Your group's scheduled bosses for the next four weeks, as a calendar file", onclick: () => calendar() })]);
  }

  // -- ringing
  function fired(id) {
    let f = {}; try { f = JSON.parse(localStorage.getItem(FIRED) || "{}"); } catch { /* reset */ }
    const now = Date.now();
    for (const k in f) if (now - f[k] > 86400e3) delete f[k];
    if (f[id]) return true;
    f[id] = now; localStorage.setItem(FIRED, JSON.stringify(f));  // the first tab to see it rings; the rest don't
    return false;
  }
  async function check() {
    const s = read(), keys = Object.keys(s.on);
    if (!keys.length || !window.DMField) return;
    const now = Date.now(), lead = s.lead * 60e3, region = DMField.myRegion(), due = [];
    for (const k of keys.filter((x) => x.startsWith("ev:"))) {
      const id = k.slice(3), ev = DMField.EVENTS.find((e) => e.id === id);
      if (!ev) continue;
      for (const h of DMField.happenings(region, id, now - 120e3, now + lead + 60e3))
        if (h.start - lead <= now && now < h.start + 120e3) due.push({ key: k, name: ev.name, start: h.start, where: region.name });
    }
    if (keys.some((x) => x.startsWith("fb:"))) {
      const sum = await DMField.summary().catch(() => null);
      for (const r of (sum && sum.rows) || []) {
        const k = `fb:${r.code}`;
        if (s.on[k] && !r.up && r.at - lead <= now && now < r.at + 120e3) due.push({ key: k, name: r.name, start: r.at, where: `${sum.name}${r.where ? " · " + r.where : ""}` });
      }
    }
    for (const d of due) if (!fired(`${d.key}@${Math.round(d.start / 60e3)}`)) ring(d);
  }
  function ring(d) {
    const mins = Math.max(0, Math.round((d.start - Date.now()) / 60e3));
    const title = mins ? `${d.name} in ${mins} min` : `${d.name} is starting`;
    const body = `${d.where} · at ${new Date(d.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    toast(`${title} · ${body}`);
    if (read().sound) chime();
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const opts = { body, tag: d.key, icon: "assets/brand/app-256.png", badge: "assets/brand/app-64.png", data: { url: "#/field" }, renotify: true };
    const reg = navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.ready : Promise.reject();
    reg.then((r) => r.showNotification(title, opts)).catch(() => { try { new Notification(title, opts); } catch { /* mobile without a worker */ } });
  }

  // a two-note chime, made here (no sound file to fetch)
  let actx = null;
  function unlock() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch { /* no audio */ } }
  function chime() {
    unlock(); if (!actx) return;
    const t = actx.currentTime;
    [[880, 0], [1318.5, 0.18], [1760, 0.36]].forEach(([f, at]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.18, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.9);
      o.connect(g).connect(actx.destination); o.start(t + at); o.stop(t + at + 1);
    });
  }

  // a banner at the bottom of the page; several stack
  let stack = null;
  function toast(text, quiet) {
    if (!stack) { stack = el("div", { class: "al-stack", role: "status", "aria-live": "polite" }); document.body.append(stack); }
    const t = el("div", { class: "al-toast" + (quiet ? " quiet" : "") }, [el("span", { class: "al-ic", html: ICON_ON }), el("span", { text }),
      el("button", { class: "al-x", type: "button", "aria-label": "Dismiss", text: "×", onclick: () => t.remove() })]);
    stack.append(t);
    setTimeout(() => t.remove(), quiet ? 3500 : 60000);
  }

  // -- the calendar: every boss on the schedule (or just the ones with alarms) for 28 days, as UTC times, so a
  // calendar app shows them on your own clock
  function calendar() {
    const s = read(), region = DMField.myRegion(), now = Date.now();
    const chosen = DMField.EVENTS.filter((e) => s.on[`ev:${e.id}`]);
    const evs = chosen.length ? chosen : DMField.EVENTS.filter((e) => e.boss);
    const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const esc = (x) => String(x).replace(/[\\,;]/g, (c) => "\\" + c);
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DisMeter//Boss schedule//EN", "CALSCALE:GREGORIAN",
      `X-WR-CALNAME:Aion 2 bosses · ${region.name}`];
    for (const e of evs) for (const h of DMField.happenings(region, e.id, now, now + 28 * 86400e3)) {
      lines.push("BEGIN:VEVENT", `UID:${e.id}-${h.start}-${region.key}@dismeter`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(h.start)}`,
        `DTEND:${stamp(h.end || h.start + 30 * 60e3)}`, `SUMMARY:${esc(e.name)}`, `DESCRIPTION:${esc(`Aion 2 · ${region.name} servers. From DisMeter's timers.`)}`,
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.name)}`, `TRIGGER:-PT${s.lead}M`, "END:VALARM", "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    const a = el("a", { href: URL.createObjectURL(new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar" })), download: `aion2-bosses-${region.key}.ics` });
    document.body.append(a); a.click(); a.remove();
    toast(`Calendar saved: ${evs.length} ${chosen.length ? "of your alarms'" : "scheduled bosses"}, the next four weeks`, true);
  }

  addEventListener("dm-alarms", () => { for (const b of document.querySelectorAll(".bell")) if (b._paint) b._paint(); });
  addEventListener("storage", (e) => { if (e.key === KEY) dispatchEvent(new Event("dm-alarms")); });  // set in another tab
  setInterval(check, 15000);
  setTimeout(check, 2000);
  window.DMAlarms = { bell, controls, check, ring, calendar, isOn, _: { read, save } };
})();
