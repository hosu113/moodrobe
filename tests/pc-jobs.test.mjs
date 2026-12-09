import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../worker/index.js';
import {memoryBucket} from './project-photo-bucket.mjs';
import {runOne} from '../desktop/pc-worker.mjs';

const site='https://moodrobe.test';
const owner={'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.test'};
const device='ab'.repeat(32),digest=createHash('sha256').update(device).digest('hex');
const flags={origin:site,...owner,'X-Moodrobe-Workspace':'personal-pc'};
function setup(){
 const env={WARDROBE:memoryBucket(),MOODROBE_DEVICE_SHA256:digest,MOODROBE_OWNER_EMAIL:'owner@example.test'};
 const visit=(path,options={})=>worker.fetch(new Request(site+path,options),env);
 const call=(path,options)=>visit('/api/pc-device/'+path,{...options,headers:{...options.headers,'X-Moodrobe-Device':device}});
 return {visit,call,env};
}
const jpg='data:image/jpeg;base64,YWJj';
const advice={comment:'출근',closet:[{id:'a',name:'셔츠',cat:'상의'},{id:'b',name:'바지',cat:'하의'},{id:'c',name:'스니커즈',cat:'신발'}]};
test('all owner analysis actions use the same queue and return validated output without outbound calls',async t=>{
 const network=t.mock.method(globalThis,'fetch',()=>{throw Error('External API call');});
 const {visit,call}=setup();
 for(const [kind,input,result,imageCount] of [
  ['garment',{name:'패딩',cat:'아우터',photo:jpg},{style:'미니멀',warmth:5,formality:2},1],
  ['advice',advice,{ids:['a','b','c'],title:'출근 코디',reason:'니트를 겹쳐 입어요.'},0],
  ['fit-print',{garments:[{slot:'상의',front:jpg}],worn:jpg},{matches:true,repair:null},2]
 ]){
  const res=await visit('/api/'+kind,{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify(input)});
  assert.equal(res.status,201);
  const {id}=await res.json(),path='/api/pc-jobs/'+id+'/result';
  assert.equal((await visit(path)).status,404);
  assert.equal((await visit(path,{headers:owner})).status,202);
  await runOne(call,'test',async(form,task)=>{
   assert.equal(task,kind);assert.equal(form.getAll('image[]').length,imageCount);assert.ok(form.get('schema'));
   assert.equal((await call('next',{method:'POST'})).status,204);
   return {type:'application/json',body:JSON.stringify(result)};
  });
  assert.deepEqual(await (await visit(path,{headers:owner})).json(),result);
  assert.equal((await visit(path,{method:'DELETE',headers:flags})).status,204);
 }
 assert.equal(network.mock.callCount(),0);
});
test('a completed outfit is checked against product photos in all three angles',async()=>{
 const {visit,call}=setup(),garments=[{slot:'상의',name:'크루넥 니트',photo:jpg},{slot:'아우터',name:'체크 코트',photo:jpg}],views={front:jpg,side:jpg,back:jpg};
 const send=items=>visit('/api/fit-outfit',{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify({garments:items,views})});
 assert.equal((await send([...garments,garments[0]])).status,400);
 const queued=await send(garments);assert.equal(queued.status,201);
 const {id}=await queued.json();await call('next',{method:'POST'});
 const input=await call(id+'/input',{});assert.equal(input.headers.get('X-Moodrobe-Kind'),'fit-print');
 const form=await input.formData();assert.equal(form.getAll('image[]').length,5);assert.match(form.get('prompt'),/크루넥 니트/);
 const put=value=>call(id+'/result',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
 assert.equal((await put({matches:true,front:true,side:false,back:true})).status,422);
 assert.equal((await put({matches:true,repair:null})).status,422);
 const flagged={matches:false,front:true,side:false,back:true};
 assert.equal((await put(flagged)).status,204);
 assert.deepEqual(await (await visit('/api/pc-jobs/'+id+'/result',{headers:owner})).json(),flagged);
});

test('only the paired device claims jobs; errors reach the owner and a second poll cannot claim the job again',async()=>{
 const {visit,call}=setup();const form=new FormData();form.append('front',new Blob(['photo'],{type:'image/png'}),'front.png');
 const res=await visit('/api/model-portrait',{method:'POST',headers:flags,body:form});
 const {id}=await res.json(), path='/api/pc-jobs/'+id+'/result';
 assert.equal((await visit('/api/pc-device/next',{method:'POST',headers:owner})).status,404);
 assert.equal((await visit('/api/pc-device/next',{method:'POST',headers:{origin:'https://other.test','X-Moodrobe-Device':device}})).status,404);
 await runOne(call,'test',async(form,kind)=>{assert.equal(kind,'model-portrait');assert.equal(form.getAll('image[]').length,1);throw Error('limit');});
 const failed=await visit(path,{headers:owner});assert.equal(failed.status,422);assert.match((await failed.json()).error,/한도/);
 assert.equal((await call('next',{method:'POST'})).status,204);
 assert.equal((await (await call('status',{})).json()).online,true);
});
test('invalid suggested IDs cannot be returned by an analysis job',async()=>{
 const {visit,call}=setup();
 const res=await visit('/api/advice',{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify(advice)});
 const {id}=await res.json();await call('next',{method:'POST'});
 const wrong=await call(id+'/result',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:['a','b','other'],title:'x',reason:'y'})});
 assert.equal(wrong.status,422);
});
