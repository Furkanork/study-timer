// Empire add-on: a storyline in ten chapters. Each has a short story, a goal checked against your empire, and a reward.
(() => {
  "use strict";
  const E = window.Empire && window.Empire.core;
  if (!E) return;
  const ST = E.ST, esc = E.esc;

  const riverProvinces = () => {
    const m = E.map, set = new Set();
    for (const r of m.rivers || []) for (const [x, y] of r) { const p = m.prov[Math.round(y) * E.W + Math.round(x)]; if (p >= 0) set.add(p); }
    return set;
  };
  const owned = () => E.ownedList().length;
  const landShare = () => { const m = E.map; let land = 0, mine = 0; for (let p = 0; p < m.N; p++) { if (!m.P[p].main) continue; land++; if (E.st.owner[p] === 0) mine++; } return mine / Math.max(1, land); };
  const buildKinds = () => { const s = new Set(); for (const p in E.st.bld) if (E.st.owner[p] === 0) for (const sid in E.st.bld[p]) s.add(sid.split("~")[0]); return s.size; };

  const CH = [
    { title: "A humble beginning", story: "A handful of farms, a muddy square, and a ruler with more books than soldiers. Every great realm started smaller than this.",
      goal: "Rule 5 provinces", check: () => [owned(), 5], reward: 100 },
    { title: "The builders", story: "Word spreads that knowledge here turns into stone and timber. Masons arrive at the gates, asking what to build first.",
      goal: "Raise buildings for 3 different subjects", check: () => [buildKinds(), 3], reward: 150 },
    { title: "The river valley", story: "Whoever holds the river holds the trade, the harvest and the roads. The valley waits for a ruler patient enough to unite it.",
      goal: "Rule 3 provinces a river flows through", check: () => { const rp = riverProvinces(); return [E.ownedList().filter(p => rp.has(p)).length, Math.min(3, rp.size || 1)]; }, reward: 200 },
    { title: "Iron and oath", story: "Neighbours grow jealous of a realm that grows by the hour. Steel must now stand beside the scroll.",
      goal: "Win a battle or an exam campaign", check: () => [((E.st.battleLog || []).some(b => b.win) || (E.st.trophies || []).some(t => t.won)) ? 1 : 0, 1], reward: 200 },
    { title: "An age of learning", story: "The old ways fade. Scholars talk of new machines, new laws, new music — the world itself seems to turn a page.",
      goal: "Reach the Medieval era", check: () => [Math.min(1, E.eraIdx()), 1], reward: 250 },
    { title: "The masterwork", story: "True mastery leaves a mark that outlives its maker. Let one subject become legend in stone.",
      goal: "Raise a Masterwork (a subject at Master rank)", check: () => [Object.keys(E.st.master || {}).length ? 1 : 0, 1], reward: 300 },
    { title: "Crown of nations", story: "A crown that rules one people is a crown. A crown others kneel to is an empire.",
      goal: "Make a rival nation your vassal", check: () => [Object.keys(E.st.vassals || {}).length ? 1 : 0, 1], reward: 400 },
    { title: "Wonder of the age", story: "Travellers will cross seas to see it. Children will be told it was built by hours of quiet study.",
      goal: "Complete a wonder", check: () => [["law", "trade", "health", "learn", "math", "science", "arts", "write", "listen"].some(k => E.wonderDone(k)) ? 1 : 0, 1], reward: 400 },
    { title: "Renaissance", story: "Painters, printers and inventors fill the capital. History will call this the realm's golden age.",
      goal: "Reach the Renaissance", check: () => [Math.min(2, E.eraIdx()), 2], reward: 500 },
    { title: "Master of the continent", story: "From coast to mountain, one banner flies. The chronicles will need a whole new volume.",
      goal: "Rule 60% of the continent", check: () => [Math.round(landShare() * 100), 60], reward: 1000 },
  ];
  const cur = () => E.st.chapter || 0;
  function progress(i) { try { const [have, need] = CH[i].check(); return { have, need, done: have >= need }; } catch (e) { return { have: 0, need: 1, done: false }; } }

  function showChapter(i, justDone) {
    const c = CH[i], pr = progress(i);
    E.modal(`<h2>${justDone ? "Chapter complete" : "Chapter " + (i + 1)}: ${esc(c.title)}</h2>
      <p class="chap-story">${esc(c.story)}</p>
      <p class="tip"><b>Goal:</b> ${esc(c.goal)} — ${Math.min(pr.have, pr.need)}/${pr.need}${c.goal.includes("%") ? "%" : ""}. <b>Reward:</b> ${c.reward} gold.</p>
      <div class="chap-list">${CH.map((x, j) => `<div class="tech ${j < cur() ? "done" : j > cur() ? "locked" : ""}"><span><b>${j < cur() ? "✓ " : ""}${j + 1}. ${esc(x.title)}</b><small>${esc(x.goal)}</small></span></div>`).join("")}</div>
      <div class="m-actions"><button class="btn go" data-x>${justDone && i + 1 < CH.length ? "On to chapter " + (i + 2) : "Close"}</button></div>`, e => { if (e.target.closest("[data-x]")) E.closeModal(); });
  }
  function check(silent) {
    const st = E.st; let i = cur();
    while (i < CH.length && progress(i).done) {
      st.gold += CH[i].reward;
      (st.chapters = st.chapters || {})[i] = E.todayK();
      E.logEvent(`Chapter ${i + 1} — ${CH[i].title} — complete (+${CH[i].reward} gold)`, "era");
      st.chapter = ++i;
      if (!silent && E.isOpen()) { const k = i - 1; setTimeout(() => showChapter(k, true), 600); }
    }
  }

  E.use({
    onSync: silent => { if (E.st.chapter == null) E.st.chapter = 0; check(silent); },
    pills: () => { const i = cur(); if (i >= CH.length) return ""; const pr = progress(i);
      return `<button class="pill court chap" data-chap="1" title="Storyline">📜 Ch. ${i + 1}: ${esc(CH[i].title)} <b>${Math.min(pr.have, pr.need)}/${pr.need}</b></button>`; },
    pillClick: e => { if (!e.target.closest("[data-chap]")) return null; showChapter(Math.min(cur(), CH.length - 1)); return true; },
    help: () => `<li><i style="background:#c9a37a"></i><div><b>Storyline.</b> Ten chapters, from a humble beginning to mastering the continent. The current chapter's goal is in the top bar — each one pays gold when done. Rule most of the continent (or make every rival your vassal) and you can found a new realm in a new world (New Game+), keeping a permanent +10% gold legacy for each continent you've conquered. Choose the kind of world — continent, archipelago, highlands, desert or frozen north — and where your capital stands.</div></li>`,
  });
})();
