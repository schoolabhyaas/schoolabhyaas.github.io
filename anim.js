/* Abhyaas animations. Each part plays once when it first appears (a new question, chapter list, tab ...), one block after another.
   Nothing here changes the quiz itself. The Admin panel has no animations. */
(function () {
  'use strict';
  var isAdmin = function () { return /(\?|&)p=(\/|%2F)__admin/i.test(location.search); };
  if (!Element.prototype.animate) return;
  var motion = matchMedia('(prefers-reduced-motion: reduce)');
  var FX = {
    drop: [650, [{ transform: 'translateY(-140px)', opacity: 0, easing: 'cubic-bezier(.5,0,.9,.5)' }, { opacity: 1, offset: .25 }, { transform: 'translateY(0)', offset: .5, easing: 'ease-out' }, { transform: 'translateY(-26px)', offset: .67, easing: 'ease-in' }, { transform: 'translateY(0)', offset: .82, easing: 'ease-out' }, { transform: 'translateY(-7px)', offset: .91, easing: 'ease-in' }, { transform: 'translateY(0)', opacity: 1 }]],
    fall: [520, [{ transform: 'translateY(-70px) scale(.94)', opacity: 0, easing: 'ease-in' }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: .55, easing: 'ease-out' }, { transform: 'translateY(-10px)', offset: .76, easing: 'ease-in' }, { transform: 'translateY(0)', opacity: 1 }]],
    zoom: [420, [{ transform: 'scale(.8)', opacity: 0, easing: 'ease-out' }, { transform: 'scale(1.03)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 1 }]],
    pop: [380, [{ transform: 'scale(.3)', opacity: 0, easing: 'ease-out' }, { transform: 'scale(1.1)', opacity: 1, offset: .65 }, { transform: 'scale(1)', opacity: 1 }]],
    up: [420, [{ transform: 'translateY(34px)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' }, { transform: 'translateY(0)', opacity: 1 }]],
    side: [380, [{ transform: 'translateX(-46px)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1.2)' }, { transform: 'translateX(0)', opacity: 1 }]],
    flip: [520, [{ transform: 'perspective(600px) rotateX(-90deg)', opacity: 0, easing: 'ease-out' }, { transform: 'perspective(600px) rotateX(18deg)', opacity: 1, offset: .65 }, { transform: 'perspective(600px) rotateX(0)', opacity: 1 }]],
    spin: [560, [{ transform: 'scale(.2) rotate(-200deg)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' }, { transform: 'scale(1.08) rotate(8deg)', opacity: 1, offset: .75 }, { transform: 'scale(1) rotate(0)', opacity: 1 }]],
    rise: [700, [{ transform: 'translateY(120px) scale(.8)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' }, { transform: 'translateY(-12px) scale(1.03)', opacity: 1, offset: .7 }, { transform: 'translateY(0) scale(1)', opacity: 1 }]],
    jump: [620, [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-22px) scale(1.05)', offset: .3, easing: 'ease-in' }, { transform: 'translateY(0) scale(1)', offset: .58, easing: 'ease-out' }, { transform: 'translateY(-8px)', offset: .78, easing: 'ease-in' }, { transform: 'translateY(0) scale(1)' }]],
    shake: [460, [{ transform: 'translateX(0)' }, { transform: 'translateX(-12px)' }, { transform: 'translateX(11px)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }]]
  };
  var FADE = [220, [{ opacity: 0 }, { opacity: 1 }]];
  var $ = function (s) { return document.querySelector(s); };
  var text = function (s) { var e = $(s); return e ? e.textContent.trim() : ''; };
  var shown = function (e) {
    return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  };

  // What is on the screen now: [group, key, selector, effect, delay before the first block, gap between blocks]
  function scene() {
    var c = document.body.classList, path = location.pathname, list = [];
    var clip = document.querySelector('#aaIntro');
    if (clip?.open) return list;
    var add = function (group, key, selector, fx, start, gap) { list.push([group, key, selector, fx, start || 0, gap || 0]); };
    if ($('.account-card')) {
      add('title', '', '.intro > *', 'fall', 0, 80); add('card', '', '.account-card', 'fall', 120); add('fields', '', '.account-card > *', 'up', 330, 60); add('try', '', '.site-header .try', 'pop', 300);
      return list;
    }
    var game = $('#game');
    if (game) {
      add('rail', '', '#aaBar.aaRail > :is(a,button)', 'side', 0, 26);
      if (c.contains('playing')) {
        var q = text('#game .counter') + text('#game .question h1');
        add('info', '', '#game .gameInfo > :is(.turnInfo,.scoreInfo)', 'up');
        add('question', q, '#game .question', 'zoom');
        if (!$('#game .answered')) add('answers', q, '#game .answer', 'drop', 120, 95);
        if ($('#game .answered')) {
          add('right', q, '#game .answer.right', 'jump'); add('wrong', q, '#game .answer.wrong', 'shake'); add('why', q, '#game .feedback > *', 'up', 120, 80);
          if ($('#game .feedback .good')) add('party', q, '#game .answer.right', 'party');
        }
      } else if (c.contains('lobby')) {
        add('news', '', '#aaTop > *', 'side', 0, 90);
        add('title', '', '#game .mainTitle', 'fall'); add('tabs', '', '#game .subjectTab', 'pop', 100, 60);
        add('chapters', Array.from(document.querySelectorAll('#game .chapterTitle'), function (e) { return e.textContent; }).join('|'), '#game .chapter', 'drop', 180, 90);
        add('choices', '', '#game .choices > *', 'up', 500, 80);
        add('study', text('.aaStudyPage h1'), ':is(.aaStudyPage,[data-study-shell]) :is(h1,h2,details,p)', 'up', 0, 50);
      } else if ($('#game .results')) {
        var score = text('#game .resultTop'), pct = 0;                                  // never use the counting numbers themselves as the key
        document.querySelectorAll('#game .stats b').forEach(function (e) { var v = e.textContent.match(/^(\d+)%$/); if (v) pct = +v[1]; });
        add('title', score, '#game .resultTop > *', 'drop', 0, 90); add('stats', score, '#game .stats > div', 'flip', 250, 110); add('count', score, '#game .stats b', 'count', 250);
        add('actions', score, '#game .resultActions > *', 'pop', 750, 80); add('review', score, '#game .revisionBoard', 'up', 850);
        add('board', text('#aaBoard .aaTabs .on'), '#aaBoard tbody tr', 'side', 200, 70);
        if (pct >= 80) add('party', score, '#game .resultTop', 'bigparty');
      }
      add('popup', text('#layer h2'), '#layer .modal > :is(.modHead,.modBody)', 'up', 0, 45); add('tests', text('#layer h2'), '#layer .testTile', 'pop', 200, 14);
      add('shop', '', '#aaShop .aaBox', 'fall'); add('items', '', '#aaShop .aaItem', 'pop', 200, 35); add('note', '', '#aaModal .aaBox', 'fall');
      return list;
    }
    var app = $('#app');
    if (app) {
      var where = text('.tabs [aria-selected=true]') + '|' + text('#app h1') + (/^Loading/.test(text('#app > .muted')) ? 'wait' : ''), ask = text('#app .q') || text('#app .opts');
      if (path.indexOf('/live') >= 0) {
        where = text('#app h1') + text('#app .code');
        add('code', text('#app .code'), '#app .code', 'drop'); add('title', where, '#app h1', 'fall');
        if (!ask) add('panels', where, '#app .panel', 'up', 80, 90);
        add('players', '*', '#app .chip', 'pop', 0, 60);                            // * = every new name pops in by itself
        add('podium', where, '#app .podium > div', 'rise', 300, 260);
        if ($('#app .podium')) add('party', where, '#app .podium', 'bigparty');
        if ($('#app .big.ok')) add('party', text('#app'), '#app .big.ok', 'party');
        add('verdict', text('#app'), '#app .big', 'jump');
      } else {
        add('tabs', '', '.tabs > button', 'pop', 0, 45); add('title', where, '#app h1', 'fall');
        add('panels', where, '#app > .panel, #app .grid > .panel', 'up', 120, 90); add('stats', where, '#app .stat', 'flip', 100, 90); add('count', where, '#app .stat b', 'count', 100);
        add('badges', where, '#app .badge', 'spin', 80, 80); add('items', where, '#app .shop > .item', 'pop', 120, 40);
        add('popup', '', ':is(#modal,#shop) > .box', 'fall');
      }
      add('question', ask, '#app .q', 'zoom'); add('answers', ask, '#app .opt', 'drop', 120, 95);
      add('board', text('#app tbody'), '#app tbody tr', 'side', 150, 70);
      return list;
    }
    add('card', '', '.center > .card', 'fall'); add('inside', '', '.center > .card > *', 'up', 200, 60);   // profile page
    return list;
  }

  function confetti(from, big) {
    if (motion.matches) return;
    var r = from.getBoundingClientRect(), box = document.createElement('div'), colours = ['#ffd25c', '#da9df5', '#8fe0b4', '#ffab7d', '#ffffff'], n = big ? 90 : 34;
    box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:95';
    for (var i = 0; i < n; i++) {
      var p = document.createElement('i'), x = big ? Math.random() * innerWidth : r.left + r.width / 2, y = big ? -20 : r.top + r.height / 3, a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 190;
      p.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + (6 + Math.random() * 6) + 'px;height:' + (8 + Math.random() * 8) + 'px;border-radius:2px;opacity:0;background:' + colours[i % 5];
      box.appendChild(p);
      var dx = big ? (Math.random() - .5) * 160 : Math.cos(a) * d, dy = big ? innerHeight * (.6 + Math.random() * .5) : Math.sin(a) * d - 60, turn = Math.random() * 900 - 450;
      p.animate(big ? [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .75 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + turn + 'deg)', opacity: 0 }]
        : [{ transform: 'none', opacity: 1, easing: 'cubic-bezier(.1,.8,.3,1)' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + turn / 2 + 'deg)', opacity: 1, offset: .55, easing: 'ease-in' }, { transform: 'translate(' + dx * 1.15 + 'px,' + (dy + 200) + 'px) rotate(' + turn + 'deg)', opacity: 0 }],
        { duration: big ? 1800 + Math.random() * 1200 : 1000 + Math.random() * 350, delay: big ? Math.random() * 500 : 0 });
    }
    box.className = 'aaConfetti';
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, big ? 3800 : 1500);
  }
  function countUp(el, wait) {
    if (motion.matches || el.children.length || el.hasAttribute('data-counting')) return;
    var full = el.textContent, m = full.match(/^(\D*)(\d+)(.*)$/);
    if (!m || +m[2] < 2 || +m[2] > 99999) return;
    var begin = performance.now() + wait;
    var clear = function () { el.removeAttribute('data-counting'); };
    setTimeout(clear, wait + 850);
    requestAnimationFrame(function step(now) {
      if (!el.isConnected || motion.matches || el.textContent !== full) { clear(); return; }
      var k = Math.max(0, Math.min(1, (now - begin) / 700));
      if (k >= 1) { clear(); return; }
      el.setAttribute('data-counting', m[1] + Math.round(+m[2] * (1 - Math.pow(1 - k, 3))) + m[3]);
      requestAnimationFrame(step);
    });
  }

  var state = {}, seen = new WeakSet();
  function play() {
    if (!document.body || isAdmin()) return;
    var now = performance.now(), live = {}, calm = motion.matches;
    scene().forEach(function (g) {
      var items = Array.from(document.querySelectorAll(g[2])).filter(shown); if (!items.length) return;
      var id = g[0], s = state[id]; live[id] = 1;
      if (!s || (g[1] !== '*' && s.key !== g[1])) s = state[id] = { key: g[1], at: now, names: {}, fresh: true }; else s.fresh = false;
      if (g[3] === 'party' || g[3] === 'bigparty') { if (s.fresh) confetti(items[0], g[3] === 'bigparty'); return; }
      if (g[3] === 'count') { if (s.fresh) items.forEach(function (el, i) { countUp(el, g[4] + i * 110); }); return; }
      var fx = calm ? FADE : FX[g[3]], n = 0;
      items.forEach(function (el, i) {
        var wait = calm ? 0 : g[4] + Math.min(i, 16) * g[5], past = now - s.at;
        if (g[1] === '*') { var name = el.firstChild ? el.firstChild.textContent : ''; if (s.names[name]) return; s.names[name] = 1; wait = n++ * g[5]; past = 0; }
        else if (seen.has(el) && !s.fresh) return;
        seen.add(el);
        if (past >= wait + fx[0]) return;                                          // redrawn after its animation finished: leave it still
        el.animate(fx[1], { duration: fx[0], delay: wait, fill: 'backwards' }).currentTime = past;
      });
    });
    for (var id in state) if (!live[id]) delete state[id];                         // gone from the screen: animate again next time
  }
  var queued = false;
  var watcher = new MutationObserver(function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; play(); });
  });
  watcher.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-selected'] });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', play); else play();
})();
