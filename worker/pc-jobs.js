// The device credential belongs only to Moodrobe. ChatGPT sign-in stays on the owner's PC.
import {validPhoto,validSchedule} from './stylist.js';
import {serveWorkTools} from './work-tools.js';
import {workEventMethod,workSubscription,sendWorkEvent} from './work-events.js';
const prefix='personal-pc/v1/';
const ttl=2*60*60*1000;
const queueFor=kind=>['try-on','model-portrait'].includes(kind)?'image':'analysis';
const validId=/^\d{13}-[0-9a-f-]{36}$/;
const fresh=id=>validId.test(id)&&Date.now()<Number(id.slice(0,13))+ttl;
const privateHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(obj,status=200)=>Response.json(obj,{status,headers:privateHeaders});
const error=(message,status)=>json({error:message},status);
const missing=()=>error('요청을 찾을 수 없거나 만료됐어요.',404);
const key=(part,id)=>prefix+part+'/'+id;
const once=()=>new Headers({'If-None-Match':'*'});
const styleNames=['미니멀','클래식','시티보이','스트릿','고프코어','꾸안꾸'];

export function textForm(body) {
 const form=new FormData(), parts=[body.instructions];
 if(typeof body.input==='string')parts.push(body.input);
 else for(const message of body.input)for(const part of message.content){
  if(part.type==='input_text')parts.push(part.text);
  if(part.type==='input_image'){
   const data=Uint8Array.from(atob(part.image_url.split(',')[1]),c=>c.charCodeAt(0));
   form.append('image[]',new Blob([data],{type:'image/jpeg'}),'reference.jpg');
   parts.push('[Reference image '+form.getAll('image[]').length+']');
  }
 }
 form.set('prompt',parts.join('\n'));
 form.set('schema',JSON.stringify(body.text.format.schema));
 return form;
}
export function workChatUrl(env) {
 const url=env.MOODROBE_WORK_CHAT_URL||'';
 return /^https:\/\/chatgpt\.com\/c\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(url)?url:null;
}
export async function create(bucket, owner, kind, form, constraints, chat, ctx) {
 const id=Date.now()+'-'+crypto.randomUUID(), packet=new Response(form);
 const lane=queueFor(kind),sub=chat?await workSubscription(bucket,owner,lane):null;
 // Advice IDs can be long; keep the allowlist out of R2's size-limited custom metadata.
 if(constraints)await bucket.put(key('rules',id),JSON.stringify(constraints));
 try{await bucket.put(key('pending',id),await packet.arrayBuffer(),{httpMetadata:{contentType:packet.headers.get('content-type')},customMetadata:{owner,kind,...(chat?{runner:'work-chat'}:{}),...(sub?{delivery:'event'}:{})}});}
 catch(e){if(constraints)await bucket.delete(key('rules',id));throw e;}
 if(sub){
  const dispatch=async()=>{
   if(!await sendWorkEvent(bucket,owner,lane,id,sub.id))await bucket.put(key('dispatch-failed',id),'');
  };
  if(ctx?.waitUntil)ctx.waitUntil(dispatch());else await dispatch();
 }
 return json({id,expiresAt:Number(id.slice(0,13))+ttl,...(chat&&!sub?{chatUrl:chat}:{})},201);
}
async function authenticated(req,digest) {
 const token=req.headers.get('X-Moodrobe-Device')||'';
 if(!/^[0-9a-f]{64}$/.test(token)||!digest||req.headers.has('Origin'))return false;
 const proof=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 return Array.from(new Uint8Array(proof),n=>n.toString(16).padStart(2,'0')).join('')===digest;
}
const purge=(bucket,id)=>bucket.delete(['pending','result','rules','lease','upload','dispatch-failed'].map(p=>key(p,id)));
async function next(bucket,lane,ready) {
 // An older paired PC must never claim new jobs with its Codex runner.
 if(!['image','analysis'].includes(lane))return new Response(null,{status:204,headers:privateHeaders});
 const health=prefix+'device-online/'+lane,beat=await bucket.head(health);
 if(!beat||beat.customMetadata.ready!==ready||Date.now()-Number(beat.customMetadata.at)>60000)await bucket.put(health,'',{customMetadata:{at:String(Date.now()),ready}});
 let cursor;
 do{
  const list=await bucket.list({prefix:key('pending',''),limit:64,include:['customMetadata'],cursor});
  for(const obj of list.objects){
   const id=obj.key.split('/').pop();
   if(!fresh(id)){await purge(bucket,id);continue;}
   if(await bucket.head(key('result',id))){await bucket.delete(obj.key);continue;}
   const meta=obj.customMetadata||(await bucket.head(obj.key))?.customMetadata;
   if(!meta||meta.runner==='work-chat'||queueFor(meta.kind)!==lane)continue;
   const lease=await bucket.head(key('lease',id));
   if(lease?.customMetadata?.lane===lane)return json({id});
   if(lease){
    // Drain requests that were leased just before the runner migration.
    if(Date.now()-Number(lease.customMetadata?.at||0)<18*60*1000)continue;
    await bucket.delete(key('lease',id));
   }
   const lock=await bucket.put(key('lease',id),'',{onlyIf:once(),customMetadata:{lane}});
   if(lock)return json({id});
  }
  cursor=list.truncated?list.cursor:null;
 }while(cursor);
 return new Response(null,{status:204,headers:privateHeaders});
}
export async function cleanup(bucket) {
 for(const part of ['result','pending','rules','lease','upload','dispatch-failed']){
  const page=await bucket.list({prefix:key(part,''),limit:70});
  const old=page.objects.filter(o=>!fresh(o.key.split('/').pop()));
  if(old.length)await bucket.delete(old.map(o=>o.key));
 }
}
async function finish(bucket,id,job,status,data,type){
 await bucket.put(key('result',id),data,{onlyIf:once(),httpMetadata:{contentType:type},customMetadata:{...job.customMetadata,status}});
 await bucket.delete(['pending','lease','rules','upload'].map(p=>key(p,id)));
}
function validText(kind,data,rules) {
 if(!data||typeof data!=='object')return false;
 if(kind==='garment')return (!rules?.photo||validPhoto(data))&&styleNames.includes(data.style)&&[data.warmth,data.formality].every(n=>Number.isInteger(n)&&n>=1&&n<=5);
 if(kind==='advice'&&rules?.chat)return validSchedule(data,rules);
 if(kind==='advice'){
  if(!Array.isArray(data.ids)||data.ids.length>6||!rules)return false;
  const cats=data.ids.map(id=>rules.find(r=>r.id===id)?.cat);
  return cats.every(Boolean)&&new Set(cats).size===cats.length&&['상의','하의','신발'].every(c=>cats.includes(c))&&
   typeof data.title==='string'&&data.title.length>0&&data.title.length<=100&&typeof data.reason==='string'&&data.reason.length>0&&data.reason.length<=560;
 }
 if(kind!=='fit-print'||typeof data.matches!=='boolean')return false;
 if(rules?.outfit){
  const angles=['front','side','back'];
  return angles.every(a=>typeof data[a]==='boolean')&&data.matches===angles.every(a=>data[a])&&Object.keys(data).length===4;
 }
 if(data.repair==null)return true;
 const r=data.repair, coords=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&x>=0&&x<=1);
 return Number.isInteger(r.index)&&r.index>=0&&r.index<=1&&coords(r.source,4)&&coords(r.target,4)&&Array.isArray(r.visible)&&r.visible.length===4&&r.visible.every(p=>coords(p,2))&&['light','dark'].includes(r.ink);
}
export async function handle(req,env,owner,bounded,completeImage){
 const path=new URL(req.url).pathname, bucket=env.WARDROBE;
 if(!bucket)return error('작업 저장소에 연결할 수 없어요.',503);
 const device=path.startsWith('/api/pc-device/');
 if(device&&!await authenticated(req,env.MOODROBE_DEVICE_SHA256))return missing();
 if(path==='/api/pc-device/status'&&req.method==='GET'){
  const [image,analysis]=await Promise.all(['image','analysis'].map(lane=>bucket.head(prefix+'device-online/'+lane)));
  const lastSeen=Math.max(Number(image?.customMetadata.at)||0,Number(analysis?.customMetadata.at)||0);
  return json({online:lastSeen>Date.now()-150000,lastSeen,imageReady:image?.customMetadata.ready==='yes',analysisReady:analysis?.customMetadata.ready==='yes'});
 }
 if(path==='/api/pc-device/next'&&req.method==='POST')return next(bucket,req.headers.get('X-Moodrobe-Work-Queue'),req.headers.get('X-Moodrobe-Work-Ready')==='yes'?'yes':'no');
 const match=/^\/api\/(?:pc-device|pc-jobs)\/([^/]+)\/(input|result|failure|started)$/.exec(path);
 if(!match||!fresh(match[1]))return missing();
 const [,id,part]=match;
 if(!device){
  if(!owner||part!=='result'||!['GET','DELETE'].includes(req.method))return missing();
  if(req.method==='DELETE'&&req.headers.get('Origin')!==new URL(req.url).origin)return missing();
  const job=await bucket.head(key('pending',id)),result=await bucket.get(key('result',id));
  if((result||job)?.customMetadata.owner!==owner)return missing();
  if(!result){
   if(job.customMetadata.runner==='work-chat'){
    const lease=await bucket.head(key('lease',id));
    if(job.customMetadata.delivery==='event'){
     if(!lease && await bucket.head(key('dispatch-failed',id)))return error('Work가 요청을 받지 못했어요. 연결을 확인하고 다시 시도해 주세요.',422);
     return json({status:lease?'working':'queued'},202);
    }
    return json({status:lease?.customMetadata?.started==='true'?'working':'queued',chatUrl:workChatUrl(env)},202);
   }
   const [lease,beat]=await Promise.all([bucket.head(key('lease',id)),bucket.head(prefix+'device-online/'+queueFor(job.customMetadata.kind))]);
   const online=Number(beat?.customMetadata.at)>Date.now()-150000;
   return json({status:lease?.customMetadata?.started==='true'?'working':!online?'offline':beat.customMetadata.ready==='yes'?'queued':'work-setup'},202);
  }
  if(req.method==='DELETE'){await purge(bucket,id);return new Response(null,{status:204,headers:privateHeaders});}
  return new Response(result.body,{status:result.customMetadata.status==='failed'?422:200,headers:{...privateHeaders,'Content-Type':result.httpMetadata.contentType}});
 }
 const job=part==='input'?await bucket.get(key('pending',id)):await bucket.head(key('pending',id));
 if(!job) {
  if(req.method==='PUT'&&part!=='input'&&await bucket.head(key('result',id)))return new Response(null,{status:204});
  return missing();
 }
 const lease=await bucket.head(key('lease',id));
 if(!lease||lease.customMetadata?.lane!==req.headers.get('X-Moodrobe-Work-Queue'))return missing();
 if(part==='started'&&req.method==='PUT'){
  if(lease.customMetadata.started!=='true')await bucket.put(key('lease',id),'',{customMetadata:{...lease.customMetadata,started:'true'}});
  return new Response(null,{status:204});
 }
 if(part==='input'&&req.method==='GET')return new Response(job.body,{headers:{...privateHeaders,'Content-Type':job.httpMetadata.contentType,'X-Moodrobe-Kind':job.customMetadata.kind}});
 if(req.method!=='PUT')return missing();
 if(part==='failure'){
  const reason=req.headers.get('X-Moodrobe-Failure');
  const messages={signin:'연결한 PC의 ChatGPT 로그인을 확인해 주세요.',limit:'ChatGPT 사용 한도에 도달했어요. 잠시 뒤 다시 시도해 주세요.'};
  await finish(bucket,id,job,'failed',JSON.stringify({error:messages[reason]||'연결한 PC에서 작업을 완료하지 못했어요. 다시 시도해 주세요.'}),'application/json');
 }else if(part==='result'){
  const kind=job.customMetadata.kind,type=req.headers.get('Content-Type')?.split(';')[0];
  if(kind==='try-on'||kind==='model-portrait'){
   if(!['image/png','image/webp','image/jpeg'].includes(type))return error('사진 형식을 확인해 주세요.',415);
   const data=await(await bounded(req,24*1024*1024)).arrayBuffer();
   if(!completeImage(data,type))return error('완성 파일을 읽을 수 없어요.',422);
   await finish(bucket,id,job,'ready',data,type);
  }else{
   if(type!=='application/json')return error('분석 형식을 확인해 주세요.',415);
   const data=await(await bounded(req,32768)).json();
   const rules=await bucket.get(key('rules',id));
   if(!validText(kind,data,rules?await new Response(rules.body).json():null))return error('분석값을 확인해 주세요.',422);
   await finish(bucket,id,job,'ready',JSON.stringify(data),type);
  }
 }else return missing();
 return new Response(null,{status:204,headers:privateHeaders});
}

const imageLimit=24*1024*1024;
const imageFormat=(bytes,completeImage)=>['image/png','image/jpeg','image/webp'].find(mime=>completeImage(bytes,mime));
const asHex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const digest=value=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)).then(asHex);

// Only the authenticated owner tool receives this write-only grant for one live job.
async function imageUpload(bucket,id,origin){
 const path=key('upload',id);
 let saved=await bucket.get(path),token;
 if(!saved){
  token=asHex(crypto.getRandomValues(new Uint8Array(32)));
  const created=await bucket.put(path,token,{onlyIf:once(),customMetadata:{proof:await digest(token)}});
  if(!created)saved=await bucket.get(path);
 }
 if(saved)token=await new Response(saved.body).text();
 return {url:origin+'/api/work-image/'+id,method:'PUT',headers:{'X-Moodrobe-Result':token},
  instructions:'Upload the generated file as raw binary from your workspace to this exact HTTPS URL with the supplied header and image Content-Type. Do not display the header or put it in a URL. HTTP 204 means Moodrobe received the image. If outbound networking is unavailable use save_image_data with the same completed image.'};
}
export async function receiveWorkImage(req,bucket,bounded,completeImage){
 const url=new URL(req.url),id=url.pathname.slice('/api/work-image/'.length),token=req.headers.get('X-Moodrobe-Result')||'';
 if(!bucket||!fresh(id)||req.method!=='PUT'||req.headers.has('Origin')||!(/^[a-f0-9]{64}$/.test(token)))return missing();
 const grant=await bucket.head(key('upload',id));
 if(!grant||grant.customMetadata.proof!==await digest(token))return missing();
 const job=await bucket.head(key('pending',id));
 if(job?.customMetadata.runner!=='work-chat'||queueFor(job.customMetadata.kind)!=='image')return missing();
 try{
  const bytes=await(await bounded(req,imageLimit)).arrayBuffer(),type=imageFormat(bytes,completeImage);
  if(!type)return error('완성된 이미지가 필요해요.',422);
  await finish(bucket,id,job,'ready',bytes,type);
  return new Response(null,{status:204,headers:privateHeaders});
 }catch(e){return error(e.message==='size'?'24MB 이하의 이미지가 필요해요.':'이미지를 전달하지 못했어요.',e.message==='size'?413:400);}
}

export async function handleWorkMcp(req,env,owner,bounded,completeImage){
 return serveWorkTools(req,bounded,async(name,args)=>{
  const id=args.job_id,bucket=env.WARDROBE;
  const unavailable=()=>{throw Error('요청을 찾을 수 없거나 만료됐어요.');};
  if(!owner||!bucket||!fresh(id))return unavailable();
  const reading=name==='read_request'||name==='read_reference';
  const job=await (reading?bucket.get(key('pending',id)):bucket.head(key('pending',id)));
  if(!job){
   const saved=await bucket.head(key('result',id));
   if(!reading&&saved?.customMetadata.owner===owner&&saved.customMetadata.runner==='work-chat')return '이미 전달됐어요.';
   return unavailable();
  }
  if(job.customMetadata.owner!==owner||job.customMetadata.runner!=='work-chat')return unavailable();
  const image=queueFor(job.customMetadata.kind)==='image';
  if(reading){
   const form=await new Response(job.body,{headers:{'Content-Type':job.httpMetadata.contentType}}).formData();
   const refs=form.getAll('image[]'),mask=form.get('mask');
   if(name==='read_reference'){
    const file=args.index===0?mask:refs[args.index-1];
    if(!(file instanceof Blob))throw Error('해당 참고 사진이 없어요.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    const chunks=[];
    for(let i=0;i<bytes.length;i+=24576)chunks.push(String.fromCharCode(...bytes.subarray(i,i+24576)));
    return [{type:'image',mimeType:file.type,data:btoa(chunks.join(''))}];
   }
   await bucket.put(key('lease',id),'',{onlyIf:once(),customMetadata:{lane:'work-chat',started:'true'}});
   return {kind:job.customMetadata.kind,model:'GPT-6.2 Astra',effort:image?'High':'Extra High',prompt:form.get('prompt'),
    reference_count:refs.length,has_mask:Boolean(mask),size:form.get('size'),schema:image?null:JSON.parse(form.get('schema')),
    ...(image?{image_upload:await imageUpload(bucket,id,new URL(req.url).origin)}:{})};
  }
  if(name==='save_analysis'&&!image){
   const rules=await bucket.get(key('rules',id));
   const data=args.analysis,body=JSON.stringify(data);
   if(!body||new TextEncoder().encode(body).length>32768||!validText(job.customMetadata.kind,data,rules?await new Response(rules.body).json():null))throw Error('요청된 분석 형식과 값을 확인해 주세요.');
   await finish(bucket,id,job,'ready',body,'application/json');
  }else if(name==='save_image_data'&&image){
   const encoded=args.content;
   if(typeof encoded!=='string'||encoded.length>3*1024*1024||!(/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)))throw Error('완성 파일의 Base64 데이터가 필요해요.');
   const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer,type=imageFormat(bytes,completeImage);
   if(!type)throw Error('완성된 이미지를 확인해 주세요.');
   await finish(bucket,id,job,'ready',bytes,type);
  }else if(name==='save_image'&&image){
   const file=args.image;
   if(!file?.file_id)throw Error('완성된 이미지 파일을 선택해 주세요.');
   let url;
   try{url=new URL(file.download_url);}catch{throw Error('read_request의 image_upload로 완성된 파일을 보내 주세요.');}
   if(url.protocol!=='https:'||url.username||url.password||url.port||!(url.hostname.endsWith('.oaiusercontent.com')||url.hostname==='files.openai.com'||(url.hostname==='chatgpt.com'&&url.pathname.startsWith('/backend-api/estuary/content'))))throw Error('ChatGPT에서 생성한 이미지 파일을 전달해 주세요.');
   let res;
   try{res=await fetch(url.href,{redirect:'error',signal:AbortSignal.timeout(30000)});}catch{}
   if(!res?.ok)throw Error('파일 링크를 읽지 못했어요. read_request의 image_upload로 같은 파일을 보내 주세요.');
   const bytes=await(await bounded(res,imageLimit)).arrayBuffer();
   const type=imageFormat(bytes,completeImage);
   if(!type)throw Error('완성된 PNG, JPG 또는 WebP 파일이 필요해요.');
   await finish(bucket,id,job,'ready',bytes,type);
  }else throw Error('이 요청과 결과의 종류가 달라요.');
  return '무드로브에 전달했어요.';
 },(method,params)=>workEventMethod(method,params,env.WARDROBE,owner));
}
