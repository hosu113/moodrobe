import {showWorkRequest} from './work-chat.js';
const encoder=new TextEncoder();
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
async function requestKey(url,body) {
  const values=[];
  if (typeof body==='string') values.push(body);
  else for(const [name,value] of body)values.push([name,typeof value==='string'?value:[value.type,await digest(await value.arrayBuffer())]]);
  return 'moodrobe-pc-job:'+await digest(encoder.encode(JSON.stringify([url,values])));
}
function pause(signal) {
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},2500);
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
  });
}
async function photoData(blob) {
  const src=URL.createObjectURL(blob);
  try{const image=new Image();image.src=src;await image.decode();}
  finally{URL.revokeObjectURL(src);}
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
  });
}
export async function hostedPhoto(url,body,upstream,onPhase){
  const signal=upstream||new AbortController().signal;
  signal.throwIfAborted();
  const key=await requestKey(url,body);
  let job,failures=0;
  try{job=JSON.parse(sessionStorage.getItem(key));}catch{}
  const clear=()=>{try{sessionStorage.removeItem(key);}catch{}};
  const picture=typeof body!=='string';
  if(!/^\d{13}-[0-9a-f-]{36}$/.test(job?.id)||!(job.expiresAt>Date.now())){
    const headers={'X-Moodrobe-Workspace':'personal-pc'};
    if(!picture)headers['Content-Type']='application/json';
    const res=await fetch(url,{method:'POST',body,headers,signal});
    if(!res.ok)return res;
    job=await res.json();
    if(!/^\d{13}-[0-9a-f-]{36}$/.test(job?.id)||!(job.expiresAt>Date.now()))throw Error('작업을 등록하지 못했어요.');
    try{sessionStorage.setItem(key,JSON.stringify(job));}catch{}
  }
  const endpoint='/api/pc-jobs/'+job.id+'/result';
  let dismiss;
  try{
  while(Date.now()<job.expiresAt){
    signal.throwIfAborted();
    let res;
    try{res=await fetch(endpoint,{signal,cache:'no-store'});}
    catch(e){if(signal.aborted||++failures>=4)throw e;await pause(signal);continue;}
    if(res.status>=500&&++failures<4){await pause(signal);continue;}
    failures=0;
    if(res.status===202){
      const {status,chatUrl}=await res.json();
      if(chatUrl&&!dismiss)dismiss=showWorkRequest(job.id,chatUrl,picture);
      onPhase?.(['offline','work-setup','working'].includes(status)?status:'queued');
      await pause(signal); continue;
    }
    if(!res.ok){if(res.status===404||res.status===422)clear();return res;}
    onPhase?.('processing');
    const output=picture?{photo:await photoData(await res.blob())}:await res.json();
    signal.throwIfAborted();
    await fetch(endpoint,{method:'DELETE',signal}).catch(()=>{});
    clear();return Response.json(output);
  }
  clear();throw Error('요청의 두 시간이 지났어요. 무드로브에서 다시 요청해 주세요.');
  }finally{dismiss?.();}
}
