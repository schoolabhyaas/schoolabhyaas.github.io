/* The welcome tour. It opens on the home page the first time each person signs in on a device,
   and again from Help > "Show the introduction again" (/?intro=1). */
(function () {
  'use strict';
  var A = window.AbhyaasLocal;
  var params = new URLSearchParams(location.search), again = params.get('intro') === '1';
  if (!A || (A.guest && !A.demo && !again) || typeof HTMLDialogElement === 'undefined') return;
  var KEY = 'aa.intro.' + A.id;
  var done = function () { try { return localStorage.getItem(KEY); } catch (e) { return 1; } };
  if (again) {
    params.delete('intro');
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params.toString() : '') + location.hash);
  }
  if (!again && done()) return;

  var rail = function (label) { return '#aaBar > [aria-label^="' + label + '"]'; };
  var CHAPTERS = '#game .subjectTab,#game .chapter';
  var help = ['You’re ready!', 'Open <b>Help</b> at the bottom of the sidebar to see this introduction again.', rail('Help')];
  function steps(me) {
    var hi = 'Welcome, ' + me.name + '!', s;
    if (me.role === 'admin') s = [
      [hi, 'You run Abhyaas for the class. Here is a quick look around.'],
      ['Admin panel', 'Assign tests, show an announcement and export the scores saved in this browser.', rail('Admin')],
      ['Host a Live Quiz', 'Share the join code with students so they can answer on their own devices.', rail('Host')], help];
    else if (me.role === 'teacher') s = [
      [hi, 'Practise and play Class 6 quizzes with your class. Here is a quick look around.'],
      ['Host a Live Quiz', 'Pick the questions and share the join code.', rail('Host')],
      ['Pick a chapter', 'Choose a subject, then a chapter, to see its tests.', CHAPTERS],
      ['Leaderboard', 'Open <b>More</b> and choose Leaderboard to see who has the most points this week and overall.', rail('More')], help];
    else if (me.role === 'class') s = [
      [hi, 'The Class role is for playing together on the class screen.'],
      ['Pick a chapter', 'Choose a subject, then a chapter.', CHAPTERS],
      ['Play as a class', 'Use <b>Change role</b> in the sidebar to enter or leave Class. Take turns by team or roll number.', '#game .choices'],
      ['See what to revise', 'My progress shows your class quizzes and the questions the class got wrong.', rail('My progress')], help];
    else s = [
      [hi, 'Practise Class 6 Physics, Chemistry, Biology and Maths. Here is a quick look around.'],
      ['Pick a chapter', 'Choose a subject, then a chapter.', CHAPTERS],
      ['Start a test', 'Choose how many questions you want. Right answers earn points and coins.', '#game .choices'],
      ['See how you are doing', 'My progress has your scores, your mistakes to practise and your badges. The Leaderboard compares progress saved in this browser.', rail('My progress')],
      ['Spend your coins', 'Buy power-ups like 50:50, Hint and Extra time.', rail('Coin') + ',#aaCoins'],
      ['Join a Live Quiz', 'When your teacher hosts a quiz, open this and type the join code.', rail('Join Live')], help];
    if (me.role !== 'class') s.splice(s.length - 1, 0,
      ['Change role', 'Switch between Student, Class and any other roles available to your account.', rail('Change role')]);
    if (matchMedia('(max-width:750px), (hover: none) and (max-width:1100px)').matches) {                                    // phones: the sidebar is behind the menu button
      var side = s.filter(function (x) { return x[2] && x[2].indexOf('#aaBar') === 0 && x !== help; });
      s = s.filter(function (x) { return side.indexOf(x) < 0 && x !== help; });
      s.push(['Open the menu', 'Tap the menu button to find ' + side.map(function (x) { return x[0]; }).join(', ') + ' and Help.', '#aaMobileToggle']);
    }
    return s;
  }

  var CSS = 'body:has(#aaIntro) #aaHello{display:none}#aaIntro{position:fixed;inset:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;overflow:hidden;color:#fff;font:1rem/1.5 Rubik,system-ui,sans-serif}#aaIntro::backdrop{background:transparent}' +
    '#aaIntro *{box-sizing:border-box}#aaIntro .hole{position:absolute;border-radius:16px;box-shadow:0 0 0 200vmax rgba(20,3,16,.76),0 0 0 3px #ffd25c inset;transition:left .3s,top .3s,width .3s,height .3s}#aaIntro .hole.none{box-shadow:0 0 0 200vmax rgba(20,3,16,.76)}' +
    '#aaIntro .card{position:absolute;width:min(360px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:20px;border-radius:18px;background:#3f1336;border:1px solid #805171;box-shadow:0 18px 50px rgba(0,0,0,.45);transition:left .3s,top .3s}' +
    '#aaIntro h2{margin:0 0 6px;font-size:1.3rem;line-height:1.25;color:#fff;text-wrap:balance}#aaIntro p{margin:0;color:#f1dbe7}#aaIntro ul{margin:0 0 8px;padding-left:20px}#aaIntro li{margin:0 0 6px}#aaIntro b{color:#fff}' +
    '#aaIntro .foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:16px}#aaIntro .n{margin-right:auto;font-size:.85rem;color:#e3c6d8;white-space:nowrap}' +
    '#aaIntro button{font:inherit;font-weight:600;min-height:44px;padding:8px 14px;border-radius:11px;border:1px solid transparent;background:transparent;color:#fff;cursor:pointer}#aaIntro button:hover{background:#ffffff1f}#aaIntro .next{background:#ffd25c;color:#320d2d;font-weight:700}#aaIntro .next:hover{background:#ffdd80}#aaIntro button:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '@media(prefers-reduced-motion:reduce){#aaIntro .hole,#aaIntro .card{transition:none}}';

  function open(me) {
    me.name = me.name || 'there';
    var list = steps(me).filter(function (x) { return !x[2] || visible(x[2]).length; }), at = 0, back = document.activeElement;
    var box = document.createElement('dialog'); box.id = 'aaIntro'; box.setAttribute('aria-labelledby', 'aaIntroTitle');
    box.innerHTML = '<style>' + CSS + '</style><div class="hole none"></div><div class="card"><h2 id="aaIntroTitle" tabindex="-1"></h2><div aria-live="polite" class="t"></div><div class="foot"><span class="n"></span><button type="button" class="skip"></button><button type="button" class="next"></button></div></div>';
    document.body.appendChild(box);
    var hole = box.querySelector('.hole'), card = box.querySelector('.card'), skip = box.querySelector('.skip'), next = box.querySelector('.next');
    function place() {
      var els = list[at][2] ? visible(list[at][2]) : [], W = innerWidth, H = innerHeight, w = card.offsetWidth, h = card.offsetHeight, x, y;
      hole.classList.toggle('none', !els.length);
      if (!els.length) { hole.style.cssText = 'left:' + W / 2 + 'px;top:' + H / 2 + 'px;width:0;height:0'; x = (W - w) / 2; y = (H - h) / 2; }
      else {
        var r = { l: 1e9, t: 1e9, r: 0, b: 0 };
        els.forEach(function (e) { var q = e.getBoundingClientRect(); r.l = Math.min(r.l, q.left); r.t = Math.min(r.t, q.top); r.r = Math.max(r.r, q.right); r.b = Math.max(r.b, q.bottom); });
        r = { l: Math.max(4, r.l - 8), t: Math.max(4, r.t - 8), r: Math.min(W - 4, r.r + 8), b: Math.min(H - 4, r.b + 8) };
        hole.style.cssText = 'left:' + r.l + 'px;top:' + r.t + 'px;width:' + (r.r - r.l) + 'px;height:' + (r.b - r.t) + 'px';
        if (r.r - r.l < 260 && r.r + 14 + w < W) { x = r.r + 14; y = r.t; }             // beside a small thing
        else { x = (r.l + r.r - w) / 2; y = r.b + 14 + h < H ? r.b + 14 : r.t - 14 - h > 0 ? r.t - 14 - h : H - h - 12; }
      }
      card.style.left = Math.max(12, Math.min(x, W - w - 12)) + 'px'; card.style.top = Math.max(12, Math.min(y, H - h - 12)) + 'px';
    }
    function show() {
      var s = list[at], last = at === list.length - 1;
      box.querySelector('h2').textContent = s[0]; box.querySelector('.t').innerHTML = s[1].indexOf('<ul>') === 0 ? s[1] : '<p>' + s[1] + '</p>';
      box.querySelector('.n').textContent = at + 1 + ' of ' + list.length;
      skip.textContent = at ? 'Back' : 'Skip'; next.textContent = last ? 'Start' : 'Next';
      var el = s[2] && visible(s[2])[0]; if (el && !el.closest('#aaBar')) el.scrollIntoView({ block: 'center' });
      place(); next.focus();
    }
    next.onclick = function () { if (at < list.length - 1) { at++; show(); } else box.close(); };
    skip.onclick = function () { if (at) { at--; show(); } else box.close(); };
    box.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'ArrowRight') next.click(); if (e.key === 'ArrowLeft' && at) skip.click(); });
    box.addEventListener('close', function () { try { localStorage.setItem(KEY, '1'); } catch (e) {} removeEventListener('resize', place); removeEventListener('scroll', place); box.remove(); scrollTo(0, 0); if (back && back.isConnected) back.focus(); });
    box.showModal();
    addEventListener('resize', place);
    addEventListener('scroll', place, { passive: true });
    show();
  }
  function visible(sel) { return Array.from(document.querySelectorAll(sel)).filter(function (e) {
    return e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  }); }

  // Wait until the home page and its sidebar are ready, and never interrupt a quiz that has already started.
  function ready() {
    var layer = document.getElementById('layer');
    return document.body.classList.contains('lobby') && document.querySelector('#aaBar.aaRail > a')
      && !document.body.classList.contains('aaMobileOpen') && !(layer && layer.childElementCount);
  }
  addEventListener('load', function () {
    fetch('/__api/me').then(function (r) {
      if (!r.ok) return null;
      return r.json();
    }).then(function (me) {
      if (!me) return;
      var tries = 0;
      (function wait() {
        if (ready()) setTimeout(function () { if (ready()) open(me); }, 750);
        else if (tries++ < 20) setTimeout(wait, 125);
      })();
    }).catch(function () {});
  }, { once: true });
})();
