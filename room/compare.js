import {identityImage,identityReference} from './identity.js';
import {categories,escapeHTML as esc,normalizeSrc,viewNames} from './common.js';
import {photoKey,getViews,stockModel} from './fitting.js';

import {ensureFit,completeFit} from './fit-library.js';

export function comparisonOutfits(candidate,base,common){
 const shared=common.filter(item=>item&&item.cat!==candidate.cat);
 const sorted=parts=>parts.sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
 return [sorted([...shared,base]),sorted([...shared,candidate])];
}
export function createComparison({state,items,candidateById,stockItems,worn,dialog,persist,isOpen,notify}){
 let session=null;
 const generating=new Set();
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
  if(!p){dialog('compare','내 옷과 비교',body+'<p class="empty">옷장에 같은 종류의 옷을 한 벌 추가한 뒤 비교해 주세요.</p>');return;}
  const [left,right]=existing(p);
  const supported=Object.keys(viewNames).filter(a=>identityReference(state.profile,state.models,a));
  if(!supported.includes(s.angle))s.angle=supported[0]||'front';
  const pairReady=complete(left)&&complete(right),showModels=pairReady&&s.mode==='model'&&!!supported.length;
  if(pairReady)body+='<div class="compare-angles compare-modes">'+[['product','상품 사진'],['model','모델 착장']].map(([v,label])=>'<button data-action="compare-mode" data-value="'+v+'" aria-pressed="'+(s.mode===v)+'">'+label+'</button>').join('')+'</div>';
  const preview=(label,garment,views)=>'<figure><figcaption><span>'+label+'</span><strong>'+esc(garment.name)+'</strong></figcaption><div class="compare-image '+(views[s.angle]?'dressed':'flat')+'">'+(views[s.angle]&&identityReference(state.profile,state.models,s.angle)?identityImage(views[s.angle],state.profile,state.models,s.angle,garment.name+' '+viewNames[s.angle]+' 착장'):'<img src="'+esc(garment.img)+'" alt="'+esc(garment.name+' 상품 사진')+'">')+'</div><small>'+(views[s.angle]?viewNames[s.angle]+' 착장':'상품 사진')+'</small></figure>';
  const base=all.find(i=>i.id===s.base);
  const fixed=p.left.filter(i=>i.cat!==c.cat);
  body+='<div class="compare-pair">'+preview(stockItems().has(base.id)?'옷장 샘플':'내 옷',base,showModels?left:{})+preview('구매 후보',c,showModels?right:{})+'</div>';
  if(showModels)body+='<div class="compare-angles">'+Object.entries(viewNames).filter(([a])=>supported.includes(a)).map(([a,label])=>'<button data-action="compare-angle" data-value="'+a+'" aria-pressed="'+(a===s.angle)+'">'+label+'</button>').join('')+'</div>';
  body+='<details class="compare-fixed"><summary>두 착장에 고정한 옷</summary><p>'+esc(fixed.map(i=>i.name).join(' · '))+'</p><div>'+categories.filter(k=>k!==c.cat&&all.some(i=>i.cat===k)).map(fixedPicker).join('')+'</div></details>';
  const needed=Number(!complete(left))+Number(!complete(right));
  if(needed)body+='<div class="compare-fit"><p>모델과 옷 사진을 OpenAI로 보내요. 새 착장 '+needed+'건을 생성하면 사이트의 API 크레딧을 사용해요.</p><button type="button" data-action="compare-fit" class="btn primary" '+(busy?'disabled':'')+'>'+(busy?'착장 생성 중…':'AI 착장 '+needed+'건 만들기')+'</button></div>';
  if(s.error)body+='<p class="error" role="alert">'+esc(s.error)+'</p>';
  if(c.decision)body+='<p class="muted">저장한 선택 · '+esc(c.decision)+'</p>';
  const footer='<button class="btn" data-action="compare-decision" data-value="기존 옷 입기">기존 옷 입기</button><button class="btn" data-action="compare-decision" data-value="후보 보관">후보 보관</button><button class="btn primary" data-action="purchased">구매했어요</button>';
  dialog('compare','내 옷과 비교',body,footer);
 }
 async function fit(){
  const p=pair();if(!p||generating.has(p.rightKey))return;
  const s=session,focus=s.candidate.id,referenceId=s.base;
  generating.add(p.rightKey);s.error='';draw();
  try{
   const snapshot={...state,profile:p.profile};
   let [left,right]=existing(p);
   if(!complete(left)){
    left=await ensureFit({items:p.left,state:snapshot,focusId:referenceId,existing:left,signal:AbortSignal.timeout(240000)});persist();
   }
   if(!complete(right)){
    await ensureFit({items:p.right,state:snapshot,focusId:focus,comparisonPose:left,existing:right,signal:AbortSignal.timeout(240000)});persist();
   }
  }catch(error){s.error=error.name==='TimeoutError'?'생성 시간이 초과됐어요. 저장된 사진은 다시 사용할 수 있어요.':(error.message||'생성하지 못했어요. 다시 시도해 주세요.');}
  finally{generating.delete(p.rightKey);if(isOpen()&&session)draw();}
 }
 function previewOption(button){
  const slot=button.closest('.fixed-picker'),img=slot?.querySelector('.fixed-thumb img');
  if(!img||img.dataset.previewId===button.dataset.value)return;
  const item=items().find(i=>i.id===button.dataset.value);
  const src=normalizeSrc(item?.img);
  img.dataset.previewId=button.dataset.value;
  img.alt=src?item.name:'';
  img.hidden=!src;
  if(src)img.src=src;else img.removeAttribute('src');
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
 return {start,fit,select,previewOption,angle,mode,decision};
}
