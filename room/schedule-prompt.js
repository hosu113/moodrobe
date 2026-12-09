// Motion study: https://designbookmark.com/motion/prompt-box
// The reference uses these component-specific stiffness/damping pairs.
const spring=(position,stiffness,damping)=>({position,target:position,velocity:0,stiffness,damping});
const examples=['눈 오는 후쿠오카 여행에 입을 옷을 골라줘','여름 바닷가에서 신을 샌들과 어울리는 코디'];
const revisions=['신발은 오래 걷기 편한 걸로 바꿔줘','같은 바지에 더 가벼운 상의를 골라줘'];

export function createSchedulePrompt({onCompositionEnd}){
 const form=document.createElement('form');
 form.id='brief-form';form.className='schedule-prompt';
 form.innerHTML='<div class="prompt-status" aria-hidden="true"><i></i><span></span></div>'+
  '<div class="prompt-row"><textarea id="brief" rows="1" maxlength="480" aria-label="일정 코디 요청"></textarea>'+
  '<button type="submit" class="prompt-send" aria-label="일정 보내기"><span class="prompt-arrow" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></span><span class="prompt-stop" aria-hidden="true"></span></button></div>'+
  '<span class="prompt-announcement" role="status"></span>';
 const field=form.querySelector('textarea'),button=form.querySelector('button'),label=form.querySelector('.prompt-status span'),announcement=form.querySelector('[role="status"]');
 const height=spring(22,420,34),status=spring(0,380,30),morph=spring(0,520,30);
 const springs=[height,status,morph],reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let key=null,followup=false,busy=false,touched=false,composing=false,exampleIndex=0;
 let demoTimer,noticeTimer,frameId,last=0,demoBusy=false;
 const hint=()=>followup?'어떤 점을 바꿀까요?':'일정에 맞는 코디를 물어보세요';
 function draw(now){
  frameId=0;
  const dt=Math.min((now-last)/1000,1/30)/4;last=now;
  for(const s of springs){
   for(let i=0;i<4;i++){
    s.velocity+=((s.target-s.position)*s.stiffness-s.velocity*s.damping)*dt;
    s.position+=s.velocity*dt;
   }
   if(reduced.matches||(Math.abs(s.target-s.position)<.01&&Math.abs(s.velocity)<.05)){s.position=s.target;s.velocity=0;}
  }
  field.style.height=height.position.toFixed(2)+'px';
  const reveal=Math.max(0,status.position),turn=Math.max(0,Math.min(1.2,morph.position));
  form.style.setProperty('--status-height',(reveal*30).toFixed(2)+'px');
  form.style.setProperty('--status-opacity',Math.min(1,reveal));
  form.style.setProperty('--arrow-scale',Math.max(0,1-turn));
  form.style.setProperty('--arrow-rotation',(turn*90)+'deg');
  form.style.setProperty('--stop-scale',turn);
  if(springs.some(s=>s.position!==s.target))frameId=requestAnimationFrame(draw);
 }
 function animate(){if(!frameId){last=performance.now();frameId=requestAnimationFrame(draw);}}
 function fit(){
  field.style.height='0px';const content=field.scrollHeight;
  height.target=Math.max(22,Math.min(88,content));field.style.height=height.position+'px';
  field.style.overflowY=content>88?'auto':'hidden';
  const preview=!touched&&!field.value&&(demoBusy||field.placeholder!==hint());
  button.disabled=!busy&&!preview&&!field.value.trim();
  button.setAttribute('aria-label',busy?'응답 받기 중지':preview?'내 일정 입력하기':'일정 보내기');
  form.classList.toggle('is-ready',!button.disabled);
  animate();
 }
 function show(text,kind,preview=false){
  label.textContent=text;form.dataset.phase=kind;
  if(!preview&&announcement.textContent!==text)announcement.textContent=text;
  status.target=text?1:0;morph.target=kind==='thinking'?1:0;animate();
 }
 function takeOver(){
  if(touched)return;
  touched=true;clearTimeout(demoTimer);field.placeholder=hint();
  if(!busy){demoBusy=false;show('','');}
  fit();
 }
 function demo(){
  if(!form.isConnected||touched||busy||field.value||reduced.matches)return;
  const phrases=followup?revisions:examples,text=phrases[exampleIndex++%phrases.length];
  let length=0;
  function type(){
   field.placeholder=text.slice(0,++length);fit();
   if(length<text.length){demoTimer=setTimeout(type,35);return;}
   demoTimer=setTimeout(()=>{
    demoBusy=true;show('코디 예시를 고르는 중','thinking',true);
    demoTimer=setTimeout(()=>{
     field.placeholder=hint();fit();
     demoTimer=setTimeout(()=>{
      demoBusy=false;show('코디 예시가 준비됐어요','done',true);fit();
      demoTimer=setTimeout(()=>{show('','',true);demoTimer=setTimeout(demo,700);},1600);
     },2000);
    },300);
   },700);
  }
  type();
 }
 function reset(){
  clearTimeout(demoTimer);clearTimeout(noticeTimer);cancelAnimationFrame(frameId);frameId=0;
  for(const [i,s] of springs.entries()){s.target=s.position=i===0?22:0;s.velocity=0;}
  busy=false;demoBusy=false;touched=false;composing=false;key=null;exampleIndex=0;
 }
 function mount(slot,options){
  if(!slot){if(key!==null)reset();return;}
  const changed=key!==options.key;
  if(changed)reset();
  slot.replaceWith(form);
  key=options.key;followup=options.followup;
  if(changed||options.busy||touched||field.value!==options.draft)field.placeholder=hint();
  if(field.value!==options.draft)field.value=options.draft;
  if(changed){show('','');if(!field.value&&!options.busy&&!reduced.matches)demoTimer=setTimeout(demo,600);}
  if(options.busy!==busy){
   busy=options.busy;clearTimeout(demoTimer);clearTimeout(noticeTimer);touched=true;demoBusy=false;
   show(busy?'일정에 맞는 옷을 고르고 있어요':'',busy?'thinking':'');
  }
  fit();
 }
 function finish(forKey,text,kind){
  if(key!==forKey)return;
  busy=false;touched=true;demoBusy=false;clearTimeout(demoTimer);clearTimeout(noticeTimer);
  field.placeholder=hint();show(text,kind);fit();
  noticeTimer=setTimeout(()=>show('',''),1600);
 }
 button.addEventListener('click',event=>{
  if(!busy&&!field.value.trim()){event.preventDefault();field.focus();}
 });
 field.addEventListener('focus',takeOver);
 field.addEventListener('input',()=>{takeOver();fit();});
 field.addEventListener('compositionstart',()=>{composing=true;});
 field.addEventListener('compositionend',()=>{composing=false;onCompositionEnd();});
 field.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.shiftKey||event.isComposing||composing||event.keyCode===229)return;
  event.preventDefault();
  if(!busy&&field.value.trim())form.requestSubmit();
 });
 reduced.addEventListener('change',()=>{if(reduced.matches&&form.isConnected){takeOver();animate();}});
 if(typeof ResizeObserver!=='undefined'){
  let width=0;
  new ResizeObserver(()=>{if(form.isConnected&&field.clientWidth!==width){width=field.clientWidth;fit();}}).observe(field);
 }
 return {mount,finish,get composing(){return composing;}};
}
