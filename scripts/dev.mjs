import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {buildDesigns,designPaths} from '../designs/build.mjs';
import worker from '../worker/index.js';
const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.wasm':'application/wasm','.bin':'application/octet-stream','.tflite':'application/octet-stream','.txt':'text/plain; charset=utf-8'};
const port=Number(process.env.PORT||4173);
http.createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'){
   if(designPaths.includes(path)){const pages=await buildDesigns();res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(pages[path]);return;}
   if(['/','/index.html','/studio-v4.html'].includes(path)){const f=path==='/studio-v4.html'?'studio-v4.html':'index.html';res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(await readFile(f));return;}
   if(/^\/room\/(?:[\w-]+\/)*[\w-][\w.-]*$/.test(path)&&Object.hasOwn(types,path.slice(path.lastIndexOf('.')))){const b=await readFile('.'+path);res.writeHead(200,{'content-type':types[path.slice(path.lastIndexOf('.'))]}).end(b);return;}
  }
  const parts=[];for await(const p of req)parts.push(p);
  const input=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:parts.length?Buffer.concat(parts):undefined});
  const response=await worker.fetch(input,{});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){res.writeHead(e.code==='ENOENT'?404:500);res.end();}
}).listen(port,'0.0.0.0');
