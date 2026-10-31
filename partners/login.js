import {authenticate, signIn, authMessage} from './auth.js?v=20261031-plain1';
const form = document.querySelector('#login-form');
const result = document.querySelector('#login-result');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled || !form.reportValidity()) return;
  button.disabled = true;
  result.textContent = 'ログインを確認しています…';
  try {
    const account = await authenticate(form.elements.email.value, form.elements.password.value);
    signIn(account);
    form.reset();
    location.replace('/partners/order/');
  } catch (error) { result.textContent = authMessage(error); }
  finally { form.elements.password.value = ''; button.disabled = false; }
});
window.addEventListener('pagehide', () => form.reset());
