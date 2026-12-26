'use strict';

const params = new URLSearchParams(location.search);
const pages = window.AbhyaasPages;
const pagesChallenge = !pages && /^[a-f0-9]{64}$/.test(params.get('pages') || '') ? params.get('pages') : '';
const pagesOrigin = 'https://schoolabhyaas.github.io';
const rawCode = params.get('code') || '';
const code = pages?.isCode?.(rawCode) || /^\d{6}$/.test(rawCode) ? rawCode.toUpperCase() : '';
const title = document.querySelector('#account-title');
const description = document.querySelector('#account-description');
const emailForm = document.querySelector('#email-form');
const password = document.querySelector('#password');
const email = emailForm.elements.email;
const cloud = pages?.signedIn ? pages : null;
const displayName = emailForm.elements.displayName;
const emailButton = emailForm.querySelector('button');
const status = document.querySelector('#account-status');
const modeButtons = document.querySelectorAll('[data-mode]');
const socialForm = document.querySelector('.provider-list');
const guestForm = document.querySelector('form[action="/auth/guest"]');
let busy = false;
let mode = 'login';

if (code) document.getElementById('skip-login').href = '/choose-role.html?continue=1&code=' + encodeURIComponent(code);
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
  email.type = signup ? 'email' : 'text';
  document.querySelector('#email-label').textContent = signup ? 'Email address' : 'Email or username';
  document.querySelector('.divider span').textContent = signup ? 'or use email' : 'or use email or username';
  password.autocomplete = signup ? 'new-password' : 'current-password';
  password.minLength = signup ? 12 : 1;
  const askForName = signup && (!pages || cloud) && !!displayName;
  if (displayName) {
    displayName.parentElement.hidden = !askForName;
    displayName.disabled = !askForName;
    displayName.required = askForName;
  }
  document.querySelector('#password-hint').hidden = !signup || (!!pages && !cloud);
  emailButton.textContent = signup ? 'Sign up with email' : 'Log in';
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  showStatus(status, '');
}

for (const button of modeButtons) button.addEventListener('click', () => setMode(button.dataset.mode));
if (pagesChallenge && params.get('mode') === 'signup') setMode('signup');

if (pages && !cloud) {
  for (const field of emailForm.querySelectorAll('input, label')) {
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

if (cloud) {
  guestForm.addEventListener('submit', event => {
    event.preventDefault();
    cloud.guest(code);
  });
  const secretCallback = /(?:^#|&)access_token=|error=/.test(location.hash);
  const returning = secretCallback || params.has('error') || (params.has('code') && !code);
  if (returning) {
    showStatus(status, 'Finishing sign-in…');
    cloud.finish().catch(error => showStatus(status, error.message));
  } else if (cloud.signedIn()) location.replace(code ? '/live.html?code=' + code : '/');
}

const notices = {
  provider: 'Social login is waiting for provider setup. You can try email or continue as a guest.',
  callback: 'We couldn’t finish logging you in. Try again from the browser where you started.'
};
if (Object.hasOwn(notices, params.get('notice'))) showStatus(status, notices[params.get('notice')]);

const providerSettings = cloud ? cloud.providers() : fetch(pages?.providers || '/auth/providers')
  .then(response => response.ok ? response.json() : null);
providerSettings.then(providers => {
  if (!providers) return;
  for (const button of socialForm.querySelectorAll('button')) {
    if (button.value === 'azure') button.hidden = !providers.azure;
    if (!providers[button.value] && button.value !== 'custom:yahoo') button.setAttribute('aria-disabled', 'true');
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
    if (cloud) {
      showStatus(status, 'Opening sign-in…');
      cloud.provider(button.value, code).catch(error => showStatus(status, error.message));
    } else startPages('login', button.value);
  }
});

emailForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (pages && !cloud) return startPages(mode);
  if (busy) return;
  busy = true;
  emailButton.disabled = true;
  for (const button of modeButtons) button.disabled = true;
  showStatus(status, mode === 'signup' ? 'Creating your account…' : 'Logging in…');
  try {
    const who = email.value.trim();
    const username = mode === 'login' && !who.includes('@');
    if (cloud) {
      if (username) await cloud.school(who, password.value, code);
      else if (await cloud.email(mode, who, password.value, code, displayName?.value) === 'confirm') {
        password.value = '';
        showStatus(status, 'Check your email for a confirmation link, then return here to log in.');
      }
      return;
    }
    if (username && who.toLowerCase() !== 'admin') {
      showStatus(status, 'Use your email address to log in.');
      return;
    }
    const response = await fetch(username ? '/admin/login' : '/auth/' + mode, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: who, password: password.value, displayName: mode === 'signup' ? displayName?.value : undefined, code, pagesChallenge })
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
      const target = code ? '/live.html?code=' + code : '/';
      continueAt(result.next || target, target);
    }
  } catch (error) {
    showStatus(status, cloud && !(error instanceof TypeError) ? error.message : 'Connection interrupted. Try again.');
  } finally {
    busy = false;
    emailButton.disabled = false;
    for (const button of modeButtons) button.disabled = false;
  }
});

if (pagesChallenge) {
  const requestedProvider = params.get('provider');
  const button = Array.from(socialForm.querySelectorAll('button')).find(item => item.value === requestedProvider);
  if (button) socialForm.requestSubmit(button);
}
