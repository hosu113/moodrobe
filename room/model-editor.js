import {localStudio,generationCost} from './generation.js';
import {escapeHTML as esc} from './common.js';
import {appearanceOf,imageUpload} from './fitting.js';
import {createImageProgress} from './image-progress.js';
import {requestPortrait} from './model-registration.js';
import {prepareFigure,registeredFigure} from './personal-body.js';
import {personalBasePhoto} from './portrait.js';
import {generatedLimbs} from './personal/generated-views.js';

const titles={front:'정면',side:'옆모습',back:'뒷모습'};
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function photoField(angle){
 const label=titles[angle]+' 사진';
 return '<section class="model-camera" data-camera="'+angle+'"><label class="field">'+label+
  '<input type="file" name="'+angle+'" accept="image/jpeg,image/png,image/webp"></label>'+
  '<p class="model-progress subtle" role="status"></p><img class="model-upload-preview" alt="'+titles[angle]+' 전신 미리보기" hidden>'+
  '<details class="model-adjust" hidden><summary>머리 영역 직접 지정</summary>'+
  '<p class="subtle">모자와 양쪽 귀, 턱까지 드래그하세요. 방향키로 이동하고 +, −로 크기를 조절하세요.</p>'+
  '<div class="crop-holder"><div class="model-crop" tabindex="0" role="group" aria-label="'+titles[angle]+' 머리 영역"><img draggable="false" alt="영역을 지정할 원본 사진"><span></span></div></div>'+
  '<button class="btn" type="button" data-use-box>이 영역 적용</button></details>'+
  (angle==='front'?'':'<button class="btn optional-photo" type="button" data-drop-photo hidden>이 방향 사진 빼기</button>')+'</section>';
}
export function modelEditorForm(model,canEstimate=false){
 const inferred=generatedLimbs(model);
 return '<form id="model-form"><label class="field">모델 이름<input name="name" maxlength="18" value="'+esc(model?.name||'')+'" placeholder="내 피팅 모델" required></label>'+
  '<p class="subtle">'+(model?.photoMode==='original'?'전신 사진을 올려 주세요. 얼굴과 마스크는 유지돼요.':'전신 사진을 올려 주세요. '+(inferred?'가려진 팔다리는 AI로 보완해요.':'팔다리가 보이면 더 좋아요.'))+' '+(localStudio?'원본은 이 브라우저에 저장돼요.':'원본도 계정에 동기화돼요.')+'</p>'+
  photoField('front')+'<details class="model-directions"><summary>옆·뒤 사진 추가 (선택)</summary><p class="subtle">'+(inferred?'직접 올린 사진을 AI 사진보다 우선해요. ':'')+'옆모습은 왼쪽을 향해 주세요.</p>'+
  photoField('side')+photoField('back')+'</details>'+
  (canEstimate?'<div data-direction-estimates><button type="button" class="btn" data-estimate>옆·뒤 AI 예상 이미지 만들기</button> <span class="subtle">없는 방향만 생성 · '+generationCost+'</span></div>':'')+
  '<div class="model-progress" data-estimate-status aria-live="polite"></div><div class="registration-views" data-estimate-views hidden></div><p class="error" id="form-error" role="alert"></p></form>';
}

// Keep draft photos separate from the saved model, including while the user
// replaces a file during detection, cancels the dialog or corrects a crop.
export function mountModelEditor(form,model,profile){
 const draft={...model,id:model?.id||crypto.randomUUID(),views:{...model?.views},estimatedViews:{...model?.estimatedViews},figures:{...model?.figures},subjectBoxes:{...model?.subjectBoxes},
  originalSettings:model?.originalSettings||appearanceOf(profile)};
 draft.views.front||=model?.img||'';
 const slots=[],angles=['side','back'];
 const generate=form.querySelector('[data-estimate]'),status=form.querySelector('[data-estimate-status]'),gallery=form.querySelector('[data-estimate-views]');
 const submit=form.closest('dialog').querySelector('button[form="model-form"]'),picker=form.closest('dialog').querySelector('[data-model-mode]');
 let request=null,disposed=false;
 const missing=()=>angles.filter(a=>!draft.views[a]&&!draft.estimatedViews[a]);
 function update(){
  if(disposed)return;
  if(generate){
   generate.parentElement.hidden=!missing().length;
   generate.disabled=!!request||!draft.views.front;
  }
  if(form.hidden)return;
  if(picker)picker.disabled=!!request;
  submit.disabled=!!request;
 }
 function showEstimates(){
  gallery.replaceChildren();
  for(const a of angles.filter(a=>draft.estimatedViews[a]&&!draft.views[a])){
   const figure=document.createElement('figure'),img=new Image(),caption=document.createElement('figcaption');
   caption.textContent=titles[a]+' · AI 예상';img.alt=caption.textContent;img.src=draft.estimatedViews[a];
   figure.append(img,caption);gallery.append(figure);
  }
  gallery.hidden=!gallery.childElementCount;update();
 }
 function clearEstimates(angle){
  for(const a of angle==='front'?angles:[angle]){
   if(draft.estimatedViews[a]){delete draft.figures[a];delete draft.estimatedViews[a];}
  }
  status.textContent='';showEstimates();
 }
 if(generate)generate.onclick=async()=>{
  if(request||disposed)return;
  const controller=new AbortController(),progress=createImageProgress();request=controller;update();
  const error=form.querySelector('.error');error.textContent='';
  const inputs=form.querySelectorAll('input[type=file], [data-drop-photo], [data-use-box]');
  for(const input of inputs)input.disabled=true;
  try{
   await Promise.all(slots.map(s=>s.wait()));
   const needed=missing();
   if(disposed||!needed.length||!draft.views.front)return;
   status.innerHTML=progress.markup;
   const views=await progress.run(()=>requestPortrait(draft.views,'preserve',controller.signal,needed,progress.report));
   if(disposed)return;
   Object.assign(draft.estimatedViews,views);
   status.textContent='확인 후 저장하세요.';showEstimates();
  }catch(e){if(!disposed){status.textContent='';error.textContent=e.message;}}
  finally{progress.dispose();request=null;if(!disposed){for(const input of inputs)input.disabled=false;update();}}
 };
 showEstimates();
 for(const section of form.querySelectorAll('[data-camera]')){
  const angle=section.dataset.camera,raw=section.querySelector('.model-crop img'),crop=raw.parentElement,outline=crop.querySelector('span');
  const adjust=section.querySelector('.model-adjust'),result=section.querySelector('.model-upload-preview'),status=section.querySelector('[role=status]');
  const drop=section.querySelector('[data-drop-photo]');
  let revision=0,pending,box,drag,previewReady=false;
  function constrain(b){
   const w=clamp(b.width,.018,1),h=clamp(b.height,.018,1);
   return {x:clamp(b.x,0,1-w),y:clamp(b.y,0,1-h),width:w,height:h};
  }
  function showBox(value){
   box=constrain(value);
   Object.assign(outline.style,{left:box.x*100+'%',top:box.y*100+'%',width:box.width*100+'%',height:box.height*100+'%'});
  }
  const point=e=>{const r=crop.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]};
  crop.onpointerdown=e=>{drag=point(e);crop.setPointerCapture(e.pointerId);crop.focus();e.preventDefault()};
  crop.onpointermove=e=>{if(!drag)return;const [x,y]=point(e);showBox({x:Math.min(x,drag[0]),y:Math.min(y,drag[1]),width:Math.abs(x-drag[0]),height:Math.abs(y-drag[1])})};
  crop.onpointerup=crop.onpointercancel=()=>{drag=null};
  crop.onkeydown=e=>{
   const d=e.shiftKey ? .04 : .01,b={...box};
   if(e.key==='ArrowLeft')b.x-=d;else if(e.key==='ArrowRight')b.x+=d;else if(e.key==='ArrowUp')b.y-=d;else if(e.key==='ArrowDown')b.y+=d;
   else if(['+','=','-','−'].includes(e.key)){const f=(e.key==='-'||e.key==='−') ? .9 : 1.1;b.x+=(1-f)*b.width/2;b.y+=(1-f)*b.height/2;b.width*=f;b.height*=f;}
   else return;
   e.preventDefault();showBox(b);
  };
  function refresh(file,manual=false){
   const ticket=++revision,live=()=>ticket===revision&&form.isConnected;
   previewReady=false;
   pending=(async()=>{
    result.hidden=true;status.textContent='사진을 준비하고 있어요…';form.querySelector('.error').textContent='';
    if(file){
     clearEstimates(angle);
     delete draft.figures[angle];delete draft.subjectBoxes[angle];delete draft.views[angle];adjust.hidden=true;
     const src=await imageUpload(file,2000,{lossless:true});
     if(!live())return;draft.views[angle]=src;update();
    }
    const src=draft.views[angle];if(!src)return;
    raw.src=src;await raw.decode();if(!live())return;
    if(!manual)showBox({x:.38,y:.15,width:.24,height:Math.min(.35,.30*raw.naturalWidth/raw.naturalHeight)});
    adjust.hidden=false;if(drop)drop.hidden=false;
    if(!draft.figures[angle]||manual){
     delete draft.figures[angle];
     status.textContent='사진에서 본인의 전신과 자세를 찾고 있어요…';
     const rect=manual?{x:box.x*raw.naturalWidth,y:box.y*raw.naturalHeight,width:box.width*raw.naturalWidth,height:box.height*raw.naturalHeight}:draft.subjectBoxes[angle];
     const figure=await prepareFigure(src,angle,rect);if(!live())return;
     draft.figures[angle]=figure;if(rect)draft.subjectBoxes[angle]=rect;
    }
    const preview=await personalBasePhoto({...profile,modelId:draft.id},{models:[draft],photos:{}},angle);
    if(!live())return;
    const {crop:frame,headBox}=draft.figures[angle];
    if(headBox)showBox({x:(frame.x+headBox.x*frame.width)/raw.naturalWidth,y:(frame.y+headBox.y*frame.height)/raw.naturalHeight,width:headBox.width*frame.width/raw.naturalWidth,height:headBox.height*frame.height/raw.naturalHeight});
    previewReady=true;result.src=preview;result.hidden=false;adjust.open=false;status.textContent=draft.photoMode==='original'?'원본 사진 미리보기':'내 전신 기본 착장 미리보기';
   })().catch(error=>{if(live()){adjust.open=error.code==='HEAD_BOX_REQUIRED';status.textContent=error.message||'전신이 선명하게 나온 사진을 선택해 주세요.';}});
   return pending;
  }
  section.querySelector('input').onchange=e=>{const file=e.target.files[0];if(file)refresh(file)};
  section.querySelector('[data-use-box]').onclick=()=>refresh(null,true);
  if(drop)drop.onclick=()=>{clearEstimates(angle);revision++;pending=null;delete draft.views[angle];delete draft.figures[angle];delete draft.subjectBoxes[angle];section.querySelector('input').value='';drop.hidden=adjust.hidden=result.hidden=true;status.textContent='';update();};
  const slot={angle,wait:()=>pending,ready:()=>previewReady};slots.push(slot);
  if(draft.views[angle])refresh();
 }
 const finish=async name=>{
  if(request)return null;
  await Promise.all(slots.map(s=>s.wait()));
  if(!draft.views.front)throw Error('정면 사진을 선택해 주세요.');
  const unready=slots.find(s=>draft.views[s.angle]&&!s.ready());
  if(unready)throw Error(titles[unready.angle]+' 사진에 머리부터 발끝까지 보이는지 확인해 주세요.');
  for(const a of Object.keys(draft.estimatedViews))await registeredFigure(draft,a);
  const {front,...otherViews}=draft.views;
  const result={...draft,name,img:front,views:otherViews};delete result.heads;delete result.headRevision;
  if(model&&(angles.some(a=>draft.estimatedViews[a]!==model.estimatedViews?.[a])||slots.some(({angle})=>draft.views[angle]!==((angle==='front'?model.views?.front||model.img:model.views?.[angle])||undefined)||
   JSON.stringify(draft.subjectBoxes[angle])!==JSON.stringify(model.subjectBoxes?.[angle]))))result.photoRevision=crypto.randomUUID();
  return result;
 };
 finish.dispose=()=>{disposed=true;request?.abort();};
 finish.update=update;
 finish.photos=()=>Object.fromEntries(slots.map(({angle})=>[angle,form.elements[angle].files[0]||draft.views[angle]]));
 return finish;
}
