import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {PhotoJobs} from './photo-jobs.mjs';
import {tryOn, modelPortrait} from '../worker/index.js';

const appRoot = fileURLToPath(new URL('../',import.meta.url));
const loopback = '127.0.0.1';
const types = {'.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff':'font/woff','.json':'application/json','.bin':'application/octet-stream','.wasm':'application/wasm','.tflite':'application/octet-stream'};
const json = (body,status=200)=>Response.json(body,{status});
const trouble = (message,status)=>json({error:message},status);

export function createStudio({jobRoot=path.join(process.env.LOCALAPPDATA||os.homedir(),'Moodrobe','ChatGPT-jobs')}={}) {
  const jobs = new PhotoJobs(jobRoot);
  async function route(req,origin) {
    const url = new URL(req.url,origin);
    const source = url.pathname;
    if (url.origin !== origin || (req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site']==='cross-site') return trouble('이 PC의 무드로브에서 열어 주세요.',403);
    if (req.method==='POST') {
      if (req.headers.origin!==origin) return trouble('무드로브에서 다시 요청해 주세요.',403);
      const finish = /^\/local\/photos\/([a-f0-9-]{36})\/received$/.exec(source);
      if (finish) {
        await jobs.received(finish[1]);
        return json({ok:true});
      }
      const builder = source==='/api/try-on'?tryOn:source==='/api/model-portrait'?modelPortrait:null;
      if (builder) {
        const input = new Request(url,{method:'POST',headers:req.headers,body:Readable.toWeb(req),duplex:'half'});
        return builder(input,{},async (_request,_env,form)=>json(await jobs.prepare(form),202));
      }
    }
    if (req.method==='GET' || req.method==='HEAD') {
      if (source==='/api/session') return json({scope:'owner',provider:'desktop',wardrobeId:null});
      if (source==='/api/status') return json({configured:false,imageProvider:'chatgpt-desktop'});
      const job = /^\/local\/photos\/([a-f0-9-]{36})$/.exec(source);
      if (job) return json(await jobs.result(job[1]));
      if (source==='/' || source==='/index.html') {
        return new Response(await readFile(path.join(appRoot,'worker/home.html'),'utf8'),{headers:{'Content-Type':'text/html; charset=utf-8'}});
      }
      if (source==='/studio') {
        const page = (await readFile(path.join(appRoot,'index.html'),'utf8'))
          .replace('<html lang="ko"','<html data-personal-studio lang="ko"')
          .replace('</head>','<link rel="stylesheet" href="/room/personal-studio.css"></head>')
          .replace('<title>Moodrobe','<title>Moodrobe · 내 PC')
          .replace('<div class="nav-tools">','<div class="nav-tools"><span class="subtle">내 PC · ChatGPT</span>');
        return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8'}});
      }
      const type = types[path.extname(source)];
      if (type && /^\/room\/(?:[\w-]+\/)*[\w-][\w.-]*$/.test(source)) {
        return new Response(await readFile(path.join(appRoot,source.slice(1))),{headers:{'Content-Type':type}});
      }
    }
    return trouble('요청한 항목을 찾을 수 없어요.',404);
  }
  const server = http.createServer(async(req,res)=>{
    const authority = loopback+':'+server.address().port;
    let result;
    try {
      result = req.headers.host===authority ? await route(req,'http://'+authority) : trouble('잘못된 주소예요.',403);
    } catch (error) {
      if (error.code==='ENOENT' || error.message==='unknown') result=trouble('저장 기한이 지났거나 찾을 수 없는 사진이에요.',404);
      else if (error.message==='size') result=trouble('참고 사진 용량을 줄여 주세요.',413);
      else if (error.message==='invalid-image') result=trouble('완성 파일의 이미지 형식을 확인해 주세요.',422);
      else if (error instanceof SyntaxError || error.message==='input') result=trouble('사진과 옷 정보를 확인해 주세요.',400);
      else result=trouble('이 PC에서 요청을 처리하지 못했어요.',500);
    }
    res.writeHead(result.status,{...Object.fromEntries(result.headers),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
    res.end(req.method==='HEAD'?undefined:Buffer.from(await result.arrayBuffer()));
  });
  return server;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) {
  const port=Number(process.env.MOODROBE_DESKTOP_PORT||49118);
  const server=createStudio();
  server.on('error', error=>{
    console.error(error.code==='EADDRINUSE'?'이미 실행 중이거나 포트가 사용 중이에요.':error.message);
    process.exitCode=1;
  });
  server.listen(port,loopback,()=>console.log('Moodrobe · ChatGPT   http://'+loopback+':'+server.address().port+'/'));
}
