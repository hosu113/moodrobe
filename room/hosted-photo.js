const enc=new TextEncoder();
const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const prefKey='moodrobe-chatgpt-folder-v1';

export function referenceFiles(url,form,brief) {
  const photos=url==='/api/try-on'?form.getAll('photo'):
    ['front','side','back','faceDetail'].map(key=>form.get(key)).filter(Boolean);
  if(brief.provider!=='chatgpt-folder'||!brief.prompt||!photos.length||
     photos.length!==brief.referenceCount||Boolean(form.get('mask'))!==brief.masked)throw Error('생성 요청과 참고 사진이 일치하지 않아요.');
  const files=photos.map((blob,index)=>{
    if(!extensions[blob.type])throw Error('사진 형식을 확인해 주세요.');
    return {name:'ref-'+String(index+1).padStart(2,'0')+'.'+extensions[blob.type],blob};
  });
  if(brief.masked)files.push({name:'mask.png',blob:form.get('mask')});
  const prompt=[
    'Use ChatGPT built-in image generation. Create the actual image at '+brief.size+'.',
    'Use these references in order: '+files.filter(f=>f.name!=='mask.png').map(f=>f.name).join(', ')+'.',
    brief.masked?'mask.png protects opaque pixels in the first reference. Edit the transparent clothing area.':'',
    brief.prompt,
    'Save the generated picture as result.png in this task folder. If generation fails write a short explanation in error.txt. Do not call a paid API.'
  ].filter(Boolean).join('\n\n');
  return [...files,{name:'request.txt',blob:new Blob([prompt],{type:'text/plain;charset=utf-8'})}];
}

async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function jobKey(files){
  const hashes=await Promise.all(files.map(async f=>f.name+':'+await digest(await f.blob.arrayBuffer())));
  return 'moodrobe-photo-pending:'+await digest(enc.encode(hashes.join('\n')));
}
async function folderPreference(value){
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open(prefKey,1);
    open.onupgradeneeded=()=>open.result.createObjectStore('settings');
    open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);
  });
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('settings',value?'readwrite':'readonly'),store=tx.objectStore('settings');
    const request=value?store.put(value,'folder'):store.get('folder');
    tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}
export function absoluteFolder(input,leaf) {
  const path=input.trim().replace(/^"(.+)"$/,'$1').replace(/[\\/]+$/,'');
  if(!/^(?:[a-z]:[\\/]|\/)/i.test(path)||/[\x00-\x1f]|(?:^|[\\/])\.\.?(?:[\\/]|$)/.test(path)||
    path.split(/[\\/]/).pop()?.toLowerCase()!==leaf.toLowerCase())throw Error('선택한 폴더의 전체 경로를 입력해 주세요.');
  return path;
}
export async function writeReferences(folder,job,files) {
  const dir=await folder.getDirectoryHandle(job,{create:true});
  for(const {name,blob} of files){
    const handle=await dir.getFileHandle(name,{create:true});
    const stream=await handle.createWritable();
    try{await stream.write(blob);await stream.close();}catch(error){await stream.abort().catch(()=>{});throw error;}
  }
  return dir;
}
async function optionalFile(folder,name){
  try{return await (await folder.getFileHandle(name)).getFile();}
  catch(error){if(error.name==='NotFoundError')return null;throw error;}
}
async function readPhoto(file){
  if(file.size>24*1024*1024)throw Error('24MB 이하의 완성 사진을 선택해 주세요.');
  const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const footer=new Uint8Array(await file.slice(-12).arrayBuffer());
  const bytes=(a)=>String.fromCharCode(...a);
  let type;
  if(bytes(header.slice(1,4))==='PNG'&&bytes(footer.slice(4,8))==='IEND')type='image/png';
  if(header[0]===255&&header[1]===216&&footer.at(-2)===255&&footer.at(-1)===217)type='image/jpeg';
  if(bytes(header.slice(0,4))==='RIFF'&&bytes(header.slice(8,12))==='WEBP'&&new DataView(header.buffer).getUint32(4,true)+8===file.size)type='image/webp';
  if(!type)throw Error('완전히 저장된 PNG, JPG 또는 WebP 사진을 선택해 주세요.');
  const blob=new Blob([file],{type}), picture=new Image(), url=URL.createObjectURL(blob);
  try{picture.src=url;await picture.decode();}finally{URL.revokeObjectURL(url);}
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
  });
}
export async function hostedPhoto(url,form,brief,signal){
  const files=referenceFiles(url,form,brief), key=await jobKey(files);
  let id;
  try{id=sessionStorage.getItem(key);}catch{}
  if(!/^[a-f\d-]{36}$/.test(id||''))id=crypto.randomUUID();
  try{sessionStorage.setItem(key,id);}catch{}
  const job='Moodrobe-'+id, addresses=[], panel=document.createElement('dialog');
  panel.className='gpt-handoff';panel.setAttribute('aria-label','내 ChatGPT로 사진 생성');
  panel.innerHTML='<h2>내 ChatGPT로 사진 생성</h2><section data-setup><p>이 PC에서 사용할 작업 폴더를 선택하세요. 참고 사진과 완성 사진을 이 폴더에서 주고받아요.</p><button type="button" class="btn" data-folder>작업 폴더 선택</button><label class="field">작업 폴더 전체 경로<input data-path placeholder="탐색기에서 폴더 경로를 복사해 붙여넣기"></label><button type="button" class="btn primary" data-prepare>요청 준비</button></section><section data-ready hidden><p>ChatGPT에서 요청을 한 번 전송하세요. 완성된 사진은 자동으로 여기에 표시돼요.</p><a class="btn primary" data-open>ChatGPT에서 열기</a> <button type="button" class="btn" data-copy>요청 복사</button> <button type="button" class="btn" data-change>폴더 변경</button></section><p role="status" aria-live="polite"></p><details><summary>파일로 주고받기</summary><p>참고 사진과 요청서를 내려받아 ChatGPT에 첨부한 뒤 완성 사진을 선택하세요.</p><div data-files></div><a class="btn" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT 웹 열기</a><label class="field">완성 사진 선택<input data-result type="file" accept="image/png,image/jpeg,image/webp"></label></details><button type="button" class="btn" data-close>나중에 이어서</button>';
  const find=s=>panel.querySelector(s), setup=find('[data-setup]'),ready=find('[data-ready]'),status=find('[role=status]'),entry=find('[data-path]');
  for(const file of files){
    const href=URL.createObjectURL(file.blob);addresses.push(href);
    const link=document.createElement('a');link.href=href;link.download=file.name;link.textContent=file.name;find('[data-files]').append(link);
  }
  let dir=null,folder=null,timer,active=true, instructions='',watching=false;
  const feedback=error=>{if(active)status.textContent=error.message||'작업 폴더를 확인해 주세요.';};
  let resolvePhoto,rejectPhoto;
  const output=new Promise((resolve,reject)=>{resolvePhoto=resolve;rejectPhoto=reject;});
  const close=()=>rejectPhoto(new DOMException('요청을 보관했어요.','AbortError'));
  const abort=()=>rejectPhoto(signal.reason);
  find('[data-close]').onclick=close;panel.oncancel=e=>{e.preventDefault();close();};
  find('[data-result]').onchange=async e=>{
    try{const file=e.target.files[0];if(file)resolvePhoto(await readPhoto(file));}catch(error){feedback(error);}
  };
  async function check(){
    if(!active||!dir||watching)return;
    watching=true;
    try{
      const image=await optionalFile(dir,'result.png');
      if(image?.size){
        try{resolvePhoto(await readPhoto(image));return;}
        catch(error){if(Date.now()-image.lastModified>10000)feedback(error);}
      }
      const failure=await optionalFile(dir,'error.txt');
      if(failure){try{sessionStorage.removeItem(key);}catch{} rejectPhoto(Error('ChatGPT가 생성을 마치지 못했어요. 채팅에서 결과를 확인해 주세요.'));}
    }catch(error){feedback(error);}
    finally{watching=false;}
  }
  async function prepare(){
    if(!folder)throw Error('먼저 작업 폴더를 선택해 주세요.');
    const path=absoluteFolder(entry.value,folder.name);
    const button=find('[data-prepare]');button.disabled=true;
    try{
      if(await folder.requestPermission({mode:'readwrite'})!=='granted')throw Error('작업 폴더의 읽기·쓰기를 허용해 주세요.');
      status.textContent='참고 사진 준비 중…';
      const target=await writeReferences(folder,job,files);
      if(!active)return;
      dir=target;
      await folderPreference({folder,path}).catch(()=>{});
      if(!active)return;
      const location=path+(path.includes('\\')?'\\':'/')+job;
      const prompt='이 작업 폴더의 request.txt 지시와 참고 사진을 사용해 ChatGPT 내장 이미지 생성으로 이미지를 만들고 같은 폴더에 result.png로 저장해 주세요.';
      instructions='작업 폴더: '+location+'\n'+prompt;
      const link=new URL('codex://threads/new');link.searchParams.set('path',location);link.searchParams.set('prompt',prompt);find('[data-open]').href=link.href;
      setup.hidden=true;ready.hidden=false;status.textContent='완성 사진을 기다리고 있어요.';
      clearInterval(timer);timer=setInterval(check,1500);void check();
    }finally{button.disabled=false;}
  }
  find('[data-folder]').onclick=async()=>{
    try{folder=await window.showDirectoryPicker({mode:'readwrite',id:'moodrobe-chatgpt'});status.textContent='선택한 폴더 · '+folder.name;}
    catch(error){if(error.name!=='AbortError')feedback(Error('폴더를 열 수 없어요. 이 주소를 Chrome 또는 Edge에서 직접 열거나 아래의 파일로 주고받기를 이용하세요.'));}
  };
  find('[data-prepare]').onclick=()=>prepare().catch(feedback);
  find('[data-change]').onclick=()=>{clearInterval(timer);dir=null;ready.hidden=true;setup.hidden=false;status.textContent='';};
  find('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(instructions);status.textContent='요청을 복사했어요.';}catch{status.textContent=instructions;}};
  try{
    const saved=await folderPreference().catch(()=>null);
    if(saved){folder=saved.folder;entry.value=saved.path;status.textContent='연결된 폴더 · '+folder.name;}
    if(!window.showDirectoryPicker){setup.hidden=true;find('details').open=true;}
    signal?.throwIfAborted();signal?.addEventListener('abort',abort,{once:true});
    document.body.append(panel);panel.showModal();
    if(saved&&window.showDirectoryPicker&&await folder.queryPermission({mode:'readwrite'}).catch(()=>'prompt')==='granted')void prepare().catch(feedback);
    const photo=await output;
    try{sessionStorage.removeItem(key);}catch{}
    return photo;
  }finally{
    active=false;clearInterval(timer);signal?.removeEventListener('abort',abort);
    panel.close();panel.remove();for(const href of addresses)URL.revokeObjectURL(href);
  }
}
