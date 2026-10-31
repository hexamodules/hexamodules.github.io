import {ENQUIRY_ENDPOINT} from '../layouts/enquiry-config.js?v=20261007-1850';

const KEY = 'hexa-partner-session';
const ID = /^[A-Za-z0-9_-]{43}$/;
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let cachedAccount = null;
export const newRequestId = () => b64(crypto.getRandomValues(new Uint8Array(32)));

function checkResult(requestId) {
  return new Promise((resolve, reject) => {
    const callback = 'hexaAccount_' + crypto.randomUUID().replace(/-/g, '');
    const script = document.createElement('script');
    const url = new URL(ENQUIRY_ENDPOINT);
    url.searchParams.set('type', 'partner_auth_result');
    url.searchParams.set('requestId', requestId);
    url.searchParams.set('callback', callback);
    url.searchParams.set('_', Date.now());
    let timer;
    const cleanup = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
    window[callback] = value => {
      cleanup();
      if (value?.requestId !== requestId || !['READY', 'PENDING', 'NOT_FOUND'].includes(value.status)) reject(Error('UNAVAILABLE'));
      else resolve(value);
    };
    script.onerror = () => { cleanup(); reject(Error('UNAVAILABLE')); };
    timer = setTimeout(() => { cleanup(); reject(Error('UNAVAILABLE')); }, 8000);
    script.referrerPolicy = 'no-referrer';
    script.src = url.href;
    document.head.append(script);
  });
}

// Credentials travel only in POST bodies. JSONP returns the limited account result over HTTPS.
export async function accountRequest(type, payload, requestId = newRequestId()) {
  if (!ENQUIRY_ENDPOINT || !ID.test(requestId)) throw Error('UNAVAILABLE');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    await fetch(ENQUIRY_ENDPOINT, {method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: {'Content-Type': 'text/plain'}, signal: controller.signal,
      body: JSON.stringify({version: 1, type, requestId, ...payload})});
  } catch { /* POST may have arrived: inspect its result before reporting failure. */ }
  finally { clearTimeout(timer); }
  for (let attempt = 0; attempt < 5; attempt++) {
    let envelope;
    try { envelope = await checkResult(requestId); } catch { /* Retry only the read. */ }
    if (envelope?.status === 'READY') {
      try {
        const value = envelope.result;
        if (value.requestId !== requestId || value.type !== type || typeof value.ok !== 'boolean') throw Error();
        if (!value.ok) throw Object.assign(Error(value.code), {api: true});
        return value;
      } catch (error) { if (error.api) throw error; throw Error('UNAVAILABLE'); }
    }
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 1500));
  }
  throw Error('UNCONFIRMED');
}

function validAccount(account) {
  return account && ID.test(account.id) && ['company', 'name', 'partner'].every(key => typeof account[key] === 'string' && account[key].length > 0)
    && /^[A-Z0-9]{2,12}$/.test(account.partner);
}
export async function authenticate(email, password) {
  return (await accountRequest('partner_login', {email: email.trim().toLowerCase(), password})).account;
}
export function sessionId() {
  try { const id = sessionStorage.getItem(KEY); return ID.test(id || '') ? id : null; } catch { return null; }
}
export function currentAccount() { return cachedAccount?.id === sessionId() ? cachedAccount : null; }
export async function restoreAccount() {
  const id = sessionId();
  if (!id) return null;
  const {account} = await accountRequest('partner_session', {accountId: id});
  if (!validAccount(account) || account.id !== id) throw Error('UNAVAILABLE');
  cachedAccount = account;
  return account;
}
export function signIn(account) {
  if (!validAccount(account)) throw Error('UNAVAILABLE');
  sessionStorage.setItem(KEY, account.id);
  cachedAccount = account;
}
export function signOut() {
  const id = sessionId();
  cachedAccount = null;
  try { sessionStorage.removeItem(KEY); } catch { /* Storage may be disabled. */ }
  if (id) void fetch(ENQUIRY_ENDPOINT, {method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true,
    headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({version: 1, type: 'partner_logout', accountId: id})}).catch(() => {});
}
export function authMessage(error) {
  return ({INVALID_CREDENTIALS: 'メールアドレスまたはパスワードが一致しません。',
    INVALID_INVITE: 'この招待リンクはご利用いただけません。お問い合わせください。',
    EMAIL_EXISTS: 'このメールアドレスは登録済みです。法人ログインをご利用ください。',
    INVALID_INPUT: '入力内容をご確認ください。パスワードは8文字以上で入力してください。',
    RATE_LIMITED: 'しばらく時間をおいてから、もう一度お試しください。',
    UNCONFIRMED: '結果を確認できませんでした。登録を試した方は、まず法人ログインをお試しください。',
    INVALID_SESSION: 'ログインの有効期限が切れました。もう一度ログインしてください。'})[error.message]
    || '通信を確認できませんでした。時間をおいてもう一度お試しください。';
}
