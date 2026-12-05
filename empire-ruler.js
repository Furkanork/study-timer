// Empire add-on: your ruler & dynasty, coat of arms, subject mastery & generals, focus-quality rewards,
// knowledge from mastered flashcards, and session notes written into the chronicle.
(() => {
  "use strict";
  const E = window.Empire && window.Empire.core;
  if (!E) return;
  const ST = E.ST, esc = E.esc;

  // ---------- mastery ----------
  const RANKS = [[0, "Novice"], [10, "Apprentice"], [30, "Scholar"], [75, "Master"], [150, "Grandmaster"], [300, "Sage"]];
  function subjectHours() {
    const h = ST.getHistory(), out = {};
    for (const k in h) for (const sid in ((h[k] || {}).by || {})) out[sid] = (out[sid] || 0) + (+h[k].by[sid] || 0) / 3600;
    return out;
  }
  function mastery(sid, hrs) {
    const x = hrs == null ? (subjectHours()[sid] || 0) : hrs;
    let i = 0; RANKS.forEach((r, j) => { if (x >= r[0]) i = j; });
    const next = RANKS[i + 1];
    return { level: i, rank: RANKS[i][1], hours: x, next: next ? next[0] : null, nextRank: next ? next[1] : null };
  }
  // a general for each subject (named from the map seed so it stays the same)
  const GEN_FIRST = ["Aurel", "Bran", "Cassia", "Darius", "Elara", "Faris", "Galen", "Helena", "Idris", "Juno", "Kael", "Livia", "Marek", "Nadia", "Orin", "Petra", "Quin", "Rhea", "Selim", "Talia", "Ulric", "Vera", "Wren", "Yara", "Zeno"];
  const GEN_LAST = ["the Bold", "Ironhand", "of the Vale", "Stormborn", "the Wise", "Swiftblade", "the Patient", "Brightshield", "of the Marches", "the Steadfast"];
  function general(sid) {
    const st = E.st; let h = st ? st.seed : 1;
    for (const c of sid) h = (h * 31 + c.charCodeAt(0)) | 0;
    const r = E.mulberry32(h);
    return GEN_FIRST[Math.floor(r() * GEN_FIRST.length)] + " " + GEN_LAST[Math.floor(r() * GEN_LAST.length)];
  }

  // ---------- ruler ----------
  const STYLE = {
    m: ["Chief", "Prince", "King", "Emperor", "High Emperor"],
    f: ["Chieftain", "Princess", "Queen", "Empress", "High Empress"],
    n: ["Chief", "Sovereign", "Monarch", "Imperator", "High Sovereign"],
  };
  const RANK_IDX = { "Chiefdom": 0, "Principality": 1, "Kingdom": 2, "Empire": 3, "Great Empire": 4 };
  const roman = n => ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][n] || String(n);
  function ruler() {
    const st = E.st;
    if (!st.ruler) st.ruler = { name: (localStorage.getItem("studyTimer.nick") || "").replace(/"/g, "") || "Aldric", n: 1, style: "n", since: st.founded || E.todayK(), era: E.eraIdx(), past: [] };
    return st.ruler;
  }
  function epithet() {
    const st = E.st, f = st.focus || {}, hrs = E.totals().all / 3600;
    const wars = (st.trophies || []).filter(t => t.won).length, own = E.ownedList().length;
    const mastered = Object.values(subjectHours()).some(x => x >= 150);
    if (E.streak() >= 30) return "the Unbreakable";
    if (mastered) return "the Wise";
    if (wars >= 3) return "the Conqueror";
    if ((f.heroic || 0) >= 10) return "the Tireless";
    if ((f.perfect || 0) >= 50) return "the Focused";
    if (own >= 30) return "the Great";
    if (hrs >= 100) return "the Diligent";
    if (hrs < 10) return "the Young";
    return "the Studious";
  }
  function rulerTitle() {
    const r = ruler(), rankIdx = RANK_IDX[E.rankOf(E.ownedList().length)] || 0;
    return `${STYLE[r.style || "n"][rankIdx]} ${r.name} ${roman(r.n)} ${epithet()}`;
  }
  function checkSuccession() {
    const st = E.st, r = ruler(), era = E.eraIdx();
    if (era <= (r.era || 0)) return;
    r.past = (r.past || []).concat([{ name: `${r.name} ${roman(r.n)}`, title: epithet(), from: r.since, to: E.todayK(), era: E.ERAS[Math.max(0, r.era || 0)].name }]).slice(-20);
    r.n += 1; r.since = E.todayK(); r.era = era;
    E.logEvent(`${r.name} ${roman(r.n - 1)} passed the crown to ${r.name} ${roman(r.n)} as the realm entered the ${E.ERAS[era].name} era`, "ruler");
    E.save();
    if (E.isOpen()) setTimeout(() => E.modal(`<h2>A new reign</h2><div class="ruler-big">${crestSVG(crest(), 90)}<div><b>${esc(rulerTitle())}</b><small>House of ${esc(st.name)}</small></div></div>
      <p class="tip">The ${E.ERAS[era].name} era begins. ${esc(r.name)} ${roman(r.n - 1)} retires to the chronicles, and an heir takes the throne.</p>
      <div class="m-actions"><button class="btn go" data-x>Long live the ${esc(STYLE[r.style || "n"][2].toLowerCase())}</button></div>`, e => { if (e.target.closest("[data-x]")) E.closeModal(); }), 400);
  }

  // ---------- coat of arms ----------
  const TINCT = ["#b8463f", "#2f5d8a", "#3d7a45", "#6b3f86", "#1f1c1d", "#c46a2e", "#2b8a8a", "#8a2b4a"];
  const METAL = ["#f2c94c", "#eceaeb"];
  const SHAPES = {
    heater: "M5 5H95V55C95 90 70 108 50 116C30 108 5 90 5 55Z",
    round: "M50 8A46 46 0 1 1 49.9 8Z",
    banner: "M10 4H90V112L50 92L10 112Z",
    square: "M8 8H92V104H8Z",
  };
  const DIVS = {
    plain: "", pale: '<rect x="50" y="0" width="50" height="120"/>', fess: '<rect x="0" y="58" width="100" height="62"/>',
    bend: '<polygon points="0,0 32,0 100,86 100,120 68,120 0,34"/>', quarterly: '<rect x="50" y="0" width="50" height="58"/><rect x="0" y="58" width="50" height="62"/>',
    chevron: '<polygon points="0,92 50,42 100,92 100,118 50,68 0,118"/>', cross: '<rect x="42" y="0" width="16" height="120"/><rect x="0" y="46" width="100" height="16"/>',
  };
  const CHARGES = {
    crown: "M3 18L2 7l6 4 4-7 4 7 6-4-1 11zM3 20h18v2H3z", star: "M12 2l3 7h7l-5.5 4.5 2 7.5L12 17l-6.5 4 2-7.5L2 9h7z",
    tower: "M5 22V8h2V5h2v3h2V5h2v3h2V5h2v3h2v14z", book: "M3 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H3zM21 5h-7a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h7z",
    scales: "M11 3h2v16h4v2H7v-2h4zM4 7h16v1.5H4zM7 8l-3 6h6zM17 8l-3 6h6z", leaf: "M5 19C5 11 11 5 19 5c0 8-6 14-14 14z",
    sword: "M11 2h2v13h-2zM7 15h10v2H7zM11 17h2v5h-2z", sun: "M12 7a5 5 0 1 0 .01 0zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4z",
    moon: "M15 3a9 9 0 1 0 6 12 7 7 0 1 1-6-12z", flame: "M12 2c2 5 7 7 7 13a7 7 0 0 1-14 0c0-4 3-6 4-9 1 3 2 4 3 4 0-3-1-5 0-8z",
  };
  function crest() {
    const st = E.st;
    if (!st.crest) st.crest = { shape: "heater", div: "pale", c1: st.color || TINCT[0], c2: "#1f1c1d", metal: METAL[0], charge: "crown" };
    return st.crest;
  }
  let uid = 0;
  function crestSVG(c, size) {
    const id = "cr" + (++uid), path = SHAPES[c.shape] || SHAPES.heater;
    return `<svg class="crest" width="${size}" height="${size * 1.2}" viewBox="0 0 100 120"><defs><clipPath id="${id}"><path d="${path}"/></clipPath></defs>
      <g clip-path="url(#${id})"><rect width="100" height="120" fill="${c.c1}"/><g fill="${c.c2}">${DIVS[c.div] || ""}</g></g>
      <g transform="translate(26 32) scale(2)" fill="${c.metal}" stroke="rgba(0,0,0,.35)" stroke-width=".4"><path d="${CHARGES[c.charge] || CHARGES.crown}"/></g>
      <path d="${path}" fill="none" stroke="${c.metal}" stroke-width="4"/></svg>`;
  }
  // map image of the crest (drawn above the capital)
  let crestImg = null, crestKey = "";
  function crestImage() {
    const c = crest(), key = JSON.stringify(c);
    if (key !== crestKey) {
      crestKey = key; crestImg = new Image();
      crestImg.onload = () => E.redraw();
      crestImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(crestSVG(c, 100).replace('<svg class="crest"', '<svg xmlns="http://www.w3.org/2000/svg"'));
    }
    return crestImg;
  }

  // ---------- masterworks (one per subject once it reaches Master) ----------
  const MW_COST = 300;
  const masterworks = () => E.st.master || (E.st.master = {});
  const mwName = sid => { const s = ST.getSubjects()[sid]; return `${s ? s.name : "Subject"} Masterwork`; };

  // ---------- focus quality ----------
  window.addEventListener("studytimer:session", e => {
    const st = E.st; if (!st) return;
    const { sid, secs, perfect } = e.detail;
    const f = st.focus || (st.focus = { perfect: 0, heroic: 0 });
    let gold = 0, msg = [];
    if (perfect && secs >= 15 * 60) { f.perfect++; gold += 15; msg.push("perfect focus +15"); }
    if (secs >= 90 * 60) {
      f.heroic++; gold += 100; msg.push("heroic deed +100");
      const s = ST.getSubjects()[sid];
      E.logEvent(`A heroic deed: ${Math.round(secs / 60)} unbroken minutes of ${s ? s.name : "study"}`, "ruler");
    }
    if (!gold) return;
    st.gold += gold; E.save();
    setTimeout(() => ST.toast(`${msg.join(" · ")} gold`, "#f2c94c"), 2200);
  });
  // ---------- notes become chronicle entries ----------
  window.addEventListener("studytimer:note", e => {
    const st = E.st; if (!st || !e.detail.text) return;
    const s = ST.getSubjects()[e.detail.sid];
    const day = Math.max(1, Math.round((new Date(e.detail.day + "T12:00:00") - new Date(st.founded + "T12:00:00")) / 86400000) + 1);
    E.logEvent(`Day ${day}: the scribes recorded “${e.detail.text}”${s ? ` (${s.name})` : ""}`, "note");
    E.save();
  });
  const mastered = () => window.Tools && window.Tools.masteredCount ? window.Tools.masteredCount() : 0;

  // ---------- the Ruler tab ----------
  function showRuler() {
    const st = E.st, r = ruler(), c = crest(), hrs = subjectHours();
    const subs = ST.activeSubjects();
    const m = mastered();
    E.modal(`${E.realmTabs("ruler")}
      <div class="ruler-big">${crestSVG(c, 84)}<div><b>${esc(rulerTitle())}</b><small>House of ${esc(st.name)} · reigning since ${E.shortDate(r.since)}</small></div></div>
      <div class="f-row">Ruler's name<input type="text" id="rlName" maxlength="20" value="${esc(r.name)}"></div>
      <div class="f-row">Title<div class="eras">${[["n", "Monarch"], ["f", "Queen"], ["m", "King"]].map(([k, l]) => `<button class="chip${(r.style || "n") === k ? " on" : ""}" data-style="${k}">${l}</button>`).join("")}</div></div>
      <h3 class="t-head" style="margin-top:16px">Coat of arms</h3>
      <div class="crest-edit">
        <div class="ce-row"><span>Shape</span>${Object.keys(SHAPES).map(k => `<button class="chip${c.shape === k ? " on" : ""}" data-cr="shape" data-v="${k}">${k}</button>`).join("")}</div>
        <div class="ce-row"><span>Pattern</span>${Object.keys(DIVS).map(k => `<button class="chip${c.div === k ? " on" : ""}" data-cr="div" data-v="${k}">${k}</button>`).join("")}</div>
        <div class="ce-row"><span>Colours</span>${[st.color].concat(TINCT).map(v => `<button class="sw${c.c1 === v ? " on" : ""}" style="background:${v}" data-cr="c1" data-v="${v}"></button>`).join("")}</div>
        <div class="ce-row"><span></span>${TINCT.concat(["#eceaeb"]).map(v => `<button class="sw${c.c2 === v ? " on" : ""}" style="background:${v}" data-cr="c2" data-v="${v}"></button>`).join("")}</div>
        <div class="ce-row"><span>Emblem</span>${Object.keys(CHARGES).map(k => `<button class="chip ico${c.charge === k ? " on" : ""}" data-cr="charge" data-v="${k}" title="${k}"><svg viewBox="0 0 24 24"><path d="${CHARGES[k]}" fill="currentColor"/></svg></button>`).join("")}
          ${METAL.map(v => `<button class="sw${c.metal === v ? " on" : ""}" style="background:${v}" data-cr="metal" data-v="${v}" title="${v === METAL[0] ? "gold" : "silver"}"></button>`).join("")}</div>
      </div>
      <h3 class="t-head" style="margin-top:16px">Mastery & generals</h3>
      <p class="tip">Every hour of a subject is experience. At <b>Scholar</b> (30h) its general joins your court and leads its troops; at <b>Master</b> (75h) you can raise its Masterwork (+4% gold and points); higher ranks make the general stronger.</p>
      ${subs.map(([id, s]) => { const x = mastery(id, hrs[id] || 0);
        return `<div class="mast"><i style="background:${s.color}"></i><span><b>${esc(s.name)} · ${x.rank}</b><small>${x.hours.toFixed(1)}h${x.next ? ` · ${x.nextRank} at ${x.next}h` : " · highest rank"}${x.level >= 2 ? ` · General ${esc(general(id))}` : ""}${masterworks()[id] != null ? " · Masterwork built" : ""}</small></span>
        <span class="mast-bar"><span style="width:${x.next ? Math.min(100, (x.hours - RANKS[x.level][0]) / (x.next - RANKS[x.level][0]) * 100) : 100}%;background:${s.color}"></span></span></div>`; }).join("")}
      <h3 class="t-head" style="margin-top:16px">Court</h3>
      <p class="tip">Perfect-focus sessions: <b>${(st.focus || {}).perfect || 0}</b> · heroic deeds (90+ min): <b>${(st.focus || {}).heroic || 0}</b> · mastered flashcards in the royal library: <b>${m}</b> (+${(Math.min(.15, m * .005) * 100).toFixed(1)}% points, ${(Math.min(.15, m * .003) * 100).toFixed(1)}% cheaper technology)</p>
      ${(r.past || []).length ? `<h3 class="t-head" style="margin-top:16px">Dynasty</h3>${r.past.slice().reverse().map(p => `<div class="tech"><span><b>${esc(p.name)} ${esc(p.title)}</b><small>${esc(p.era)} · ${E.shortDate(p.from)} – ${E.shortDate(p.to)}</small></span></div>`).join("")}` : ""}
      <div class="m-actions"><button class="btn go" data-x>Close</button></div>`, e => {
      const s = e.target.closest("[data-style]"), cr = e.target.closest("[data-cr]");
      if (s) { ruler().style = s.dataset.style; E.save(); E.refresh(); showRuler(); return; }
      if (cr) { crest()[cr.dataset.cr] = cr.dataset.v; E.save(); E.refresh(); E.redraw(); showRuler(); return; }
      if (E.tabClick(e)) return;
      if (e.target.closest("[data-x]")) E.closeModal();
    });
    document.getElementById("rlName").addEventListener("change", ev => { const v = ev.target.value.trim(); if (v) { ruler().name = v.slice(0, 20); E.save(); E.refresh(); } });
  }

  E.use({
    tabs: () => [["ruler", "Ruler"]],
    showTab: t => t === "ruler" ? (showRuler(), true) : null,
    titleHtml: () => { const st = E.st; if (!st) return null; return `<span class="emp-crest">${crestSVG(crest(), 22)}</span><span>${esc(st.name)}<small class="emp-ruler">${esc(rulerTitle())}</small></span>`; },
    onSync: () => { ruler(); checkSuccession(); },
    goldBonus: () => Object.keys(masterworks()).length * .04,
    ptsBonus: () => Object.keys(masterworks()).length * .04 + Math.min(.15, mastered() * .005),
    techDiscount: () => Math.min(.15, mastered() * .003),
    publicInfo: () => ({ crest: crest(), ruler: rulerTitle() }),
    sheet: p => {
      const st = E.st; if (st.owner[p] !== 0) return "";
      const here = Object.entries(masterworks()).filter(([, q]) => q === p).map(([sid]) => sid);
      let out = here.map(sid => `<span class="s-b mw"><i style="background:#f2c94c"></i>${esc(mwName(sid))}<small>+4% gold and points</small></span>`).join("");
      const hrs = subjectHours();
      for (const [id, s] of ST.activeSubjects()) {
        if (masterworks()[id] != null || mastery(id, hrs[id] || 0).level < 3) continue;
        const have = Math.floor(UNIT_PTS(id));
        out += `<button class="s-act" data-mw="${esc(id)}" ${have >= MW_COST ? "" : "disabled"}><span><i style="background:#f2c94c"></i>Raise the ${esc(mwName(id))}<small>Master rank reward · +4% gold and points</small></span><em>${MW_COST} ${esc(s.name)}${have < MW_COST ? ` <u>need ${MW_COST - have} more</u>` : ""}</em></button>`;
      }
      return out;
    },
    sheetClick: (e, p) => {
      const b = e.target.closest("[data-mw]"); if (!b || b.disabled) return null;
      const sid = b.dataset.mw;
      if (!spendUnitPts(sid, MW_COST)) return true;
      masterworks()[sid] = p;
      E.logEvent(`The ${mwName(sid)} was raised in ${E.map.P[p].name}`, "ruler");
      E.save(); ST.toast(`${mwName(sid)} raised`, "#f2c94c"); ST.confetti && ST.confetti(["#f2c94c", "#ffffff"]);
      E.select(p); E.refresh();
      return true;
    },
    drawTop: (ctx, S, cw, ch) => {
      const st = E.st, m = E.map; if (!st || !m) return;
      // crest above the capital
      const img = crestImage();
      if (img.complete && img.naturalWidth) {
        const [x, y] = S(m.P[st.capital].ax, m.P[st.capital].ay), w = E.clamp(10 + E.view.s * 6, 16, 30);
        ctx.drawImage(img, x - w / 2, y - E.clamp(4 + E.view.s * 3.2, 7, 12) - w * 1.2 - 6, w, w * 1.2);
      }
      // masterworks: golden rings
      ctx.save(); ctx.strokeStyle = "#f2c94c"; ctx.lineWidth = 2;
      for (const sid in masterworks()) {
        const p = masterworks()[sid]; if (st.owner[p] !== 0) continue;
        const [x, y] = S(m.P[p].ax, m.P[p].ay);
        ctx.beginPath(); ctx.arc(x, y, E.clamp(4 + E.view.s * 3.2, 7, 12) + 5, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    },
    help: () => `<li><i style="background:#e2b43c"></i><div><b>Your ruler</b> (crown → Ruler): name your ruler and design a coat of arms. Titles are earned by how you study (“the Unbreakable” for a 30-day streak, “the Tireless” for heroic sessions…). A new ruler takes the throne at each new era.</div></li>
      <li><i style="background:#56b4e9"></i><div><b>Mastery.</b> Subjects rank up with hours: Apprentice 10h, Scholar 30h (a general joins your court), Master 75h (raise its Masterwork), Grandmaster 150h, Sage 300h.</div></li>
      <li><i style="background:#6fcf97"></i><div><b>Focus quality.</b> A focus session of 15+ minutes without pausing pays +15 gold; 90+ minutes is a heroic deed worth +100. Mastered flashcards strengthen your library and technology, and session notes are written into the chronicle.</div></li>`,
  });

  // subject points live per subject or per skill; masterworks are paid from the subject's richest unit
  function unitsOf(sid) { return E.UNITS().filter(([id]) => id === sid || id.startsWith(sid + "~")).map(([id]) => id); }
  function UNIT_PTS(sid) { return Math.max(0, ...unitsOf(sid).map(id => E.st.pts[id] || 0)); }
  function spendUnitPts(sid, n) {
    const ids = unitsOf(sid).sort((a, b) => (E.st.pts[b] || 0) - (E.st.pts[a] || 0));
    if (!ids.length || (E.st.pts[ids[0]] || 0) < n) return false;
    E.st.pts[ids[0]] -= n; return true;
  }

  window.EmpireRuler = { mastery, general, subjectHours, crestSVG, crest, rulerTitle, RANKS };
})();
