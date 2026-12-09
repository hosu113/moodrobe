import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../worker/index.js';
import {memoryBucket} from './project-photo-bucket.mjs';
import {relayOnce,expireJobs} from '../desktop/pc-worker.mjs';
import {mkdtemp,readFile,writeFile,rm,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const testProject=async t=>{const root=await mkdtemp(join(tmpdir(),'moodrobe-work-test-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;};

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
test('owner Work event subscriptions separately dispatch images and analysis with no manual chat URL', async t=>{
 const {visit,env}=setup();
 env.MOODROBE_WORK_CHAT_URL='https://chatgpt.com/c/00000000-0000-4000-8000-000000000001';
 const events=[],secret='whsec_'+Buffer.alloc(32,8).toString('base64');
 const endpoints={image:'https://connectors.api.openai.com/callback/image',analysis:'https://connectors.api.openai.com/callback/analysis'};
 const rpc=async(method,params,actor=owner)=>(await visit('/mcp',{method:'POST',headers:actor,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
 const net=t.mock.method(globalThis,'fetch',async(url,opt)=>{
  const {createHmac}=await import('node:crypto');
  const mac=createHmac('sha256',Buffer.alloc(32,8)).update([opt.headers['webhook-id'],opt.headers['webhook-timestamp'],opt.body].join('.')).digest('base64');
  assert.equal(opt.headers['webhook-signature'],'v1,'+mac);
  assert.equal(opt.redirect,'manual');
  const event=JSON.parse(opt.body);
  if(event.type==='verification'){
   assert.match(opt.headers['webhook-id'],/^msg_verification_/);
   return Response.json({challenge:event.challenge});
  }
  events.push({url,event});return new Response(null,{status:204});
 });
 const params=lane=>({name:'moodrobe.'+lane+'.requested',arguments:{},delivery:{url:endpoints[lane],mode:'webhook',secret}});
 assert.ok((await rpc('initialize',{})).result.capabilities.events);
 assert.equal((await rpc('events/list',{})).result.events.length,2);
 assert.ok((await rpc('events/subscribe',params('image'),{})).error);
 assert.ok((await rpc('events/subscribe',{...params('image'),delivery:{mode:'webhook',url:'https://example.test/foo',secret}})).error);
 assert.equal(net.mock.callCount(),0);
 for(const lane of ['image','analysis']){
  const p=params(lane),first=await rpc('events/subscribe',p);
  assert.ok(first.result.id);assert.equal((await rpc('events/subscribe',p)).result.id,first.result.id);
 }
 assert.equal(net.mock.callCount(),2);
 const form=new FormData();form.append('front',new Blob(['sample'],{type:'image/png'}),'front.png');
 const image=await(await visit('/api/model-portrait',{method:'POST',headers:flags,body:form})).json();
 const analysis=await(await visit('/api/garment',{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify({name:'니트',cat:'상의',photo:jpg})})).json();
 for(const [i,lane,job] of [[0,'image',image],[1,'analysis',analysis]]){
  assert.equal(job.chatUrl,undefined);assert.equal(events[i].url,endpoints[lane]);
  assert.deepEqual(events[i].event.data,{job_id:job.id});assert.equal(events[i].event.name,params(lane).name);
  assert.deepEqual(await(await visit('/api/pc-jobs/'+job.id+'/result',{headers:owner})).json(),{status:'queued'});
 }
 await rpc('events/unsubscribe',params('analysis'));
 const manual=await(await visit('/api/garment',{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify({name:'니트',cat:'상의',photo:jpg})})).json();
 assert.ok(manual.chatUrl);assert.equal(events.length,2);
});
const advice={comment:'출근',closet:[{id:'a',name:'셔츠',cat:'상의'},{id:'b',name:'바지',cat:'하의'},{id:'c',name:'스니커즈',cat:'신발'}]};
test('all owner analysis actions use the same queue and return validated output without outbound calls',async t=>{
 const network=t.mock.method(globalThis,'fetch',()=>{throw Error('External API call');});
 const {visit,call}=setup(),root=await testProject(t);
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
  assert.equal(await relayOnce(call,root,'image'),false);
  assert.equal(await relayOnce(call,root,'analysis'),true);
  const dir=join(root,'analysis',id),request=JSON.parse(await readFile(join(dir,'request.json'),'utf8'));
  assert.equal(request.kind,kind);assert.equal(request.references.length,imageCount);assert.ok(request.schema);
  assert.equal(request.model,'gpt-6.2-astra');assert.equal(request.reasoning,'xhigh');
  assert.equal((await call('next',{method:'POST'})).status,204);
  await writeFile(join(dir,'result.json'),JSON.stringify(result));
  await relayOnce(call,root,'analysis');await assert.rejects(access(dir));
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
 const {id}=await queued.json();const lane={'X-Moodrobe-Work-Queue':'analysis'};await call('next',{method:'POST',headers:lane});
 const input=await call(id+'/input',{headers:lane});assert.equal(input.headers.get('X-Moodrobe-Kind'),'fit-print');
 const form=await input.formData();assert.equal(form.getAll('image[]').length,5);assert.match(form.get('prompt'),/크루넥 니트/);
 const put=value=>call(id+'/result',{method:'PUT',headers:{...lane,'Content-Type':'application/json'},body:JSON.stringify(value)});
 assert.equal((await put({matches:true,front:true,side:false,back:true})).status,422);
 assert.equal((await put({matches:true,repair:null})).status,422);
 const flagged={matches:false,front:true,side:false,back:true};
 assert.equal((await put(flagged)).status,204);
 assert.deepEqual(await (await visit('/api/pc-jobs/'+id+'/result',{headers:owner})).json(),flagged);
});

test('Work image tasks resume after a relay restart and reject the old Codex runner',async t=>{
 const root=await testProject(t);
 const {visit,call}=setup();const form=new FormData();form.append('front',new Blob(['photo'],{type:'image/png'}),'front.png');
 const res=await visit('/api/model-portrait',{method:'POST',headers:flags,body:form});
 const {id}=await res.json(), path='/api/pc-jobs/'+id+'/result';
 assert.equal((await visit('/api/pc-device/next',{method:'POST',headers:owner})).status,404);
 assert.equal((await visit('/api/pc-device/next',{method:'POST',headers:{origin:'https://other.test','X-Moodrobe-Device':device}})).status,404);
 assert.equal((await call('next',{method:'POST'})).status,204);
 assert.equal(await relayOnce(call,root,'analysis'),false);
 const legacy=await visit('/api/model-portrait',{method:'POST',headers:{...flags,'X-Moodrobe-Workspace':'project'},body:form});
 assert.equal(legacy.status,409);
 assert.equal(await relayOnce(call,root,'image'),true);
 const dir=join(root,'image',id),request=JSON.parse(await readFile(join(dir,'request.json'),'utf8'));
 assert.equal(request.kind,'model-portrait');assert.equal(request.model,'gpt-6.2-astra');assert.equal(request.reasoning,'high');
 assert.equal(await readFile(join(dir,request.references[0]),'utf8'),'photo');
 assert.equal((await call(id+'/input',{})).status,404);
 await writeFile(join(dir,'working'),'1');await relayOnce(call,root,'image');
 assert.equal((await (await visit(path,{headers:owner})).json()).status,'working');
 await writeFile(join(dir,'error.txt'),'Image unavailable');await relayOnce(call,root,'image');
 const failed=await visit(path,{headers:owner});assert.equal(failed.status,422);
 await assert.rejects(access(dir));await expireJobs(root);
 assert.equal((await call('next',{method:'POST'})).status,204);
 assert.equal((await (await call('status',{})).json()).online,true);
});
test('a complete Work PNG is delivered to the owner and removed from the PC after receipt',async t=>{
 const {visit,call}=setup(),root=await testProject(t),form=new FormData();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iWQAAAABJRU5ErkJggg==','base64');
 form.append('front',new Blob([png],{type:'image/png'}),'front.png');
 const res=await visit('/api/model-portrait',{method:'POST',headers:flags,body:form}),{id}=await res.json();
 const path='/api/pc-jobs/'+id+'/result',dir=join(root,'image',id);
 await relayOnce(call,root,'image');
 assert.equal((await (await visit(path,{headers:owner})).json()).status,'work-setup');
 await writeFile(join(root,'image','ready.txt'),'gpt-6.2-astra/high');
 await relayOnce(call,root,'image');
 assert.equal((await (await visit(path,{headers:owner})).json()).status,'queued');
 await writeFile(join(dir,'result.png'),Buffer.from('incomplete'));await relayOnce(call,root,'image');
 await access(join(dir,'retry.txt'));
 await writeFile(join(dir,'result.png'),png);await relayOnce(call,root,'image');
 const ready=await visit(path,{headers:owner});assert.equal(ready.status,200);
 assert.deepEqual(Buffer.from(await ready.arrayBuffer()),png);
 await assert.rejects(access(dir));assert.equal((await visit(path)).status,404);
});

test('invalid suggested IDs cannot be returned by an analysis job',async()=>{
 const {visit,call}=setup();
 const res=await visit('/api/advice',{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify(advice)});
 const {id}=await res.json(),lane={'X-Moodrobe-Work-Queue':'analysis'};await call('next',{method:'POST',headers:lane});
 const wrong=await call(id+'/result',{method:'PUT',headers:{...lane,'Content-Type':'application/json'},body:JSON.stringify({ids:['a','b','other'],title:'x',reason:'y'})});
 assert.equal(wrong.status,422);
});

test('one owner Work chat handles both efforts on demand and returns results without a PC',async t=>{
 const {visit,call,env}=setup();
 const chat='https://chatgpt.com/c/00000000-0000-4000-8000-000000000001';
 env.MOODROBE_WORK_CHAT_URL=chat;delete env.MOODROBE_DEVICE_SHA256;
 const rpc=async(method,params,actor=owner)=>(await visit('/mcp',{method:'POST',headers:actor,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json();
 const tool=async(name,args,actor)=>(await rpc('tools/call',{name,arguments:args},actor)).result;
 assert.equal((await rpc('server/discover',{},{})).result.capabilities.tools.constructor,Object);
 assert.deepEqual((await rpc('tools/list',{},{})).result.tools.map(x=>x.name),['read_request','read_reference','save_analysis','save_image','save_image_data']);
 const a=await (await visit('/api/advice',{method:'POST',headers:{...flags,'Content-Type':'application/json'},body:JSON.stringify(advice)})).json();
 assert.equal(a.chatUrl,chat);
 const job={job_id:a.id},poll=()=>visit('/api/pc-jobs/'+a.id+'/result',{headers:owner});
 assert.deepEqual(await(await poll()).json(),{status:'queued',chatUrl:chat});
 assert.equal((await tool('read_request',job,{})).isError,true);
 assert.equal((await tool('read_request',job,{...owner,'oai-authenticated-user-id':'other','oai-authenticated-user-email':'other@example.test'})).isError,true);
 const read=await tool('read_request',job);
 assert.equal(JSON.parse(read.content[0].text).effort,'Extra High');
 assert.equal((await(await poll()).json()).status,'working');
 const analysis={ids:['a','b','c'],title:'출근 코디',reason:'셔츠 소매를 정리해요.'};
 assert.equal((await tool('save_analysis',{...job,analysis:{ids:[]}})).isError,true);
 assert.equal((await tool('save_analysis',{...job,analysis})).isError,undefined);
 assert.deepEqual(await(await poll()).json(),analysis);
 assert.equal((await tool('read_request',job)).isError,true);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iWQAAAABJRU5ErkJggg==','base64');
 const form=new FormData();form.append('front',new Blob([png],{type:'image/png'}),'front.png');
 const i=await(await visit('/api/model-portrait',{method:'POST',headers:flags,body:form})).json();
 assert.equal(i.chatUrl,chat);assert.notEqual(i.id,a.id);
 env.MOODROBE_DEVICE_SHA256=digest;
 assert.equal((await call('next',{method:'POST',headers:{'X-Moodrobe-Work-Queue':'image'}})).status,204);
 const img={job_id:i.id};
 assert.equal(JSON.parse((await tool('read_request',img)).content[0].text).effort,'High');
 assert.equal((await tool('read_reference',{...img,index:1})).content[0].data,png.toString('base64'));
 assert.equal((await tool('read_reference',{...img,index:0})).isError,true);
 const net=t.mock.method(globalThis,'fetch',()=>new Response(png,{headers:{'Content-Type':'image/png'}}));
 const save=url=>tool('save_image',{...img,image:{file_id:'test-file',download_url:url}});
 assert.equal((await save('https://example.test/photo')).isError,true);assert.equal(net.mock.callCount(),0);
 assert.equal((await save('https://files.oaiusercontent.com/test')).isError,undefined);
 assert.equal(net.mock.calls[0].arguments[1].redirect,'error');
 const delivered=await visit('/api/pc-jobs/'+i.id+'/result',{headers:owner});
 assert.equal(delivered.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await delivered.arrayBuffer()),png);
 assert.equal((await save('https://files.oaiusercontent.com/test')).isError,undefined);
 assert.equal(net.mock.callCount(),1);
});

test('Work returns existing finished files with a job-scoped upload or an owner tool',async()=>{
 const {visit,env}=setup();env.MOODROBE_WORK_CHAT_URL='https://chatgpt.com/c/00000000-0000-4000-8000-000000000001';
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iWQAAAABJRU5ErkJggg==','base64');
 const form=new FormData();form.append('front',new Blob([png],{type:'image/png'}),'front.png');
 const create=async()=> (await(await visit('/api/model-portrait',{method:'POST',headers:flags,body:form})).json()).id;
 const tool=async(name,args,headers=owner)=>(await(await visit('/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})).json()).result;
 const id=await create(),other=await create();
 assert.equal((await tool('read_request',{job_id:id},{})).isError,true);
 const read=async(id)=>JSON.parse((await tool('read_request',{job_id:id})).content[0].text);
 const {image_upload:grant}=await read(id);await read(other);
 const headers=grant.headers,path=new URL(grant.url).pathname;
 assert.deepEqual((await read(id)).image_upload,grant);
 assert.equal((await visit(path,{method:'PUT',body:png})).status,404);
 assert.equal((await visit(path.replace(id,other),{method:'PUT',headers,body:png})).status,404);
 assert.equal((await visit(path,{method:'PUT',headers:{...headers,Origin:'https://other.test'},body:png})).status,404);
 assert.equal((await visit(path,{method:'PUT',headers,body:'partial'})).status,422);
 assert.equal((await visit(path,{method:'PUT',headers,body:png})).status,204);
 assert.equal((await visit(path,{method:'PUT',headers,body:png})).status,404);
 assert.equal((await tool('save_image_data',{job_id:other,content:png.toString('base64')},{})).isError,true);
 assert.equal((await tool('save_image_data',{job_id:other,content:'YWJj'})).isError,true);
 assert.equal((await tool('save_image_data',{job_id:other,content:png.toString('base64')})).isError,undefined);
 for(const job of [id,other]){
  const result=await visit('/api/pc-jobs/'+job+'/result',{headers:owner});
  assert.equal(result.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await result.arrayBuffer()),png);
 }
});
