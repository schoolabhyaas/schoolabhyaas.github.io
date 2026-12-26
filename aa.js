(function(){
  if (!window.AbhyaasLocal || window.AA) return;
  var me = document.currentScript, BASE = new URL('.', me.src).pathname;          // site folder, e.g. "/"
  var MODE = me.getAttribute('data-mode') || 'page';                               // quiz | me | app
  function url(p) {
    p = String(p || '/');
    if (p.indexOf('/__') === 0) return BASE + 'app.html?p=' + encodeURIComponent(p);
    if (p.charAt(0) === '/') return BASE + p.slice(1);
    return p;
  }
  function go(p) { location.href=url(p); }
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

  window.AA={BASE:BASE,url:url,go:go,playSound:playSound,toggleSound:toggleSound,livePub:AbhyaasLocal.livePub};
  window.addEventListener('pageshow',function(e){if(e.persisted)location.reload();});
  var realFetch=window.fetch.bind(window);
  window.fetch=function(u,o){
    if(typeof u==='string' && u.startsWith('/__'))return AbhyaasLocal.route(u,o);
    if(typeof u==='string' && u.startsWith('/') && !u.startsWith('//'))u=url(u);
    return realFetch(u,o);
  };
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

  // ---- app.html: local profile and dashboard ----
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
  function answer(r,path) { return r.text().then(function(t){render(t,path);}); }
  function loadApp(){
    var p=new URLSearchParams(location.search).get('p') || '/__account';
    if(p!=='/__admin' && p!=='/__account')p='/__account';
    fetch(p).then(function (r) { return answer(r, p); }).catch(function () { document.body.innerHTML = '<p style="font:16px system-ui;padding:30px;color:#fff">Could not load local data. Check your browser storage settings.</p>'; });
  }
  if (MODE === 'app') {
    document.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      var f = e.target, action = f.getAttribute('action') || '';
      if (action.charAt(0) !== '/' || f.hasAttribute('data-native-submit')) return;
      e.preventDefault();
      if ((f.method || 'get').toLowerCase() === 'get') { go(action + '?' + new URLSearchParams(new FormData(f)).toString()); return; }
      var b = f.querySelectorAll('button[type=submit],button:not([type])'); b.forEach(function (x) { x.disabled = true; });
      fetch(action, { method: 'POST', body: new FormData(f) }).then(function (r) { return answer(r, action); })
        .catch(function () { b.forEach(function (x) { x.disabled = false; }); alert('Could not save in this browser.'); });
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
        function paintSaved() {
          var questions = readSavedQuestions(key), ids = Object.keys(questions).reverse();
          area.replaceChildren();
          if (!ids.length) area.textContent = 'You haven’t saved any questions yet. Answer a question in a quiz, then select Save question to keep it for revision.';
          ids.forEach(function (id) {
            var row = questions[id], entry = document.createElement('details');
            var prompt = document.createElement('summary'), answer = document.createElement('p');
            var remove = document.createElement('button');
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

  function addRailDisclosure(bar, before, id, label, icon) {
    var button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-controls', id);
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg><span class="aaRailLabel">' + label + '</span>';
    var panel = document.createElement('div');
    panel.id = id;
    panel.className = 'aaRailDisclosure';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', label);
    before.before(button, panel);

    function setOpen(open) {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    }
    setOpen(false);
    button.addEventListener('click', function () { setOpen(panel.hidden); });
    bar.addEventListener('focusout', function (event) {
      if (!bar.contains(event.relatedTarget)) setOpen(false);
    });
    document.addEventListener('click', function (event) {
      if (!button.contains(event.target) && !panel.contains(event.target)) setOpen(false);
    });
    bar.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !panel.hidden) {
        event.stopPropagation();
        setOpen(false);
        button.focus();
      }
    });
    return panel;
  }

  function addSidebarShortcuts(bar) {
    var profile = bar.querySelector('.aaRailProfile');
    var more = addRailDisclosure(bar, profile, 'aaMoreOptions', 'More',
      '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>');
    var currentView = new URLSearchParams(location.search).get('view');
    var onStudy = !!document.querySelector('[data-study-shell]');

    function addLink(target, href, label, icon) {
      var link = document.createElement('a');
      link.setAttribute('href', href);
      link.setAttribute('aria-label', label);
      link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg><span class="aaRailLabel">' + label + '</span>';
      target.appendChild(link);
      return link;
    }
    var home = addLink(bar, '/', 'Home',
      '<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>');
    if (!currentView) home.setAttribute('aria-current', 'page');
    addLink(more, url('/me/#board'), 'Leaderboard',
      '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8"/>');
    var saved = addLink(more, '/study.html?view=saved-questions', studyPages['saved-questions'],
      '<path d="M6 4h12v16l-6-4-6 4z"/>');
    if (currentView === 'saved-questions') saved.setAttribute('aria-current', 'page');

    [
      ['history', 'History', '<path d="M4 12a8 8 0 1 1 2 5M4 7v5h5m3-4v5l3 2"/>'],
      ['theme', 'Dark/Light', '<path d="M20 15a8 8 0 0 1-11-11 8 8 0 1 0 11 11z"/>'],
      ['sound', 'Sound', '<path d="M4 10h4l5-4v12l-5-4H4zm12-1a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10"/>'],
      ['suggestion', 'Suggestion', '<path d="M4 5h16v11H9l-5 4zM8 9h8m-8 4h5"/>']
    ].forEach(function (item) {
      var action = item[0], isSuggestion = action === 'suggestion';
      if (onStudy && !isSuggestion) return;
      var button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', item[1]);
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + item[2] + '</svg><span class="aaRailLabel">' + item[1] + '</span>';
      more.appendChild(button);
      if (!isSuggestion) {
        button.dataset.do = action;
        if (action === 'sound') button.dataset.soundHandled = '';
        return;
      }
      button.addEventListener('click', function () {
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

    var help = addLink(bar, '/study.html?view=help', studyPages.help,
      '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2l-1 1c-.4.4-.5.7-.5 1.5m0 2.5h.01"/>');
    help.classList.add('aaRailHelp');
    profile.before(help);
    if (currentView === 'help') help.setAttribute('aria-current', 'page');
    orderRail(bar, more.previousElementSibling);
  }

  function addRoleSwitcher(bar) {
    var accountRole = bar.dataset.accountRole;
    var demo = !!window.AbhyaasLocal.demo;
    var studentMode = demo || accountRole === 'teacher' || accountRole === 'class' ? 'student' : 'default';
    var studentRole = accountRole === 'admin' ? 'admin' : 'student';
    var options = [
      [accountRole === 'admin' || accountRole === 'class' ? 'Practice' : 'Student', studentMode, studentRole],
      ['Class', 'class', 'class']
    ];
    if (demo || accountRole === 'teacher') {
      options.push(['Teacher', demo ? 'teacher' : 'default', 'teacher']);
    }

    var home = bar.querySelector('a[aria-label="Home"]');
    var panel = addRailDisclosure(bar, home.nextElementSibling, 'aaRoleOptions', 'Change role',
      '<path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"/>');
    options.forEach(function (option) {
      var link = document.createElement('a');
      link.href = url('/?mode=' + option[1]);
      link.textContent = option[0];
      if (bar.dataset.viewRole === option[2]) link.setAttribute('aria-current', 'true');
      panel.appendChild(link);
    });
    if (!demo && accountRole !== 'teacher') {
      var restricted = document.createElement('div');
      restricted.className = 'aaRoleRestricted';
      restricted.innerHTML = '<span>Teacher</span><small>Requires a teacher account</small>';
      panel.appendChild(restricted);
    }
  }

  function addShortcutFeedback(bar) {
    var game = document.getElementById('game');
    if (!game || !bar.querySelector('[data-do="sound"]')) return;
    var feedback = document.createElement('span');
    feedback.className = 'aaRailFeedback';
    feedback.setAttribute('role', 'status');
    var timer;
    game.addEventListener('aice:setting-change', function (event) {
      var button = bar.querySelector('[data-do="' + event.detail.action + '"]');
      if (!button) return;
      if (feedback.parentNode !== button) button.appendChild(feedback);
      var isTheme = event.detail.action === 'theme';
      var labels = isTheme ? ['Light', 'Dark'] : ['Off', 'On'];
      feedback.textContent = event.detail.enabled ? labels[1] : labels[0];
      feedback.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(function () { feedback.classList.remove('show'); }, 1100);
    });
  }

  function orderRail(bar, moreButton) {
    var groups = [['Home', 'My progress'], ['Join Live Quiz', 'Host Live Quiz', 'Coins'], ['Admin']];
    var items = [].slice.call(bar.children).filter(function (el) { return /^(A|BUTTON)$/.test(el.tagName) && el.getAttribute('aria-label'); });
    function find(name) { return items.filter(function (el) { var l = el.getAttribute('aria-label'); return l === name || l.indexOf(name) >= 0 || (name === 'Coins' && el.id === 'aaCoins'); })[0]; }
    groups.forEach(function (names, g) {
      var placed = 0;
      names.forEach(function (name) {
        var el = find(name); if (!el) return;
        if (!placed && g) { var sep = document.createElement('span'); sep.className = 'aaRailSep'; sep.setAttribute('aria-hidden', 'true'); bar.insertBefore(sep, moreButton); }
        bar.insertBefore(el, moreButton);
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
    bar.setAttribute('role', 'navigation');
    bar.setAttribute('aria-label', 'Quiz shortcuts');
    addSidebarShortcuts(bar);
    addRoleSwitcher(bar);
    addShortcutFeedback(bar);
    tidyQuizDialogs();
    connectSidebarDrawer(bar);
    bar.classList.add('aaRail');
    document.documentElement.classList.add('aaRailReady');
  }

  function connectSidebarDrawer(bar) {
    // Keep this breakpoint in sync with sidebar.css.
    var compact = matchMedia('(max-width: 750px), (hover: none) and (max-width: 1100px)');
    var toggle = document.createElement('button');
    toggle.id = 'aaMobileToggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', bar.id);
    toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    var glyph = toggle.querySelector('path');
    var overlay = document.createElement('div');
    overlay.id = 'aaMobileOverlay';
    overlay.setAttribute('aria-hidden', 'true');
    bar.before(toggle, overlay);

    function setOpen(open, restoreFocus) {
      if (restoreFocus) toggle.focus();
      document.body.classList.toggle('aaMobileOpen', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      glyph.setAttribute('d', open ? 'M6 6l12 12M18 6 6 18' : 'M4 6h16M4 12h16M4 18h16');
      bar.inert = compact.matches && !open;
    }

    function closeMenu() {
      if (document.body.classList.contains('aaMobileOpen')) setOpen(false, true);
    }

    setOpen(false, false);
    compact.addEventListener('change', function () {
      setOpen(false, compact.matches && bar.contains(document.activeElement));
    });
    toggle.addEventListener('click', function () {
      setOpen(!document.body.classList.contains('aaMobileOpen'), false);
    });
    overlay.addEventListener('click', closeMenu);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeMenu();
    });
    document.addEventListener('focusin', function (event) {
      if (event.target !== toggle && !bar.contains(event.target) &&
          document.body.classList.contains('aaMobileOpen')) setOpen(false, false);
    });
    bar.addEventListener('click', function (event) {
      var control = event.target.closest('a,button');
      if (control && !control.hasAttribute('aria-controls') &&
          control.dataset.do !== 'theme' && control.dataset.do !== 'sound') closeMenu();
    });
  }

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
