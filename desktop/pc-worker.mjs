import {mkdir,readFile,writeFile,rename,lstat,realpath,readdir,rm} from 'node:fs/promises';
import {join,resolve,dirname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';

const site='https://moodrobe-style-studio-hs.hosu895.chatgpt.site';
const jobId=/^\d{13}-[a-f0-9-]{36}$/;
const formats={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const maxAge=2*60*60*1000;
const lanes={image:['try-on','model-portrait'],analysis:['advice','garment','fit-print']};
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
const info=path=>lstat(path).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});

async function safeDirectory(root,name){
 const path=join(root,name),details=await info(path);
 if(!details)return null;
 if(!details.isDirectory()||details.isSymbolicLink()||await realpath(path)!==path)throw Error('Invalid job directory');
 return path;
}

async function stage(root,id,lane,form,kind){
 if(!lanes[lane].includes(kind))throw Error('Wrong queue');
 const dir=join(root,id+'.writing');
 // The visible job appears only after every reference and instruction is on disk.
 if(await safeDirectory(root,id+'.writing'))await rm(dir,{recursive:true});
 await mkdir(dir,{mode:0o700});
 const refs=[];
 for(const file of form.getAll('image[]')){
  const ext=formats[file.type];
  if(!ext||!file.size||file.size>5*1024*1024)throw Error('Invalid reference');
  const name='ref-'+String(refs.length+1).padStart(2,'0')+'.'+ext;
  await writeFile(join(dir,name),Buffer.from(await file.arrayBuffer()),{flag:'wx',mode:0o600});refs.push(name);
 }
 const mask=form.get('mask'),prompt=form.get('prompt');
 if(typeof prompt!=='string'||!prompt.trim())throw Error('Missing prompt');
 if(mask){
  if(mask.type!=='image/png'||!mask.size||mask.size>5*1024*1024)throw Error('Invalid protection mask');
  await writeFile(join(dir,'mask.png'),Buffer.from(await mask.arrayBuffer()),{mode:0o600});
 }
 const task={kind,model:'gpt-6.2-astra',reasoning:lane==='image'?'high':'xhigh',references:refs,prompt,
  ...(lane==='image'?{size:form.get('size'),protectionMask:mask?'mask.png':null,result:'result.png'}:
   {schema:JSON.parse(form.get('schema')),result:'result.json'})};
 await writeFile(join(dir,'request.json'),JSON.stringify(task,null,2),{mode:0o600});
 await rename(dir,join(root,id));
}

async function output(dir,name,max){
 const path=join(dir,name),stat=await info(path);
 if(!stat)return null;
 if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||!stat.size||stat.size>max||await realpath(path)!==path)throw Error('Invalid job output');
 return readFile(path);
}

export async function relayOnce(call,projectRoot,lane){
 if(!Object.hasOwn(lanes,lane))throw Error('Unknown Work queue');
 const folder=join(projectRoot,lane);
 await mkdir(folder,{recursive:true,mode:0o700});
 const root=await realpath(folder);
 if(root!==join(await realpath(projectRoot),lane))throw Error('Invalid Work project');
 const invoke=(path,method='GET',options={})=>call(path,{...options,method,headers:{...options.headers,'X-Moodrobe-Work-Queue':lane}});
 const ready=await output(root,'ready.txt',128);
 const expected='gpt-6.2-astra/'+(lane==='image'?'high':'xhigh');
 const response=await invoke('next','POST',{headers:{'X-Moodrobe-Work-Ready':ready?.toString('utf8').trim()===expected?'yes':'no'}});
 if(response.status===204)return false;
 if(!response.ok)throw Error('Unable to check Work queue');
 const {id}=await response.json();
 if(!jobId.test(id))throw Error('Invalid job');
 const dir=await safeDirectory(root,id);
 if(!dir){
  const inputs=await invoke(id+'/input');
  if(inputs.status===404)return false;
  if(!inputs.ok)throw Error('Unable to fetch request');
  await stage(root,id,lane,await inputs.formData(),inputs.headers.get('X-Moodrobe-Kind'));
  return true;
 }
 const image=lane==='image';
 const failed=await output(dir,'error.txt',8192);
 const result=failed?null:await output(dir,image?'result.png':'result.json',image?24*1024*1024:32768);
 if(!failed&&!result){
  if(await info(join(dir,'working')))await invoke(id+'/started','PUT');
  return false;
 }
 const res=failed?await invoke(id+'/failure','PUT'):
  await invoke(id+'/result','PUT',{headers:{'Content-Type':image?'image/png':'application/json'},body:result});
 if(res.status===400||res.status===415||res.status===422){
  // Keep inputs available for Work to correct an invalid result.
  await rename(join(dir,image?'result.png':'result.json'),join(dir,'rejected-'+Date.now()+(image?'.png':'.json')));
  if(await info(join(dir,'working')))await rm(join(dir,'working'));
  await writeFile(join(dir,'retry.txt'),'The previous file was rejected. Recheck the requested format and schema and save a corrected result.');
  return false;
 }
 if(!res.ok&&res.status!==404)throw Error('Result delivery failed');
 if(await safeDirectory(root,id))await rm(dir,{recursive:true});
 return true;
}

export async function expireJobs(projectRoot){
 for(const lane of Object.keys(lanes)){
  const local=await safeDirectory(await realpath(projectRoot),lane);
  if(!local)continue;
  for(const entry of await readdir(local,{withFileTypes:true})){
   const id=entry.name.replace(/\.writing$/,'');
   if(!entry.isDirectory()||!jobId.test(id)||Date.now()-Number(id.slice(0,13))<=maxAge)continue;
   const dir=await safeDirectory(local,entry.name);
   if(dir&&dirname(dir)===local&&basename(dir)===entry.name)await rm(dir,{recursive:true});
  }
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const token=process.env.MOODROBE_DEVICE_TOKEN;
 if(!/^[a-f0-9]{64}$/.test(token)||!process.env.LOCALAPPDATA)throw Error('Use the Moodrobe PC launcher.');
 delete process.env.MOODROBE_DEVICE_TOKEN;
 const root=join(process.env.LOCALAPPDATA,'Moodrobe','Work');
 const call=(path,opts)=>fetch(site+'/api/pc-device/'+path,{...opts,redirect:'error',headers:{...opts.headers,'X-Moodrobe-Device':token},signal:AbortSignal.timeout(60000)});
 let lastCleanup=0;
 for(;;){
  await Promise.allSettled(Object.keys(lanes).map(lane=>relayOnce(call,root,lane)));
  if(Date.now()-lastCleanup>60000){await expireJobs(root).catch(()=>{});lastCleanup=Date.now();}
  await delay(10000);
 }
}
