// Friends & alliances. Opt-in: you choose a nickname and get a friend code. Your public profile holds only that nickname,
// this week's study hours (total and per subject), your decree streak and a summary of your empire.
// Firestore: profiles/{uid} (readable by signed-in users, writable by the owner), codes/{CODE} → { uid }.
(() => {
  "use strict";
  const ST = window.StudyTimer;
  if (!ST) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const dk = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const kd = k => new Date(k + "T12:00:00");
  const todayK = () => dk(new Date());
  const addDays = (k, n) => { const d = kd(k); d.setDate(d.getDate() + n); return dk(d); };
  const weekOf = k => { const d = kd(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dk(d); };
  const get = (k, d) => { try { const v = localStorage.getItem("studyTimer." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem("studyTimer." + k, JSON.stringify(v)); } catch (e) {} };
  const ALLY_BONUS = 100, AID_COST = 100;

  let FB = window.FB || null;
  let me = null;                    // my profile as stored
  const friends = {};               // uid → profile
  const unsub = {};
  let err = "";
  // my friends list + ally choice live in my private account data (synced like the plan)
  let mine = Object.assign({ friends: [], ally: null, updated: 0 }, get("friends", {}));
  function saveMine() {
    mine.updated = Date.now(); set("friends", mine);
    ST.pushDoc && ST.pushDoc("friends", { json: JSON.stringify({ friends: mine.friends, ally: mine.ally }), updated: mine.updated });
  }
  window.addEventListener("studytimer:docs", e => {
    const r = e.detail.docs.friends;
    if (r && +r.updated > mine.updated) { try { Object.assign(mine, JSON.parse(r.json), { updated: +r.updated }); set("friends", mine); watchAll(); render(); } catch (x) {} }
    else if (!e.detail.fromCache && mine.updated > (r ? +r.updated || 0 : 0)) saveMine();
  });

  // ---------- my public profile ----------
  function weekStats(mon) {
    const h = ST.getHistory(), subs = ST.getSubjects(), by = {};
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const r = h[addDays(mon, i)]; if (!r) continue;
      total += +r.f || 0;
      for (const sid in (r.by || {})) if (subs[sid]) by[subs[sid].name] = (by[subs[sid].name] || 0) + (+r.by[sid] || 0);
    }
    return { total, by };
  }
  function lastWeekAllMet() {
    const mon = addDays(weekOf(todayK()), -7), h = ST.getHistory();
    const tg = ST.activeSubjects().filter(([, s]) => s.target > 0);
    if (!tg.length) return false;
    return tg.every(([sid, s]) => { let x = 0; for (let i = 0; i < 7; i++) { const r = h[addDays(mon, i)]; if (r && r.by) x += +r.by[sid] || 0; } return x >= s.target * 3600; });
  }
  function hoursBetween(from, to) {          // inclusive day keys
    const h = ST.getHistory(); let s = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) s += +((h[d] || {}).f || 0);
    return Math.round(s / 360) / 10;
  }
  function monthHours(key) {
    const h = ST.getHistory(); let s = 0;
    for (const d in h) if (d.slice(0, 7) === key) s += +h[d].f || 0;
    return Math.round(s / 360) / 10;
  }
  const monthKey = (off = 0) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + off); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
  function buildProfile() {
    const mon = weekOf(todayK()), w = weekStats(mon);
    // once a duel is over its hours are final, so both sides settle on the same two numbers
    const duel = me.duel ? Object.assign({}, me.duel, { hours: hoursBetween(me.duel.start, me.duel.end < todayK() ? me.duel.end : todayK()), final: me.duel.end < todayK() }) : null;
    const top = Object.entries(w.by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, s]) => ({ n: n.slice(0, 30), h: Math.round(s / 360) / 10 }));
    const emp = window.Empire && window.Empire.publicInfo ? window.Empire.publicInfo() : null;
    return {
      name: me.name, code: me.code, updated: Date.now(),
      week: { mon, hours: Math.round(w.total / 360) / 10, top },
      lastWeek: { mon: addDays(mon, -7), allMet: lastWeekAllMet() },
      empire: emp, ally: mine.ally || null, aid: me.aid || null,
      month: { key: monthKey(), hours: monthHours(monthKey()) }, lastMonth: { key: monthKey(-1), hours: monthHours(monthKey(-1)) },
      duel, joint: me.joint || null,
    };
  }
  let pubTimer = null;
  function publish(now) {
    if (!FB || !me) return;
    clearTimeout(pubTimer);
    pubTimer = setTimeout(async () => {
      try { me = Object.assign(me, buildProfile()); await FB.F.setDoc(FB.F.doc(FB.fs, "profiles", FB.uid), me); err = ""; }
      catch (e) { err = permErr(e); render(); }
    }, now ? 0 : 20000);
  }
  const permErr = e => e && /permission/i.test(e.code || e.message || "") ? "rules" : "Couldn't reach your account — try again in a moment.";

  // ---------- codes ----------
  const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const newCode = () => Array.from({ length: 6 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join("");
  async function enable(name) {
    if (!FB) return;
    try {
      let code;
      for (let i = 0; i < 5; i++) {
        code = newCode();
        const d = await FB.F.getDoc(FB.F.doc(FB.fs, "codes", code));
        if (!d.exists()) break;
      }
      await FB.F.setDoc(FB.F.doc(FB.fs, "codes", code), { uid: FB.uid });
      me = { name: name.slice(0, 24), code };
      me = Object.assign(me, buildProfile());
      await FB.F.setDoc(FB.F.doc(FB.fs, "profiles", FB.uid), me);
      err = "";
    } catch (e) { err = permErr(e); me = null; }
    render();
  }
  async function addFriend(code) {
    code = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 6) { ST.toast("A friend code has 6 letters/numbers", "#eb8c6a"); return; }
    if (me && code === me.code) { ST.toast("That's your own code", "#eb8c6a"); return; }
    try {
      const d = await FB.F.getDoc(FB.F.doc(FB.fs, "codes", code));
      if (!d.exists()) { ST.toast("No one has that code", "#eb8c6a"); return; }
      const uid = d.data().uid;
      if (!mine.friends.includes(uid)) { mine.friends.push(uid); saveMine(); }
      watchAll(); ST.toast("Friend added", "#6fcf97");
    } catch (e) { err = permErr(e); render(); }
  }
  function watchAll() {
    if (!FB) return;
    for (const uid of mine.friends) {
      if (unsub[uid]) continue;
      unsub[uid] = FB.F.onSnapshot(FB.F.doc(FB.fs, "profiles", uid), d => { friends[uid] = d.exists() ? d.data() : null; checkAlliance(); render(); }, e => { err = permErr(e); render(); });
    }
    for (const uid in unsub) if (!mine.friends.includes(uid)) { unsub[uid](); delete unsub[uid]; delete friends[uid]; }
  }

  // ---------- alliances ----------
  const allyProfile = () => mine.ally && friends[mine.ally];
  const allianceActive = () => { const a = allyProfile(); return !!(a && a.ally === FB.uid); };
  function checkAlliance() {
    if (!FB || !me) return;
    settleDuel();
    if (!allianceActive()) { checkWorld(); return; }
    const a = allyProfile(), lw = addDays(weekOf(todayK()), -7);
    // weekly bonus: both of you hit every target last week
    const got = get("allyBonus", {});
    if (!got[lw] && a.lastWeek && a.lastWeek.mon === lw && a.lastWeek.allMet && lastWeekAllMet() && window.Empire && window.Empire.grant) {
      if (window.Empire.grant(ALLY_BONUS, `Alliance with ${a.name}: you both hit every target — +${ALLY_BONUS} gold`)) {
        got[lw] = true; set("allyBonus", got); ST.toast(`Alliance bonus: +${ALLY_BONUS} gold`, "#f2c94c");
      }
    }
    checkWorld();
    // reinforcements your ally sent you this week
    const wk = weekOf(todayK());
    if (a.aid && a.aid.to === FB.uid && a.aid.week === wk && window.Empire && window.Empire.receiveAid) {
      if (window.Empire.receiveAid(wk, a.name)) ST.toast(`${a.name} sent reinforcements to your borders`, "#6fcf97");
    }
  }
  // ---------- duels: who studies more between two dates; the stake in gold goes to the winner ----------
  const DUEL_DAYS = [1, 3, 7], DUEL_STAKES = [50, 100, 200];
  const duelWith = uid => { const f = friends[uid]; return me && me.duel && f && f.duel && f.duel.id === me.duel.id ? f : null; };
  const duelBusy = () => !!(me && me.duel && !me.duel.settled);
  function proposeDuel(uid, days, stake) {
    if (!window.Empire || window.Empire.gold() < stake) { ST.toast(`You need ${stake} gold to put at stake`, "#eb8c6a"); return; }
    const start = todayK();
    me.duel = { id: Date.now().toString(36), with: uid, start, end: addDays(start, days - 1), stake };
    publish(true); render();
  }
  function acceptDuel(uid) {
    const f = friends[uid]; if (!f || !f.duel || f.duel.with !== FB.uid) return;
    if (!window.Empire || window.Empire.gold() < f.duel.stake) { ST.toast(`You need ${f.duel.stake} gold to accept`, "#eb8c6a"); return; }
    me.duel = { id: f.duel.id, with: uid, start: f.duel.start, end: f.duel.end, stake: f.duel.stake };
    publish(true); render();
  }
  function settleDuel() {
    const d = me && me.duel; if (!d || d.end >= todayK()) return;
    const E = window.Empire && window.Empire.core; if (!E || !E.st) return;
    const done = E.st.duelsDone || (E.st.duelsDone = {});
    // keep the finished duel on the profile for a few days so the other side can settle too, then clear it
    if (d.settled || done[d.id]) { d.settled = true; if (d.end < addDays(todayK(), -3)) { me.duel = null; publish(true); } return; }
    if (!d.final) { publish(true); return; }            // publish my final hours first
    const f = duelWith(d.with);
    if (!f) { if (d.end < addDays(todayK(), -2)) { done[d.id] = "void"; d.settled = true; E.save(); publish(true); } return; }   // never accepted
    if (!f.duel.final) return;                           // wait for their final hours
    const mine = +(d.hours || 0), theirs = +(f.duel.hours || 0);
    done[d.id] = mine > theirs ? "won" : mine < theirs ? "lost" : "draw";
    if (mine > theirs) { E.st.gold += d.stake; E.logEvent(`Duel won against ${f.name}: ${mine}h vs ${theirs}h — +${d.stake} gold`, "battle"); ST.toast(`Duel won! +${d.stake} gold`, "#f2c94c"); }
    else if (mine < theirs) { E.st.gold = Math.max(0, E.st.gold - d.stake); E.logEvent(`Duel lost to ${f.name}: ${mine}h vs ${theirs}h — −${d.stake} gold`, "battle"); ST.toast(`Duel lost to ${f.name}`, "#eb8c6a"); }
    else E.logEvent(`Duel with ${f.name} ended in a draw (${mine}h each)`, "battle");
    d.settled = true; E.save(); publish(true);
  }
  // ---------- joint wonder: both allies pour gold into one project ----------
  const JOINT_GOAL = 3000, JOINT_NAME = "Friendship Wonder";
  function jointProgress() {
    const a = allyProfile(); if (!allianceActive()) return null;
    const mineG = me.joint && me.joint.with === mine.ally ? me.joint.gold : 0;
    const theirs = a.joint && a.joint.with === FB.uid ? a.joint.gold : 0;
    return { mine: mineG, theirs, total: mineG + theirs };
  }
  function giveJoint(n) {
    if (!allianceActive() || !window.Empire || !window.Empire.spend(n)) { ST.toast(`You need ${n} gold`, "#eb8c6a"); return; }
    me.joint = { with: mine.ally, gold: ((me.joint && me.joint.with === mine.ally) ? me.joint.gold : 0) + n };
    publish(true); checkWorld(); render();
  }
  let jointDone = false;
  // ---------- allied realm on your own map, joint wonder completion, monthly crown ----------
  function checkWorld() {
    const E = window.Empire && window.Empire.core; if (!E || !E.st || !E.map || !me) return;
    const st = E.st, before = JSON.stringify(st);
    // allied realm: the ally takes over one rival nation slot on your map and grows with their real empire
    if (allianceActive()) {
      const a = allyProfile(), emp = a.empire || {};
      if (!st.allyRealm || st.allyRealm.uid !== mine.ally) {
        if (st.allyRealm) restoreRealm(E);
        let best = 0, bs = 1e9;
        st.rivals.forEach((R, i) => { const r = i + 1; if (E.isVassal(r) || E.warWith(r)) return; let n = 0; for (let p = 0; p < E.map.N; p++) if (st.owner[p] === r) n++;
          const sc = (E.persona(r) === "peaceful" ? -1000 : 0) + n; if (n && sc < bs) { bs = sc; best = r; } });
        if (best) { st.allyRealm = { uid: mine.ally, r: best, oldName: st.rivals[best - 1].name }; E.logEvent(`${a.name}'s realm joined your map as an ally`, "peace"); }
      }
      if (st.allyRealm) {
        const r = st.allyRealm.r;
        st.allyRealm.color = emp.color || "#6fcf97";
        st.rivals[r - 1].name = (emp.name || a.name).slice(0, 20);
        (st.treaties = st.treaties || {})[r] = "9999-12-31";
        // grow towards the ally's real size (two provinces per update at most)
        let n = 0; for (let p = 0; p < E.map.N; p++) if (st.owner[p] === r) n++;
        for (let k = 0; k < 2 && n < (emp.provinces || 0); k++) {
          const opts = []; for (let p = 0; p < E.map.N; p++) if (st.owner[p] === r) for (const q of E.map.P[p].nb) if (st.owner[q] === -1) opts.push(q);
          if (!opts.length) break; st.owner[opts[Math.floor(Math.random() * opts.length)]] = r; n++;
        }
      }
    } else if (st.allyRealm) restoreRealm(E);
    // joint wonder
    const jp = jointProgress();
    if (jp && jp.total >= JOINT_GOAL && !(st.jointWonders || {})[mine.ally]) {
      (st.jointWonders = st.jointWonders || {})[mine.ally] = E.todayK();
      E.logEvent(`The ${JOINT_NAME} with ${allyProfile().name} is complete — +10% gold for both realms`, "era");
      ST.toast(`${JOINT_NAME} complete!`, "#f2c94c"); ST.confetti && ST.confetti(["#f2c94c", "#6fcf97", "#ffffff"]);
    }
    jointDone = Object.keys(st.jointWonders || {}).length > 0;
    // monthly crown: most hours among you and your friends last month
    const lm = monthKey(-1), crowns = st.monthCrowns || (st.monthCrowns = {});
    if (!crowns[lm] && mine.friends.length && new Date().getDate() >= 1) {
      const mineH = monthHours(lm);
      const others = mine.friends.map(u => friends[u]).filter(f => f && f.lastMonth && f.lastMonth.key === lm).map(f => f.lastMonth.hours);
      if (others.length && mineH > 0) {
        crowns[lm] = mineH > Math.max(...others) ? "won" : "no";
        if (crowns[lm] === "won") { st.gold += 100; E.logEvent(`You studied the most among your friends in ${lm} — the monthly crown and +100 gold`, "era"); ST.toast("Monthly crown! +100 gold", "#f2c94c"); }
      }
    }
    if (JSON.stringify(st) !== before) { E.save(); E.renderBase(); }
  }
  function restoreRealm(E) {
    const st = E.st, ar = st.allyRealm; if (!ar) return;
    if (st.rivals[ar.r - 1]) st.rivals[ar.r - 1].name = ar.oldName;
    if (st.treaties) delete st.treaties[ar.r];
    E.logEvent("The alliance ended — the allied realm on your map returns to its old rulers", "peace");
    st.allyRealm = null;
  }
  if (window.Empire && window.Empire.core) window.Empire.core.use({ goldBonus: () => jointDone ? .1 : 0 });

  function sendAid() {
    const a = allyProfile(), wk = weekOf(todayK());
    if (!allianceActive() || (me.aid && me.aid.week === wk)) return;
    if (!window.Empire || !window.Empire.spend(AID_COST)) { ST.toast(`You need ${AID_COST} gold`, "#eb8c6a"); return; }
    me.aid = { to: mine.ally, week: wk };
    publish(true); ST.toast(`Reinforcements sent to ${a.name}`, "#6fcf97"); render();
  }

  // ---------- UI ----------
  const fmtH = h => h < 1 ? Math.round(h * 60) + "m" : h.toFixed(1).replace(/\.0$/, "") + "h";
  let board = "week";
  const E_short = k => { const d = kd(k); return d.getDate() + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]; };
  function duelModal(uid) {
    const f = friends[uid]; if (!f) return;
    if (!(window.Empire && window.Empire.core && window.Empire.core.st)) { ST.toast("Found your empire first — duels are played for gold", "#eb8c6a"); return; }
    let days = 1, stake = 50;
    let ov = $("duelOv");
    if (!ov) { ov = document.createElement("div"); ov.id = "duelOv"; ov.className = "recap-ov"; document.body.appendChild(ov); }
    const draw = () => { ov.innerHTML = `<div class="guide"><h2>Duel ${esc(f.name)}</h2>
      <p class="onb-p">Whoever studies more in total wins the stake from the other. It starts today; ${esc(f.name)} has to accept it.</p>
      <div class="yr-row">${DUEL_DAYS.map(d => `<button class="chip${d === days ? " on" : ""}" data-days="${d}">${d === 1 ? "Today" : d + " days"}</button>`).join("")}</div>
      <div class="yr-row">${DUEL_STAKES.map(s => `<button class="chip${s === stake ? " on" : ""}" data-stake="${s}">${s} gold</button>`).join("")}</div>
      <div class="yr-row onb-actions"><button class="btn" data-x>Cancel</button><button class="btn go" data-go>Send challenge</button></div></div>`; ov.hidden = false; };
    ov.onclick = e => {
      const a = e.target.closest("[data-days]"), s = e.target.closest("[data-stake]");
      if (a) { days = +a.dataset.days; draw(); } else if (s) { stake = +s.dataset.stake; draw(); }
      else if (e.target.closest("[data-go]")) { ov.hidden = true; proposeDuel(uid, days, stake); ST.toast("Challenge sent", "#6fcf97"); }
      else if (e.target.closest("[data-x]") || e.target === ov) ov.hidden = true;
    };
    draw();
  }
  function render() {
    const sec = $("tab-friends"); if (!sec || sec.hidden) return;
    if (!window.FIREBASE_CONFIG) { sec.innerHTML = `<p class="help">Friends need account sync, which isn't set up for this copy of the app.</p>`; return; }
    if (!FB) { sec.innerHTML = `<div class="fr-empty"><h3>Study with friends</h3><p class="help">Sign in (bottom of this panel) to add friends, compare your weeks and form an alliance between your empires.</p></div>`; return; }
    if (err === "rules") { sec.innerHTML = `<div class="fr-empty"><h3>Almost there</h3><p class="help">The friends feature needs one extra rule in the app's Firebase settings (Firestore → Rules). Whoever set up this app can add it — the timer's owner has the exact text.</p></div>`; return; }
    if (!me) {
      sec.innerHTML = `<div class="fr-empty"><h3>Study with friends</h3>
        <p class="help">Turn this on to get a friend code. Friends you add see only: your nickname, this week's study hours (total and per subject), your decree streak and your empire's name, size and era. Never your email, notes or exact schedule.</p>
        <div class="yr-row"><input type="text" id="frName" maxlength="24" placeholder="Nickname" value="${esc(get("nick", ""))}"><button class="btn go" id="frOn">Turn on friends</button></div>
        ${err ? `<p class="help bad">${esc(err)}</p>` : ""}</div>`;
      return;
    }
    const wk = weekOf(todayK()), mk = monthKey(), lm = monthKey(-1);
    const rows = [{ uid: FB.uid, p: me, self: true }].concat(mine.friends.map(uid => ({ uid, p: friends[uid] })).filter(x => x.p));
    const score = p => board === "month" ? (p.month && p.month.key === mk ? p.month.hours : 0) : (p.week && p.week.mon === wk ? p.week.hours : 0);
    rows.sort((a, b) => score(b.p) - score(a.p));
    // last month's crown holder
    let crownUid = null, crownH = 0;
    rows.forEach(x => { const h = x.p.lastMonth && x.p.lastMonth.key === lm ? x.p.lastMonth.hours : 0; if (h > crownH) { crownH = h; crownUid = x.uid; } });
    const crestOf = p => p.empire && p.empire.crest && window.EmpireRuler ? `<span class="fr-crest">${window.EmpireRuler.crestSVG(p.empire.crest, 16)}</span>` : "";
    const d = me.duel, df = d ? duelWith(d.with) : null, dfName = d && friends[d.with] ? friends[d.with].name : "";
    const incoming = duelBusy() ? [] : mine.friends.map(u => ({ u, f: friends[u] })).filter(x => x.f && x.f.duel && x.f.duel.with === FB.uid && x.f.duel.end >= todayK() && !x.f.duel.settled && !(me.duel && me.duel.id === x.f.duel.id));
    const jp = jointProgress();
    const active = allianceActive(), a = allyProfile();
    sec.innerHTML = `
      <div class="fr-code"><span>Your friend code</span><b>${esc(me.code)}</b><button class="btn" id="frShare">Share</button></div>
      <div class="yr-row"><input type="text" id="frAdd" maxlength="8" placeholder="Friend's code" autocapitalize="characters"><button class="btn go" id="frAddBtn">Add friend</button></div>
      ${a ? `<div class="fr-ally ${active ? "on" : ""}"><b>${active ? "Alliance with " + esc(a.name) : "Alliance proposed to " + esc(a.name)}</b>
        <small>${active ? `When you both hit every weekly target you each get +${ALLY_BONUS} gold. Once a week you can send reinforcements (${AID_COST} gold): your ally's raids that week take 2 provinces fewer.`
          : `Waiting for ${esc(a.name)} to choose you as their ally too.`}</small>
        ${active ? `<button class="btn" id="frAid" ${me.aid && me.aid.week === wk ? "disabled" : ""}>${me.aid && me.aid.week === wk ? "Reinforcements sent this week" : `Send reinforcements · ${AID_COST} gold`}</button>` : ""}</div>` : ""}
      ${active && jp ? `<div class="fr-ally on"><b>${(window.Empire.core.st.jointWonders || {})[mine.ally] ? "✓ " : ""}${JOINT_NAME} with ${esc(a.name)}</b>
        <small>Pour gold into one shared wonder. When it reaches ${JOINT_GOAL} gold you both get +10% gold from all study, forever. You: ${jp.mine} · ${esc(a.name)}: ${jp.theirs}</small>
        <div class="war-bar thin"><span style="width:${Math.min(100, jp.total / JOINT_GOAL * 100)}%;background:#f2c94c"></span></div>
        ${jp.total < JOINT_GOAL ? `<span class="rec"><button class="btn" data-joint="50">+50 gold</button><button class="btn" data-joint="200">+200 gold</button></span>` : ""}</div>` : ""}
      ${incoming.map(x => `<div class="fr-ally"><b>${esc(x.f.name)} challenges you to a duel</b><small>${x.f.duel.start === x.f.duel.end ? "Today" : E_short(x.f.duel.start) + " – " + E_short(x.f.duel.end)} · ${x.f.duel.stake} gold at stake · whoever studies more wins it</small><button class="btn go" data-accept="${x.u}">Accept duel</button></div>`).join("")}
      ${d && !d.settled ? `<div class="fr-ally duel"><b>Duel with ${esc(dfName || "a friend")}</b>
        <small>${df ? `You <b>${hoursBetween(d.start, todayK())}h</b> · ${esc(dfName)} <b>${df.duel.hours || 0}h</b> · ends ${E_short(d.end)} · ${d.stake} gold at stake` : `Waiting for ${esc(dfName)} to accept · ${d.stake} gold · until ${E_short(d.end)}`}</small></div>` : ""}
      <div class="yr-row board-tabs"><button class="chip${board === "week" ? " on" : ""}" data-board="week">This week</button><button class="chip${board === "month" ? " on" : ""}" data-board="month">This month</button>
        ${crownUid ? `<span class="help">👑 ${esc((rows.find(x => x.uid === crownUid) || {}).p.name || "")} won last month</span>` : ""}</div>
      <div class="fr-list">${rows.map((x, i) => { const p = x.p, w = p.week && p.week.mon === wk ? p.week : { hours: 0, top: [] }, e = p.empire, sc = score(p);
        const isAlly = mine.ally === x.uid, mutual = isAlly && p.ally === FB.uid, wantsMe = p.ally === FB.uid && !isAlly;
        return `<div class="fr-row${x.self ? " me" : ""}"><div class="fr-rank">${i + 1}</div>
          <div class="fr-mid"><div class="fr-name">${crestOf(p)}<b>${x.uid === crownUid ? "👑 " : ""}${esc(p.name)}${x.self ? " (you)" : ""}</b>${mutual ? `<em class="pers">ally</em>` : ""}${wantsMe ? `<em class="pers">wants to ally</em>` : ""}</div>
            <div class="fr-top">${(w.top || []).slice(0, 4).map(t => `${esc(t.n)} ${fmtH(t.h)}`).join(" · ") || "no study yet this week"}</div>
            ${e ? `<div class="fr-emp"><i style="background:${/^#[0-9a-f]{6}$/i.test(e.color) ? e.color : "#888"}"></i>${esc(e.rank)} of ${esc(e.name)} · ${e.provinces} provinces · ${esc(e.era)}${e.streak ? ` · ${e.streak}-day streak` : ""}</div>` : ""}</div>
          <div class="fr-h"><b>${fmtH(sc || 0)}</b>${x.self ? "" : `<span>${!duelBusy() ? `<button class="linkish" data-duel="${x.uid}">duel</button>` : ""}${isAlly ? `<button class="linkish" data-unally="${x.uid}">end alliance</button>` : `<button class="linkish" data-ally="${x.uid}">${wantsMe ? "accept alliance" : "ally"}</button>`}
            <button class="linkish" data-rm="${x.uid}">remove</button></span>`}</div></div>`; }).join("")}</div>
      ${mine.friends.length ? "" : `<p class="help">Share your code with a friend and add theirs — you'll see each other's week here.</p>`}
      ${err ? `<p class="help bad">${esc(err)}</p>` : ""}
      <p class="help">Your profile updates a few times an hour. <button class="linkish" id="frOff">Turn off friends</button></p>`;
  }
  document.addEventListener("click", e => {
    const sec = $("tab-friends"); if (!sec || !sec.contains(e.target)) return;
    if (e.target.id === "frOn") { const n = $("frName").value.trim(); if (!n) { ST.toast("Pick a nickname", "#eb8c6a"); return; } set("nick", n); enable(n); }
    if (e.target.id === "frAddBtn") addFriend($("frAdd").value);
    if (e.target.id === "frShare") {
      const text = `Add me on Study Timer — my friend code is ${me.code}\n${location.origin + location.pathname}`;
      if (navigator.share) navigator.share({ text }).catch(() => {}); else { try { navigator.clipboard.writeText(text); ST.toast("Copied", "#6fcf97"); } catch (x) {} }
    }
    if (e.target.id === "frAid") sendAid();
    const bd = e.target.closest("[data-board]"); if (bd) { board = bd.dataset.board; render(); }
    const jg = e.target.closest("[data-joint]"); if (jg) giveJoint(+jg.dataset.joint);
    const ac = e.target.closest("[data-accept]"); if (ac) acceptDuel(ac.dataset.accept);
    const du = e.target.closest("[data-duel]"); if (du) duelModal(du.dataset.duel);
    const al = e.target.closest("[data-ally]");
    if (al) { mine.ally = al.dataset.ally; saveMine(); publish(true); render(); }
    if (e.target.closest("[data-unally]")) { mine.ally = null; saveMine(); publish(true); render(); }
    const rm = e.target.closest("[data-rm]");
    if (rm && confirm("Remove this friend?")) { mine.friends = mine.friends.filter(u => u !== rm.dataset.rm); if (mine.ally === rm.dataset.rm) mine.ally = null; saveMine(); watchAll(); publish(true); render(); }
    if (e.target.id === "frOff" && confirm("Turn off friends? Your profile and code are removed; your friends list is kept for later.")) disable();
  });
  async function disable() {
    try {
      if (me && me.code) await FB.F.deleteDoc(FB.F.doc(FB.fs, "codes", me.code));
      await FB.F.deleteDoc(FB.F.doc(FB.fs, "profiles", FB.uid));
    } catch (e) {}
    me = null; render();
  }

  async function start() {
    FB = window.FB;
    try {
      const d = await FB.F.getDoc(FB.F.doc(FB.fs, "profiles", FB.uid));
      me = d.exists() ? d.data() : null;
    } catch (e) { if (/permission/i.test(e.code || e.message || "")) err = "rules"; }
    watchAll();
    if (me) publish(true);
    render();
  }
  if (window.FB) start(); else window.addEventListener("fb:ready", start, { once: true });
  window.addEventListener("studytimer:change", () => { if (me) publish(false); });

  window.Social = { render, _debug: { me: () => me, checkAlliance } };
})();
