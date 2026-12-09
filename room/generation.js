export const personalStudio = typeof document!=='undefined' && document.documentElement?.hasAttribute('data-personal-studio');
export const hostedStudio = personalStudio && document.documentElement.getAttribute('data-personal-studio')==='hosted';
export const localStudio = personalStudio && !hostedStudio;
export const generationCost = personalStudio?'내 ChatGPT 사용':'크레딧 사용';
export const generationTimeout = personalStudio?24*60*60*1000:240000;

function wait(ms,signal) {
  return new Promise((resolve,reject)=>{
    const cancelled=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancelled);resolve();},ms);
    signal.addEventListener('abort',cancelled,{once:true});
    if(signal.aborted)cancelled();
  });
}

async function waitForPhoto({id,chatUrl},upstream) {
  const transfer = new AbortController();
  const signal = upstream?AbortSignal.any([transfer.signal,upstream]):transfer.signal;
  signal.throwIfAborted();
  const panel = document.createElement('dialog');
  panel.className='gpt-handoff';
  panel.setAttribute('aria-label','내 ChatGPT로 사진 생성');
  panel.innerHTML='<h2>내 ChatGPT로 사진 생성</h2><p>열린 데스크톱 채팅에서 요청을 한 번 전송해 주세요. 완성된 사진은 여기에 자동으로 표시돼요.</p><p role="status">완성 사진 기다리는 중…</p><div class="actions"><a class="btn primary">ChatGPT 열기</a><button type="button" class="btn" data-copy>요청 복사</button><button type="button" class="btn" data-later>나중에 이어서</button></div>';
  const link=panel.querySelector('a');
  link.href=chatUrl;
  const stop=()=>transfer.abort(new DOMException('요청을 보관했어요. 같은 조합에서 다시 이어갈 수 있어요.','AbortError'));
  panel.querySelector('[data-later]').onclick=stop;
  panel.querySelector('[data-copy]').onclick=async()=>{
    const query=new URL(chatUrl).searchParams;
    const prompt='작업 폴더 '+query.get('path')+'\n'+query.get('prompt');
    try{
      await navigator.clipboard.writeText(prompt);
      panel.querySelector('[role="status"]').textContent='요청을 복사했어요. ChatGPT 데스크톱 채팅에 붙여넣고 전송해 주세요.';
    }catch{
      panel.querySelector('[role="status"]').textContent=prompt;
    }
  };
  panel.oncancel=event=>{event.preventDefault();stop();};
  document.body.append(panel);
  panel.showModal();
  try {
    const endpoint='/local/photos/'+id;
    let opened=false, connectionErrors=0;
    for (;;) {
      signal.throwIfAborted();
      let response;
      try {
        response=await fetch(endpoint,{signal,cache:'no-store'});
        connectionErrors=0;
      } catch(error) {
        if(signal.aborted || ++connectionErrors>=4)throw error;
        await wait(1500,signal);
        continue;
      }
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'완성 사진을 읽을 수 없어요.');
      if(result.status==='ready'){
        // Confirm the complete file decodes before marking it delivered.
        const picture=new Image();
        picture.src=result.photo;
        await picture.decode();
        signal.throwIfAborted();
        await fetch(endpoint+'/received',{method:'POST',signal}).catch(()=>{});
        return result;
      }
      if(result.status==='failed'){
        await fetch(endpoint+'/received',{method:'POST',signal}).catch(()=>{});
        throw Error('ChatGPT에서 사진을 완성하지 못했어요. 채팅의 안내를 확인하고 다시 생성해 주세요.');
      }
      if(!opened){opened=true;link.click();}
      await wait(1400,signal);
    }
  } finally {
    panel.close();
    panel.remove();
  }
}

export async function requestGeneration(url,form,signal,onPhase) {
  if(hostedStudio){
    const {hostedPhoto}=await import('./hosted-photo.js');
    return hostedPhoto(url,form,signal,onPhase);
  }
  onPhase?.('working');
  const response=await fetch(url,{method:'POST',body:form,signal});
  if(!personalStudio || response.status!==202)return response;
  const job=await response.json();
  if(!/^[\da-f-]{36}$/.test(job.id) || !job.chatUrl?.startsWith('codex://threads/new?'))throw Error('ChatGPT 작업을 열 수 없어요.');
  const {photo}=await waitForPhoto(job,signal);
  return Response.json({photo});
}

export async function requestAnalysis(url,options){
  if(!hostedStudio)return fetch(url,options);
  const {hostedPhoto}=await import('./hosted-photo.js');
  return hostedPhoto(url,options.body,options.signal);
}
