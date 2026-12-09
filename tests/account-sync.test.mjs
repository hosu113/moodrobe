import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {createWardrobeSync} from '../room/wardrobe-sync.js';

const origin='https://studio.test';
const image=n=>'data:image/png;base64,'+btoa('fixture'+n);
const views={front:image(1),side:image(2),back:image(3)};
const fitKey='personal~photo=1|남성|170|#111|hood@x';
const empty=()=>({userItems:[],candidates:[],models:[],edits:{},hidden:[],saved:[],history:{},photos:{},days:{},
 profile:{modelId:'sample'},appearance:'dark',location:'배방읍',autoLocation:true,legacyCount:0});
function service(){
 const objects=new Map();
 let writes=0;
 const env={WARDROBE:{
  async list({prefix,cursor}){
   const all=[...objects].filter(([key])=>key.startsWith(prefix)).map(([key,v])=>({key,etag:v.etag}));
   const i=Number(cursor||0);
   return {objects:all.slice(i,i+4),truncated:i+4<all.length,cursor:String(i+4)};
  },
  async get(key){return objects.get(key);},
  async put(key,body,{onlyIf}){
   const prior=objects.get(key);
   if(onlyIf instanceof Headers){
    assert.equal(onlyIf.get('if-none-match'),'*');if(prior)return null;
   }else if(prior?.etag!==onlyIf.etagMatches)return null;
   const entry={body,etag:(++writes).toString(16).padStart(32,'0')};
   objects.set(key,entry);return entry;
  }
 }};
 const request=(user,path,options={})=>worker.fetch(new Request(origin+path,{...options,headers:{origin,
  ...(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.test'}:{}),...options.headers}}),env);
 async function device(state=empty(),user='alice'){
  const {wardrobeId:account}=await (await request(user,'/api/session')).json();
  const d={state,account,archive:new Map(),offline:false};
  const sync=createWardrobeSync({state,account,request:(path,opt)=>{
   if(d.offline)throw Error('offline');
   return request(user,path,opt);
  },persist:async()=>true,status:s=>d.status=s,refresh:()=>{},archive:async(k,v)=>d.archive.set(k,v)});
  d.run=()=>sync.run();
  d.save=()=>{sync.schedule();return sync.run();};
  return d;
 }
 return {device,objects,request,writes:()=>writes};
}
test('two PCs merge old closets with models, AI archive, outfits, schedule and settings intact',async()=>{
 const {device,writes}=service(),a=await device(),b=await device();
 const coat={id:'a',name:'coat',photos:[{src:image(4)}],img:image(4)};
 const model={id:'personal',views,img:views.front,estimatedViews:{side:true},figures:{front:{mask:image(5)}}};
 const outfit={id:'saved',profile:{modelId:model.id},items:[coat],archiveKey:fitKey,photos:views};
 Object.assign(a.state,{userItems:[coat],candidates:[{id:'c',name:'pants',decision:'keep'}],models:[model],profile:outfit.profile,
  saved:[outfit],history:{'2026-12-09':outfit},photos:{[fitKey]:{...views,aiFit:true,at:1}},
  days:{'여성/2026-12-08':{ids:['a'],locks:['a'],manualWeather:{feel:12},plan:[{activity:'date'}]}},
  edits:{a:{warmth:4}},hidden:['stock'],appearance:'light',fastFit:true,autoLocation:false,location:'서울',
  sampleSettings:{height:172},hairByGender:{남성:'짧게'}});
 b.state.userItems.push({id:'b',name:'hoodie'});
 await a.run();assert.equal(a.status,'synced');
 await b.run();assert.equal(b.status,'synced');await a.run();
 assert.deepEqual(a.state.userItems.map(i=>i.id).sort(),['a','b']);
 assert.deepEqual(b.state.userItems.find(i=>i.id==='a'),coat);
 for(const field of ['models','profile','hidden','edits','candidates','photos','days','saved','history','appearance','location','autoLocation','fastFit','hairByGender','sampleSettings'])
  assert.deepEqual(b.state[field],a.state[field],field);
 assert.deepEqual(b.archive.get(fitKey),a.state.photos[fitKey]);
 const count=writes();
 await (await device(structuredClone(b.state))).run();
 assert.equal(writes(),count,'no duplicate writes after reopening');
 b.state.userItems.push(b.state.candidates.pop());await b.save();await a.run();
 assert.equal(a.state.candidates.length,0);assert.equal(a.state.userItems.find(i=>i.id==='c').decision,'keep');
});
test('offline retries, independent edits and stale clients do not resurrect deleted records',async()=>{
 const {device}=service(),a=await device(),b=await device();
 a.state.models.push({id:'m',views});a.state.photos[fitKey]=views;
 a.state.candidates.push({id:'new',name:'new'});
 await a.run();await b.run();
 b.offline=true;b.state.userItems.push({id:'x',name:'top'});await b.save();assert.equal(b.status,'retry');
 a.state.models=[];delete a.state.photos[fitKey];a.state.candidates=[];await a.save();
 b.offline=false;await b.run();await a.run();
 assert.equal(b.state.models.length,0);assert.equal(b.archive.get(fitKey),null);assert.equal(b.state.candidates.length,0);
 assert.equal(a.state.userItems[0].id,'x');
 const c=await device();c.state.models.push({id:'m',views});await c.run();assert.equal(c.state.models.length,0);
});
test('no anonymous reads, foreign account selection, stale writes or cross-site mutations',async()=>{
 const {device,objects,request}=service(),a=await device(),b=await device(empty(),'bob');
 a.state.models.push({id:'private',views});await a.run();await b.run();assert.deepEqual(b.state.models,[]);
 const path='/api/wardrobe',headers={'x-wardrobe-account':a.account,'content-type':'application/json'};
 assert.equal((await request(null,path,{headers})).status,401);
 assert.equal((await request('bob',path,{headers})).status,403);
 assert.equal((await request('alice',path,{headers:{...headers,origin:'https://foreign.test'},method:'POST'})).status,403);
 const [key,entry]=[...objects][0],url=path+'?id='+key.split('/').at(-1);
 assert.equal((await request('bob',url,{headers:{...headers,'x-wardrobe-account':b.account}})).status,404);
 const post=version=>request('alice',url,{headers,method:'POST',body:JSON.stringify({version,record:JSON.parse(entry.body)})});
 assert.equal((await post(null)).status,409);
 assert.equal((await post(entry.etag)).status,200);
 assert.equal((await post(entry.etag)).status,409);
 assert.equal((await request('alice',path+'?id=../private',{headers})).status,400);
});
test('concurrent sign-in from two devices keeps both new items',async()=>{
 const {device}=service(),a=await device(),b=await device();
 a.state.userItems.push({id:'1',name:'coat'});b.state.userItems.push({id:'2',name:'shirt'});
 await Promise.all([a.run(),b.run()]);await Promise.all([a.run(),b.run()]);
 for(const d of [a,b])assert.deepEqual(d.state.userItems.map(i=>i.id).sort(),['1','2']);
});

test('two older histories for one date retain both looks and a fresh device restores the account profile',async()=>{
 const {device}=service(),a=await device(),b=await device();
 const day='2026-12-09',make=id=>({id,items:[{id}],profile:{modelId:'sample'},date:day});
 a.state.history[day]=make('first');b.state.history[day]=make('second');
 b.state.profile.modelId='own';b.state.models.push({id:'own',views});
 await a.run();await b.run();await a.run();
 const c=await device();await c.run();
 for(const d of [a,b,c]){
  assert.equal(d.state.history[day].id,'first');
  assert.equal(d.state.saved[0].id,'second');
  assert.equal(d.state.profile.modelId,'own');
 }
});
test('a large repeated front image round trips once without changing its bytes',async()=>{
 const {device,objects}=service(),a=await device(),b=await device();
 const img='data:image/webp;base64,'+'a'.repeat(1024*1024);
 a.state.models.push({id:'example',img,views:{front:img},estimatedViews:views});
 await a.run();await b.run();
 const model=[...objects.values()].map(o=>JSON.parse(o.body)).find(r=>r.section==='models');
 assert.equal(model.images.filter(i=>i===img).length,1);
 assert.deepEqual(a.state.models,b.state.models);
});