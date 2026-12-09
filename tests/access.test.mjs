import test from 'node:test';
import assert from 'node:assert/strict';
import {encode} from '@auth/core/jwt';
import worker from '../worker/index.js';

const origin='https://studio.test';
const ownerEmail='owner@example.test';
const env={MOODROBE_OWNER_EMAIL:ownerEmail,OPENAI_API_KEY:'test-only'};
const native=(id,email)=>({'oai-authenticated-user-id':id,'oai-authenticated-user-email':email});
const member=native('member','member@example.test');
const owner=native('original',ownerEmail);
const paid=['/api/try-on','/api/advice','/api/garment','/api/model-portrait'];
function visit(path,headers={},settings=env,method='GET'){
 return worker.fetch(new Request(origin+path,{headers:{origin,...headers},method}),settings);
}

test('only the entry page is available before authentication',async()=>{
 for(const method of ['GET','HEAD']){
  assert.equal((await visit('/',{},env,method)).status,200);
  for(const view of ['today','closet','candidates','me']){
   const res=await visit('/studio?view='+view,{},env,method);
   assert.equal(res.status,302);
   const link=new URL(res.headers.get('location'),origin);
   assert.equal(link.origin,origin);
   assert.equal(link.pathname,'/signin-with-chatgpt');
   assert.equal(link.searchParams.get('return_to'),'/studio?view='+view);
   assert.match(res.headers.get('cache-control'),/no-store/);
  }
  assert.equal((await visit('/studio?view=me',owner,env,method)).status,200);
  assert.equal((await visit('/studio?view=me',member,env,method)).status,403);
 }
 const foreign=await visit('/studio?view=https%3A%2F%2Fexample.org%2F');
 assert.equal(new URL(foreign.headers.get('location'),origin).searchParams.get('return_to'),'/studio?view=today');
 for(const path of ['/api/status','/api/session','/room/app.js','/studio-v4.html','/room/personal/views/back.webp'])
  assert.equal((await visit(path)).status,401);
 for(const path of paid)assert.equal((await visit(path,{},env,'POST')).status,401);
 assert.equal((await visit('/api/session',{'oai-authenticated-user-email':ownerEmail})).status,401);
});
test('members have stable separate wardrobes, and only the verified owner can prepare ChatGPT photos',async()=>{
 const scope=async h=>(await (await visit('/api/session',h)).json()).scope;
 assert.equal(await scope(owner),'owner');
 assert.equal((await (await visit('/api/session',owner)).json()).provider,'sites');
 assert.equal(await scope(member),await scope(native('member','new@example.test')));
 assert.notEqual(await scope(member),await scope(native('member2','other@example.test')));
 assert.match(await scope(member),/^[a-f0-9]{64}$/);
 for(const path of paid){
  assert.equal((await visit(path,member,env,'POST')).status,403);
  assert.equal((await visit(path,owner,{},'POST')).status,403);
  assert.equal((await visit(path,{...owner,origin:'https://elsewhere.test'},env,'POST')).status,403);
 }
 assert.deepEqual(await (await visit('/api/status',owner)).json(),{configured:false,imageProvider:'chatgpt-work',role:'owner'});
 assert.deepEqual(await (await visit('/api/status',member)).json(),{configured:false,imageProvider:null,role:'member'});
 for(const method of ['GET','HEAD'])assert.equal((await visit('/room/personal/views/side.webp',member,env,method)).status,403);
 assert.match(await (await visit('/room/personal/generated-views.js',member)).text(),/generatedView=\(\)=>null/);
});
test('Naver requires a configured provider and its authenticated accounts always get the member role',async()=>{
 const settings={...env,NAVER_CLIENT_ID:'test-client',NAVER_CLIENT_SECRET:'test-client-secret',MOODROBE_AUTH_SECRET:'a'.repeat(48)};
 assert.equal((await visit('/auth/signin')).status,404);
 const providers=await (await visit('/auth/providers',{},settings)).json();
 assert.equal(providers.naver.callbackUrl,origin+'/auth/callback/naver');
 const salt='__Host-moodrobe-naver';
 const session=await encode({token:{sub:'original',provider:'naver',email:ownerEmail},secret:settings.MOODROBE_AUTH_SECRET,salt});
 const headers={cookie:salt+'='+session};
 assert.deepEqual(await (await visit('/api/status',headers,settings)).json(),{configured:false,imageProvider:null,role:'member'});
 assert.equal((await visit('/api/advice',headers,settings,'POST')).status,403);
 assert.equal((await visit('/api/session',headers,env)).status,401);
});
test('Naver sign-in exchanges the validated state and returns a member session',async t=>{
 const settings={NAVER_CLIENT_ID:'test-client',NAVER_CLIENT_SECRET:'test-secret',MOODROBE_AUTH_SECRET:'k'.repeat(48)};
 const csrf=await visit('/auth/csrf',{},settings);
 const {csrfToken}=await csrf.json();
 const cookie=csrf.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const request=new Request(origin+'/auth/signin/naver',{method:'POST',headers:{origin,cookie},body:new URLSearchParams({csrfToken,callbackUrl:origin+'/'})});
 const result=await worker.fetch(request,settings);
 const location=new URL(result.headers.get('location'));
 assert.equal(location.origin,'https://nid.naver.com');
 assert.equal(location.searchParams.get('redirect_uri'),origin+'/auth/callback/naver');
 assert.ok(location.searchParams.get('state'));
 const state=location.searchParams.get('state');
 const callbacks=result.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const urls=[];
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  urls.push(String(url));
  if(String(url)==='https://nid.naver.com/oauth2.0/token'){
   assert.equal(options.body.get('state'),state);
   assert.equal(options.body.get('client_secret'),settings.NAVER_CLIENT_SECRET);
   return Response.json({access_token:'test-token',token_type:'bearer',expires_in:'3600'});
  }
  assert.equal(String(url),'https://openapi.naver.com/v1/nid/me');
  return Response.json({resultcode:'00',response:{id:'naver-subject'}});
 });
 const callback=await visit('/auth/callback/naver?'+new URLSearchParams({code:'test-code',state}),{cookie:callbacks},settings);
 assert.equal(callback.headers.get('location'),origin+'/');
 assert.equal(urls.length,2);
 const sessionCookie=callback.headers.getSetCookie().find(c=>c.startsWith('__Host-moodrobe-naver='));
 assert.ok(sessionCookie?.includes('HttpOnly'));
 assert.equal((await (await visit('/api/status',{cookie:sessionCookie.split(';')[0]},settings)).json()).role,'member');
});

const portraitRequest=(refs,options=[])=>{
 const form=new FormData();
 for(const [role,type='image/webp'] of refs)form.append(role,new Blob(['fixture'],{type}),role+'.webp');
 for(const [key,value] of options)form.append(key,value);
 return worker.fetch(new Request(origin+'/api/model-portrait',{method:'POST',headers:{origin,...owner},body:form}),env);
};

test('model portraits edit all supplied directions together and infer the missing views',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 for(const roles of [['front'],['front','back'],['back','side','front']]){
  const response=await portraitRequest(roles.map(role=>[role]),roles.length===1?[['wearMask','false']]:[]);
  assert.equal(response.status,200);
  const {prompt,referenceCount,provider}=await response.json();
  assert.equal(provider,'chatgpt-folder');assert.equal(referenceCount,roles.length);
  ['front','side','back'].filter(role=>roles.includes(role)).forEach((role,i)=>assert.ok(prompt.includes('image '+(i+1)+' = '+role)));
  assert.equal(upstream.mock.callCount(),0);
  assert.match(prompt,/no face mask/i);assert.match(prompt,/sweatshirt.*black straight.*white low-top/);
  assert.match(prompt,/Re-render EVERY supplied view/);assert.match(prompt,/arms hanging straight down/);
  assert.match(prompt,/head and neck over the midpoint of the shoulders/);assert.match(prompt,/ear naturally above the shoulder/);
 }
});
test('registration validates front, unique directions and image type before generating',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected paid call')});
 for(const refs of [[],[['back']],[['front'],['front']],[['front'],['unknown']],[['front','text/plain']]]){
  assert.equal((await portraitRequest(refs)).status,400);
 }
 assert.equal(upstream.mock.callCount(),0);
});

test('registration keeps mask choice separate from ordered direction and eye references',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 const refs=[['front'],['back']];
 const {prompt,referenceCount}=await (await portraitRequest(refs,[['wearMask','true'],['faceDetail',new Blob(['eyes'],{type:'image/png'})]])).json();
 assert.equal(referenceCount,3);assert.match(prompt,/Image 3 is a close-up/);assert.match(prompt,/exact eyelid creases/);assert.match(prompt,/same mask in profile/);
 for(const options of [[['wearMask','bad']],[['wearMask','true'],['wearMask','false']],[['faceDetail','text']]]){
  assert.equal((await portraitRequest(refs,options)).status,400);
 }
 assert.equal(upstream.mock.callCount(),0);
});

test('original-photo estimates preserve the photographed mask with only a front reference',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected paid call')});
 const {prompt,referenceCount}=await (await portraitRequest([['front']],[['wearMask','preserve']])).json();
 assert.equal(referenceCount,1);assert.match(prompt,/if the person wears a mask keep the same shape/);assert.match(prompt,/otherwise leave the face uncovered/);
 assert.equal(upstream.mock.callCount(),0);
});
