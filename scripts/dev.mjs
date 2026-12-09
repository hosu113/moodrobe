import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {buildDesigns,designPaths} from '../designs/build.mjs';
import worker from '../worker/index.js';
const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.wasm':'application/wasm','.bin':'application/octet-stream','.tflite':'application/octet-stream','.txt':'text/plain; charset=utf-8'};
const port=Number(process.env.PORT||4173);
const previewModel=process.env.MOODROBE_PREVIEW_MODEL;
http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'){
   if(path==='/api/session'){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({scope:'preview'}));return;}
   if(previewModel&&path==='/room/preview-model.png'){res.writeHead(200,{'content-type':'image/png'}).end(await readFile(previewModel));return;}
   if(previewModel&&path==='/room/preview-puffer.webp'){res.writeHead(200,{'content-type':'image/webp'}).end(await readFile(new URL('./preview-puffer.webp',pathToFileURL(previewModel))));return;}
   if(previewModel&&path==='/room/preview-figure.json'){res.writeHead(200,{'content-type':'application/json'}).end(await readFile(new URL('./front-figure.json',pathToFileURL(previewModel))));return;}
   if(previewModel&&path==='/room/fitting-preview.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'}).end(await readFile('scripts/fitting-preview.js'));return;}
   if(path==='/'||path==='/index.html'){
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(await readFile('worker/home.html'));return;
   }
   if(previewModel&&path==='/studio'){
    const page=await readFile('index.html','utf8');
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(page.replace('/room/app.js','/room/fitting-preview.js'));return;
   }
   if(designPaths.includes(path)){const pages=await buildDesigns();res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(pages[path]);return;}
   if(['/studio','/studio-v4.html'].includes(path)){const f=path==='/studio-v4.html'?'studio-v4.html':'index.html';res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(await readFile(f));return;}
   if(/^\/room\/(?:[\w-]+\/)*[\w-][\w.-]*$/.test(path)&&Object.hasOwn(types,path.slice(path.lastIndexOf('.')))){const b=await readFile('.'+path);res.writeHead(200,{'content-type':types[path.slice(path.lastIndexOf('.'))]}).end(b);return;}
  }
  const parts=[];for await(const p of req)parts.push(p);
  const input=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:parts.length?Buffer.concat(parts):undefined});
  const response=await worker.fetch(input,{});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){res.writeHead(e.code==='ENOENT'?404:500);res.end();}
}).listen(port,previewModel?'127.0.0.1':process.env.HOST||'0.0.0.0');
