const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const validId=id=>/^[a-f0-9]{64}$/.test(id);
const maxBytes=20*1024*1024;
const sections=new Set(['garments','models','saved','history','photos','days','settings']);
const settings=new Set(['profile','location','sampleSettings','hairByGender','appearance','fastFit','legacyCount']);
function validate(ok){if(!ok)throw new TypeError('Invalid account record')}
async function checkRecord(id,record){
 const {section,key,value,images}=record;
 validate(sections.has(section)&&typeof key==='string'&&key.length>0&&key.length<=4096);
 validate(!Object.hasOwn(Object.prototype,key)&&key!=='prototype'&&Array.isArray(images));
 validate(images.every(src=>typeof src==='string'&&/^data:image\/(?:webp|png|jpeg|jpg|avif|gif);base64,/i.test(src)));
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(section+'/'+key));
 validate(id===Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join(''));
 if(section==='settings')validate(settings.has(key));
 if(value===null){
  validate(!images.length&&!(section==='settings'&&['location','profile'].includes(key)));return;
 }
 if(section==='settings'){
  if(key==='appearance')validate(['dark','light'].includes(value));
  if(key==='profile'||key==='location')validate(value&&typeof value==='object');
  return;
 }
 validate(value&&typeof value==='object'&&!Array.isArray(value));
 if(section==='garments'){
  validate(['owned','candidate','hidden','stock'].includes(value.shelf));
  if(['owned','candidate'].includes(value.shelf))validate(value.item?.id===key&&typeof value.item.name==='string');
 }
 if(['saved','models'].includes(section))validate(value.id===key);
 if(section==='days')validate(Array.isArray(value.ids)&&Array.isArray(value.locks));
 if(['saved','history'].includes(section))validate(Array.isArray(value.items)&&value.profile);
}

// Authentication happens in the worker. No client value can select a different account.
export async function wardrobe(req,bucket,account,bounded){
 const url=new URL(req.url),id=url.searchParams.get('id');
 if(req.headers.get('x-wardrobe-account')!==account)return reply({error:'session'},403);
 if(req.method!=='GET'&&req.method!=='POST')return reply({error:'method'},405);
 if(req.method==='POST'&&req.headers.get('origin')!==url.origin)return reply({error:'origin'},403);
 if(!bucket)return reply({error:'storage'},503);
 const prefix='wardrobe/v1/'+account+'/';
 try{
  if(req.method==='GET'&&id===null){
   const result=await bucket.list({prefix,limit:500,cursor:url.searchParams.get('cursor')||undefined});
   return reply({items:result.objects.map(obj=>({id:obj.key.slice(prefix.length),etag:obj.etag})),
    cursor:result.truncated?result.cursor:null});
  }
  if(!validId(id))return reply({error:'id'},400);
  const key=prefix+id;
  if(req.method==='GET'){
   const obj=await bucket.get(key);
   if(!obj)return reply({error:'missing'},404);
   return new Response(obj.body,{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','x-wardrobe-etag':obj.etag}});
  }
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return reply({error:'format'},415);
  let version,record;
  try{
   const data=await (await bounded(req,maxBytes)).json();
   version=data.version;
   validate(version===null||typeof version==='string'&&/^[a-f0-9-]{16,80}$/i.test(version));
   record=data.record;
   await checkRecord(id,record);
   record={section:record.section,key:record.key,value:record.value,images:record.images};
  }catch(e){return reply({error:'input'},e.message==='size'?413:400)}
  // An item moves shelves under a single key. A tombstone prevents a stale PC from restoring it.
  const onlyIf=version?{etagMatches:version}:new Headers({'If-None-Match':'*'});
  const saved=await bucket.put(key,JSON.stringify({...record,change:crypto.randomUUID()}),{onlyIf});
  return saved?reply({etag:saved.etag}):reply({error:'conflict'},409);
 }catch{return reply({error:'storage'},503)}
}
