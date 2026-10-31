// Run with Node and Playwright installed. Uses only synthetic accounts and mocked HTTP.
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const {randomBytes} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
(async () => {
 const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
 const context = await browser.newContext();
 const results = new Map(), requests = [], failures = [];
 const token = randomBytes(32).toString('base64url');
 const account = {id:randomBytes(32).toString('base64url'),company:'Example Workshop',name:'Test User',partner:'EW'};
 let used = false, registered = false, receipt;
 await context.route('**/*', async route => {
  const request = route.request(), url = new URL(request.url());
  if (url.hostname === 'script.google.com') {
   if (request.method() === 'POST') {
    const data = JSON.parse(request.postData()); requests.push(data);
    if (data.type === 'partner_order') { receipt = data.receipt; return route.fulfill({body:''}); }
    if (data.type === 'partner_logout') return route.fulfill({body:''});
    let value = {requestId:data.requestId,type:data.type,ok:true};
    if (data.type === 'partner_invite_check' && (data.inviteToken !== token || used)) value = {...value,ok:false,code:'INVALID_INVITE'};
    if (data.type === 'partner_register') { registered=true; used=true; value.account=account; }
    if (data.type === 'partner_login') {
     if (!registered || data.password !== 'test-password-123') value={...value,ok:false,code:'INVALID_CREDENTIALS'};
     else value.account=account;
    }
    if (data.type === 'partner_session') value.account=account;
    assert.equal(Object.hasOwn(data,'responseKey'),false);
    results.set(data.requestId,{requestId:data.requestId,status:'READY',result:value});
    return route.fulfill({body:''});
   }
   assert(!url.href.includes(token)); assert(!url.href.includes(account.id)); assert(!url.href.includes('test-password'));
   if (url.searchParams.get('type') === 'partner_auth_result') assert.match(url.searchParams.get('callback'),/^hexaAccount_[a-f0-9]{32}$/);
   const value=url.searchParams.has('receipt') ? {receipt:url.searchParams.get('receipt'),status:'SENT'} : results.get(url.searchParams.get('requestId'));
   return route.fulfill({contentType:'application/javascript',body:`${url.searchParams.get('callback')}(${JSON.stringify(value)});`});
  }
  if (url.hostname !== 'hexa.test') return route.abort();
  let pathname=decodeURIComponent(url.pathname); if(pathname.endsWith('/')) pathname+='index.html';
  try { const body=await fs.readFile(path.join(root,pathname)); return route.fulfill({body,contentType:({'.html':'text/html','.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg'})[path.extname(pathname)] || 'application/octet-stream'}); }
  catch { return route.fulfill({status:404,body:''}); }
 });
 const page=await context.newPage();
 page.on('pageerror',e=>failures.push(e.message));
 for (const width of [320,390]) {
  await page.setViewportSize({width,height:844});
  for (const route of ['/partners/','/partners/register/']) {
   await page.goto('https://hexa.test'+route);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), `overflow ${width} ${route}`);
  }
 }
 assert.match(await page.locator('#register-result').textContent(),/招待リンクがありません/);
 assert(await page.locator('#register-form fieldset').isDisabled());
 await page.goto('https://hexa.test/partners/register/#invite='+token);
 await page.waitForFunction(()=>!document.querySelector('fieldset').disabled);
 assert.equal(new URL(page.url()).hash,'');
 for (const [key,value] of Object.entries({company:account.company,name:account.name,email:'test@example.invalid',password:'test-password-123'})) await page.locator(`[name=${key}]`).fill(value);
 await page.locator('[type=submit]').click(); await page.waitForURL('**/partners/order/');
 await page.locator('#main').waitFor({state:'visible'});
 assert.match(await page.locator('#account-name').textContent(),/Example Workshop/);
 assert.deepEqual(await page.evaluate(()=>Object.entries(sessionStorage)),[['hexa-partner-session',account.id]]);
 await page.reload(); await page.locator('#main').waitFor({state:'visible'});
 await page.locator('#logout').click(); await page.waitForURL('**/partners/');
 assert.equal(await page.evaluate(()=>sessionStorage.length),0);
 await page.locator('[name=email]').fill('test@example.invalid');
 await page.locator('[name=password]').fill('incorrect'); await page.locator('[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#login-result').textContent.includes('一致しません'));
 await page.locator('[name=password]').fill('test-password-123'); await page.locator('[type=submit]').click();
 await page.waitForURL('**/partners/order/'); await page.locator('#main').waitFor({state:'visible'});
 await page.locator('[name=email]').fill('test@example.invalid');
 await page.locator('[name=reference]').fill('HX-TEST');
 await page.locator('[name=specification]').fill('Synthetic test specification');
 await page.locator('[name=consent]').check();
 await page.locator('[type=submit]').click();
 await page.locator('#completion').waitFor({state:'visible'});
 assert.match(receipt,/^HX-EW[A-F0-9]{8}$/);
 assert.equal(requests.find(x=>x.type==='partner_order').accountId,account.id);
 await page.goto('https://hexa.test/partners/register/#invite='+token);
 await page.waitForFunction(()=>document.querySelector('#register-result').textContent.includes('ご利用いただけません'));
 assert(await page.locator('fieldset').isDisabled());
 assert.deepEqual(failures,[]);
 await browser.close();
 console.log('PASS: registration, fragment removal, reload, logout, wrong password, login, order receipt, used invite, 320/390px, no secrets in GET, plain JSONP');
})().catch(error=>{console.error(error);process.exit(1)});
