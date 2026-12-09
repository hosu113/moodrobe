import {createImageProgress} from './image-progress.js';
import {requestGeneration} from './generation.js';
import {escapeHTML as esc} from './common.js';
import {appearanceOf,imageUpload,splitModelPortrait} from './fitting.js';

import {registeredFigure} from './personal-body.js';
import {portraitReference} from './personal/registration-eyes.js';
import {registrationDraft} from './store.js';

const angles=['front','side','back'];
const direction={front:'정면',side:'옆면',back:'뒷면'};
const generatedViews=model=>model?.img?{front:model.img,...model.views}:null;

function fileField(angle,hasReference){
 const optional=angle!=='front';
 return '<div class="registration-file"><label class="field">'+direction[angle]+' 전신 사진'+
  '<input type="file" name="'+angle+'" accept="image/jpeg,image/png,image/webp"></label>'+
  '<span class="subtle" data-ref-status="'+angle+'">'+(hasReference?'등록한 참고 사진 사용':'')+'</span>'+
  (optional?'<button type="button" class="btn" data-remove-ref="'+angle+'" '+(hasReference?'':'hidden')+'>참고 사진 빼기</button>':'')+'</div>';
}

export function registrationForm(model){
 const refs=model?.registration?.references||{};
 return '<form id="model-form" data-registration><label class="field">모델 이름<input name="name" maxlength="18" value="'+esc(model?.name||'')+'" placeholder="내 피팅 모델" required></label>'+
  '<p class="subtle">정면 전신 사진을 올려 주세요. AI 생성 시 눈매가 달라질 수 있어요.</p>'+
  fileField('front',refs.front)+'<details class="model-directions"><summary>옆·뒤 참고 사진 (선택)</summary><p class="subtle">옆모습은 왼쪽을 향해 주세요. 없는 방향은 AI가 추정해요.</p>'+
  fileField('side',refs.side)+fileField('back',refs.back)+'</details>'+
  '<label class="registration-mask"><input type="checkbox" name="wearMask"'+(model?.registration?.wearMask===true?' checked':'')+'>마스크 착용</label>'+
  '<button class="btn" type="button" data-resume hidden>이전 생성 결과 이어서 저장</button>'+
  '<details class="model-directions" data-import-views><summary>이미 생성한 사진 불러오기</summary>'+
  angles.map(a=>'<label class="field">'+direction[a]+' 생성 결과<input type="file" data-result="'+a+'" accept="image/png,image/webp,image/jpeg"></label>').join('')+
  '<button class="btn" type="button" data-read-views disabled>세 장 불러오기</button></details>'+
  '<div class="model-progress" data-generation-status aria-live="polite"></div>'+
  '<div class="registration-views" data-generated hidden></div>'+
  '<button class="btn" type="button" data-regenerate hidden>다시 생성</button><p class="error" id="form-error" role="alert"></p></form>';
}

export async function requestPortrait(references,wearMask,signal,onlyAngles,onPhase){
 const data=new FormData();
 data.set('wearMask',String(wearMask));
 for(const angle of angles.filter(a=>references[a])){
  let blob=await (await fetch(references[angle],{signal})).blob();
  if(blob.size>3*1024*1024)blob=await (await fetch(await imageUpload(blob,1600),{signal})).blob();
  data.set(angle,blob,angle+'.'+blob.type.split('/')[1]);
 }
 const source=await portraitReference(references.front).catch(()=>null);
 if(source?.blob)data.set('faceDetail',source.blob,'front-detail.png');
 const response=await requestGeneration('/api/model-portrait',data,signal,onPhase);
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||'모델을 생성하지 못했어요. 다시 시도해 주세요.');
 if(typeof result.photo!=='string'||!/^data:image\/(?:webp|png|jpeg);base64,/.test(result.photo))throw Error('생성된 사진을 받지 못했어요. 다시 시도해 주세요.');
 onPhase?.('processing');
 return splitModelPortrait(result.photo,source,onlyAngles);
}

async function existingPortrait(file){
 if(!file||!['image/png','image/webp','image/jpeg'].includes(file.type)||file.size>15*1024*1024)throw Error('15MB 이하의 PNG, WebP 또는 JPG 사진을 선택해 주세요.');
 const src=await new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('사진 파일을 읽지 못했어요.'));reader.readAsDataURL(file);
 });
 const image=new Image();image.src=src;
 try{await image.decode();}catch{throw Error('사진을 열 수 없어요. 저장한 이미지 파일을 확인해 주세요.');}
 if(image.width>=image.height)throw Error('방향마다 세로 전신 사진 한 장을 선택해 주세요.');
 return src;
}
export function mountRegistration(form,model,profile,draftTarget){
 const dlg=form.closest('dialog'),submit=dlg.querySelector('[type="submit"][form="model-form"]');
 const status=form.querySelector('[data-generation-status]'),error=form.querySelector('.error');
 const gallery=form.querySelector('[data-generated]'),retry=form.querySelector('[data-regenerate]');
 const draft=registrationDraft(draftTarget||model?.id||'new'),resume=form.querySelector('[data-resume]');
 const importBox=form.querySelector('[data-import-views]'),readViews=form.querySelector('[data-read-views]');
 const resultFiles=angles.map(a=>form.querySelector('[data-result="'+a+'"]'));
 let id=model?.id||crypto.randomUUID(),references={...model?.registration?.references};
 let prior=null,imported=!!model?.registration?.imported;
 let views=generatedViews(model),revision=model?.photoRevision,controller=null,checking=false,prepared=null,disposed=false;
 const active=()=>!disposed&&dlg.open&&form.isConnected;
 const sourcePresent=angle=>Boolean(form.elements[angle].files[0]||references[angle]);
 function update(){
  if(form.id!=='model-form')return;
  const busy=Boolean(controller)||checking;
  const choice=dlg.querySelector('[data-model-mode]');
  if(choice)choice.disabled=busy;
  form.elements.wearMask.disabled=busy||Boolean(imported&&views);
  submit.disabled=busy||(!views&&!sourcePresent('front'));
  submit.textContent=controller?'세 방향 생성 중…':checking?'저장 준비 중…':views?'저장하고 선택':'AI 모델 생성';
  retry.hidden=!views||!sourcePresent('front');retry.disabled=busy;
  readViews.disabled=busy||!resultFiles.every(input=>input.files.length);
  for(const input of resultFiles)input.disabled=busy;
  resume.hidden=!prior||Boolean(views&&prior.revision===revision);resume.disabled=busy;
  for(const angle of angles){
   form.elements[angle].disabled=busy;
   const drop=form.querySelector('[data-remove-ref="'+angle+'"]');
   if(drop){drop.hidden=!sourcePresent(angle);drop.disabled=busy;}
  }
 }
 function preview(){
  gallery.replaceChildren();gallery.hidden=!views;
  if(views)for(const angle of angles){
   const fig=document.createElement('figure'),img=new Image(),caption=document.createElement('figcaption');
   img.src=views[angle];img.alt='기본 착장 '+direction[angle]+' 전신';
   caption.textContent=direction[angle]+' · '+(imported?'기존 생성 사진':references[angle]?'사진 참고':'AI 추정');
   fig.append(img,caption);gallery.append(fig);
  }
  update();
 }
 function changed(angle){
  views=null;prepared=null;imported=false;error.textContent='';status.textContent='';
  if(angle)form.querySelector('[data-ref-status="'+angle+'"]').textContent=form.elements[angle].files[0]?'새 참고 사진 선택됨':references[angle]?'등록한 참고 사진 사용':'';
  preview();
 }
 async function remember(){
  prior={id,name:form.elements.name.value,wearMask:form.elements.wearMask.checked,references:{...references},views,revision,imported};
  if(!draft)return false;
  try{await draft.save(prior);return true;}catch{return false;}
 }
 draft?.read().then(record=>{
  if(active()&&!prior&&record?.revision&&angles.every(a=>record.views?.[a])){prior=record;update();}
 }).catch(()=>{});
 resume.onclick=()=>{
  if(!prior||controller||checking)return;
  id=prior.id;views=prior.views;references={...prior.references};revision=prior.revision;imported=prior.imported;prepared=null;
  if(prior.name&&!form.elements.name.value.trim())form.elements.name.value=prior.name;
  form.elements.wearMask.checked=prior.wearMask;
  for(const a of angles){
   form.elements[a].value='';form.querySelector('[data-ref-status="'+a+'"]').textContent=references[a]?'생성에 사용한 참고 사진':'';
  }
  error.textContent='';status.textContent='이전 결과를 불러왔어요.';preview();
 };
 for(const input of resultFiles)input.onchange=update;
 readViews.onclick=async()=>{
  if(controller||checking||readViews.disabled)return;
  checking=true;update();error.textContent='';
  try{
   const src=await Promise.all(resultFiles.map(input=>existingPortrait(input.files[0])));
   if(!active())return;
   views=Object.fromEntries(angles.map((a,i)=>[a,src[i]]));revision=crypto.randomUUID();imported=true;prepared=null;
   references={};
   for(const a of angles){form.elements[a].value='';form.querySelector('[data-ref-status="'+a+'"]').textContent='';}
   const kept=await remember();if(!active())return;
   importBox.open=false;status.textContent='기존 사진 세 장을 불러왔어요.'+(kept?'':' 이 창에서 저장을 마쳐 주세요.');preview();
  }catch(e){if(active())error.textContent=e.message;}
  finally{checking=false;if(active())update();}
 };
 form.elements.wearMask.onchange=()=>changed();
 for(const angle of angles){
  form.elements[angle].onchange=()=>changed(angle);
  const drop=form.querySelector('[data-remove-ref="'+angle+'"]');
  if(drop)drop.onclick=()=>{form.elements[angle].value='';delete references[angle];changed(angle);};
 }
 async function generate(){
  if(controller||checking||!active())return;
  const request=new AbortController(),progress=createImageProgress();controller=request;error.textContent='';update();
  status.innerHTML=progress.markup;
  try{
   const inputs={...references};
   for(const angle of angles){
    const file=form.elements[angle].files[0];
    if(file){
     // Avoid another lossy encode on small faces, while retaining the usual
     // browser-storage budget and metadata stripping for all uploads.
     const exact=angle==='front'&&file.size<=384*1024?await imageUpload(file,1600,{lossless:true}):null;
     inputs[angle]=exact&&exact.length<=512*1024?exact:await imageUpload(file,1600);
    }
   }
   if(!inputs.front)throw Error('정면 전신 사진을 선택해 주세요.');
   if(!active()||request.signal.aborted)return;
   const result=await progress.run(()=>requestPortrait(inputs,form.elements.wearMask.checked,request.signal,undefined,progress.report));
   if(!active()||request.signal.aborted)return;
   Object.assign(references,inputs);views=result;prepared=null;imported=false;revision=crypto.randomUUID();
   const kept=await remember();if(!active())return;
   for(const angle of angles)if(references[angle]){
    form.elements[angle].value='';form.querySelector('[data-ref-status="'+angle+'"]').textContent='생성에 사용한 참고 사진';
   }
   status.textContent=kept?'앞·옆·뒤 확인 후 저장하세요.':'이 창에서 확인 후 저장하세요.';
   preview();gallery.scrollIntoView({block:'nearest'});
  }catch(e){
   if(active()&&!request.signal.aborted){status.textContent='';error.textContent=e.message||'기본 모델을 생성하지 못했어요.';}
  }finally{progress.dispose();controller=null;if(active())update();}
 }
 retry.onclick=generate;preview();
 const finish=async name=>{
  if(controller)return null;
  if(!views){await generate();return null;}
  if(model&&revision===model.photoRevision)return {...model,name};
  checking=true;update();error.textContent='';
  prepared??={id,img:views.front,views:{side:views.side,back:views.back},photoRevision:revision,
   originalSettings:model?.originalSettings||appearanceOf(profile),settings:model?.settings,
   registration:{version:1,wearMask:form.elements.wearMask.checked,references:{...references},imported}};
  try{
   for(const angle of angles){
    if(!active())return null;
    status.textContent=direction[angle]+' 전신을 피팅에 사용할 수 있는지 확인하고 있어요…';
    try{await registeredFigure(prepared,angle);}
    catch(e){
     status.textContent='';
     const reason=e.code==='FULL_BODY_REQUIRED'?'머리와 발을 연결하는 자세를 읽지 못했어요.':
      e.code==='HEAD_BOX_REQUIRED'?'머리 위치를 확인하지 못했어요.':'이 기기에서 사진을 처리하지 못했어요.';
     throw Error(direction[angle]+' 사진 처리 중 '+reason+' 생성한 사진은 이 창에 있어요. ‘저장하고 선택’으로 다시 시도해 주세요.');
    }
   }
   if(!active())return null;
   status.textContent='세 방향의 기본 모델을 저장하고 있어요…';
   return {...prepared,name};
  }finally{checking=false;if(active())update();}

 };
 finish.dispose=()=>{disposed=true;controller?.abort();};
 finish.committed=m=>m.photoRevision===revision?draft?.remove(revision).catch(()=>{}):undefined;
 finish.photos=()=>Object.fromEntries(angles.map(angle=>[angle,form.elements[angle].files[0]||references[angle]]));
 finish.update=update;
 return finish;
}

