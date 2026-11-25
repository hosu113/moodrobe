import http from 'node:http';
import { readFile } from 'node:fs/promises';
import worker from '../worker/index.js';
import {buildDesigns,designPaths} from '../designs/build.mjs';
const port = +(process.env.PORT || 4173);
http.createServer(async (req,res)=>{
 try {
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'&&designPaths.includes(path)){const pages=await buildDesigns();res.setHeader('content-type','text/html; charset=utf-8');res.end(pages[path]);return}
  if(req.url==='/'||req.url==='/index.html'){res.setHeader('content-type','text/html; charset=utf-8');res.end(await readFile('index.html'));return}
  const parts=[];for await(const p of req)parts.push(p);
  const input=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:parts.length?Buffer.concat(parts):undefined});
  const response=await worker.fetch(input,{});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500);res.end()}
}).listen(port,'0.0.0.0');
