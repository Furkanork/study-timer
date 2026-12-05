// Empire add-on: armies recruited with subject points, battles against rival provinces (with a short animation),
// army defence against raids, and sieges — taking a nation's capital makes it a tribute-paying vassal.
(() => {
  "use strict";
  const E = window.Empire && window.Empire.core;
  if (!E) return;
  const ST = E.ST, esc = E.esc;

  // one unit type per subject role; names follow the era
  const UNITS = {
    law:     { atk: 2, def: 3, cost: 45, names: ["Hoplites", "Knights", "Musketeers", "Riflemen", "Infantry"], note: "sturdy all-rounders" },
    trade:   { atk: 3, def: 1, cost: 45, names: ["Mercenaries", "Sellswords", "Condottieri", "Legionnaires", "Contractors"], note: "hired attackers" },
    health:  { atk: 0, def: 1, cost: 45, names: ["Healers", "Field Surgeons", "Barber-surgeons", "Medics", "Paramedics"], note: "each cuts battle losses 10% (max 50%)" },
    math:    { atk: 1, def: 1, cost: 45, names: ["Sappers", "Engineers", "Military Engineers", "Sappers", "Combat Engineers"], note: "each +25% against capitals, hills and mountains (max +100%)" },
    science: { atk: 4, def: 0, cost: 70, names: ["Ballistae", "Trebuchets", "Cannons", "Artillery", "Missile Batteries"], note: "heavy attack" },
    arts:    { atk: 0, def: 0, cost: 45, names: ["Bards", "Minstrels", "Drummers", "Bandsmen", "Morale Officers"], note: "each +5% army strength (max +25%)" },
    learn:   { atk: 1, def: 2, cost: 45, names: ["Militia", "Levies", "Pikemen", "Guards", "Reservists"], note: "cheap defenders" },
    write:   { atk: 1, def: 1, cost: 45, names: ["Messengers", "Heralds", "Couriers", "Telegraphers", "Signal Corps"], note: "keep the army coordinated" },
    listen:  { atk: 1, def: 1, cost: 45, names: ["Scouts", "Outriders", "Spies", "Recon", "Intelligence"], note: "each +5% attack (max +25%)" },
  };
  const SUPPLIES = 25, PER_DAY = 3;
  const army = () => E.st.army || (E.st.army = {});
  const count = k => army()[k] || 0;
  const unitName = k => UNITS[k].names[E.eraIdx()];

  function totals() {
    let atk = 0, def = 0, n = 0;
    for (const k in army()) { atk += UNITS[k].atk * count(k); def += UNITS[k].def * count(k); n += count(k); }
    return { atk, def, n };
  }
  function generals() {
    const R = window.EmpireRuler; if (!R) return [];
    const hrs = R.subjectHours();
    return ST.activeSubjects().map(([id, s]) => ({ id, s, m: R.mastery(id, hrs[id] || 0) }))
      .filter(g => g.m.level >= 2).map(g => ({ id: g.id, name: R.general(g.id), subject: g.s.name, color: g.s.color, rank: g.m.rank, bonus: (g.m.level - 1) * .1 }))
      .sort((a, b) => b.bonus - a.bonus);
  }
  const TERR = { plains: 1, forest: 1.2, hills: 1.35, mountains: 1.7, desert: .9 };
  const PERS = { warlike: 1.3, peaceful: .8, merchant: .9, expansionist: 1 };
  function provinceDef(p) {
    const st = E.st, m = E.map, r = st.owner[p];
    let size = 0; for (let q = 0; q < m.N; q++) if (st.owner[q] === r) size++;
    const isCap = r > 0 && st.rivals[r - 1].cap === p;
    // rivals defend harder as your empire grows, like land gets pricier
    return (10 + size * .8) * (1 + E.ownedList().length * .04) * (TERR[m.P[p].t] || 1) * (PERS[E.persona(r)] || 1) * (isCap ? 2.5 : 1);
  }
  function attackPower(p, gen) {
    const t = totals(), m = E.map, st = E.st;
    const r = st.owner[p], isCap = r > 0 && st.rivals[r - 1].cap === p;
    let a = t.atk;
    a *= 1 + Math.min(.25, count("arts") * .05) + Math.min(.25, count("listen") * .05);
    if (isCap || m.P[p].t === "hills" || m.P[p].t === "mountains") a *= 1 + Math.min(1, count("math") * .25);
    a *= 1 + Math.min(.3, E.streak() * .02);
    if (gen) a *= 1 + gen.bonus;
    return a;
  }
  const canAttack = p => { const st = E.st, o = st.owner[p]; return o > 0 && !E.atPeace(o) && E.isClaimable(p); };
  function battlesToday() { const b = E.st.battles || {}; return b.day === E.todayK() ? b.n : 0; }

  // ---------- battle animation ----------
  let anim = null;   // { from, to, t0, win }
  function fromProvince(p) {
    const m = E.map, st = E.st;
    const own = m.P[p].nb.filter(q => st.owner[q] === 0);
    return own.length ? own[0] : st.capital;
  }
  function fight(p, gen) {
    const st = E.st, r = st.owner[p], R = st.rivals[r - 1];
    const A = attackPower(p, gen), D = provinceDef(p), chance = A / (A + D);
    if (st.gold < SUPPLIES) { ST.toast(`You need ${SUPPLIES} gold for supplies`, "#eb8c6a"); return; }
    st.gold -= SUPPLIES;
    st.battles = { day: E.todayK(), n: battlesToday() + 1 };
    const win = Math.random() < chance;
    // casualties
    const t = totals();
    let frac = win ? .1 + Math.random() * .15 : .3 + Math.random() * .25;
    frac *= 1 - Math.min(.5, count("health") * .1);
    let lose = Math.min(t.n, Math.max(win ? 0 : 1, Math.round(t.n * frac)));
    const lost = {};
    while (lose-- > 0) {
      const ks = Object.keys(army()).filter(k => count(k) > 0); if (!ks.length) break;
      const pool = ks.flatMap(k => Array(count(k)).fill(k)), k = pool[Math.floor(Math.random() * pool.length)];
      army()[k]--; lost[k] = (lost[k] || 0) + 1;
    }
    const name = E.map.P[p].name, wasCap = R.cap === p;
    let extra = "";
    if (win) {
      st.owner[p] = 0; st.conquests = (st.conquests || 0) + 1;
      if (wasCap) {
        (st.vassals = st.vassals || {})[r] = { since: E.todayK() };
        extra = ` ${R.name} has fallen — they are now your vassal and will pay tribute every week.`;
        E.logEvent(`${name}, capital of ${R.name}, was taken by siege. ${R.name} swears fealty`, "battle");
      } else E.logEvent(`Battle of ${name}: victory over ${R.name}${gen ? " under " + gen.name : ""}`, "battle");
    } else E.logEvent(`Battle of ${name}: defeat against ${R.name}`, "battle");
    const lostTxt = Object.entries(lost).map(([k, n]) => `${n} ${unitName(k)}`).join(", ");
    (st.battleLog = st.battleLog || []).unshift({ d: E.todayK(), p: name, vs: R.name, win, lost: lostTxt });
    st.battleLog.length = Math.min(st.battleLog.length, 20);
    E.save();
    E.closeModal(); E.select(-1);
    anim = { from: fromProvince(p), to: p, t0: performance.now(), win };
    E.redraw();
    setTimeout(() => {
      anim = null; E.renderBase(); E.refresh();
      if (win && ST.confetti) ST.confetti([st.color, "#ffffff", "#f2c94c"]);
      E.modal(`<h2>${win ? (wasCap ? "The capital has fallen!" : "Victory!") : "Defeat"}</h2>
        <p class="tip">Battle of <b>${esc(name)}</b> against ${esc(R.name)} — your chances were ${Math.round(chance * 100)}%.</p>
        <p class="tip">${win ? `${esc(name)} is yours.${esc(extra)}` : "Your troops fell back."} ${lostTxt ? `Losses: ${esc(lostTxt)}.` : "No losses."}</p>
        <div class="m-actions"><button class="btn go" data-x>${win ? "Onwards" : "Regroup"}</button></div>`, e => { if (e.target.closest("[data-x]")) E.closeModal(); });
    }, 1700);
  }
  function battleModal(p) {
    const st = E.st, r = st.owner[p], R = st.rivals[r - 1], gens = generals();
    let gi = 0;
    const draw = () => {
      const gen = gens[gi] || null, A = attackPower(p, gen), D = provinceDef(p), ch = A / (A + D);
      const isCap = R.cap === p, left = PER_DAY - battlesToday();
      E.modal(`<h2>${isCap ? "Siege of " : "Attack "}${esc(E.map.P[p].name)}</h2>
        <p class="tip">${esc(R.name)} · ${E.PERS[E.persona(r)].label}${isCap ? " · <b>their capital</b> (defences ×2.5) — take it and the whole nation becomes your vassal" : ""}</p>
        <div class="war-bar"><span style="width:${Math.round(ch * 100)}%;background:${ch >= .5 ? "#6fcf97" : "#eb8c6a"}"></span></div>
        <p class="tip"><b>${Math.round(ch * 100)}%</b> chance to win · your strength ${A.toFixed(0)} vs their defence ${D.toFixed(0)}</p>
        ${gens.length ? `<div class="f-row">Lead with<div class="eras">${gens.map((g, i) => `<button class="chip${i === gi ? " on" : ""}" data-gen="${i}">${esc(g.name)} <small>(${esc(g.subject)} ${g.rank}, +${Math.round(g.bonus * 100)}%)</small></button>`).join("")}</div></div>`
          : `<p class="tip">No generals yet — a subject's general joins at Scholar rank (30h).</p>`}
        <p class="tip">Costs ${SUPPLIES} gold in supplies. You lose some troops either way — more if you lose. ${left} battle${left === 1 ? "" : "s"} left today.</p>
        <div class="m-actions"><button class="btn" data-x>Cancel</button><button class="btn go" data-fight ${left > 0 && totals().atk > 0 && st.gold >= SUPPLIES ? "" : "disabled"}>To battle</button></div>`, e => {
        const g = e.target.closest("[data-gen]");
        if (g) { gi = +g.dataset.gen; draw(); return; }
        if (e.target.closest("[data-fight]") && !e.target.closest("[data-fight]").disabled) { fight(p, gens[gi] || null); return; }
        if (e.target.closest("[data-x]")) E.closeModal();
      });
    };
    draw();
  }

  // ---------- army tab ----------
  function payer(kind) {
    const t = E.UNITS().filter(([id]) => E.kindOf(id) === kind).sort((a, b) => (E.st.pts[b[0]] || 0) - (E.st.pts[a[0]] || 0));
    return t[0] ? t[0][0] : null;
  }
  function recruit(kind, n) {
    const sid = payer(kind), c = UNITS[kind].cost * n;
    if (!sid || (E.st.pts[sid] || 0) < c) return;
    E.st.pts[sid] -= c; army()[kind] = count(kind) + n;
    E.save();
  }
  function showArmy() {
    const st = E.st, t = totals(), subs = E.SUBJ();
    const kinds = Object.keys(UNITS).filter(k => payer(k) || count(k));
    const vass = Object.keys(st.vassals || {}).map(r => st.rivals[r - 1].name);
    E.modal(`${E.realmTabs("army")}
      <p class="tip">Train troops with subject points, then tap a rival province on your border and choose <b>Attack</b>. Your army also helps fight off raids. Attack <b>${t.atk}</b> · Defence <b>${t.def}</b> · ${t.n} troops${E.streak() ? ` · streak bonus +${Math.min(30, E.streak() * 2)}%` : ""}.</p>
      ${kinds.map(k => { const sid = payer(k), have = sid ? Math.floor(st.pts[sid] || 0) : 0, U = UNITS[k];
        return `<div class="tech"><span><b>${unitName(k)} · ${count(k)}</b><small>atk ${U.atk} · def ${U.def} · ${U.note}${sid ? ` · paid with ${esc(subs[sid] ? subs[sid].name : "")}` : ""}</small></span>
          <span class="rec"><button class="btn" data-rec="${k}" data-n="1" ${sid && have >= U.cost ? "" : "disabled"}>+1 · ${U.cost}</button><button class="btn" data-rec="${k}" data-n="5" ${sid && have >= U.cost * 5 ? "" : "disabled"}>+5</button></span></div>`; }).join("") || `<p class="tip">Add subjects to train troops.</p>`}
      ${generals().length ? `<h3 class="t-head" style="margin-top:14px">Generals</h3>${generals().map(g => `<div class="tech"><span><b>${esc(g.name)}</b><small>${esc(g.subject)} · ${g.rank} · +${Math.round(g.bonus * 100)}% in battle</small></span></div>`).join("")}` : ""}
      ${vass.length ? `<h3 class="t-head" style="margin-top:14px">Vassals</h3><p class="tip">${vass.map(esc).join(", ")} — each pays 8 gold per province every Monday.</p>` : ""}
      ${(st.battleLog || []).length ? `<h3 class="t-head" style="margin-top:14px">Recent battles</h3>${st.battleLog.slice(0, 6).map(b => `<div class="tech"><span><b>${b.win ? "Victory" : "Defeat"} at ${esc(b.p)}</b><small>vs ${esc(b.vs)} · ${E.shortDate(b.d)}${b.lost ? " · lost " + esc(b.lost) : ""}</small></span></div>`).join("")}` : ""}
      <div class="m-actions"><button class="btn go" data-x>Close</button></div>`, e => {
      const b = e.target.closest("[data-rec]");
      if (b && !b.disabled) { recruit(b.dataset.rec, +b.dataset.n); E.refresh(); showArmy(); return; }
      if (E.tabClick(e)) return;
      if (e.target.closest("[data-x]")) E.closeModal();
    });
  }

  E.use({
    tabs: () => [["army", "Army"]],
    showTab: t => t === "army" ? (showArmy(), true) : null,
    sheet: p => {
      if (!canAttack(p)) return "";
      const gen = generals()[0] || null, A = attackPower(p, gen), D = provinceDef(p), ch = A / (A + D);
      const isCap = E.st.rivals[E.st.owner[p] - 1].cap === p;
      return totals().atk > 0
        ? `<button class="s-act attack" data-attack="${p}"><span>${isCap ? "Lay siege" : "Attack"} with your army<small>${Math.round(ch * 100)}% chance · ${SUPPLIES} gold supplies${isCap ? " · capital: take it to make them your vassal" : ""}</small></span><em>⚔</em></button>`
        : `<p class="s-note">Train an army (crown → Army) to attack this province instead of buying it.</p>`;
    },
    sheetClick: (e) => { const b = e.target.closest("[data-attack]"); if (!b) return null; battleModal(+b.dataset.attack); return true; },
    repel: () => { const d = totals().def; return d > 0 && Math.random() < Math.min(.5, d / (d + 40)) ? true : null; },
    weekly: (w, rep) => {
      const st = E.st; let gold = 0;
      for (const r in (st.vassals || {})) { let n = 0; for (let p = 0; p < E.map.N; p++) if (st.owner[p] === +r) n++; gold += n * 8; }
      if (gold) { st.gold += gold; rep.tribute = (rep.tribute || 0) + gold; E.logEvent(`Week of ${E.shortDate(w)}: vassals paid ${gold} gold in tribute`, "good"); }
    },
    animating: () => anim ? true : null,
    drawTop: (ctx, S) => {
      if (!anim) return;
      const m = E.map, t = Math.min(1, (performance.now() - anim.t0) / 1500);
      const [x1, y1] = S(m.P[anim.from].ax, m.P[anim.from].ay), [x2, y2] = S(m.P[anim.to].ax, m.P[anim.to].ay);
      ctx.save();
      // marching column
      for (let i = 0; i < 7; i++) {
        const u = Math.min(1, Math.max(0, t * 1.4 - i * .06)), x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u;
        ctx.fillStyle = E.st.color; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x + Math.sin(i * 2.1) * 6, y + Math.cos(i * 1.7) * 6, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      // clash
      if (t > .55) {
        const k = (t - .55) / .45;
        for (let i = 0; i < 14; i++) {
          const a = i / 14 * Math.PI * 2 + k * 3, d = 6 + k * 26;
          ctx.strokeStyle = i % 2 ? "#fff3c4" : "#e0565b"; ctx.globalAlpha = 1 - k * .6; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x2 + Math.cos(a) * d * .4, y2 + Math.sin(a) * d * .4); ctx.lineTo(x2 + Math.cos(a) * d, y2 + Math.sin(a) * d); ctx.stroke();
        }
        if (k > .7) { ctx.globalAlpha = 1; ctx.font = "800 22px Inter, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = anim.win ? "#6fcf97" : "#e0565b"; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 4;
          const txt = anim.win ? "VICTORY" : "DEFEAT"; ctx.strokeText(txt, x2, y2 - 30); ctx.fillText(txt, x2, y2 - 30); }
      }
      ctx.restore();
    },
    help: () => `<li><i style="background:#e0565b"></i><div><b>Armies</b> (crown → Army). Each subject trains its own troops with its points — law knights, science siege engines, medicine medics who cut losses, arts bards who raise morale… Tap a rival province on your border and <b>Attack</b>: your chance depends on your army, your best general (from subject mastery) and your study streak; each battle costs ${SUPPLIES} gold in supplies and some troops, ${PER_DAY} battles a day. Your army also helps repel raids.</div></li>
      <li><i style="background:#e2b43c"></i><div><b>Sieges & vassals.</b> A nation's capital has 2.5× defences (engineers help). Take it and the nation becomes your vassal: it stops raiding and growing, and pays 8 gold per province every Monday.</div></li>`,
  });
})();
