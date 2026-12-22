// Abhyaas · My progress: charts, mistakes, practice with difficulty, badges, leaderboard, suggestions.
(function () {
  'use strict';
  var app = document.getElementById('app');
  var S = null, MIS = null, BANK = null, HOME = null, BOARD = null, QSTATS = {};
  var tab = 'progress', P = null, pre = null, pdiff = 'Mixed', pcount = 10;
  var COLORS = { correct: '#1fb57f', wrong: '#e5485f', skipped: '#8b7a88', timeout: '#f5b83d' };
  var SUBJECT_COLORS = ['#60a5fa', '#a78bfa', '#4ade80', '#ffd25c', '#f472b6'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s) { return document.querySelector(s); }
  function api(u, opt) { return fetch(u, Object.assign({ credentials: 'same-origin' }, opt || {})).then(function (r) { if (r.status === 401) { AA.go('/__login?next=/me/'); throw 0; } if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || ''); }); return r.json(); }); }
  function color(p) { return p >= 75 ? '#1fb57f' : p >= 50 ? '#f5b83d' : '#e5485f'; }
  function when(t) { try { return new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch (e) { return t; } }

  // ---- theme: shared with the quiz ----
  var THEME = 'quizvolt6.v1.theme';
  function getTheme() { try { return JSON.parse(localStorage.getItem(THEME)) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } }
  document.documentElement.classList.toggle('light', getTheme() === 'light');

  // ---- charts (plain SVG) ----
  function pie(parts, size) {
    var total = parts.reduce(function (s, p) { return s + p.value; }, 0), r = size / 2, cx = r, cy = r, a0 = -Math.PI / 2, h = '';
    if (!total) return '<svg width="' + size + '" height="' + size + '" role="img" aria-label="No data yet"><circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 2) + '" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="22"/></svg>';
    parts.forEach(function (p) {
      if (!p.value) return;
      var f = p.value / total;
      if (f >= 0.9999) { h += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + p.color + '"/>'; return; }
      var a1 = a0 + f * 2 * Math.PI, large = f > 0.5 ? 1 : 0;
      h += '<path d="M' + cx + ',' + cy + ' L' + (cx + r * Math.cos(a0)).toFixed(2) + ',' + (cy + r * Math.sin(a0)).toFixed(2) + ' A' + r + ',' + r + ' 0 ' + large + ' 1 ' + (cx + r * Math.cos(a1)).toFixed(2) + ',' + (cy + r * Math.sin(a1)).toFixed(2) + ' Z" fill="' + p.color + '"/>';
      a0 = a1;
    });
    var label = parts.map(function (p) { return p.label + ' ' + p.value; }).join(', ');
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + esc(label) + '">' + h + '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.55) + '" fill="var(--bg)"/></svg>';
  }
  function legend(parts) {
    var total = parts.reduce(function (s, p) { return s + p.value; }, 0) || 1;
    return '<div class="legend">' + parts.map(function (p) { return '<span><i style="background:' + p.color + '"></i>' + esc(p.label) + ': <b>' + p.value + '</b> (' + Math.round(p.value / total * 100) + '%)</span>'; }).join('') + '</div>';
  }
  function lineChart(points, avg) {
    var W = 640, H = 220, L = 36, R = 12, T = 12, B = 26, n = points.length;
    if (!n) return '<p class="muted">Finish a test to see your graph.</p>';
    var x = function (i) { return n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1); }, y = function (p) { return T + (100 - p) * (H - T - B) / 100; };
    var h = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Score of each test, from oldest to newest">';
    [0, 25, 50, 75, 100].forEach(function (g) { h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="currentColor" stroke-opacity=".12"/><text x="' + (L - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">' + g + '</text>'; });
    h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(avg) + '" y2="' + y(avg) + '" stroke="#ffd25c" stroke-dasharray="5 5" stroke-width="1.5"/><text x="' + (W - R) + '" y="' + (y(avg) - 5) + '" text-anchor="end" font-size="11" fill="#ffd25c">average ' + avg + '%</text>';
    h += '<polyline fill="none" stroke="#f472b6" stroke-width="2.5" stroke-linejoin="round" points="' + points.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.pct).toFixed(1); }).join(' ') + '"/>';
    points.forEach(function (p, i) { h += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.pct).toFixed(1) + '" r="4" fill="' + color(p.pct) + '"><title>' + esc(p.chapter || 'Practice') + ': ' + p.pct + '%</title></circle>'; });
    h += '<text x="' + L + '" y="' + (H - 6) + '" font-size="11" fill="currentColor" fill-opacity=".6">oldest</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">newest</text></svg>';
    return h;
  }

  // ---- tabs ----
  function setTab(t, remember) {
    tab = t; P = t === 'practice' && P && P.i < P.qs.length ? P : null;
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === t ? 'true' : 'false'); });
    if (location.hash !== '#' + t) {
      if (remember) history.pushState({ aaProgressTab: true }, '', '#' + t);
      else history.replaceState(history.state, '', '#' + t);
    }
    render();
  }
  document.querySelector('.tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setTab(b.dataset.tab, true); });

  function render() {
    if (tab === 'progress') return renderProgress();
    if (tab === 'mistakes') return renderMistakes();
    if (tab === 'practice') return P ? renderQuiz() : renderSetup();
    if (tab === 'badges') return renderBadges();
    if (tab === 'board') return renderBoard();
    if (tab === 'suggest') return renderSuggest();
    if (tab === 'class') return renderClass();
    if (tab === 'power') return renderPower();
  }

  function renderProgress() {
    if (!S) { app.innerHTML = '<p class="muted">Loading…</p>'; return; }
    var sp = S.split, h = '<h1>My progress</h1><p class="muted">Every test you finish after signing in counts here.</p>';
    h += '<div class="stats"><div class="stat"><b>' + S.tests + '</b><span>Tests finished</span></div><div class="stat"><b>' + S.answered + '</b><span>Questions answered</span></div>' +
      '<div class="stat"><b>' + (S.tests ? S.avg + '%' : '–') + '</b><span>Average score</span></div><div class="stat"><b>' + S.streak + '</b><span>Day streak · best ' + S.bestStreak + '</span></div></div>';
    var answers = [{ label: 'Correct', value: sp.correct, color: COLORS.correct }, { label: 'Wrong', value: sp.wrong, color: COLORS.wrong }, { label: 'Skipped', value: sp.skipped, color: COLORS.skipped }, { label: 'Time expired', value: sp.timeout, color: COLORS.timeout }];
    var subj = Object.keys(S.bySubject).map(function (k, i) { return { label: k, value: S.bySubject[k], color: SUBJECT_COLORS[i % SUBJECT_COLORS.length] }; });
    h += '<div class="grid"><div class="panel"><h2>My answers</h2><div class="pie">' + pie(answers, 170) + legend(answers) + '</div></div>' +
      '<div class="panel"><h2>Tests by subject</h2><div class="pie">' + pie(subj, 170) + (subj.length ? legend(subj) : '<p class="muted">No tests yet.</p>') + '</div></div></div>';
    h += '<div class="panel line"><h2>Score over time</h2>' + lineChart(S.timeline, S.avg) + '</div>';
    var chs = S.chapters.slice().sort(function (a, b) { return b.avg - a.avg; });
    h += '<div class="panel"><h2>Chapters</h2>' + (chs.length ? chs.map(function (c) {
      return '<div class="chrow"><span>' + esc(c.chapter) + '<small>' + esc(c.subject) + ' · ' + c.tests + ' test' + (c.tests === 1 ? '' : 's') + '</small></span><div class="meter"><i style="width:' + c.avg + '%;background:' + color(c.avg) + '"></i></div><b>' + c.avg + '%</b><span class="bs muted">best ' + c.best + '% · last ' + c.latest + '%</span></div>';
    }).join('') : '<p class="muted">No chapters yet.</p>') + '</div>';
    h += '<div class="panel"><h2>Weak chapters</h2>' + (S.weak.length ? S.weak.map(function (w) {
      return '<div class="weak"><span><b>' + esc(w.chapter) + '</b> · ' + w.avg + '%<br><span class="muted">' + esc(w.subject) + ' · ' + w.tests + ' tests</span></span>' + (w.ch != null ? '<button class="primary" data-practise="' + w.ch + '">Practise</button>' : '') + '</div>';
    }).join('') : '<p class="muted">Great! No weak chapters yet. (A chapter shows here after 2 tests with an average under 80%.)</p>') + '</div>';
    var recent = (S.rows || []).slice(0, 10);
    h += '<div class="panel"><h2>Recent tests</h2>' + (recent.length ? '<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>Chapter</th><th>Test</th><th>Score</th></tr></thead><tbody>' + recent.map(function (r) {
      return '<tr><td class="muted">' + esc(when(r.time)) + '</td><td>' + esc(r.chapter || 'My mistakes') + (r.source === 'Practice' ? ' <span class="muted">(practice' + (r.difficulty ? ', ' + esc(r.difficulty) : '') + ')</span>' : '') + '</td><td>' + esc(r.test || '–') + '</td><td><b>' + r.score + '/' + r.total + '</b></td></tr>';
    }).join('') + '</tbody></table></div>' : '<p class="muted">No tests yet.</p>') + '</div>';
    app.innerHTML = h;
  }

  function optText(row, v) { return v === 4 ? 'Skipped' : v === 5 ? 'Time expired' : row[2][v]; }
  function renderMistakes() {
    if (!MIS || !BANK) { app.innerHTML = '<p class="muted">Loading…</p>'; return; }
    var list = MIS.filter(function (m) { return BANK.chapters[m.c] && BANK.chapters[m.c].q[m.q]; });
    var h = '<h1>Mistake notebook</h1><p class="muted">Questions you got wrong or skipped. Get one right twice and it leaves the notebook.</p>';
    if (!list.length) { app.innerHTML = h + '<div class="panel"><p>No mistakes to practise. Finish a test and any wrong answers will appear here.</p></div>'; return; }
    var groups = {};
    list.forEach(function (m) { (groups[m.c] = groups[m.c] || []).push(m); });
    h += '<div class="row" style="margin:8px 0 18px"><span><b>' + list.length + '</b> mistake' + (list.length === 1 ? '' : 's') + ' in ' + Object.keys(groups).length + ' chapter' + (Object.keys(groups).length === 1 ? '' : 's') + '</span><button class="primary" data-sound-handled data-mistakes="all">▶ Practise my mistakes</button></div>';
    Object.keys(groups).forEach(function (c) {
      var ch = BANK.chapters[c];
      h += '<div class="panel"><div class="row" style="margin:0 0 12px"><h2 style="margin:0">' + esc(ch.title) + ' <span class="muted" style="font-weight:400">· ' + esc(BANK.subjects[ch.subject]) + ' · ' + groups[c].length + '</span></h2><button class="tool" data-sound-handled data-mistakes="' + c + '">Practise these</button></div>';
      groups[c].slice(0, 60).forEach(function (m) {
        var row = ch.q[m.q];
        h += '<div class="mist">' + (row[4] ? '<span class="muted">(picture question)</span> ' : '') + '<b>' + esc(row[1]) + '</b><br><span class="a">✓ ' + esc(row[2][0]) + '</span>' + (m.v ? ' &nbsp; <span class="y">✗ ' + esc(optText(row, m.v)) + '</span>' : '') + (row[3] ? '<br><span class="muted">' + esc(row[3]) + '</span>' : '') + (m.w > 1 ? '<br><span class="note">Missed ' + m.w + ' times</span>' : '') + '</div>';
      });
      h += '</div>';
    });
    app.innerHTML = h;
  }

  // ---- practice ----
  function difficultyOf(c, q, row) {
    var st = QSTATS[c] && QSTATS[c][q];
    if (st && st[1] >= 3) { var r = st[0] / st[1]; return r >= 0.75 ? 'Easy' : r < 0.45 ? 'Hard' : 'Medium'; }
    return /challenge/i.test(row[5] || '') ? 'Hard' : 'Medium';
  }
  function loadStats(c) { if (QSTATS[c]) return Promise.resolve(); return api('/__api/qstats?ch=' + c).then(function (s) { QSTATS[c] = s; }).catch(function () { QSTATS[c] = {}; }); }
  function chaptersOf(subject) { var a = []; BANK.chapters.forEach(function (ch, i) { if (ch.subject === subject && ch.number) a.push(i); }); return a; }
  function renderSetup() {
    if (!BANK) { app.innerHTML = '<p class="muted">Loading…</p>'; return; }
    if (pre == null) pre = chaptersOf(0)[0];
    var cur = BANK.chapters[pre], subj = cur.subject;
    loadStats(pre).then(function () { if (tab === 'practice' && !P) paintSetup(subj); });
    paintSetup(subj);
  }
  function poolFor(c) {
    var ch = BANK.chapters[c], counts = { Easy: 0, Medium: 0, Hard: 0 }, items = [];
    ch.q.forEach(function (row, q) { if (row[4]) return; var d = difficultyOf(c, q, row); counts[d]++; items.push({ c: c, q: q, d: d }); });
    return { counts: counts, items: items };
  }
  function paintSetup(subj) {
    var pool = poolFor(pre), h = '<h1>Practice</h1><p class="muted">Pick a chapter and how hard the questions should be. Difficulty comes from how often the class gets each question right, so it gets better as more tests are taken.</p>';
    h += '<div class="setup"><div class="field"><label for="ps">Subject</label><select id="ps">' + BANK.subjects.map(function (n, i) { return '<option value="' + i + '"' + (i === subj ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></div>';
    h += '<div class="field"><label for="pc">Chapter</label><select id="pc">' + chaptersOf(subj).map(function (i) { var ch = BANK.chapters[i]; return '<option value="' + i + '"' + (i === pre ? ' selected' : '') + '>' + ch.number + '. ' + esc(ch.title) + '</option>'; }).join('') + '</select></div>';
    h += '<div class="field"><label>Difficulty</label><div class="seg">' + ['Mixed', 'Easy', 'Medium', 'Hard'].map(function (d) { return '<button type="button" data-diff="' + d + '" class="' + (pdiff === d ? 'on' : '') + '">' + d + (d === 'Mixed' ? '' : ' (' + pool.counts[d] + ')') + '</button>'; }).join('') + '</div></div>';
    h += '<div class="field"><label for="pn">Questions</label><select id="pn">' + [5, 10, 15, 20].map(function (n) { return '<option' + (n === pcount ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div></div>';
    var avail = pdiff === 'Mixed' ? pool.items.length : pool.counts[pdiff];
    if (pdiff !== 'Mixed' && avail < pcount) h += '<p class="note">Only ' + avail + ' ' + pdiff.toLowerCase() + ' question' + (avail === 1 ? '' : 's') + ' so far' + (avail ? '; the test will be shorter.' : '. Try Mixed, or practise more so the class data grows.') + '</p>';
    h += '<button class="primary" data-sound-handled data-start="chapter"' + (avail ? '' : ' disabled') + '>▶ Start practice</button>';
    if (MIS && MIS.length) h += ' &nbsp; <button class="tool" data-sound-handled data-mistakes="all">Practise my ' + MIS.length + ' mistakes instead</button>';
    app.innerHTML = h;
  }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function startChapter() {
    var pool = poolFor(pre).items.filter(function (it) { return pdiff === 'Mixed' || it.d === pdiff; });
    var ch = BANK.chapters[pre];
    begin(shuffle(pool).slice(0, pcount), { subject: BANK.subjects[ch.subject], chapter: ch.title, ch: pre, difficulty: pdiff });
  }
  function startMistakes(which) {
    var list = MIS.filter(function (m) { return (which === 'all' || String(m.c) === String(which)) && BANK.chapters[m.c] && BANK.chapters[m.c].q[m.q] && !BANK.chapters[m.c].q[m.q][4]; });
    if (!list.length) { alert('These mistakes are all picture questions. Practise them in the quiz instead.'); return; }
    var one = which !== 'all' ? BANK.chapters[which] : null;
    tab = 'practice'; document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === 'practice' ? 'true' : 'false'); });
    begin(shuffle(list).slice(0, 20).map(function (m) { return { c: m.c, q: m.q }; }), { subject: one ? BANK.subjects[one.subject] : '', chapter: '', label: one ? 'Mistakes · ' + one.title : 'My mistakes', ch: null, difficulty: 'Mistakes' });
  }
  function begin(items, info) {
    if (!items.length) return;
    sound('start');
    P = { qs: items.map(function (it) { return { c: it.c, q: it.q, row: BANK.chapters[it.c].q[it.q], order: shuffle([0, 1, 2, 3]) }; }), i: 0, picked: null, score: 0, answers: [], info: info, saved: null };
    renderQuiz();
  }
  function renderQuiz() {
    var z = P;
    if (z.i >= z.qs.length) return renderDone();
    var q = z.qs[z.i], row = q.row, answered = z.picked != null, label = z.info.label || z.info.chapter;
    var h = '<div class="panel"><div class="meta"><span>' + esc(label) + (z.info.difficulty && z.info.difficulty !== 'Mistakes' && z.info.difficulty !== 'Replay' ? ' · ' + esc(z.info.difficulty) : '') + '</span><span>Question ' + (z.i + 1) + ' of ' + z.qs.length + ' · Score ' + z.score + '</span></div><div class="bar"><i style="width:' + Math.round(z.i / z.qs.length * 100) + '%"></i></div>';
    h += '<p class="q">' + esc(row[1]) + '</p><div class="opts">';
    q.order.forEach(function (oi, k) { var cls = '', off = answered || (q.gone && q.gone[k]) || q.ban === k; if (answered) { if (oi === 0) cls = ' right'; else if (k === z.picked) cls = ' wrong'; } else if (q.gone && q.gone[k]) cls = ' gone'; else if (q.ban === k) cls = ' wrong'; h += '<button class="opt' + cls + '" data-sound-handled data-pick="' + k + '"' + (off ? ' disabled' : '') + '><b>' + 'ABCD'.charAt(k) + '</b>' + esc(row[2][oi]) + '</button>'; });
    h += '</div>' + powBar(z, q, answered);
    if (answered) { var ok = q.order[z.picked] === 0; h += '<div class="why"><strong style="color:var(--' + (ok ? 'good' : 'bad') + ')">' + (ok ? 'Correct! +1' : 'Not quite') + '</strong><br>' + esc(row[3] || '') + '</div>'; }
    h += '<div class="row"><span><button class="tool" data-act="end">✕ End</button> <button class="tool" data-act="report">Report</button></span>' + (answered ? '<button class="primary" data-sound-handled data-act="next">' + (z.i + 1 < z.qs.length ? 'Next →' : 'See results') + '</button>' : '<span class="note">Press 1–4 or A–D</span>') + '</div></div>';
    app.innerHTML = h;
  }
  function autoRetry(z, q) {
    if (!HOME || !HOME.on || !HOME.on.autoretry || z.i + 1 >= z.qs.length || q.order[z.picked] === 0) return;
    z.auto = z.auto || 0; if (z.auto >= 3 || q.autoDone) return; z.auto++; q.autoDone = 1;
    toast('Auto second chance (' + z.auto + '/3): try again!');
    setTimeout(function () { if (P !== z) return; q.ban = z.picked; z.picked = null; z.answers[z.i] = undefined; renderQuiz(); }, 1200);
  }
  function sound(category) { if (AA.playSound) AA.playSound(category); }
  function pick(k) {
    var z = P;
    if (!z || z.picked != null || z.i >= z.qs.length) return;
    var q = z.qs[z.i];
    if ((q.gone && q.gone[k]) || q.ban === k) return;
    z.picked = k;
    z.answers[z.i] = q.order[k];
    var correct = q.order[k] === 0;
    if (correct) z.score++;
    sound(correct ? 'correct' : 'wrong');
    renderQuiz();
    autoRetry(z, q);
  }
  function finish() {
    var z = P, n = z.answers.filter(function (a) { return a != null; }).length;
    z.qs = z.qs.slice(0, n); z.i = n;
    if (!n) { P = null; return render(); }
    var qa = z.qs.map(function (q, i) { return [q.c, q.q, z.answers[i]]; });
    var body = { source: 'Practice', runId: 'p' + Date.now() + Math.random().toString(36).slice(2, 6), subject: z.info.subject, chapter: z.info.chapter, mode: 'Practice', difficulty: z.info.difficulty, score: z.score, total: n, answered: n, wrong: n - z.score, skipped: 0, timeout: 0, qa: qa };
    if (z.info.ch != null) body.ch = z.info.ch;
    z.saved = 'saving'; renderDone();
    api('/__api/result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function () { z.saved = true; refresh(); }).catch(function () { z.saved = false; }).then(function () { if (P === z) renderDone(); });
  }
  function renderDone() {
    var z = P, n = z.qs.length, pc = n ? Math.round(z.score / n * 100) : 0;
    var h = '<div class="panel" style="text-align:center"><div class="muted">' + esc(z.info.label || z.info.chapter) + '</div><div class="big">' + z.score + ' / ' + n + '</div><p>' + pc + '% · ' + (pc >= 80 ? 'Excellent! ' : pc >= 50 ? 'Good going, keep practising!' : 'Keep trying, you will get there!') + '</p><p class="note">' + (z.saved === true ? 'Saved. Wrong answers went to your mistake notebook.' : z.saved === false ? 'Could not save this practice.' : 'Saving…') + '</p>';
    h += '<div class="row" style="justify-content:center"><button class="tool" data-act="setup">Choose another</button><button class="primary" data-sound-handled data-act="again">Practise again</button></div></div>';
    h += '<div class="panel"><h2>Review</h2>' + z.qs.map(function (q, i) { var ok = z.answers[i] === 0; return '<div class="mist"><b>' + (ok ? '<span class="ok">✓</span>' : '<span class="y">✗</span>') + ' ' + esc(q.row[1]) + '</b><br><span class="a">' + esc(q.row[2][0]) + '</span>' + (ok ? '' : ' &nbsp; <span class="y">you chose: ' + esc(q.row[2][z.answers[i]]) + '</span>') + '</div>'; }).join('') + '</div>';
    app.innerHTML = h;
  }

  // ---- coins and power-ups ----
  var WAL = null, shopTimer = 0;
  var POWS = { fifty: ['✂️', '50:50'], remove1: ['', 'Remove one'], hint: ['', 'Hint'], peek: ['', 'Class peek'], swap: ['', 'Swap'], retry: ['', 'Second chance'] };
  var KIND = { q: 'Use during a question', use: 'Switch on for your next test', auto: 'Works by itself', bank: 'Save coins', box: 'Surprise', live: 'Live Quiz only' };
  function applyW(w) { WAL = w; if (HOME) { HOME.coins = w.coins; HOME.inv = w.inv; HOME.on = w.on || {}; HOME.doubleNext = w.doubleNext;  } return w; }
  function loadWallet() { return api('/__api/wallet').then(applyW); }
  function powBar(z, q, answered) {
    if (!HOME || HOME.role !== 'student') return '';
    var inv = HOME.inv || {}, last = z.i + 1 >= z.qs.length, wrongNow = answered && q.order[z.picked] !== 0, h = '';
    q.used = q.used || {};
    ['fifty', 'remove1', 'hint', 'peek', 'swap', 'retry'].forEach(function (it) {
      if (it === 'retry' ? !(wrongNow && !last) : answered) return;
      var n = inv[it] || 0;
      h += '<button class="tool" data-pow="' + it + '"' + (n <= 0 || q.used[it] ? ' disabled' : '') + '>' + POWS[it][0] + ' ' + POWS[it][1] + ' <b>' + n + '</b></button>';
    });
    if (!h) return '';
    return '<div class="powbar"><span class="muted">Power-ups</span>' + h + '</div>' + (q.hint ? '<div class="why">' + q.hint + '</div>' : '');
  }
  function usePow(it) {
    var z = P; if (!z) return; var q = z.qs[z.i]; q.used = q.used || {}; if (q.used[it]) return; q.used[it] = 1;
    api('/__api/power', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: it }) }).then(function (r) {
      HOME.inv = r.inv;
      if (it === 'fifty' || it === 'remove1') { var wrong = []; q.gone = q.gone || {}; q.order.forEach(function (oi, k) { if (oi !== 0 && !q.gone[k]) wrong.push(k); }); shuffle(wrong).slice(0, it === 'fifty' ? 2 : 1).forEach(function (k) { q.gone[k] = 1; }); }
      if (it === 'peek') { return api('/__api/qstats?ch=' + q.c).then(function (st) { var e = st && st[q.q]; q.hint = e && e[1] ? 'The class got this right <b>' + Math.round(e[0] / e[1] * 100) + '%</b> of the time (' + e[1] + ' tries).' : 'Nobody in the class has tried this question yet.'; if (P === z) renderQuiz(); }); }
      if (it === 'swap') {
        var ch = BANK.chapters[q.c], used = {}; z.qs.forEach(function (x) { if (x.c === q.c) used[x.q] = 1; });
        var pool = []; ch.q.forEach(function (row, k) { if (!row[4] && !used[k]) pool.push(k); });
        if (!pool.length) { toast('No other questions left in this chapter.'); }
        else { var nq = pool[Math.floor(Math.random() * pool.length)]; z.qs[z.i] = { c: q.c, q: nq, row: ch.q[nq], order: shuffle([0, 1, 2, 3]) }; toast('New question!'); }
      }
      if (it === 'hint') { var ch = BANK.chapters[q.c]; q.hint = 'Topic: <b>' + esc(q.row[5] || ch.title) + '</b> · ' + esc(BANK.subjects[ch.subject]); }
      if (it === 'retry') { q.ban = z.picked; z.picked = null; z.answers[z.i] = undefined; }
      if (P === z) renderQuiz();
    }).catch(function (e) { q.used[it] = 0; toast(e && e.message ? e.message : 'Could not use it.'); });
  }
  function onList(w) {
    var on = w.on || {}, a = [];
    if (on.double) a.push('✖️2 Double'); if (on.triple) a.push('Triple'); if (on.chapter) a.push('Chapter master (' + esc(on.chapter.name) + ')'); if (on.booster) a.push('Coin booster'); if (on.slow) a.push('Slow motion'); if (on.autoretry) a.push('Auto second chance'); if (w.boostToday) a.push('Streak boost today');
    return a;
  }
  function shopHtml(w) {
    var S = w.shop || {}, on = w.on || {}, groups = {}, h = '';
    Object.keys(S).forEach(function (k) { (groups[S[k].kind] = groups[S[k].kind] || []).push(k); });
    var act = onList(w);
    h += '<div class="row spread" style="margin:8px 0"><span class="muted">' + (act.length ? '<b>On for your next test:</b> ' + act.join(' · ') : 'Unlock practice tools with coins earned by answering quiz questions.') + '</span>' + '</div>';
    if (w.bank && w.bank.length) h += '<p class="muted">Saved: ' + w.bank.map(function (d) { return d.amt + ' coins on ' + d.due.slice(0, 10); }).join(', ') + '</p>';
    ['q', 'use', 'auto', 'bank', 'box', 'live'].forEach(function (kind) {
      if (!groups[kind]) return;
      h += '<h3>' + KIND[kind] + '</h3><div class="shop">';
      groups[kind].forEach(function (k) { var it = S[k], own = (w.inv && w.inv[k]) || 0, isOn = k === 'streak' ? w.boostToday : !!on[k];
        h += '<div class="item"><div><b>' + esc(it.name) + '</b><span class="price">' + it.price + ' coins</span></div><p class="muted">' + esc(it.about) + '</p>' + (kind === 'bank' || kind === 'box' ? '' : '<p>You have: <b>' + own + '</b></p>') +
          '<button class="primary" data-buy="' + k + '"' + (w.coins < it.price ? ' disabled' : '') + '>' + (kind === 'box' ? 'Open' : kind === 'bank' ? 'Save 50' : 'Unlock') + '</button>' +
          (kind === 'use' && own > 0 && !isOn ? ' <button class="tool" data-use="' + k + '">' + (k === 'streak' ? 'Use today' : 'Turn on') + '</button>' : '') + (kind === 'use' && isOn ? ' <b class="ok">✓ On</b>' : '') + '</div>'; });
      h += '</div>';
    });
    return h;
  }
  function renderPower() {
    app.innerHTML = '<h1>Practice tools</h1><div class="panel"><p class="muted">Loading…</p></div>';
    loadWallet().then(function (w) {
      if (tab !== 'power') return;
      app.innerHTML = '<h1>Practice tools</h1><div class="panel"><div class="row"><span class="big">' + w.coins + ' coins available</span></div>' + shopHtml(w) +
        '<h2>How to use them</h2><ul class="muted"><li><b>During a question</b>: tap them in the bar under the question, in the quiz (Practice mode) and on the practice page here. Swap only works on the practice page; Stop time and +15 s need a timer.</li><li><b>Switch on for your next test</b>: tap “Turn on” here, then play a practice test. Slow motion needs a timed test.</li><li>Halfway through a practice test, a <b>30-second Power-up break</b> opens the practice tools once.</li><li><b>Streak freeze</b> works by itself if you miss a day. <b>Coin bank</b> pays you back after 3 days.</li><li><b>Live Quiz only</b> power-ups (Shield, Speed boost, Hide my score) and 50:50, Remove one, Hint, +15 s, Stop time, Double work in a Live Quiz, unless the host turns on <b>Test mode</b>.</li></ul></div>';
    }).catch(function () { app.innerHTML = '<h1>Practice tools</h1><div class="panel"><p>Could not load your coins.</p></div>'; });
  }
  function openShop(isBreak) {
    var m = $('#shop'); m.hidden = false; $('#shopBody').innerHTML = '<p class="muted">Loading…</p>'; $('#shopT').textContent = isBreak ? 'Practice tools break' : 'Practice tools';
    loadWallet().then(function (w) { $('#shopBody').innerHTML = '<p><b>' + w.coins + '</b> coins</p>' + shopHtml(w); });
    clearInterval(shopTimer);
    if (isBreak) { var left = 30; $('#shopClose').textContent = 'Back to practice (' + left + ')'; shopTimer = setInterval(function () { left--; if (left <= 0) return closeShop(); $('#shopClose').textContent = 'Back to practice (' + left + ')'; }, 1000); }
    else $('#shopClose').textContent = 'Close';
  }
  function closeShop() { clearInterval(shopTimer); $('#shop').hidden = true; if (tab === 'practice' && P) renderQuiz(); }
  function changeTool(item, use) {
    api(use ? '/__api/power' : '/__api/shop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: item }) })
      .then(function (r) { var w = applyW(r), S = w.shop || {};
        toast(r.got ? r.got : r.text ? r.text : use ? (S[item] ? S[item].icon + ' ' + S[item].name + ' is on!' : 'On!') : 'Tool unlocked.');
        if (!$('#shop').hidden) $('#shopBody').innerHTML = '<p><b>' + w.coins + '</b> coins</p>' + shopHtml(w); if (tab === 'power') renderPower(); })
      .catch(function (e) { toast(e && e.message ? e.message : 'Could not do that.'); });
  }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(function () { el.hidden = true; }, 3200); }

  function renderBadges() {
    if (!S) { app.innerHTML = '<p class="muted">Loading…</p>'; return; }
    var got = S.badges.filter(function (b) { return b.got; }).length;
    app.innerHTML = '<h1>Badges</h1><p class="muted">' + got + ' of ' + S.badges.length + ' earned · ' + S.streak + '-day streak (best ' + S.bestStreak + ')</p><div class="badges">' + S.badges.map(function (b) {
      return '<div class="badge' + (b.got ? '' : ' no') + '"><div class="ic">' + b.icon + '</div><b>' + esc(b.name) + '</b><span class="muted">' + esc(b.how) + '</span>' + (b.got ? '<div class="ok" style="margin-top:6px">✓ Earned</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  var btab = 'week';
  function renderBoard() {
    if (!BOARD) {
      app.innerHTML = '<h1>Class leaderboard</h1><div class="panel"><p class="muted">Loading…</p></div>';
      api('/__api/leaderboard').then(function (d) { BOARD = d; if (tab === 'board') renderBoard(); }).catch(function () { app.innerHTML = '<h1>Class leaderboard</h1><div class="panel"><p>Could not load the leaderboard.</p></div>'; });
      return;
    }
    var d = BOARD, h = '<h1>Class leaderboard</h1>';
    if (!d.enabled && !d.week) { app.innerHTML = h + '<div class="panel"><p>The leaderboard is turned off.</p></div>'; return; }
    var B = btab === 'all' ? d.all : d.week;
    h += '<div class="seg" style="max-width:320px;margin:0 0 14px"><button type="button" data-btab="week" class="' + (btab === 'week' ? 'on' : '') + '">This week</button><button type="button" data-btab="all" class="' + (btab === 'all' ? 'on' : '') + '">All time</button></div>';
    h += '<div class="panel">' + (d.enabled ? '' : '<p class="note">Only you (admin) can see this; it is off for students.</p>');
    if (d.star && btab === 'week') h += '<p>Star of last week: <b>' + d.star.names.map(esc).join(' & ') + '</b> (' + d.star.points + ' points)</p>';
    if (d.improved && btab === 'week') h += '<p>Most improved this week: <b>' + esc(d.improved.name) + '</b> (+' + d.improved.up + ' points on last week)</p>';
    h += B.top.length ? '<table><thead><tr><th>#</th><th>Name</th><th>Points</th></tr></thead><tbody>' + B.top.map(function (p) { return '<tr' + (p.me ? ' class="mine"' : '') + '><td>' + p.rank + '</td><td>' + esc(p.name) + '</td><td><b>' + p.points + '</b></td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">No points yet' + (btab === 'week' ? ' this week' : '') + '.</p>';
    app.innerHTML = h + '</div>';
  }

  // ---- class quizzes (Class Quiz and Admin): history and review ----
  var CR = null, openRun = null;
  try { openRun = new URLSearchParams(location.search).get('run'); } catch (e) {}
  function runReview(c) {
    var ch = BANK.chapters[c.ch]; if (!ch) return '<p class="muted">This chapter is no longer in the question bank.</p>';
    var wrong = '', right = '', w = 0, r = 0, sk = 0, n = c.teams || 1;
    c.answers.forEach(function (v, i) {
      var q = ch.q[c.qids[i]]; if (!q) return;
      var who = c.mode === 'Team-wise' ? 'Team ' + 'ABCDEFGH'.charAt(i % n) : 'Roll ' + (i % n + 1);
      var head = '<b>Q' + (i + 1) + '</b> <span class="muted">· ' + who + (q[4] ? ' · picture question' : '') + '</span><br>' + esc(q[1]);
      if (v === 0) { r++; right += '<div class="mist">' + head + '<br><span class="a">✓ ' + esc(q[2][0]) + '</span></div>'; }
      else { w++; if (v >= 4) sk++; wrong += '<div class="mist">' + head + '<br><span class="y">✗ ' + (v === 4 ? 'Skipped' : v === 5 ? 'Time over' : esc(q[2][v])) + '</span> &nbsp; <span class="a">✓ ' + esc(q[2][0]) + '</span>' + (q[3] ? '<br><span class="muted">' + esc(q[3]) + '</span>' : '') + '</div>'; }
    });
    var h = '<div class="row" style="margin:6px 0 10px"><span><b class="ok">Correct ' + r + '</b> · <b class="y">Wrong ' + w + '</b>' + (sk ? ' <span class="muted">(' + sk + ' skipped or time over, counted as wrong)</span>' : '') + '</span><span>' + (w ? '<button class="primary" data-sound-handled data-replay="' + esc(c.runId) + '">Play only the wrong questions</button> ' : '') + '<button class="tool" data-act="print">Print</button></span></div>';
    return h + '<h3>Wrong and skipped (' + w + ')</h3>' + (wrong || '<p>None! </p>') + '<details><summary><b>Correct (' + r + ')</b></summary>' + (right || '<p class="muted">None.</p>') + '</details>';
  }
  function renderClass() {
    if (!BANK || !CR) {
      app.innerHTML = '<p class="muted">Loading…</p>';
      if (!CR) api('/__api/classruns').then(function (l) { CR = l; if (tab === 'class') renderClass(); }).catch(function () { CR = []; });
      return;
    }
    var h = '<h1>Class quizzes</h1><p class="muted">Every Class Quiz played in Class Quiz mode. Open one to see what the class got wrong, and play just those questions again.</p>';
    if (!CR.length) { app.innerHTML = h + '<div class="panel"><p>No class quizzes yet. Finish a Class Quiz in team or roll number mode and it shows here.</p></div>'; return; }
    var pts = CR.slice(0, 20).reverse().map(function (c) { return { pct: c.answered ? Math.round(c.score / c.answered * 100) : 0, chapter: c.chapter }; });
    var avg = Math.round(pts.reduce(function (s, p) { return s + p.pct; }, 0) / pts.length);
    h += '<div class="panel line"><h2>Class score over time</h2>' + lineChart(pts, avg) + '</div>';
    CR.forEach(function (c) {
      var pc = c.answered ? Math.round(c.score / c.answered * 100) : 0, isOpen = openRun === c.runId;
      h += '<details class="panel" id="run-' + esc(c.runId) + '"' + (isOpen ? ' open' : '') + ' data-run="' + esc(c.runId) + '"><summary><b>' + esc(c.chapter) + '</b> · Test ' + esc(c.test) + ' <span class="muted">· ' + esc(c.subject) + ' · ' + esc(c.mode) + (c.mode === 'Team-wise' ? ' (' + c.teams + ' teams)' : '') + ' · ' + esc(when(c.time)) + '</span><br>Class score <b style="color:' + color(pc) + '">' + c.score + '/' + c.answered + ' (' + pc + '%)</b>' + (c.winner ? ' · ' + esc(c.winner) : '') + (c.ended ? ' · <span class="muted">ended early</span>' : '') + '</summary><div class="rv">' + (isOpen ? runReview(c) : '') + '</div></details>';
    });
    app.innerHTML = h;
    if (openRun) { var el = document.getElementById('run-' + openRun); if (el) el.scrollIntoView({ block: 'start' }); }
  }
  document.addEventListener('toggle', function (e) {
    var d = e.target; if (!d.dataset || !d.dataset.run || !d.open) return;
    var rv = d.querySelector('.rv'), c = (CR || []).filter(function (x) { return x.runId === d.dataset.run; })[0];
    if (rv && c && !rv.innerHTML) rv.innerHTML = runReview(c);
  }, true);
  function replayItems(list, info) {
    tab = 'practice'; document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === 'practice' ? 'true' : 'false'); });
    history.replaceState(null, '', location.pathname + '#practice');
    begin(list.map(function (x) { return { c: x[0], q: x[1] }; }), info);
  }
  function replayRun(id) {
    var c = (CR || []).filter(function (x) { return x.runId === id; })[0]; if (!c) return;
    var ch = BANK.chapters[c.ch], list = [];
    c.answers.forEach(function (v, i) { var q = ch.q[c.qids[i]]; if (v !== 0 && q && !q[4]) list.push([c.ch, c.qids[i]]); });
    if (!list.length) { alert('The wrong questions are all picture questions.'); return; }
    replayItems(list, { subject: BANK.subjects[ch.subject], chapter: ch.title, label: 'Wrong questions · ' + ch.title, ch: c.ch, difficulty: 'Replay' });
  }

  function renderSuggest() {
    app.innerHTML = '<h1>Suggestion</h1><p class="muted">Send feedback about Abhyaas.</p><div class="panel"><label for="sg" class="muted">Your suggestion</label><textarea id="sg" maxlength="600"></textarea><p id="sgm" class="note" role="status"></p><button class="primary" data-act="suggest">Send</button></div>';
  }

  // ---- report a question ----
  function openReport() {
    var q = P && P.qs[P.i]; if (!q) return;
    $('#mq').textContent = q.row[1]; $('#rnote').value = ''; $('#rmsg').textContent = ''; $('#rsend').disabled = false; $('#modal').hidden = false; $('#reason').focus();
  }
  function sendReport() {
    var q = P && P.qs[P.i]; if (!q) return;
    var ch = BANK.chapters[q.c];
    $('#rsend').disabled = true; $('#rmsg').textContent = 'Sending…';
    api('/__api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'question', reason: $('#reason').value, note: $('#rnote').value, ctx: { subject: BANK.subjects[ch.subject], chapter: ch.title, question: q.row[1], options: q.row[2], where: 'Practice page' } }) })
      .then(function () { $('#rmsg').textContent = 'Thank you! The admin will see it.'; setTimeout(function () { $('#modal').hidden = true; }, 1100); })
      .catch(function () { $('#rmsg').textContent = 'Could not send. Please try again.'; $('#rsend').disabled = false; });
  }
  $('#rcancel').onclick = function () { $('#modal').hidden = true; };
  $('#rsend').onclick = sendReport;

  // ---- events ----
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.closest('.tabs') || b.closest('#modal')) return;
    if (b.dataset.btab) { btab = b.dataset.btab; renderBoard(); return; }
    if (b.dataset.pow) { usePow(b.dataset.pow); return; }
    if (b.dataset.buy) { changeTool(b.dataset.buy, false); return; }
    if (b.dataset.use) { changeTool(b.dataset.use, true); return; }
    if (b.id === 'shopClose') { closeShop(); return; }
    if (b.dataset.replay) { replayRun(b.dataset.replay); return; }
    if (b.dataset.practise != null) { pre = +b.dataset.practise; pdiff = 'Mixed'; setTab('practice'); return; }
    if (b.dataset.mistakes != null) { startMistakes(b.dataset.mistakes); return; }
    if (b.dataset.diff) { pdiff = b.dataset.diff; renderSetup(); return; }
    if (b.dataset.start) { startChapter(); return; }
    if (b.dataset.pick != null) { pick(+b.dataset.pick); return; }
    var a = b.dataset.act;
    if (a === 'next') { P.i++; P.picked = null; if (P.i >= P.qs.length) { sound('complete'); finish(); } else { sound('click'); renderQuiz(); if (HOME && HOME.role === 'student' && !P.breakDone && P.qs.length >= 6 && P.i === Math.floor(P.qs.length / 2)) { P.breakDone = true; openShop(true); } } }
    else if (a === 'end') { if (confirm('End this practice now? Answered questions will be saved.')) finish(); }
    else if (a === 'report') openReport();
    else if (a === 'print') window.print();
    else if (a === 'setup') { P = null; renderSetup(); }
    else if (a === 'again') { var info = P.info; if (info.difficulty === 'Mistakes') { P = null; startMistakes('all'); } else if (info.difficulty === 'Replay') { var again = P.qs.map(function (q) { return [q.c, q.q]; }); P = null; replayItems(shuffle(again), info); } else { P = null; startChapter(); } }
    else if (a === 'suggest') {
      var t = $('#sg').value.trim(); if (!t) { $('#sgm').textContent = 'Type your suggestion first.'; return; }
      b.disabled = true; $('#sgm').textContent = 'Sending…';
      api('/__api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'suggestion', note: t, ctx: { where: 'Suggestion box' } }) })
        .then(function () { $('#sg').value = ''; $('#sgm').textContent = 'Thank you! The admin will read it.'; b.disabled = false; })
        .catch(function () { $('#sgm').textContent = 'Could not send. Please try again.'; b.disabled = false; });
    }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'ps') { pre = chaptersOf(+e.target.value)[0]; renderSetup(); }
    else if (e.target.id === 'pc') { pre = +e.target.value; renderSetup(); }
    else if (e.target.id === 'pn') { pcount = +e.target.value; renderSetup(); }
  });
  document.addEventListener('keydown', function (e) {
    if (!$('#modal').hidden) { if (e.key === 'Escape') $('#modal').hidden = true; return; }
    if (tab !== 'practice' || !P || P.i >= P.qs.length || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    var k = '1234'.indexOf(e.key); if (k < 0) k = 'abcd'.indexOf(e.key.toLowerCase());
    if (k >= 0 && k < 4 && e.key.length === 1) { pick(k); return; }
    if (e.key === 'Enter' && P.picked != null) { var n = document.querySelector('[data-act="next"]'); if (n) n.click(); }
  });

  // ---- load ----
  function refresh() {
    return Promise.all([api('/__api/summary').then(function (s) { S = s; }), api('/__api/mistakes').then(function (m) { MIS = m; })]).then(function () { if (!P) render(); }).catch(function () {});
  }
  api('/__api/home').then(function (h) { HOME = h; if (h.leaderboard || h.role === 'admin') $('#boardTab').hidden = false; if (h.role === 'class' || h.role === 'admin' || h.role === 'teacher') $('#classTab').hidden = false; if (h.role === 'student') { $('#powerTab').hidden = false;  } }).catch(function () {});
  var replay = null;
  try { if (/[?&]replay=1/.test(location.search)) { replay = JSON.parse(localStorage.getItem('aa.replay') || 'null'); localStorage.removeItem('aa.replay'); } } catch (e) {}
  fetch('/bank.json?v=2', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (b) {
    BANK = b;
    if (replay && replay.items && replay.items.length) { replayItems(replay.items, { subject: replay.subject, chapter: replay.chapter, label: replay.label, ch: replay.ch, difficulty: 'Replay' }); replay = null; return; }
    if (!P) render();
  }).catch(function () { app.innerHTML = '<p>Could not load the questions. Please refresh.</p>'; });
  refresh();
  var start = (location.hash || '#progress').slice(1);
  if (start === 'class') document.getElementById('classTab').hidden = false;
  if (start === 'power') document.getElementById('powerTab').hidden = false;
  setTab(['progress', 'mistakes', 'practice', 'badges', 'board', 'suggest', 'class', 'power'].indexOf(start) >= 0 ? start : 'progress');
  window.addEventListener('popstate', function () {
    var previous = location.hash.slice(1) || 'progress';
    if (document.querySelector('.tabs button[data-tab="' + CSS.escape(previous) + '"]')) setTab(previous);
  });
})();
