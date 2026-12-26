(() => {
  'use strict';

  const allowed = new Set(['student', 'teacher', 'class']);
  const key = scope => 'abhyaas.selectedRole.' + scope;
  const params = new URLSearchParams(location.search);
  const normalize = value => allowed.has(value) ? value : '';
  const code = params.get('code') || '';
  const joinCode = /^(?:[23456789A-HJ-NP-Z]{4}|\d{6})$/i.test(code) ? code.toUpperCase() : '';

  function saved(scope) {
    return normalize(localStorage.getItem(key(scope)));
  }

  function enter(scope, previous) {
    const requested = normalize(params.get('mode'));
    const role = requested || saved(scope) || normalize(previous === '1' ? 'class' : previous);
    if (role) localStorage.setItem(key(scope), role);
    if (requested) {
      const clean = new URL(location.href);
      clean.searchParams.delete('mode');
      history.replaceState(history.state, '', clean);
    }
    return role;
  }

  function redirect(path, demo = false) {
    const target = new URL(path, location.origin);
    if (joinCode) target.searchParams.set('code', joinCode);
    if (demo) target.searchParams.set('demo', '1');
    document.documentElement.style.visibility = 'hidden';
    location.replace(target);
  }

  window.AbhyaasRole = { saved, enter, redirect };
})();
