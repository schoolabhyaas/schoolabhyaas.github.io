'use strict';
const pages = window.AbhyaasPages;
const params = new URLSearchParams(location.search);
const code = /^\d{6}$/.test(params.get('code') || '') ? params.get('code') : '';
const $ = selector => document.querySelector(selector);
const emailForm = $('#email-form'), password = $('#password'), emailButton = emailForm.querySelector('button');
const status = $('#account-status'), schoolForm = $('#school-form'), schoolStatus = $('#school-status');
const modeButtons = document.querySelectorAll('[data-mode]'), socialForm = $('.provider-list');
let busy = false, mode = 'login';

function show(element, message) { element.hidden = !message; element.textContent = message; }
function setMode(next) {
  mode = next;
  const signup = mode === 'signup';
  $('#account-title').textContent = signup ? 'Create an account' : 'Log in';
  $('#account-description').textContent = signup ? 'Create a student account to get started.' : 'Practise for class or join a live quiz.';
  password.autocomplete = signup ? 'new-password' : 'current-password';
  password.minLength = signup ? 12 : 1;
  $('#password-hint').hidden = !signup;
  $('#school-login').hidden = signup;
  emailButton.textContent = signup ? 'Sign up with email' : 'Log in';
  const field = emailForm.elements.email;
  field.type = signup ? 'email' : 'text';
  field.placeholder = signup ? 'you@example.com' : 'you@example.com or Roll5';
  $('#email-label').textContent = signup ? 'Email address' : 'Email / Username';
  $('.divider span').textContent = signup ? 'or use email' : 'or use email / username';
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  show(status, '');
}
for (const button of modeButtons) button.addEventListener('click', () => setMode(button.dataset.mode));

const known = {
  invalid_credentials: 'That email or password is not right.', email_not_confirmed: 'Open the confirmation link in your email first.',
  user_already_exists: 'That email already has an account. Choose Log in.', weak_password: 'Choose a longer password.',
  over_email_send_rate_limit: 'Too many confirmation emails were sent. Try again in an hour, or continue with Google.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes and try again.'
};
const explain = error => known[error.code] || (error instanceof TypeError ? 'Could not connect. Check the internet and try again.' : error.message);
async function run(element, message, task) {
  if (busy) return;
  busy = true;
  const buttons = document.querySelectorAll('.account-card button');
  buttons.forEach(b => { b.disabled = true; });
  show(element, message);
  try { await task(); } catch (error) { show(element, explain(error)); }
  finally { busy = false; buttons.forEach(b => { b.disabled = false; }); }
}

$('form[action="/auth/guest"]').addEventListener('submit', event => { event.preventDefault(); pages.guest(code); });
socialForm.addEventListener('submit', event => {
  event.preventDefault();
  const button = event.submitter; if (!button) return;
  if (button.getAttribute('aria-disabled') === 'true') { show(status, button.textContent.trim() + ' is not switched on yet.'); return; }
  run(status, 'Opening sign-in…', () => pages.provider(button.value, code));
});
emailForm.addEventListener('submit', event => {
  event.preventDefault();
  run(status, mode === 'signup' ? 'Creating your account…' : 'Logging in…', async () => {
    const who = emailForm.elements.email.value.trim();
    if (mode === 'login' && !who.includes('@')) return pages.school(who, password.value, code);   // a username such as Roll5 or Class
    const result = await pages.email(mode, who, password.value, code);
    if (result === 'confirm') { password.value = ''; show(status, 'Check your email for a confirmation link, then come back here.'); }
  });
});
schoolForm.addEventListener('submit', event => {
  event.preventDefault();
  run(schoolStatus, 'Logging in…', () => pages.school(schoolForm.elements.username.value, schoolForm.elements.password.value, code));
});
pages.providers().then(on => {
  if (!on) return;
  socialForm.querySelector('[value="azure"]').hidden = !on.azure;   // shows by itself once Microsoft is switched on in Supabase
  if (!on.google) socialForm.querySelector('[value="google"]').setAttribute('aria-disabled', 'true');
}).catch(() => {});

const returning = /access_token|error/.test(location.hash) || params.has('error') || (params.has('code') && !code);
if (returning) run(status, 'Finishing sign-in…', () => pages.finish());
else if (pages.signedIn()) location.replace(code ? '/live.html?code=' + code : '/');
