import {createImageProgress} from './image-progress.js';
import {generationTimeout,personalStudio} from './generation.js';
import {canUsePaidAI} from './account.js';
import {portraitImage} from './portrait.js';
import {categories,escapeHTML as esc,normalizeSrc,viewNames} from './common.js';
import {photoKey,getViews,stockModel,fittedStudio} from './fitting.js';

import {ensureFit,completeFit,pendingReview} from './fit-library.js';

export function comparisonOutfits(candidate,base,common){
 const shared=common.filter(item=>item&&item.cat!==candidate.cat);
 const sorted=parts=>parts.sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
 return [sorted([...shared,base]),sorted([...shared,candidate])];
}
export function createComparison({state,review,items,candidateById,stockItems,worn,dialog,persist,isOpen,notify,directionInfo=()=>({})}){
 let session=null;
 const generating=new Map();
 function start(id){
  const candidate=candidateById(id);if(!candidate)return;
  const all=items();
  const pool=all.filter(i=>i.cat===candidate.cat);
  const selected=worn().filter(i=>all.some(row=>row.id===i.id));
  const base=pool.find(i=>!stockItems().has(i.id))||selected.find(i=>i.cat===candidate.cat)||pool[0];
  const fixed={};
  for(const cat of categories){
   if(cat===candidate.cat)continue;
   fixed[cat]=(selected.find(i=>i.cat===cat)||(['상의','하의','신발'].includes(cat)&&all.find(i=>i.cat===cat)))?.id||'';
  }
  session={candidate,base:base?.id,fixed,angle:'front',mode:'model',error:''};draw();
 }
 function pair(){
  const all=items(),byId=new Map(all.map(i=>[i.id,i]));
  const base=byId.get(session.base);if(!base)return null;
  const [left,right]=comparisonOutfits(session.candidate,base,Object.values(session.fixed).map(id=>byId.get(id)).filter(Boolean));
  const profile={...state.profile},leftKey=photoKey(left,profile),rightKey=photoKey(right,profile);
  return {left,right,profile,leftKey,rightKey};
 }
 function existing(p){
  const left=stockModel(p.profile)?getViews(p.left,{...state,profile:p.profile}):state.photos[p.leftKey]||{};
  return [left,state.photos[p.rightKey]||{}];
 }
 const complete=completeFit;
 function draw(){
  const s=session,c=s.candidate,all=items(),p=pair(),busy=p&&generating.has(p.rightKey);
  const itemLabel=i=>i.name+(stockItems().has(i.id)?' · 샘플':' · 내 옷');
  const baseOptions=all.filter(i=>i.cat===c.cat).map(i=>'<option value="'+esc(i.id)+'" '+(s.base===i.id?'selected':'')+'>'+esc(itemLabel(i))+'</option>');
  let body='<label>'+esc('비교할 '+c.cat)+'<select data-compare-slot="base" '+(busy?'disabled':'')+'>'+baseOptions.join('')+'</select></label>';
  const fixedPicker=cat=>{
   const available=all.filter(i=>i.cat===cat),current=available.find(i=>i.id===s.fixed[cat]);
   const title=current?itemLabel(current):'사용 안 함';
   const option=(id,name)=>'<button type="button" data-action="fixed-choice" data-slot="'+esc(cat)+'" data-value="'+esc(id)+'" aria-pressed="'+((current?.id||'')===id)+'" '+(busy?'disabled':'')+'>'+esc(name)+'</button>';
   const options=available.map(item=>option(item.id,itemLabel(item)));
   if(!['상의','하의','신발'].includes(cat))options.unshift(option('','사용 안 함'));
   const src=normalizeSrc(current?.img);
   return '<div class="fixed-field"><span>'+esc(cat)+'</span><details class="fixed-picker" name="compare-fixed-choice" data-slot="'+esc(cat)+'">'+
    '<summary aria-label="'+esc(cat+' 선택, '+title)+'">'+esc(title)+'</summary><div class="fixed-menu"><div class="fixed-list" aria-label="'+esc(cat)+'">'+options.join('')+'</div>'+
    '<div class="fixed-thumb"><img '+(src?'src="'+esc(src)+'" alt="'+esc(current.name)+'"':'alt="" hidden')+'></div></div></details></div>';
  };
  if(!p){dialog('compare','내 옷과 비교',body+'<p class="empty">같은 종류의 옷을 추가하세요.</p>');return;}
  const [left,right]=existing(p);
  const pairReady=!busy&&complete(left)&&complete(right),showModels=pairReady&&s.mode==='model';
  if(pairReady)body+='<div class="compare-angles compare-modes">'+[['product','상품 사진'],['model','모델 착장']].map(([v,label])=>'<button data-action="compare-mode" data-value="'+v+'" aria-pressed="'+(s.mode===v)+'">'+label+'</button>').join('')+'</div>';
  const studio=(views,parts)=>views[s.angle]&&state.photos[photoKey(parts,p.profile)]?.[s.angle]===views[s.angle]?
   fittedStudio(parts,p.profile,state,views[s.angle],s.angle):null;
  const directions=showModels?[directionInfo(p.profile,s.angle,studio(left,p.left)),directionInfo(p.profile,s.angle,studio(right,p.right))]:[];
  const direction=directions.find(d=>d.gate)||directions.find(d=>d.note)||{};
  const preview=(label,garment,views,parts)=>{
   const src=views[s.angle];
   const image=src?portraitImage(src,p.profile,s.angle,state,{ids:parts.map(i=>i.id),studio:studio(views,parts),alt:garment.name+' '+viewNames[s.angle]+' 착장'}):'<img src="'+esc(garment.img)+'" alt="'+esc(garment.name+' 상품 사진')+'">';
   return '<figure><figcaption><span>'+label+'</span><strong>'+esc(garment.name)+'</strong></figcaption><div class="compare-image '+(src?'dressed':'flat')+'">'+image+'</div><small>'+(src?viewNames[s.angle]+' 착장':'상품 사진')+'</small></figure>';
  };
  const base=all.find(i=>i.id===s.base);
  const fixed=p.left.filter(i=>i.cat!==c.cat);
  body+=direction.gate||'<div class="compare-pair">'+preview(stockItems().has(base.id)?'옷장 샘플':'내 옷',base,showModels?left:{},p.left)+preview('구매 후보',c,showModels?right:{},p.right)+'</div>'+(direction.note?'<p>'+esc(direction.note)+'</p>':'');
  if(showModels)body+='<div class="compare-angles">'+Object.entries(viewNames).map(([a,label])=>'<button data-action="compare-angle" data-value="'+a+'" aria-pressed="'+(a===s.angle)+'">'+label+'</button>').join('')+'</div>';
  body+='<details class="compare-fixed"><summary>두 착장에 고정한 옷</summary><p>'+esc(fixed.map(i=>i.name).join(' · '))+'</p><div>'+categories.filter(k=>k!==c.cat&&all.some(i=>i.cat===k)).map(fixedPicker).join('')+'</div></details>';
  const needed=Number(!complete(left))+Number(!complete(right));
  const waiting=[p.leftKey,p.rightKey].find(key=>pendingReview(key));
  if(busy)body+=generating.get(p.rightKey).markup;
  else if(waiting)body+='<button class="btn primary" data-action="review-open" data-id="'+esc(waiting)+'">피팅 사진 확인</button>';
  else if(canUsePaidAI&&needed)body+='<div class="compare-fit"><p>'+(personalStudio?'내 ChatGPT로 착장 사진을 만들어요.':'모델·옷 사진을 OpenAI에 전송 · 생성·무늬 검사에 크레딧 사용')+'</p><button type="button" data-action="compare-fit" class="btn primary">AI 착장 '+needed+'건 만들기</button></div>';
  if(s.error)body+='<p class="error" role="alert">'+esc(s.error)+'</p>';
  if(c.decision)body+='<p class="muted">저장한 선택 · '+esc(c.decision)+'</p>';
  const footer='<button class="btn" data-action="compare-decision" data-value="기존 옷 입기">기존 옷 입기</button><button class="btn" data-action="compare-decision" data-value="후보 보관">후보 보관</button><button class="btn primary" data-action="purchased">구매했어요</button>';
  dialog('compare','내 옷과 비교',body,footer);
 }
 async function fit(){
  if(!canUsePaidAI)return;
  const p=pair();if(!p||generating.has(p.rightKey))return;
  const s=session,focus=s.candidate.id,referenceId=s.base;
  const progress=createImageProgress();
  generating.set(p.rightKey,progress);s.error='';draw();
  try{
   await progress.run(async()=>{
    const snapshot={...state,profile:p.profile};
    let [left,right]=existing(p);
    const count=Number(!complete(left))+Number(!complete(right));
    let step=0;
    if(!complete(left)){
     left=await ensureFit({items:p.left,state:snapshot,focusId:referenceId,existing:left,onPhase:progress.segment(step++,count),signal:AbortSignal.timeout(generationTimeout)});persist();
    }
    if(!complete(right)){
     await ensureFit({items:p.right,state:snapshot,focusId:focus,comparisonPose:left,existing:right,onPhase:progress.segment(step,count),signal:AbortSignal.timeout(generationTimeout)});persist();
    }
   });
  }catch(error){
   if(error.code==='FIT_REVIEW'){
    if(isOpen()&&session===s)review(error.key);
    return;
   }
   s.error=error.name==='TimeoutError'?'생성 시간이 초과됐어요. 저장된 사진은 다시 사용할 수 있어요.':(error.message||'생성하지 못했어요. 다시 시도해 주세요.');}
  finally{progress.dispose();generating.delete(p.rightKey);if(isOpen()&&session)draw();}
 }
 function select(slot,id){
  if(!session||generating.has(pair()?.rightKey))return;
  if(slot==='base')session.base=id;else session.fixed[slot]=id;
  const previousScroll=document.querySelector('#drawer .sheet-scroll')?.scrollTop||0;
  session.error='';session.angle='front';draw();
  if(slot!=='base'){
   const fixed=document.querySelector('#drawer .compare-fixed');if(!fixed)return;
   fixed.open=true;
   fixed.closest('.sheet-scroll').scrollTop=previousScroll;
   fixed.querySelector('.fixed-picker[data-slot="'+CSS.escape(slot)+'"] summary')?.focus({preventScroll:true});
  }
 }
 function mode(value){if(value==='product'||value==='model'){session.mode=value;draw();}}
 function angle(value){if(viewNames[value]){session.angle=value;draw();}}
 function decision(value){const c=candidateById(session.candidate.id);if(c){c.decision=value;persist();draw();notify('비교 결과를 저장했어요.');}}
 return {start,fit,select,angle,mode,decision};
}
