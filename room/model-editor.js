import {escapeHTML as esc} from './common.js';
import {appearanceOf,imageUpload} from './fitting.js';
import {prepareFigure} from './personal-body.js';
import {personalBasePhoto} from './portrait.js';
import {generatedLimbs} from './personal/generated-views.js';

const titles={front:'정면',side:'옆모습',back:'뒷모습'};
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function photoField(angle){
 const label=titles[angle]+' 사진';
 return '<section class="model-camera" data-camera="'+angle+'"><label class="field">'+label+
  '<input type="file" name="'+angle+'" accept="image/jpeg,image/png,image/webp"></label>'+
  '<p class="model-progress subtle" role="status"></p><img class="model-upload-preview" alt="'+titles[angle]+' 기본 착장 미리보기" hidden>'+
  '<details class="model-adjust" hidden><summary>머리 영역 직접 지정</summary>'+
  '<p class="subtle">모자나 정수리부터 턱 끝까지, 양쪽 귀를 포함해 드래그하세요. 키보드는 방향키로 이동하고 +, −로 크기를 조절할 수 있어요.</p>'+
  '<div class="crop-holder"><div class="model-crop" tabindex="0" role="group" aria-label="'+titles[angle]+' 머리 영역"><img draggable="false" alt="영역을 지정할 원본 사진"><span></span></div></div>'+
  '<button class="btn" type="button" data-use-box>이 영역 적용</button></details>'+
  (angle==='front'?'':'<button class="btn optional-photo" type="button" data-drop-photo hidden>이 방향 사진 빼기</button>')+'</section>';
}
export function modelEditorForm(model){
 const inferred=generatedLimbs(model);
 return '<form id="model-form"><label class="field">모델 이름<input name="name" maxlength="18" value="'+esc(model?.name||'')+'" placeholder="내 피팅 모델" required></label>'+
  '<p class="subtle">머리부터 발끝까지 보이는 전신 사진을 올려 주세요. 사진 속 체형과 자세에 옷을 맞춰요. '+(inferred?'반팔과 반바지에서는 원래 옷에 가려진 팔과 다리를 AI 이미지로 보완해요.':'반팔·반바지를 입어 볼 때는 팔과 다리가 보이는 사진이 좋아요.')+' 사진은 이 기기에서 처리돼요.</p>'+
  photoField('front')+'<details class="model-directions"><summary>옆·뒤 사진 추가 (선택)</summary><p class="subtle">'+(inferred?'이 모델에는 AI로 만든 옆·뒤 사진이 있어요. 직접 찍은 사진을 등록하면 해당 방향에 우선 사용해요. ':'')+'옆모습은 왼쪽을 바라본 사진을 사용하세요.</p>'+
  photoField('side')+photoField('back')+'</details><p class="error" id="form-error" role="alert"></p></form>';
}

// Keep draft photos separate from the saved model, including while the user
// replaces a file during detection, cancels the dialog or corrects a crop.
export function mountModelEditor(form,model,profile){
 const draft={...model,id:model?.id||crypto.randomUUID(),views:{...model?.views},figures:{...model?.figures},subjectBoxes:{...model?.subjectBoxes},
  originalSettings:model?.originalSettings||appearanceOf(profile)};
 draft.views.front||=model?.img||'';
 const slots=[];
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
     delete draft.figures[angle];delete draft.subjectBoxes[angle];delete draft.views[angle];adjust.hidden=true;
     const src=await imageUpload(file,2000,{lossless:true});
     if(!live())return;draft.views[angle]=src;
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
    previewReady=true;result.src=preview;result.hidden=false;adjust.open=false;status.textContent='내 전신 기본 착장 미리보기';
   })().catch(error=>{if(live()){adjust.open=error.code==='HEAD_BOX_REQUIRED';status.textContent=error.message||'전신이 선명하게 나온 사진을 선택해 주세요.';}});
   return pending;
  }
  section.querySelector('input').onchange=e=>{const file=e.target.files[0];if(file)refresh(file)};
  section.querySelector('[data-use-box]').onclick=()=>refresh(null,true);
  if(drop)drop.onclick=()=>{revision++;pending=null;delete draft.views[angle];delete draft.figures[angle];delete draft.subjectBoxes[angle];section.querySelector('input').value='';drop.hidden=adjust.hidden=result.hidden=true;status.textContent='';};
  const slot={angle,wait:()=>pending,ready:()=>previewReady};slots.push(slot);
  if(draft.views[angle])refresh();
 }
 return async name=>{
  await Promise.all(slots.map(s=>s.wait()));
  if(!draft.views.front)throw Error('정면 사진을 선택해 주세요.');
  const unready=slots.find(s=>draft.views[s.angle]&&!s.ready());
  if(unready)throw Error(titles[unready.angle]+' 사진에 머리부터 발끝까지 보이는지 확인해 주세요.');
  const {front,...otherViews}=draft.views;
  const result={...draft,name,img:front,views:otherViews};delete result.heads;delete result.headRevision;
  return result;
 };
}
