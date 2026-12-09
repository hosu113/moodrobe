// Each temporary transfer belongs to one owner and one Sites project's R2 binding.
const prefix = 'chatgpt-photo-jobs/';
const lifetime = 2 * 60 * 60 * 1000;
const pathPattern = /^\/api\/project-photos\/(\d{13}-[0-9a-f-]{36})\/(input|result)$/;
const types = new Set(['image/png', 'image/jpeg', 'image/webp']);
const headers = {'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff'};
const message = (error, status) => Response.json({error}, {status, headers});
const missing = () => message('사진 요청을 찾을 수 없거나 만료됐어요.', 404);
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
async function proof(token) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
}
export async function removeExpired(bucket) {
  const cutoff = Date.now() - lifetime;
  const page = await bucket.list({prefix, limit:100});
  const expired = page.objects.filter(({key}) => Number(key.slice(prefix.length, prefix.length + 13)) < cutoff);
  if (expired.length) await bucket.delete(expired.map(object => object.key));
}

export async function create(bucket, account, form) {
  if (!bucket) return message('프로젝트 사진 저장소를 열 수 없어요.',503);
  const created = Date.now();
  const id = created + '-' + crypto.randomUUID();
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const pack = new Response(form);
  await bucket.put(prefix + id + '/input', await pack.arrayBuffer(), {
    httpMetadata:{contentType:pack.headers.get('content-type')},
    customMetadata:{owner:account, proof:await proof(token)}
  });
  return Response.json({id, token, expiresAt:created + lifetime}, {status:201, headers});
}

export function completeImage(data, type) {
  const bytes = new Uint8Array(data);
  if (bytes.length < 16) return false;
  const tag = (start, length) => String.fromCharCode(...bytes.slice(start,start+length));
  if (type === 'image/png') return bytes[0] === 137 && tag(1,7) === 'PNG\r\n\x1a\n' && tag(bytes.length-8,4) === 'IEND';
  if (type === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217;
  return tag(0,4) === 'RIFF' && tag(8,4) === 'WEBP' && new DataView(data).getUint32(4,true)+8 === bytes.length;
}

export async function handle(req, bucket, account, bounded) {
  const url = new URL(req.url);
  const match = pathPattern.exec(url.pathname);
  if (!match || !bucket) return missing();
  const [,id,part] = match;
  if (Date.now() >= Number(id.slice(0,13)) + lifetime) return missing();
  const input = prefix + id + '/input', result = prefix + id + '/result';
  const method = req.method;
  if (part === 'result' && (method === 'GET' || method === 'DELETE')) {
    if (!account) return missing();
    if (method === 'DELETE' && req.headers.get('Origin') !== url.origin) return missing();
    const pending = await bucket.head(input);
    const output = method === 'GET' ? await bucket.get(result) : await bucket.head(result);
    if ((output || pending)?.customMetadata?.owner !== account) return missing();
    if (method === 'DELETE') {
      // Only acknowledge a completed result; pending inputs expire independently.
      if (!output) return message('사진을 기다리고 있어요.',409);
      await bucket.delete([input,result]);
      return new Response(null,{status:204,headers});
    }
    if (!output) return Response.json({status:'pending'},{status:202,headers});
    return new Response(output.body,{headers:{...headers,'Content-Type':output.httpMetadata.contentType}});
  }

  // The desktop chat receives a short-lived capability for exactly this request.
  const token = /^([a-f0-9]{64})$/.exec(req.headers.get('X-Moodrobe-Job') || '')?.[1];
  if (!token || (req.headers.has('Origin') && req.headers.get('Origin') !== url.origin)) return missing();
  const digest = await proof(token);
  if (part === 'input' && method === 'GET') {
    const job = await bucket.get(input);
    if (job?.customMetadata?.proof !== digest || await bucket.head(result)) return missing();
    return new Response(job.body,{headers:{...headers,'Content-Type':job.httpMetadata.contentType}});
  }
  if (part !== 'result' || method !== 'PUT') return missing();
  const pending = await bucket.head(input);
  const existing = await bucket.head(result);
  if ((existing || pending)?.customMetadata?.proof !== digest) return missing();
  if (existing) return new Response(null,{status:204, headers});
  const type = req.headers.get('Content-Type')?.split(';')[0];
  if (!types.has(type)) return message('PNG, JPG 또는 WebP 사진을 보내 주세요.',415);
  let data;
  try { data = await (await bounded(req,24*1024*1024)).arrayBuffer(); }
  catch (error) { return message('24MB 이하의 완성 사진을 보내 주세요.',error.message === 'size' ? 413 : 400); }
  if (!completeImage(data,type)) return message('완성된 사진 파일을 확인해 주세요.',422);
  await bucket.put(result, data, {onlyIf:new Headers({'If-None-Match':'*'}),customMetadata:pending.customMetadata,httpMetadata:{contentType:type}});
  await bucket.delete(input);
  return new Response(null,{status:204, headers});
}
