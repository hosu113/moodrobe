// One revision per saved item, never a whole-browser overwrite.
const encoder=new TextEncoder();
async function digest(text){
 const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(text));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
function entries(state){
 const rows=new Map();
 const add=(section,key,value)=>rows.set(section+'/'+key,{section,key,value});
 for(const key of Object.keys(state.edits))add('garments',key,{shelf:'stock',edits:state.edits[key]});
 for(const [shelf,items] of [['owned',state.userItems],['candidate',state.candidates]])
  for(const item of items)add('garments',item.id,{shelf,item,edits:state.edits[item.id]});
 for(const key of state.hidden)add('garments',key,{shelf:'hidden'});
 for(const section of ['models','saved'])for(const item of state[section])add(section,item.id,item);
 for(const section of ['photos','history','days'])for(const [key,item] of Object.entries(state[section]))add(section,key,item);
 for(const key of ['profile','sampleSettings','hairByGender','appearance','fastFit','legacyCount'])
  if(state[key]!=null)add('settings',key,state[key]);
 add('settings','location',{location:state.location,autoLocation:state.autoLocation});
 return rows;
}
// A source image can occur several times in one model, album entry or outfit.
function encode(row){
 const images=[],refs=new Map();
 const value=JSON.parse(JSON.stringify(row.value,(_,v)=>{
  if(typeof v!=='string'||!v.startsWith('data:image/'))return v;
  if(!refs.has(v))refs.set(v,images.push(v)-1);
  return {$wardrobeImage:refs.get(v)};
 }));
 return {section:row.section,key:row.key,value,images};
}
function decode({section,key,value,images}){
 const data=JSON.parse(JSON.stringify(value),(k,v)=>{
  if(['__proto__','prototype','constructor'].includes(k))throw Error('input');
  if(!Number.isInteger(v?.$wardrobeImage))return v;
  const src=images[v.$wardrobeImage];
  if(!src)throw Error('input');
  return src;
 });
 return {section,key,value:data};
}
function apply(state,{section,key,value}){
 if(section==='garments'){
  state.userItems=state.userItems.filter(x=>x.id!==key);
  state.candidates=state.candidates.filter(x=>x.id!==key);
  state.hidden=state.hidden.filter(id=>id!==key);
  delete state.edits[key];
  if(value?.edits)state.edits[key]=value.edits;
  if(value?.shelf==='hidden')state.hidden.push(key);
  if(value?.shelf==='owned')state.userItems.unshift(value.item);
  if(value?.shelf==='candidate')state.candidates.unshift(value.item);
 }else if(section==='models'||section==='saved'){
  state[section]=state[section].filter(x=>x.id!==key);
  if(value)state[section].unshift(value);
 }else if(section==='settings'){
  if(key==='location'){state.location=value.location;state.autoLocation=value.autoLocation;}
  else if(value===null)delete state[key];
  else state[key]=value;
 }else if(value===null)delete state[section][key];
 else state[section][key]=value;
}
function preferExistingLocal(section,key,local,remote){
 if(!local||!remote)return false;
 if(section==='settings'&&key==='profile')return local.modelId&&local.modelId!=='sample'&&remote.modelId==='sample';
 if(section==='settings'&&key==='location')return !local.autoLocation&&remote.autoLocation;
 if(section==='days'){
  const manual=d=>!d.automatic||d.moodExplicit||d.plan?.length||d.comment||d.manualWeather||d.locks?.length;
  return manual(local)&&!manual(remote);
 }
 if(section==='photos')return local.at>remote.at;
 return false;
}
export function createWardrobeSync({state,account,persist,refresh,status,request=fetch,archive=async()=>{},canDeletePhoto=()=>true}){
 let running,timer,generation=0,again=false,clean=false;
 async function api(params,body){
  const headers={'x-wardrobe-account':account};
  if(body)headers['content-type']='application/json';
  const res=await request('/api/wardrobe?'+new URLSearchParams(params),{
   method:body?'POST':'GET',body,headers,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(90000)
  });
  if(!res.ok)throw Error(({401:'auth',403:'auth',413:'large',409:'conflict'})[res.status]||'retry');
  return res;
 }
 async function pass(){
  const start=generation;
  if(state.cloudSync&&state.cloudSync.account!==account)throw Error('auth');
  const {seen}=state.cloudSync??={account,seen:{}};
  const remote=new Map();
  let cursor;
  do{
   const page=await (await api(cursor?{cursor}:{})).json();
   for(const item of page.items)remote.set(item.id,item.etag);
   cursor=page.cursor;
  }while(cursor);
  if(start!==generation)return;
  if(clean&&remote.size===Object.keys(seen).length&&Object.values(seen).every(s=>remote.get(s.id)===s.etag))return;
  clean=false;
  const rows=entries(state),incoming=[],updates={},toSend=[];
  let conflict=false;
  for(const label of new Set([...rows.keys(),...Object.keys(seen)])){
   if(start!==generation)return;
   const known=seen[label],id=known?.id||await digest(label);
   const etag=remote.get(id);
   remote.delete(id);
   const at=label.indexOf('/'),section=label.slice(0,at),key=label.slice(at+1);
   const row=rows.get(label)||{section,key,value:null};
   const hash=row.value===null?'-':await digest(JSON.stringify(encode(row)));
   const changed=hash!==known?.hash;
   if(!etag&&known)throw Error('retry'); // missing objects are never interpreted as deletions
   if(etag&&(etag!==known?.etag||(section==='photos'&&!row.value&&!canDeletePhoto()&&known?.hash!=='-'))){
    incoming.push({id,label,row,hash,known,changed});
   }else if(changed)toSend.push({id,label,row,hash,etag});
  }
  for(const id of remote.keys())incoming.push({id});
  // Stage reads before changing the visible wardrobe. If a user edits while
  // downloading, retry against their latest local changes.
  const pulled=[],keepLooks=[];
  for(const item of incoming){
   if(start!==generation)return;
   const result=await api({id:item.id}),etag=result.headers.get('x-wardrobe-etag');
   const row=decode(await result.json()),label=row.section+'/'+row.key;
   if(!etag||await digest(label)!==item.id)throw Error('retry');
   const hash=row.value===null?'-':await digest(JSON.stringify(encode(row)));
   if(!item.known&&preferExistingLocal(row.section,row.key,item.row?.value,row.value)){
    toSend.push({...item,etag});continue;
   }
   if(item.hash!==hash){
    if(item.known&&item.changed)conflict=true;
    // One date has only one worn slot. Retain a different offline look in Favorites.
    if(row.section==='history'&&row.value&&item.changed&&item.row?.value&&item.row.value.id!==row.value.id)
     keepLooks.push(item.row.value);
    pulled.push(row);
   }
   updates[label]={id:item.id,etag,hash};
  }
  if(start!==generation)return;
  for(const row of pulled)apply(state,row);
  for(const look of keepLooks){
   if(!state.saved.some(s=>s.id===look.id||s.key&&s.key===look.key)){
    state.saved.unshift(look);
    again=true;
   }
  }
  if(pulled.length){
   for(const row of pulled)if(row.section==='photos'){
    try{await archive(row.key,row.value);}catch{throw Error('local');}
   }
   refresh(pulled);
  }
  Object.assign(seen,updates);
  if(Object.keys(updates).length&&!await persist())throw Error('local');
  let dirty=false;
  try{
   for(const {id,label,row,hash,etag} of toSend){
    if(start!==generation)return;
    const record=encode(row);
    if(hash!=='-'&&await digest(JSON.stringify(record))!==hash){again=true;return;}
    if(start!==generation)return;
    const body=JSON.stringify({version:etag||null,record});
    const saved=await (await api({id},body)).json();
    seen[label]={id,etag:saved.etag,hash};
    dirty=true;
   }
  }finally{if(dirty&&!await persist())throw Error('local');}
  clean=!again&&start===generation;
  if(conflict)return 'conflict';
 }
 function run(){
  if(!account)return;
  clearTimeout(timer);
  if(running){again=true;return running;}
  status('syncing');
  running=(async()=>{
   let result,retries=0;
   try{
    do{
     again=false;
     const start=generation;
     try{result=await pass();}
     catch(e){if(e.message!=='conflict'||++retries>2)throw e;again=true;}
     if(start!==generation)again=true;
    }while(again);
    status(result||'synced');
   }catch(e){
    clean=false;
    status(['auth','large','local'].includes(e.message)?e.message:'retry');
   }finally{running=null;}
  })();
  return running;
 }
 function schedule(){
  if(!account)return;
  clean=false;generation++;
  clearTimeout(timer);
  if(!running){status('pending');timer=setTimeout(run,700);}
 }
 return {run,schedule};
}
