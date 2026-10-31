import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const source = (await readFile(new URL('../partners/auth.js', import.meta.url), 'utf8')).replace(/^import .*;\n/, "const ENQUIRY_ENDPOINT = 'https://example.invalid/exec';\n");
// Transport must work without Web Crypto's encryption API.
Object.defineProperty(globalThis, 'crypto', {value:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto),randomUUID:webcrypto.randomUUID.bind(webcrypto)}, configurable:true});
globalThis.window = globalThis;
const storage = new Map();
globalThis.sessionStorage = {getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms) => realSetTimeout(fn, ms === 1500 ? 0 : ms);
let envelope, posted, errorCode, mutate=x=>x, logout=false, postFails=false, reads=[], readCount=0, postCount=0, removed=0;
const requestIds = new Set();
const account={id:Buffer.alloc(32,9).toString('base64url'),company:'Example',name:'Test',partner:'EX'};
const inviteToken=Buffer.alloc(32,7).toString('base64url');
globalThis.fetch = async (url, options) => {
 assert.equal(options.method,'POST'); assert.equal(options.mode,'no-cors');
 assert.equal(options.headers['Content-Type'],'text/plain');
 posted=JSON.parse(options.body); postCount++;
 assert.equal(Object.hasOwn(posted,'responseKey'),false);
 if(posted.type==='partner_logout') {
  assert.equal(options.keepalive,true); assert.equal(storage.size,0);
  assert.deepEqual(posted,{version:1,type:'partner_logout',accountId:account.id}); logout=true;return {};
 }
 assert.match(posted.requestId,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(Buffer.from(posted.requestId,'base64url').length,32);
 assert(!requestIds.has(posted.requestId)); requestIds.add(posted.requestId);
 const result={requestId:posted.requestId,type:posted.type,ok:!errorCode,...(errorCode?{code:errorCode}:posted.type==='partner_invite_check'?{}:{account})};
 envelope=mutate({requestId:posted.requestId,status:'READY',result});
 if(postFails) throw Error('Network failed after delivery');
 return {};
};
globalThis.document={createElement:()=>({remove(){removed++;}}),head:{append(script){
 readCount++;
 const url=new URL(script.src);
 assert.deepEqual([...url.searchParams.keys()],['type','requestId','callback','_']);
 assert.equal(url.searchParams.get('type'),'partner_auth_result');
 assert.equal(url.searchParams.get('requestId'),posted.requestId);
 assert.equal(script.referrerPolicy,'no-referrer');
 for(const secret of ['secret-password','test@example.invalid',account.id,inviteToken,posted.registrationId].filter(Boolean)) assert(!url.href.includes(secret));
 const callback=url.searchParams.get('callback');
 assert.match(callback,/^hexaAccount_[a-f0-9]{32}$/);
 const state=reads.shift();
 queueMicrotask(()=>state==='NETWORK_ERROR'?script.onerror():window[callback](state?{requestId:posted.requestId,status:state}:envelope));
}}};
const auth=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
assert.equal(await auth.restoreAccount(),null);
storage.set('hexa-partner-session','dd-01');
assert.equal(await auth.restoreAccount(),null);
const result=await auth.authenticate(' TEST@example.invalid ','secret-password');
assert.deepEqual(result,account);
assert.equal(posted.email,'test@example.invalid'); assert.equal(posted.password,'secret-password');
auth.signIn(result); assert.equal(storage.size,1); assert.equal(auth.currentAccount().id,account.id);
assert.deepEqual(await auth.restoreAccount(),account); assert.equal(posted.accountId,account.id);
for(const code of ['INVALID_CREDENTIALS','INVALID_INVITE','EMAIL_EXISTS','INVALID_INPUT','RATE_LIMITED','INVALID_SESSION','UNAVAILABLE']) {
 errorCode=code; await assert.rejects(auth.accountRequest('partner_invite_check',{inviteToken}),{message:code});
}
errorCode=null;
for(const change of [x=>({...x,requestId:'wrong'}),x=>({...x,status:'UNKNOWN'}),x=>({...x,result:null}),x=>({...x,result:{...x.result,requestId:'wrong'}}),x=>({...x,result:{...x.result,type:'partner_register'}}),x=>({...x,result:{...x.result,ok:'true'}}),x=>({requestId:x.requestId,status:'READY',iv:'old',ciphertext:'old'})]) {
 mutate=change; await assert.rejects(auth.authenticate('x','y'),/UNAVAILABLE|UNCONFIRMED/);
}
mutate=x=>x;
reads=['PENDING','NOT_FOUND','NETWORK_ERROR']; postFails=true;
let before=postCount;
assert.deepEqual(await auth.authenticate('x','y'),account); assert.equal(postCount,before+1);
postFails=false; reads=Array(5).fill('PENDING'); before=postCount;
await assert.rejects(auth.authenticate('x','y'),/UNCONFIRMED/); assert.equal(postCount,before+1);
const registrationId=auth.newRequestId();
for(let i=0;i<2;i++) {
 await auth.accountRequest('partner_register',{inviteToken,registrationId,company:account.company,name:account.name,email:'test@example.invalid',password:'secret-password'});
 assert.equal(posted.registrationId,registrationId); assert.equal(posted.inviteToken,inviteToken);
}
assert.equal((await auth.accountRequest('partner_invite_check',{inviteToken})).ok,true);
auth.signOut(); assert.equal(storage.size,0); assert(logout); assert.equal(auth.currentAccount(),null);
assert.equal(removed,readCount);
assert.equal(Object.keys(globalThis).filter(x=>x.startsWith('hexaAccount_')).length,0);
globalThis.setTimeout=realSetTimeout;
console.log('PASS: plain JSONP without encryption API, response validation, POST-only credentials, random request IDs, polling without repost, registration retry IDs, normalization, session restore/logout keepalive, error codes, legacy ID rejection, callback cleanup');
