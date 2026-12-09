const jobId={type:'string',pattern:'^[0-9]{13}-[a-f0-9-]{36}$'};
const file={type:'object',additionalProperties:false,required:['download_url','file_id'],properties:{
 download_url:{type:'string'},file_id:{type:'string'},mime_type:{type:'string'},file_name:{type:'string'}
}};
function descriptor(name,description,extra={},write=false){
 return {name,description,inputSchema:{type:'object',properties:{job_id:jobId,...extra},required:['job_id',...Object.keys(extra)],additionalProperties:false},
  annotations:{readOnlyHint:!write,destructiveHint:false,idempotentHint:true,openWorldHint:name==='save_image'}};
}
const tools=[
 descriptor('read_request','Read one Moodrobe request by its exact ID, including instructions, reference count, model and required reasoning effort.'),
 descriptor('read_reference','Read one reference image for the requested job. Use indices 1 to reference_count in order. Index 0 is the optional protection mask.',{index:{type:'integer',minimum:0}}),
 descriptor('save_analysis','Return the JSON analysis matching the request schema to the owner’s Moodrobe screen.',{analysis:{type:'object',additionalProperties:true}},true),
 {...descriptor('save_image','Return the completed image made with ChatGPT image generation to the owner’s Moodrobe screen. If the file reference is unavailable, use image_upload from read_request.',{image:file},true),_meta:{'openai/fileParams':['image']}},
 descriptor('save_image_data','Return a completed image for this specific job if file references and outbound HTTP are unavailable. Pass the base64 of the actual image with no data URI prefix, using a tool to read the generated file rather than transcribing the data. Up to 3 MiB encoded.',{content:{type:'string',maxLength:3145728}},true)
];
const capabilities={tools:{},events:{}};
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function serveWorkTools(req,bounded,execute,events){
 if(req.method!=='POST')return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
 let msg;
 const reply=(values,status=200)=>Response.json({jsonrpc:'2.0',id:msg?.id??null,...values},{status,headers});
 try{msg=await(await bounded(req,3*1024*1024+4096)).json();}catch{return reply({error:{code:-32700,message:'Invalid JSON or request too large'}},400);}
 if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string')return reply({error:{code:-32600,message:'Invalid request'}},400);
 if(msg.method.startsWith('notifications/')&&msg.id==null)return new Response(null,{status:202,headers});
 if(msg.method.startsWith('events/')){
  const value=await events(msg.method,msg.params);
  if(['events/list','events/subscribe','events/unsubscribe'].includes(msg.method))
   console.info('Moodrobe Work event',msg.method,value.error?.code??'ok');
  return reply(value);
 }
 switch(msg.method){
  case 'server/discover':return reply({result:{resultType:'complete',supportedVersions:['2026-07-28'],capabilities}});
  case 'initialize':return reply({result:{protocolVersion:['2025-03-26','2025-06-18','2025-11-25','2026-07-28'].includes(msg.params?.protocolVersion)?msg.params.protocolVersion:'2026-07-28',capabilities,serverInfo:{name:'moodrobe',version:'1'}}});
  case 'ping':return reply({result:{}});
  case 'tools/list':return reply({result:{tools}});
  case 'tools/call':{
   const {name,arguments:args}=msg.params||{};
   if(!tools.some(tool=>tool.name===name))return reply({error:{code:-32602,message:'Unknown tool'}});
   try{
    if(typeof args?.job_id!=='string'||(name==='read_reference'&&!(Number.isInteger(args.index)&&args.index>=0)))throw Error('요청 번호와 사진 번호를 확인해 주세요.');
    const value=await execute(name,args);
    const content=Array.isArray(value)?value:[{type:'text',text:typeof value==='string'?value:JSON.stringify(value)}];
    return reply({result:{content}});
   }catch(err){
    const message=/[가-힣]/.test(err.message)?err.message:'요청을 처리하지 못했어요. 파일과 연결을 확인해 주세요.';
    return reply({result:{isError:true,content:[{type:'text',text:message}]}});
   }
  }
  default:return reply({error:{code:-32601,message:'Method not found'}});
 }
}
