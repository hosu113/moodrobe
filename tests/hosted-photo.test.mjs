import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {removeExpired} from '../worker/project-photos.js';
import {chatLink} from '../room/hosted-photo.js';

const origin = 'https://studio.test';
const owner = {'oai-authenticated-user-id':'tester','oai-authenticated-user-email':'owner@example.test'};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=','base64');

import {memoryBucket} from './project-photo-bucket.mjs';
function setup() {
  const bucket=memoryBucket(), env={MOODROBE_OWNER_EMAIL:owner['oai-authenticated-user-email'],WARDROBE:bucket};
  function visit(path,method,headers={},body) {
    return worker.fetch(new Request(origin+path,{method,headers,body}),env);
  }
  return {bucket,visit};
}
function portrait() {
  const form=new FormData();
  for (const role of ['back','side','front','faceDetail']) form.set(role,new Blob([role],{type:'image/png'}),role+'.png');
  return form;
}
const projectHeaders={origin,...owner,'X-Moodrobe-Workspace':'project'};

test('project automatically prepares ordered photos, returns the generated image to its owner and clears the job',async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected outbound call');});
  const {visit}=setup();
  const start=await visit('/api/model-portrait','POST',projectHeaders,portrait());
  assert.equal(start.status,201);
  const job=await start.json(), base='/api/project-photos/'+job.id, auth={'X-Moodrobe-Job':job.token};
  const link=chatLink(origin,job);
  assert.equal(link.searchParams.has('path'),false);
  assert.ok(link.searchParams.get('prompt').includes(origin+base+'/'));
  assert.equal((await visit(base+'/result','GET',owner)).status,202);
  const snapshot=await (await visit(base+'/input','GET',auth)).formData();
  assert.deepEqual(await Promise.all(snapshot.getAll('image[]').map(f=>f.text())),['front','side','back','faceDetail']);
  assert.match(snapshot.get('prompt'),/THREE equal vertical columns/);
  const send={...auth,'Content-Type':'image/png'};
  assert.equal((await visit(base+'/result','PUT',send,png.subarray(0,30))).status,422);
  assert.equal((await visit(base+'/result','PUT',send,png)).status,204);
  assert.equal((await visit(base+'/result','PUT',send,png)).status,204);
  assert.equal((await visit(base+'/input','GET',auth)).status,404);
  const result=await visit(base+'/result','GET',owner);
  assert.equal(result.headers.get('Content-Type'),'image/png');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),png);
  assert.equal((await visit(base+'/result','DELETE',{...owner,origin})).status,204);
  assert.equal((await visit(base+'/result','GET',owner)).status,404);
  assert.equal(network.mock.callCount(),0);
});

test('task scopes reject a different request, expired transfers, other users and cross-origin requests',async t=>{
  const {visit,bucket}=setup();
  const denied={...owner,'oai-authenticated-user-email':'member@example.test'};
  assert.equal((await visit('/api/model-portrait','POST',{...projectHeaders,...denied},portrait())).status,403);
  const create=async()=> (await visit('/api/model-portrait','POST',projectHeaders,portrait())).json();
  const a=await create(),b=await create(),base='/api/project-photos/'+a.id;
  assert.notEqual(a.token,b.token);
  for(const headers of [{},owner,{'X-Moodrobe-Job':b.token},{'X-Moodrobe-Job':a.token,origin:'https://other.test'}])
    assert.equal((await visit(base+'/input','GET',headers)).status,404);
  for(const h of [denied,{}, {...owner,'oai-authenticated-user-id':'different-owner'}])
    assert.equal((await visit(base+'/result','GET',h)).status,404);
  assert.equal((await visit(base+'/result','DELETE',{...owner,origin:'https://other.test'})).status,404);
  assert.equal((await visit(base+'/result','PUT',{'X-Moodrobe-Job':b.token,'Content-Type':'image/png'},png)).status,404);
  t.mock.method(Date,'now',()=>Math.max(a.expiresAt,b.expiresAt)+1);
  assert.equal((await visit(base+'/input','GET',{'X-Moodrobe-Job':a.token})).status,404);
  await removeExpired(bucket);
  assert.deepEqual((await bucket.list({prefix:'chatgpt-photo-jobs/',limit:100})).objects,[]);
});

test('a fitting request carries the wearer, garment and protected-pixel mask in the project workspace',async()=>{
  const {visit}=setup(),form=new FormData();
  form.set('identity','personal');form.set('views','triptych');
  form.set('references',JSON.stringify([{kind:'wearer-sheet',angles:['front']},{kind:'model',role:'front'},{kind:'item',cat:'상의',name:'후드',role:'front'}]));
  for(const value of ['wearer','model','garment'])form.append('photo',new Blob([value],{type:'image/png'}),'input.png');
  form.set('mask',new Blob(['mask'],{type:'image/png'}),'mask.png');
  const response=await visit('/api/try-on','POST',projectHeaders,form);
  assert.equal(response.status,201);
  const job=await response.json();
  const data=await (await visit('/api/project-photos/'+job.id+'/input','GET',{'X-Moodrobe-Job':job.token})).formData();
  assert.deepEqual(await Promise.all(data.getAll('image[]').map(f=>f.text())),['wearer','model','garment']);
  assert.equal(await data.get('mask').text(),'mask');
});
