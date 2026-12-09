const names = {image:'moodrobe.image.requested', analysis:'moodrobe.analysis.requested'};
const day = 86_400_000;
const encoder = new TextEncoder();
const definitions = Object.entries(names).map(([lane,name]) => ({
  name, description:lane === 'image' ? 'Owner requested a fitting or model image (GPT-6.2 Astra High).' : 'Owner requested outfit advice, clothing analysis or a fitting check (GPT-6.2 Astra Extra High).',
  delivery:['webhook'],
  inputSchema:{type:'object',properties:{},additionalProperties:false},
  payloadSchema:{type:'object',properties:{job_id:{type:'string'}},required:['job_id'],additionalProperties:false}
}));
const key = (owner,name) => 'work-events/v1/'+encodeURIComponent(owner)+'/'+name;
async function stored(bucket,path) {
  const row = await bucket.get(path);
  return row ? new Response(row.body).json() : null;
}
function allowedCallback(raw) {
  const url = new URL(raw);
  // Only first-party ChatGPT callback hosts. Never forward secrets or follow a redirect.
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      url.hostname !== 'connectors.api.openai.com') throw Error('invalid_endpoint');
  return url.href;
}
function decodeSecret(secret) {
  if (typeof secret !== 'string' || !/^whsec_[A-Za-z0-9+/]{32,88}={0,2}$/.test(secret)) throw Error('invalid_secret');
  const bytes = Uint8Array.from(atob(secret.slice(6)),x=>x.charCodeAt(0));
  if (bytes.length < 24 || bytes.length > 64) throw Error('invalid_secret');
  return bytes;
}
async function signedPost(sub,eventId,message) {
  const timestamp = String(Math.floor(Date.now()/1000)), body = JSON.stringify(message);
  const keys = [sub.secret];
  if (sub.previous && sub.rotateUntil > Date.now()) keys.push(sub.previous);
  const signatures = await Promise.all(keys.map(async secret => {
    const hmac = await crypto.subtle.importKey('raw',decodeSecret(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const signature = await crypto.subtle.sign('HMAC',hmac,encoder.encode([eventId,timestamp,body].join('.')));
    return 'v1,'+btoa(String.fromCharCode(...new Uint8Array(signature)));
  }));
  return fetch(allowedCallback(sub.url),{method:'POST',redirect:'manual',signal:AbortSignal.timeout(7000),body,headers:{
    'Content-Type':'application/json','webhook-id':eventId,'webhook-timestamp':timestamp,
    'webhook-signature':signatures.join(' '),'X-MCP-Subscription-Id':sub.id
  }});
}
export async function workEventMethod(method,params,bucket,owner) {
  if (method === 'events/list') return {result:{events:definitions}};
  const invalid = {error:{code:-32602,message:'Invalid event subscription'}};
  if (!owner || !bucket) return {error:{code:-32001,message:'Owner access required'}};
  if (!['events/subscribe','events/unsubscribe'].includes(method)) return {error:{code:-32601,message:'Unknown method'}};
  const {name,delivery,ttlMs} = params || {};
  if (!Object.values(names).includes(name) || Object.keys(params.arguments??{}).length || delivery?.mode !== 'webhook') return invalid;
  const path = key(owner,name);
  let url;
  try {url = allowedCallback(delivery.url);} catch {
    let host='invalid';
    try {
      const target=new URL(delivery.url).hostname;
      if (/^[a-z][a-z.-]{1,90}\.(?:openai\.com|chatgpt\.com)$/.test(target)) host=target;
    } catch {}
    console.warn('Moodrobe callback host rejected',host);
    return invalid;
  }
  const old = await stored(bucket,path);
  if (method === 'events/unsubscribe') {
    if (old?.url === url) await bucket.delete(path);
    return {result:{}};
  }
  try {decodeSecret(delivery.secret);} catch {return invalid;}
  if (ttlMs != null && (!Number.isSafeInteger(ttlMs) || ttlMs < 1)) return invalid;
  if (old && old.url !== url && old.until > Date.now()) return {error:{code:-32602,message:'This owner already has a live subscription for that job type.'}};
  const hash = await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([owner,url,name])));
  const id = 'mr_'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  const sub = {id,url,secret:delivery.secret,until:Date.now()+Math.min(ttlMs??7*day,7*day)};
  const same = old?.id === id;
  if (!same || old.secret !== sub.secret || old.verified < Date.now()-3_600_000) {
    const challenge = crypto.randomUUID();
    let stage='send';
    try {
      const response = await signedPost(sub,'msg_verification_'+crypto.randomUUID(),{type:'verification',challenge});
      stage='response';
      if (!response.ok) {
        console.warn('Moodrobe callback verification HTTP',response.status);
        throw Error();
      }
      const body=await response.text();
      stage='echo';
      const echo=body.trim()===challenge?challenge:JSON.parse(body).challenge;
      if (echo !== challenge) throw Error();
    } catch (error) {
      console.warn('Moodrobe verification failure',stage,error.name);
      return {error:{code:-32015,message:'Callback verification failed',data:{reason:stage==='send'?'connection_failed':'challenge_failed'}}};
    }
    sub.verified = Date.now();
  } else sub.verified = old.verified;
  if (same && old.secret !== sub.secret) {sub.previous=old.secret;sub.rotateUntil=Date.now()+300_000;}
  else if (same && old.rotateUntil > Date.now()) {sub.previous=old.previous;sub.rotateUntil=old.rotateUntil;}
  const saved=await bucket.put(path,JSON.stringify(sub),old?{}:{onlyIf:new Headers({'If-None-Match':'*'})});
  if (!saved) return {error:{code:-32000,message:'Subscription changed; retry'}};
  return {result:{id,refreshBefore:new Date(sub.until).toISOString(),cursor:null,truncated:false}};
}
export async function workSubscription(bucket,owner,lane) {
  const sub = await stored(bucket,key(owner,names[lane]));
  return sub?.until > Date.now() ? sub : null;
}
export async function sendWorkEvent(bucket,owner,lane,id,subscriptionId) {
  const msg={eventId:id,name:names[lane],timestamp:new Date(Number(id.slice(0,13))).toISOString(),data:{job_id:id},cursor:null};
  for (let attempt=0;attempt<3;attempt++) {
    if (attempt) await new Promise(resolve=>setTimeout(resolve,250*2**attempt));
    const sub=await workSubscription(bucket,owner,lane);
    if (sub?.id !== subscriptionId) return false;
    try {
      const response=await signedPost(sub,id,msg);
      if (response.ok) return true;
      if (response.status!==408 && response.status!==429 && response.status<500) return false;
    } catch { /* An uncertain delivery retries with the same event ID. */ }
  }
  return false;
}
