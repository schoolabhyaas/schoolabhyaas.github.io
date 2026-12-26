/* Abhyaas sign-in and shared data. Accounts, scores, coins and Live Quiz are kept in Supabase.
   Two kinds of account: school login (Roll no., Class, Teacher, Admin) and Google / GitHub / email.
   Guests and demo mode stay in this browser (see local.js and demo.js). */
(function () {
  'use strict';
  const BASE = 'https://btvnhucnmezexzcwawri.supabase.co';
  const API = BASE + '/functions/v1/api', AUTH = BASE + '/auth/v1';
  const KEY = 'sb_publishable_RdI-L0quKgux44WRjCLLog_T5VE0i_C';   // public key: it can only sign people in and read Live Quiz screens
  const ACCOUNT = 'abhyaas.account', GUEST = 'abhyaas.pages.session', PENDING = 'abhyaas.oauth';
  const net = window.fetch.bind(window);
  const read = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch { return null; } };
  const keep = value => value ? localStorage.setItem(ACCOUNT, JSON.stringify(value)) : localStorage.removeItem(ACCOUNT);
  const isCode = code => /^(?:[23456789A-HJ-NP-Z]{4}|[0-9]{6})$/i.test(code || '');
  const home = code => isCode(code) ? '/live.html?code=' + code : '/';

  // ---------- who is using this page ----------
  const g = read(sessionStorage, GUEST);
  const guest = g && g.role === 'guest' && g.expires > Date.now() ? g : null;
  window.AbhyaasAccount = guest ? { role: 'student', guest: true, demo: !!guest.demo } : null;
  let account = guest ? null : read(localStorage, ACCOUNT);
  if (account?.type === 'school' && account.expires < Date.now()) { keep(null); account = null; }

  const viewKey = 'abhyaas.cloud.view.' + account?.id;
  const requestedView = new URLSearchParams(location.search).get('mode');
  if (account && ['class', 'student', 'teacher'].includes(requestedView)) sessionStorage.setItem(viewKey, requestedView);
  if (requestedView === 'default') sessionStorage.removeItem(viewKey);
  const joiningLive = location.pathname === '/live.html' && new URLSearchParams(location.search).get('host') !== '1';
  const view = joiningLive ? '' : sessionStorage.getItem(viewKey);
  const roomHostKey = 'abhyaas.room.host';

  function hostToken() {
    let key = sessionStorage.getItem(roomHostKey);
    if (!key) {
      key = crypto.randomUUID();
      sessionStorage.setItem(roomHostKey, key);
    }
    return key;
  }

  // ---------- Supabase sign-in (Google, Yahoo, email) ----------
  async function auth(path, body) {
    const response = await net(AUTH + path, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.msg || data.error_description || data.message || 'Could not sign in.'); error.code = data.error_code || data.error || ''; error.status = response.status; throw error; }
    return data;
  }
  function saveLogin(data) {
    const uid = data.user?.id || JSON.parse(atob(data.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
    account = { type: 'login', id: 'u' + uid.replace(/-/g, '').slice(0, 12), token: data.access_token, refresh: data.refresh_token, expires: Date.now() + (data.expires_in || 3600) * 1000 };
    keep(account);
  }
  async function token() {
    if (!account) return '';
    if (account.type === 'school' || account.expires - Date.now() > 60e3) return account.token;
    const renew = async () => {
      const latest = read(localStorage, ACCOUNT);                   // another tab may have renewed it already
      if (!latest || latest.type !== 'login') return '';
      if (latest.expires - Date.now() > 60e3) { account = latest; return latest.token; }
      try { saveLogin(await auth('/token?grant_type=refresh_token', { refresh_token: latest.refresh })); }
      catch (error) { if (error.status >= 400 && error.status < 500 && error.status !== 429) { keep(null); account = null; return ''; } throw error; }
      return account.token;
    };
    return navigator.locks ? navigator.locks.request('abhyaas.login', renew) : renew();
  }
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  async function provider(name, code) {
    const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(PENDING, JSON.stringify({ verifier, provider: name, code: isCode(code) ? code : '' }));
    const query = new URLSearchParams({ provider: name, redirect_to: location.origin + '/login/',
      code_challenge: challenge, code_challenge_method: 's256' });
    if (name === 'google') query.set('scopes', 'openid email profile');
    if (name === 'custom:yahoo') query.set('scopes', 'openid email');
    if (name === 'azure') query.set('scopes', 'email');
    location.assign(AUTH + '/authorize?' + query);
  }
  // Coming back from a sign-in provider or the link in a confirmation email. Resolves to false when there is nothing to finish.
  async function finish() {
    const query = new URLSearchParams(location.search), hash = new URLSearchParams(location.hash.slice(1));
    const failed = query.get('error_description') || hash.get('error_description'), code = query.get('code');
    const access = hash.get('access_token'), pending = read(localStorage, PENDING);
    if (!failed && !access && (!code || isCode(code))) return false;
    history.replaceState(null, '', location.pathname);
    if (failed) throw new Error('Sign-in did not finish. Please try again.');
    if (access) saveLogin({ access_token: access, refresh_token: hash.get('refresh_token'), expires_in: +hash.get('expires_in') });
    else {
      if (!pending?.verifier) throw new Error('Start sign-in again in this browser.');
      const result = await auth('/token?grant_type=pkce', { auth_code: code, code_verifier: pending.verifier });
      saveLogin(result);
      if (pending.provider === 'google' && result.provider_token) {
        const response = await net(API + '/__api/google-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-aa-token': account.token },
          body: JSON.stringify({ googleToken: result.provider_token })
        }).catch(() => null);
        const admin = response?.ok && response.headers.get('x-aa-token');
        if (admin && admin.startsWith('admin.')) saveSchoolSession(admin);
      }
    }
    localStorage.removeItem(PENDING);
    await enter(pending?.code);
    return true;
  }
  async function enter(code) {
    clearGuest();
    const response = await route('/__api/signin', { method: 'POST' });
    if (!response.ok) { const data = await response.json().catch(() => ({})); keep(null); account = null; throw new Error(data.error || 'Could not open your account. Please try again.'); }
    sessionStorage.setItem('aa.justSignedIn', Date.now());
    location.replace(home(code));
  }
  async function email(mode, address, password, code, displayName) {
    if (mode === 'signup') {
      const data = await auth('/signup?redirect_to=' + encodeURIComponent(location.origin + '/login/'), { email: address, password, data: { full_name: displayName?.trim() || '' } });
      if (!data.access_token) return 'confirm';
      saveLogin(data);
    } else saveLogin(await auth('/token?grant_type=password', { email: address, password }));
    await enter(code);
  }
  async function school(username, password, code) {
    const form = new FormData(); form.set('username', username); form.set('password', password);
    const response = await net(API + '/__login', { method: 'POST', body: form });
    const value = response.headers.get('x-aa-token');
    if (!response.ok || !value || value === 'clear') throw new Error(response.status === 403 ? 'This account is blocked. Please ask the admin.' : response.status === 401 ? 'That username or password is not right. Please try again.' : 'Could not reach the server. Please try again.');
    saveSchoolSession(value);
    clearGuest();
    sessionStorage.setItem('aa.justSignedIn', Date.now());
    location.replace(home(code));
  }
  function saveSchoolSession(value) {
    const [id, expires] = value.split('.');
    account = { type: 'school', id, token: value, expires: Number(expires) };
    keep(account);
  }
  function clearGuest() { for (const key of [GUEST, 'abhyaas.demo.role', 'abhyaas.classMode.demo']) sessionStorage.removeItem(key); }
  function openGuest(code) {
    clearGuest();
    sessionStorage.setItem(GUEST, JSON.stringify({ role: 'guest', demo: !isCode(code), expires: Date.now() + 8 * 3600e3 }));   // "Try Abhyaas" is the demo; a room code joins as a plain guest
    location.replace(home(code));
  }
  function chooseRole(role, code) {
    if (!['student', 'teacher', 'class'].includes(role)) return;
    if (!account) {
      sessionStorage.setItem(GUEST, JSON.stringify({ role: 'guest', demo: false, expires: Date.now() + 8 * 3600e3 }));
    }
    if (role === 'student' && isCode(code)) {
      location.assign(home(code));
      return;
    }
    location.assign('/?mode=' + role);
  }
  async function signOut() {
    const old = account; clearGuest(); keep(null); account = null;
    if (old?.type === 'login') { try { await net(AUTH + '/logout?scope=local', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + old.token } }); } catch {} }
    location.replace('/login/');
  }

  // ---------- shared data ----------
  async function route(path, options = {}) {
    const headers = new Headers(options.headers), value = await token();
    if (value) headers.set('x-aa-token', value);
    const target = new URL(API + path);
    const routePath = path.split('?')[0];
    const hostRoute = ['/__live/create','/__live/host','/__live/act'].includes(routePath);
    if (hostRoute) headers.set('x-aa-room-host', hostToken());
    if (view && (hostRoute || ['/__extras','/__api/me','/__api/home','/__api/classrun','/__api/classruns'].includes(routePath))) {
      target.searchParams.set('quizView', view);
    }
    const response = await net(target, { method: options.method || 'GET', body: options.body, headers });
    const lost = account && (response.status === 401 || response.headers.get('x-aa-token') === 'clear');
    // Signed out or blocked: go to the login page, but never in the middle of a test (its score is sent again after signing in).
    if (lost || (!value && !guest && response.status === 401)) {
      if (!document.body?.classList.contains('playing') && !location.pathname.startsWith('/login')) { keep(null); location.replace('/login/'); }
    }
    return response;
  }
  const livePub = code => net(BASE + '/rest/v1/rpc/live_get', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) }).then(r => { if (!r.ok) throw new Error('Could not load the quiz.'); return r.json(); });
  function guestLive(path, options) {
    const headers = new Headers(options?.headers);
    const target = new URL(API + path);
    if (headers.get('X-Quiz-Mode') === 'teacher') target.searchParams.set('quizView', 'teacher');
    headers.delete('X-Quiz-Mode');
    headers.delete('X-Player');
    if (['/__live/create','/__live/host','/__live/act'].includes(target.pathname.slice('/functions/v1/api'.length))) {
      headers.set('x-aa-room-host', hostToken());
    }
    return net(target, { method: options?.method || 'GET', body: options?.body, headers });
  }
  const providers = () => net(AUTH + '/settings', { headers: { apikey: KEY } }).then(r => r.ok ? r.json() : null).then(s => s?.external);

  document.addEventListener('submit', event => {
    if (event.target.getAttribute('action') === '/auth/logout') { event.preventDefault(); signOut(); }
  }, true);
  document.addEventListener('click', event => {
    if (event.target.closest?.('a[href="/__logout"]')) { event.preventDefault(); event.stopImmediatePropagation(); signOut(); }
  }, true);

  window.AbhyaasPages = { isCode, chooseRole, provider, finish, email, school, guest: openGuest, signOut, providers, livePub, guestLive, signedIn: () => !!account };
  if (account) window.AbhyaasLocal = { id: account.id, route, livePub, cloud: true };
})();
