/* Abhyaas: connects the pages on GitHub Pages to the Supabase API (sign-in, scores, admin). */
(function () {
  if (window.AA) return;
  var API = 'https://btvnhucnmezexzcwawri.supabase.co/functions/v1/api';
  var RPC = 'https://btvnhucnmezexzcwawri.supabase.co/rest/v1/rpc/live_get', PUBKEY = 'sb_publishable_RdI-L0quKgux44WRjCLLog_T5VE0i_C';
  var me = document.currentScript, BASE = new URL('.', me.src).pathname;          // site folder, e.g. "/" on schoolabhyaas.github.io
  var MODE = me.getAttribute('data-mode') || 'page';                               // quiz | me | app
  var KEY = 'aa.token';
  function token() { try { var t = localStorage.getItem(KEY) || ''; var exp = +t.split('.')[1]; if (t && exp && exp < Date.now()) { localStorage.removeItem(KEY); return ''; } return t; } catch (e) { return ''; } }
  function setToken(t) { try { if (!t || t === 'clear') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch (e) {} }
  // where a site path like "/", "/me/" or "/__admin?x=1" lives on GitHub Pages
  function url(p) {
    p = String(p || '/');
    if (p.indexOf('/__') === 0) return BASE + 'app.html?p=' + encodeURIComponent(p);
    if (p.charAt(0) === '/') return BASE + p.slice(1);
    return p;
  }
  function go(p) { if (p === '/__logout') { setToken(''); p = '/__login'; } location.href = url(p); }
  var SOUND_KEY = 'quizvolt6.v1.sound';
  var soundEnabled = true, soundContext;
  try { soundEnabled = localStorage.getItem(SOUND_KEY) !== 'false'; } catch (e) {}
  window.addEventListener('storage', function (event) {
    if (event.key === SOUND_KEY || event.key === null) soundEnabled = event.newValue !== 'false';
  });

  var soundPatterns = {
    click:      { pitches: [720], length: .045, spacing: 0, volume: .03 },
    correct:    { pitches: [698.46, 1046.50], length: .15, spacing: .06, volume: .066 },
    wrong:      { pitches: [349.23, 261.63], length: .18, spacing: .084, volume: .063 },
    skip:       { pitches: [523.25, 392], length: .06, spacing: .048, volume: .044 },
    timeout:    { pitches: [440, 440], length: .085, spacing: .13, volume: .064 },
    start:      { pitches: [392, 523.25, 659.25], length: .12, spacing: .082, volume: .058 },
    complete:   { pitches: [587.33, 739.99, 880, 1174.66], length: .22, spacing: .1, volume: .071 },
    'sound-on':  { pitches: [523.25, 659.25, 783.99], length: .24, spacing: .085, volume: .085 },
    'sound-off': { pitches: [783.99, 659.25, 523.25], length: .24, spacing: .085, volume: .085, reverseLast: true }
  };
  function playSound(category) {
    var pattern = soundPatterns[category];
    if (!soundEnabled || !pattern || document.hidden) return;
    try {
      if (!soundContext) {
        var Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        soundContext = new Audio();
      }
      if (soundContext.state === 'suspended') {
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
        var resume = soundContext.resume();
        if (resume) resume.catch(function () {});
      }

      var start = soundContext.currentTime;
      var attack = Math.min(.012, pattern.length / 5);
      var release = pattern.length - Math.min(.02, pattern.length / 8);
      pattern.pitches.forEach(function (pitch, index) {
        var time = start + pattern.spacing * index;
        var backwards = pattern.reverseLast && index === pattern.pitches.length - 1;
        var oscillator = soundContext.createOscillator();
        var gain = soundContext.createGain();
        oscillator.frequency.value = pitch;
        if (backwards) {
          var phase = 2 * Math.PI * pitch * pattern.length;
          var real = new Float32Array([0, Math.sin(phase)]);
          var imag = new Float32Array([0, -Math.cos(phase)]);
          oscillator.setPeriodicWave(soundContext.createPeriodicWave(real, imag, { disableNormalization: true }));
        }
        oscillator.connect(gain);
        gain.connect(soundContext.destination);
        gain.gain.setValueAtTime(.0001, time);
        if (backwards) gain.gain.setValueAtTime(.0001, time + pattern.length - release);
        gain.gain.exponentialRampToValueAtTime(pattern.volume, time + (backwards ? pattern.length - attack : attack));
        gain.gain.exponentialRampToValueAtTime(.0001, time + (backwards ? pattern.length : release));
        oscillator.start(time);
        oscillator.stop(time + pattern.length);
      });
    } catch (e) {}
  }
  function toggleSound() {
    if (soundEnabled) playSound('sound-off');
    soundEnabled = !soundEnabled;
    try { localStorage.setItem(SOUND_KEY, JSON.stringify(soundEnabled)); } catch (e) {}
    if (soundEnabled) playSound('sound-on');
    return soundEnabled;
  }
  document.addEventListener('click', function (event) {
    if (!event.isTrusted || event.button || !event.target.closest) return;
    var control = event.target.closest('button, a[href], summary, input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"]');
    if (!control || control.matches(':disabled, [aria-disabled="true"], [data-sound-handled]')) return;
    playSound('click');
  }, true);
  document.addEventListener('change', function (event) {
    if (event.isTrusted && event.target.tagName === 'SELECT') playSound('click');
  }, true);

  window.AA = { API: API, BASE: BASE, url: url, go: go, token: token, playSound: playSound, toggleSound: toggleSound,
    // Live Quiz: read a game's public screen straight from the database (free, no server call)
    livePub: function (code) { return realFetch(RPC, { method: 'POST', headers: { apikey: PUBKEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) }).then(function (r) { return r.ok ? r.json() : null; }); } };
  // Back/forward can show an old copy of a page (e.g. the sign-in form with its button still disabled). Always load it fresh.
  window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });

  // Every fetch('/__api/...') etc. goes to Supabase with the sign-in token; other "/x" paths are made relative to the site folder.
  var realFetch = window.fetch.bind(window);
  window.fetch = function (u, o) {
    if (typeof u === 'string' && u.charAt(0) === '/' && u.charAt(1) !== '/') {
      if (u.indexOf('/__') === 0) {
        o = Object.assign({}, o || {});
        var h = new Headers(o.headers || {}), t = token();
        if (t) h.set('x-aa-token', t);
        o.headers = h; delete o.credentials; delete o.keepalive; o.mode = 'cors';
        return realFetch(API + u, o).then(function (r) {
          var nt = r.headers.get('x-aa-token'); if (nt) setToken(nt);
          if (r.status === 401 && MODE !== 'app') go('/__login?next=' + encodeURIComponent(here()));
          return r;
        });
      }
      u = BASE + u.slice(1);
    }
    return realFetch(u, o);
  };
  function here() { var p = location.pathname; if (p.indexOf(BASE) === 0) p = '/' + p.slice(BASE.length); return p + location.search + location.hash; }

  // Links to "/..." pages and downloads
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.button) return;
    var href = a.getAttribute('href'); if (!href || href.charAt(0) !== '/' || href.charAt(1) === '/') return;
    e.preventDefault();
    if (/^\/__admin\/(scores\.csv|backup\.json)/.test(href)) return download(href);
    if (e.metaKey || e.ctrlKey || a.target === '_blank') { window.open(url(href), '_blank'); return; }
    go(href);
  }, true);
  function download(href) {
    fetch(href).then(function (r) {
      var cd = r.headers.get('content-disposition') || '', m = cd.match(/filename="?([^";]+)/);
      return r.blob().then(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = m ? m[1] : 'download'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); });
    }).catch(function () { alert('Download failed. Please try again.'); });
  }

  var avatarColors = { plum: '#70436f', blue: '#285287', teal: '#176763', orange: '#944721' };

  function profileKey(account) { return 'aa.profile.' + account.id; }
  function readProfile(account) {
    try { return JSON.parse(localStorage.getItem(profileKey(account))) || {}; }
    catch (e) { return {}; }
  }
  function loadProfileAccount() {
    return fetch('/__api/me').then(function (r) { return r.ok ? r.json() : null; });
  }
  function addProfileEditor() {
    var back = document.querySelector('[data-aa-account-back],a.go[href="/"]');
    if (!back) return;
    loadProfileAccount().then(function (account) {
      if (!account || !back.isConnected) return;
      var saved = readProfile(account);
      var form = document.createElement('form');
      form.innerHTML = '<h2>Profile appearance</h2><p class="sub">Your nickname and avatar are saved in this browser.</p>' +
        '<label for="aaNickname">Nickname</label><input id="aaNickname" maxlength="30" autocomplete="off">' +
        '<label for="aaAvatarColor">Avatar style</label><select id="aaAvatarColor">' +
        '<option value="">Outline icon</option><option value="plum">Plum initials</option><option value="blue">Blue initials</option>' +
        '<option value="teal">Teal initials</option><option value="orange">Orange initials</option></select>' +
        '<button type="submit">Save profile</button><p role="status"></p>';
      var nickname = form.querySelector('input'), color = form.querySelector('select');
      var status = form.querySelector('[role="status"]');
      nickname.placeholder = account.name;
      nickname.value = saved.nickname || '';
      color.value = saved.color || '';
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        try {
          localStorage.setItem(profileKey(account), JSON.stringify({ nickname: nickname.value.trim(), color: color.value }));
          status.textContent = 'Profile saved.';
        } catch (e) { status.textContent = 'This browser could not save your profile.'; }
      });
      back.before(form);
    }).catch(function () {});
  }

  function backToPrevious() {
    try {
      var source = new URL(document.referrer);
      if (source.origin === location.origin && source.pathname.indexOf(BASE) === 0 && history.length > 1) {
        history.back();
        return;
      }
    } catch (e) {}
    go('/');
  }

  function showBackArrow(control) {
    control.setAttribute('data-aa-back', '');
    control.setAttribute('aria-label', 'Back');
    control.title = 'Back';
    control.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 5-7 7 7 7M5 12h14"/></svg>';
  }

  function handlePageBack(event) {
    event.preventDefault();
    if (history.state && history.state.aaProgressTab) history.back();
    else backToPrevious();
  }

  function siteIconUrl() { return BASE + 'favicon.svg?v=stacked-cards'; }

  function setSiteIcon() {
    document.head.querySelectorAll('link[rel="icon"]').forEach(function (icon) { icon.remove(); });
    var icon = document.createElement('link');
    icon.rel = 'icon';
    icon.type = 'image/svg+xml';
    icon.href = siteIconUrl();
    document.head.appendChild(icon);
  }

  function updateQuizHeader() {
    var root = document.getElementById('game');
    if (!root) return;
    var mark = root.querySelector('header .brand svg');
    if (mark && !mark.hasAttribute('data-aice-mark')) {
      mark.setAttribute('data-aice-mark', '');
      mark.setAttribute('viewBox', '0 0 32 32');
      var image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      image.setAttribute('href', siteIconUrl());
      image.setAttribute('width', '32');
      image.setAttribute('height', '32');
      mark.replaceChildren(image);
    }
    root.querySelectorAll('main.page .split > button[data-do="home"], .resultActions > button[data-do="home"]').forEach(function (control) {
      if (!control.hasAttribute('data-aa-back')) showBackArrow(control);
    });
  }

  function installTextInterface() {
    setSiteIcon();
    var style = document.createElement('style');
    style.dataset.aaInterface = '';
    style.textContent = [
      'header .tools .tool:not([hidden]){width:auto;padding-inline:9px;white-space:nowrap}',
      'header .tools{flex-wrap:wrap}',
      '.aaStudyPage{display:none} body.lobby .aaStudyPage{display:block;padding:24px 16px} html.aaStudy body.lobby #game > :is(.lobbyBody,#aaTop){display:none}',
      '[data-aa-back]{display:inline-grid;place-items:center;box-sizing:border-box;width:34px;height:34px;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;cursor:pointer;text-decoration:none}',
      '[data-aa-back]:hover{background:#8883}',
      '[data-aa-back] svg{width:21px;height:21px;pointer-events:none}',
      'header:has(>[data-aa-back]){justify-content:flex-start}',
      '#aaHello[hidden]{display:none!important}'
    ].join('\n');
    document.head.appendChild(style);
    var protectedText = '.question h1,.answerText,.reviewQ h3,.revisionItem,.aaQq,#aaQ .aaQo,textarea,script,style,svg,[contenteditable]';
    var decorations = /(?:[\u{1F300}-\u{1FAFF}\u{2705}\u{274C}\u{26A0}\u{26A1}\u{2600}\u{2B50}\u{23F3}\u{23F1}]\uFE0F?)[ \t]*/gu;
    var labelSelectors = 'button.tool, a.tool';
    var textControls = { full: 'Full screen' };
    function cleanText(node) {
      var parent = node.parentElement;
      if (!parent || parent.closest(protectedText)) return;
      var text = node.nodeValue.replace(decorations, '');
      if (text !== node.nodeValue) node.nodeValue = text;
    }
    function addTextLabels(root) {
      var nodes = root.matches(labelSelectors) ? [root] : root.querySelectorAll(labelSelectors);
      Array.prototype.forEach.call(nodes, function (element) {
        if (element.textContent.trim() || element.querySelector('svg')) return;
        var label = textControls[element.id] || element.getAttribute('aria-label') || element.title;
        if (label) element.appendChild(document.createTextNode(label));
      });
    }
    function clean(root) {
      if (root.nodeType === 3) { cleanText(root); return; }
      if (root.nodeType !== 1 || root.closest(protectedText)) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) cleanText(walker.currentNode);
      addTextLabels(root);
    }
    if (!document.body) return;
    clean(document.body);
    var game = document.getElementById('game');
    if (MODE === 'quiz' && game) {
      updateQuizHeader();
      new MutationObserver(updateQuizHeader).observe(game, { childList: true });
    }
    new MutationObserver(function (records) {
      records.forEach(function (record) {
        if (record.type === 'characterData') clean(record.target);
        else record.addedNodes.forEach(clean);
        var el = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (el && el.matches(labelSelectors)) addTextLabels(el);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    if (MODE === 'me' || MODE === 'live') {
      var header = document.querySelector('header');
      if (header && !document.querySelector('[data-aa-back]')) {
        var button = document.createElement('button');
        button.type = 'button';
        showBackArrow(button);
        button.addEventListener('click', handlePageBack);
        header.insertBefore(button, header.firstChild);
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installTextInterface);
  else installTextInterface();

  // ---- app.html: shows the pages made by the API (sign-in, account, admin, report card) ----
  function render(html, path) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    document.title = doc.title || 'Abhyaas';
    document.head.querySelectorAll('style:not([data-aa-interface]),link[rel="icon"]').forEach(function (n) { n.remove(); });
    doc.head.querySelectorAll('style').forEach(function (n) { document.head.appendChild(document.importNode(n, true)); });
    setSiteIcon();
    document.body.innerHTML = doc.body.innerHTML;
    document.body.className = doc.body.className;
    document.body.querySelectorAll('script').forEach(function (old) { var s = document.createElement('script'); s.textContent = old.textContent; old.replaceWith(s); });
    var af = document.querySelector('[autofocus]'); if (af) af.focus();
    if (path === '/__account') {
      var back = document.querySelector('a.go[href="/"]');
      if (back) {
        var arrow = document.createElement('button');
        arrow.type = 'button';
        arrow.dataset.aaAccountBack = '';
        showBackArrow(arrow);
        arrow.addEventListener('click', handlePageBack);
        back.replaceWith(arrow);
        var home = document.querySelector('.links a[href="/"]');
        if (home) home.remove();
      }
      addProfileEditor();
    }
    if (path) history.replaceState(null, '', BASE + 'app.html?p=' + encodeURIComponent(path) + (location.hash || ''));
    if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); } else window.scrollTo(0, 0);
  }
  function answer(r, path) {
    var to = r.headers.get('x-aa-redirect');
    if (to) {
      if (path === '/__login' && r.headers.get('x-aa-token')) {
        try { sessionStorage.setItem('aa.justSignedIn', String(Date.now())); } catch (e) {}
      }
      go(to);
      return;
    }
    return r.text().then(function (t) { render(t, path); });
  }
  function loadApp() {
    var p = new URLSearchParams(location.search).get('p') || '/__hub';
    if (p.indexOf('/__') !== 0) p = '/__hub';
    if (p === '/__logout') { setToken(''); p = '/__login'; }
    if (p.indexOf('/__login') === 0 && token()) {   // already signed in (e.g. came back with the Back button): go straight on
      var nx = new URLSearchParams(p.split('?')[1] || '').get('next') || '/';
      go(nx.charAt(0) === '/' && nx.indexOf('/__login') !== 0 ? nx : '/'); return;
    }
    fetch(p).then(function (r) { return answer(r, p); }).catch(function () { document.body.innerHTML = '<p style="font:16px system-ui;padding:30px;color:#fff">Could not reach the server. Check the internet and refresh.</p>'; });
  }
  if (MODE === 'app') {
    document.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      var f = e.target, action = f.getAttribute('action') || '';
      if (action.charAt(0) !== '/') return;
      e.preventDefault();
      if ((f.method || 'get').toLowerCase() === 'get') { go(action + '?' + new URLSearchParams(new FormData(f)).toString()); return; }
      var b = f.querySelectorAll('button[type=submit],button:not([type])'); b.forEach(function (x) { x.disabled = true; });
      fetch(action, { method: 'POST', body: new FormData(f) }).then(function (r) { return answer(r, action); })
        .catch(function () { b.forEach(function (x) { x.disabled = false; }); alert('Could not reach the server. Please try again.'); });
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadApp); else loadApp();
    return;
  }

  if (MODE === 'live') return;   // the Live Quiz page lets guests in; it checks sign-in itself

  var studyPages = { 'saved-questions': 'Saved Questions', help: 'Help' };
  function readSavedQuestions(key) {
    try { return JSON.parse(localStorage.getItem(key)) || {}; }
    catch (e) { return {}; }
  }
  function writeSavedQuestions(key, questions) {
    try { localStorage.setItem(key, JSON.stringify(questions)); return true; }
    catch (e) { return false; }
  }
  function connectStudyPage() {
    var root = document.getElementById('game');
    if (!root) return;
    var view = new URLSearchParams(location.search).get('view');
    var shell = document.querySelector('[data-study-shell]');
    var valid = Object.prototype.hasOwnProperty.call(studyPages, view);
    if (shell && !valid) view = 'saved-questions';
    var page = shell || (valid ? document.createElement('main') : null);
    var content, status;
    if (page) {
      if (shell) {
        var section = shell.querySelector('[data-study-view="' + view + '"]');
        content = section.querySelector('[data-study-content]');
        status = section.querySelector('[data-study-status]');
      } else {
        document.title = studyPages[view] + ' · Abhyaas';
        page.className = 'aaStudyPage';
        page.innerHTML = '<article><button type="button" data-aa-back></button><h1></h1><div></div></article>';
        page.querySelector('h1').textContent = studyPages[view];
        root.after(page);
        document.documentElement.classList.add('aaStudy');
        content = page.querySelector('article > div');
        if (view === 'help') content.textContent = 'Choose a subject and chapter to start. After answering, select Save question to keep it for revision.';
      }
      var back = page.querySelector('[data-aa-back]');
      showBackArrow(back);
      back.addEventListener('click', handlePageBack);
      if (view === 'saved-questions' && !shell) content.textContent = 'Start a quiz, answer a question, then select Save question beside the answer explanation.';
      if (view !== 'saved-questions') return;
    }

    loadProfileAccount().then(function (account) {
      if (!account) throw Error('Account unavailable');
      var key = 'aa.savedQuestions.' + account.id;
      if (page && view === 'saved-questions') {
        var area = content;
        var updatedIds = new Set(["1:97","1:104","1:107","2:68","2:122","2:140","3:18","7:92","8:68","11:93","11:94","13:10","13:81","0:1","2:44","2:59","2:60","10:89","11:89","12:76","14:89","12:47","12:49","12:51","12:53","12:55","14:48","14:49"]);
        var retiredIds = new Set(["1:97","1:104","1:107","2:68","2:122","2:140","3:18","7:92","8:68","11:93","11:94","13:10","13:81"]);
        function paintSaved() {
          var questions = readSavedQuestions(key), ids = Object.keys(questions).reverse();
          area.replaceChildren();
          if (!ids.length) area.textContent = 'You haven’t saved any questions yet. Answer a question in a quiz, then select Save question to keep it for revision.';
          ids.forEach(function (id) {
            var row = questions[id], entry = document.createElement('details');
            var prompt = document.createElement('summary'), answer = document.createElement('p');
            var remove = document.createElement('button');
            if (!row.bankVersion && updatedIds.has(id)) {
              if (retiredIds.has(id)) {
                row = { prompt: 'Retired question', answer: 'This question has been replaced.' };
              } else {
                var revision = {"0:1":{"prompt":"Which ancient region is traditionally linked to the name magnetite?","explanation":"One traditional explanation links the name to Magnesia in Asia Minor."},"2:44":{"prompt":"What usually signals that a digital clinical thermometer has finished measuring?","explanation":"Many digital thermometers beep when the reading is ready."},"2:59":{"prompt":"Which of these is a unit of energy rather than temperature?","explanation":"K, °F and °C are temperature units. The joule measures energy."},"2:60":{"prompt":"Which of these temperature scales was introduced first?","explanation":"Fahrenheit dates to 1724, Celsius to 1742 and Kelvin to 1848."},"10:89":{"prompt":"In which Indian state is the Muppandal Wind Farm?","explanation":"Muppandal Wind Farm is in Tamil Nadu, India."},"11:89":{"prompt":"What compound forms when iron reacts with sulphur?","explanation":"The combined substance has properties different from those of the original elements."},"12:76":{"prompt":"Each cotton bale weighs 200 kg. How much do three bales weigh?","explanation":"Three equal bales weigh 3 × 200 = 600 kg."},"14:89":{"prompt":"In nutrition, what does PEM stand for?","explanation":"PEM refers to inadequate protein and energy intake."},"12:47":{"prompt":"Which product is most closely associated with jute plants?","explanation":"Jute provides strong fibres for rough packaging."},"12:49":{"prompt":"Which product is most closely associated with flax seeds?","explanation":"Oil pressed from flax seeds is called linseed oil."},"12:51":{"prompt":"Which product is most closely associated with Kashmiri goats?","explanation":"Fine insulating underfur is used to make pashmina."},"12:53":{"prompt":"Which product is most closely associated with ginned cotton?","explanation":"Clean cotton holds water and can be used for padding."},"12:55":{"prompt":"Which product is most closely associated with silkworms?","explanation":"Silkworm larvae secrete the fibre used to make silk."},"14:48":{"prompt":"Which vitamin is also known as calciferol?","explanation":"Calciferol is another name for vitamin D."},"14:49":{"prompt":"Which is another name for vitamin D?","explanation":"Calciferol is another name for vitamin D."}};
                row = Object.assign({}, row, revision[id]);
              }
            }
            prompt.textContent = row.prompt;
            answer.textContent = 'Answer: ' + row.answer + (row.explanation ? ' — ' + row.explanation : '');
            remove.type = 'button';
            remove.dataset.removeSaved = '';
            remove.textContent = 'Remove';
            remove.addEventListener('click', function () {
              var latest = readSavedQuestions(key);
              delete latest[id];
              if (writeSavedQuestions(key, latest)) paintSaved();
              else remove.textContent = 'Could not remove. Try again';
            });
            entry.append(prompt, answer, remove);
            area.appendChild(entry);
          });
        }
        paintSaved();
        return;
      }
      var bankRequest;
      function offerSave() {
        var power = window.QuizVoltPower, info = power && power.info();
        var feedback = root.querySelector('.arena.answered .feedback');
        if (!info || !info.feedback || !feedback || feedback.querySelector('.aaSaveQuestion')) return;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'aaSaveQuestion';
        button.textContent = 'Save question';
        (feedback.querySelector('.explain') || feedback).appendChild(button);
        button.addEventListener('click', function () {
          button.disabled = true;
          if (!bankRequest) bankRequest = fetch(url('/bank.json?v=2')).then(function (r) {
            if (!r.ok) throw Error('Question bank unavailable');
            return r.json();
          }).catch(function (error) { bankRequest = null; throw error; });
          bankRequest.then(function (bank) {
            var chapter = bank.chapters[info.ch];
            var index = chapter.v[info.n % chapter.v.length][info.i];
            var row = chapter.q[index], id = info.ch + ':' + index;
            var questions = readSavedQuestions(key);
            var previous = questions[id];
            questions[id] = { bankVersion: 2, prompt: row[1], answer: row[2][0], explanation: row[3] };
            if (!writeSavedQuestions(key, questions)) {
              if (previous) questions[id] = previous;
              else delete questions[id];
              throw Error('Browser could not save');
            }
            button.textContent = 'Question saved';
          }).catch(function () { button.textContent = 'Could not save. Try again'; button.disabled = false; });
        });
      }
      new MutationObserver(offerSave).observe(root, { childList: true });
      offerSave();
    }).catch(function () {
      if (status) status.textContent = 'Could not load your saved list. Refresh to try again.';
    });
  }

  function addShortcutPanels(bar) {
    var active = null;
    function closePanel(restoreFocus) {
      if (!active) return;
      active.panel.hidden = true;
      active.button.setAttribute('aria-expanded', 'false');
      if (restoreFocus) active.button.focus();
      active = null;
    }
    function addPanel(id, label, glyph, html) {
      var button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', id);
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + glyph + '</svg><span class="aaRailLabel">' + label + '</span>';
      var panel = document.createElement('section');
      panel.id = id;
      panel.className = 'aaRailPanel';
      panel.setAttribute('aria-label', label);
      panel.innerHTML = html;
      panel.hidden = true;
      var profile = bar.querySelector('.aaRailProfile');
      bar.insertBefore(button, profile);
      bar.insertBefore(panel, profile);
      button.addEventListener('click', function () {
        if (active && active.button === button) { closePanel(false); return; }
        closePanel(false);
        active = { button: button, panel: panel };
        panel.style.top = (button.offsetTop + button.offsetHeight / 2) + 'px';
        panel.hidden = false;
        panel.style.top = Math.max(panel.offsetHeight / 2 + 6, Math.min(
          button.offsetTop + button.offsetHeight / 2, bar.clientHeight - panel.offsetHeight / 2 - 6
        )) + 'px';
        button.setAttribute('aria-expanded', 'true');
        var first = panel.querySelector('button');
        if (first) first.focus();
      });
      return panel;
    }
    // Suggestion, History, Dark/Light and Sound sit straight in the sidebar (no "More" menu).
    var onStudy = !!document.querySelector('[data-study-shell]');
    [
      ['suggestion', 'Suggestion', '<path d="M4 5h16v11H9l-5 4zM8 9h8m-8 4h5"/>'],
      ['history', 'History', '<path d="M4 12a8 8 0 1 1 2 5M4 7v5h5m3-4v5l3 2"/>'],
      ['theme', 'Dark/Light', '<path d="M20 15a8 8 0 0 1-11-11 8 8 0 1 0 11 11z"/>'],
      ['sound', 'Sound', '<path d="M4 10h4l5-4v12l-5-4H4zm12-1a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10"/>']
    ].forEach(function (item) {
      var action = item[0], isSuggestion = action === 'suggestion';
      if (onStudy && !isSuggestion) return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'aaRailDirect';
      button.setAttribute('aria-label', item[1]);
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + item[2] + '</svg><span class="aaRailLabel">' + item[1] + '</span>';
      bar.insertBefore(button, bar.querySelector('.aaRailProfile'));
      if (!isSuggestion) {
        button.dataset.do = action;
        if (action === 'sound') button.dataset.soundHandled = '';
        return;
      }
      button.addEventListener('click', function () {
        closePanel(false);
        var original = document.getElementById('aaSuggest');
        if (original) original.click();
        var modal = document.getElementById('aaModal');
        if (!modal || modal.hidden) return;
        modal.classList.add('aaSuggestion');
        document.getElementById('aaMT').textContent = 'Suggestion';
        document.getElementById('aaMQ').textContent = 'Send feedback about Abhyaas.';
        document.getElementById('aaNote').removeAttribute('placeholder');
      });
    });
    [
      ['saved-questions', '<path d="M6 4h12v16l-6-4-6 4z"/>'],
      ['help', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2l-1 1c-.4.4-.5.7-.5 1.5m0 2.5h.01"/>']
    ].forEach(function (item) {
      var link = document.createElement('a');
      link.setAttribute('href', '/study.html?view=' + item[0]);
      link.setAttribute('aria-label', studyPages[item[0]]);
      if (new URLSearchParams(location.search).get('view') === item[0]) link.setAttribute('aria-current', 'page');
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + item[1] + '</svg><span class="aaRailLabel">' + studyPages[item[0]] + '</span>';
      bar.insertBefore(link, bar.querySelector('.aaRailProfile'));
    });
    var board = document.createElement('a');
    board.href = url('/me/#board');
    board.setAttribute('aria-label', 'Leaderboard');
    board.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8"/></svg><span class="aaRailLabel">Leaderboard</span>';
    bar.insertBefore(board, bar.querySelector('.aaRailProfile'));
    var home = document.createElement('a');
    home.setAttribute('href', '/');
    home.setAttribute('aria-label', 'Home');
    home.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/></svg><span class="aaRailLabel">Home</span>';
    if (!new URLSearchParams(location.search).has('view')) home.setAttribute('aria-current', 'page');
    bar.insertBefore(home, bar.firstChild);
    orderRail(bar);
    document.addEventListener('click', function (event) {
      if (active && !active.panel.contains(event.target) && !active.button.contains(event.target)) closePanel(false);
    });
    document.addEventListener('keydown', function (event) {
      if (active && event.key === 'Escape') { event.preventDefault(); closePanel(true); }
    });
  }

  function addShortcutFeedback(bar) {
    var game = document.getElementById('game');
    if (!game || !bar.querySelector('[data-do="sound"]')) return;
    var feedback = document.createElement('span');
    feedback.className = 'aaRailFeedback';
    feedback.setAttribute('role', 'status');
    bar.appendChild(feedback);
    var timer;
    game.addEventListener('aice:setting-change', function (event) {
      var button = bar.querySelector('[data-do="' + event.detail.action + '"]');
      if (!button) return;
      feedback.style.top = (button.offsetTop + button.offsetHeight / 2) + 'px';
      var isTheme = event.detail.action === 'theme';
      var labels = isTheme ? ['Light', 'Dark'] : ['Off', 'On'];
      feedback.textContent = event.detail.enabled ? labels[1] : labels[0];
      feedback.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(function () { feedback.classList.remove('show'); }, 1100);
    });
  }

  // Sidebar order: study things first, then playing, then admin/help/more; the profile stays at the bottom.
  function orderRail(bar) {
    var profile = bar.querySelector('.aaRailProfile');
    var groups = [['Home', 'My progress', 'Leaderboard', 'Saved Questions'], ['Join Live Quiz', 'Host Live Quiz', 'Coins'], ['Admin', 'Suggestion', 'History', 'Dark/Light', 'Sound', 'Help']];
    var items = [].slice.call(bar.children).filter(function (el) { return /^(A|BUTTON)$/.test(el.tagName) && el !== profile && el.getAttribute('aria-label'); });
    function find(name) { return items.filter(function (el) { var l = el.getAttribute('aria-label'); return l === name || l.indexOf(name) >= 0 || (name === 'Coins' && el.id === 'aaCoins'); })[0]; }
    groups.forEach(function (names, g) {
      var placed = 0;
      names.forEach(function (name) {
        var el = find(name); if (!el) return;
        if (!placed && g) { var sep = document.createElement('span'); sep.className = 'aaRailSep'; sep.setAttribute('aria-hidden', 'true'); bar.insertBefore(sep, profile); }
        bar.insertBefore(el, profile);
        var panel = el.getAttribute('aria-controls') && document.getElementById(el.getAttribute('aria-controls'));
        if (panel) bar.insertBefore(panel, profile);
        placed++;
      });
    });
  }

  function tidyQuizDialogs() {
    var modal = document.getElementById('aaModal');
    if (modal) new MutationObserver(function () {
      if (modal.hidden) modal.classList.remove('aaSuggestion');
    }).observe(modal, { attributes: true, attributeFilter: ['hidden'] });

    var body = document.getElementById('aaShopBody');
    if (!body) return;
    function tidyTools() {
      var title = document.getElementById('aaShopT');
      var next = /break/i.test(title.textContent) ? 'Practice tools break' : 'Practice tools';
      if (title.textContent !== next) title.textContent = next;
      body.querySelectorAll('[data-aaspin]').forEach(function (button) { button.remove(); });
      body.querySelectorAll('span').forEach(function (span) {
        var text = span.textContent.trim();
        if (/Spun today$/.test(text)) span.remove();
        else if (text === 'Spend coins on power-ups. Your points never go down.') span.textContent = 'Use coins earned from quizzes to unlock practice tools.';
      });
      body.querySelectorAll('[data-aabuy]').forEach(function (button) {
        if (button.textContent === 'Buy') button.textContent = 'Unlock';
      });
    }
    new MutationObserver(tidyTools).observe(body, { childList: true, subtree: true });
  }

  function styleQuizShortcuts(bar) {
    if (!bar) return;
    var items = [
      ['a[href="/__account"]', '<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>'],
      ['a[href="/me/"]', '<path d="M4 19h16M7 15v-4m5 4V5m5 10V8"/>'],
      ['#aaCoins', '<circle cx="12" cy="12" r="8"/><path d="M12 8v8"/>'],
      ['a[href^="/live.html"]', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m10 9 5 3-5 3z"/>'],
      ['a[href="/__admin"]', '<path d="M12 3 4 6v5c0 5 5 8 8 10 3-2 8-5 8-10V6z"/><path d="m8 12 3 3 5-6"/>']
    ];
    items.forEach(function (item) {
      var control = bar.querySelector(item[0]);
      if (!control) return;
      var isCoins = control.id === 'aaCoins';
      var label = document.createElement('span');
      label.className = 'aaRailLabel';
      var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = item[1];
      function renderLabel() {
        var text = control.textContent.trim().replace(/^[^\p{L}\p{N}]+/u, '');
        if (isCoins) text = 'Coins: ' + text.replace('✖️2 on', 'Double points on');
        label.textContent = text;
        control.removeAttribute('title');
        control.setAttribute('aria-label', text);
        control.replaceChildren(icon, label);
      }
      renderLabel();
      if (item[0] === 'a[href="/__account"]') {
        control.classList.add('aaRailProfile');
        bar.appendChild(control);
        loadProfileAccount().then(function (account) {
          if (!account) return;
          var saved = readProfile(account);
          var name = saved.nickname || account.name;
          label.textContent = name;
          control.setAttribute('aria-label', 'Profile for ' + name);
          if (!Object.prototype.hasOwnProperty.call(avatarColors, saved.color)) return;
          var avatar = document.createElement('span');
          avatar.className = 'aaRailAvatar';
          avatar.setAttribute('aria-hidden', 'true');
          avatar.style.backgroundColor = avatarColors[saved.color];
          avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map(function (word) {
            return Array.from(word)[0] || '';
          }).join('').toUpperCase();
          icon.replaceWith(avatar);
        }).catch(function () {});
      }
      if (isCoins) {
        new MutationObserver(function () {
          if (!control.contains(label)) renderLabel();
        }).observe(control, { childList: true });
      }
    });
    var style = document.createElement('style');
    style.textContent = "body.lobby #aaBar.aaRail{position:fixed;top:0;left:0;bottom:0;box-sizing:border-box;width:var(--aa-rail-width);transition:width .24s ease;display:flex;flex-direction:column;align-items:center;gap:6px;margin:0;padding:12px 0;border:0;border-right:1px solid #ffffff30;border-radius:0;background:#320d2d;color:#fff}\nbody.lobby #aaBar.aaRail > :is(a,button){position:relative;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:5px;background:transparent;color:inherit;overflow:visible}\nbody.lobby #aaBar.aaRail > :is(a,button):hover,body.lobby #aaBar.aaRail > :is(a,button):focus{background:#ffffff22}\n.aaRail svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}\nhtml.light body.lobby #aaBar.aaRail{background:#fff;color:#320d2d;border-color:#e3c6d8}\nhtml.light body.lobby #aaBar.aaRail > :is(a,button):hover,html.light body.lobby #aaBar.aaRail > :is(a,button):focus{background:#f2e7ee}\nhtml.aaRailReady body.lobby{--aa-rail-width:64px;padding-bottom:0}\nhtml.aaRailReady body.lobby #game > main{box-sizing:border-box;margin-left:var(--aa-rail-width);width:auto}\n@media(max-width:750px){html.aaRailReady body.lobby{--aa-rail-width:52px}}\n@media(max-height:400px){body.lobby #aaBar.aaRail{gap:2px;padding:5px 0}body.lobby #aaBar.aaRail > :is(a,button){height:36px}}\nhtml.aaRailReady body.lobby #game > header{margin-left:var(--aa-rail-width)}\nbody.lobby #aaBar.aaRail > .aaRailProfile{margin-top:auto}\n.aaRailSep{display:block;width:28px;height:1px;margin:4px 0;background:#ffffff33;flex-shrink:0}\nhtml.light .aaRailSep{background:#e3c6d8}\n.aaRailAvatar{display:grid;place-items:center;width:29px;height:29px;border-radius:50%;color:#fff;font:600 13px Rubik,system-ui,sans-serif;pointer-events:none}\n@media(max-width:500px){html.aaRailReady body.lobby .headin{padding:0 8px}html.aaRailReady body.lobby .brand{font-size:1rem;white-space:nowrap}html.aaRailReady body.lobby .brand svg{width:20px;height:20px}html.aaRailReady body.lobby .tool{width:27px;height:32px;margin-left:4px}}\nbody.lobby #aaBar.aaRail > #aaSuggest{display:none}\n.aaRailPanel:not([hidden]){position:absolute;left:calc(100% + 8px);transform:translateY(-50%);box-sizing:border-box;width:max-content;max-width:min(290px,calc(100vw - 76px));max-height:calc(100vh - 12px);overflow:auto;padding:8px;border:1px solid #ffffff30;border-radius:8px;background:#320d2d;color:#fff;font:400 .9rem Rubik,system-ui,sans-serif;box-shadow:0 8px 20px #0004}\n#aaBar .aaRailPanel > button{display:block;width:100%;padding:8px 10px;border:0;border-radius:4px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}\n#aaBar .aaRailPanel > button:hover,#aaBar .aaRailPanel > button:focus-visible{background:#ffffff22}\n.aaRailPanel h2,.aaRailPanel p{margin:5px 8px 10px}\n.aaRailPanel h2{font-size:1rem}\nhtml.light .aaRailPanel{background:#fff;color:#320d2d;border-color:#e3c6d8}\nhtml.light #aaBar .aaRailPanel > button:hover,html.light #aaBar .aaRailPanel > button:focus-visible{background:#f2e7ee}\n#aaTop #aaQ{display:none}\n.aaSaveQuestion{margin:6px 10px;padding:5px 8px}\n@media(max-height:560px){body.lobby #aaBar.aaRail{gap:2px;padding:5px 0}body.lobby #aaBar.aaRail > :is(a,button){height:32px;flex-shrink:1;min-height:20px}}\nbody.lobby #aaBar.aaRail:is(:hover,:focus-within){width:min(220px,calc(100vw - 134px))}\nbody.lobby #aaBar.aaRail > :is(a,button){display:flex;align-items:center;justify-content:flex-start;gap:11px;box-sizing:border-box;width:calc(100% - 16px);max-width:none;padding:0 13px;overflow:hidden}\n.aaRail > :is(a,button) > :is(svg,.aaRailAvatar){flex:none}\n.aaRailLabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0;transition:opacity .15s ease}\n.aaRail:is(:hover,:focus-within) .aaRailLabel{opacity:1;transition-delay:.08s}\nbody.lobby #aaBar.aaRail .aaRailPanel{left:100%;margin-left:0;max-width:calc(100vw - min(220px,calc(100vw - 134px)) - 8px)}\n#aaBar .aaRailPanel > button{display:grid;grid-template-columns:18px 1fr;align-items:center;gap:8px;white-space:normal;max-width:none}\n#aaBar .aaRailPanel > button svg{width:17px;height:17px}\n#aaBar .aaRailPanel small{display:block;line-height:1.2;opacity:.72}\nhtml.aaStudy body.lobby #game > :is(.lobbyBody,#aaTop){display:none}\n.aaStudyPage{display:none}\nbody.lobby .aaStudyPage{display:block;margin-left:var(--aa-rail-width);padding:32px clamp(14px,4vw,46px);line-height:1.55}\n.aaStudyPage article{max-width:700px;margin:0 auto}\n.aaStudyPage h1{margin:16px 0;font-size:clamp(1.6rem,4vw,2.4rem)}\n.aaStudyPage details{padding:12px 0;border-top:1px solid #8887}\n.aaStudyPage summary{cursor:pointer}\n.aaStudyPage :is(a,button){color:inherit}\n.aaStudyPage button[data-remove-saved]{padding:5px 10px;border:1px solid #8888;border-radius:5px;background:transparent;cursor:pointer}\n#aaModal.aaSuggestion .aaBox{max-width:460px;border-radius:10px;box-shadow:none}\n#aaModal.aaSuggestion h2{margin:0 0 12px;font-size:1.25rem}\n#aaModal.aaSuggestion #aaSend{border-radius:6px}\n#aaShopBody [data-aaspin]{display:none}\n@media(max-width:750px){body.lobby #aaBar.aaRail > :is(a,button){padding:0 8px}}\n@media(prefers-reduced-motion:reduce){body.lobby #aaBar.aaRail,.aaRailLabel{transition:none}}\nbody.lobby #aaBar.aaRail > :is(a,button){font-size:.82rem}\n#full{font-size:.78rem}";
    style.textContent += [
      '',
      '.aaRailFeedback{position:absolute;left:calc(100% + 8px);transform:translateY(-50%);padding:4px 9px;border:1px solid #ffffff30;border-radius:6px;background:#320d2d;color:#fff;font:600 .82rem Rubik,system-ui,sans-serif;box-shadow:0 3px 12px #0003;pointer-events:none;opacity:0;transition:opacity .22s ease}',
      '.aaRailFeedback.show{opacity:1}',
      'html.light .aaRailFeedback{background:#fff;color:#320d2d;border-color:#e3c6d8}',
      '@media(prefers-reduced-motion:reduce){.aaRailFeedback{transition:none}}'
    ].join('\n');
    document.head.appendChild(style);
    bar.setAttribute('role', 'navigation');
    bar.setAttribute('aria-label', 'Quiz shortcuts');
    addShortcutPanels(bar);
    addShortcutFeedback(bar);
    tidyQuizDialogs();
    bar.classList.add('aaRail');
    document.documentElement.classList.add('aaRailReady');
  }

  // ---- quiz page and My progress: must be signed in ----
  if (!token()) { document.documentElement.style.visibility = 'hidden'; go('/__login?next=' + encodeURIComponent(here())); return; }
  if (MODE === 'quiz') {
    // Study pages wait for the shared navigation. The quiz can render immediately.
    document.documentElement.classList.add('aaWait');
    var st = document.createElement('style'); st.textContent = 'html.aaWait body:has([data-study-shell]){visibility:hidden}'; document.head.appendChild(st);
    var extras = fetch('/__extras').then(function (r) { if (!r.ok) throw r; return r.text(); });
    var ready = new Promise(function (res) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', res); else res(); });
    ready.then(connectStudyPage);
    Promise.all([extras, ready]).then(function (x) {
      var box = document.createElement('div'); box.innerHTML = x[0];
      var playTools = box.querySelector('#aaPlay');
      if (playTools) playTools.remove();
      var game = document.getElementById('game');
      var bar = box.querySelector('#aaBar');
      if (game && bar) {
        game.dataset.quizMode = bar.dataset.quizMode || 'practice';
        game.dispatchEvent(new Event('aice:quiz-mode'));
      }
      Array.prototype.slice.call(box.childNodes).forEach(function (n) {
        if (n.tagName === 'SCRIPT') { var s = document.createElement('script'); s.textContent = n.textContent; document.body.appendChild(s); }
        else document.body.appendChild(n);
      });
      var greeting = document.getElementById('aaHello');
      if (greeting) {
        greeting.hidden = true;
        if (!new URLSearchParams(location.search).has('view')) {
          try {
            var signIn = Number(sessionStorage.getItem('aa.justSignedIn'));
            sessionStorage.removeItem('aa.justSignedIn');
            greeting.hidden = !signIn || Date.now() - signIn > 30000;
          } catch (e) {}
        }
      }
      styleQuizShortcuts(document.getElementById('aaBar'));
      updateQuizHeader();
    }).catch(function () {}).finally(function () {
      document.documentElement.classList.remove('aaWait');
    });
  }
})();
