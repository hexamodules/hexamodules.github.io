import {currentAccount, restoreAccount, signOut, authMessage} from './auth.js?v=20261031-plain1';
import {ENQUIRY_ENDPOINT} from '../layouts/enquiry-config.js?v=20261007-1850';
import {confirmReceipt} from '../layouts/dealer-enquiry.js?v=20261011-front-shower';

try {
  const account = await restoreAccount();
  if (!account) location.replace('/partners/');
  else { document.querySelector('#session-result').hidden = true; initOrder(account); }
} catch (error) {
  if (error.message === 'INVALID_SESSION') signOut();
  const result = document.querySelector('#session-result');
  result.textContent = authMessage(error) + ' ';
  const link = document.createElement('a');
  link.href = '/partners/'; link.textContent = '法人ログインへ'; result.append(link);
}

function initOrder(account) {
  const main = document.querySelector('#main');
  const form = document.querySelector('#order-form');
  const fields = form.elements;
  const fieldset = form.querySelector('fieldset');
  const result = document.querySelector('#order-result');
  const submit = form.querySelector('[type=submit]');
  let studio = false, pending = false, sent = false, fingerprint = '', receipt = '', createdAt = '';
  document.querySelector('#account-name').textContent = `${account.company}　${account.name} 様`;
  fields.company.value = account.company;
  fields.name.value = account.name;
  fields.partner.value = account.partner;
  main.hidden = false;
  // Only the account ID is stored. Request contents remain in this page's memory.
  window.addEventListener('pageshow', async event => {
    if (event.persisted) {
      main.hidden = true;
      try { if (!await restoreAccount()) throw Error(); }
      catch { location.replace('/partners/'); return; }
    }
    if (!currentAccount()) { main.hidden = true; form.reset(); location.replace('/partners/'); return; }
    main.hidden = false;
    if (!sent) { fields.company.value ||= account.company; fields.name.value ||= account.name; fields.partner.value = account.partner; validate(); }
  });
  window.addEventListener('pagehide', () => { form.reset(); document.querySelector('#entry-reference').value = ''; main.hidden = true; });
  document.querySelector('#logout').addEventListener('click', () => {
    if (pending) return;
    form.reset(); signOut(); main.hidden = true; location.replace('/partners/');
  });
  function validate() {
    fields.customerName.required = studio || !fields.reference.value.trim();
    for (const name of ['company', 'name', 'email', 'specification', 'customerName']) {
      const field = fields[name];
      field.setCustomValidity(field.required && !field.value.trim() ? '入力してください。' : '');
    }
  }
  form.addEventListener('input', validate);
  document.querySelector('#use-reference').addEventListener('click', () => {
    if (pending) return;
    fields.reference.value = document.querySelector('#entry-reference').value.trim();
    studio = false; validate(); fields.reference.focus();
  });
  document.querySelector('#studio-link').addEventListener('click', () => { studio = true; validate(); });
  validate();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || sent) return;
    if (!currentAccount()) { location.replace('/partners/'); return; }
    validate();
    if (!form.reportValidity()) return;
    const order = Object.fromEntries(['company','name','email','phone','reference','customerName','specification','finish','timing','destination','notes'].map(key => [key, fields[key].value.trim()]));
    // Mirror the existing customer envelope; include every detail in the email message too.
    const message = [
      '法人からの見積もり依頼', `会社名: ${order.company}`, `ご担当者名: ${order.name}`,
      `会社コード: ${account.partner}`, `問い合わせ番号: ${order.reference || 'なし'}`,
      `お客様のお名前: ${order.customerName || '問い合わせ番号を参照'}`,
      `仕様の内容:\n${order.specification}`, `仕上げ: ${order.finish}`,
      `希望時期: ${order.timing}`, `納品先: ${order.destination}`, `備考:\n${order.notes}`,
    ].join('\n');
    const body = {type:'partner_order', accountId:account.id, partner:account.partner, dealer:'hexa-direct', lang:'ja',
      customer:{name:order.name,email:order.email,phone:order.phone,region:'',timing:order.timing,message,consent:fields.consent.checked},
      order, source:studio?'studio':'reference', selections:[], images:[], layoutUrl:'https://hexamodules.com/partners/order/'};
    const next = JSON.stringify(body);
    if (next !== fingerprint) {
      fingerprint = next;
      receipt = 'HX-' + account.partner + crypto.randomUUID().slice(0,8).toUpperCase();
      createdAt = new Date().toISOString();
    }
    pending = true; fieldset.disabled = true;
    document.querySelector('#logout').disabled = true;
    submit.textContent = '送信中…'; result.textContent = '受付を確認しています…';
    let timer;
    try {
      if (!ENQUIRY_ENDPOINT.trim()) throw Error('ENDPOINT_UNAVAILABLE');
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(),30000);
      try {
        await fetch(ENQUIRY_ENDPOINT,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain'},body:JSON.stringify({receipt,...body,createdAt}),signal:controller.signal});
      } catch { /* A timed-out request may still have arrived. Check before retrying. */ }
      clearTimeout(timer);
      const status = await confirmReceipt(ENQUIRY_ENDPOINT,receipt);
      sent = ['SENT','PROCESSING','REVIEW_REQUIRED'].includes(status);
      if (sent) {
        document.querySelector('#request-content').hidden = true;
        document.querySelector('#completion').hidden = false;
        document.querySelector('#completion-title').textContent = status === 'SENT' ? '送信完了しました' : '受付状況の確認が必要です';
        document.querySelector('#completion-message').textContent = status === 'SENT'
          ? '内容を確認のうえ、担当者より正式なお見積もりをご連絡いたします。'
          : '受付記録がありますが、メール送信の完了は確認できません。再送せず、受付番号を添えてお問い合わせください。';
        document.querySelector('#receipt-number').textContent = '受付番号: ' + receipt;
        result.textContent = ''; form.reset(); fingerprint = '';
        document.querySelector('#completion').focus();
      } else throw Error('UNCONFIRMED');
    } catch {
      result.textContent = `受付を確認できませんでした（受付番号: ${receipt}）。同じ内容は同じ番号で再試行できます。繰り返し確認できない場合は、この番号を添えてお問い合わせください。`;
    } finally {
      clearTimeout(timer); pending = false; fieldset.disabled = sent;
      document.querySelector('#logout').disabled = false;
      submit.textContent = '見積もり依頼を送信 →';
    }
  });
}
