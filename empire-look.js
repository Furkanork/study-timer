// Empire add-on: music and sound effects, day/night and weather on the map, a city view of your capital,
// map styles unlocked by achievements, a statistics page, and empire alerts (notifications).
(() => {
  "use strict";
  const E = window.Empire && window.Empire.core;
  if (!E) return;
  const ST = E.ST, esc = E.esc;
  const get = (k, d) => { try { const v = localStorage.getItem("studyTimer." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem("studyTimer." + k, JSON.stringify(v)); } catch (e) {} };
  // device settings (not synced): sound, weather, alerts; map style lives in the empire so it follows you
  const prefs = Object.assign({ music: true, sfx: true, vol: .5, weather: true, alerts: false }, get("empireLook", {}));
  const savePrefs = () => set("empireLook", prefs);

  // ================= audio =================
  let ac = null, master = null, musicTimer = null, nextAt = 0, step = 0;
  function audio() {
    if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.connect(ac.destination); }
    master.gain.value = prefs.vol * prefs.vol * .6;
    if (ac.state === "suspended") ac.resume();
    return ac;
  }
  function tone(freq, t, dur, { type = "sine", gain = .2, attack = .01, release = dur, filter = 0, vibrato = 0 } = {}) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    if (vibrato) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5; lg.gain.value = vibrato; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + .1); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + release);
    let node = o;
    if (filter) { const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = filter; o.connect(f); node = f; }
    node.connect(g); g.connect(master); o.start(t); o.stop(t + release + .05);
  }
  function noise(t, dur, { gain = .2, freq = 1000, q = 1 } = {}) {
    const len = Math.max(1, Math.floor(ac.sampleRate * dur)), b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = b; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
    s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // one small musical "style" per era: scale, instrument and pace
  const STYLES = [
    { scale: [0, 2, 3, 5, 7, 9, 10], root: 50, beat: .55, inst: "pluck", drone: true },    // Antiquity: dorian lyre
    { scale: [0, 2, 3, 5, 7, 8, 10], root: 52, beat: .6, inst: "flute", drone: true },     // Medieval: aeolian flute
    { scale: [0, 2, 4, 5, 7, 9, 11], root: 55, beat: .32, inst: "harpsi", drone: false },  // Renaissance: major harpsichord
    { scale: [0, 2, 3, 5, 7, 8, 11], root: 48, beat: .75, inst: "piano", drone: false },   // Industrial: harmonic minor piano
    { scale: [0, 2, 4, 7, 9], root: 53, beat: .9, inst: "pad", drone: false },             // Modern: pentatonic synth pads
  ];
  let walk = 0;
  function musicTick() {
    if (!prefs.music || !E.isOpen() || document.hidden) return;
    audio();
    const S = STYLES[E.viewEra()] || STYLES[0];
    while (nextAt < ac.currentTime + .4) {
      if (nextAt < ac.currentTime) nextAt = ac.currentTime + .05;
      walk = Math.max(-3, Math.min(9, walk + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
      const deg = ((walk % S.scale.length) + S.scale.length) % S.scale.length, oct = Math.floor(walk / S.scale.length);
      const note = S.root + 12 + S.scale[deg] + 12 * oct;
      if (Math.random() < .78) {
        if (S.inst === "pluck") tone(hz(note), nextAt, 1.2, { type: "triangle", gain: .09, attack: .005, release: 1.1 });
        if (S.inst === "flute") tone(hz(note), nextAt, S.beat * 1.6, { type: "sine", gain: .07, attack: .08, release: S.beat * 1.6, vibrato: 3 });
        if (S.inst === "harpsi") tone(hz(note), nextAt, .5, { type: "square", gain: .035, attack: .003, release: .45, filter: 2200 });
        if (S.inst === "piano") { tone(hz(note), nextAt, 1.6, { type: "sine", gain: .09, attack: .005, release: 1.5 }); tone(hz(note) * 2, nextAt, .8, { type: "sine", gain: .025, attack: .005, release: .7 }); }
        if (S.inst === "pad" && step % 2 === 0) [0, 4, 7].forEach(i => tone(hz(note - 12 + i), nextAt, 3, { type: "sawtooth", gain: .018, attack: .9, release: 3, filter: 900 }));
      }
      if (S.drone && step % 8 === 0) { tone(hz(S.root), nextAt, S.beat * 8.5, { type: "sine", gain: .045, attack: 1, release: S.beat * 8.5 }); tone(hz(S.root + 7), nextAt, S.beat * 8.5, { type: "sine", gain: .03, attack: 1, release: S.beat * 8.5 }); }
      if (S.inst === "harpsi" && step % 4 === 0) tone(hz(S.root), nextAt, .6, { type: "square", gain: .02, attack: .003, release: .5, filter: 900 });
      nextAt += S.beat; step++;
    }
  }
  function startMusic() { if (!musicTimer) musicTimer = setInterval(musicTick, 150); }
  function stopMusic() { clearInterval(musicTimer); musicTimer = null; }
  const SFX = {
    claim: () => { const t = ac.currentTime; tone(hz(84), t, .25, { type: "triangle", gain: .16 }); tone(hz(91), t + .08, .35, { type: "triangle", gain: .14 }); },
    build: () => { const t = ac.currentTime; [0, .14, .28].forEach(d => noise(t + d, .08, { gain: .5, freq: 300, q: 2 })); },
    battle: () => { const t = ac.currentTime; [0, .18, .36, .5].forEach((d, i) => noise(t + d, .2, { gain: .7, freq: 90 + i * 15, q: 3 })); noise(t + .6, .3, { gain: .25, freq: 3500, q: 6 }); },
    fanfare: () => { const t = ac.currentTime; [72, 76, 79, 84].forEach((m, i) => tone(hz(m), t + i * .12, .5, { type: "sawtooth", gain: .05, filter: 2400, release: .45 })); },
    horn: () => { const t = ac.currentTime; tone(hz(45), t, 1.2, { type: "sawtooth", gain: .08, attack: .15, filter: 700, release: 1.1 }); tone(hz(52), t, 1.2, { type: "sawtooth", gain: .05, attack: .15, filter: 700, release: 1.1 }); },
    chime: () => { const t = ac.currentTime; [88, 95].forEach((m, i) => tone(hz(m), t + i * .1, .8, { type: "sine", gain: .08 })); },
  };
  const SFX_FOR = { claim: "claim", build: "build", battle: "battle", era: "fanfare", good: "fanfare", raid: "horn", war: "horn", tech: "chime", peace: "chime", ruler: "fanfare" };
  function sfx(name) { if (!prefs.sfx || !E.isOpen()) return; try { audio(); SFX[name] && SFX[name](); } catch (e) {} }

  // ================= day / night & weather =================
  function daylight() {
    const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
    if (h >= 21.5 || h < 5.5) return { color: "rgba(10,18,48,", a: .34, stars: true };
    if (h >= 19.5) return { color: "rgba(40,30,80,", a: .12 + (h - 19.5) * .11, stars: h > 20.8 };
    if (h >= 18) return { color: "rgba(255,120,40,", a: (h - 18) * .08 };
    if (h < 7.5) return { color: "rgba(255,150,90,", a: (7.5 - h) * .08 };
    return null;
  }
  function weatherToday() {
    const st = E.st; if (!st) return "clear";
    const k = E.todayK(), month = +k.slice(5, 7);
    const r = E.mulberry32((st.seed ^ (new Date(k + "T12:00:00").getTime() / 86400000 | 0)) >>> 0)();
    const cold = st.mapType === "frozen" || month === 12 || month <= 2;
    if (r < .22) return cold ? "snow" : "rain";
    if (r < .32) return "fog";
    if (st.mapType === "frozen" && r < .5) return "snow";
    return "clear";
  }
  const drops = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), s: .6 + Math.random() * .8 }));
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random() * .6, s: Math.random() }));

  // ================= map styles (unlocked by achievements) =================
  const STYLES_MAP = {
    era:       { label: "Era style", need: 0 },
    ink:       { label: "Ink & parchment", need: 5, pal: { water: "#d8ccb0", shallow: "#e6dcc4", neutral: "#efe6cf", ink: "#1b1610", halo: "rgba(245,238,220,.8)", paper: .7, tint: .38, grain: 18, waves: true, font: "IM Fell English SC", weight: 400 } },
    blueprint: { label: "Blueprint", need: 10, pal: { water: "#123a6b", shallow: "#1b4d86", neutral: "#2a5f9e", ink: "#e8f1ff", halo: "rgba(10,40,80,.7)", paper: 0, tint: .45, grain: 6, waves: false, font: "Oswald", weight: 500 } },
    royal:     { label: "Royal", need: 15, pal: { water: "#2a1640", shallow: "#3d2160", neutral: "#5b3f7a", ink: "#f6dd8e", halo: "rgba(30,10,50,.7)", paper: 0, tint: .75, grain: 8, waves: true, font: "Cinzel", weight: 700 } },
    night:     { label: "Night", need: 20, pal: { water: "#03060c", shallow: "#0a1626", neutral: "#1c222b", ink: "#9fd0ff", halo: "rgba(0,0,0,.7)", paper: 0, tint: .9, grain: 4, waves: false, font: "Inter", weight: 800 } },
  };
  const achCount = () => Object.keys((E.st && E.st.ach) || {}).length;
  const mapStyle = () => (E.st && E.st.mapStyle) || "era";

  // ================= city view =================
  function cityView() {
    const st = E.st, era = E.viewEra(), cap = st.capital;
    const pop = E.ownedList().reduce((s, p) => s + E.provPop(p), 0);
    const n = Math.max(4, Math.min(34, Math.round(Math.log2(pop / 4000 + 1) * 4)));
    const rnd = E.mulberry32((st.seed ^ 0x77) >>> 0);
    const W = 640, H = 300, ground = 250;
    const dl = daylight(), sky = dl && dl.stars ? ["#0b1430", "#1d2a55"] : dl ? ["#f2a86a", "#7aa4d8"] : ["#8cc0ec", "#d9ecfb"];
    const ink = dl && dl.stars ? "#1a1f2e" : "#2b2a30", lit = dl && dl.stars;
    let b = "";
    const xs = Array.from({ length: n }, (_, i) => 20 + (i + rnd() * .6) * (600 / n)).sort((a, c) => a - c);
    xs.forEach((x, i) => {
      const w = 600 / n * (.7 + rnd() * .5), mid = Math.abs(i - n / 2) / (n / 2);
      let h = (30 + rnd() * 40) * (1.4 - mid * .6) * [1, 1.2, 1.4, 1.7, 2.6][era];
      const col = ["#c9b48a", "#9d8a6c", "#b98d62", "#7b6a62", "#7f8fa3"][era], c2 = ["#e8d9b0", "#bfae8e", "#e0b98a", "#9d8a80", "#a9bccf"][era];
      if (era === 0) { b += `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${col}"/><polygon points="${x - 4},${ground - h} ${x + w / 2},${ground - h - w * .35} ${x + w + 4},${ground - h}" fill="${c2}"/>`;
        for (let k = 1; k < 4; k++) b += `<rect x="${x + k * w / 4 - 1.5}" y="${ground - h + 6}" width="3" height="${h - 6}" fill="${c2}" opacity=".7"/>`; }
      else if (era === 1) { b += `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${col}"/>`;
        for (let k = 0; k < w; k += 8) b += `<rect x="${x + k}" y="${ground - h - 6}" width="5" height="6" fill="${col}"/>`;
        if (rnd() < .3) b += `<polygon points="${x},${ground - h} ${x + w / 2},${ground - h - 28} ${x + w},${ground - h}" fill="#7a3b32"/>`; }
      else if (era === 2) { b += `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${col}"/>`;
        if (rnd() < .35) b += `<ellipse cx="${x + w / 2}" cy="${ground - h}" rx="${w / 2.4}" ry="${w / 3}" fill="${c2}"/>`; else b += `<polygon points="${x},${ground - h} ${x + w / 2},${ground - h - 14} ${x + w},${ground - h}" fill="#8a4b32"/>`; }
      else if (era === 3) { b += `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${col}"/>`;
        if (rnd() < .45) { const cx = x + w * .7; b += `<rect x="${cx}" y="${ground - h - 34}" width="6" height="34" fill="#5a4c46"/><circle cx="${cx + 3}" cy="${ground - h - 44}" r="9" fill="#9aa0a6" opacity=".5"/><circle cx="${cx + 12}" cy="${ground - h - 56}" r="12" fill="#9aa0a6" opacity=".35"/>`; } }
      else { b += `<rect x="${x}" y="${ground - h}" width="${w}" height="${h}" fill="${col}"/><rect x="${x}" y="${ground - h}" width="${w * .35}" height="${h}" fill="#ffffff" opacity=".12"/>`; }
      // windows
      const wc = lit ? "#ffd780" : "rgba(40,40,60,.35)";
      for (let yy = ground - h + 10; yy < ground - 8; yy += 12) for (let xx = x + 4; xx < x + w - 6; xx += 9) if (rnd() < (lit ? .55 : .3)) b += `<rect x="${xx}" y="${yy}" width="4" height="5" fill="${wc}"/>`;
    });
    // palace in the middle with the crest colour
    b += `<rect x="290" y="${ground - 90}" width="60" height="90" fill="${st.color}" opacity=".9"/><polygon points="285,${ground - 90} 320,${ground - 126} 355,${ground - 90}" fill="${st.color}"/><rect x="314" y="${ground - 30}" width="12" height="30" fill="${ink}"/>`;
    const wonders = ["law", "trade", "health", "learn", "math", "science", "arts", "write", "listen"].filter(k => E.wonderDone(k)).length;
    for (let i = 0; i < wonders; i++) b += `<g transform="translate(${80 + i * 70} ${ground - 20})"><rect x="-10" y="-60" width="20" height="60" fill="#f2c94c"/><polygon points="-14,-60 0,-80 14,-60" fill="#f2c94c"/></g>`;
    const svg = `<svg viewBox="0 0 ${W} ${H}" class="city-svg"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#sky)"/>${lit ? stars.map(s => `<circle cx="${s.x * W}" cy="${s.y * 160}" r="${.6 + s.s}" fill="#fff" opacity="${.4 + s.s * .5}"/>`).join("") : ""}
      <circle cx="${lit ? 540 : 110}" cy="60" r="22" fill="${lit ? "#f4f1d6" : "#fff2b0"}" opacity=".9"/>${b}<rect y="${ground}" width="${W}" height="${H - ground}" fill="${ink}"/></svg>`;
    E.modal(`<h2>${esc(E.map.P[cap].name)}, capital of ${esc(st.name)}</h2>${svg}
      <p class="tip">${E.fmtPop(pop)} people across the realm · ${E.ERAS[era].name} · ${wonders} wonder${wonders === 1 ? "" : "s"}. The city grows with your population and changes with every era.</p>
      <div class="m-actions"><button class="btn go" data-x>Close</button></div>`, e => { if (e.target.closest("[data-x]")) E.closeModal(); });
  }

  // ================= statistics =================
  function bars(vals, labels, color, unit) {
    const max = Math.max(1, ...vals), w = 100 / vals.length;
    return `<svg viewBox="0 0 100 46" class="stat-chart" preserveAspectRatio="none">${vals.map((v, i) => `<rect x="${i * w + w * .15}" y="${40 - v / max * 36}" width="${w * .7}" height="${v / max * 36}" fill="${color}" rx=".8"><title>${labels[i]}: ${v.toFixed(1)}${unit}</title></rect>`).join("")}</svg>
      <div class="stat-labels"><span>${labels[0]}</span><span>${labels[labels.length - 1]}</span></div>`;
  }
  function showStats() {
    const st = E.st, h = ST.getHistory(), subs = E.SUBJ();
    const weeks = Array.from({ length: 12 }, (_, i) => E.addDays(E.weekOf(E.todayK()), -7 * (11 - i)));
    const wh = weeks.map(w => { let s = 0; for (let d = 0; d < 7; d++) s += +((h[E.addDays(w, d)] || {}).f || 0); return s / 3600; });
    const best = wh.reduce((m, v, i) => v > m.v ? { v, i } : m, { v: 0, i: 0 });
    // gold/points earned per subject unit (credited across all devices)
    const per = {}; for (const dev in (st.credited || {})) for (const id in st.credited[dev]) if (id !== "_none") per[id] = (per[id] || 0) + st.credited[dev][id] / 60;
    const perRows = Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, 8), perMax = Math.max(1, ...perRows.map(r => r[1]));
    const hist = st.hist || [], prov = hist.map(x => [...x.o].filter(c => c === "0").length);
    const bl = st.battleLog || [], won = bl.filter(b => b.win).length;
    const D = st.decrees || {}, days = Object.keys(D), full = days.filter(d => D[d].all).length;
    E.modal(`${E.realmTabs("stats")}
      <div class="stat-grid">
        <div><b>${(E.totals().all / 3600).toFixed(0)}h</b><span>total study</span></div>
        <div><b>${E.ownedList().length}</b><span>provinces</span></div>
        <div><b>${best.v.toFixed(1)}h</b><span>best week</span></div>
        <div><b>${won}/${bl.length}</b><span>battles won</span></div>
        <div><b>${days.length ? Math.round(full / days.length * 100) : 0}%</b><span>decree days</span></div>
        <div><b>${achCount()}</b><span>achievements</span></div>
      </div>
      <h3 class="t-head">Hours per week</h3>${bars(wh, weeks.map(w => E.shortDate(w)), "#56b4e9", "h")}
      ${prov.length > 1 ? `<h3 class="t-head">Provinces over time</h3>${bars(prov.slice(-30), hist.slice(-30).map(x => E.shortDate(x.d)), st.color, "")}` : ""}
      <h3 class="t-head">Gold earned by subject</h3>
      ${perRows.map(([id, v]) => `<div class="stat-row"><span><i style="background:${subs[id] ? subs[id].color : "#888"}"></i>${esc(subs[id] ? subs[id].name : "Removed")}</span><span class="stat-bar"><span style="width:${v / perMax * 100}%;background:${subs[id] ? subs[id].color : "#888"}"></span></span><b>${Math.round(v)}</b></div>`).join("") || `<p class="tip">No study logged yet.</p>`}
      <div class="m-actions"><button class="btn go" data-x>Close</button></div>`, e => { if (E.tabClick(e)) return; if (e.target.closest("[data-x]")) E.closeModal(); });
  }

  // ================= empire alerts =================
  async function notify(key, title, body) {
    if (!prefs.alerts || !("Notification" in window) || Notification.permission !== "granted") return;
    const sent = get("alertsSent", {}); if (sent[key]) return;
    sent[key] = 1; for (const k in sent) if (k.slice(-10) < E.addDays(E.todayK(), -7)) delete sent[k]; set("alertsSent", sent);
    try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) reg.showNotification(title, { body, icon: "icon-192.png?v=2", tag: key }); else new Notification(title, { body, icon: "icon-192.png?v=2" }); } catch (e) {}
  }
  function checkAlerts() {
    const st = E.st; if (!st || !prefs.alerts) return;
    const today = E.todayK(), wd = (new Date().getDay() + 6) % 7, hour = new Date().getHours();
    // the day before raids: subjects behind their target
    if (wd === 6) {
      const behind = ST.activeSubjects().filter(([, s]) => s.target > 0).map(([id, s]) => [s.name, s.target - E.weekSecs(E.weekOf(today), id) / 3600]).filter(x => x[1] > .1);
      if (behind.length) notify("raid-" + today, "Raids tomorrow", behind.map(([n, h]) => `${n} ${h.toFixed(1)}h behind`).join(" · "));
    }
    // evening reminder for unfinished decrees
    const D = (st.decrees || {})[today];
    if (hour >= 18 && D && !D.all) notify("decree-" + today, "Today's decrees aren't done yet", "Finish them to keep your streak and earn the gold.");
    // exam wars ending soon
    for (const w of Object.values(st.wars || {})) {
      if (w.resolved) continue;
      const days = Math.round((new Date(w.exam + "T12:00:00") - new Date(today + "T12:00:00")) / 86400000);
      if (days === 2) notify("war-" + w.exam + "-" + today, "Exam campaign ends in 2 days", `${w.goal}h needed — check your progress.`);
    }
  }
  setInterval(checkAlerts, 5 * 60 * 1000);

  // ================= settings popover (speaker button) =================
  const btns = document.querySelector(".emp-btns");
  const btn = document.createElement("button");
  btn.className = "eb"; btn.id = "empLookBtn"; btn.title = "Sound, weather, map style & alerts";
  btn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>`;
  if (btns) btns.insertBefore(btn, document.getElementById("empSetBtn"));
  function showLook() {
    const n = achCount();
    E.modal(`<h2>Sound & look</h2>
      <div class="look-row"><span>Music</span><button class="chip${prefs.music ? " on" : ""}" data-p="music">${prefs.music ? "On" : "Off"}</button></div>
      <div class="look-row"><span>Sound effects</span><button class="chip${prefs.sfx ? " on" : ""}" data-p="sfx">${prefs.sfx ? "On" : "Off"}</button></div>
      <div class="look-row"><span>Volume</span><input type="range" min="0" max="1" step=".05" value="${prefs.vol}" id="lkVol"></div>
      <div class="look-row"><span>Daylight & weather</span><button class="chip${prefs.weather ? " on" : ""}" data-p="weather">${prefs.weather ? "On" : "Off"}</button></div>
      <div class="look-row"><span>Empire alerts</span><button class="chip${prefs.alerts ? " on" : ""}" data-p="alerts">${prefs.alerts ? "On" : "Off"}</button></div>
      <p class="tip">Alerts: the day before raids if you're behind, an evening nudge for unfinished decrees, and exam campaigns ending soon. They arrive while the app is open or running in the background.</p>
      <h3 class="t-head">Map style</h3>
      <div class="eras">${Object.entries(STYLES_MAP).map(([k, s]) => `<button class="chip${mapStyle() === k ? " on" : ""}" data-style="${k}" ${n < s.need ? "disabled" : ""}>${s.label}${n < s.need ? ` · ${s.need} achievements` : ""}</button>`).join("")}</div>
      <p class="tip">Today's weather: ${weatherToday()} · you have ${n} achievements.</p>
      <div class="m-actions"><button class="btn go" data-x>Done</button></div>`, async e => {
      const p = e.target.closest("[data-p]"), s = e.target.closest("[data-style]");
      if (p) {
        const k = p.dataset.p; prefs[k] = !prefs[k]; savePrefs();
        if (k === "music") { prefs.music ? (audio(), startMusic()) : stopMusic(); }
        if (k === "alerts" && prefs.alerts && "Notification" in window && Notification.permission === "default") { const r = await Notification.requestPermission(); if (r !== "granted") { prefs.alerts = false; savePrefs(); ST.toast("Notifications are blocked for this app", "#eb8c6a"); } }
        E.redraw(); showLook(); return;
      }
      if (s && !s.disabled) { E.st.mapStyle = s.dataset.style; E.save(); E.renderBase(); showLook(); return; }
      if (e.target.closest("[data-x]")) E.closeModal();
    });
    document.getElementById("lkVol").addEventListener("input", ev => { prefs.vol = +ev.target.value; savePrefs(); if (master) master.gain.value = prefs.vol * prefs.vol * .6; });
  }
  btn.onclick = () => { if (prefs.music) { audio(); startMusic(); } showLook(); };

  // music follows the empire screen
  new MutationObserver(() => { if (E.isOpen() && prefs.music) { try { audio(); } catch (e) {} startMusic(); } else stopMusic(); })
    .observe(document.getElementById("emp"), { attributes: true, attributeFilter: ["hidden"] });

  E.use({
    tabs: () => [["stats", "Stats"]],
    showTab: t => t === "stats" ? (showStats(), true) : null,
    onLog: (text, kind) => { const s = SFX_FOR[kind]; if (s) sfx(s); },
    onSync: () => checkAlerts(),
    palette: () => { const s = STYLES_MAP[mapStyle()]; return s && s.pal && achCount() >= s.need ? s.pal : null; },
    animating: () => prefs.weather && E.isOpen() && weatherToday() !== "clear" ? true : null,
    sheet: p => p === E.st.capital && E.st.owner[p] === 0 ? `<button class="s-act" data-city="1"><span>View the city<small>Your capital's skyline grows with your population</small></span><em>🏙</em></button>` : "",
    sheetClick: e => e.target.closest("[data-city]") ? (cityView(), true) : null,
    drawTop: (ctx, S, cw, ch) => {
      if (!prefs.weather) return;
      const dl = daylight();
      if (dl) {
        ctx.fillStyle = dl.color + dl.a + ")"; ctx.fillRect(0, 0, cw, ch);
        if (dl.stars) { ctx.fillStyle = "#fff"; for (const s of stars) { ctx.globalAlpha = .25 + s.s * .5; ctx.fillRect(s.x * cw, s.y * ch * .4, 1.5, 1.5); } ctx.globalAlpha = 1; }
      }
      const w = weatherToday(), t = performance.now() / 1000;
      if (w === "rain") { ctx.strokeStyle = "rgba(200,220,255,.35)"; ctx.lineWidth = 1; ctx.beginPath();
        for (const d of drops) { const x = (d.x * cw + t * 60 * d.s) % cw, y = (d.y * ch + t * 420 * d.s) % ch; ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 11 * d.s); } ctx.stroke(); }
      if (w === "snow") { ctx.fillStyle = "rgba(255,255,255,.75)";
        for (const d of drops) { const x = (d.x * cw + Math.sin(t + d.y * 10) * 14 + cw) % cw, y = (d.y * ch + t * 30 * d.s) % ch; ctx.beginPath(); ctx.arc(x, y, 1.2 + d.s, 0, Math.PI * 2); ctx.fill(); } }
      if (w === "fog") { const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, "rgba(230,235,240,.28)"); g.addColorStop(.5, "rgba(230,235,240,.12)"); g.addColorStop(1, "rgba(230,235,240,.3)"); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); }
    },
    help: () => `<li><i style="background:#56b4e9"></i><div><b>Sound & look</b> (speaker button): era music and sound effects, the map's daylight follows your clock and the weather changes day by day, map styles unlock with achievements (5, 10, 15, 20), and empire alerts remind you before raids. Tap your capital to <b>view the city</b>; crown → <b>Stats</b> shows your progress in charts.</div></li>`,
  });
})();
