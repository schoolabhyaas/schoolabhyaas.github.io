/* Abhyaas · Live Quiz
   Teacher: live.html?host=1  → choose questions, show the code, run the quiz on the projector.
   Players: live.html → type the code. Students who are signed in join at once; guests type a name and wait for the host. */
(function () {
  var app = document.getElementById('app'), $ = function (s) { return document.querySelector(s); };
  var Q = new URLSearchParams(location.search), HOSTING = Q.get('host') === '1';
  var ME = null, BANK = null, timer = 0, tick = 0, offset = 0, last = null;
  var CODE_PATTERN = /^(?:[23456789A-HJ-NP-Z]{4}|[0-9]{6})$/;
  var POW = { fifty: ['✂️', '50:50'], remove1: ['🪓', 'Remove one'], hint: ['💡', 'Hint'], time: ['⏱️', '+15 s'], stop: ['⏸️', 'Stop time'], double: ['✖️2', 'Double'], speed: ['⚡', 'Speed boost'], shield: ['🛡️', 'Shield'], hide: ['🤫', 'Hide me'] };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(function () { el.hidden = true; }, 3200); }
  function api(u, body) {
    return fetch(u, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
  }
  function save(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function load(k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function now() { return Date.now() + offset; }
  function stopLoops() { clearInterval(timer); clearInterval(tick); timer = tick = 0; }
  var ABCD = 'ABCD';
  function optsHtml(opts, o) {
    o = o || {};
    return '<div class="opts">' + opts.map(function (t, k) {
      var cls = 'opt o' + k + (o.correct != null ? (k === o.correct ? ' right' : ' dim') : '') + (o.gone && o.gone.indexOf(k) >= 0 ? ' gone' : '') + (o.picked === k && o.correct == null ? ' right' : '');
      return '<button class="' + cls + '"' + (o.clickable ? ' data-c="' + k + '"' : ' disabled') + '><b>' + ABCD[k] + '</b><span>' + esc(t) + (o.counts ? ' <span class="muted">(' + o.counts[k] + ')</span>' : '') + '</span></button>';
    }).join('') + '</div>';
  }
  function board(list, mine, n) {
    var medal = ['🥇', '🥈', '🥉'];
    return '<table><tbody>' + list.slice(0, n || 10).map(function (p) { return '<tr' + (p.pid === mine ? ' class="me"' : '') + '><td>' + (medal[p.rank - 1] || p.rank) + '</td><td>' + esc(p.name) + '</td><td><b>' + p.score + '</b></td></tr>'; }).join('') + '</tbody></table>';
  }
  function clock(deadline, total) {
    var left = Math.max(0, Math.ceil((deadline - now()) / 1000));
    var el = $('#clock'); if (el) { el.textContent = left + ' s'; el.className = 'timer' + (left <= 5 ? ' low' : ''); }
    var b = $('#tbar'); if (b && total) b.style.width = Math.max(0, Math.min(100, (deadline - now()) / (total * 10))) + '%';
    return left;
  }

  // ---------------- HOST ----------------
  function hostStart() {
    if (!AA.token()) { AA.go('/__login?next=' + encodeURIComponent('/live.html?host=1')); return; }
    fetch('/__api/home').then(function (r) { return r.json(); }).then(function (h) {
      ME = h; $('#who').textContent = '👤 ' + h.name;
      if (!h.canHost) { app.innerHTML = '<div class="panel"><h1>Only Teacher can host</h1><p class="muted">Sign in to the Teacher account to host a Live Quiz.</p><a class="btn y" href="live.html">Join Live Quiz</a></div>'; return; }
      var code = Q.get('code') || (load('aa.live.host') || {}).code;
      if (code) return runHost(code);
      setup();
    }).catch(function () { app.innerHTML = '<div class="panel"><p>Could not load. Please refresh.</p></div>'; });
  }
  function setup() {
    app.innerHTML = '<h1>🎮 Host Quiz</h1><div class="panel"><p class="muted">Pick the questions. Students can enter the join code on their own devices. Guests need your approval.</p>' +
      '<div class="grid2"><div><label for="hs">Subject</label><select id="hs"></select></div><div><label for="hc">Chapter</label><select id="hc"></select></div></div>' +
      '<div class="grid2"><div><label for="ht">Test number (blank = random questions)</label><input id="ht" type="number" min="1" max="500" placeholder="e.g. 3"></div>' +
      '<div><label for="hn">Questions</label><select id="hn">' + [5, 10, 15, 20, 25, 30].map(function (n) { return '<option' + (n === 10 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
      '<div><label for="hsec">Seconds per question</label><select id="hsec">' + [10, 15, 20, 30, 45, 60].map(function (n) { return '<option' + (n === 20 ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div></div>' +
      '<label style="display:flex;gap:10px;align-items:center;margin-top:16px;color:#fff"><input id="htm" type="checkbox" style="width:auto"> <span><b>Test mode</b>: power-ups are switched off for everyone</span></label>' +
      '<div class="row" style="margin-top:18px"><button class="btn y" id="create">Create quiz</button></div></div>';
    fetch('/bank.json?v=2').then(function (r) { return r.json(); }).then(function (b) {
      BANK = b; $('#hs').innerHTML = b.subjects.map(function (n, i) { return '<option value="' + i + '">' + esc(n === 'Math' ? 'Maths' : n) + '</option>'; }).join('');
      var fill = function () { var s = +$('#hs').value; $('#hc').innerHTML = b.chapters.map(function (c, k) { return c.subject === s && c.number ? '<option value="' + k + '">' + c.number + '. ' + esc(c.title) + '</option>' : ''; }).join(''); };
      $('#hs').onchange = fill; fill();
    });
    $('#create').onclick = function () {
      this.disabled = true;
      api('/__live/create', { ch: +$('#hc').value, test: +$('#ht').value || 0, count: +$('#hn').value, secs: +$('#hsec').value, testMode: $('#htm').checked })
        .then(function (r) { save('aa.live.host', { code: r.code }); history.replaceState(null, '', 'live.html?host=1&code=' + r.code); runHost(r.code); })
        .catch(function (e) { toast(e.message); $('#create').disabled = false; });
    };
  }
  function runHost(code) {
    stopLoops();
    var poll = function () { api('/__live/host?code=' + code).then(function (s) { offset = s.now - Date.now(); last = s; drawHost(s); }).catch(function (e) { if (/No quiz|Only the host/.test(e.message)) { stopLoops(); save('aa.live.host', null); app.innerHTML = '<div class="panel"><p>' + esc(e.message) + '</p><button class="btn y" id="again">Host a new quiz</button></div>'; } }); };
    poll(); timer = setInterval(poll, 1500);
    tick = setInterval(function () { if (last && last.phase === 'question') clock(last.deadline, last.secs); }, 250);
  }
  var lastSoundPhase;
  var phaseOrder = { lobby: 0, question: 1, reveal: 2 };
  function playPhaseSound(state, player) {
    var previous = lastSoundPhase;
    var position = state.phase === 'end' ? Infinity : (state.qi + 1) * 3 + phaseOrder[state.phase];
    if (previous && previous.code === state.code && previous.position >= position) return;
    lastSoundPhase = { code: state.code, phase: state.phase, position: position };
    if (!AA.playSound || !previous || previous.code !== state.code) return;
    if (state.phase === 'question' && previous.phase === 'lobby') AA.playSound('start');
    if (state.phase === 'end') AA.playSound('complete');
    if (state.phase === 'reveal' && player) {
      var result = state.last[player];
      var cue = !result || result.c < 0 ? 'timeout' : result.ok ? 'correct' : 'wrong';
      AA.playSound(cue);
    }
  }
  var hostDrawn = '';
  function drawHost(s) {
    playPhaseSound(s);
    var key = s.phase + ':' + s.qi + ':' + s.answered + ':' + s.players.length + ':' + (s.pending || []).length + ':' + s.count;
    if (key === hostDrawn) return; hostDrawn = key;
    var head = '<div class="row spread"><span class="muted">' + esc(s.subject) + ' · ' + esc(s.chapter) + (s.testMode ? ' &nbsp;<span class="tm">Test mode: no power-ups</span>' : '') + '</span><span class="muted">Code <b style="color:#ffd25c">' + s.code + '</b></span></div>';
    var pend = (s.pending || []).map(function (p) { return '<span class="chip">' + esc(p.name) + ' <button class="btn g" style="padding:4px 10px" data-ap="' + p.pid + '">Let in</button> <button class="btn r" style="padding:4px 10px" data-dn="' + p.pid + '">No</button></span>'; }).join('');
    var pendBox = pend ? '<div class="panel"><h2 style="margin-top:0">Guests asking to join</h2><div class="chips">' + pend + '</div></div>' : '';
    var h = head;
    if (s.phase === 'lobby') {
      var link = location.origin + AA.BASE + 'live.html';
      h += '<div class="panel" style="text-align:center"><p class="muted">Enter this join code at <b>' + esc(link.replace(/^https?:\/\//, '')) + '</b></p><div class="code">' + esc(s.code) + '</div><p class="muted">' + s.total + ' questions · ' + s.secs + ' seconds each</p></div>' + pendBox +
        '<div class="panel"><div class="row spread"><h2 style="margin:0">Players (' + s.count + ')</h2><button class="btn y" data-act="start"' + (s.count ? '' : ' disabled') + '>▶ Start quiz</button></div><div class="chips" style="margin-top:12px">' + (s.players.map(function (p) { return '<span class="chip">' + esc(p.name) + '</span>'; }).join('') || '<span class="muted">Waiting for players…</span>') + '</div></div>';
    } else if (s.phase === 'question') {
      h += '<div class="panel"><div class="row spread"><b>Question ' + (s.qi + 1) + ' of ' + s.total + '</b><span class="count">✋ ' + s.answered + ' / ' + s.count + ' answered</span><span id="clock" class="timer"></span></div><div class="bar" style="margin-top:8px"><i id="tbar"></i></div>' +
        '<div class="q">' + esc(s.q.prompt) + '</div>' + optsHtml(s.q.opts) + '<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-act="reveal">Show answer now</button></div></div>' + pendBox;
    } else if (s.phase === 'reveal') {
      h += '<div class="panel"><b>Question ' + (s.qi + 1) + ' of ' + s.total + '</b><div class="q">' + esc(s.q.prompt) + '</div>' + optsHtml(s.q.opts, { correct: s.reveal.correct, counts: s.reveal.counts }) +
        (s.reveal.why ? '<p class="muted" style="margin-top:12px">' + esc(s.reveal.why) + '</p>' : '') + '<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn y" data-act="next">' + (s.qi + 1 >= s.total ? '🏁 See final results' : 'Next question ▶') + '</button></div></div>' +
        '<div class="panel"><h2 style="margin-top:0">Top 5</h2>' + board(s.players, null, 5) + '</div>' + pendBox;
    } else {
      var p = s.players;
      h += '<h1 style="text-align:center">🏆 Final results</h1><div class="podium">' + [1, 0, 2].map(function (i) { var x = p[i]; return x ? '<div class="p' + (i + 1) + '"><div class="big">' + ['🥇', '🥈', '🥉'][i] + '</div><b>' + esc(x.name) + '</b><br>' + x.score + ' pts</div>' : ''; }).join('') + '</div>' +
        '<div class="panel">' + board(p, null, 50) + '</div><div class="row"><button class="btn y" id="again">Host another quiz</button><span class="muted">Students’ correct answers were added to their progress, points and coins.</span></div>';
      stopLoops(); save('aa.live.host', null);
    }
    if (s.phase !== 'end') h += '<div class="row" style="margin-top:10px"><button class="btn r" data-act="end">End quiz</button></div>';
    app.innerHTML = h;
    if (s.phase === 'question') clock(s.deadline, s.secs);
  }

  // ---------------- PLAYER ----------------
  var P = null, inv = {}, answered = {}, myPow = {};
  function playerStart() {
    var signed = !!AA.token();
    var pre = (Q.get('code') || '').trim().toUpperCase();
    var go = function () {
      P = load('aa.live.me');
      if (P && (!pre || pre === P.code)) return runPlayer();
      app.innerHTML = '<div class="panel" style="max-width:480px;margin:30px auto;text-align:center"><h1>🎮 Join Live Quiz</h1>' +
        '<label for="jc">Join code</label><input id="jc" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="e.g. K7MT" value="' + esc(pre) + '" style="text-align:center;font-size:1.6rem;letter-spacing:.2em;text-transform:uppercase">' +
        (signed && ME && ME.role !== 'class' ? '<p class="muted">You will join as <b>' + esc(ME.name) + '</b>.</p>' : '<label for="jn">Your name</label><input id="jn" maxlength="24" placeholder="Your name"><p class="muted">The host needs to let guests in.' + (signed ? '' : ' <a href="' + AA.url('/__login?next=' + encodeURIComponent('/live.html')) + '" style="color:#ffd25c">Students: sign in first</a>.') + '</p>') +
        '<button class="btn y" id="join" style="width:100%;margin-top:14px">Join</button></div>';
      var j = function () {
        var code = $('#jc').value.trim().toUpperCase();
        if (!CODE_PATTERN.test(code)) { toast('Enter the join code shown by the host.'); return; }
        $('#join').disabled = true;
        api('/__live/join', { code: code, name: $('#jn') ? $('#jn').value : '' }).then(function (r) { P = { code: code, pid: r.pid, secret: r.secret, name: r.name, kind: r.kind }; save('aa.live.me', P); runPlayer(); })
          .catch(function (e) { toast(e.message); $('#join').disabled = false; });
      };
      $('#join').onclick = j; $('#jc').onkeydown = function (e) { if (e.key === 'Enter') j(); };
    };
    if (signed) fetch('/__api/home').then(function (r) { return r.ok ? r.json() : null; }).then(function (h) { ME = h; if (h) { $('#who').textContent = '👤 ' + h.name; if (h.inv) inv = h.inv; } go(); }).catch(go);
    else go();
  }
  function runPlayer() {
    stopLoops();
    var poll = function () { AA.livePub(P.code).then(function (s) { if (!s) { drawGone(); return; } offset = s.now - Date.now(); last = s; drawPlayer(s); }).catch(function () {}); };
    poll(); timer = setInterval(poll, 1500);
    tick = setInterval(function () { if (last && last.phase === 'question') clock(last.deadline + ((myPow[last.qi] || {}).ext || 0), last.secs); }, 250);
  }
  function drawGone() { stopLoops(); save('aa.live.me', null); app.innerHTML = '<div class="panel"><p>That quiz was not found.</p><a class="btn y" href="live.html">Join another</a></div>'; }
  var playerDrawn = '';
  function drawPlayer(s) {
    var me = s.players.filter(function (p) { return p.pid === P.pid; })[0], pend = s.pend.indexOf(P.pid) >= 0, denied = s.denied.indexOf(P.pid) >= 0;
    var mp = myPow[s.qi] || {};
    var key = [s.phase, s.qi, pend, denied, !!me, answered[s.qi], me ? me.score : 0, JSON.stringify(mp), s.count].join('|');
    if (key === playerDrawn) return; playerDrawn = key;
    var h = '<div class="row spread"><span class="muted">' + esc(s.subject) + ' · ' + esc(s.chapter) + '</span><span><b>' + esc(P.name) + '</b>' + (me ? ' · ' + me.score + ' pts' : '') + '</span></div>';
    if (denied) { h += '<div class="panel"><h1>Not allowed</h1><p class="muted">The host did not let you into this quiz.</p></div>'; stopLoops(); save('aa.live.me', null); app.innerHTML = h; return; }
    if (pend) { app.innerHTML = h + '<div class="panel" style="text-align:center"><h1>⏳ Waiting for the host</h1><p class="muted">The host has to let you in. Keep this page open.</p></div>'; return; }
    if (me) playPhaseSound(s, P.pid);
    if (s.phase === 'lobby') h += '<div class="panel" style="text-align:center"><h1>✅ You’re in!</h1><p class="muted">Waiting for ' + esc(s.host) + ' to start. ' + s.count + ' player' + (s.count === 1 ? '' : 's') + ' so far.</p>' + (s.testMode ? '<p><span class="tm">Test mode: no power-ups</span></p>' : '') + '</div>';
    else if (s.phase === 'question') {
      if (answered[s.qi] != null) h += '<div class="panel" style="text-align:center"><h1>🔒 Answer locked in</h1><p class="muted">You chose <b>' + ABCD[answered[s.qi]] + '</b>. Wait for the others…</p></div>';
      else {
        h += '<div class="panel"><div class="row spread"><b>Question ' + (s.qi + 1) + ' of ' + s.total + '</b><span id="clock" class="timer"></span></div><div class="bar" style="margin-top:8px"><i id="tbar"></i></div>' +
          '<div class="q">' + esc(s.q.prompt) + '</div>' + optsHtml(s.q.opts, { clickable: true, gone: mp.hide || [] }) + powBar(s, mp) + (mp.hint ? '<div class="hint">💡 ' + esc(mp.hint) + '</div>' : '') + '</div>';
      }
    } else if (s.phase === 'reveal' || s.phase === 'end') {
      var r = s.last[P.pid] || { ok: false, pts: 0, c: answered[s.qi] != null ? answered[s.qi] : -1 };
      if (s.phase === 'reveal') h += '<div class="panel" style="text-align:center"><div class="big ' + (r.ok ? 'ok' : 'bad') + '">' + (r.ok ? '✅ Correct!' : r.c < 0 ? '⌛ No answer' : '❌ Not this time') + '</div>' + (r.ok ? '<p class="big" style="font-size:1.8rem">+' + r.pts + '</p>' : '') +
        '<p>The answer was <b>' + ABCD[s.reveal.correct] + ': ' + esc(s.q.opts[s.reveal.correct]) + '</b></p>' + (me ? '<p class="muted">You are <b>#' + me.rank + '</b> of ' + s.count + '</p>' : '') + '</div>';
      else { h += '<h1 style="text-align:center">🏁 Quiz over!</h1><div class="panel" style="text-align:center">' + (me ? '<div class="big">' + (['🥇', '🥈', '🥉'][me.rank - 1] || '#' + me.rank) + '</div><p>' + me.score + ' points</p>' : '') + (P.kind === 'student' ? '<p class="muted">Your correct answers were added to your progress, points and coins.</p>' : '') + '</div><div class="panel">' + board(s.players, P.pid, 10) + '</div><a class="btn y" href="live.html" id="leave">Join another quiz</a>'; stopLoops(); save('aa.live.me', null); }
    }
    app.innerHTML = h;
    if (s.phase === 'question') clock(s.deadline + (mp.ext || 0), s.secs);
  }
  function powBar(s, mp) {
    if (s.testMode) return '<p class="muted" style="text-align:center;margin-top:10px"><span class="tm">Test mode: power-ups are off</span></p>';
    if (P.kind !== 'student') return '';
    var used = mp.used || {};
    var h = Object.keys(POW).map(function (it) { var n = inv[it] || 0; return '<button data-pow="' + it + '"' + (n <= 0 || used[it] ? ' disabled' : '') + '>' + POW[it][0] + ' ' + POW[it][1] + '<b>' + n + '</b></button>'; }).join('');
    return '<div class="pow">' + h + '</div>';
  }
  function answer(c) {
    var s = last; if (!s || s.phase !== 'question' || answered[s.qi] != null) return;
    answered[s.qi] = c; playerDrawn = ''; drawPlayer(s);
    api('/__live/answer', { code: P.code, pid: P.pid, secret: P.secret, qi: s.qi, c: c }).catch(function (e) { if (!/already/.test(e.message)) { delete answered[s.qi]; playerDrawn = ''; drawPlayer(s); } toast(e.message); });
  }
  function power(item) {
    var s = last; if (!s || s.phase !== 'question') return;
    var mp = myPow[s.qi] = myPow[s.qi] || { used: {} }; if (mp.used[item]) return; mp.used[item] = 1;
    api('/__live/power', { code: P.code, pid: P.pid, secret: P.secret, qi: s.qi, item: item }).then(function (r) {
      inv = r.inv || inv;
      if (r.hide) mp.hide = r.hide;
      if (r.hint) mp.hint = r.hint;
      if (r.deadline) mp.ext = r.deadline - s.deadline;
      if (item === 'double') toast('✖️2 This question counts double for you!');
      if (item === 'speed') toast('⚡ Your speed bonus counts double on this question!');
      if (item === 'shield') toast('🛡️ Shield on: a wrong answer still gives 200 points.');
      if (r.text) toast(r.text);
      playerDrawn = ''; drawPlayer(s);
    }).catch(function (e) { mp.used[item] = 0; toast(e.message); playerDrawn = ''; drawPlayer(s); });
  }

  // ---------------- events ----------------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.id === 'again') { save('aa.live.host', null); location.href = 'live.html?host=1'; return; }
    if (b.dataset.act) { var a = b.dataset.act; if (a === 'end' && !confirm('End the quiz for everyone now?')) return; b.disabled = true; api('/__live/act', { code: last.code, act: a }).then(function () { hostDrawn = ''; }).catch(function (er) { toast(er.message); b.disabled = false; }); return; }
    if (b.dataset.ap || b.dataset.dn) { api('/__live/act', { code: last.code, act: b.dataset.ap ? 'approve' : 'deny', pid: b.dataset.ap || b.dataset.dn }).then(function () { hostDrawn = ''; }).catch(function (er) { toast(er.message); }); b.disabled = true; return; }
    if (b.dataset.c != null) { answer(+b.dataset.c); return; }
    if (b.dataset.pow) { power(b.dataset.pow); return; }
  });
  document.addEventListener('keydown', function (e) {
    if (HOSTING || !last || last.phase !== 'question' || e.target.tagName === 'INPUT') return;
    var k = 'abcd'.indexOf(e.key.toLowerCase()); if (k < 0) k = '1234'.indexOf(e.key);
    if (k >= 0 && e.key.length === 1) answer(k);
  });
  if (HOSTING) hostStart(); else playerStart();
})();
