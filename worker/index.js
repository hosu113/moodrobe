const page = /* STUDIO_HTML */ "";
const roomAssets = /* ROOM_ASSETS */ {};
const designPages = /* DESIGN_PAGES */ {};
const designEditions = /* DESIGN_EDITIONS */ {};
const designTemplate = /* DESIGN_TEMPLATE */ "";
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const error = (msg,status) => json({error:msg},status);
export default {async fetch(req){
 const url=new URL(req.url),path=url.pathname;
 if((req.method==='GET'||req.method==='HEAD')&&Object.hasOwn(roomAssets,path)){
  const asset=roomAssets[path], headers={'Content-Type':asset.type,'Cache-Control':'private, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff'};
  let bytes=null;
  if(req.method!=='HEAD'){
   if(typeof Uint8Array.fromBase64==='function')bytes=Uint8Array.fromBase64(asset.data);
   else{
    const decoded=atob(asset.data);bytes=new Uint8Array(decoded.length);
    for(let i=0;i<decoded.length;i++)bytes[i]=decoded.charCodeAt(i);
   }
  }
  return new Response(bytes,{headers});
 }
 if(req.method==='GET'&&Object.hasOwn(designEditions,path)){
  const {edition,title}=designEditions[path];
  return new Response(designTemplate.replace('__EDITION__',edition).replace('__TITLE__',title),{headers:{'content-type':'text/html; charset=utf-8','Cache-Control':'private,no-cache'}});
 }
 if(req.method==='GET'&&Object.hasOwn(designPages,path))return new Response(designPages[path],{headers:{'content-type':'text/html; charset=utf-8','Cache-Control':'private,no-cache'}});
 if((path==='/'||path==='/index.html')&&req.method==='GET')return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','Cache-Control':'private,no-cache'}});
 if(path==='/api/status'&&req.method==='GET')return json({configured:false});
 if(!['/api/try-on','/api/advice','/api/garment'].includes(path))return error('페이지를 찾을 수 없어요.',404);
 if(req.method!=='POST')return error('POST 요청을 사용해 주세요.',405);
 if(req.headers.get('origin')!==url.origin)return error('사이트에서 요청해 주세요.',403);
 if(!req.headers.get('oai-authenticated-user-id'))return error('로그인 후 이용해 주세요.',401);
 return error('이전 버전의 AI 생성은 종료됐어요. 저장한 착장은 계속 볼 수 있어요.',410);
}};
