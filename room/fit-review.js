import {escapeHTML as esc,viewNames} from './common.js';
import {pendingReview,pendingReviews,decideReview,fitProfile} from './fit-library.js';
import {fittedStudio} from './fitting.js';
import {portraitImage} from './portrait.js';

export function reviewList(){
 const entries=pendingReviews();
 if(!entries.length)return '';
 return '<div class="review-list"><h3>확인 대기 · '+entries.length+'</h3>'+entries.map(([key,d])=>
  '<button type="button" class="btn" data-action="review-open" data-id="'+esc(key)+'"><span><b>'+esc(d.model)+'</b> · '+esc(d.record.names.join(' · '))+'</span><strong>사진 확인</strong></button>').join('')+'</div>';
}

function reviewPhoto(key,state,angle){
 const {record,model}=pendingReview(key),profile=fitProfile(key);
 const preview={...state,photos:{[key]:record}};
 const studio=fittedStudio(record.items,profile,preview,record[angle],angle);
 const image=portraitImage(record[angle],profile,angle,preview,{studio,alt:model+' '+viewNames[angle]+'모습'});
 return {image,profile,studio};
}

export function stageReviewPhoto(key,state,angle,directionInfo){
 const {image,profile,studio}=reviewPhoto(key,state,angle);
 const note=directionInfo(profile,angle,studio).note;
 return '<div class="fit-figure">'+image+'</div>'+(note?'<span class="generated-angle-note">'+esc(note)+'</span>':'');
}

export function reviewPanel(key,state,directionInfo,zoom=false,confirm=false){
 const draft=pendingReview(key),{record,model,issues}=draft;
 const cards=Object.entries(viewNames).map(([angle,label])=>{
  const {image,profile,studio}=reviewPhoto(key,state,angle);
  const note=directionInfo(profile,angle,studio).note;
  const messages=issues.filter(i=>i.angle===angle).map(i=>i.message);
  const tip=messages.length?'<p>'+esc(messages.join(' '))+'</p>':'';
  return '<figure><div class="review-photo">'+image+'</div><figcaption><strong>'+label+'모습</strong>'+
   (messages.length?'<span>확인 필요</span>':'')+(note?'<small>'+esc(note)+'</small>':'')+tip+'</figcaption></figure>';
 }).join('');
 const note=draft.temporary?'저장 공간 부족 · 새로고침 전에 저장하세요.':'나 → AI 코디 사진 → 확인 대기';
 const body='<div class="review-intro"><div><strong>'+esc(model)+'</strong><p>'+esc(record.names.join(' · '))+'</p></div>'+
  '<button class="btn" data-action="review-zoom" aria-pressed="'+zoom+'">'+(zoom?'전신 보기':'얼굴·목선 확대')+'</button></div>'+
  '<div class="review-grid'+(zoom?' zoom':'')+'">'+cards+'</div>'+
  issues.filter(i=>!i.angle).map(i=>'<p>'+esc(i.message)+'</p>').join('')+
  '<p class="review-guide">'+note+' · 검토 및 저장 무료</p><p class="error" id="form-error" role="alert"></p>';
 const footer=confirm?
  '<span>세 장을 모두 버리면 복구할 수 없어요.</span><button class="btn" data-action="review-back">취소</button><button class="btn danger" data-action="review-drop">사진 버리기</button>':
  '<button class="btn" data-action="review-ask">버리기</button><button class="btn" data-action="close">나중에 확인</button><button class="btn primary" data-action="review-save">세 장 저장</button>';
 return {body,footer};
}

export function fitReviewUI({state,dialog,directionInfo,finish}){
 let key,id,zoom=false,confirm=false,working=false;
 function draw(){
  if(pendingReview(key)?.id!==id)throw Error('확인 대기 목록을 다시 열어 주세요.');
  const {body,footer}=reviewPanel(key,state,directionInfo,zoom,confirm);
  dialog('fit-review','AI 피팅 사진 확인',body,footer);
 }
 function open(next){
  const draft=pendingReview(next);
  if(!draft)throw Error('이미 처리한 사진이에요.');
  key=next;id=draft.id;zoom=confirm=false;draw();
 }
 async function act(action){
  if(working)return;
  if(action==='review-zoom'){zoom=!zoom;return draw();}
  if(action==='review-ask'||action==='review-back'){confirm=action==='review-ask';return draw();}
  if(action!=='review-save'&&action!=='review-drop')return;
  if(action==='review-save'){
   const photos=[...document.querySelectorAll('.review-photo img')];
   if(photos.length!==3||photos.some(i=>!i.complete||!i.naturalWidth))throw Error('세 방향 사진이 모두 표시된 뒤 저장해 주세요.');
  }
  const target=key;
  working=true;
  try{
   const saved=await decideReview(state,target,id,action==='review-save');
   finish(target,saved);

  }finally{working=false;}
 }
 return {open,act};
}
