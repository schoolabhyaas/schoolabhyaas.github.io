/* Demo mode ("Try Abhyaas"): sample class data, plus a panel to change things.
   Everything stays in this browser under the "demo" id. Real accounts are never touched. */
(function () {
  'use strict';
  if (!window.AbhyaasAccount || !window.AbhyaasAccount.demo) return;
  var DATA = 'abhyaas.data.demo.', OWN = [DATA, 'aa.intro.demo.', 'aa.profile.demo.', 'quizvolt6.v1.demo.'];
  var classmates = { demo1: 'Sample Asha', demo2: 'Sample Kabir', demo3: 'Sample Meera', demo4: 'Sample Rohan', demo5: 'Sample Zoya' };
  window.AbhyaasDemo = { classmates: classmates };

  function put(key, value) { localStorage.setItem(DATA + key, JSON.stringify(value)); }
  var chapters = { 0: ['Physics', 'Exploring Magnets'], 1: ['Physics', 'Measurement of Length & Motion'], 7: ['Chemistry', 'Materials Around Us'], 13: ['Biology', 'Diversity in the Living World'], 18: ['Math', 'Lines and Angles'] };
  function test(who, daysAgo, ch, score) {
    return { time: new Date(Date.now() - daysAgo * 86400e3 - 6e4).toISOString(), source: 'Quiz', runId: 'demo-' + who + '-' + daysAgo + '-' + ch, subject: chapters[ch][0], chapter: chapters[ch][1], ch: ch,
      test: daysAgo + 1, mode: 'Practice', score: score, total: 15, answered: 15, wrong: 15 - score, skipped: 0, timeout: 0, ended: false, qn: 15 };
  }
  function seed() {
    var plan = {
      student: [[9, 0, 8], [8, 18, 9], [2, 0, 11], [1, 7, 12], [0, 13, 10]],
      demo1: [[8, 0, 12], [1, 1, 14], [0, 7, 13]], demo2: [[9, 13, 14], [8, 7, 13], [0, 0, 12]],
      demo3: [[7, 18, 7], [2, 13, 13], [0, 18, 11]], demo4: [[8, 1, 9], [0, 1, 9]], demo5: [[0, 0, 7]]
    };
    Object.keys(plan).forEach(function (who) { put('results/' + who, plan[who].map(function (p) { return test(who, p[0], p[1], p[2]); }).sort(function (a, b) { return a.time < b.time ? -1 : 1; })); });
    var now = new Date().toISOString(), wrong = {};
    [[0, 3], [0, 9], [13, 5], [7, 11]].forEach(function (x) { wrong[x[0] + ':' + x[1]] = { c: x[0], q: x[1], w: 1, r: 0, t: now, v: 1 }; });
    put('mistakes/student', wrong);
    put('wallet/student', { spent: 0, inv: { hint: 2, fifty: 1 }, on: {}, bank: [], boosted: [], frozen: [] });
    put('settings', { leaderboard: true, announcement: { text: 'You’re viewing a sample class.' } });
    put('assignments', [{ ch: 1, chapter: chapters[1][1], subject: 'Physics', test: 5, created: now, for: 'students', due: '' }]);
    put('reports', [{ rid: 'demo-report', time: now, user: 'demo1', kind: 'suggestion', reason: '', note: 'Please add more Maths tests.', ctx: {}, fixed: false }]);
    put('ready', 1);
  }
  function clear() {
    Object.keys(localStorage).forEach(function (k) { if (OWN.some(function (p) { return k.indexOf(p) === 0; })) localStorage.removeItem(k); });
  }
  try { if (!localStorage.getItem(DATA + 'ready')) { clear(); seed(); } } catch (e) {}

  var CSS = '#aaDemo{position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:70;font:15px/1.4 Rubik,system-ui,sans-serif;color:#fff}' +
    'body:not(.lobby) #aaDemo,body:has(#layer > .modal) #aaDemo,body.aaMobileOpen #aaDemo{display:none}body.lobby #game:has(~ #aaDemo){padding-bottom:calc(64px + env(safe-area-inset-bottom))}#aaDemo *{box-sizing:border-box}' +
    '#aaDemo button{font:inherit;min-height:44px;cursor:pointer;border-radius:10px;border:1px solid #ffffff40;background:#ffffff14;color:#fff;padding:8px 12px}#aaDemo button:hover{background:#ffffff26}' +
    '#aaDemo button:focus-visible,#aaDemo input:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
    '#aaDemo .y,#aaDemo [aria-pressed=true]{background:#ffd25c;color:#320d2d;border-color:#ffd25c;font-weight:700}#aaDemo .y:hover{background:#ffdd80}' +
    '#aaDemoOpen{display:block;margin-left:auto;box-shadow:0 6px 24px #0006}' +
    '#aaDemoPanel{width:min(340px,calc(100vw - 28px));max-height:calc(100dvh - 90px);overflow:auto;margin-bottom:10px;padding:16px;border-radius:16px;background:#3f1336;border:1px solid #ffffff33;box-shadow:0 18px 50px #0008}#aaDemoPanel[hidden]{display:none}' +
    '#aaDemo h2{font-size:1.1rem;margin:0 0 2px;color:#fff}#aaDemo p{margin:0 0 10px;color:#f1dbe7;font-size:.9rem}#aaDemo label,#aaDemo .lab{display:block;margin:12px 0 5px;font-weight:600;font-size:.9rem;color:#fff}' +
    '#aaDemo .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}#aaDemo .line{display:flex;gap:8px}#aaDemo input{flex:1;min-width:0;min-height:44px;font:inherit;font-size:16px;padding:8px 10px;border-radius:10px;border:1px solid #ffffff55;background:#23051d;color:#fff}';

  function ui() {
    var D = window.AbhyaasLocal && window.AbhyaasLocal.demo; if (!D || !document.querySelector('#game .setup')) return;
    var names = { student: 'Student', teacher: 'Teacher', class: 'Class Quiz' };
    var box = document.createElement('div'); box.id = 'aaDemo';
    box.innerHTML = '<style>' + CSS + '</style><section id="aaDemoPanel" aria-label="Demo options" hidden><h2>Demo mode</h2><p>Try anything. It stays in this browser and does not affect the real class.</p>' +
      '<div class="lab">See the site as</div><div class="two">' + Object.keys(names).map(function (r) { return '<button type="button" data-role="' + r + '" aria-pressed="' + (r === D.role) + '">' + names[r] + '</button>'; }).join('') + '</div>' +
      '<form data-save="name"><label for="aaDemoName">Your name</label><div class="line"><input id="aaDemoName" maxlength="30" autocomplete="off"><button class="y">Save</button></div></form>' +
      '<form data-save="coins"><label for="aaDemoCoins">Student coins</label><div class="line"><input id="aaDemoCoins" type="number" min="0" max="9999" required><button class="y">Save</button></div></form>' +
      '<div class="lab">More</div><div class="two"><button type="button" data-do="powers">Get all power-ups</button><button type="button" data-do="reset">Reset demo</button></div>' +
      '<div class="two" style="margin-top:8px"><button type="button" data-do="exit">Log in or sign up</button><button type="button" data-do="close">Close</button></div></section>' +
      '<button type="button" id="aaDemoOpen" class="y" aria-expanded="false" aria-controls="aaDemoPanel">Demo: ' + names[D.role] + ' · Change</button>';
    document.body.appendChild(box);
    var panel = box.querySelector('#aaDemoPanel'), open = box.querySelector('#aaDemoOpen');
    function show(on) { panel.hidden = !on; open.setAttribute('aria-expanded', on); if (on) D.coins().then(function (n) { box.querySelector('#aaDemoCoins').value = n; }); }
    function home(role) { location.href = role === 'class' ? '/?mode=class' : '/?mode=default'; }
    box.querySelector('#aaDemoName').value = D.name;
    open.onclick = function () { show(panel.hidden); };
    box.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') { show(false); open.focus(); } });
    box.addEventListener('submit', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (e.target.dataset.save === 'name') {
        var key = 'aa.profile.demo.' + D.role, p = {}; try { p = JSON.parse(localStorage.getItem(key)) || {}; } catch (x) {}
        p.nickname = box.querySelector('#aaDemoName').value.trim(); localStorage.setItem(key, JSON.stringify(p)); location.reload();
      } else D.setCoins(Math.max(0, Math.min(9999, Math.trunc(+box.querySelector('#aaDemoCoins').value || 0)))).then(function () { location.reload(); });
    });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.role) {
        sessionStorage.setItem('abhyaas.demo.role', b.dataset.role === 'teacher' ? 'teacher' : 'student');
        home(b.dataset.role);
      }
      if (b.dataset.do === 'close') { show(false); open.focus(); }
      if (b.dataset.do === 'powers') D.fillPowers().then(function () { b.textContent = 'Added'; setTimeout(function () { location.reload(); }, 500); });
      if (b.dataset.do === 'reset') { clear(); sessionStorage.removeItem('abhyaas.demo.role'); sessionStorage.removeItem('abhyaas.classMode.demo'); home('student'); }
      if (b.dataset.do === 'exit') {
        var signOut = document.createElement('form');
        signOut.method = 'post';
        signOut.action = '/auth/logout';
        document.body.appendChild(signOut);
        signOut.requestSubmit();
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ui); else ui();
})();
