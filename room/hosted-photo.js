const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
const validJob = job => job && /^\d{13}-[a-f0-9-]{36}$/.test(job.id) &&
  /^[a-f0-9]{64}$/.test(job.token) && job.expiresAt > Date.now();

async function requestKey(url, form) {
  const fields = [];
  for (const [key,value] of form) {
    fields.push([key, typeof value === 'string' ? value :
      [value.type, hex(await crypto.subtle.digest('SHA-256', await value.arrayBuffer()))]]);
  }
  return 'moodrobe-project-photo:' + hex(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([url,fields]))));
}

export function chatLink(origin, job) {
  const base = new URL('/api/project-photos/' + job.id + '/',origin).href;
  const prompt = [
    '현재 Moodrobe 웹사이트 프로젝트의 사진 작업입니다. 개인 ChatGPT의 내장 이미지 생성 도구를 사용해 주세요.',
    '이 작업 전용 주소는 '+base+' 이고 요청 헤더 X-Moodrobe-Job 값은 '+job.token+' 입니다. 이 헤더는 해당 주소로만 보내고 답변에 노출하지 마세요.',
    'input에 GET 요청을 보내세요. 응답은 multipart/form-data입니다. Node fetch의 response.formData()로 읽어 image[] 사진을 순서대로 임시 작업 공간에 저장하고, mask가 있으면 함께 사용하세요. prompt와 size에 지정된 실제 이미지를 생성해 주세요.',
    '생성된 PNG, JPEG 또는 WebP 파일 자체를 같은 주소의 result에 PUT하세요. 위 작업 헤더와 실제 이미지의 Content-Type을 설정하세요. 204 응답이면 무드로브에서 결과를 받습니다. 유료 API는 사용하지 마세요.'
  ].join('\n');
  const link = new URL('codex://threads/new');
  link.searchParams.set('prompt',prompt);
  return link;
}

async function photoData(blob) {
  const src = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
  } finally { URL.revokeObjectURL(src); }
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function pause(signal) {
  return new Promise((resolve,reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => {signal.removeEventListener('abort',abort); resolve();},2500);
    signal.addEventListener('abort',abort,{once:true});
    if (signal.aborted) abort();
  });
}

function showProgress(job, endpoint, signal, defer) {
  const box = document.createElement('aside');
  box.className = 'project-photo-progress';
  box.setAttribute('aria-label','무드로브 프로젝트 사진 요청');
  box.innerHTML = '<p role="status">열린 ChatGPT에서 요청을 전송하면 완성 사진이 여기에 표시돼요.</p><a class="btn" data-open>ChatGPT에서 열기</a> <button type="button" class="btn" data-copy>요청 복사</button> <button type="button" class="btn" data-later>나중에 이어서</button><details><summary>파일로 주고받기</summary><button type="button" class="btn" data-files>참고 파일 보기</button><div data-links></div><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT 웹 열기</a><label class="field">완성 사진 선택<input type="file" accept="image/jpeg,image/png,image/webp"></label></details>';
  const find = selector => box.querySelector(selector);
  const link = chatLink(location.origin,job);
  const open = find('[data-open]');
  const status = find('[role=status]');
  find('[data-later]').onclick = defer;
  open.href = link.href;
  const auth = {'X-Moodrobe-Job':job.token};
  const urls = [];
  find('[data-copy]').onclick = async () => {
    try { await navigator.clipboard.writeText(link.searchParams.get('prompt')); status.textContent = '요청을 복사했어요.'; }
    catch { status.textContent = 'ChatGPT에서 열기를 눌러 주세요.'; }
  };
  const download = (blob,name) => {
    const item = document.createElement('a');
    item.href = URL.createObjectURL(blob); urls.push(item.href);
    item.download = name; item.textContent = name; find('[data-links]').append(item);
  };
  find('[data-files]').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const res = await fetch(endpoint+'/input',{headers:auth,signal});
      if (!res.ok) throw Error();
      const data = await res.formData(), refs = data.getAll('image[]');
      const names = refs.map((file,i) => {
        const name = 'ref-'+String(i+1).padStart(2,'0')+'.'+file.type.split('/')[1];
        download(file,name); return name;
      });
      if (data.has('mask')) download(data.get('mask'),'mask.png');
      const notes = [data.get('prompt'),'Size: '+data.get('size'),'References: '+names.join(', '),
        data.has('mask')?'mask.png protects opaque pixels in the first image.':''].join('\n');
      download(new Blob([notes],{type:'text/plain;charset=utf-8'}),'request.txt');
      button.hidden = true;
    } catch { button.disabled = false; status.textContent = '참고 파일을 다시 열어 주세요.'; }
  };
  find('input').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 24*1024*1024) throw Error('24MB 이하의 사진을 선택해 주세요.');
      await photoData(file);
      const response = await fetch(endpoint+'/result',{method:'PUT',body:file,headers:auth,signal});
      if (!response.ok) throw Error('완성 사진을 다시 확인해 주세요.');
      status.textContent = '완성 사진을 받았어요.';
    } catch(error) { status.textContent = error.message; }
  };
  function mount() {
    const drawer = document.querySelector('dialog[open]');
    const parent = drawer?.querySelector('#dialog-body') || drawer ||
      document.querySelector('.stage .fit-status, .stage .fit-callout, .stage .model-space') || document.body;
    if (box.parentElement !== parent) parent.append(box);
  }
  mount();
  // A small nonmodal status stays available if the OS suppresses the automatic deep link.
  open.click();
  return {mount,close() { box.remove(); for (const url of urls) URL.revokeObjectURL(url); }};
}

export async function hostedPhoto(url, form, upstream) {
  const controller = new AbortController();
  const signal = upstream ? AbortSignal.any([controller.signal,upstream]) : controller.signal;
  const defer = () => controller.abort(new DOMException('같은 사진 요청을 다시 열어 이어갈 수 있어요.','AbortError'));
  const key = await requestKey(url,form);
  let job;
  try { job = JSON.parse(sessionStorage.getItem(key)); } catch {}
  const clear = () => { try { sessionStorage.removeItem(key); } catch {} };
  let resumed = validJob(job), progress, failures = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      if (!validJob(job)) {
        if (progress) throw Error('사진 요청이 만료됐어요. 다시 생성해 주세요.');
        const response = await fetch(url,{method:'POST',body:form,headers:{'X-Moodrobe-Workspace':'project'},signal});
        if (!response.ok) return response;
        job = await response.json();
        if (!validJob(job)) throw Error('프로젝트 사진 요청을 열 수 없어요.');
        try { sessionStorage.setItem(key,JSON.stringify(job)); } catch {}
      }
      const endpoint = '/api/project-photos/'+job.id;
      let response;
      try { response = await fetch(endpoint+'/result',{signal,cache:'no-store'}); }
      catch(error) { if (signal.aborted || ++failures >= 4) throw error; await pause(signal); continue; }
      if (response.status >= 500 && ++failures < 4) { await pause(signal); continue; }
      failures = 0;
      if (response.status === 202) {
        if (!progress) progress = showProgress(job,endpoint,signal,defer);
        else progress.mount();
        resumed = false;
        await pause(signal);
        continue;
      }
      if (response.status === 404 && resumed) { clear(); job = null; resumed = false; continue; }
      if (!response.ok) throw Error('프로젝트에서 완성 사진을 열 수 없어요. 다시 시도해 주세요.');
      let photo;
      try { photo = await photoData(await response.blob()); }
      catch { clear(); throw Error('완성 사진을 읽을 수 없어요. 다시 생성해 주세요.'); }
      signal.throwIfAborted();
      await fetch(endpoint+'/result',{method:'DELETE',signal}).catch(()=>{});
      clear();
      return Response.json({photo});
    }
  } finally { progress?.close(); }
}
