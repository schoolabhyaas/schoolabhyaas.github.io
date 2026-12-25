(function () {
  'use strict';
  const api = 'https://abhyaastest.oddwhale.chatgpt.site/pages';
  const loginOrigin = 'https://schoolabhyaas.in';
  const sessionKey = 'abhyaas.pages.session';
  const pendingKey = 'abhyaas.pages.pending';
  const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const quizTarget = code => /^\d{6}$/.test(code || '') ? '/live.html?code=' + code : '/';

  function read(storage, key) {
    try { return JSON.parse(storage.getItem(key)); } catch { return null; }
  }

  const saved = read(sessionStorage, sessionKey);
  const session = saved && saved.expires > Date.now() ? saved : null;
  // Demo mode: everything is kept in this browser under its own "demo" id, away from real accounts.
  const demoRole = sessionStorage.getItem('abhyaas.demo.role') || 'student';
  window.AbhyaasAdminActive = session?.role === 'admin' || (!!session?.demo && demoRole === 'admin');
  window.AbhyaasAccount = session?.demo ? { id: 'demo', role: demoRole, demo: true }
    : session?.role === 'guest' ? { role: 'student' } : session;

  async function start(mode, code, provider) {
    const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = hex(new Uint8Array(digest));
    localStorage.setItem(pendingKey, JSON.stringify({ verifier, expires: Date.now() + 60 * 60 * 1000 }));
    const url = new URL('/login', loginOrigin);
    url.searchParams.set('pages', challenge);
    url.searchParams.set('mode', mode);
    if (code) url.searchParams.set('code', code);
    if (provider) url.searchParams.set('provider', provider);
    location.assign(url);
  }

  function guest(code) {
    const demo = !/^\d{6}$/.test(code || '');   // "Try Abhyaas" opens the demo; a room code joins as a plain guest
    sessionStorage.removeItem('abhyaas.demo.role');
    sessionStorage.removeItem('abhyaas.classMode.demo');
    sessionStorage.setItem(sessionKey, JSON.stringify({ role: 'guest', demo, expires: Date.now() + 8 * 60 * 60 * 1000 }));
    location.replace(quizTarget(code));
  }

  async function finish(ticket, code) {
    history.replaceState(null, '', location.pathname + location.search);
    const pending = read(localStorage, pendingKey);
    if (!pending || pending.expires <= Date.now()) throw new Error('Start sign-in again in this browser.');
    const response = await fetch(api + '/session', {
      method: 'POST', credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket, verifier: pending.verifier })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not finish signing in.');
    localStorage.removeItem(pendingKey);
    sessionStorage.setItem(sessionKey, JSON.stringify(result));
    sessionStorage.setItem('aa.justSignedIn', Date.now());
    location.replace(quizTarget(code));
  }

  function room(path, options) {
    const headers = new Headers(options.headers);
    if (session?.token) headers.set('Authorization', 'Bearer ' + session.token);
    return fetch(api + path, { ...options, headers, credentials: 'omit' });
  }

  document.addEventListener('submit', event => {
    if (event.target.getAttribute('action') !== '/auth/logout') return;
    event.preventDefault();
    sessionStorage.removeItem(sessionKey);
    location.replace('/login/');
  }, true);

  window.AbhyaasPages = { start, guest, finish, room, providers: api + '/providers' };
})();
