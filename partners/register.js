import {accountRequest, newRequestId, signIn, authMessage} from './auth.js?v=20261031-plain1';
const form = document.querySelector('#register-form');
const fieldset = form.querySelector('fieldset');
const result = document.querySelector('#register-result');
const retry = document.querySelector('#invite-retry');
let token = new URLSearchParams(location.hash.slice(1)).get('invite') || '';
// Remove the invitation from the visible URL/history before making any request.
history.replaceState(null, '', location.pathname);
let pending = false;
let registrationId = newRequestId();
async function validateInvitation() {
  retry.hidden = true;
  fieldset.disabled = true;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    result.textContent = '招待リンクがありません。お問い合わせください。';
    return;
  }
  result.textContent = '招待リンクを確認しています…';
  try {
    await accountRequest('partner_invite_check', {inviteToken: token});
    fieldset.disabled = false;
    result.textContent = '';
  } catch (error) {
    result.textContent = authMessage(error);
    retry.hidden = error.message === 'INVALID_INVITE';
  }
}
retry.addEventListener('click', validateInvitation);
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending || fieldset.disabled) return;
  for (const name of ['company', 'name']) {
    const field = form.elements[name];
    field.setCustomValidity(field.value.trim() ? '' : '入力してください。');
  }
  if (!form.reportValidity()) return;
  pending = true;
  const payload = {inviteToken: token, registrationId,
    company: form.elements.company.value.trim(), name: form.elements.name.value.trim(),
    email: form.elements.email.value.trim().toLowerCase(), password: form.elements.password.value};
  fieldset.disabled = true;
  result.textContent = '登録しています…';
  try {
    const {account} = await accountRequest('partner_register', payload);
    token = '';
    try { signIn(account); }
    catch { result.textContent = '登録が完了しました。ブラウザの保存設定をご確認のうえ、法人ログインをご利用ください。'; return; }
    form.reset();
    location.replace('/partners/order/');
  } catch (error) {
    result.textContent = authMessage(error);
    if (error.message === 'INVALID_INVITE') token = '';
  } finally {
    payload.password = '';
    form.elements.password.value = '';
    pending = false;
    fieldset.disabled = !token;
  }
});
form.addEventListener('input', event => event.target.setCustomValidity(''));
window.addEventListener('pagehide', () => { token = ''; form.reset(); fieldset.disabled = true; });
window.addEventListener('pageshow', event => {
  if (event.persisted) result.textContent = '招待リンクをもう一度開いてください。登録済みの方は法人ログインをご利用ください。';
});
validateInvitation();
