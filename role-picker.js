'use strict';

const rolePicker = document.getElementById('role-picker');
const pagesRoles = window.AbhyaasPages;
const roles = window.AbhyaasRole;
const chooserParams = new URLSearchParams(location.search);
const roleCode = chooserParams.get('code') || '';
const continueAsGuest = chooserParams.get('continue') === '1';
const demo = chooserParams.get('demo') === '1' && window.AbhyaasAccount?.demo === true;
const signedIn = !!(pagesRoles?.signedIn?.() || window.AbhyaasAccount?.id || window.AbhyaasAdminActive);
const guestChoice = roles.saved('guest');

if (pagesRoles?.isCode?.(roleCode) || /^\d{6}$/.test(roleCode)) {
  rolePicker.elements.code.value = roleCode;
  document.getElementById('role-login').href = '/login?code=' + encodeURIComponent(roleCode);
}

if (!signedIn && !window.AbhyaasAccount && !guestChoice && !continueAsGuest) {
  roles.redirect('/login');
} else {
  if (demo) rolePicker.elements.experience.value = 'demo';
  if (pagesRoles?.chooseRole) {
    rolePicker.addEventListener('submit', event => {
      event.preventDefault();
      if (event.submitter) pagesRoles.chooseRole(event.submitter.value, roleCode, demo);
    });
  }
  if (continueAsGuest && guestChoice && !signedIn) {
    rolePicker.requestSubmit(rolePicker.querySelector('button[value="' + guestChoice + '"]'));
  }
}
