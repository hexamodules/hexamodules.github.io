import {authenticate, currentAccount, signIn} from './auth.js?v=20261031';
const form = document.querySelector('#login-form');
const result = document.querySelector('#login-result');
if (currentAccount()) location.replace('/partners/order/');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled || !form.reportValidity()) return;
  button.disabled = true;
  result.textContent = '';
  try {
    const account = await authenticate(form.elements.email.value, form.elements.password.value);
    form.elements.password.value = '';
    if (!account) {
      result.textContent = 'メールアドレスまたはパスワードが一致しません。';
      form.elements.password.focus();
      return;
    }
    signIn(account);
    location.replace('/partners/order/');
  } catch {
    result.textContent = 'ログインできませんでした。ブラウザの設定をご確認のうえ、もう一度お試しください。';
  } finally { button.disabled = false; }
});
