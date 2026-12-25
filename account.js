'use strict';

const params = new URLSearchParams(location.search);
const pages = window.AbhyaasPages;
const pagesChallenge = !pages && /^[a-f0-9]{64}$/.test(params.get('pages') || '') ? params.get('pages') : '';
const pagesOrigin = 'https://schoolabhyaas.github.io';
const code = /^\d{6}$/.test(params.get('code') || '') ? params.get('code') : '';
const title = document.querySelector('#account-title');
const description = document.querySelector('#account-description');
const emailForm = document.querySelector('#email-form');
const password = document.querySelector('#password');
const emailButton = emailForm.querySelector('button');
const status = document.querySelector('#account-status');
const modeButtons = document.querySelectorAll('[data-mode]');
const socialForm = document.querySelector('.provider-list');
const adminForm = document.querySelector('#admin-form');
const guestForm = document.querySelector('form[action="/auth/guest"]');
let busy = false;
let mode = 'login';

for (const field of document.querySelectorAll('input[name="code"]')) field.value = code;
if (pagesChallenge) {
  for (const form of [socialForm, guestForm]) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = 'pagesChallenge';
    field.value = pagesChallenge;
    form.append(field);
  }
  document.querySelector('.brand').href = pagesOrigin + '/login/';
}

function continueAt(next, localPath) {
  if (pagesChallenge && typeof next === 'string' && next.startsWith(pagesOrigin + '/login/')) {
    location.replace(next);
  } else if (next === localPath) {
    sessionStorage.setItem('aa.justSignedIn', Date.now());
    location.replace(next);
  }
}

function startPages(nextMode, provider) {
  pages.start(nextMode, code, provider).catch(() => {
    showStatus(status, 'Could not open sign-in. Check that browser storage is available and try again.');
  });
}

function showStatus(element, message) {
  element.hidden = !message;
  element.textContent = message;
}

function setMode(next) {
  mode = next;
  const signup = mode === 'signup';
  title.textContent = signup ? 'Create an account' : 'Log in';
  description.textContent = signup ? 'Create a student account to get started.' : 'Practise for class or join a live quiz.';
  password.autocomplete = signup ? 'new-password' : 'current-password';
  password.minLength = signup ? 12 : 1;
  document.querySelector('#password-hint').hidden = !signup || !!pages;
  emailButton.textContent = signup ? 'Sign up with email' : 'Log in with email';
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  showStatus(status, '');
}

for (const button of modeButtons) button.addEventListener('click', () => setMode(button.dataset.mode));
if (pagesChallenge && params.get('mode') === 'signup') setMode('signup');
if (pagesChallenge && params.get('mode') === 'admin') adminForm.closest('details').open = true;

if (pages) {
  for (const field of [...emailForm.querySelectorAll('input, label'), ...adminForm.querySelectorAll('input, label')]) {
    field.hidden = true;
    if (field.tagName === 'INPUT') field.disabled = true;
  }
  guestForm.addEventListener('submit', event => {
    event.preventDefault();
    pages.guest(code);
  });
  const ticket = new URLSearchParams(location.hash.slice(1)).get('handoff');
  if (ticket) {
    showStatus(status, 'Finishing sign-in…');
    pages.finish(ticket, code).catch(error => showStatus(status, error.message));
  }
  if (params.get('notice') === 'guest') pages.guest(code);
}

const notices = {
  provider: 'Social login is waiting for provider setup. You can try email or continue as a guest.',
  callback: 'We couldn’t finish logging you in. Try again from the browser where you started.'
};
if (Object.hasOwn(notices, params.get('notice'))) showStatus(status, notices[params.get('notice')]);

fetch(pages?.providers || '/auth/providers').then(response => response.ok ? response.json() : null).then(providers => {
  if (!providers) return;
  for (const button of socialForm.querySelectorAll('button')) {
    if (!providers[button.value]) button.setAttribute('aria-disabled', 'true');
  }
}).catch(() => {});

socialForm.addEventListener('submit', event => {
  const button = event.submitter;
  if (busy || !button) {
    event.preventDefault();
    return;
  }
  if (button.getAttribute('aria-disabled') === 'true') {
    event.preventDefault();
    showStatus(status, button.textContent.trim() + ' is waiting for setup.');
    return;
  }
  if (pages) {
    event.preventDefault();
    startPages('login', button.value);
  }
});

emailForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (pages) return startPages(mode);
  if (busy) return;
  busy = true;
  emailButton.disabled = true;
  for (const button of modeButtons) button.disabled = true;
  showStatus(status, mode === 'signup' ? 'Creating your account…' : 'Logging in…');
  try {
    const response = await fetch('/auth/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailForm.elements.email.value, password: password.value, code, pagesChallenge })
    });
    const result = await response.json();
    if (!response.ok) {
      showStatus(status, result.error || 'Account access is temporarily unavailable.');
      return;
    }
    password.value = '';
    if (result.verify) {
      showStatus(status, 'Check your email for a confirmation link, then return here to log in.');
    } else {
      continueAt(result.next, code ? '/live.html?code=' + code : '/');
    }
  } catch {
    showStatus(status, 'Connection interrupted. Try again.');
  } finally {
    busy = false;
    emailButton.disabled = false;
    for (const button of modeButtons) button.disabled = false;
  }
});

adminForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (pages) return startPages('admin');
  const button = adminForm.querySelector('button');
  const adminStatus = document.querySelector('#admin-status');
  button.disabled = true;
  showStatus(adminStatus, '');
  try {
    const response = await fetch('/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminForm.elements.password.value, pagesChallenge, code })
    });
    if (response.ok) {
      adminForm.reset();
      const result = await response.json();
      continueAt(result.next || '/', '/');
      return;
    }
    showStatus(adminStatus, (await response.json()).error || 'Could not log in as admin.');
  } catch {
    showStatus(adminStatus, 'Connection interrupted. Try again.');
  } finally {
    button.disabled = false;
  }
});

if (pagesChallenge && ['google', 'github'].includes(params.get('provider'))) {
  const provider = socialForm.querySelector('button[value="' + params.get('provider') + '"]');
  if (provider) socialForm.requestSubmit(provider);
}
