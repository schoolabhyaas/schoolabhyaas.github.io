'use strict';

const rolePicker = document.getElementById('role-picker');
const pagesRoles = window.AbhyaasPages;
const roleCode = new URLSearchParams(location.search).get('code') || '';
if (pagesRoles?.isCode?.(roleCode) || /^\d{6}$/.test(roleCode)) {
  rolePicker.elements.code.value = roleCode;
  document.getElementById('role-login').href = '/login?code=' + encodeURIComponent(roleCode);
}
if (pagesRoles?.chooseRole) {
  rolePicker.addEventListener('submit', event => {
    event.preventDefault();
    if (event.submitter) pagesRoles.chooseRole(event.submitter.value, roleCode);
  });
}
