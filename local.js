(function () {
'use strict';
const roles = window.AbhyaasRole;
if (window.AbhyaasLocal?.cloud) {
  if (!window.AbhyaasLocal.selectedRole) roles.redirect('/choose-role.html');
  return;
}

const names = { student:'Student', teacher:'Teacher', class:'Class', admin:'Admin' };
const root = new URL('.', document.currentScript.src);
const session = window.AbhyaasAccount;
const isDemo = session?.demo === true;
const isAdmin = window.AbhyaasAdminActive === true;
const rememberedGuest = !!roles.saved('guest');
const baseRole = isAdmin ? 'admin' : session?.role || (rememberedGuest ? 'student' : '');
if (!Object.hasOwn(names,baseRole)) {
  roles.redirect('/login');
  return;
}

const accountId = isDemo ? 'demo' : baseRole === 'admin' ? null : session?.id;
const scope = accountId || (isAdmin ? 'admin' : 'guest');
const previous = sessionStorage.getItem('abhyaas.classMode.' + (accountId || baseRole))
  || (isDemo ? sessionStorage.getItem('abhyaas.demo.role') : '');
const selectedRole = roles.enter(scope, previous);
if (!selectedRole) {
  roles.redirect('/choose-role.html', isDemo);
  return;
}

const params = new URLSearchParams(location.search);
const joiningLive = location.pathname.endsWith('/live.html') && params.get('host') !== '1';
const id = joiningLive ? baseRole : selectedRole;
const signedInName = typeof session?.displayName === 'string' ? session.displayName : '';
const profileId = role => accountId ? accountId+'.'+role : role;
const MAX_RESULTS = 3000;
const normal = s => String(s || '').toLowerCase();
const display = key => names[key] || key;
const accountFor = role => {
  const profile = JSON.parse(localStorage.getItem('aa.profile.'+profileId(role)) || '{}');
  const accountName = role === id
    ? signedInName || (isDemo ? 'Demo player' : accountId ? 'Profile' : role === 'student' ? 'Guest' : names[role])
    : names[role];
  return {id:role,role,name:profile.nickname || accountName};
};
const users = Object.fromEntries(Object.keys(names).map(role=>[role,accountFor(role)]));
if (isDemo) for (const [key,name] of Object.entries(window.AbhyaasDemo?.classmates || {})) {
  users[key] = { id:key, role:'student', name };
}
const account = users[id];
const prefix = accountId ? 'abhyaas.data.'+accountId+'.' : 'abhyaas.data.';
const store = {
  async get(key,options) {
    const value=localStorage.getItem(prefix+key);
    if (value===null && key==='settings') return {leaderboard:true};
    return options?.type==='json' ? JSON.parse(value) : value;
  },
  async setJSON(key,value) { localStorage.setItem(prefix+key, JSON.stringify(value)); },
  async delete(key) { localStorage.removeItem(prefix+key); }
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const BASE_CSS = `*{box-sizing:border-box}html,body{margin:0;min-height:100%}
body{font-family:Rubik,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#fff;background-color:#320d2d;background-image:radial-gradient(circle at 20% 0%,#6e1e57 0,transparent 55%),radial-gradient(circle at 100% 100%,#4a1240 0,transparent 50%);background-attachment:fixed;min-height:100vh}
.center{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.card{width:100%;max-width:400px;background:rgba(56,20,50,.92);border:1px solid rgba(255,255,255,.14);border-radius:20px;padding:30px 28px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1.15rem;margin-bottom:22px}
h1{font-size:1.55rem;margin:0 0 6px}p.sub{margin:0 0 22px;color:#e9cde1;font-size:.95rem;line-height:1.45}
label{display:block;font-size:.88rem;color:#e9cde1;margin:14px 0 6px}
input,select{width:100%;font:inherit;font-size:1.05rem;padding:12px 14px;border-radius:11px;border:1px solid rgba(255,255,255,.22);background:rgba(0,0,0,.25);color:#fff;outline:none}
select option{color:#000}input:focus,select:focus{border-color:#ffd25c;box-shadow:0 0 0 3px rgba(255,210,92,.25)}
.pw{position:relative}.pw input{padding-right:52px}
.eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:40px;height:40px;border:0;border-radius:9px;background:transparent;color:#e9cde1;cursor:pointer;display:grid;place-items:center}
.eye:hover{background:rgba(255,255,255,.1);color:#fff}.eye svg{width:22px;height:22px}
.go{display:block;width:100%;margin-top:22px;padding:13px;border:0;border-radius:12px;background:#ffd25c;color:#320d2d;font:inherit;font-weight:700;font-size:1.05rem;cursor:pointer;text-align:center;text-decoration:none}
.go:hover{background:#ffdd80}
.err{background:rgba(235,74,96,.22);border:1px solid rgba(255,164,179,.5);color:#ffd0d7;border-radius:10px;padding:10px 12px;font-size:.92rem;margin-bottom:6px}
.ok{background:rgba(26,197,138,.18);border:1px solid rgba(135,245,187,.5);color:#bff7da;border-radius:10px;padding:10px 12px;font-size:.92rem;margin-bottom:6px}
.links{display:flex;justify-content:space-between;gap:10px;margin-top:20px;font-size:.92rem}
.links a,a.lnk{color:#ffe198;text-decoration:none}.links a:hover,a.lnk:hover{text-decoration:underline}
.help{margin:22px 0 0;padding-top:14px;border-top:1px solid rgba(255,255,255,.12);color:#dcbcd2;font-size:.85rem;line-height:1.45;text-align:center}`;
const ADMIN_CSS = `.wrap{max-width:1200px;margin:0 auto;padding:26px 20px 60px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px;flex-wrap:wrap}.top .brand{margin:0}
.nav{display:flex;gap:16px;flex-wrap:wrap;font-size:.92rem}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:0 0 22px}
.stat{background:rgba(56,20,50,.85);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px 16px}.stat b{display:block;font-size:1.6rem}.stat span{color:#e9cde1;font-size:.85rem}
section.box{background:rgba(56,20,50,.88);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:20px;margin-bottom:22px}
section.box h2{margin:0 0 4px;font-size:1.2rem}section.box p.note{margin:0 0 14px;color:#dcbcd2;font-size:.88rem}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:.9rem}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.1);white-space:nowrap;vertical-align:middle}
th{color:#ffe198;font-weight:600;font-size:.8rem;text-transform:uppercase;letter-spacing:.03em;position:sticky;top:0;background:#3a1434}
td input,td select{padding:7px 9px;font-size:.9rem;border-radius:8px;min-width:120px}td input[name=name]{min-width:190px}td input.pwin{min-width:150px;font-family:ui-monospace,Menlo,monospace}
.pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:.78rem;font-weight:700}
.p-ok{background:#1f6b4f;color:#c9f7e1}.p-bad{background:#7b2335;color:#ffd0d7}.hostck{display:inline-flex;gap:4px;align-items:center;font-size:.78rem;margin-top:4px;white-space:nowrap}.hostck input{width:auto}.p-role{background:#5a2a6a;color:#f1d7ff}.p-warn{background:#7a5a12;color:#ffe9b0}
.btn{font:inherit;font-size:.85rem;font-weight:600;padding:7px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;cursor:pointer}
.btn:hover{background:rgba(255,255,255,.16)}.btn.y{background:#ffd25c;color:#320d2d;border-color:#ffd25c}.btn.r{border-color:#ff9aac;color:#ffc3ce}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:end}.row label{margin:0 0 4px}.row>div{flex:1;min-width:160px}
.msg{margin-bottom:16px}.inline{display:inline}.filters{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}.filters select{width:auto;min-width:180px;padding:8px 10px;font-size:.9rem}
.muted{color:#cfaec6}.tall{max-height:520px;overflow:auto}`;
function pct(r) { return r.total ? Math.round((r.score / r.total) * 100) : 0; }
const IST = 5.5 * 3600e3;
const dayKey = t => new Date(new Date(t).getTime() + IST).toISOString().slice(0, 10);
function weekStart() {
  const d = new Date(Date.now() + IST);
  const back = (d.getUTCDay() + 6) % 7;            // Monday = 0
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - back * 86400e3 - IST).toISOString();
}
async function getJSON(store, key, fallback) {
  if (!store) return fallback;
  try { const v = await store.get(key, { type: "json" }); return v ?? fallback; } catch (e) { return fallback; }
}
const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function summarize(rowsIn, frozen = [], boosted = []) {
  const everything = rowsIn.filter(r => r && r.total);
  const tests = everything.filter(r => r.source !== "QOTD").sort((a, b) => (a.time < b.time ? -1 : 1));
  const answered = tests.reduce((s, r) => s + (r.answered ?? r.total), 0);
  const correct = tests.reduce((s, r) => s + r.score, 0);
  const avg = tests.length ? Math.round(tests.reduce((s, r) => s + pct(r), 0) / tests.length) : 0;
  const split = { correct, wrong: 0, skipped: 0, timeout: 0 };
  for (const r of tests) {
    const sk = r.skipped || 0, to = r.timeout || 0;
    split.skipped += sk; split.timeout += to;
    split.wrong += r.wrong ?? Math.max(0, (r.answered ?? r.total) - r.score - sk - to);
  }
  const chapters = {};
  for (const r of tests) {
    if (!r.chapter) continue;
    const k = r.subject + "|" + r.chapter;
    const c = chapters[k] || (chapters[k] = { subject: r.subject, chapter: r.chapter, ch: null, tests: 0, sum: 0, best: 0, latest: 0 });
    c.tests++; c.sum += pct(r); c.best = Math.max(c.best, pct(r)); c.latest = pct(r);
    if (r.ch != null) c.ch = r.ch;
  }
  const chList = Object.values(chapters).map(c => ({ subject: c.subject, chapter: c.chapter, ch: c.ch, tests: c.tests, best: c.best, latest: c.latest, avg: Math.round(c.sum / c.tests) }))
    .sort((a, b) => a.avg - b.avg);
  const weak = chList.filter(c => c.tests >= 2 && c.avg < 80).slice(0, 3);
  const days = [...new Set(everything.map(r => dayKey(r.time)).concat(frozen || []))].sort();
  let run = 0, bestRun = 0, prev = null;
  const boost = new Set(boosted || []);
  for (const d of days) { const step = boost.has(d) ? 2 : 1; run = prev && Date.parse(d) - Date.parse(prev) === 86400e3 ? run + step : step; bestRun = Math.max(bestRun, run); prev = d; }
  const streak = prev === dayKey(Date.now()) || prev === dayKey(Date.now() - 86400e3) ? run : 0;
  const bySubject = {};
  for (const r of tests) if (r.subject) bySubject[r.subject] = (bySubject[r.subject] || 0) + 1;
  let hot = 0, hotBest = 0;
  for (const r of tests) { hot = pct(r) >= 80 ? hot + 1 : 0; hotBest = Math.max(hotBest, hot); }
  const subjectsDone = new Set(tests.filter(r => r.source === "Quiz").map(r => r.subject).filter(Boolean)).size;
  const badges = [
    ["first", "🎯", "First test", "Finish your first test", tests.length >= 1],
    ["perfect", "💯", "Perfect score", "Get every question right in a test of 5 or more", tests.some(r => r.total >= 5 && r.score === r.total)],
    ["q100", "📚", "100 questions", "Answer 100 questions", answered >= 100],
    ["q500", "🏅", "500 questions", "Answer 500 questions", answered >= 500],
    ["streak7", "🔥", "7-day streak", "Practise 7 days in a row", bestRun >= 7],
    ["allsub", "🧪", "Every subject", "Finish a test in Physics, Chemistry, Biology and Maths", subjectsDone >= 4],
    ["hot5", "🏆", "On fire", "Score 80% or more in 5 tests in a row", hotBest >= 5],
    ["practice10", "🧠", "Practice pro", "Finish 10 practice sessions", tests.filter(r => r.source === "Practice").length >= 10],
  ].map(([id, icon, name, how, got]) => ({ id, icon, name, how, got }));
  return {
    tests: tests.length, answered, correct, avg, streak, bestStreak: bestRun, split, bySubject, chapters: chList, weak, badges,
    timeline: tests.slice(-40).map(r => ({ time: r.time, pct: pct(r), chapter: r.chapter, source: r.source })),
  };
}

async function applyAnswers(store, id, qa) {
  if (!store || !Array.isArray(qa) || !qa.length) return;
  const items = qa.slice(0, 200).map(x => (Array.isArray(x) ? x.map(n => Math.trunc(Number(n))) : []))
    .filter(x => x.length === 3 && x.every(Number.isFinite) && x[0] >= 0 && x[0] < 100 && x[1] >= 0 && x[1] < 100000 && x[2] >= 0 && x[2] <= 5);
  if (!items.length) return;
  const now = new Date().toISOString();
  const mk = "mistakes/" + id;
  const m = await getJSON(store, mk, {});
  for (const [c, q, v] of items) {
    const k = c + ":" + q;
    if (v !== 0) m[k] = { c, q, w: (m[k]?.w || 0) + 1, r: 0, t: now, v };
    else if (m[k]) { m[k].r = (m[k].r || 0) + 1; if (m[k].r >= 2) delete m[k]; }
  }
  const keys = Object.keys(m);
  if (keys.length > 1500) keys.sort((a, b) => (m[a].t < m[b].t ? -1 : 1)).slice(0, keys.length - 1500).forEach(k => delete m[k]);
  await store.setJSON(mk, m);
  const byCh = {};
  for (const [c, q, v] of items) if (v < 4) (byCh[c] = byCh[c] || []).push([q, v === 0 ? 1 : 0]);
  await Promise.all(Object.entries(byCh).map(async ([c, list]) => {
    const k = "qstats/" + c;
    const s = await getJSON(store, k, {});
    for (const [q, ok] of list) { const e = s[q] || (s[q] = [0, 0]); e[0] += ok; e[1] += 1; }
    await store.setJSON(k, s);
  }));
}

// ---------- coins and power-ups ----------
// Every leaderboard point also gives one coin. Coins are spent in the power-up shop; spending never lowers points.
// kind: q = use during a question · use = switch on for your next practice test · auto = works by itself · live = Live Quiz only
const SHOP = {
  fifty:    { name: "50:50", price: 15, icon: "✂️", kind: "q", about: "Removes two wrong options from one question." },
  remove1:  { name: "Remove one", price: 7, icon: "🪓", kind: "q", about: "Removes one wrong option from one question." },
  hint:     { name: "Hint", price: 10, icon: "💡", kind: "q", about: "Shows the topic of the current question." },
  peek:     { name: "Class peek", price: 12, icon: "👀", kind: "q", about: "Shows what % of the class got this question right before." },
  stop:     { name: "Stop time", price: 20, icon: "⏸️", kind: "q", about: "Stops the timer for one question." },
  time:     { name: "Extra time", price: 10, icon: "⏱️", kind: "q", about: "Adds 15 seconds to one question." },
  retry:    { name: "Second chance", price: 25, icon: "🔁", kind: "q", about: "After a wrong answer, try that question again." },
  swap:     { name: "Swap question", price: 20, icon: "🔄", kind: "q", about: "Practice page: swaps the question for a different one from the same chapter." },
  double:   { name: "Double points", price: 40, icon: "✖️2", kind: "use", about: "Your next practice test gives 2× leaderboard points." },
  triple:   { name: "Triple points", price: 90, icon: "🔥", kind: "use", about: "Your next practice test gives 3× leaderboard points." },
  chapter:  { name: "Chapter master", price: 40, icon: "📚", kind: "use", about: "Your next practice test on your weakest chapter gives 2× points." },
  booster:  { name: "Coin booster", price: 30, icon: "💰", kind: "use", about: "Your next practice test gives 2× coins (points stay normal)." },
  slow:     { name: "Slow motion", price: 25, icon: "⏳", kind: "use", about: "Your next timed practice test gets 50% more time on every question." },
  autoretry:{ name: "Auto second chance", price: 45, icon: "🔁", kind: "use", about: "For one practice test, every wrong answer gets a second try by itself (up to 3)." },
  streak:   { name: "Streak boost", price: 35, icon: "🔥", kind: "use", about: "Today counts as 2 days for your streak and streak badges." },
  freeze:   { name: "Streak freeze", price: 50, icon: "🧊", kind: "auto", about: "Saves your streak if you miss a day (used by itself, hold up to 3)." },
  bank:     { name: "Coin bank", price: 50, icon: "🏦", kind: "bank", about: "Put 50 coins away and get 60 back after 3 days." },
  mystery:  { name: "Mystery box", price: 8, icon: "🎁", kind: "box", about: "Opens straight away: a random power-up, sometimes a rare one." },
  shield:   { name: "Shield", price: 20, icon: "🛡️", kind: "live", about: "Live Quiz: if you get a question wrong, you still get 200 points." },
  speed:    { name: "Speed boost", price: 20, icon: "⚡", kind: "live", about: "Live Quiz: this question's speed bonus counts double." },
  hide:     { name: "Hide my score", price: 10, icon: "🤫", kind: "live", about: "Live Quiz: your name is hidden on the scoreboard until the end." },
};
const USE_FLAGS = ["double", "triple", "chapter", "booster", "slow", "autoretry"];
const BOX = [["remove1", 25], ["hint", 25], ["fifty", 15], ["time", 15], ["stop", 8], ["retry", 6], ["peek", 4], ["double", 2]];
const SPIN = [["c5", 30], ["c10", 20], ["c20", 8], ["hint", 15], ["remove1", 12], ["fifty", 10], ["time", 5]];
function pickWeighted(list) { let t = list.reduce((n, x) => n + x[1], 0), r = Math.random() * t; for (const x of list) { if ((r -= x[1]) < 0) return x[0]; } return list[0][0]; }
const pmul = r => (r.x3 ? 3 : r.x2 ? 2 : 1);
function walletView(c, w) {
  return { coins: c.coins, earned: c.earned, spent: c.spent, inv: w.inv, on: w.on, doubleNext: !!w.on.double,
    boostToday: (w.boosted || []).includes(dayKey(Date.now())), spunToday: w.spin === dayKey(Date.now()),
    bank: (w.bank || []).filter(d => Date.parse(d.due) > Date.now()), frozen: (w.frozen || []).slice(-10), shop: SHOP };
}
const canHost = a => !!a && !a.blocked && ((a.role === "admin" || a.role === "teacher") ? a.host !== false : a.role === "student" ? a.host === true : false);
const emptyWallet = () => ({ spent: 0, inv: {}, on: {}, bank: [], boosted: [], frozen: [] });
async function getWallet(store, id) {
  const w = await getJSON(store, "wallet/" + id, null);
  const out = { ...emptyWallet(), ...(w || {}), inv: { ...((w && w.inv) || {}) }, on: { ...((w && w.on) || {}) } };
  if (out.doubleNext) { out.on.double = true; } delete out.doubleNext;
  return out;
}
// coins already paid back from the coin bank
const banked = w => (w.bank || []).filter(d => Date.parse(d.due) <= Date.now()).reduce((n, d) => n + d.amt, 0);
const spentOf = w => (w.spent || 0) - banked(w);
function earnedOf(rows) { return pointRows(rows).reduce((n, r) => n + r.score * pmul(r) * (r.c2 ? 2 : 1), 0); }
async function coinsOf(store, id) {
  const [rows, w] = await Promise.all([getJSON(store, "results/" + id, []), getWallet(store, id)]);
  const earned = earnedOf(rows.map(r => ({ ...r, user: id })));
  return { earned, spent: spentOf(w), coins: Math.max(0, earned - spentOf(w)), wallet: w, rows };
}
async function coinsMap(store, ids) {
  const out = {};
  const [res, wal] = await Promise.all([store.getMany ? store.getMany(ids.map(i => "results/" + i)) : null, store.getMany ? store.getMany(ids.map(i => "wallet/" + i)) : null]);
  for (const id of ids) {
    let rows = [], w = emptyWallet();
    try { rows = res ? JSON.parse(res["results/" + id] || "[]") : await getJSON(store, "results/" + id, []); } catch (e) {}
    try { w = { ...w, ...(wal ? JSON.parse(wal["wallet/" + id] || "null") || {} : await getJSON(store, "wallet/" + id, {})) }; } catch (e) {}
    out[id] = Math.max(0, earnedOf(rows.map(r => ({ ...r, user: id }))) - spentOf(w));
  }
  return out;
}
// Streak freeze: if a student missed day(s) and holds freezes, use them to fill the gap (at most 3 days).
function useFreezes(rows, w) {
  const inv = w.inv || {};
  if (!(inv.freeze > 0)) return false;
  const days = new Set(rows.filter(r => r && r.total).map(r => dayKey(r.time)).concat(w.frozen || []));
  if (!days.size) return false;
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400e3);
  if (days.has(today) || days.has(yest)) return false;
  const last = [...days].sort().pop();
  const gap = [];
  for (let t = Date.parse(last + "T00:00:00Z") + 86400e3; dayKey(t - IST) < today; t += 86400e3) gap.push(new Date(t).toISOString().slice(0, 10));
  if (!gap.length || gap.length > 3 || gap.length > inv.freeze) return false;
  inv.freeze -= gap.length; w.frozen = (w.frozen || []).concat(gap).slice(-60); w.inv = inv;
  return gap.length;
}

// Points leaderboard: +1 for every correct answer in practice (the quiz in Practice mode, the My progress
// practice page and the question of the day). Nothing is taken away. Only students are ranked (not Class Quiz or Admin).
// To stop point farming, only the first finish of the same test on the same day counts.
function pointRows(rows) {
  const seen = new Set(), out = [];
  for (const r of rows.slice().sort((a, b) => (a.time < b.time ? -1 : 1))) {
    if (!r || !r.total) continue;
    const practice = r.source === "Practice" || r.source === "QOTD" || r.source === "Live" || (r.source === "Quiz" && (r.mode || "Practice") === "Practice");
    if (!practice) continue;
    const what = r.source === "Quiz" ? "A" + r.ch + "." + r.test : r.source === "QOTD" || r.source === "Live" ? "Q" + (r.runId || "") : "P" + (r.ch ?? "m") + "." + (r.difficulty || "");
    const key = r.user + "|" + dayKey(r.time) + "|" + what;
    if (seen.has(key)) continue;
    seen.add(key); out.push(r);
  }
  return out;
}
function rankBoard(per, users, me) {
  const all = Object.values(per).map(p => ({ id: p.id, name: users[p.id]?.name || display(p.id), points: p.points, tests: p.tests }));
  const ranked = all.filter(p => p.points > 0).sort((a, b) => b.points - a.points || a.tests - b.tests || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  ranked.forEach((p, i) => { if (p.points !== prev) { rank = i + 1; prev = p.points; } p.rank = rank; });
  const mine = ranked.find(p => p.id === me);
  return {
    players: ranked.length,
    top: ranked.slice(0, 10).map(p => ({ id: p.id, rank: p.rank, name: p.name, points: p.points, tests: p.tests, me: p.id === me })),
    me: users[me]?.role === "student" ? { rank: mine ? mine.rank : null, points: mine ? mine.points : 0, tests: mine ? mine.tests : 0 } : null,
  };
}
async function leaderboard(store, users, me) {
  const since = weekStart(), lastWeek = new Date(Date.parse(since) - 7 * 86400e3).toISOString();
  const ids = Object.keys(users).filter(k => users[k].role === "student");
  const rows = pointRows(await readResults(store, ids));
  const week = {}, all = {}, prevWeek = {};
  const add = (map, r) => { const p = map[r.user] || (map[r.user] = { id: r.user, points: 0, tests: 0 }); p.points += r.score * pmul(r); p.tests++; };
  for (const r of rows) {
    add(all, r);
    if (r.time >= since) add(week, r);
    else if (r.time >= lastWeek) add(prevWeek, r);
  }
  let improved = null;
  for (const id of ids) {
    const up = (week[id]?.points || 0) - (prevWeek[id]?.points || 0);
    if (up > 0 && (!improved || up > improved.up)) improved = { name: users[id].name, up, me: id === me };
  }
  // Star of the week: last week's top scorer(s), shown in the banner all of this week.
  const pv = Object.values(prevWeek), best = Math.max(0, ...pv.map(p => p.points));
  const star = best > 0 ? { names: pv.filter(p => p.points === best).map(p => users[p.id]?.name || display(p.id)), points: best } : null;
  const coins = await coinsMap(store, ids);
  const out = { since, week: rankBoard(week, users, me), all: rankBoard(all, users, me), improved, star };
  for (const b of [out.week, out.all]) for (const p of b.top) p.coins = coins[p.id] ?? 0;
  if (out.week.me) out.week.me.coins = out.all.me.coins = coins[me] ?? 0;
  return out;
}
async function readResults(store, ids) {
  if (!store) return [];
  const all = [];
  if (store.getMany) {
    try {
      const got = await store.getMany(ids.map(id => "results/" + id));
      for (const id of ids) { const v = got["results/" + id]; if (!v) continue; const list = JSON.parse(v); if (Array.isArray(list)) for (const r of list) all.push({ ...r, user: id }); }
      return all.sort((a, b) => (a.time < b.time ? 1 : -1));
    } catch (e) { all.length = 0; }
  }
  await Promise.all(ids.map(async id => {
    try { const list = await store.get("results/" + id, { type: "json" }); if (Array.isArray(list)) for (const r of list) all.push({ ...r, user: id }); } catch (e) {}
  }));
  return all.sort((a, b) => (a.time < b.time ? 1 : -1));
}
function quizExtras(id, account) {
  const admin = baseRole === "admin";
  return `<div id="aaHello" role="status"><b>Hi, ${esc(account.name)}!</b> <span id="aaGreeting"></span></div>
<div id="aaBar" data-account-role="${baseRole}" data-view-role="${id}" data-quiz-mode="${account.role === "class" ? "class" : canHost(account) ? "host" : "practice"}"><a href="/__account" title="Profile">👤 ${esc(account.name)}</a><a href="/me/" class="aaN">📊 My progress</a>${account.role === "student" ? '<a href="/me/#power" id="aaCoins" title="Your coins: spend them in the power-up shop">🪙 …</a>' : ""}${account.role !== "class" ? `<a href="/live.html${canHost(account) ? "?host=1" : ""}">🎮 ${canHost(account) ? "Host Live Quiz" : "Join Live Quiz"}</a>` : ""}<button type="button" id="aaSuggest">💡 Suggestion</button>${admin ? '<a href="/__admin">⚙️ Admin</a>' : ""}</div>
<div id="aaPlay"><button type="button" id="aaReportBtn" title="Report a problem with this question">⚠️ Report</button><button type="button" id="aaProjBtn" title="Big screen mode for a projector">📽️ Projector</button></div>
<div id="aaShop" class="aaShopWrap" hidden><div class="aaBox" role="dialog" aria-modal="true" aria-labelledby="aaShopT" style="max-width:720px"><div class="aaTop2"><h2 id="aaShopT" style="margin:0">⚡ Power-up shop</h2><span id="aaShopInfo"></span></div><div id="aaShopBody"></div><div style="text-align:right"><button type="button" id="aaShopClose">Back to quiz</button></div></div></div>
<div id="aaModal" hidden><div class="aaBox" role="dialog" aria-modal="true" aria-labelledby="aaMT"><h2 id="aaMT"></h2><p id="aaMQ"></p>
<label id="aaRL" for="aaReason">What is wrong?</label><select id="aaReason"><option>The answer marked right is wrong</option><option>Spelling or typing mistake</option><option>Picture problem</option><option>The question is unclear</option><option>Other</option></select>
<label for="aaNote" id="aaNL">Anything to add? (optional)</label><textarea id="aaNote" maxlength="600"></textarea><p id="aaMsg" role="status"></p>
<div class="aaBtns"><button type="button" id="aaCancel">Cancel</button><button type="button" id="aaSend">Send</button></div></div></div>
<style>
#aaHello{position:fixed;top:84px;left:50%;transform:translateX(-50%);z-index:40;padding:8px 18px;border-radius:999px;background:#ffd25c;color:#320d2d;font:500 .95rem Rubik,system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.25);animation:aaHide .4s ease 7s forwards}
#aaHello b{font-weight:700}@keyframes aaHide{to{opacity:0;visibility:hidden}}
#aaBar,#aaPlay{position:fixed;left:14px;bottom:10px;z-index:40;display:flex;gap:8px;flex-wrap:wrap}
#aaBar a,#aaBar button,#aaPlay button{padding:8px 13px;border-radius:999px;background:rgba(56,20,50,.92);border:1px solid rgba(255,255,255,.2);color:#fff;font:600 .9rem Rubik,system-ui,sans-serif;text-decoration:none;white-space:nowrap;max-width:40vw;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
#aaBar a:hover,#aaBar button:hover,#aaPlay button:hover{background:#5a2350}#aaBar a.aaN{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaPlay{left:auto;right:14px;bottom:auto;top:84px}#aaPlay button{padding:6px 11px;font-size:.82rem;opacity:.85}
html.light #aaBar a,html.light #aaBar button,html.light #aaPlay button{background:#fff;color:#320d2d;border-color:#e3c6d8}html.light #aaBar a.aaN{background:#ffd25c}
body:not(.lobby) #aaBar,body:not(.lobby) #aaHello,body:not(.lobby) #aaTop{display:none}body:not(.playing) #aaPlay{display:none}
body.lobby{padding-bottom:58px}
#aaTop{display:flex;flex-direction:column;gap:10px;margin:14px auto 0;max-width:1100px;width:100%;padding:0 20px;box-sizing:border-box;position:relative;z-index:2}
.aaAnn{padding:12px 16px;border-radius:14px;background:#ffd25c;color:#320d2d;font:600 1rem Rubik,system-ui,sans-serif}.aaAnn.important{background:#e5485f;color:#fff}
.aaRow{display:flex;gap:10px;flex-wrap:wrap;align-items:stretch}
.aaCard{flex:1;min-width:240px;padding:12px 14px;border-radius:14px;background:rgba(56,20,50,.85);border:1px solid rgba(255,255,255,.16);color:#fff;font:400 .92rem Rubik,system-ui,sans-serif}
.aaCard b{font-weight:700}.aaCard .ok{color:#7df0b5}.aaCard .due{color:#ffd25c}html.light .aaCard{background:#fff;color:#320d2d;border-color:#ecd3e2}
.aaStreak{flex:0 0 auto;min-width:0;text-align:center;font-weight:700}
#aaModal,#aaShop{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:18px}#aaModal[hidden],#aaShop[hidden]{display:none}
#aaShopClose{font:700 .95rem Rubik,system-ui,sans-serif;padding:10px 16px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#fff;cursor:pointer}
.aaBox{width:100%;max-width:460px;background:#3a1434;color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:18px;padding:22px;font:400 1rem Rubik,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.aaBox h2{margin:0 0 6px;font-size:1.25rem}.aaBox p{margin:0 0 8px;color:#e9cde1;font-size:.92rem;line-height:1.4}.aaBox label{display:block;margin:12px 0 6px;font-size:.88rem;color:#e9cde1}
.aaBox select,.aaBox textarea{width:100%;font:inherit;padding:10px 12px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.25);color:#fff}.aaBox select option{color:#000}.aaBox textarea{min-height:90px}
.aaBtns{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}.aaBtns button{font:inherit;font-weight:700;padding:10px 16px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#fff;cursor:pointer}.aaBtns #aaSend{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaBoard{margin-top:18px}#aaBoard table{width:100%;border-collapse:collapse}#aaBoard td,#aaBoard th{padding:8px 10px;text-align:left;border-bottom:1px solid rgba(127,127,127,.25)}#aaBoard tr.me{background:rgba(255,210,92,.22);font-weight:700}
html.aaProj body.playing main.arena{zoom:1.3}
html.aaNoClass .mode[data-i="3"],html.aaNoClass .classModes{display:none!important}
#aaPow{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;margin:12px auto 0;max-width:900px;font:600 .9rem Rubik,system-ui,sans-serif}
#aaPow .aaPowT{opacity:.8;margin-right:4px}
#aaPow button{font:inherit;padding:7px 12px;border-radius:999px;border:1px solid rgba(255,210,92,.6);background:rgba(255,210,92,.12);color:inherit;cursor:pointer}
#aaPow button:hover:not(:disabled){background:#ffd25c;color:#320d2d}#aaPow button:disabled{opacity:.4;cursor:default}
#aaPow button b{margin-left:4px;padding:0 6px;border-radius:999px;background:rgba(0,0,0,.25)}
#aaPow .aaHint{flex-basis:100%;text-align:center;padding:8px 12px;border-radius:12px;background:rgba(255,210,92,.15);font-weight:500}
.answer.aaGone{visibility:hidden}
#aaShop .aaGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin:12px 0}
#aaShop .aaItem{border:1px solid rgba(127,127,127,.35);border-radius:14px;padding:10px 12px;font-size:.9rem;line-height:1.35}
#aaShop .aaItem b{font-size:1rem}#aaShop .aaItem button{margin-top:8px;width:100%;font:700 .9rem Rubik,system-ui,sans-serif;padding:8px;border-radius:10px;border:0;background:#ffd25c;color:#320d2d;cursor:pointer}
#aaShop .aaItem button:disabled{opacity:.45;cursor:default}#aaShop .aaTop2{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
#aaToast{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:60;padding:10px 18px;border-radius:999px;background:#ffd25c;color:#320d2d;font:600 .95rem Rubik,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3)}
.aaCard.late{border-color:#ff7a8f;background:rgba(150,30,55,.9)}.aaCard.late .due{color:#ffd0d7;font-weight:700}html.light .aaCard.late{background:#ffe3e8;border-color:#e5485f}html.light .aaCard.late .due{color:#b3243c}
.aaStar{padding:12px 16px;border-radius:14px;background:linear-gradient(90deg,#ffd25c,#ffb347);color:#320d2d;font:600 1rem Rubik,system-ui,sans-serif}
.aaQ .aaQq{font-size:1.05rem;font-weight:600;margin:6px 0 10px;line-height:1.4}.aaQ .aaQo{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.aaQ .aaQo button{font:inherit;text-align:left;padding:9px 12px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.2);color:inherit;cursor:pointer}.aaQ .aaQo button:hover:not(:disabled){border-color:#ffd25c}
.aaQ .aaQo button.r{background:#1f7a55;border-color:#4ade80;color:#fff}.aaQ .aaQo button.w{background:#8a2438;border-color:#ff7a8f;color:#fff}.aaQ .aaQo b{margin-right:6px}html.light .aaQ .aaQo button{background:#fff7fb;border-color:#e3c6d8}
@media(max-width:600px){.aaQ .aaQo{grid-template-columns:1fr}}
.aaTabs{display:flex;gap:6px;margin:6px 0 10px}.aaTabs button{font:inherit;font-weight:600;padding:6px 12px;border-radius:999px;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;cursor:pointer}.aaTabs button.on{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaReview{margin-top:18px}#aaReview summary{cursor:pointer;margin-top:14px}#aaReview .aaRvTop{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between}#aaReview .aaRvBtns{display:flex;gap:8px;flex-wrap:wrap}
#aaReview .aaRvBtns button{font:inherit;font-weight:700;padding:9px 14px;border-radius:11px;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;cursor:pointer}#aaReview .aaRvBtns button.p{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaReview .aaRvI{padding:10px 12px;border-radius:12px;border:1px solid rgba(127,127,127,.3);margin:8px 0;line-height:1.45}#aaReview .aaRvI .g{color:#4ade80;font-weight:600}#aaReview .aaRvI .x{color:#ff8a9c}html.light #aaReview .aaRvI .g{color:#137a4f}html.light #aaReview .aaRvI .x{color:#b3243c}
#aaReview .aaRvI small{opacity:.75}#aaReview h3{margin:16px 0 4px}
@media print{#aaBar,#aaPlay,#aaHello,header,.resultActions,#aaReview .aaRvBtns{display:none!important}#aaReview details{display:block}#aaReview details>*{display:block}}html.aaProj body.playing #aaProjBtn{background:#ffd25c;color:#320d2d}
@media(max-width:900px){#aaBar{position:static;justify-content:center;margin:0 auto 28px;padding:0 12px}#aaHello{top:70px;white-space:normal;width:max-content;max-width:92vw;text-align:center}#aaPlay{top:auto;bottom:8px;right:8px}#aaProjBtn{display:none}}
</style>
<script>(function(){
 var hour = new Date().getHours();
 var greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
 document.getElementById('aaGreeting').textContent = greeting + '.';
 var P='quizvolt6.v1.'+window.AbhyaasLocal.id+'.run.',SENT='aa.sent.v2.'+window.AbhyaasLocal.id,set=Storage.prototype.setItem,modesN=['Practice','Team-wise','Roll no. wise'],ME=${JSON.stringify(account.role)},CAN_CLASS=ME==='class'||ME==='admin'||ME==='teacher';
 if(!CAN_CLASS)document.documentElement.classList.add('aaNoClass');
 function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
 function $(s){return document.querySelector(s);}
 var bankP=null;function bank(){if(!bankP)bankP=fetch('/bank.json?v=2',{credentials:'same-origin'}).then(function(r){return r.json();}).catch(function(){bankP=null;return null;});return bankP;}
 function sent(){try{return JSON.parse(localStorage.getItem(SENT)||'{}');}catch(e){return {};}}
 var reviewRun=null,lastSubject='',boardFor=null,home=null,boardTab='week',boardData=null;
 function head(){var el=$('header .subject');return el?el.textContent.trim():'';}
 function watch(){var m=head().match(/^Class 6 *[·•] *(.+)$/);if(m)lastSubject=m[1].trim();decorate();}
 // ---- send each finished test, with the questions answered, so progress, mistakes and the leaderboard work ----
 function report(g){
  if(!g||!g.id||(g.status!=='complete'&&g.status!=='ended'))return;
  var s=sent(),key=g.id+':'+g.status+':'+(g.answers||[]).length;if(s[key])return;
  var a=g.answers||[],correct=0,wrong=0,skipped=0,timeout=0;
  for(var i=0;i<a.length;i++){if(a[i]===0)correct++;else if(a[i]===4)skipped++;else if(a[i]===5)timeout++;else wrong++;}
  var chap=head(),subj=lastSubject;if(/^Class 6/.test(chap))chap='';
  bank().then(function(b){
   var qa=[];try{var chapter=b.chapters[g.ch];chap=chapter.title;subj=b.subjects[chapter.subject];var forms=chapter.v,row=forms[g.n%forms.length];for(var i=0;i<a.length;i++)qa.push([g.ch,row[i],a[i]]);}catch(e){}
   if(g.mode&&CAN_CLASS&&qa.length)sendClassRun(g,qa,subj,chap);
   var body={source:'Quiz',runId:g.id,ch:g.ch,subject:subj,chapter:chap,test:(g.n%500)+1,mode:modesN[g.mode]||'Practice',score:correct,total:g.total,answered:a.length,wrong:wrong,skipped:skipped,timeout:timeout,ended:g.status==='ended',qa:qa};
   return fetch('/__api/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',keepalive:true});
  }).then(function(r){if(r&&r.ok){r.clone().json().then(function(j){if(j&&j.x3)toast('🔥 Triple points! This test counts 3 times.');else if(j&&j.x2)toast('✖️2 Double points! This test counts twice.');if(j&&j.c2)setTimeout(function(){toast('💰 Coin booster: coins doubled!');},3600);refreshCoins();}).catch(function(){});s=sent();s[key]=1;set.call(localStorage,SENT,JSON.stringify(s));if(g.status==='complete'){boardFor=g.id;decorate();}}}).catch(function(){});
 }
 function winnerOf(g){
  if(g.mode!==1||g.status!=='complete')return '';
  var pts=[],i;for(i=0;i<g.t;i++)pts.push(-((g.deductions&&g.deductions[i])||0));
  for(i=0;i<g.answers.length;i++)if(g.answers[i]===0)pts[i%g.t]++;
  var best=Math.max.apply(null,pts),w=[];for(i=0;i<g.t;i++)if(pts[i]===best)w.push('Team '+'ABCDEFGH'.charAt(i));
  return w.length===g.t?'All tied':w.join(' & ')+' ('+best+')';
 }
 // Reports for attempts saved before the student count was recorded use their original rotation.
 function rollsInRun(g){return Number.isSafeInteger(g.rollCount)&&g.rollCount>0?g.rollCount:24;}
 function sendClassRun(g,qa,subj,chap){
  var body={runId:g.id,ch:g.ch,chapter:chap,subject:subj,test:(g.n%500)+1,mode:modesN[g.mode],teams:g.mode===1?g.t:rollsInRun(g),total:g.total,ended:g.status==='ended',
   winner:winnerOf(g),deductions:g.deductions||[],answers:qa.map(function(x){return x[2];}),qids:qa.map(function(x){return x[1];})};
  fetch('/__api/classrun',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',keepalive:true}).catch(function(){});
 }
 Storage.prototype.setItem=function(k,v){set.call(this,k,v);try{if(this===window.localStorage&&String(k).indexOf(P)===0)report(JSON.parse(v));}catch(e){}};
 // ---- home screen: announcement, assigned tests, streak ----
 function loadHome(){fetch('/__api/home',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null;}).then(function(h){home=h;var t=$('#aaTop');if(t)t.remove();decorate();
  if(h&&h.qotd)bank().then(function(b){QB=b;paintQ();});
  if(h){paintCoins();if(h.froze)toast('🧊 Streak freeze used for '+h.froze+' missed day'+(h.froze>1?'s':'')+'. Your streak is safe!');}}).catch(function(){});}
 function dayAfter(d){try{return new Date(Date.parse(d+'T00:00:00Z')+864e5).toISOString().slice(0,10);}catch(e){return '';}}
 // ---- question of the day ----
 var QB=null,qSub=null,qPicks={};
 var RX=/what happens|why|establish|average|works best|predict|would happen|best explains|most likely|conclude|[0-9]/i;
 function hashStr(t){var h=2166136261;for(var i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
 // A hard question for this subject and day: questions the class gets wrong most, Maths Challenge questions, or thinking/calculation questions.
 function autoPick(b,date,s,hard){
  var isMath=b.subjects[s]==='Math',classHard=[],other=[],all=[];
  (hard||[]).forEach(function(x){var ch=b.chapters[x[0]],r=ch&&ch.q[x[1]];if(r&&ch.subject===s&&ch.number&&!r[4])classHard.push(x);});
  b.chapters.forEach(function(ch,c){if(!ch.number||ch.subject!==s)return;ch.q.forEach(function(r,q){if(r[4])return;all.push([c,q]);if(isMath?/challenge/i.test(r[5]||''):RX.test(r[1]))other.push([c,q]);});});
  var pool=classHard.length>=5?classHard:classHard.concat(other);if(!pool.length)pool=all;if(!pool.length)return null;
  var x=pool[hashStr('aice'+date+':'+s)%pool.length];return {ch:x[0],q:x[1]};
 }
 function pickFor(s){var Q=home.qotd,m=Q.mine&&Q.mine[s];if(m)return {ch:m.ch,q:m.q};if(Q.picks&&Q.picks[s])return Q.picks[s];if(!qPicks[s])qPicks[s]=autoPick(QB,Q.date,s,Q.hard);return qPicks[s];}
 function qotdHtml(){
  var Q=home.qotd;if(!QB)return '🔥 <b>Questions of the day</b> · loading…';
  var subs=[];QB.subjects.forEach(function(n,i){if(QB.chapters.some(function(c){return c.subject===i&&c.number;}))subs.push(i);});
  if(qSub===null){qSub=subs[0];for(var u=0;u<subs.length;u++)if(!(Q.mine&&Q.mine[subs[u]])){qSub=subs[u];break;}}
  var done=subs.filter(function(i){return Q.mine&&Q.mine[i];}).length,right=subs.filter(function(i){return Q.mine&&Q.mine[i]&&Q.mine[i].v===0;}).length;
  var h='🔥 <b>Challenge questions of the day</b> <span style="opacity:.75">· '+done+'/'+subs.length+' done'+(done?' · '+right+' right':'')+'</span><div class="aaTabs" role="tablist">';
  subs.forEach(function(i){var m=Q.mine&&Q.mine[i];h+='<button type="button" role="tab" data-aaqs="'+i+'" class="'+(i===qSub?'on':'')+'" aria-selected="'+(i===qSub)+'">'+(m?(m.v===0?'✅ ':'❌ '):'')+esc(QB.subjects[i]==='Math'?'Maths':QB.subjects[i])+'</button>';});
  h+='</div>';
  var p=pickFor(qSub),ch=p&&QB.chapters[p.ch],row=ch&&ch.q[p.q],mine=Q.mine&&Q.mine[qSub];
  if(!row)return h+'<p>Not available today.</p>';
  var order=[0,1,2,3],seed=hashStr(Q.date+':'+p.ch+':'+p.q);for(var i=3;i>0;i--){seed=Math.imul(seed,1103515245)+12345>>>0;var j=seed%(i+1),t=order[i];order[i]=order[j];order[j]=t;}
  h+='<div style="opacity:.75;font-size:.85rem">'+esc(ch.title)+'</div><div class="aaQq">'+esc(row[1])+'</div><div class="aaQo">';
  order.forEach(function(oi,k){var c='';if(mine){if(oi===0)c=' r';else if(oi===mine.v)c=' w';}h+='<button type="button" data-aaq="'+oi+'" class="'+c+'"'+(mine?' disabled':'')+'><b>'+'ABCD'.charAt(k)+'</b>'+esc(row[2][oi])+'</button>';});
  h+='</div>';
  if(mine)h+='<p style="margin:10px 0 0">'+(mine.v===0?'✅ <b>Correct! +1 point.</b>':'❌ <b>Not this time.</b> The answer is <b>'+esc(row[2][0])+'</b>.')+(row[3]?' '+esc(row[3]):'')+(done<subs.length?' Try the other subjects too!':' All done for today. New questions tomorrow!')+'</p>';
  else h+='<p style="margin:10px 0 0;opacity:.8">Hard one! One try only. Each right answer gives 1 point, up to '+subs.length+' a day, and keeps your streak going.</p>';
  return h;
 }
 function paintQ(){var el=$('#aaQ');if(el)el.innerHTML=qotdHtml();}
 function answerQotd(v){
  var Q=home&&home.qotd;if(!Q||!QB||qSub===null||(Q.mine&&Q.mine[qSub]))return;
  var s=qSub,p=pickFor(s);if(!p)return;var ch=QB.chapters[p.ch];
  document.querySelectorAll('#aaQ .aaQo button').forEach(function(b){b.disabled=true;});
  fetch('/__api/qotd',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:Q.date,s:s,ch:p.ch,q:p.q,v:v,subject:QB.subjects[ch.subject],chapter:ch.title})})
   .then(function(r){return r.json().then(function(d){return [r.ok||r.status===409,d];});})
   .then(function(x){if(x[0]&&x[1].mine){Q.mine=x[1].mine;paintQ();}else throw 0;})
   .catch(function(){document.querySelectorAll('#aaQ .aaQo button').forEach(function(b){b.disabled=false;});msgQ('Could not save. Please try again.');});
 }
 function msgQ(t){var el=$('#aaQ');if(el){var p=el.querySelector('p');if(p)p.textContent=t;}}
 function topHtml(){
  if(!home)return '';var h='';
  if(home.announcement)h+='<div class="aaAnn '+(home.announcement.kind==='important'?'important':'')+'">📢 '+esc(home.announcement.text)+'</div>';
  if(home.star)h+='<div class="aaStar">⭐ Star of the week: <b>'+home.star.names.map(esc).join(' & ')+'</b> with '+home.star.points+' points last week! 🎉</div>';
  var row='',tomorrow=dayAfter(home.today);
  (home.assignments||[]).forEach(function(a){
   var cls=a.for==='class',late=!a.done&&a.due&&a.due<=tomorrow,dueTxt=!a.due?'':a.due<home.today?'overdue ('+esc(a.due)+')':a.due===home.today?'due today':a.due===tomorrow?'due tomorrow':'due '+esc(a.due);
   row+='<div class="aaCard'+(late?' late':'')+'">'+(cls?'🏫 <b>Class test from Admin:</b> ':'📌 <b>Assigned:</b> ')+esc(a.chapter)+', Test '+a.test+(a.due?' · <span class="due">'+(late?'⚠️ ':'')+dueTxt+'</span>':'')+'<br>'+(a.done?'<span class="ok">✓ Done'+(a.score?' · '+esc(a.score):'')+'</span>':'Open <b>'+esc(a.subject)+' → '+esc(a.chapter)+'</b>, then Test '+a.test+(cls?' as a Class Quiz.':'.'))+'</div>';});
  if(home.streak)row+='<div class="aaCard aaStreak">🔥 '+home.streak+'-day streak</div>';
  if(row)h+='<div class="aaRow">'+row+'</div>';
  if(home.qotd)h+='<div class="aaCard aaQ" id="aaQ">'+qotdHtml()+'</div>';
  return h;
 }
 // ---- results screen: leaderboard after a finished test ----
 var MEDAL=['🥇','🥈','🥉'];
 function boardHtml(d){
  if(!d||(!d.enabled&&ME!=='admin'))return '';
  var B=boardTab==='all'?d.all:d.week;
  var h='<div class="panel" id="aaBoard"><h2>🏆 Browser leaderboard</h2><div class="aaTabs"><button type="button" data-aab="week" class="'+(boardTab==='week'?'on':'')+'">This week</button><button type="button" data-aab="all" class="'+(boardTab==='all'?'on':'')+'">All time</button></div>';
  if(!d.enabled)h+='<p style="opacity:.75">Only you (admin) can see this; it is off for students.</p>';
  if(B.me)h+=B.me.rank?'<p>You are <b>'+(MEDAL[B.me.rank-1]||'#'+B.me.rank)+'</b> of '+B.players+' with <b>'+B.me.points+' points</b>'+(B.me.coins!=null?' and <b>🪙 '+B.me.coins+' coins</b>':'')+'.</p>':'<p>Answer practice questions correctly to get points. You have 0 so far'+(boardTab==='week'?' this week':'')+'.</p>';
  if(d.improved&&boardTab==='week')h+='<p>📈 Most improved this week: <b>'+esc(d.improved.name)+'</b> (+'+d.improved.up+' points on last week)</p>';
  if(B.top.length)h+='<table><thead><tr><th>#</th><th>Name</th><th>Points</th><th>🪙 Coins</th><th>Tests</th></tr></thead><tbody>'+B.top.map(function(p){return '<tr'+(p.me?' class="me"':'')+'><td>'+(MEDAL[p.rank-1]||p.rank)+'</td><td>'+esc(p.name)+'</td><td><b>'+p.points+'</b></td><td>'+(p.coins!=null?p.coins:'–')+'</td><td>'+p.tests+'</td></tr>';}).join('')+'</tbody></table>';
  else h+='<p>No points yet'+(boardTab==='week'?' this week':'')+'.</p>';
  h+='<p style="opacity:.7;font-size:.85rem">+1 point (and 1 🪙 coin) for every correct answer in Practice mode and on the practice page. No minus marks. Repeating the same test on the same day does not add points.</p>';
  return h+'</div>';
 }
 // ---- class review after a Class Quiz (Class Quiz and Admin) ----
 function runOnScreen(b){
  var p=$('main.page.results .resultTop p');if(!p)return null;var t=p.textContent,m=t.match(/Test ([0-9]+) *$/);if(!m)return null;
  var best=null;
  for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf(P)!==0)continue;try{var g=JSON.parse(localStorage.getItem(k));
   if(g&&g.mode&&g.answers&&g.answers.length&&(g.n%500)+1===+m[1]&&b.chapters[g.ch]&&t.indexOf(b.chapters[g.ch].title)>=0&&(!best||g.when>best.when))best=g;}catch(e){}}
  return best;
 }
 function reviewHtml(g,b){
  var ch=b.chapters[g.ch];if(!ch)return '';var forms=ch.v,row=forms[g.n%forms.length];
  var n=g.mode===2?rollsInRun(g):g.t,wrong='',right='',w=0,r=0,sk=0;
  for(var i=0;i<g.answers.length;i++){
   var q=ch.q[row[i]];if(!q)continue;var v=g.answers[i],who=g.mode===1?'Team '+'ABCDEFGH'.charAt(i%n):'Roll '+(i%n+1);
   var head='<b>Q'+(i+1)+'</b> · <small>'+who+'</small>'+(q[4]?' · <small>🖼️ picture question</small>':'')+'<br>'+esc(q[1]);
   if(v===0){r++;right+='<div class="aaRvI">'+head+'<br><span class="g">✓ '+esc(q[2][0])+'</span></div>';}
   else{w++;if(v>=4)sk++;wrong+='<div class="aaRvI">'+head+'<br><span class="x">✗ '+(v===4?'Skipped':v===5?'Time over':esc(q[2][v]))+'</span> &nbsp; <span class="g">✓ '+esc(q[2][0])+'</span>'+(q[3]?'<br><small>'+esc(q[3])+'</small>':'')+'</div>';}
  }
  var h='<section class="panel" id="aaReview"><div class="aaRvTop"><h2 style="margin:0">📋 Class review</h2><div class="aaRvBtns">'+(w?'<button type="button" class="p" data-aarv="replay">🔁 Play only the wrong questions</button>':'')+'<button type="button" data-aarv="print">🖨️ Print</button></div></div>';
  h+='<p><b style="color:#4ade80">Correct '+r+'</b> · <b style="color:#ff8a9c">Wrong '+w+'</b>'+(sk?' ('+sk+' skipped or time over, counted as wrong)':'')+'</p>';
  h+='<h3>❌ Wrong and skipped ('+w+')</h3>'+(wrong||'<p>None! Everyone got every question right. 🎉</p>');
  h+='<details><summary><b>✅ Correct ('+r+')</b></summary>'+(right||'<p>None.</p>')+'</details></section>';
  return h;
 }
 function replayWrong(g,b){
  var ch=b.chapters[g.ch],row=ch.v[g.n%ch.v.length],list=[];
  for(var i=0;i<g.answers.length;i++)if(g.answers[i]!==0&&ch.q[row[i]]&&!ch.q[row[i]][4])list.push([g.ch,row[i]]);
  if(!list.length){alert('The wrong questions are all picture questions. Use Review answers instead.');return;}
  try{set.call(localStorage,'aa.replay',JSON.stringify({items:list,label:'Wrong questions · '+ch.title,subject:b.subjects[ch.subject],chapter:ch.title,ch:g.ch}));}catch(e){}
  location.href=((window.AA&&AA.BASE)||'/')+'me/?replay=1#practice';
 }
 var decorating=false;
 // ---- coins, power-ups, class lifelines, power-up break ----
 var POW={fifty:['✂️','50:50'],remove1:['🪓','Remove one'],hint:['💡','Hint'],peek:['👀','Class peek'],stop:['⏸️','Stop time'],time:['⏱️','+15 s'],retry:['🔁','Second chance']};
 var autoUsed={},slowDone={};
 var usedQ={k:'',items:{}},hintText='';
 function toast(t){var el=$('#aaToast');if(!el){el=document.createElement('div');el.id='aaToast';document.body.appendChild(el);}el.textContent=t;el.hidden=false;clearTimeout(el._t);el._t=setTimeout(function(){el.hidden=true;},3500);}
 function paintCoins(){var c=$('#aaCoins');if(c&&home)c.textContent='🪙 '+(home.coins||0)+(home.doubleNext?' · ✖️2 on':'');}
 function refreshCoins(){if(ME!=='student')return;fetch('/__api/wallet').then(function(r){return r.json();}).then(function(w){applyWallet(w);}).catch(function(){});}
 function qOf(b,info){var ch=b.chapters[info.ch];if(!ch)return null;var row=ch.v[info.n%ch.v.length];return ch.q[row[info.i]];}
 function lifeLeft(info,item){var who=info.mode===1?String(info.i%info.t):'all',max=info.mode===1?1:2,u={};try{u=JSON.parse(localStorage.getItem('aa.life.'+info.id)||'{}');}catch(e){}return max-((u[who]&&u[who][item])||0);}
 function lifeUse(info,item){var who=info.mode===1?String(info.i%info.t):'all',u={};try{u=JSON.parse(localStorage.getItem('aa.life.'+info.id)||'{}');}catch(e){}u[who]=u[who]||{};u[who][item]=(u[who][item]||0)+1;try{set.call(localStorage,'aa.life.'+info.id,JSON.stringify(u));}catch(e){}}
 function powList(info){
  var practice=info.mode===0,l=[];
  if(practice&&ME!=='student'&&ME!=='admin')return [];
  if(!practice&&!CAN_CLASS)return [];
  var items=practice?['fifty','remove1','hint','peek','stop','time','retry']:['fifty','hint','stop'];
  items.forEach(function(it){
   if((it==='stop'||it==='time')&&(!info.timer||info.feedback||info.stopped))return;
   if(it==='retry'&&!(info.feedback&&info.last>=1&&info.last<=3&&info.i<info.total-1))return;
   if((it==='fifty'||it==='remove1'||it==='hint'||it==='peek')&&info.feedback)return;
   l.push(it);
  });
  return l;
 }
 function powHtml(){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||info.overlay)return '';
  var k=info.id+':'+info.i;if(usedQ.k!==k){usedQ={k:k,items:{}};hintText='';}
  var l=powList(info);if(!l.length&&!(info.mode===0&&ME==='student'))return '';
  var practice=info.mode===0,h='<div id="aaPow" role="group" aria-label="Power-ups"><span class="aaPowT">'+(practice?'⚡ Power-ups':info.mode===1?'🛟 Team '+'ABCDEFGH'.charAt(info.i%info.t)+' lifelines':'🛟 Class lifelines')+'</span>';
  l.forEach(function(it){var n=practice?((home&&home.inv&&home.inv[it])||0):lifeLeft(info,it);h+='<button type="button" data-aapow="'+it+'"'+(n<=0||usedQ.items[it]?' disabled':'')+' title="'+POW[it][1]+'">'+POW[it][0]+' '+POW[it][1]+'<b>'+n+'</b></button>';});
  if(hintText)h+='<div class="aaHint">'+hintText+'</div>';
  return h+'</div>';
 }
 function paintPow(){var a=$('main.arena');if(!a)return;var old=$('#aaPow'),html=powHtml();if(!html){if(old)old.remove();return;}var d=document.createElement('div');d.innerHTML=html;var n=d.firstChild;if(old)old.replaceWith(n);else{var ans=a.querySelector('.answers');if(ans&&ans.nextSibling)a.insertBefore(n,ans.nextSibling);else a.appendChild(n);}}
 function applyPow(it,info){
  var P=window.QuizVoltPower;
  if(it==='stop')return P.stopTime();
  if(it==='time')return P.addTime(15);
  if(it==='retry')return P.retry();
  return bank().then(function(b){var q=b&&qOf(b,info);if(!q)return false;
   if(it==='hint'){var ch=b.chapters[info.ch];hintText='💡 Topic: <b>'+esc(q[5]||ch.title)+'</b> · '+esc(b.subjects[ch.subject]);return true;}
   if(it==='peek'){var C=b.chapters[info.ch],qid=C.v[info.n%C.v.length][info.i];return fetch('/__api/qstats?ch='+info.ch).then(function(r){return r.json();}).then(function(st){var e=st&&st[qid];hintText=e&&e[1]?'👀 The class got this right <b>'+Math.round(e[0]/e[1]*100)+'%</b> of the time ('+e[1]+' tries).':'👀 Nobody in the class has tried this question yet.';return true;});}
   var wrong=[].filter.call(document.querySelectorAll('main.arena .answer'),function(btn){var t=btn.querySelector('.answerText');return t&&t.textContent!==q[2][0]&&!btn.disabled;});
   wrong.sort(function(){return Math.random()-.5;}).slice(0,it==='remove1'?1:2).forEach(function(btn){btn.classList.add('aaGone');btn.disabled=true;});return true;});
 }
 function usePow(it){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||usedQ.items[it])return;
  usedQ.items[it]=1;
  if(info.mode!==0){lifeUse(info,it);Promise.resolve(applyPow(it,info)).then(paintPow);return;}
  fetch('/__api/power',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item:it})}).then(function(r){return r.json().then(function(j){return [r.ok,j];});})
   .then(function(x){if(!x[0]){usedQ.items[it]=0;toast(x[1].error||'Could not use it.');return;}home.inv=x[1].inv;Promise.resolve(applyPow(it,info)).then(function(){if(it!=='retry')paintPow();});})
   .catch(function(){usedQ.items[it]=0;toast('Could not reach the server.');});
 }
 // ---- shop (students only; opens once as a 30-second break halfway through a practice test) ----
 var shopTimer=0;
 var KIND={q:'Use during a question',use:'Switch on for your next test',auto:'Works by itself',bank:'Save coins',box:'Surprise',live:'Live Quiz only'};
 function shopBody(w){
  var S=w.shop||(home&&home.shop)||{},on=w.on||{},h='',groups={};
  Object.keys(S).forEach(function(k){(groups[S[k].kind]=groups[S[k].kind]||[]).push(k);});
  var act=[];if(on.double)act.push('✖️2 Double');if(on.triple)act.push('🔥 Triple');if(on.chapter)act.push('📚 Chapter master ('+esc(on.chapter.name)+')');if(on.booster)act.push('💰 Coin booster');if(on.slow)act.push('⏳ Slow motion');if(on.autoretry)act.push('🔁 Auto second chance');if(w.boostToday)act.push('🔥 Streak boost today');
  h+='<div class="aaTop2" style="margin:10px 0"><span>'+(act.length?'<b>On for your next test:</b> '+act.join(' · '):'Spend coins on power-ups. Your points never go down.')+'</span>'+(w.spunToday?'<span style="opacity:.7">🎟️ Spun today</span>':'<button type="button" data-aaspin="1" style="font:700 .9rem Rubik,system-ui,sans-serif;padding:8px 14px;border-radius:10px;border:0;background:#4ade80;color:#0b2b1c;cursor:pointer">🎟️ Free daily spin</button>')+'</div>';
  if(w.bank&&w.bank.length)h+='<p style="opacity:.85">🏦 Saved: '+w.bank.map(function(d){return d.amt+' coins on '+d.due.slice(0,10);}).join(', ')+'</p>';
  ['q','use','auto','bank','box','live'].forEach(function(kind){if(!groups[kind])return;h+='<h3 style="margin:14px 0 4px">'+KIND[kind]+'</h3><div class="aaGrid">';
   groups[kind].forEach(function(k){var it=S[k],own=(w.inv&&w.inv[k])||0,isOn=k==='streak'?w.boostToday:!!on[k];
    h+='<div class="aaItem"><b>'+it.icon+' '+esc(it.name)+'</b> <span style="float:right">🪙 '+it.price+'</span><br><span style="opacity:.8">'+esc(it.about)+'</span>'+(kind==='bank'||kind==='box'?'':'<br><span style="opacity:.8">You have: <b>'+own+'</b></span>')+'<button type="button" data-aabuy="'+k+'"'+(w.coins<it.price?' disabled':'')+'>'+(kind==='box'?'Open':kind==='bank'?'Save 50':'Buy')+'</button>'+(kind==='use'&&own>0&&!isOn?'<button type="button" data-aause="'+k+'" style="background:#4ade80">'+(k==='streak'?'Use today':'Turn on')+'</button>':'')+(kind==='use'&&isOn?'<div style="margin-top:6px;color:#4ade80;font-weight:700">✓ On</div>':'')+'</div>';});
   h+='</div>';});
  return h;
 }
 function applyWallet(w){if(!home)return;home.coins=w.coins;home.inv=w.inv;home.on=w.on||{};home.doubleNext=w.doubleNext;paintCoins();if(!$('#aaShop').hidden){$('#aaShopBody').innerHTML=shopBody(w);$('#aaShopInfo').innerHTML='<b>🪙 '+w.coins+'</b> coins';}}
 function openShop(isBreak){
  if(ME!=='student')return;
  var P=window.QuizVoltPower;if(P)P.pause();
  $('#aaShop').hidden=false;$('#aaShopBody').innerHTML='<p>Loading…</p>';$('#aaShopT').textContent=isBreak?'⚡ Power-up break!':'⚡ Power-up shop';
  fetch('/__api/wallet').then(function(r){return r.json();}).then(applyWallet);
  clearInterval(shopTimer);
  if(isBreak){var left=30;$('#aaShopClose').textContent='Back to quiz ('+left+')';shopTimer=setInterval(function(){left--;if(left<=0){closeShop();return;}$('#aaShopClose').textContent='Back to quiz ('+left+')';},1000);}
  else $('#aaShopClose').textContent='Close';
 }
 function closeShop(){clearInterval(shopTimer);$('#aaShop').hidden=true;var P=window.QuizVoltPower;if(P)P.resume();paintPow();}
 function buy(item,use,spin){
  fetch(spin?'/__api/spin':use?'/__api/power':'/__api/shop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item:item})}).then(function(r){return r.json().then(function(j){return [r.ok,j];});})
   .then(function(x){if(!x[0]){toast(x[1].error||'Could not do that.');return;}applyWallet(x[1]);var S=(home&&home.shop)||{};
    toast(spin?'🎟️ You won '+x[1].text+'!':x[1].got?x[1].got:x[1].text?x[1].text:use?(S[item]?S[item].icon+' '+S[item].name+' is on!':'On!'):'Bought! Use it from the ⚡ Power-ups bar.');})
   .catch(function(){toast('Could not reach the server.');});
 }
 function activeEffects(){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||info.mode!==0||ME!=='student'||!home||!home.on)return;
  var k=info.id+':'+info.i;
  if(home.on.slow&&info.timer&&!info.feedback&&!slowDone[k]){slowDone[k]=1;if(P.addTime(Math.round(info.timer*0.5)))toast('⏳ Slow motion: +'+Math.round(info.timer*0.5)+' s');}
  if(home.on.autoretry&&info.feedback&&info.last>=1&&info.last<=3&&info.i<info.total-1){var n=autoUsed[info.id]||0;if(n<3&&!autoUsed[k]){autoUsed[k]=1;autoUsed[info.id]=n+1;toast('🔁 Auto second chance ('+(n+1)+'/3): try again!');setTimeout(function(){P.retry();},1100);}}
 }
 function checkBreak(){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||info.mode!==0||ME!=='student'||!info.feedback||info.total<6)return;
  if(info.i+1!==Math.floor(info.total/2))return;
  var key='aa.break.'+info.id;try{if(localStorage.getItem(key))return;set.call(localStorage,key,'1');}catch(e){return;}
  setTimeout(function(){openShop(true);},600);
 }
 function decorate(){
  if(decorating)return;decorating=true;
  try{
   var lobby=document.body.className==='lobby'&&$('main.lobbyBody');
   if(lobby&&home&&!$('#aaTop')){var t=topHtml();if(t){var d=document.createElement('div');d.id='aaTop';d.innerHTML=t;lobby.parentNode.insertBefore(d,lobby);}}
   if(document.body.className==='playing'&&$('main.arena')&&!$('#aaPow'))paintPow();
   if(document.body.className==='playing'){checkBreak();activeEffects();}
   var res=$('main.page.results');
   if(!CAN_CLASS){var act=$('.mode.active[data-i="3"]'),pr=$('.mode[data-i="0"]');if(act&&pr)setTimeout(function(){pr.click();},0);}
   if(res&&CAN_CLASS&&!$('#aaReview')&&!res.dataset.aaRv){res.dataset.aaRv='1';
    bank().then(function(b){var g=b&&runOnScreen(b);if(!g||$('#aaReview')||!document.contains(res))return;var html=reviewHtml(g,b);if(!html)return;var d=document.createElement('div');d.innerHTML=html;var before=res.querySelector('.revisionBoard');res.insertBefore(d.firstChild,before||null);reviewRun=g;});}
   if(res&&boardFor&&!$('#aaBoard')){var marker=document.createElement('div');marker.id='aaBoard';res.appendChild(marker);boardFor=null;
    fetch('/__api/leaderboard',{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(d){boardData=d;var m=$('#aaBoard');if(!m)return;var html=boardHtml(d);if(html)m.outerHTML=html;else m.remove();}).catch(function(){});}
  }finally{decorating=false;}
 }
 // ---- report a question / suggestion box ----
 var ctx=null,kind='question';
 function openModal(k){
  kind=k;var q=$('.question h1'),opts=[].map.call(document.querySelectorAll('.answer .answerText'),function(e){return e.textContent.trim();});
  ctx=k==='question'?{subject:lastSubject,chapter:head(),question:q?q.textContent.trim():'',options:opts,where:'Quiz'}:{where:'Suggestion box'};
  $('#aaMT').textContent=k==='question'?'⚠️ Report this question':'💡 Suggestion box';
  $('#aaMQ').textContent=k==='question'?(ctx.question||''):'Ideas or problems with the website? Tell the admin here.';
  $('#aaReason').style.display=$('#aaRL').style.display=k==='question'?'':'none';
  $('#aaNL').textContent=k==='question'?'Anything to add? (optional)':'Your suggestion';
  $('#aaNote').value='';$('#aaMsg').textContent='';$('#aaSend').disabled=false;$('#aaModal').hidden=false;$('#aaNote').focus();
 }
 function closeModal(){$('#aaModal').hidden=true;}
 function send(){
  var note=$('#aaNote').value.trim();if(kind==='suggestion'&&!note){$('#aaMsg').textContent='Type your suggestion first.';return;}
  $('#aaSend').disabled=true;$('#aaMsg').textContent='Sending…';
  fetch('/__api/report',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:kind,reason:kind==='question'?$('#aaReason').value:'',note:note,ctx:ctx})})
   .then(function(r){if(!r.ok)throw 0;$('#aaMsg').textContent='Saved for the Admin role in this browser.';setTimeout(closeModal,1200);})
   .catch(function(){$('#aaMsg').textContent='Could not send. Please try again.';$('#aaSend').disabled=false;});
 }
 document.addEventListener('click',function(e){
  var t=e.target.closest&&e.target.closest('button');if(!t)return;
  if(t.dataset.aapow){usePow(t.dataset.aapow);return;}
  if(t.dataset.aabuy){buy(t.dataset.aabuy,false);return;}
  if(t.dataset.aause){buy(t.dataset.aause,true);return;}
  if(t.dataset.aaspin){buy('',false,true);return;}
  if(t.id==='aaShopClose'){closeShop();return;}
  if(t.dataset.aaq!=null){answerQotd(+t.dataset.aaq);return;}
  if(t.dataset.aaqs!=null){qSub=+t.dataset.aaqs;paintQ();return;}
  if(t.dataset.aab){boardTab=t.dataset.aab;var m=$('#aaBoard');if(m&&boardData)m.outerHTML=boardHtml(boardData);return;}
  if(t.dataset.aarv==='print'){window.print();return;}
  if(t.dataset.aarv==='replay'){if(reviewRun)bank().then(function(b){replayWrong(reviewRun,b);});return;}
  if(t.id==='aaReportBtn')openModal('question');else if(t.id==='aaSuggest')openModal('suggestion');
  else if(t.id==='aaCancel')closeModal();else if(t.id==='aaSend')send();
  else if(t.id==='aaProjBtn'){var on=document.documentElement.classList.toggle('aaProj');try{if(on&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen();else if(!on&&document.fullscreenElement)document.exitFullscreen();}catch(err){}}
 },true);
 document.addEventListener('keydown',function(e){if($('#aaShop')&&!$('#aaShop').hidden){e.stopPropagation();if(e.key==='Escape')closeShop();return;}if($('#aaModal').hidden)return;e.stopPropagation();if(e.key==='Escape')closeModal();},true);
 try{new MutationObserver(watch).observe(document.body,{childList:true,subtree:true});}catch(e){}
 watch();loadHome();
 for(var k=0;k<localStorage.length;k++){
   var storedKey=localStorage.key(k);
   if(storedKey.indexOf(P)===0){
     try { report(JSON.parse(localStorage.getItem(storedKey))); }catch(e){}
   }
 }
})();</script>`;
}

function localPage(title,body,wide=false) {
  const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+' · Abhyaas</title><style>'+BASE_CSS+ADMIN_CSS+
    '.localForm{display:flex;gap:14px;align-items:end;flex-wrap:wrap}.localForm>div{flex:1;min-width:140px}.localForm button{margin:0;width:auto}table{min-width:480px}.box p{overflow-wrap:anywhere}button,a{touch-action:manipulation}.card button[type=submit]{width:100%;margin-top:20px;padding:12px;border-radius:10px;background:#ffd25c;color:#320d2d;border:0;cursor:pointer;font:inherit;font-weight:bold}.card .links a{font-weight:600}h2{font-size:1.25rem}</style></head><body>'+
    (wide ? body : '<main class="center"><section class="card">'+body+'</section></main>')+'</body></html>';
  return new Response(html,{headers:{'Content-Type':'text/html'}});
}
function profilePage(){
  const accountLink = !isDemo && (accountId || baseRole === 'admin')
    ? '<form action="/auth/logout" method="post" data-native-submit><button class="btn" type="submit">Sign out</button></form>'
    : '<a href="/login">Log in or sign up</a>';
  const adminLink = baseRole === 'admin' ? '<a href="/__admin">Admin panel</a>' : '';
  return localPage('Profile','<div class="brand"><img width="30" src="favicon.svg" alt="">Abhyaas</div><h1>'+
    esc(account.name)+'</h1><a class="go" href="/">Home</a><div class="links"><a href="/choose-role.html">Switch role</a>'+adminLink+accountLink+'</div>');
}
async function dashboard(request){
  if(baseRole!=='admin')return profilePage();
  const settings=await store.get('settings',{type:'json'});
  let assignments=await getJSON(store,'assignments',[]);
  let reports=await getJSON(store,'reports',[]);
  const bank=await fetch('/bank.json').then(r=>r.json());
  const chapters=bank.chapters;
  let msg='';
  if(request.method==='POST'){
    const form=await request.formData();
    const action=form.get('action');
    if(action==='settings'){
      settings.announcement={text:String(form.get('message')||'').trim().slice(0,250)};
      settings.leaderboard=form.has('board');
      await store.setJSON('settings',settings);
      msg='Settings saved.';
    }
    if(action==='assign'){
      const ch=Number(form.get('chapter')), c=chapters[ch], test=Number(form.get('test'));
      if(c?.number && Number.isInteger(test) && test>0 && test<=Math.min(200,c.v.length)){
        assignments.unshift({ch,chapter:c.title,subject:bank.subjects[c.subject],test,created:new Date().toISOString(),for:form.get('to')==='class'?'class':'students',due:form.get('due')});
        await store.setJSON('assignments',assignments);
        msg='Test assigned on this browser.';
      }else msg='Choose a test number available for this chapter.';
    }
    if(action==='remove'){
      assignments=assignments.filter(a=>a.created!==form.get('created'));
      await store.setJSON('assignments',assignments);
      msg='Assignment removed.';
    }
    if(action==='resolve'){
      reports=reports.map(r=>r.rid===form.get('report')?{...r,fixed:!r.fixed}:r);
      await store.setJSON('reports',reports);
    }
  }
  const results=await readResults(store,Object.keys(names));
  const options=chapters.map((c,k)=>c.number?'<option value="'+k+'">'+esc(bank.subjects[c.subject]+' · '+c.title)+'</option>':'').join('');
  const button=(action,key,value,label)=>'<form action="/__admin" method="post"><input type="hidden" name="action" value="'+action+'"><input type="hidden" name="'+key+'" value="'+esc(value)+'"><button class="btn">'+label+'</button></form>';
  const cards=assignments.map(a=>'<div class="top"><span>'+esc(a.chapter)+' · Test '+a.test+' · '+(a.for==='class'?'Class Quiz':'Student')+(a.due?' · Due '+esc(a.due):'')+'</span>'+button('remove','created',a.created,'Remove')+'</div>').join('');
  const feedback=reports.slice().reverse().map(r=>'<div class="top"><p>'+esc(r.ctx?.question||r.reason||'Suggestion')+' '+esc(r.note)+'</p>'+button('resolve','report',r.rid,r.fixed?'Reopen':'Mark resolved')+'</div>').join('');
  const rows=results.map(r=>'<tr><td>'+esc(new Date(r.time).toLocaleDateString())+'</td><td>'+esc(names[r.user])+'</td><td>'+esc(r.chapter||'Practice')+'</td><td>'+esc(r.mode)+'</td><td>'+r.score+' / '+r.total+'</td></tr>').join('');
  return localPage('Admin',`<main class="wrap"><div class="top"><h1>Admin</h1><nav class="nav"><a class="lnk" href="/">Home</a><a class="lnk" href="/me/#class">Class quizzes</a><form action="/auth/logout" method="post" data-native-submit><button class="btn" type="submit">Sign out</button></form></nav></div>
    <p>These settings and scores apply to this browser only.</p>${msg?'<p class="ok" role="status">'+msg+'</p>':''}
    <section class="box"><h2>Announcement</h2><form action="/__admin" method="post"><input type="hidden" name="action" value="settings">
    <input name="message" aria-label="Announcement" maxlength="250" value="${esc(settings.announcement?.text||'')}" placeholder="Message for the home page">
    <label><input type="checkbox" name="board" style="width:auto" ${settings.leaderboard?'checked':''}> Show leaderboard</label><button class="btn y">Save settings</button></form></section>
    <section class="box"><h2>Assign a test</h2><form class="localForm" method="post" action="/__admin"><input type="hidden" name="action" value="assign">
    <div><label>Role<select name="to"><option value="students">Student</option><option value="class">Class Quiz</option></select></label></div>
    <div style="flex:2"><label>Chapter<select name="chapter">${options}</select></label></div>
    <div><label>Test number<input name="test" type="number" min="1" max="200" value="1" required></label></div><div><label>Due date (optional)<input name="due" type="date"></label></div>
    <button class="btn y">Assign</button></form><h2>Assignments</h2>${cards||'No assignments yet.'}</section>
    <section class="box"><h2>Scores</h2>${rows?'<div class="scroll"><table><thead><tr><th>Date</th><th>Role</th><th>Chapter</th><th>Mode</th><th>Score</th></tr></thead><tbody>'+rows+'</tbody></table></div><p><a class="lnk" href="/__admin/scores.csv">Download scores</a></p>':'No completed tests yet.'}</section>
    <section class="box"><h2>Reports and suggestions</h2>${feedback||'No feedback yet.'}</section></main>`,true);
}
async function handle(request){
  const url=new URL(request.url);
  const path=url.pathname;
  if(path==='/__account')return profilePage();
  if(path==='/__admin')return dashboard(request);
  if(path==='/__admin/scores.csv' && baseRole==='admin'){
    const rows=await readResults(store,Object.keys(names));
    const csv=[['Date','Role','Chapter','Mode','Score','Total'],...rows.map(r=>[r.time,names[r.user],r.chapter,r.mode,r.score,r.total])];
    return new Response(csv.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n'),{headers:{'Content-Disposition':'attachment; filename="Abhyaas-scores.csv"'}});
  }
  if(path==='/__extras')return new Response(quizExtras(id,account));
    if (path === "/__api/me") return json({ id: profileId(id), userId: display(id), name: account.name, role: account.role });

  if (path === "/__api/result" && request.method === "POST") {
    if (!store) return json({ error: "Saving is not available." }, 503);
    let r; try { r = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const clean = s => String(s ?? "").slice(0, 120);
    const num = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
    const total = num(r.total, 1000), score = num(r.score, 1000);
    if (total === null || score === null || score > total || !["Quiz", "Practice"].includes(r.source)) return json({ error: "Bad data." }, 400);
    const row = { time: new Date().toISOString(), source: r.source, runId: clean(r.runId), subject: clean(r.subject), chapter: clean(r.chapter), test: num(r.test, 100000), mode: clean(r.mode), score, total, answered: num(r.answered, 1000) ?? total, ended: !!r.ended };
    const ch = num(r.ch, 99); if (ch !== null) row.ch = ch;
    for (const k of ["wrong", "skipped", "timeout"]) { const v = num(r[k], 1000); if (v !== null) row[k] = v; }
    if (r.difficulty) row.difficulty = clean(r.difficulty).slice(0, 12);
    const key = "results/" + id;
    let list = [];
    try { list = (await store.get(key, { type: "json" })) || []; } catch (e) {}
    const earlier = row.runId ? list.find(x => x.runId === row.runId) : null;   // an ended test that is later finished counts once
    if (earlier && earlier.answered === row.answered && earlier.ended === row.ended) return json({saved:true});
    if (earlier) list = list.filter(x => x !== earlier);
    const qa = Array.isArray(r.qa) ? r.qa : [];
    row.qn = qa.length;
    try { await applyAnswers(store, id, qa.slice(earlier?.qn || 0)); } catch (e) {}
    const isPractice = row.source === "Practice" || (row.source === "Quiz" && (row.mode || "Practice") === "Practice");
    if (earlier) { for (const k of ["x2", "x3", "c2"]) if (earlier[k]) row[k] = true; }
    else if (isPractice) {
      const w = await getWallet(store, id), on = w.on; let changed = false;
      if (on.triple) { row.x3 = true; delete on.triple; changed = true; }
      else if (on.double) { row.x2 = true; delete on.double; changed = true; }
      if (on.chapter && on.chapter.ch === row.ch) { if (!row.x3) row.x2 = true; delete on.chapter; changed = true; }
      if (on.booster) { row.c2 = true; delete on.booster; changed = true; }
      if (on.slow) { delete on.slow; changed = true; }
      if (on.autoretry) { delete on.autoretry; changed = true; }
      if (changed) await store.setJSON("wallet/" + id, w);
    }
    list.push(row);
    if (list.length > MAX_RESULTS) list = list.slice(-MAX_RESULTS);
    await store.setJSON(key, list);
    return json({ saved: true, x2: !!row.x2, x3: !!row.x3, c2: !!row.c2 });
  }
  if (path === "/__api/my-results") {
    let list = [];
    try { list = (store && (await store.get("results/" + id, { type: "json" }))) || []; } catch (e) {}
    const source = url.searchParams.get("source");
    return json(list.filter(r => !source || r.source === source).reverse().slice(0, 100));
  }


  if (path === "/__api/wallet") {
    const c = await coinsOf(store, id), w = c.wallet;
    return json(walletView(c, w));
  }
  if ((path === "/__api/shop" || path === "/__api/spin") && request.method === "POST") {
    if (account.role !== "student" && account.role !== "admin") return json({ error: "Only students collect coins." }, 403);
    let b = {}; try { b = await request.json(); } catch (e) {}
    const c = await coinsOf(store, id), w = c.wallet;
    if (path === "/__api/spin") {
      const today = dayKey(Date.now());
      if (w.spin === today) return json({ error: "You already spun today. Come back tomorrow!" }, 409);
      w.spin = today;
      const prize = pickWeighted(SPIN); let text;
      if (prize[0] === "c") { const n = +prize.slice(1); w.spent -= n; text = "🪙 " + n + " coins"; }
      else { w.inv[prize] = (w.inv[prize] || 0) + 1; text = SHOP[prize].icon + " 1 free " + SHOP[prize].name; }
      await store.setJSON("wallet/" + id, w);
      return json({ ok: true, prize, text, ...walletView(await coinsOf(store, id), w) });
    }
    const item = String(b.item || ""), qty = Math.max(1, Math.min(10, Math.trunc(Number(b.qty) || 1)));
    if (!SHOP[item]) return json({ error: "That power-up does not exist." }, 400);
    const cost = SHOP[item].price * qty;
    if (item === "freeze" && (w.inv.freeze || 0) + qty > 3) return json({ error: "You can hold at most 3 streak freezes." }, 400);
    if (c.coins < cost) return json({ error: `You need ${cost} coins but have ${c.coins}.`, coins: c.coins }, 400);
    w.spent += cost;
    let got = null;
    if (item === "bank") { for (let i = 0; i < qty; i++) w.bank = (w.bank || []).concat({ due: new Date(Date.now() + 3 * 86400e3).toISOString(), amt: 60 }); got = "🏦 60 coins come back on " + dayKey(Date.now() + 3 * 86400e3); }
    else if (item === "mystery") { const g = []; for (let i = 0; i < qty; i++) { const x = pickWeighted(BOX); w.inv[x] = (w.inv[x] || 0) + 1; g.push(SHOP[x].icon + " " + SHOP[x].name); } got = "🎁 You got: " + g.join(", "); }
    else w.inv[item] = (w.inv[item] || 0) + qty;
    await store.setJSON("wallet/" + id, w);
    return json({ ok: true, got, ...walletView(await coinsOf(store, id), w) });
  }
  if (path === "/__api/power" && request.method === "POST") {
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const item = String(b.item || ""), S = SHOP[item];
    if (!S || !(S.kind === "q" || S.kind === "use")) return json({ error: S && S.kind === "live" ? "That power-up only works in a Live Quiz." : "That power-up can't be used like this." }, 400);
    const w = await getWallet(store, id);
    if (!(w.inv[item] > 0)) return json({ error: `You have no ${S.name} left. Buy more in the shop.` }, 400);
    const out = { ok: true };
    if (S.kind === "use") {
      if (item === "streak") {
        const today = dayKey(Date.now());
        if ((w.boosted || []).includes(today)) return json({ error: "Streak boost is already on for today." }, 400);
        w.boosted = (w.boosted || []).concat(today).slice(-60);
      } else {
        if (w.on[item]) return json({ error: `${S.name} is already on for your next practice test.` }, 400);
        if (item === "chapter") {
          const sm = summarize(await getJSON(store, "results/" + id, []));
          const weakest = sm.weak[0] || sm.chapters.find(x => x.ch != null);
          if (!weakest || weakest.ch == null) return json({ error: "Finish a few tests first, so we know your weakest chapter." }, 400);
          w.on.chapter = { ch: weakest.ch, name: weakest.chapter, subject: weakest.subject };
          out.text = "📚 Chapter master is on for " + weakest.chapter + " (" + weakest.subject + ")";
        } else w.on[item] = true;
      }
    }
    w.inv[item]--;
    await store.setJSON("wallet/" + id, w);
    return json({ ...out, ...walletView(await coinsOf(store, id), w) });
  }
  if (path === "/__api/summary") {
    const want = url.searchParams.get("id");
    const target = account.role === "admin" && want ? normal(want) : id;
    const [rows, w] = await Promise.all([getJSON(store, "results/" + target, []), getWallet(store, target)]);
    return json({ ...summarize(rows, w.frozen, w.boosted), rows: rows.slice(-300).reverse() });
  }
  if (path === "/__api/mistakes") {
    const m = await getJSON(store, "mistakes/" + id, {});
    return json(Object.values(m).sort((a, b) => (a.t < b.t ? 1 : -1)));
  }
  if (path === "/__api/qstats") {
    const c = Math.trunc(Number(url.searchParams.get("ch")));
    if (!(c >= 0 && c < 100)) return json({});
    return json(await getJSON(store, "qstats/" + c, {}));
  }
  if (path === "/__api/leaderboard") {
    const st = await getJSON(store, "settings", {});
    if (!st.leaderboard && account.role !== "admin") return json({ enabled: false });
    return json({ enabled: !!st.leaderboard, ...(await leaderboard(store, users, id)) });
  }
  if (path === "/__api/home") {
    const st = await getJSON(store, "settings", {});
    const today = dayKey(Date.now());
    const ann = st.announcement && st.announcement.text && (!st.announcement.until || st.announcement.until >= today) ? st.announcement : null;
    const [assigns, rows] = await Promise.all([getJSON(store, "assignments", []), getJSON(store, "results/" + id, [])]);
    const list = assigns.filter(a => !a.due || a.due >= dayKey(Date.now() - 7 * 86400e3)).map(a => {
      const done = rows.filter(r => r.source === "Quiz" && r.ch === a.ch && r.test === a.test && r.time >= a.created);
      return { ...a, done: done.length > 0, score: done.length ? done[done.length - 1].score + "/" + done[done.length - 1].total : null };
    });
    const role = account.role;
    const classruns = role === "student" ? [] : await getJSON(store, "classruns", []);
    const mineList = list.filter(a => role === "admin" || (role === "class" ? a.for === "class" : a.for !== "class")).map(a => {
      if (a.for !== "class") return a;
      const run = classruns.find(c => c.ch === a.ch && c.test === a.test && c.time >= a.created);
      return { ...a, done: !!run, score: run ? run.score + "/" + run.answered : null };
    });
    let star = null;
    if (st.leaderboard) {
      const since = weekStart();
      const cached = await getJSON(store, "star", null);
      if (cached && cached.week === since) star = cached.star;
      else { star = (await leaderboard(store, users, id)).star; try { await store.setJSON("star", { week: since, star }); } catch (e) {} }
    }
    let qotd = null;   // questions of the day are switched off
    const w = await getWallet(store, id);
    const froze = useFreezes(rows, w);
    if (froze) await store.setJSON("wallet/" + id, w);
    const coins = Math.max(0, earnedOf(rows.map(r => ({ ...r, user: id }))) - spentOf(w));
    return json({ announcement: ann, assignments: mineList, streak: summarize(rows, w.frozen, w.boosted).streak, leaderboard: !!st.leaderboard, name: account.name, role, star, qotd, today,
      coins, inv: w.inv, on: w.on, doubleNext: !!w.on.double, froze, canHost: canHost(account), shop: SHOP });
  }
  if (path === "/__api/classrun" && request.method === "POST") {
    if (!store) return json({ error: "Saving is not available." }, 503);
    if (!["class", "admin", "teacher"].includes(account.role)) return json({ error: "Only the Class Quiz profile can save a Class Quiz." }, 403);
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const n = (v, max) => { const x = Math.trunc(Number(v)); return Number.isFinite(x) && x >= 0 && x <= max ? x : null; };
    const ch = n(b.ch, 99), answers = Array.isArray(b.answers) ? b.answers.slice(0, 200).map(x => n(x, 5)) : [];
    const qids = Array.isArray(b.qids) ? b.qids.slice(0, 200).map(x => n(x, 99999)) : [];
    if (ch === null || !answers.length || answers.includes(null) || qids.length !== answers.length || qids.includes(null)) return json({ error: "Bad data." }, 400);
    const score = answers.filter(v => v === 0).length, skipped = answers.filter(v => v >= 4).length;
    const mode = clip(b.mode, 30);
    // The history payload uses teams for the number of turn positions in either mode.
    const groupLimit = mode === "Roll no. wise" ? Number.MAX_SAFE_INTEGER : 30;
    const run = { runId: clip(b.runId, 60), time: new Date().toISOString(), by: id, ch, chapter: clip(b.chapter, 120), subject: clip(b.subject, 40), test: n(b.test, 100000),
      mode, teams: n(b.teams, groupLimit) || 1, total: n(b.total, 200) || answers.length, answered: answers.length, score, wrong: answers.length - score - skipped, skipped,
      ended: !!b.ended, winner: clip(b.winner, 80), deductions: Array.isArray(b.deductions) ? b.deductions.slice(0, 30).map(x => n(x, 999) || 0) : [], answers, qids };
    let list = await getJSON(store, "classruns", []);
    list = list.filter(x => x.runId !== run.runId);
    list.unshift(run);
    await store.setJSON("classruns", list.slice(0, 80));
    return json({ saved: true });
  }
  if (path === "/__api/classruns") {
    if (!["class", "admin", "teacher"].includes(account.role)) return json([]);
    return json(await getJSON(store, "classruns", []));
  }
  if (path === "/__api/report" && request.method === "POST") {
    if (!store) return json({ error: "Saving is not available." }, 503);
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const kind = b.kind === "suggestion" ? "suggestion" : "question";
    const note = clip(b.note, 600), reason = clip(b.reason, 60);
    if (kind === "suggestion" && !note) return json({ error: "Please type your suggestion." }, 400);
    const c = b.ctx && typeof b.ctx === "object" ? b.ctx : {};
    const ctx = { subject: clip(c.subject, 40), chapter: clip(c.chapter, 120), test: clip(c.test, 10), question: clip(c.question, 400),
      options: Array.isArray(c.options) ? c.options.slice(0, 4).map(o => clip(o, 160)) : [], where: clip(c.where, 40) };
    const list = await getJSON(store, "reports", []);
    list.push({ rid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), time: new Date().toISOString(), user: id, kind, reason, note, ctx, fixed: false });
    await store.setJSON("reports", list.slice(-500));
    return json({ saved: true });
  }

  return json({error:'Unknown local action.'},404);
}
let restoredGuestSession;
const requestLive=async (url,options)=>{
  if(isDemo)return json({error:'Choose a role from the sidebar to play a real Live Quiz.'},403);
  let key=sessionStorage.getItem('live.session.'+profileId(id));
  if(!key){key=crypto.randomUUID();sessionStorage.setItem('live.session.'+profileId(id),key);}
  const headers=new Headers(options?.headers);
  headers.set('X-Player',key);
  if(id==='teacher') headers.set('X-Quiz-Mode','teacher');
  const body=options?.body?JSON.parse(options.body):null;
  if(body && (url==='/__live/join'||url==='/__live/create')){
    body.name=account.name;
    body.inv=(await getWallet(store,id)).inv;
  }
  if(window.AbhyaasPages?.guestLive){
    return window.AbhyaasPages.guestLive(url,{...options,headers,body:body?JSON.stringify(body):undefined});
  }
  if (!session && !isAdmin && !window.AbhyaasPages) {
    restoredGuestSession ??= fetch('/auth/role', {
      method: 'POST', body: new URLSearchParams({ role: selectedRole }), redirect: 'manual'
    }).then(response => response.type === 'opaqueredirect' || response.ok).catch(() => false);
    if (!await restoredGuestSession) {
      restoredGuestSession = undefined;
      return json({ error: 'Could not restore the guest session. Try again.' }, 503);
    }
  }
  const path=url.replace('/__live/','/room/');
  const requestOptions={...options,headers,body:body?JSON.stringify(body):undefined};
  const response=window.AbhyaasPages
    ? await window.AbhyaasPages.room(path,requestOptions)
    : await fetch(new URL(path,root),requestOptions);
  if(response.ok && url==='/__live/power'){
    const wallet=await getWallet(store,id);
    wallet.inv[body.item]=Math.max(0,(wallet.inv[body.item]||0)-1);
    await store.setJSON('wallet/'+id,wallet);
  }
  return response;
};
async function livePub(code){
  if(window.AbhyaasPages?.livePub) return window.AbhyaasPages.livePub(code);
  const response=await requestLive('/__live/view?code='+encodeURIComponent(code));
  if(!response.ok)return null;
  const data=await response.json();
  if(data.result){
    const key='results/'+id;
    const rows=await getJSON(store,key,[]);
    if(!rows.some(r=>r.runId===data.result.runId)){
      rows.push(data.result);
      await store.setJSON(key,rows.slice(-MAX_RESULTS));
    }
  }
  return data;
}
async function route(path,options){
  if(path.startsWith('/__live/'))return requestLive(path,options);
  const task=()=>handle(new Request(new URL(path,root),options));
  if(options?.method==='POST' && navigator.locks)return navigator.locks.request('abhyaas.write',task);
  return task();
}
window.AbhyaasLocal={id:profileId(id),route,livePub,guest:!session?.id && baseRole!=='admin'};
if(isDemo)window.AbhyaasLocal.demo={
  role:id,
  name:account.name,
  coins:async()=>(await coinsOf(store,'student')).coins,
  async setCoins(n){
    const balance=await coinsOf(store,'student');
    balance.wallet.spent=balance.earned-n+banked(balance.wallet);
    await store.setJSON('wallet/student',balance.wallet);
  },
  async fillPowers(){
    const wallet=await getWallet(store,'student');
    for(const key of Object.keys(SHOP)){
      if(key!=='bank'&&key!=='mystery')wallet.inv[key]=Math.max(wallet.inv[key]||0,3);
    }
    await store.setJSON('wallet/student',wallet);
  }
};
})();
