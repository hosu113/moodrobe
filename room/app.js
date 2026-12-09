import {generationTimeout,personalStudio,localStudio,generationCost,requestAnalysis} from './generation.js';
import {fitReviewUI,reviewList,stageReviewPhoto} from './fit-review.js';
import {accountKey,canUsePaidAI,signOutPath,wardrobeAccount} from './account.js';
import {createWardrobeSync} from './wardrobe-sync.js';
import {paintPortraits,portraitImage,portraitSource,personalReference,setPortraitCatalog} from './portrait.js';
import {modelEditorForm,mountModelEditor} from './model-editor.js';
import {modelModePicker,mountModelModes} from './model-mode.js';
import {registeredFigure} from './personal-body.js';
import {generatedView,linkGeneratedViews} from './personal/generated-views.js';
import {loadBitmap} from './photo-cutout.js';
import {rankForDay,corePieces,rotationDays} from './outfit-rotation.js';
import {createCombinationFitting} from './combination-fitting.js';
import {savedLooks,resolveSavedLook,restorePiece,garmentSwatch,coverPhoto,availableSavedLook} from './saved-styling.js';
import {plannerShoppingNeed,exampleItems,exampleById} from './style-examples.js';
import {wardrobeCombos} from './wardrobe-planner.js';
import {styledLooks} from './mood-looks.js';
import {createComparison} from './compare.js';
import {activities,otherActivity,activityTextLimit,makePlan,planLabel,scorePlan} from './day-plan.js';
import {$,escapeHTML as esc,icon,dayKey,dateAt,weekday,longDate,categories,moods,events,viewNames,looksFor,hairChoices,defaultProfile,thermalOffset,findPreset,signature,notify,swatch,normalizeSrc} from './common.js';
import {state,load,persist as persistLocal,getDay,readDay,registrationDraft} from './store.js';
import {outfitNotes} from './outfit-notes.js';
import {describeOutfit,scoreLook,conditions} from './styling.js';
import {composeLocal,localPlan} from './local-fit.js';
import {studioSelection} from './studio-wardrobe.js';
import {deferDeckRefresh} from './shop-swipe-deck.js';
import {createShelfTabs} from './shelf-tabs.js';
import {createRubberDock} from './rubber-dock.js';
import {createSchedulePrompt} from './schedule-prompt.js';
import {photoProductId,isPlannerProduct,thumbnail} from './musinsa.js';
import {pendingSearches,needsShoppingSearch,shoppingSearchVersion,useLocalWeather,shoppingPanel,shoppingSection,searchNeed,addProduct,shoppingPicks,toggleShoppingPick,shoppingTryOn,loadProductPhoto,retryProductImage} from './schedule-chat.js';
document.addEventListener('error',retryProductImage,true);
import {colorSwatches} from './garment-palette.js';
import {classifyGarment,classifyPhoto,suggestedSlot,hoodState} from './garment.js';
import {modelFigure,paintModel,bodyDimensions} from './model-preview.js';
import {paintGarmentDetails} from './portrait-matte.js';
import {weather,regions,briefWeather,season,startWeather,refreshWeather} from './weather.js';
import {getViews,selectedFitViews,fittedStudio,stockModel,photoKey,imageUpload,referenceSheet,personalModel,modelPhoto,appearanceOf} from './fitting.js';
import {printReferences} from './garment-print.js';
import {nestedHoods} from './personal/nested-hoods.js';

import {createImageProgress} from './image-progress.js';
import {storeSyncedFit,fitArchiveReady,pendingReview,decideReview,uploadedFit,completeFit,deleteFits,forgetFits,ensureFit,fittingPreview,earlierFitView,needsOutfitRefresh,fitPieces,fitProfile,loadFitLibrary,needsGarmentFit,savedFits} from './fit-library.js';

const today=dayKey(new Date()), orderedViews=Object.keys(viewNames);
const pageFromLocation=()=>{
 const view=location.hash.slice(1)||new URLSearchParams(location.search).get('view');
 return ['closet','candidates','me'].includes(view)?view:'today';
};
let page=pageFromLocation(), selectedDay=today, angle='front', filter='전체', search='', catalog=[], tabScroll=0;
let modal=null, focusReturn=null, albumIndex=0, draftPics=[], draftCover='', fileBusy=false;
let sequence=0, briefBusy=false, savedSnapshot=null;
let previewCombination=null;
let pendingBrief=null,renderAfterComposition=false;
const mountShelfTabs=createShelfTabs();
const updateDock=createRubberDock($('.rubber-dock'),view=>{savedSnapshot=null;go(view);},dockSummary);
const schedulePrompt=createSchedulePrompt({onCompositionEnd(){
 if(renderAfterComposition){renderAfterComposition=false;queueMicrotask(render);}
}});
const briefDrafts=new Map();
const draftKey=()=>state.profile.gender+'/'+selectedDay;
const activeFits=new Map(), fitErrors=new Map();
function estimateLabel(model,view){
 if(view==='front')return '';
 const generated=model?.registration?.version===1&&!model.registration.imported&&!model.registration.references?.[view];
 return generated||(!model?.views?.[view]&&model?.estimatedViews?.[view])?'AI 예상 '+viewNames[view]+'모습':'';
}
let stockItems=new Map(), innerPreview=false;
const usedProfile=()=>state.profile;
const photoState=()=>({...state,profile:usedProfile()});
const day=()=>getDay(selectedDay,usedProfile().gender);
const allItems=()=>[...new Map([...catalog,...state.userItems].map(i=>[i.id,i])).values()].filter(i=>!state.hidden.includes(i.id)).map(i=>({...i,...state.edits[i.id]}));
const items=()=>allItems().filter(i=>(i.gender||'남성')===state.profile.gender||i.gender==='공용');
const candidateById=id=>state.candidates.find(item=>item.id===id);
const shelfItems=()=>page==='candidates'?state.candidates:items();
const itemById=id=>allItems().find(i=>i.id===id)||candidateById(id)||exampleById(id);
const registeredItems=()=>[...allItems(),...state.candidates];
const fittingItems=()=>[...registeredItems(),...exampleItems];
const fitEvidence=()=>[...state.saved,...Object.values(state.history),...Object.values(state.photos)].flatMap(record=>record?.items||[]);
// Shopping-only pieces belong to the day where the wearer applied the fitting.
const appliedShopItems=d=>shoppingPicks({picks:d.schedule?.appliedProducts},[]).map(p=>p.item);
const dayItem=(id,d)=>{
 const live=itemById(id)||appliedShopItems(d).find(item=>item.id===id);
 return live&&(d.retainedParts?.find(item=>item.id===id)||live);
};
const albumLooks=()=>savedLooks(state.photos,usedProfile(),fittingItems(),fitEvidence());
function archiveLook(key){
 const record=state.photos[key];
 if(!key||!completeFit(record))return null;
 return resolveSavedLook(key,record,usedProfile(),fittingItems(),undefined,fitEvidence());
}
function activeArchive(){
 if(savedSnapshot)return null;
 return day().archiveKey?archiveLook(day().archiveKey):null;
}
function archiveCaption(look){
 if(!look.exactModel)return '저장한 AI 코디';
 if(!look.editable)return '저장 당시 옷차림';
 return '저장한 AI 코디';
}
const stylingContext=()=>({date:selectedDay,weather:weatherNow(),thermal:usedProfile().thermal,comment:brief(),mood:mood(),plan:day().plan});
function outfitOptions(){
 const unique=new Map(),owned=new Map(allItems().map(i=>[i.id,i]));
 for(const look of albumLooks().filter(p=>p.rankable&&availableSavedLook(p,owned))){
  const id=JSON.stringify(fitPieces(look.key)),previous=unique.get(id);
  if(!previous||(!previous.exactModel&&look.exactModel)||(previous.exactModel===look.exactModel&&!previous.exactItems&&look.exactItems))unique.set(id,look);
 }
 // One set of clothes gets one place in the ranking. For an identical set,
 // use the current model's image when both an old photo and a preset exist.
 const gender=usedProfile().gender;
 const presets=[...looksFor(gender),...styledLooks(gender,owned)],presetIds=new Set(presets.map(p=>signature(p.ids)));
 const archived=[...unique.values()].filter(p=>!p.exactItems||p.exactModel||personalModel(usedProfile())||!presetIds.has(signature(p.ids)));
 const seen=new Set(archived.filter(p=>p.exactItems).map(p=>signature(p.ids)));
 return [...presets.filter(p=>!seen.has(signature(p.ids))),...archived];
}
function respectsLocks(look,locks,byId){
 return locks.every(id=>{
  if(!look.ids.includes(id))return false;
  if(!look.design)return true;
  const live=day().retainedParts?.find(i=>i.id===id)||(byId?byId.get(id):itemById(id)),original=look.parts.find(i=>i.id===id);
  return live&&original&&original.cat===live.cat&&original.name===live.name&&String(original.revision||0)===String(live.revision||0);
 });
}
const matchesLocks=look=>respectsLocks(look,day().locks);
function applyAlbumLook(key){
 const look=archiveLook(key);if(!look)return;
 if(!availableSavedLook(look,new Set(fittingItems().map(i=>i.id))))return notify('옷장에 없는 옷이 포함된 코디예요.');
 if(look.gender!==state.profile.gender&&['남성','여성'].includes(look.gender))setProfile('gender',look.gender);
 if(!matchesLocks(look))return notify('고정한 옷을 풀면 이 코디를 선택할 수 있어요.');
 prepareChange();day().automatic=false;selectOutfit(look.ids,look);go('today');
}
const defaultModel=p=>!personalModel(p);
const chosenModel=p=>state.models.find(m=>m.id===p.modelId);
const modelReference=p=>modelPhoto(p,state.models);
const migrationStarted=new WeakSet();
async function migrateActiveModel(){
 const p=viewingProfile(usedProfile()),m=chosenModel(p);
 if(!m||migrationStarted.has(m))return;
 migrationStarted.add(m);
 const linked=await linkGeneratedViews(m).catch(()=>false);
 if(!state.models.includes(m))return;
 if(linked&&chosenModel(viewingProfile(usedProfile()))===m&&page==='today')render();
 const available=orderedViews.filter(a=>personalReference(p,a,state)&&!generatedView(m,a));
 const previous=available.map(a=>m.figures?.[a]);
 if(available.length)Promise.allSettled(available.map(a=>registeredFigure(m,a))).then(results=>{
  if(state.models.includes(m)&&results.some((r,i)=>r.status==='fulfilled'&&r.value!==previous[i]))persist();
 });
}
let profileAngle='front';
function profileCaption(p){
 const model=chosenModel(p);
 if(!model)return '기본 티셔츠 · 스트레이트 팬츠';
 const original=model.photoMode==='original';
 if(!original&&!model.registration)return esc(model.name)+' · 내 전신 · 기본 상의와 긴바지';
 const views=orderedViews.filter(a=>!original||a==='front'||model.views?.[a]||model.estimatedViews?.[a]);
 const buttons=views.length>1?'<div class="registration-angles" role="group" aria-label="모델 사진 방향">'+views.map(a=>mk('profile-view',estimateLabel(model,a)||viewNames[a]+(original?' 원본 사진':' 기본 착장'),viewNames[a],a===profileAngle?'on':'','data-value="'+a+'" aria-pressed="'+(a===profileAngle)+'"')).join('')+'</div>':'';
 return buttons+esc(model.name)+(estimateLabel(model,profileAngle)?' · '+estimateLabel(model,profileAngle):original?' · 원본 사진':' · AI 기본 착장');
}
function profileFigure(p){
 if(defaultModel(p))return modelFigure(modelReference(p),p.gender+' 모델 전신 미리보기');
 const h=(bodyDimensions(previewProfile(p)).heightFraction*100).toFixed(2);
 const model=chosenModel(p),view=(model?.registration||model?.photoMode==='original')&&(model.views?.[profileAngle]||model.estimatedViews?.[profileAngle])?profileAngle:'front';
 return '<div class="fit-figure" style="--figure-height:'+h+'%">'+portraitImage('',p,view,state,{alt:'내 전신 '+viewNames[view]+'모습'})+'</div>';
}
const previewProfile=p=>personalModel(p)?defaultProfile:p;
function preferredLookup(id,gender=state.profile.gender){
 return rankLooks(looksFor(gender).filter(p=>p.ids.includes(id)&&p.ids.every(k=>itemById(k))),day().comment)[0];
}
function onePerSlot(parts,locks=[]){
 const slots=new Map();
 const priority=i=>locks.includes(i.id)?3:state.userItems.some(row=>row.id===i.id)?2:1;
 for(const part of parts){
  const current=slots.get(part.cat);
  if(!current||priority(part)>priority(current))slots.set(part.cat,part);
 }
 return [...slots.values()].sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat));
}
function worn(){
 const d=day();
 const recorded=savedSnapshot?.items?.map(item=>restorePiece(item,fittingItems(),fitEvidence()));
 return onePerSlot(recorded||activeArchive()?.parts||d.ids.map(id=>dayItem(id,d)).filter(Boolean),savedSnapshot?[]:d.locks);
}
const hasUploadedItem=list=>list.some(i=>!stockItems.has(i.id));
const addedGarment=i=>!stockItems.has(i.id)&&(state.userItems.some(row=>row.id===i.id)||Boolean(candidateById(i.id))||isPlannerProduct(i));
// A saved outfit supplies garment choices across models. Its image belongs to
// the profile that produced it, including when an old diary entry is reopened.
function dayUploadedFit(pieces){
 return uploadedFit(pieces,usedProfile(),state,savedSnapshot?savedSnapshot.archiveKey:day().archiveKey,savedSnapshot);
}
function views(){
 const pieces=worn(),profile=usedProfile();
 if(hasUploadedItem(pieces))return dayUploadedFit(pieces).views;
 const selectedKey=savedSnapshot?savedSnapshot.archiveKey:day().archiveKey;
 const fitted=selectedFitViews(pieces,profile,state.photos,selectedKey,savedSnapshot);
 const fallback=getViews(pieces,photoState());
 return Object.fromEntries(orderedViews.map(a=>[a,fitted[a]||normalizeSrc(fallback[a])]));
}
function photoOrigin(photos,angle,...records){
 const src=photos[angle];
 for(const rec of records)if(rec?.[angle]===src&&rec?.origins?.[angle])return rec.origins[angle];
 if(src?.startsWith('/room/'))return 'stock';
 return orderedViews.every(a=>photos[a]?.startsWith('data:image/webp;base64,'))?'legacy':'upload';
}
function viewingProfile(original){
 const current=state.profile;
 if(personalModel(current))return current;
 return original?.gender&&original.gender!==current.gender?{...defaultProfile,...original}:current;
}
function albumProfile(key){return viewingProfile(fitProfile(key));}
function albumFit(key,angle='front'){
 const profile=albumProfile(key),items=archiveLook(key)?.parts||[];
 return hasUploadedItem(fitPieces(key))||photoKey([],profile)===photoKey([],fitProfile(key))?
  fittedStudio(items,profile,state,state.photos[key]?.[angle],angle,key):null;
}
const localReading=()=>day().manualWeather||weather.days[selectedDay]||{};
const activeChat=()=>savedSnapshot?null:day().schedule;
const weatherNow=()=>savedSnapshot?.weather||(activeChat()&&!activeChat().useLocal?{label:activeChat().context,example:true}:localReading());
const brief=()=>savedSnapshot?.comment??day().comment;
const mood=()=>savedSnapshot?.mood||day().mood;
const mk=(action,label,body,cls='',extra='')=>'<button type="button" data-action="'+esc(action)+'" aria-label="'+esc(label)+'" class="'+cls+'" '+extra+'>'+body+'</button>';
const fields=(label,body,wide='')=>'<label class="'+wide+'">'+esc(label)+body+'</label>';
const opt=(values,selected)=>values.map(v=>'<option '+(String(v)===String(selected)?'selected':'')+' value="'+esc(v)+'">'+esc(v)+'</option>').join('');
const bullet=color=>'<i class="dot" style="background:'+swatch(color)+'"></i>';
function dayItemsKey(){return photoKey(worn(),usedProfile());}
function go(p){if(page!==p&&['closet','candidates'].includes(p)){filter='전체';search='';}if(modal)closeDialog();page=p;const url='/studio?view='+p;if(location.pathname+location.search+location.hash!==url)history.pushState(null,'',url);render();window.scrollTo(0,0);}
function retainMissing(d,parts){
 const saved=parts.filter(item=>{
  const live=itemById(item.id);
  return !live||live.cat!==item.cat||live.name!==item.name||String(live.revision||0)!==String(item.revision||0);
 });
 if(saved.length)d.retainedParts=saved.map(item=>!coverPhoto(item)&&d.archiveKey?{...item,detailFitKey:d.archiveKey}:item);
 else delete d.retainedParts;
}
function prepareChange(){
 previewCombination=null;
 innerPreview=false;
 if(savedSnapshot){
  const d=day(),parts=worn().filter(i=>itemById(i.id));
  const look=archiveLook(savedSnapshot.archiveKey);
  d.archiveKey=availableSavedLook(look,new Set(fittingItems().map(i=>i.id)))?look.key:undefined;d.ids=parts.map(i=>i.id);
  retainMissing(d,parts);savedSnapshot=null;
 }
 if(pendingBrief){
  const {key,message,controller}=pendingBrief;
  if(briefBusy&&!briefDrafts.has(key))briefDrafts.set(key,message);
  controller.abort();pendingBrief=null;
 }
 sequence++;briefBusy=false;
}
function repairIds(){
 const wardrobe=registeredItems();
 for(const d of Object.values(state.days)){
  const byId=new Map([...appliedShopItems(d),...wardrobe].map(i=>[i.id,i]));
  const look=archiveLook(d.archiveKey);
  if(availableSavedLook(look,byId)){
   d.ids=look.ids;
   retainMissing(d,look.parts);
  }else{
   delete d.archiveKey;
   const prior=look?.parts||d.retainedParts||[];
   const ids=look?.ids||d.ids||[];
   const parts=onePerSlot(ids.filter(id=>byId.has(id)).map(id=>prior.find(i=>i.id===id)||byId.get(id)),d.locks||[]);
   if(look||parts.length<ids.length){d.automatic=!d.schedule;d.reason='';}
   d.ids=parts.map(i=>i.id);
   retainMissing(d,parts);
  }
  d.locks=(d.locks||[]).filter(id=>d.ids.includes(id));
 }
}
function currentNotes(parts){
 const d=day();
 const source=savedSnapshot||d;
 const context={mood:mood(),comment:source.comment,plan:source.plan,
  weather:savedSnapshot?savedSnapshot.weather:weatherNow(),thermal:(savedSnapshot?.profile||usedProfile()).thermal};
 if(!savedSnapshot&&d.schedule?.signature===signature(parts.map(i=>i.id)))return {features:d.schedule.reason,wear:d.schedule.tip};
 return outfitNotes(parts,context);
}
function emptyOutfitNote(){
 return savedSnapshot?.archiveKey||day().archiveKey?'사진에 옷 정보가 남아 있지 않아요.':(!savedSnapshot&&day().reason)||'옷장에서 입을 옷을 골라 주세요.';
}
function notesMarkup(notes){
 if(!notes)return '<p>'+esc(emptyOutfitNote())+'</p>';
 const sections=[['코디 포인트',notes.features],['입는 팁',notes.wear]];
 return '<dl class="outfit-notes">'+sections.map(([title,body])=>
  '<div><dt>'+title+'</dt><dd>'+esc(body)+'</dd></div>').join('')+'</dl>';
}
function fittedParts(p,byId,locks){
 const parts=p.parts?[...p.parts]:p.ids.map(id=>byId.get(id)).filter(Boolean);
 for(const id of locks){
  if(p.design||parts.some(i=>i.id===id))continue;
  const fixed=byId.get(id);if(!fixed)continue;
  const at=parts.findIndex(i=>i.cat===fixed.cat);
  if(at<0)parts.push(fixed);else parts[at]=fixed;
 }
 return parts;
}
function scoreCandidate(p,context,byId,locks,hint){
 const parts=fittedParts(p,byId,locks);
 const design=p.design||describeOutfit(parts);
 const fit=context.plan?scorePlan(design,context.plan,parts,context):scoreLook(design,context);
 const overlap=hint.length?p.ids.filter(id=>hint.includes(id)).length/Math.max(hint.length,p.ids.length):0;
 return {p,design,score:fit+4*overlap};
}
function candidatesFor(pool,locks,byId){
 const complete=pool.filter(p=>p.design||p.ids.every(id=>byId.has(id)));
 const matched=complete.filter(p=>respectsLocks(p,locks,byId));
 if(matched.length)return matched;
 return complete.filter(p=>!p.design);
}
function recentDesigns(pool,byId){
 const gender=usedProfile().gender,recent=[];
 // Reconstruct unopened forecast days in calendar order without changing them.
 // Explicit choices and previously shown recommendations are the source of truth.
 const first=dayKey(dateAt(today,-rotationDays));
 for(let date=first;date<selectedDay;date=dayKey(dateAt(date,1))){
  const d=readDay(date,gender),entry=state.history[date];
  const recorded=entry?.profile?.gender===gender?entry.items:null;
  const stored=state.days[gender==='여성'?'여성/'+date:date];
  let design=null;
  if(recorded?.length)design=describeOutfit(recorded);
  else if(stored&&(date<today||!d.automatic||d.recommended)){
   design=(d.archiveKey&&archiveLook(d.archiveKey)?.design)||describeOutfit(d.ids.map(id=>byId.get(id)).filter(Boolean));
  }else if(date>=today){
   const context={date,weather:d.manualWeather||weather.days[date],thermal:usedProfile().thermal,mood:d.mood,comment:d.comment,plan:d.plan};
   const entries=candidatesFor(pool,d.locks,byId).map(p=>scoreCandidate(p,context,byId,d.locks,[]));
   design=rankForDay(entries,recent,context,d.locks,{preferMood:true,previousCore:d.previousCore})[0]?.design;
  }
  recent.push(design);
  if(recent.length>rotationDays)recent.shift();
 }
 return recent;
}
function rankLooks(options,comment,hint=[],rotationPool=null,preferences){
 if(!options.length||(!preferences&&options.length===1))return options;
 const context={...stylingContext(),comment,plan:savedSnapshot?null:day().plan};
 const byId=new Map(fittingItems().map(i=>[i.id,i]));
 for(const part of day().retainedParts||[])if(day().locks.includes(part.id))byId.set(part.id,part);
 const ranked=options.map(p=>scoreCandidate(p,context,byId,day().locks,hint));
 const recent=rotationPool&&!savedSnapshot?recentDesigns(rotationPool,byId):[];
 return rankForDay(ranked,recent,context,day().locks,preferences).map(entry=>entry.p);
}
function selectOutfit(proposed,look,reason=''){
 day().recommended=true;
 if(look?.design&&matchesLocks(look)){
  Object.assign(day(),{ids:[...look.ids],archiveKey:look.key,reason:''});
  retainMissing(day(),look.parts);
  angle='front';persist();return;
 }
 const d=day(),available=new Map(fittingItems().filter(i=>!i.gender||i.gender==='공용'||i.gender===state.profile.gender).map(i=>[i.id,i]));
 const byCat=new Map();
 for(const id of proposed){const i=available.get(id)||dayItem(id,d);if(i)byCat.set(i.cat,i);}
 for(const id of d.locks){const i=dayItem(id,d);if(i)byCat.set(i.cat,i);}
 const result=categories.map(cat=>byCat.get(cat)).filter(Boolean);
 retainMissing(d,result);delete d.archiveKey;
 d.ids=result.map(item=>item.id);d.reason=reason;angle='front';persist();
}
function suggest(cycle=false){
 const registered=new Set(registeredItems().map(item=>item.id));
 day().locks=day().locks.filter(id=>registered.has(id));
 const current=outfitOptions();
 const byId=new Map(fittingItems().map(i=>[i.id,i]));
 const eligible=candidatesFor(current,day().locks,byId);
 const preferences={preferMood:true,previousCore:cycle?null:day().previousCore};
 let options=rankLooks(eligible,day().comment,[],current,preferences);
 if(!options.length&&day().locks.length){
  const alternatives=current.filter(p=>!p.design&&!eligible.includes(p)&&p.ids.every(id=>byId.has(id)));
  options=rankLooks(alternatives,day().comment,[],current,preferences);
 }
 if(!options.length){
  const reason=day().locks.length?'고정한 옷과 함께 추천할 코디가 없어요.':'현재 옷장에 추천 조건을 만족하는 코디가 없어요.';
  selectOutfit([],null,reason);return;
 }
 if(cycle){
  const index=options.findIndex(p=>day().archiveKey?p.key===day().archiveKey:signature(p.ids)===signature(day().ids));if(index>=0)day().cycle=index;
 }
 const chosen=cycle?(day().cycle=(day().cycle+1)%options.length): (day().cycle=0);
 if(cycle){
  for(let offset=0;offset<options.length;offset++){
   const p=options[(chosen+offset)%options.length],old=dayItemsKey();selectOutfit(p.ids,p);
   if(dayItemsKey()!==old){day().cycle=(chosen+offset)%options.length;break;}
  }
 }else selectOutfit(options[0].ids,options[0]);
}
async function resolveShopping(chat,need,gender){
 if(pendingSearches.has(need))return;
 pendingSearches.add(need);need.searchVersion=shoppingSearchVersion;need.provider='musinsa';need.status='loading';render();
 try{const {products,source}=await searchNeed(need,gender);Object.assign(need,{products,source,status:'ready'});}
 catch{need.status='error';}
 pendingSearches.delete(need);if(activeChat()===chat){persist();render();}
}
async function submitBrief(comment){
 const next=comment.trim().slice(0,480),key=draftKey(),gender=state.profile.gender;
 if(pendingBrief?.key===key&&pendingBrief.message===next)return;
 const history=activeChat()?.turns||[];
 prepareChange();const d=day();delete d.plan;
 if(!next){
  delete d.schedule;briefDrafts.delete(key);d.comment='';d.automatic=true;suggest();persist();render();return;
 }
 if(!canUsePaidAI||localStudio){
  delete d.schedule;briefDrafts.delete(key);d.comment=next;d.automatic=true;suggest();schedulePrompt.finish(key,'일정을 반영했어요','done');persist();render();return;
 }
 const token=sequence,pool=items(),useLocal=useLocalWeather(next,history,events);
 const local=localReading(),comfort=conditions(local,selectedDay,state.profile.thermal);
 const poolIds=new Set(pool.map(item=>item.id));
 const locked=d.locks.filter(id=>poolIds.has(id)||candidateById(id));
 const payload={mode:'chat',comment:next,history,gender,useLocal,locked,
  closet:pool.map(i=>({id:i.id,name:i.name,cat:i.cat,color:i.color,warm:i.warmth,formal:i.formality,style:i.style}))};
 if(useLocal&&!local.example)payload.weather={temp:local.feel,outfitTemp:comfort.feel,weather:local.label,season:season(selectedDay)};
 const controller=new AbortController();pendingBrief={key,message:next,controller};
 briefBusy=true;briefDrafts.delete(key);render();
 try{
  const res=await requestAnalysis('/api/advice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
  if(!res.ok)throw Error();const out=await res.json();
  if(token!==sequence||key!==draftKey())return;
  if(!Array.isArray(out.ids)||out.ids.some(id=>!items().some(i=>i.id===id))||!Array.isArray(out.needs))throw Error();
  d.automatic=false;d.comment=next;
  const schedule={context:out.context,useLocal,reason:out.reason,tip:out.tip,turns:[...history,{user:next,reply:out.reason+' '+out.tip,ids:out.ids}].slice(-6),
   needs:out.needs.map(n=>({...n,status:'idle',products:[]})),signature:signature(out.ids)};
  d.locks=locked;d.schedule=schedule;selectOutfit(out.ids,null,out.reason);
  briefBusy=false;schedulePrompt.finish(key,'코디를 준비했어요','done');
  persist();render();void Promise.all(schedule.needs.map(n=>resolveShopping(schedule,n,gender)));
 }catch{
  if(token===sequence&&!controller.signal.aborted){
   if(!briefDrafts.get(key))briefDrafts.set(key,next);
   schedulePrompt.finish(key,'추천을 받지 못했어요','error');
   notify('일정 추천을 받지 못했어요. 연결한 PC를 확인하고 다시 보내 주세요.');
  }
 }finally{if(token===sequence){briefBusy=false;pendingBrief=null;render();}}
}
function weatherChanged(){
 const d=day();
 if(!savedSnapshot && d.automatic && !briefBusy && !activeFits.has(dayItemsKey()) && !d.manualWeather){
  const previous=angle, ids=signature(d.ids);
  suggest();
  if(signature(d.ids)===ids)angle=previous;
 }
 if(page==='today'||page==='me')render();
 else updateLocation();
 if(modal==='fit-photo'){
  const view=$('#drawer [data-action="view-fit"][aria-pressed="true"]');
  if(view)showFitPhoto(view.dataset.id,view.dataset.value);
 }
 if(modal==='combos'&&$('#combo-result'))updateCombos();
}
function setDate(d){if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<today||d>dayKey(dateAt(today,15)))return;prepareChange();const storageKey=state.profile.gender==='여성'?'여성/'+d:d;const fresh=!state.days[storageKey];selectedDay=d;getDay(d);if(fresh||day().automatic||(!day().schedule&&!day().ids.length&&!day().archiveKey))suggest();angle='front';persist();render();document.querySelector('.day.on')?.scrollIntoView({block:'nearest',inline:'nearest'});}
function setMood(m){
 const previous=m===mood()?null:corePieces(worn());
 prepareChange();delete day().schedule;day().automatic=true;day().mood=m;day().moodExplicit=m!=='알아서';
 if(previous!==null)day().previousCore=previous;
 suggest();persist();render();
}
const optionalSlots=new Set(['아우터','모자','가방']);
function editWornParts(parts){
 prepareChange();
 const d=day();
 retainMissing(d,parts);
 d.ids=parts.map(item=>item.id);
 d.locks=d.locks.filter(id=>d.ids.includes(id));
 delete d.archiveKey;d.automatic=false;d.reason='';
 persist();render();
}
function optionalChoice(cat){
 const previous=day().removedItems?.[cat];
 const item=previous&&itemById(previous);
 if(item?.cat===cat&&(!item.gender||item.gender==='공용'||item.gender===usedProfile().gender))return item;
 return items().find(i=>i.cat===cat);
}
function toggleOptional(cat){
 if(!optionalSlots.has(cat))return;
 const parts=worn(),current=parts.find(i=>i.cat===cat);
 if(current){
  (day().removedItems??={})[cat]=current.id;
  const rest=parts.filter(i=>i!==current);
  if(cat==='아우터'&&!rest.some(i=>i.cat==='상의')){
   const top=items().find(i=>i.cat==='상의');
   if(top)rest.push(top);
  }
  editWornParts(rest);
 }else{
  const choice=optionalChoice(cat);
  if(!choice)return;
  editWornParts([...parts,choice]);
 }
 document.querySelector('.outfit [data-action="toggle-optional"][data-cat="'+CSS.escape(cat)+'"]')?.focus({preventScroll:true});
}
function swap(cat,dir){
 const parts=worn(),index=parts.findIndex(item=>item.cat===cat),current=parts[index];
 if(!current||day().locks.includes(current.id))return;
 const choices=items().filter(item=>item.cat===cat&&item.id!==current.id);
 if(!choices.length)return;
 const ordered=items().filter(item=>item.cat===cat),at=ordered.findIndex(item=>item.id===current.id);
 const next=at<0?(dir<0?choices.at(-1):choices[0]):ordered[(at+dir+ordered.length)%ordered.length];
 parts[index]=next;
 editWornParts(parts);
}
const moodLabel=v=>v==='알아서'?'날씨 맞춤':v;
function selectionButtons(values,action,val){return values.map(v=>mk(action,moodLabel(v),esc(moodLabel(v)),'chip '+(v===val?'on':''),'data-value="'+esc(v)+'" aria-pressed="'+(v===val)+'"')).join('');}
function quickLooks(){
 const active=signature(worn().map(i=>i.id)), archive=day().archiveKey;
 const pool=savedSnapshot?looksFor(usedProfile().gender):outfitOptions();
 const options=pool.filter(p=>p.design||p.ids.every(id=>itemById(id)));
 if(!options.length)return '';
 const available=options.filter(matchesLocks);
 if(!available.length)return '<section class="quick-looks"><h2>바로 입는 코디</h2><p class="muted">다른 완성 코디를 보려면 아이템 고정을 풀어 주세요.</p></section>';
 const alternatives=rankLooks(available,brief(),[],pool,{preferMood:true}).filter(p=>archive&&p.design?p.key!==archive:signature(p.ids)!==active);
 const core=p=>corePieces(p.parts||p.ids.map(itemById));
 const currentCore=corePieces(worn());
 const different=alternatives.filter(p=>core(p)!==currentCore);
 const first=different[0]||alternatives[0];
 const second=first&&(different.find(p=>core(p)!==core(first))||alternatives.find(p=>p!==first));
 const choices=[first,second].filter(Boolean);
 if(!choices.length)return '<section class="quick-looks"><h2>바로 입는 코디</h2><p class="muted">'+(day().locks.length?'고정한 옷과 날씨에 맞는 다른 코디가 없어요.':'현재 옷장에서 이 체감 기온에 맞는 다른 코디가 없어요.')+'</p></section>';
 const cards=choices.map(p=>{
  const garments=p.parts||p.ids.map(itemById);
  const sourceKey=p.design?p.key:null;
  const fitted=hasUploadedItem(garments)?uploadedFit(garments,usedProfile(),state,sourceKey).views.front:
   selectedFitViews(garments,usedProfile(),state.photos,sourceKey).front;
  const waiting=hasUploadedItem(garments)&&!fitted;
  const photo=fitted||(waiting?modelReference(usedProfile()):getViews(garments,photoState()).front);
  const profile=viewingProfile(usedProfile()),personal=personalModel(profile);
  const studio=fitted||waiting&&!personal?fittedStudio(garments,profile,state,fitted,'front',p.design?p.key:null):personal?{items:waiting?[]:garments}:!photo&&studioSelection(garments,profile,stockItems);
  const figure=photo||studio;
  const visual=figure?portraitImage(photo||'',profile,'front',state,{ids:waiting?[]:p.ids,studio,card:true,alt:waiting?'선택한 모델의 기본 착장':p.title+' 착장'}):garments.slice(0,4).map(i=>'<img src="'+esc(i.img)+'" alt="">').join('');
  const names=garments.map(item=>item.name),fullTitle=names.join(' · ')||p.title;
  const caption=names.length>1?names[0]+' 외 '+(names.length-1)+'개':fullTitle;
  return mk(p.design?'apply-album':'preset',fullTitle+' 입어보기','<span class="look-sample'+(figure?'':' look-garments')+'">'+visual+'</span><strong title="'+esc(fullTitle)+'">'+esc(caption)+'</strong>'+(waiting?'<small>선택한 모델 · 피팅 전</small>':p.design?'<small>저장한 AI 코디</small>':''),'look-pick','data-value="'+esc(p.key)+'"');
 });
 return '<section class="quick-looks"><h2>바로 입는 코디</h2><div class="look-picks">'+cards.join('')+'</div></section>';
}
function planDialog(){
 const [a,b]=day().plan||[{activity:'수업',time:'09:00'},{activity:'소개팅',time:'19:00'}];
 const row=(label,key,event)=>{
  const custom=event.activity===otherActivity;
  return '<fieldset class="plan-slot"><legend>'+label+'</legend>'+
   fields('시간','<input type="time" name="'+key+'Time" value="'+esc(event.time)+'" required>')+
   fields('일정','<select name="'+key+'" data-plan-activity>'+opt(activities,event.activity)+'</select>')+
   '<label class="custom-activity" '+(custom?'':'hidden')+'>일정 직접 입력<input name="'+key+'Text" aria-label="'+label+' 직접 입력" maxlength="'+activityTextLimit+'" placeholder="예: 동아리 공연" value="'+esc(event.description||'')+'" '+(custom?'required':'disabled')+'></label></fieldset>';
 };
 dialog('day-plan','두 일정에 한 벌', '<form id="plan-form"><p class="muted">두 일정을 시간순으로 고르세요.</p>'+row('첫 번째 일정','first',a)+row('두 번째 일정','second',b)+'<p class="error" role="alert" id="form-error"></p></form>',
  (day().plan?mk('clear-plan','두 일정 해제','일정 해제','btn'):footerClose())+'<button class="btn primary" form="plan-form">한 벌 추천받기</button>');
}
function plannerPiece(item,tag){
 const photo=isPlannerProduct(item)?item.plannerProduct.photo:'';
 const src=normalizeSrc(item.img)||(photo?thumbnail(photo):'');
 return '<div class="planner-piece"><img src="'+esc(src)+'" alt=""'+(photo?' data-shop-photo="'+esc(photo)+'" referrerpolicy="no-referrer"':'')+'><div><small>'+esc(item.cat)+' · '+esc(tag)+'</small><strong>'+esc(item.name)+'</strong></div></div>';
}
const ownedIds=()=>new Set(state.userItems.map(i=>i.id));
let comboResults=[];
let exampleCategory='', comboBasis='', comboGender='';
const pickedExamples=new Map();
const plannerSearches=new Map();
let currentPlannerNeed=null;
// An empty map means no wardrobe items selected. Only the Auto button opts into ranking.
let manualSelection=new Map();
let fittingLooks=[];
function finishFitReview(key,record){
 fitErrors.delete(key);
 if(record){
  for(const rec of [...state.saved,...Object.values(state.history)]){
   if(rec.profile&&rec.items&&photoKey(rec.items,rec.profile)===key)rec.photos={...record};
  }
  if(savedSnapshot&&dayItemsKey()===key)savedSnapshot.photos={...record};
  persist();
 }
 if(modal==='fit-review')closeDialog();
 render();notify(record?'앞·옆·뒤 사진을 AI 코디에 저장했어요.':'확인 대기 사진을 버렸어요.');
}
const reviewUI=fitReviewUI({state,dialog,directionInfo,finish:finishFitReview});
const comboFitting=createCombinationFitting({state,dialog,showResult:showGeneratedFit,directionInfo,isOpen:()=>modal==='combo-fitting'&&$('#drawer').open,persist,addedGarment:i=>canUsePaidAI&&addedGarment(i),
 showPreview(opened){
  previewCombination=opened;angle='front';innerPreview=false;go('today');
 },
 refreshPreview(opened){
  if(page==='today'&&previewCombination===opened)render();
 },
 finishPreview(opened){
  if(previewCombination!==opened)return false;
  previewCombination=null;
  return page==='today'&&!$('#drawer').open;
 },
 localStudio:(list,p)=>list.every(i=>stockItems.has(i.id))&&(personalModel(p)?{items:list}:studioSelection(list,p,stockItems))});
function resetComboChoices(){
 exampleCategory='';
 pickedExamples.clear();
 plannerSearches.clear();currentPlannerNeed=null;
 manualSelection=new Map();
}
function candidatePicker(selected){
 const choices=state.candidates.map(item=>
  '<option value="'+esc(item.id)+'"'+(item.id===selected?' selected':'')+'>'+esc(item.name)+'</option>'
 ).join('');
 return choices
  ? '<div class="planner-select"><select id="combo-candidate" aria-label="구매 후보 선택">'+choices+'</select></div>'
  : '<p class="muted">등록한 구매 후보가 없어요.</p>'+mk('register-candidate','구매 후보 추가','구매 후보 추가','btn');
}
function combosDialog(selected,resume=false){
 if(!resume)resetComboChoices();
 const useCandidate=selected===undefined?page==='candidates':!!selected;
 const firstVisible=page==='candidates'?visibleShelfItems()[0]:null;
 const current=candidateById(selected)||firstVisible||state.candidates[0];
 const candidateField=candidatePicker(current?.id);
 const selector='<div class="combo-filter">'+
  '<span id="combo-label">조합 기준</span>'+
  '<div class="shelf-tabs combo-modes" role="group" aria-labelledby="combo-label">'+
  mk('combo-mode','내 옷만 사용','내 옷만 사용','','data-value="owned" aria-pressed="'+!useCandidate+'"')+
  mk('combo-mode','구매 후보','구매 후보','','data-value="candidate" aria-pressed="'+useCandidate+'"')+
  '</div><div id="combo-candidate-field"'+(useCandidate?'':' hidden')+'>'+candidateField+'</div></div>';
 dialog('combos','내 옷으로 코디 찾기',selector+'<div id="combo-result"></div>',footerClose());
 updateCombos();
}
function refreshPlanner(){
 const result=$('#combo-result');
 if(modal==='combos'&&result&&!deferDeckRefresh(result,refreshPlanner))updateCombos();
}
async function searchPlanner(need,gender){
 need.status='loading';
 try{Object.assign(need,await searchNeed(need,gender),{status:'ready'});}
 catch{need.status='error';}
 if(currentPlannerNeed===need)refreshPlanner();
}
function missingProducts(category,pieces,context){
 currentPlannerNeed=null;
 if(!category)return '';
 const spec=plannerShoppingNeed(category,pieces,context);
 if(!spec)return '';
 const key=JSON.stringify([context.gender,category,spec.query]);
 let need=plannerSearches.get(key);
 if(!need){
  need={...spec,provider:'musinsa'};plannerSearches.set(key,need);
  void searchPlanner(need,context.gender);
 }
 currentPlannerNeed=need;
 return shoppingSection(need,0,[...state.candidates,...state.userItems],[...pickedExamples.values()],'combo-shop');
}
function wardrobePicker(wardrobe,candidate){
 if(!manualSelection)return mk('select-wardrobe','내 옷에서 선택','내 옷에서 선택','btn');
 const owned=ownedIds();
 const fields=categories.map(cat=>{
  if(candidate?.cat===cat)return '<div class="combo-fixed"><small>'+esc(cat)+' · 구매 후보</small><strong>'+esc(candidate.name)+'</strong></div>';
  const choices=wardrobe.filter(i=>i.cat===cat);
  const recommendation=pickedExamples.get(cat)?.item;
  if(!choices.length&&!recommendation)return '';
  const selectedId=manualSelection.get(cat)||recommendation?.id||'';
  const selected=choices.find(i=>i.id===selectedId)||recommendation;
  const current=selected?.name||'선택 안 함';
  const option=item=>{
   const id=item?.id||'',name=item?.name||'선택 안 함';
   return mk('combo-choice',name,'<span>'+esc(name)+'</span>'+icon('check',16),'',
    'data-value="'+esc(id)+'" data-cat="'+esc(cat)+'" aria-pressed="'+(id===(selected?.id||''))+'"');
  };
  const fromExamples=recommendation&&!choices.some(i=>i.id===recommendation.id)?group('선택한 추천',[recommendation]):'';
  function group(label,items){
   if(!items.length)return '';
   return '<div class="garment-group" role="group" aria-label="'+label+'"><div class="garment-group-title" aria-hidden="true">'+label+'</div>'+items.map(option).join('')+'</div>';
  }
  return '<details class="fixed-picker garment-picker" name="wardrobe-slot"><summary data-combo-slot="'+esc(cat)+'" aria-label="'+esc(cat+' 선택, '+current)+'">'+
   '<span class="garment-category">'+esc(cat)+'</span><span class="garment-current">'+esc(current)+'</span></summary>'+
   '<div class="fixed-menu garment-menu"><div class="fixed-list garment-list">'+option(null)+fromExamples+
   group('등록한 내 옷',choices.filter(i=>owned.has(i.id)))+group('기본 옷장',choices.filter(i=>!owned.has(i.id)))+'</div>'+
   '<figure class="fixed-thumb garment-preview" hidden><img hidden alt=""><figcaption></figcaption></figure></div></details>';
 }).join('');
 return '<section class="combo-picker"><div class="example-heading"><h2>내 옷에서 선택</h2>'+mk('auto-combos','자동 조합','자동 조합','btn')+'</div><div class="combo-slots">'+fields+'</div></section>';
}
function updateCombos(){
 const useCandidate=!$('#combo-candidate-field').hidden;
 comboBasis=useCandidate?($('#combo-candidate')?.value||''):'';
 const candidate=candidateById(comboBasis);
 if(useCandidate&&!candidate){
  currentPlannerNeed=null;
  fittingLooks=[];
  comboResults=[];
  $('#combo-result').replaceChildren();
  return;
 }
 const gender=candidate?.gender&&candidate.gender!=='공용'?candidate.gender:state.profile.gender;
 comboGender=gender;
 const context={gender,weather:weatherNow(),date:selectedDay,thermal:state.profile.thermal,mood:mood(),brief:brief()};
 const ids=ownedIds(),wardrobe=allItems().filter(i=>(i.gender||'남성')===gender||i.gender==='공용');
 const owned=wardrobe.filter(i=>manualSelection?manualSelection.get(i.cat)===i.id:ids.has(i.id));
 const {looks,missing}=wardrobeCombos({...context,owned,candidate,manual:!!manualSelection});
 for(const [cat,pick] of pickedExamples){
  const saved=[...state.candidates,...state.userItems].find(i=>i.shop===pick.product.shop);
  if(!missing.includes(cat)||(saved&&saved.cat!==cat))pickedExamples.delete(cat);
  else if(saved)pick.item=saved;
 }
 currentPlannerNeed=null;
 fittingLooks=looks.map(look=>[...look,...Array.from(pickedExamples.values(),pick=>pick.item)].sort((a,b)=>categories.indexOf(a.cat)-categories.indexOf(b.cat)));
 comboResults=candidate||missing.length?[]:looks;
 if(!missing.includes(exampleCategory))exampleCategory='';
 const heading=missing.length?'부족한 품목':candidate?'후보 한 벌로 완성하는 조합':'내 옷으로 완성하는 조합';
 const buttons=missing.map(cat=>mk('style-examples',cat+' 추천 보기',esc(cat)+(pickedExamples.has(cat)?' ✓':'')+'<i aria-hidden="true"></i>','missing-chip','data-value="'+esc(cat)+'" aria-controls="style-examples" aria-expanded="'+(exampleCategory===cat)+'"')).join('');
 const missingPanel=missing.length?'<div class="missing-options">'+buttons+'</div><div id="style-examples" aria-live="polite">'+missingProducts(exampleCategory,(fittingLooks[0]||[]).filter(i=>i.cat!==exampleCategory),context)+'</div>':'';
 const groups=fittingLooks.map((look,n)=>{
  if(!look.length)return manualSelection?'<article class="combo-look"><h3>피팅할 조합</h3><p class="muted">옷을 선택하면 여기에 표시돼요.</p></article>':'';
  const pieces=look.map(i=>{
   const picked=pickedExamples.get(i.cat)?.item.id===i.id;
   const tag=candidateById(i.id)?'구매 후보':ids.has(i.id)?'내 옷':stockItems.has(i.id)?'기본 옷장':'무신사 추천';
   return '<div class="combo-picked-row">'+plannerPiece(i,tag)+
    (picked?mk('unpick-example',i.name+' 선택 해제',icon('close',16),'icon-button','data-cat="'+esc(i.cat)+'"'):'')+'</div>';
  }).join('');
  const fitting=comboFitting.actionFor(look,gender,pickedExamples.size>0);
  const actions=mk('try-combo','조합 '+(n+1)+' '+fitting.label,esc(fitting.label),'btn primary','data-value="'+n+'" data-generate="'+!!fitting.generate+'"')+
   (comboResults.length?mk('apply-combo','조합 '+(n+1)+' 적용','오늘 착장에 적용','btn','data-value="'+n+'"'):'');
  return '<article class="combo-look"><h3>'+(manualSelection||missing.length?'피팅할 조합':'조합 '+(n+1))+'</h3>'+pieces+'<div class="combo-look-actions">'+actions+'</div></article>';
 }).join('');
 const register=missing.length?'<div class="combo-register">'+mk('register-owned','내 옷 등록',icon('plus',15)+'내 옷 등록','btn')+'</div>':'';
 const focusedSlot=document.activeElement?.closest('.garment-picker')?.querySelector('summary')?.dataset.comboSlot;
 const focused=document.activeElement?.closest('.missing-chip,.shop-actions button,.shop-status button')?.dataset;
 const section=missing.length||!manualSelection?'<section class="combo-section"><h2>'+heading+'</h2>'+missingPanel+'</section>':'';
 $('#combo-result').innerHTML=wardrobePicker(wardrobe,candidate)+section+groups+register;
 if(focusedSlot)$('#combo-result [data-combo-slot="'+focusedSlot+'"]')?.focus({preventScroll:true});
 if(focused)Array.from($('#combo-result').querySelectorAll('.missing-chip,.shop-actions button,.shop-status button')).find(el=>el.dataset.action===focused.action&&el.dataset.position===focused.position&&el.dataset.value===focused.value)?.focus({preventScroll:true});
}
function applyCombo(index){
 const look=comboResults[index];if(!look)return;
 const ids=look.map(i=>i.id);
 prepareChange();day().locks=day().locks.filter(id=>ids.includes(id));day().automatic=false;
 selectOutfit(ids);go('today');notify('내 옷으로 고른 조합을 적용했어요.');
}
function sideControls(){
 const saved=Boolean(savedSnapshot?.weather),manual=Boolean(day().manualWeather)&&!saved;
 const reading=weatherNow(), loading=!saved&&!manual&&weather.loading;
 const rain=!loading&&!reading.example&&Number.isFinite(reading.rain)
  ? ' · <span class="rain-probability">비 '+Math.round(reading.rain)+'%</span>' : '';
 const summary=briefWeather(reading,{
  loading,
  forecast:!saved&&!manual&&selectedDay>today,
  source:saved?'저장한 날씨':manual?'직접 설정':''
 });
 let cards='';for(let j=0;j<16;j++){const d=dayKey(dateAt(today,j));cards+=mk('date',longDate(d),'<span>'+(j?weekday(d):'오늘')+'</span><b>'+Number(d.slice(8))+'</b>','day '+(d===selectedDay?'on':''),'data-value="'+d+'" aria-pressed="'+(d===selectedDay)+'"');}
 return '<aside class="controls" aria-label="추천 조건"><div class="dates"><div class="date-strip" aria-label="코디 날짜 선택">'+cards+'</div><div class="dateheading">'+longDate(selectedDay)+'<label class="datepick">'+icon('calendar',18)+'<input type="date" id="date-picker" aria-label="코디 날짜" value="'+selectedDay+'" min="'+today+'" max="'+dayKey(dateAt(today,15))+'"></label></div><p class="brief-weather" aria-label="선택한 날짜의 날씨">'+(activeChat()&&!activeChat().useLocal?'일정 기준 · '+esc(activeChat().context):esc(summary)+rain)+'</p></div><div class="day-plan-entry">'+mk('day-plan','일정 두 개를 한 벌로',icon('calendar',17)+'일정 두 개를 한 벌로','btn')+(day().plan&&!savedSnapshot?'<p>'+esc(planLabel(day().plan))+'</p>':'')+'</div>'+quickLooks()+'<section class="moodgroup"><h2>무드</h2><div class="chips">'+selectionButtons(moods,'mood',mood())+'</div></section><section class="eventgroup"><h2>일정 코디</h2><div data-schedule-prompt></div><div class="chips events">'+selectionButtons(events,'event',brief())+'</div>'+(activeChat()?mk('clear-chat','새 일정','새 일정','btn'):'')+'</section></aside>';
}
function previewPlan(a){
 const profile=usedProfile();
 return localPlan(worn(),profile,a,stockItems,innerPreview);
}
function dayFitStudio(list,p,src,a){
 return fittedStudio(list,p,state,src,a,savedSnapshot?savedSnapshot.archiveKey:day().archiveKey,savedSnapshot);
}
function availableAngles(){
 const list=worn(),profile=usedProfile();
 if(hasUploadedItem(list)){
  // A product photo is not a fitted view. Only offer angles saved for this model and outfit.
  const photos=views();
  return orderedViews.filter(a=>photos[a]);
 }
 if(personalModel(viewingProfile(usedProfile()))){
  const photos=views();
  return orderedViews.filter(a=>personalReference(profile,a,state)||dayFitStudio(list,profile,photos[a],a).originalPhoto||canEstimateDirection(profile,a));
 }
 const existing=views();
 if(day().archiveKey||savedSnapshot?.archiveKey)return orderedViews.filter(a=>existing[a]);
 if(studioSelection(worn(),usedProfile(),stockItems,innerPreview))return orderedViews;
 return orderedViews.filter(a=>!innerPreview&&existing[a]||previewPlan(a));
}
function speedOption(){
 return canUsePaidAI&&!personalStudio?'<label class="fit-speed"><input type="checkbox" data-fit-speed'+(state.fastFit===true?' checked':'')+'>빠른 AI 피팅 <small>낮은 화질</small></label>':'';
}
function fittingStatus(list,error,canGenerate){
 const title=error?'착장 사진을 만들지 못했어요':'저장된 착장이 없어요';
 const note=error||(canGenerate?(personalStudio?'내 ChatGPT로 생성':'계정에 저장 · 생성·무늬 검사에 크레딧 사용'):'AI 피팅은 소유자만 가능해요.');
 const action=error?'AI 피팅 다시 시도':'이 옷으로 AI 피팅 만들기';
 const products=list.filter(i=>coverPhoto(i)).map(i=>'<img src="'+esc(coverPhoto(i))+'" alt="'+esc(i.name)+'">').join('');
 const button=!canGenerate?'':mk('generate',action,action,'btn primary');
 const controls=button?speedOption()+'<div class="actions">'+button+'</div>':'';
 return '<div class="stage-empty fit-status"><div class="sample-products">'+products+'</div><div role="status"><h2>'+esc(title)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+'</div>'+controls+'</div>';
}
function canEstimateDirection(profile,view){
 const model=chosenModel(profile);
 return canUsePaidAI&&view!=='front'&&model&&(model.img||model.views?.front)&&!model.registration&&!personalReference(profile,view,state);
}
function directionInfo(profile,view,studio){
 const model=chosenModel(profile);
 if(!model||!['side','back'].includes(view))return {};
 const label=estimateLabel(model,view);
 if(label)return {note:label+' · 실제 방향 사진 미등록'};
 if(model.views?.[view])return {};
 const direction=viewNames[view];
 if(studio?.originalPhoto||generatedView(model,view))return {note:'AI 예상 '+direction+'모습 · 실제 방향 사진 미등록'};
 if(!canEstimateDirection(profile,view))return {};
 return {gate:'<div class="stage-empty"><h2>'+esc(model.name)+' · '+direction+'모습</h2><p>정면 사진으로 추정해요.</p>'+
  mk('model-directions','AI 예상 이미지 준비','AI 예상 이미지 준비','btn primary','data-id="'+esc(model.id)+'"')+'</div>'};
}
function modelStage(){
 const list=worn(),available=availableAngles();
 if(!available.includes(angle))angle=available[0]||'front';
 const uploaded=hasUploadedItem(list);
 const key=dayItemsKey(),progress=activeFits.get(key),fitError=fitErrors.get(key);
 if(progress)return '<section class="stage" aria-label="착장 사진"><div class="model-space">'+progress.markup+'</div></section>';
 const p=viewingProfile(usedProfile()),personal=personalModel(p);
 const pictures=views(),supported=uploaded?null:personal?{items:innerPreview?list.filter(i=>i.cat!=='아우터'):list}:studioSelection(list,p,stockItems,innerPreview);
 const needsFit=canUsePaidAI&&needsGarmentFit(list,pictures,addedGarment);

 if(!innerPreview&&postponedReview&&pendingReview(key)?.id===postponedReview){
  return '<section class="stage" aria-label="착장 사진"><div class="model-space"><div class="stage-empty fit-status"><h2>저장 대기 중인 착장</h2>'+
   mk('stage-review-resume','착장 다시 보기','착장 다시 보기','btn primary','data-id="'+esc(key)+'"')+'</div></div></section>';
 }
 if(uploaded&&!available.length){
  return '<section class="stage" aria-label="착장 사진"><div class="model-space">'+fittingStatus(list,fitError,needsFit)+'</div></section>';
 }
 const exact=!innerPreview&&state.photos[photoKey(list,p)];
 const fittedView=uploaded?pictures[angle]:exact?.[angle]&&['pose','full-body','wearer-edit','wearer-aligned','registered-body','registered-photo','upload'].includes(exact.origins?.[angle])&&exact[angle];
 const fitted=fittedView&&dayFitStudio(list,p,fittedView,angle);
 const img=fittedView||((personal||innerPreview&&supported)?'':pictures[angle]);
 const studio=!img&&supported;
 const visibleItems=innerPreview?list.filter(i=>i.cat!=='아우터'):list;
 const model=personal&&chosenModel(p);
 const direction=directionInfo(p,angle,fitted),generated=Boolean(direction.note);
 const label=(visibleItems.map(i=>i.name).join(', ')||'기본')+' 착장 '+viewNames[angle]+'모습'+(generated?' · AI 생성':'');
 let visual='';
 if(direction.gate&&!fittedView)visual=direction.gate;
 else if(img||studio){
  const profile=viewingProfile(usedProfile()),height=(bodyDimensions(previewProfile(profile)).heightFraction*100).toFixed(2);
  visual='<div class="fit-figure" style="--figure-height:'+height+'%">'+portraitImage(img||'',profile,angle,state,{ids:list.map(i=>i.id),alt:label,studio:fitted||studio})+'</div>';
  if(fitted?.rebuildView)visual+='<span class="generated-angle-note">저장한 옷으로 복원한 '+viewNames[angle]+'모습'+(model&&!model.views?.[angle]?' · AI 예상 방향':'')+'</span>';
  else if(generated)visual+='<span class="generated-angle-note">'+esc(direction.note)+'</span>';
  if(studio&&list.some(i=>i.cat==='아우터')){
   const toggle=innerPreview?'겉옷 입혀 보기':'안쪽 상의 보기';
   visual+='<div class="studio-layer-toggle">'+mk('layer-view',toggle,toggle,'btn')+'</div>';
  }
  if(needsFit){
   const status=fitError||('추가 생성 · '+generationCost);
   visual+='<div class="fit-callout"><p role="status">'+esc(status)+'</p>'+mk('generate','나머지 방향 생성','나머지 방향 생성','btn')+'</div>';
  }else if(personal&&!direction.gate&&(generated||orderedViews.some(a=>!personalReference(p,a,state)))){
   visual+='<div class="studio-camera-link">'+mk('model-directions','모델 방향 사진 설정',canUsePaidAI&&!model?.registration?'옆·뒤 사진 설정':'옆·뒤 사진 추가','btn')+'</div>';
  }
 }else if(list.length){
  const plan=previewPlan(angle);
  visual=plan?modelFigure(plan.reference,'상품 사진 합성 · '+label,plan.key):'';
  const canOpen=list.some(i=>i.cat==='아우터')&&list.some(i=>i.cat==='상의');
  const missing=orderedViews.filter(a=>!available.includes(a)).map(a=>viewNames[a]).join('·');
  const info=missing?missing+'모습의 상품 또는 전신 사진이 필요해요.':'';
  const controls=(canOpen?mk('layer-view',innerPreview?'겉옷 입혀 보기':'안쪽 상의 보기',innerPreview?'겉옷 입혀 보기':'안쪽 상의 보기','btn'):'')+
   mk('photo-dialog','전신 착장 사진 등록','사진 등록','btn');
  visual+='<div class="fit-callout"><h2>'+(innerPreview?'안쪽 상의 미리보기':'상품 사진 미리보기')+'</h2><p data-preview-message role="status">'+esc(info)+'</p><div class="actions">'+controls+'</div></div>';
 }else visual='<div class="stage-empty"><h2>옷장에서 입어볼 옷을 선택하세요.</h2></div>';
 if(canUsePaidAI&&earlierOutfit(list,state.photos[key])){
  const button=mk('upgrade-fit','선택한 옷으로 다시 생성','선택한 옷으로 다시 생성','btn');
  visual+='<div class="fit-callout"><p role="status">'+esc(fitError||'이전 버전의 피팅 사진이에요.')+'</p>'+button+'</div>';
 }
 return stageFrame(visual,available);
}
function stageFrame(visual,available){
 return '<section class="stage" aria-label="착장 사진"><div class="model-space">'+visual+'</div><div class="view-switch" role="group" aria-label="착장 사진 방향">'+mk('turn','이전 방향',icon('undo'),'turn','data-value="-1" '+(available.length<2?'disabled':''))+orderedViews.map(a=>mk('angle',viewNames[a]+'모습',viewNames[a],a===angle?'selected':'','data-value="'+a+'" aria-pressed="'+(a===angle)+'" '+(!available.includes(a)?'disabled':''))).join('')+mk('turn','다음 방향',icon('redo'),'turn','data-value="1" '+(available.length<2?'disabled':''))+'</div></section>';
}
function photoCount(i,mini=false){const n=(i.photos||[]).length+(preferredLookup(i.id,i.gender||state.profile.gender)?1:0);return n>1?'<span class="photo-count">'+(mini?'':icon('photos',12))+n+'</span>':'';}
function rating(value){return '<span class="rating" aria-label="보온 '+Number(value)+'/5">'+[1,2,3,4,5].map(n=>'<i class="'+(n<=value?'filled':'')+'"></i>').join('')+'</span>';}
function archivedDetailSource(i){
 const key=i.detailFitKey||savedSnapshot?.archiveKey||day().archiveKey;
 return normalizeSrc(state.photos[key]?.front)||normalizeSrc(savedSnapshot?.photos?.front);
}
function itemThumb(i){
 const photo=coverPhoto(i);
 if(photo)return '<img src="'+esc(photo)+'" alt="'+esc(i.name)+'">';
 const src=archivedDetailSource(i);
 return src?'<img class="archived-detail" data-detail-slot="'+esc(i.cat)+'" src="'+esc(src)+'" alt="'+esc(i.name)+' · 저장 착장 부분 보기" title="저장 착장 부분 보기">':icon('photos',18);
}
function piece(i){
 const locked=day().locks.includes(i.id),cat='data-cat="'+esc(i.cat)+'"';
 const brand=i.brand||(candidateById(i.id)?'구매 후보':'브랜드 미등록');
 const meta='<span class="meta">'+bullet(garmentSwatch(i))+'<span class="brandname">'+esc(brand)+'</span>'+rating(i.warmth||classifyGarment(i).warmth)+'</span>';
 const summary='<span class="mini-photo">'+itemThumb(i)+photoCount(i,true)+'</span><span class="minitext"><small>'+esc(i.cat)+'</small><strong>'+esc(i.name)+'</strong>'+meta+'</span>';
 const disable=locked||!items().some(item=>item.cat===i.cat&&item.id!==i.id)?'disabled':'';
 const remove=optionalSlots.has(i.cat)?mk('toggle-optional',i.cat+' 벗기','벗기','slot-toggle',cat):'';
 return '<div class="piece '+(locked?'fixed':'')+'"><span class="indicator"></span>'+mk('detail',i.name+' 상세',summary,'piece-main','data-id="'+esc(i.id)+'"')+
  '<div class="piece-controls">'+remove+mk('swap',i.cat+' 이전 옷',icon('prev'),'',cat+' data-step="-1" '+disable)+mk('lock',i.cat+' '+(locked?'고정 해제':'고정'),icon('lock'),locked?'locked':'','data-id="'+esc(i.id)+'" aria-pressed="'+locked+'"')+mk('swap',i.cat+' 다음 옷',icon('next'),'',cat+' data-step="1" '+disable)+'</div></div>';
}
function outfitRows(list){
 const rows=[];
 for(const cat of categories){
  const item=list.find(i=>i.cat===cat);
  if(item){rows.push(piece(item));continue;}
  if(!list.length||!optionalSlots.has(cat)||!optionalChoice(cat))continue;
  rows.push('<div class="empty-slot"><span>'+esc(cat)+' 미착용</span>'+mk('toggle-optional',cat+' 입기','입기','slot-toggle','data-cat="'+esc(cat)+'"')+'</div>');
 }
 return rows.join('');
}
function isFav(){return state.saved.some(s=>s.key===recordKey());}
function recordKey(){return [selectedDay,dayItemsKey(),mood(),brief()].join('::');}
function outfitDetails(list,formal,tags){
 if(!list.length)return '';
 const tier=['편안한 차림','캐주얼','단정한 차림','세미 포멀','포멀'][formal-1];
 const colors=list.map(item=>item.color||item.name);
 const swatches=list.map((item,n)=>'<i title="'+esc(colors[n])+'" style="background:'+garmentSwatch(item)+';flex:'+(n<3?2:1)+'"></i>').join('');
 const scale=[1,2,3,4,5].map(n=>'<i'+(n<=formal?' class="filled"':'')+'></i>').join('');
 return '<footer class="outfit-details"><span class="outfit-swatches" role="img" aria-label="착장 배색: '+esc(colors.join(', '))+'">'+swatches+'</span>'+
  '<div class="outfit-facts"><div class="outfit-fact"><span>격식</span><span class="outfit-scale" role="img" aria-label="5단계 중 '+formal+'단계">'+scale+'</span><span class="outfit-tier">'+tier+'</span></div>'+
  '<ul class="outfit-context">'+tags.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></div></footer>';
}
function rightPanel(){
 const archive=activeArchive(),list=worn(),key=hasUploadedItem(list)?dayUploadedFit(list).key:dayItemsKey();
 const fromAlbum=state.photos[key]&&savedFits(state.photos).some(([k])=>k===key);
 const formal=Math.round(list.reduce((s,i)=>s+Math.min(5,Math.max(1,Number(i.formality)||2)),0)/(list.length||1)),favorite=isFav(),didWear=state.history[selectedDay]?.key===recordKey();
 const tags=[...(fromAlbum?[archive?archiveCaption(archive):'저장한 AI 코디']:[]),activeChat()&&!activeChat().useLocal?'일정 맞춤':season(selectedDay),moodLabel(mood()),'아이템 '+list.length+'개'];
 return '<aside class="outfit"><div class="section-title"><h1>오늘의 착장</h1><small>'+longDate(selectedDay)+'</small></div><div class="outfit-list">'+outfitRows(list)+'</div><section class="note" aria-label="코디 해설">'+(briefBusy?'<p role="status">일정에 맞는 옷을 고르고 있어요.</p>':notesMarkup(currentNotes(list)))+outfitDetails(list,formal,tags)+'</section><div class="outfit-actions">'+mk('shuffle','다른 조합',icon('shuffle')+'다른 조합','btn')+mk('favorite',favorite?'저장 해제':'룩 저장',icon('heart'),'btn fav '+(favorite?'active':''),'aria-pressed="'+favorite+'"')+mk('wear-day',didWear?'착용 기록 해제':'이걸로 입기',icon('check')+(didWear?'착용 기록됨':'이걸로 입기'),'btn primary','aria-pressed="'+didWear+'"')+'</div></aside>';
}
let browsingShop=null,mainReview=null,postponedReview=null,reviewOptions={};
const reviewBusy=new Set();
function showGeneratedFit(key,recommendation){
 if(recommendation&&!recommendation.isCurrent())return;
 if(pendingReview(key)){
  postponedReview=null;
  const chat=recommendation&&activeChat();
  if(chat){
   chat.reviewFit={key,picks:recommendation.picks.map(({cat,product})=>({cat,product}))};
   browsingShop=null;persist();
  }
  mainReview={key,date:selectedDay,appearance:photoKey([],usedProfile()),base:dayItemsKey()};
  angle='front';innerPreview=false;go('today');return;
 }
 if(recommendation)return recommendation.apply(key);
 applyGeneratedCombination(key);
}
function applyGeneratedCombination(key){
 const look=archiveLook(key);
 if(!look)return;
 const available=new Set(registeredItems().map(i=>i.id));
 if(!look.exactModel&&defaultModel(usedProfile())&&look.gender!==usedProfile().gender)setProfile('gender',look.gender);
 if(!key.startsWith(photoKey([],usedProfile())+'|')||!availableSavedLook(look,available))return notify('나 → AI 코디 사진에 저장했어요.');
 prepareChange();
 day().locks=day().locks.filter(id=>look.ids.includes(id)&&respectsLocks(look,[id]));
 day().automatic=false;
 if(activeChat()?.needs?.length){activeChat().appliedProducts??=[];browsingShop=null;}
 selectOutfit(look.ids,look);go('today');
}
function stageReviewKey(){
 const chat=activeChat(),shopping=chat?.needs?.length;
 if(mainReview&&mainReview.date===selectedDay&&mainReview.appearance===photoKey([],usedProfile())&&mainReview.base===dayItemsKey()&&pendingReview(mainReview.key))return mainReview.key;
 const selected=chat?.reviewFit?.key;
 if(selected&&browsingShop!==chat&&selected.startsWith(photoKey([],usedProfile())+'|')&&pendingReview(selected))return selected;
 if(shopping&&(!Array.isArray(chat.appliedProducts)||browsingShop===chat))return '';
 const key=dayItemsKey(),draft=pendingReview(key);
 return !innerPreview&&draft&&draft.id!==postponedReview?key:'';
}
function reviewOutfitPanel(draft){
 const {record}=draft;
 const issues=(draft.issues||[]).filter(i=>i.code==='outfit');
 const warning=issues.some(i=>!i.angle)?'선택한 옷과 사진을 대조하지 못했어요.':issues.length?issues.map(i=>viewNames[i.angle]).join('·')+'모습에서 선택 목록과 옷이 일치하는지 확인해 주세요.':'';
 const rows=record.items.map(item=>'<div class="piece"><span class="mini-photo">'+itemThumb(item)+'</span><span class="minitext"><small>'+esc(item.cat)+'</small><strong>'+esc(item.name)+'</strong></span></div>').join('');
 const busy=reviewBusy.has(draft.id)?'disabled':'';
 const control=(action,label,cls='btn')=>mk('stage-review-'+action,label,label,cls,'data-id="'+esc(draft.id)+'" '+busy);
 const actions=reviewOptions.confirm?control('cancel','취소')+control('drop','세 장 버리기','btn danger'):
  control('ask','버리기')+control('later','나중에 확인')+control('save','세 장 저장','btn primary');
 return '<aside class="outfit"><div class="section-title"><h1>오늘의 착장</h1><small>'+longDate(selectedDay)+'</small></div><div class="outfit-list">'+rows+'</div>'+
  (warning?'<p role="status">'+esc(warning)+'</p>':'')+
  (reviewOptions.confirm?'<p role="status">세 장을 모두 버리면 복구할 수 없어요.</p>':'')+
  (draft.temporary?'<p role="status">저장 공간 부족 · 새로고침 전에 저장하세요.</p>':'')+'<div class="outfit-actions">'+actions+'</div></aside>';
}
async function decideStageReview(action,id){
 const key=stageReviewKey(),draft=pendingReview(key);
 if(!draft||draft.id!==id||reviewBusy.has(id))return;
 if(action==='later'){
  postponedReview=id;mainReview=null;
  if(activeChat()?.reviewFit?.key===key)browsingShop=activeChat();
  return render();
 }
 if(action==='ask'||action==='cancel'){reviewOptions.confirm=action==='ask';return render();}
 if(action!=='save'&&!(action==='drop'&&reviewOptions.confirm))return;
 const chat=activeChat(),origin=mainReview,shopping=chat?.reviewFit;
 reviewBusy.add(id);render();
 try{
  const record=await decideReview(state,key,id,action==='save');
  const current=page==='today'&&!$('#drawer').open&&document.querySelector('[data-action^="stage-review-"][data-id="'+CSS.escape(id)+'"]')&&activeChat()===chat;
  if(shopping?.key===key&&chat.reviewFit===shopping){delete chat.reviewFit;persist();}
  if(mainReview===origin)mainReview=null;
  if(current&&record&&shopping?.key===key)applyShoppingFit(key,chat,shopping.picks);
  else if(current&&record&&origin?.key===key&&(key!==dayItemsKey()||chat?.needs?.length))applyGeneratedCombination(key);
  finishFitReview(key,record);
 }finally{reviewBusy.delete(id);render();}
}
function applyShoppingFit(key,chat,picks){
 const look=archiveLook(key);
 if(!look?.exactModel||activeChat()!==chat)return;
 const d=day(),ids=new Set(look.ids);
 const products=new Map();
 for(const {cat,product} of [...(chat.appliedProducts||[]),...picks]){
  const id='musinsa-'+photoProductId(product.photo);
  if(ids.has(id)&&!itemById(id))products.set(id,{cat,product});
 }
 prepareChange();
 chat.appliedProducts=[...products.values()];
 d.locks=d.locks.filter(id=>ids.has(id)&&respectsLocks(look,[id]));
 d.automatic=false;
 browsingShop=null;
 selectOutfit(look.ids,look);
 go('today');
 notify('오늘의 착장에 적용했어요.');
}
function liveStage(items,profile,photos){
 const available=orderedViews.filter(a=>photos[a]);
 if(!available.includes(angle))angle=available[0];
 const height=(bodyDimensions(previewProfile(profile)).heightFraction*100).toFixed(2);
 const src=photos[angle],alt=items.map(i=>i.name).join(' · ')+' '+viewNames[angle]+'모습';
 const saved=fittedStudio(items,profile,state,src,angle);
 const portrait=saved.originalPhoto||personalModel(profile)&&nestedHoods(items)
  ?portraitImage(src,profile,angle,state,{alt,studio:saved.originalPhoto?saved:{originalPhoto:true,wearerEdited:true,items}})
  :'<img data-fitting-preview="'+angle+'" alt="'+esc(alt)+'" src="'+esc(src)+'">';
 const image='<div class="fit-figure" style="--figure-height:'+height+'%">'+portrait+'</div>';
 const status=[available.length===3?'착장 검수 중':'다른 방향 준비 중',estimateLabel(chosenModel(profile),angle)].filter(Boolean).join(' · ');
 return stageFrame(image+'<span class="generated-angle-note" role="status">'+status+'</span>',available);
}
function todayView(){
 const chat=activeChat();
 for(const need of chat?.needs||[]){
  if(needsShoppingSearch(need)&&!pendingSearches.has(need)&&canUsePaidAI&&!localStudio){
   queueMicrotask(()=>{if(activeChat()===chat&&!pendingSearches.has(need)&&needsShoppingSearch(need))void resolveShopping(chat,need,state.profile.gender);});
  }
 }
 const combination=previewCombination,live=fittingPreview(combination?.key||dayItemsKey());
 if(live?.front){
  const list=combination?.items||worn();
  const rows=combination?'<aside class="outfit"><div class="section-title"><h1>피팅할 조합</h1></div><div class="outfit-list">'+list.map(i=>'<div class="piece"><span class="mini-photo">'+itemThumb(i)+'</span><span class="minitext"><small>'+esc(i.cat)+'</small><strong>'+esc(i.name)+'</strong></span></div>').join('')+'</div></aside>':rightPanel();
  return '<div class="today">'+sideControls()+'<div class="stage-column">'+liveStage(list,combination?.profile||usedProfile(),live)+'</div>'+rows+'</div>';
 }
 const reviewKey=stageReviewKey(),draft=!activeFits.has(reviewKey)&&pendingReview(reviewKey);
 if(draft){
  if(reviewOptions.id!==draft.id)reviewOptions={id:draft.id,confirm:false};
  const stage=stageFrame(stageReviewPhoto(reviewKey,state,angle,directionInfo),orderedViews);
  return '<div class="today">'+sideControls()+'<div class="stage-column">'+stage+'</div>'+reviewOutfitPanel(draft)+'</div>';
 }
 const applied=Boolean(chat?.needs?.length&&Array.isArray(chat.appliedProducts));
 const showShopping=chat?.needs?.length&&(!applied||browsingShop===chat);
 const toggleLabel=showShopping?'착장 보기':'추천 상품 다시 보기';
 const toggle=applied?'<div class="shop-view-toggle">'+mk('shop-toggle',toggleLabel,toggleLabel,'btn')+'</div>':'';
 const center=toggle+(showShopping?shoppingPanel(chat,[...state.candidates,...state.userItems]):modelStage());
 return '<div class="today">'+sideControls()+'<div class="stage-column">'+center+'</div>'+rightPanel()+'</div>';
}
function product(i){return mk('detail',i.name+' 상세','<span class="product-photo"><img loading="lazy" src="'+esc(i.img)+'" alt="">'+photoCount(i)+'</span><strong>'+esc(i.name)+'</strong><span class="meta">'+bullet(i.swatch)+esc(i.brand)+'</span>','product','data-id="'+esc(i.id)+'"');}
function visibleShelfItems(){
 const q=search.trim().toLocaleLowerCase('ko');
 return shelfItems().filter(i=>(filter==='전체'||i.cat===filter)&&
  (!q||[i.name,i.brand,i.cat,i.color,i.pattern].filter(Boolean).join(' ').toLowerCase().includes(q)));
}
function gridContents(){
 const list=visibleShelfItems();
 const adding=page==='candidates'?'구매 후보 추가':'옷 추가';
 return '<div class="grid">'+mk('add',adding,icon('plus',24)+adding,'add-tile')+list.map(product).join('')+'</div>'+(!list.length?'<p class="empty">'+(page==='candidates'&&!state.candidates.length?'상품 사진을 추가해 보세요.':'조건에 맞는 옷이 없어요.')+'</p>':'');
}
const syncLabels={pending:'동기화 대기 중',syncing:'계정 동기화 중',synced:'동기화 완료',auth:'다시 로그인해 주세요',retry:'동기화 재시도',large:'사진 용량 확인',local:'기기 저장 공간 확인',conflict:'다른 PC의 변경을 반영했어요'};
let syncStatus='pending';
function showSyncStatus(value){
 syncStatus=value;
 const button=$('#wardrobe-sync');
 if(!button)return;
 button.disabled=value==='syncing';
 button.dataset.status=value;
 button.querySelector('span').textContent=syncLabels[value];
}
function persist(){
 wardrobeSync.schedule();
 return persistLocal();
}
const wardrobeSync=createWardrobeSync({state,account:wardrobeAccount,persist:persistLocal,status:showSyncStatus,
 archive:storeSyncedFit,canDeletePhoto:()=>fitArchiveReady,
 refresh(changes){
  const removed=changes.filter(r=>r.section==='photos'&&!r.value).map(r=>r.key);
  if(removed.length){
   forgetFits(state,removed);
   if(modal==='fit-photo'&&removed.includes($('#drawer [data-action="view-fit"]')?.dataset.id))closeDialog();
  }
  if(changes.some(r=>r.section==='settings'&&r.key==='appearance'))applyTheme();
  if(changes.some(r=>r.section==='settings'&&r.key==='location')){
   weather.place=state.location;
   void refreshWeather(state.location,state.autoLocation,weatherChanged);
  }
  if(changes.some(r=>r.section==='models'&&r.key===state.profile.modelId&&!r.value))selectModel(null);
  if(savedSnapshot)savedSnapshot=[...state.saved,...Object.values(state.history)].find(r=>r.id===savedSnapshot.id)||null;
  repairIds();
  if(day().automatic&&!day().schedule&&!day().ids.length&&!day().archiveKey)suggest();
  render();
  if(modal==='combos'&&$('#combo-result'))combosDialog(comboBasis,true);
 }
});
function applyTheme(){
 if(state.appearance)window.dispatchEvent(new CustomEvent('moodrobe-theme',{detail:state.appearance}));
}
function closetView(){
 const all=shelfItems(),cats=['전체',...categories.filter(c=>all.some(i=>i.cat===c)||c===filter)];return '<section class="closet"><div class="shelf-title"><h1>옷장</h1><div data-shelf-slot></div></div><div id="shelf-panel" role="tabpanel" aria-labelledby="shelf-tab-'+page+'"><div class="planner-entry">'+mk('combos','내 옷으로 코디 찾기','내 옷으로 코디 찾기','btn')+'</div><div class="closet-head"><div class="chips" aria-label="옷 종류">'+cats.map(c=>mk('filter',c,esc(c)+' <small>'+(c==='전체'?all.length:all.filter(i=>i.cat===c).length)+'</small>','chip '+(filter===c?'on':''),'data-value="'+esc(c)+'" aria-pressed="'+(filter===c)+'"')).join('')+'</div><label class="searchbox">'+icon('search',17)+'<input id="search" type="search" placeholder="검색" aria-label="옷 검색" value="'+esc(search)+'"></label></div><div id="closet-grid">'+gridContents()+'</div></div></section>';
}
function profileChoices(label,field,options){return '<div class="group"><h2>'+esc(label)+'</h2><div class="choices">'+options.map(v=>mk('profile-set',v,esc(v),state.profile[field]===v?'on':'','data-field="'+field+'" data-value="'+esc(v)+'" aria-pressed="'+(state.profile[field]===v)+'"')).join('')+'</div></div>';}
function slider(label,key,val,min,max,unit='',context='profile'){return '<label class="slider-row"><span>'+esc(label)+'</span><input type="range" class="range" data-slider="'+context+'" data-field="'+key+'" data-unit="'+unit+'" min="'+min+'" max="'+max+'" step="1" value="'+esc(val)+'"><output>'+esc(val)+unit+'</output></label>';}
function fitTitle(key,record){
 const names=record.names?.length?record.names:record.items?.length?record.items.map(i=>i.name).filter(Boolean):fitPieces(key).map(p=>(itemById(p.id)||candidateById(p.id))?.name).filter(Boolean);
 return names.length?names.join(' · '):'저장한 AI 코디';
}
let albumSelection=null;
const albumUpdates=typeof BroadcastChannel==='function'?new BroadcastChannel(accountKey('moodrobe-album-updates')):null;
function fitAlbum(){
 const photos=savedFits(state.photos);
 const owned=new Set(allItems().map(i=>i.id));
 const ranked=rankLooks(albumLooks().filter(p=>p.rankable&&availableSavedLook(p,owned)&&matchesLocks(p)),brief(),[],outfitOptions());
 const order=new Map(ranked.map((look,n)=>[look.key,n]));
 photos.sort(([a],[b])=>(order.get(a)??Infinity)-(order.get(b)??Infinity));
 const controls=photos.length?(albumSelection?
  mk('select-fits','선택 취소','취소','btn')+mk('ask-delete-fits','선택한 코디 삭제','삭제 ('+albumSelection.size+')','btn',albumSelection.size?'':'disabled'):
  mk('select-fits','코디 사진 선택','선택','btn')):'';
 const buttons=photos.map(([key,r])=>{
  const title=fitTitle(key,r),selected=albumSelection?.has(key);
  return mk(albumSelection?'toggle-fit':'view-fit',title,portraitImage(r.front,albumProfile(key),'front',state,{ids:fitPieces(key).map(p=>p.id),studio:albumFit(key),card:true,alt:title+' 착장'})+
   (albumSelection?'<span class="fit-select-mark" aria-hidden="true">'+(selected?icon('check',14):'')+'</span>':'')+
   (order.get(key)===0?'<small>저장 코디 중 1순위</small>':'')+'<span>'+esc(title)+'</span>',
   'fit-album-item','data-id="'+esc(key)+'"'+(albumSelection?' aria-pressed="'+selected+'"':''));
 }).join('');
 return '<section class="secondary-area"><div class="fit-album-heading"><h2>AI 코디 사진</h2><div>'+controls+'</div></div>'+reviewList()+
  (buttons?'<div class="fit-album">'+buttons+'</div>':'<p class="muted">저장한 AI 코디가 없어요.</p>')+'</section>';
}
function showFitPhoto(key,side='front'){
 const record=state.photos[key];if(!completeFit(record)||!orderedViews.includes(side))return;
 const buttons=orderedViews.map(v=>mk('view-fit',viewNames[v]+'모습',viewNames[v],'chip '+(v===side?'on':''),'data-id="'+esc(key)+'" data-value="'+v+'" aria-pressed="'+(side===v)+'"')).join('');
 const look=archiveLook(key),otherGender=['남성','여성'].includes(look.gender)&&look.gender!==state.profile.gender;
 const target=otherGender?getDay(selectedDay,look.gender):day();
 const present=availableSavedLook(look,new Set(fittingItems().map(i=>i.id)));
 const canApply=present&&respectsLocks(look,target.locks);
 const label=otherGender?look.gender+' 옷장으로 전환해 입기':'선택한 날에 입기';
 const action=canApply?mk('apply-album',label,label,'btn primary','data-value="'+esc(key)+'"'):'';
 const notes=outfitNotes(look.parts,stylingContext());
 const detail=otherGender?look.gender+' 옷장의 날씨·일정 추천에 사용해요.':
  !look.exactModel?'현재 모델로 입어본 저장 코디예요.':'';
 const dayNote='<section class="saved-fit-note"><h3>'+esc(longDate(selectedDay)+(brief()?' · '+brief():''))+'</h3>'+(notes?notesMarkup(notes):'<p>사진에 옷 정보가 남아 있지 않아요.</p>')+
  (present&&detail?'<p>'+esc(detail)+'</p>':'')+(!present?'<p>옷장에 없는 옷이 포함된 저장 사진이에요.</p>':!canApply?'<p>고정한 옷을 풀면 이 코디를 적용할 수 있어요.</p>':'')+'</section>';
 const profile=albumProfile(key),studio=albumFit(key,side),direction=directionInfo(profile,side,studio);
 const photo=direction.gate||portraitImage(record[side],profile,side,state,{ids:look.ids,studio,alt:viewNames[side]+'모습'});
 dialog('fit-photo','AI 코디 사진','<p>'+esc(fitTitle(key,record))+'</p><div class="fit-album-photo">'+photo+'</div>'+(direction.note&&!direction.gate?'<p>'+esc(direction.note)+'</p>':'')+'<div class="gallery-tabs">'+buttons+'</div>'+dayNote,mk('ask-delete-fits','코디 사진 삭제',icon('trash',16)+'삭제','btn','data-id="'+esc(key)+'" data-value="'+esc(side)+'"')+action);
}
let fitsToDelete=[],deletingFits=false;
function confirmFitRemoval(id,side){
 fitsToDelete=(id?[id]:Array.from(albumSelection||[])).filter(key=>completeFit(state.photos[key]));
 if(!fitsToDelete.length)return;
 const first=state.photos[fitsToDelete[0]],title=fitsToDelete.length===1?fitTitle(fitsToDelete[0],first):'선택한 코디 '+fitsToDelete.length+'개';
 const cancel=id?mk('view-fit','취소','취소','btn','data-id="'+esc(id)+'" data-value="'+esc(side||'front')+'"'):mk('close','취소','취소','btn');
 dialog('delete-fits','코디 사진 삭제','<p><strong>'+esc(title)+'</strong></p><p>앞·옆·뒤 사진을 삭제할까요? 옷과 착용 기록은 남아요.</p><p id="form-error" class="error" role="alert"></p>',
  cancel+mk('delete-fits','코디 사진 삭제 확인','삭제','btn primary'));
}
function refreshAfterRemoval(keys){
 keys.forEach(key=>albumSelection?.delete(key));
 repairIds();
 if(day().automatic&&!savedSnapshot)suggest();
 render();
}
async function removeSelectedFits(button){
 if(deletingFits||modal!=='delete-fits')return;
 deletingFits=true;button.disabled=true;
 try{
  const removed=await deleteFits(state,fitsToDelete);
  albumSelection=null;fitsToDelete=[];
  refreshAfterRemoval(removed);persist();
  albumUpdates?.postMessage(removed);
  if(modal==='delete-fits')closeDialog();
  notify(removed.length?'코디 사진 '+removed.length+'개를 삭제했어요.':'이미 삭제한 코디예요.');
 }catch{showError('사진을 삭제하지 못했어요. 다시 시도해 주세요.');}
 finally{deletingFits=false;button.disabled=false;}
}
if(albumUpdates)albumUpdates.onmessage=({data:keys})=>{
 if(!Array.isArray(keys)||!keys.every(k=>typeof k==='string'))return;
 if(!catalog.length)return;
 forgetFits(state,keys);
 if(modal==='fit-photo'&&keys.includes($('#drawer [data-action="view-fit"]')?.dataset.id))closeDialog();
 refreshAfterRemoval(keys);
};
function records(records,type){
 if(!records.length){
  const hint=type==='saved'?'♥로 코디를 저장하세요.':"'이걸로 입기'로 착장을 기록하세요.";
  return '<p class="muted">'+esc(hint)+'</p><button type="button" class="btn empty-records-action" data-nav="today">오늘의 착장 고르러 가기</button>';
 }
 return records.map(rec=>{
  const src=normalizeSrc(rec.photos?.front),fallback=normalizeSrc(rec.items?.[0]?.img);
  const uploaded=hasUploadedItem(rec.items||[]);
  const profile=viewingProfile(rec.profile),personal=!uploaded&&personalModel(profile)&&rec.items?.length;
  const savedFit=src&&(uploaded||(['pose','full-body','wearer-edit','wearer-aligned','registered-body','registered-photo','upload'].includes(rec.photos?.origins?.front)&&photoKey([],profile)===photoKey([],rec.profile||profile)));
  const thumb=src||personal?portraitImage(src||'',profile,'front',state,{ids:(rec.items||[]).map(i=>i.id),studio:savedFit?fittedStudio(rec.items||[],profile,state,src,'front',rec.archiveKey,rec):personal?{items:rec.items}:null,card:true,cls:'mini-preview',alt:rec.title}):
   fallback?'<img class="mini-preview" src="'+esc(fallback)+'" alt="">':'';
  return '<div class="history-row">'+thumb+mk('open-record',rec.title,esc(rec.title)+'<small>'+esc(rec.date)+' · '+esc(rec.mood)+'</small>','row-name','data-type="'+type+'" data-id="'+esc(rec.id)+'"')+mk('remove-record','기록 삭제',icon('trash'),'icon-button','data-type="'+type+'" data-id="'+esc(rec.id)+'"')+'</div>';
 }).join('');
}
function modelPicker(p){
 const choice='<label for="model-select">피팅 모델</label><div class="planner-select"><select id="model-select"><option value="sample">기본 모델</option>'+state.models.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===p.modelId?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></div>';
 const model=chosenModel(p);
 const controls=model?mk('edit-model','모델 사진 조정','사진 조정','btn')+mk('ask-remove-model','선택한 모델 삭제',icon('trash',16)+'모델 삭제','btn','data-id="'+esc(model.id)+'"'):'';
 return '<div class="model-picker"><div>'+choice+'</div>'+mk('model-photo','모델 추가',icon('plus',18)+'모델 추가','btn primary')+controls+'</div>';
}
function thermalChoices(current){
 const options=[[-thermalOffset,'추위 많이 탐'],[thermalOffset,'더위 많이 탐']];
 const buttons=options.map(([value,label])=>mk('profile-set',label,label,current===value?'on':'',
  'data-field="thermal" data-value="'+value+'" aria-pressed="'+(current===value)+'"')).join('');
 return '<div class="group"><h2 id="thermal-title">추위·더위 성향</h2><div class="choices" role="group" aria-labelledby="thermal-title" aria-describedby="thermal-hint">'+buttons+'</div>'+
  '<p id="thermal-hint" class="thermal-hint">추위엔 도톰하게, 더위엔 가볍게 추천해요.</p></div>';
}
function profileView(){
 const p=state.profile,skins=[['#e1c4a9','밝은 톤'],['#d0a782','밝은 중간 톤'],['#b88a68','중간 톤'],['#86634e','깊은 톤'],['#5a3d2b','아주 깊은 톤']];
 const sizes=[['상의','top',['XS','S','M','L','XL','XXL','3XL']],['허리','waist',Array.from({length:25},(_,i)=>24+i)],['신발','shoe',Array.from({length:27},(_,i)=>200+i*5)]];
 return '<section class="profile"><h1>내 모델</h1>'+modelPicker(p)+'<div class="profile-workbench"><figure class="profile-stage">'+profileFigure(p)+'<figcaption>'+profileCaption(p)+'</figcaption></figure><div class="profile-settings">'+profileChoices('성별','gender',['남성','여성'])+slider('키','height',p.height,140,210,'cm')+slider('몸무게','weight',p.weight,35,130,'kg')+(defaultModel(p)?profileChoices('체형','build',['슬림','보통','듬직'])+'<div class="group"><h2>피부 톤</h2><div class="skin-picker">'+skins.map(([v,label])=>mk('profile-set','피부 톤: '+label,'','','title="'+label+'" style="background:'+v+'" data-field="skin" data-value="'+v+'" aria-pressed="'+(p.skin===v)+'"')).join('')+'</div></div>'+profileChoices('헤어','hair',hairChoices(p.gender)):'')+thermalChoices(p.thermal)+'<div class="size-grid">'+sizes.map(([label,k,opts])=>fields(label,'<select data-profile-select="'+k+'">'+opt(opts,p[k])+'</select>')).join('')+'</div>'+(defaultModel(p)&&!stockModel(p)?mk('restore-model','기본 모델로 복원','기본 모델로 복원','btn'):'')+'</div></div>'+fitAlbum()+'<section class="secondary-area"><h2>저장한 룩</h2>'+records(state.saved,'saved')+(state.legacyCount?'<a class="savedlink" href="/studio-v4.html#saved">이전 스튜디오에서 저장한 룩 '+state.legacyCount+'개 보기</a>':'')+'</section><section class="secondary-area"><h2>착용 기록</h2>'+records(Object.values(state.history).sort((a,b)=>b.date.localeCompare(a.date)),'history')+'</section></section>';
}
function updateLocation(){
 $('#location-chip').innerHTML=icon('pin',16)+esc(weather.place)+'<i class="'+(weather.live?'':'offline')+'"></i>';
}
function dockSummary(view){
 if(view==='closet')return {title:'옷장',rows:[['내 옷장',items().length+'개'],['구매 후보',state.candidates.length+'개']]};
 if(view==='me')return {title:'내 모델',rows:[['피팅 모델',state.models.find(model=>model.id===state.profile.modelId)?.name||'기본 모델'],['상의',state.profile.top],['신발',state.profile.shoe+' mm']]};
 return {title:longDate(selectedDay)+' 착장',rows:worn().map(item=>[item.cat,item.name])};
}
function render(){
 if(page==='today'&&deferDeckRefresh($('#main .shopping-panel'),render))return;
 if(page==='today'&&schedulePrompt.composing){renderAfterComposition=true;return;}
 if(page!=='me')albumSelection=null;
 const strip=document.querySelector('.date-strip');if(strip)tabScroll=strip.scrollLeft;
 const focused=document.activeElement, editing=focused?.id==='brief'?{start:focused.selectionStart,end:focused.selectionEnd}:null;
 const activeSlider=page==='me'&&focused?.dataset?.slider==='profile'?focused.dataset.field:null;
 const prior=$('#main .body-display');
 const controlsTop=$('#main .controls')?.scrollTop||0;
 const shopTop=$('#main .shopping-panel')?.scrollTop||0;
 const oldShopTitle=$('#main .shop-intro')?.textContent;
 const focusedEvent=focused?.dataset.action==='event'?focused.dataset.value:null;
 $('#main').innerHTML=page==='today'?todayView():['closet','candidates'].includes(page)?closetView():profileView();
 mountShelfTabs($('#main [data-shelf-slot]'),page,focused);
 schedulePrompt.mount($('#main [data-schedule-prompt]'),{key:draftKey(),draft:briefDrafts.get(draftKey())||'',followup:!!activeChat(),busy:briefBusy});
 const shop=$('#main .shopping-panel');
 if(shop&&shop.querySelector('.shop-intro')?.textContent===oldShopTitle)shop.scrollTop=shopTop;
 const entry=$('#main .planner-entry');
 if(entry&&wardrobeAccount){
  entry.insertAdjacentHTML('beforeend',mk('sync-wardrobe','옷장 동기화',icon('cloud',16)+'<span aria-live="polite"></span>','wardrobe-sync','id="wardrobe-sync" title="옷장, 모델 사진, 피팅 결과, 기록과 설정을 계정에 동기화"'));
  showSyncStatus(syncStatus);
 }
 migrateActiveModel();paintPortraits($('#main'));paintGarmentDetails($('#main'));
 let figure=$('#main .body-display');
 if(prior&&figure&&prior.dataset.source===figure.dataset.source&&prior.dataset.previewKey===figure.dataset.previewKey){
  prior.setAttribute('aria-label',figure.getAttribute('aria-label'));figure.replaceWith(prior);figure=prior;
 }
 if(figure){
  const plan=figure.dataset.previewKey&&previewPlan(angle);
  paintModel(figure,page==='me'?previewProfile(usedProfile()):usedProfile(),plan?async base=>{
   const ref=plan.donor?await loadBitmap(await portraitSource(plan.reference,plan.profile,plan.angle,state,worn().map(i=>i.id),false,false)):base;
   return composeLocal(plan,ref);
  }:null);
 }
 updateDock(page,items().length);
 updateLocation();
 const controls=$('#main .controls');
 if(controls)controls.scrollTop=controlsTop;
 if(focusedEvent)Array.from(controls?.querySelectorAll('[data-action="event"]')||[]).find(b=>b.dataset.value===focusedEvent)?.focus({preventScroll:true});
 const newstrip=document.querySelector('.date-strip');if(newstrip)newstrip.scrollLeft=tabScroll;
 if(activeSlider)document.querySelector('input[data-slider="profile"][data-field="'+activeSlider+'"]')?.focus({preventScroll:true});

 if(editing&&$('#brief')){$('#brief').focus({preventScroll:true});$('#brief').setSelectionRange(editing.start,editing.end);}
 else if(focused?.closest('#brief-form')&&$('#brief-form button'))$('#brief-form button').focus({preventScroll:true});
}
function dialog(name,title,html,footer=''){
 if(modal==='combo-fitting'&&name!==modal)comboFitting.leavePreview();
 if(modal==='model'){finishModel?.dispose?.();finishModel=null;}
 const d=$('#drawer');if(!d.open)focusReturn=document.activeElement;
 modal=name;d.dataset.panel=name;$('#dialog-title').textContent=title;
 $('#dialog-body').innerHTML='<div class="sheet-scroll">'+html+'</div>'+(footer?'<div class="sheet-footer">'+footer+'</div>':'');
 paintPortraits($('#dialog-body'));paintGarmentDetails($('#dialog-body'));
 if(!d.open)d.showModal();$('.sheet-scroll').scrollTop=0;
}
function closeDialog(){const d=$('#drawer');if(d.open)d.close();}
function footerClose(){return mk('close','닫기','닫기','btn');}
const kinds={derby:'더비 슈즈',oxford:'옥스퍼드 셔츠',blouse:'블라우스',track:'트랙 재킷',skirt:'스커트',tank:'탱크톱',flats:'플랫 슈즈',slacks:'슬랙스',jeans:'청바지',blazer:'블레이저',coat:'코트',puffer:'패딩',field:'필드 재킷',cardigan:'가디건',denim:'데님',shirt:'셔츠',knit:'니트',tee:'티셔츠',sweatshirt:'맨투맨',sneakers:'스니커즈',loafers:'로퍼',boots:'워커',cap:'볼캡',beanie:'비니'};
let detailId='';
function detail(id,index=0){
 const candidate=candidateById(id);
 const i=(page==='today'&&worn().find(it=>it.id===id))||candidate||itemById(id);if(!i)return;detailId=id;
 const outfit=preferredLookup(id,i.gender||state.profile.gender);
 const photos=(i.photos||[]).filter(p=>normalizeSrc(p.src));
 if(!photos.length&&coverPhoto(i))photos.push({role:'대표',src:coverPhoto(i)});
 if(outfit){
  const own=getViews(outfit.ids.map(itemById),photoState()).front;
  photos.push({role:own?'착용컷':'샘플 착용컷',src:own||'/room/looks/'+outfit.key+'/front.webp'});
 }
 const length=photos.length;albumIndex=length?(index+length)%length:0;const ph=photos[albumIndex]||{src:i.img,role:'대표'};
 const when=Object.values(state.history).filter(h=>h.items?.some(x=>x.id===id)).map(h=>h.date).sort().at(-1);
 const gallery=!length?'<div class="gallery-img archived-gallery">'+itemThumb(i)+'<span class="gallery-label">저장한 코디</span></div>':'<div class="gallery-img '+(ph.role?.endsWith('착용컷')?'on-body':'')+'">'+(ph.role?.endsWith('착용컷')?portraitImage(ph.src,usedProfile(),'front',state,{ids:outfit?.ids,alt:i.name+' '+ph.role}):'<img src="'+esc(ph.src)+'" alt="'+esc(i.name+' '+ph.role)+'">')+'<span class="gallery-label">'+esc(ph.role)+' · '+(albumIndex+1)+'/'+length+'</span>'+(length>1?mk('gallery-prev','이전 사진',icon('prev'),'gallery-step prev')+mk('gallery-next','다음 사진',icon('next'),'gallery-step next'):'')+'</div>';
 const meta='<dl class="details">'+[['종류',esc(i.cat)+(kinds[i.kind]?' · '+esc(kinds[i.kind]):'')],['색 · 패턴',bullet(i.swatch)+esc(i.pattern&&i.pattern!=='무지'?i.pattern:i.color)],['스타일',esc(i.style||'꾸안꾸')],['브랜드',esc(i.brand||(candidate?'미입력':'내 옷'))],['최근 착용',esc(when||'기록 없음')]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>';
 const link=i.shop&&/^https?:\/\//i.test(i.shop)?'<a href="'+esc(i.shop)+'" target="_blank" rel="noopener noreferrer">구매처 보기</a>':'';
 const photoLinks=outfit?'<div class="gallery-tabs">'+[...new Set(photos.map(p=>p.role))].map(role=>mk('photo-index',role,esc(role),'chip '+(ph.role===role?'on':''),'data-value="'+photos.findIndex(p=>p.role===role)+'" aria-pressed="'+(ph.role===role)+'"')).join('')+'</div>':'';
 if(exampleById(id)||!itemById(id))return dialog('detail',i.name,gallery+meta,footerClose());
 if(candidate){
  dialog('detail',i.name,gallery+meta+link+mk('candidate-combos','이 후보와 내 옷으로 코디 찾기','이 후보와 내 옷으로 코디 찾기','btn candidate-combos-entry')+mk('edit','후보 수정','후보 수정','btn updates-entry'),
   mk('ask-remove','후보 삭제','삭제','btn')+mk('purchased','구매했어요','구매했어요','btn')+mk('compare','내 옷과 비교','내 옷과 비교','btn primary'));
  return;
 }
 dialog('detail',i.name,gallery+photoLinks+(i.credit?'<p class="credit">'+esc(i.credit)+'</p>':'')+meta+link+slider('보온','warmth',i.warmth||2,1,5,'','item')+slider('격식','formality',i.formality||2,1,5,'','item')+(state.userItems.some(x=>x.id===id)?mk('edit','아이템 수정','아이템 수정','btn'):''),
  mk('ask-remove','옷 삭제',icon('trash')+'삭제','btn')+
  mk('wear-item','이 옷으로 코디',icon('lock')+'이 옷으로 코디','btn primary'));
}
function syncHoodField(form){
 const field=form.elements.hooded;
 const eligible=['아우터','상의'].includes(form.elements.cat.value);
 field.disabled=!eligible;
 field.closest('label').style.display=eligible?'':'none';
}
function addForm(id){
 const candidate=page==='candidates';
 const i=id?(candidateById(id)||itemById(id)):null;detailId=id||'';draftPics=i?i.photos.map(x=>({...x})):[];draftCover=i?.coverId||draftPics[0]?.id||'';
 const colors=Object.keys(colorSwatches);
 const hoodField=fields('후드','<select name="hooded"><option value="auto">자동 · 이름과 상품 사진으로 판단</option><option value="yes"'+(i?.hooded===true?' selected':'')+'>후드 있음</option><option value="no"'+(i?.hooded===false?' selected':'')+'>후드 없음</option></select>','wide');
 const form='<form id="item-form"><div class="form-grid">'+fields('이름','<input name="name" placeholder="예: 차콜 울 블레이저" maxlength="40" required value="'+esc(i?.name||'')+'">','wide')+fields('종류','<select name="cat">'+opt(categories,i?.cat||(filter==='전체'?'상의':filter))+'</select>')+fields('옷장','<select name="gender">'+opt(['남성','여성','공용'],i?.gender||state.profile.gender)+'</select>')+fields('브랜드','<input name="brand" maxlength="40" value="'+esc(i?.brand||'')+'">')+fields('색','<select name="color">'+opt(colors,i?.color||'블랙')+'</select>')+hoodField+fields('구매처 링크 (선택)','<input type="url" name="shop" placeholder="https://" value="'+esc(i?.shop||'')+'">','wide')+'</div><label class="field">상품 사진 <small class="muted">최대 8장 · JPG, PNG, WebP</small></label><label class="btn file-label">'+icon('upload')+'사진 선택<input type="file" id="item-files" accept="image/png,image/jpeg,image/webp" multiple></label><div id="draft-photos" class="uploads"></div><p id="form-error" class="error" role="alert"></p></form>';
 if(candidate){
  const simple='<form id="item-form" data-candidate="1"><label class="field">쇼핑몰 캡처 또는 상품 사진</label><label class="btn file-label">'+icon('upload')+'사진 선택<input type="file" id="item-files" accept="image/png,image/jpeg,image/webp" multiple></label><div id="draft-photos" class="uploads"></div><div class="form-grid">'+
   fields('상품 이름 (선택)','<input name="name" maxlength="40" placeholder="예: 차콜 집업" value="'+esc(i?.name||'')+'">','wide')+
   fields('종류','<select name="cat">'+opt(categories,i?.cat||'상의')+'</select>')+
   fields('색','<select name="color">'+opt(colors,i?.color||'기타')+'</select>')+
   hoodField+fields('구매처 링크 (선택)','<input name="shop" type="url" placeholder="https://" value="'+esc(i?.shop||'')+'">','wide')+'</div><p class="error" id="form-error" role="alert"></p></form>';
  dialog('item',i?'구매 후보 수정':'구매 후보 추가',simple,footerClose()+'<button type="submit" form="item-form" class="btn primary">구매 후보에 저장</button>');
  syncHoodField($('#item-form'));renderDraft();return;
 }
 const saveOnly='<button type="submit" form="item-form" name="save-only" class="btn">옷장에만 저장</button>';
 const primaryText=i?'변경 저장':canUsePaidAI?'저장하고 AI 피팅':'옷장에 저장';
 dialog('item',i?'옷 수정':'옷 추가',form,(i||!canUsePaidAI?footerClose():saveOnly)+'<button type="submit" form="item-form" class="btn primary">'+primaryText+'</button>');syncHoodField($('#item-form'));renderDraft();
 const note=document.createElement('p');note.className='subtle';
 note.textContent=i||!canUsePaidAI?'스타일·보온·격식 자동 분류':personalStudio?'연결된 PC의 ChatGPT가 옷을 분석하고 피팅 사진을 만들어요.':'옷장 저장 무료 · AI 피팅 시 모델·옷 사진을 OpenAI에 전송하고 생성·무늬 검사에 크레딧 사용';
 $('#draft-photos').after(note);
 if(!i&&canUsePaidAI)note.insertAdjacentHTML('afterend',speedOption());
}
const draftAnalysis=new WeakMap();
function analyzeDraft(form){
 if(!form||!canUsePaidAI||!personalStudio||localStudio)return;
 const cover=draftPics.find(p=>p.id===draftCover);
 const previous=detailId&&(candidateById(detailId)||itemById(detailId));
 if(!cover||previous?.img===cover.src){draftAnalysis.delete(form);form.querySelector('.photo-analysis')?.remove();return;}
 const cached=draftAnalysis.get(form);
 if(cached?.src===cover.src)return cached;
 const entry={src:cover.src};draftAnalysis.set(form,entry);
 let status=form.querySelector('.photo-analysis');
 if(!status){status=document.createElement('p');status.className='photo-analysis subtle';status.setAttribute('role','status');form.querySelector('#draft-photos').after(status);}
 status.textContent='사진에서 종류와 색을 확인하고 있어요…';
 entry.promise=classifyPhoto({img:cover.src,name:form.elements.name.value},{detectPhoto:true}).then(traits=>{
  if(draftAnalysis.get(form)!==entry||!form.isConnected)return;
  entry.traits=traits;
  if(!form.dataset.categoryChosen){form.elements.cat.value=traits.cat;syncHoodField(form);}
  if(!form.dataset.colorChosen)form.elements.color.value=traits.color;
  status.textContent='사진 분석 완료 · 종류와 색을 수정할 수 있어요.';
 }).catch(()=>{if(draftAnalysis.get(form)===entry)status.textContent='사진 분석을 마치지 못했어요. 종류와 색을 선택해 주세요.';});
 return entry;
}
function renderDraft(){const box=$('#draft-photos');if(!box)return;box.innerHTML=draftPics.map(p=>'<div class="uploadpic"><img src="'+esc(p.src)+'" alt="'+esc(p.role)+'">'+mk('drop-photo','사진 제거','×','rm','data-id="'+esc(p.id)+'"')+mk('cover-photo','대표 지정',p.id===draftCover?'● 대표':'대표 지정','','data-id="'+esc(p.id)+'"')+'<select data-photo-role="'+esc(p.id)+'" aria-label="사진 구분">'+opt(['정면','옆면','뒷면','디테일','착용컷'],p.role)+'</select></div>').join('');analyzeDraft(box.closest('form'));}
function settingsDialog(){
 const selected=document.documentElement.dataset.theme;
 const options=[['dark','다크 모드'],['light','라이트 모드']].map(([value,label])=>
  '<label class="theme-choice"><span class="theme-sample sample-'+value+'" aria-hidden="true"><i></i><i></i><i></i></span>'+
  '<span class="theme-caption">'+label+'<input type="radio" name="appearance" value="'+value+'" '+(selected===value?'checked':'')+'></span></label>');
 const theme='<fieldset class="theme-options"><legend>화면 테마</legend><div>'+options.join('')+'</div></fieldset>';
 const account=localStudio?'<div class="settings-account"><dl><dt>개인용 무드로브</dt><dd>이 PC에서 사용</dd></dl><p>사진은 ChatGPT 데스크톱 앱에 로그인한 계정으로 생성해요.</p></div>':'<div class="settings-account"><dl><dt>현재 계정</dt><dd>'+(canUsePaidAI?'소유자':'일반 회원')+
  '</dd></dl><a class="btn settings-signout" href="'+signOutPath+'" target="_top">로그아웃</a></div>';
 const sync=wardrobeAccount?'<p class="muted">옷장, 모델 사진, AI 피팅, 코디 기록과 설정을 같은 계정의 모든 PC에서 동기화해요.</p>':'';
 dialog('settings','설정',theme+speedOption()+sync+account);
}
function locationDialog(){
 const d=day().manualWeather||{};dialog('location','지역 및 날씨','<form id="loc-form"><label class="field">지역<select name="city"><option value="auto" '+(state.autoLocation?'selected':'')+'>현재 위치 사용</option>'+Object.keys(regions).map(c=>'<option '+(!state.autoLocation&&state.location===c?'selected':'')+'>'+c+'</option>').join('')+'</select></label><label class="row"><input type="checkbox" name="manual" '+(day().manualWeather?'checked':'')+'> 선택한 날짜의 날씨 직접 설정</label><div class="form-grid">'+fields('체감 기온 (°C)','<input type="number" name="feel" min="-55" max="60" value="'+esc(d.feel??weatherNow().feel??8)+'">')+fields('습도 (%)','<input type="number" name="humidity" min="0" max="100" value="'+esc(d.humidity??weatherNow().humidity??50)+'">')+fields('날씨','<select name="label">'+opt(['맑음','구름 조금','흐림','비','눈'],d.label||weatherNow().label)+'</select>')+'</div></form>',footerClose()+'<button class="btn primary" form="loc-form">적용</button>');
}
function photoDialog(){
 dialog('photos','착장 사진 등록','<p class="muted">방향별 전신 사진 · '+(localStudio?'이 브라우저에 저장':'계정에 동기화')+'</p>'+orderedViews.map(a=>'<label class="field">'+viewNames[a]+'모습<input type="file" data-import-angle="'+a+'" accept="image/jpeg,image/webp,image/png"></label>').join('')+mk('ref-sheet','참고 시트 저장',icon('download')+'참고 시트 저장','btn')+'<p class="error" id="form-error"></p>',footerClose());
}
let finishModel;
function modelDialog(model,showDirections=false){
 const mode=model?.registration?.version===1?'ai':'original';
 const original=model||{photoMode:'original'};
 dialog('model',model?'모델 사진 조정':'모델 추가',canUsePaidAI?modelModePicker(mode):modelEditorForm(original),footerClose()+'<button type="submit" class="btn primary" form="model-form">저장하고 선택</button>');
 if(canUsePaidAI){finishModel=mountModelModes($('#drawer'),model,state.profile,mode,showDirections);return;}
 finishModel=mountModelEditor($('#model-form'),original,state.profile);
 if(showDirections)$('#model-form .model-directions').open=true;
}
function outfitRecord(){
 const list=worn(),profile=usedProfile();
 const photos=personalModel(profile)?selectedFitViews(list,profile,state.photos,savedSnapshot?savedSnapshot.archiveKey:day().archiveKey,savedSnapshot):views();
 const previous=[state.photos[dayItemsKey()],state.photos[savedSnapshot?.archiveKey||day().archiveKey],savedSnapshot?.photos];
 if(photos.front&&previous.some(r=>r?.front===photos.front&&r.printChecked))photos.printChecked=true;
 const sideRecord=photos.side&&previous.find(record=>record?.side===photos.side&&record.registeredSideFit);
 if(sideRecord)photos.registeredSideFit=sideRecord.registeredSideFit;
 for(const a of orderedViews){
  const source=photos[a]&&previous.find(r=>r?.[a]===photos[a]&&r.capFit?.[a]);
  if(source)(photos.capFit??={})[a]=source.capFit[a];
 }
 photos.origins=Object.fromEntries(orderedViews.filter(a=>photos[a]).map(a=>[a,photoOrigin(photos,a,savedSnapshot?.photos,state.photos[dayItemsKey()])]));return {archiveKey:state.photos[dayItemsKey()]?dayItemsKey():undefined,id:crypto.randomUUID(),key:recordKey(),date:selectedDay,title:findPreset(list.map(i=>i.id))?.title||list.map(i=>i.name).slice(0,2).join(' · ')||'나의 착장',mood:mood(),comment:brief(),items:list.map(({id,name,cat,img,swatch,brand,color,pattern,warmth,formality,revision,kind,hooded,style,detailFitKey,photos})=>({id,name,cat,img,swatch,brand,color,pattern,warmth,formality,revision,kind,hooded,style,detailFitKey,photos:(photos||[]).filter((p,n)=>n===0||['정면','옆면','뒷면'].includes(p.role))})),reason:currentNotes(list)?.features||emptyOutfitNote(),plan:savedSnapshot?savedSnapshot.plan:day().plan,photos,profile:{...usedProfile()},weather:{...weatherNow()}};
}
function saveRecord(wear){
 if(!worn().length&&!activeArchive()&&!savedSnapshot?.archiveKey)return notify('먼저 옷장에서 옷을 선택해 주세요.');const rec=outfitRecord();
 if(wear){if(state.history[selectedDay]?.key===rec.key){delete state.history[selectedDay];notify('착용 기록을 해제했어요.');}else{state.history[selectedDay]=rec;if(!savedSnapshot)day().automatic=false;notify(longDate(selectedDay)+' 착용 기록에 남겼어요.');}}
 else{const n=state.saved.findIndex(r=>r.key===rec.key);if(n>=0){state.saved.splice(n,1);notify('룩 저장을 해제했어요.');}else{state.saved.unshift(rec);notify('나의 저장한 룩에 추가했어요.');}}
 persist();render();
}
function earlierOutfit(list,record){
 const hasPrintReference=printReferences(list,state).length>0;
 return completeFit(record)&&orderedViews.some(a=>needsOutfitRefresh(record,a)||earlierFitView(record,a,usedProfile(),hasPrintReference))&&list.every(i=>normalizeSrc(i.img)||i.photos?.some(p=>normalizeSrc(p.src)));
}
async function runFit(focusId,upgrade=false){
 if(!canUsePaidAI)return;
 const key=dayItemsKey(),list=worn(),existing=views();
 const originalOrigins=Object.fromEntries(orderedViews.map(a=>[a,photoOrigin(existing,a,savedSnapshot?.photos,state.photos[key])]));
 if(activeFits.has(key)||!(upgrade?earlierOutfit(list,state.photos[key]):needsGarmentFit(list,existing,addedGarment)))return;
 const snapshot={...photoState(),profile:{...usedProfile()}},controller=new AbortController();
 const focus=list.find(i=>i.id===focusId)||list.find(i=>!stockItems.has(i.id));
 const progress=createImageProgress();
 innerPreview=false;angle='front';activeFits.set(key,progress);fitErrors.delete(key);render();
 const timer=setTimeout(()=>controller.abort(),generationTimeout);
 try{
  const data=await progress.run(()=>ensureFit({items:list,state:snapshot,onPhase:progress.report,focusId:focus?.id,signal:controller.signal,upgrade,
   onView:()=>{if(page==='today'&&dayItemsKey()===key)render();},existing:{...existing,origins:originalOrigins}}));
  for(const rec of [...state.saved,...Object.values(state.history)])if(photoKey(rec.items,rec.profile)===key)rec.photos={...data};
  if(savedSnapshot&&dayItemsKey()===key)savedSnapshot.photos={...data};
  persist();if(page==='today'&&dayItemsKey()===key)notify('AI 피팅 사진을 저장했어요.');
 }catch(e){
  if(e.code==='FIT_REVIEW'){
   if(page!=='today'||dayItemsKey()!==key)notify('나 → AI 코디 사진에서 확인하세요.');
   return;
  }
  fitErrors.set(key,e.name==='AbortError'?'사진 생성 시간이 초과됐어요. 다시 시도해 주세요.':e.message||'AI 피팅을 완료하지 못했어요.');}
 finally{clearTimeout(timer);progress.dispose();activeFits.delete(key);if(page==='me'||(page==='today'&&dayItemsKey()===key))render();}
}
function openRecord(source,id){
 const rec=(source==='saved'?state.saved:Object.values(state.history)).find(r=>r.id===id);if(!rec)return;prepareChange();selectedDay=rec.date;angle='front';savedSnapshot=rec;go('today');
}
function showError(message){const p=$('#form-error');if(p)p.textContent=message;else notify(message);}
function selectModel(next){
 profileAngle='front';
 const p=state.profile,previous=chosenModel(p);
 prepareChange();
 if(previous)previous.settings=appearanceOf(p);
 else state.sampleSettings=appearanceOf(p);
 const settings=next?(next.settings||next.originalSettings):(state.sampleSettings||{...defaultProfile,hair:hairChoices(p.gender)[0]});
 if(settings)Object.assign(p,appearanceOf(settings));
 if(!next&&!hairChoices(p.gender).includes(p.hair))p.hair=hairChoices(p.gender)[0];
 p.modelId=next?.id||'sample';p.modelRevision=next?.photoRevision;angle='front';
}
function removeModel(id){
 const model=state.models.find(m=>m.id===id);
 if(!model||model.id==='sample')return;
 const active=state.profile.modelId===id;
 if(active)selectModel(null);
 state.models=state.models.filter(m=>m.id!==id);
 registrationDraft(id)?.remove().catch(()=>{});
 if(active&&day().automatic)suggest();
 persist();closeDialog();render();notify(model.name+' 모델을 삭제했어요.');
}
function setProfile(field,value){
 const p=state.profile;
 if(field==='gender'&&p.gender!==value){
  prepareChange();state.hairByGender??={};state.hairByGender[p.gender]=p.hair;
  p.gender=value;if(defaultModel(p))p.hair=state.hairByGender[value]||hairChoices(value)[0];angle='front';filter='전체';search='';
  const first=!state.days[value==='여성'?'여성/'+selectedDay:selectedDay];day();repairIds();if(first||day().automatic||(!day().ids.length&&!day().archiveKey))suggest();
 }else if(field==='modelId'){
  const next=state.models.find(m=>m.id===value);
  if(value!=='sample'&&!next)return;
  selectModel(next);if(day().automatic)suggest();
 }else if(field==='thermal'){
  const offset=Number(value);
  if(Math.abs(offset)!==thermalOffset||offset===p.thermal)return;
  prepareChange();p.thermal=offset;
  if(day().automatic)suggest();
 }else{prepareChange();p[field]=value;if(day().automatic&&['height','weight','skin','hair','build'].includes(field))suggest();}
 const saved=persist();render();
 if(field==='thermal')document.querySelector('[data-field="thermal"][aria-pressed="true"]')?.focus({preventScroll:true});
 return saved;
}
function purchaseCandidate(id){
 const candidate=candidateById(id);
 if(!candidate)return;
 state.candidates=state.candidates.filter(i=>i.id!==id);
 state.userItems.unshift({...candidate,brand:candidate.brand||'내 옷'});
 persist();go('closet');notify('내 옷장으로 옮겼어요.');
}
function removeItem(){
 const id=detailId;prepareChange();state.hidden=[...new Set([...state.hidden,id])];state.userItems=state.userItems.filter(i=>i.id!==id);delete state.edits[id];repairIds();
 for(const [key,d] of Object.entries(state.days)){
  if(d.archiveKey||d.schedule)continue;
  const gender=key.startsWith('여성/')?'여성':'남성';
  const pool=allItems().filter(i=>(i.gender||'남성')===gender||i.gender==='공용');
  for(const cat of ['상의','하의','신발']){
   if(d.ids.some(id=>itemById(id)?.cat===cat))continue;
   const replacement=pool.find(i=>i.cat===cat);if(replacement)d.ids.push(replacement.id);
  }
 }
 if(day().automatic)suggest();
 persist();closeDialog();render();notify('옷장에서 삭제했어요.');
}
function wearItem(i,generate=false){
 if(i.gender&&i.gender!=='공용'&&i.gender!==state.profile.gender)setProfile('gender',i.gender);
  prepareChange();day().automatic=false;
  const retained=day().locks.filter(id=>dayItem(id,day())?.cat!==i.cat);
  const ids=[...day().ids.filter(x=>dayItem(x,day())?.cat!==i.cat),i.id];
  day().locks=[...retained,i.id];selectOutfit(ids);
  const custom=hasUploadedItem(worn());
  go('today');
  if(custom&&completeFit(views()))notify('저장된 코디 사진을 불러왔어요.');
  else if(generate)return runFit(i.id);
  else notify('선택한 옷을 고정했어요.');
}
const comparison=createComparison({state,review:key=>showGeneratedFit(key),items,candidateById,stockItems:()=>stockItems,worn,dialog,directionInfo,persist,isOpen:()=>modal==='compare'&&$('#drawer').open,notify});
async function act(b){
 const {action,value,id,cat,step,field,type}=b.dataset;
 if(action==='stage-review-resume')return showGeneratedFit(id);
 if(action.startsWith('stage-review-'))return decideStageReview(action.slice('stage-review-'.length),id);
 if(action==='review-open')return reviewUI.open(id);
 if(action.startsWith('review-')&&modal==='fit-review')return reviewUI.act(action);
 switch(action){
 case 'clear-chat':return submitBrief('');
 case 'shop-retry':{const chat=activeChat(),n=chat?.needs?.[Number(b.dataset.need)];if(n)return resolveShopping(chat,n,state.profile.gender);return;}
 case 'shop-pick':
 case 'shop-remove':{
  const chat=activeChat();if(!chat||!canUsePaidAI)return;
  const wardrobe=[...state.candidates,...state.userItems];
  if(action==='shop-pick'){
   const need=chat.needs?.[Number(b.dataset.need)],p=need?.products?.[Number(b.dataset.position)];
   toggleShoppingPick(chat,p,need?.cat,wardrobe);
  }else{
   chat.picks=shoppingPicks(chat,wardrobe).filter(p=>photoProductId(p.product.photo)!==value).map(({cat,product})=>({cat,product}));
  }
  persist();render();
  const next=action==='shop-pick'?document.querySelector('[data-action="shop-pick"][data-need="'+Number(b.dataset.need)+'"][data-position="'+Number(b.dataset.position)+'"]'):
   document.querySelector('.shop-chip, [data-action="shop-pick"][aria-pressed="true"]')||document.querySelector('[data-action="shop-pick"]');
  next?.focus({preventScroll:true});return;
 }

 case 'shop-toggle':browsingShop=browsingShop===activeChat()?null:activeChat();render();return;
 case 'shop-fit':{
  if(!canUsePaidAI)return;
  const chat=activeChat(),profile=usedProfile(),modelKey=photoKey([],profile);
  const picks=shoppingPicks(chat,[...state.candidates,...state.userItems]);
  const previous=new Set(appliedShopItems(day()).map(i=>i.id));
  const choice=shoppingTryOn(picks,worn().filter(i=>!previous.has(i.id)));
  if(choice)return comboFitting.open(choice.items,profile.gender,false,{
   picks,readPhoto:loadProductPhoto,isCurrent:()=>chat===activeChat()&&modelKey===photoKey([],usedProfile()),
   apply:key=>applyShoppingFit(key,chat,picks)
  });
  return;
 }
 case 'combo-shop-add':
 case 'shop-add':{
  const planner=action==='combo-shop-add';
  const need=planner?currentPlannerNeed:activeChat()?.needs?.[Number(b.dataset.need)];
  const p=need?.products?.[Number(b.dataset.position)];
  try{
   await addProduct(p,()=>[...state.candidates,...state.userItems],planner?refreshPlanner:render,async item=>{
    state.candidates.unshift(item);
    if(modal==='combos')$('#combo-candidate-field').innerHTML=candidatePicker($('#combo-candidate')?.value);
    if(await persist())notify('구매 후보에 저장했어요.');
    else notify('이 창에 추가했어요. 옷장 동기화 상태를 확인해 주세요.');
   });
  }
  catch{notify('상품 사진을 분석하거나 저장하지 못했어요. 다시 시도해 주세요.');}return;
 }
 case 'date':return setDate(value);
 case 'mood':return setMood(value);
 case 'open-day-plan':go('today');return planDialog();
 case 'sync-wardrobe':return wardrobeSync.run();
 case 'combos':return combosDialog();
 case 'candidate-combos':return combosDialog(detailId);
 case 'register-candidate':go('candidates');return addForm();
 case 'combo-mode':{
  if(b.getAttribute('aria-pressed')==='true')return;
  for(const mode of b.parentElement.querySelectorAll('button')){
   mode.setAttribute('aria-pressed',String(mode===b));
  }
  $('#combo-candidate-field').hidden=value!=='candidate';
  resetComboChoices();
  return updateCombos();
 }
 case 'select-wardrobe':{
  const selected=(fittingLooks[0]||[]).filter(i=>i.id!==comboBasis&&!pickedExamples.has(i.cat));
  manualSelection=new Map(selected.map(i=>[i.cat,i.id]));
  updateCombos();$('#combo-result [data-combo-slot]')?.focus({preventScroll:true});return;
 }
 case 'auto-combos':manualSelection=null;updateCombos();$('#combo-result [data-action="select-wardrobe"]')?.focus({preventScroll:true});return;
 case 'combo-choice':{
  if(!manualSelection)return;
  if(value)manualSelection.set(cat,value);else manualSelection.delete(cat);
  if(pickedExamples.get(cat)?.item.id!==value)pickedExamples.delete(cat);
  updateCombos();
  $('#combo-result [data-combo-slot="'+CSS.escape(cat)+'"]')?.focus({preventScroll:true});
  return;
 }
 case 'apply-combo':return applyCombo(Number(value));
 case 'combo-shop-retry':{
  if(!currentPlannerNeed||currentPlannerNeed.status==='loading')return;
  void searchPlanner(currentPlannerNeed,comboGender);return updateCombos();
 }
 case 'combo-shop-pick':{
  const need=currentPlannerNeed,product=need?.products?.[Number(b.dataset.position)];
  if(!product)return;
  const wardrobe=[...state.userItems,...state.candidates];
  const [pick]=shoppingPicks({picks:[{cat:need.cat,product}]},wardrobe);
  if(!pick||pick.cat!==need.cat)return;
  if(pickedExamples.get(need.cat)?.product.shop===product.shop)pickedExamples.delete(need.cat);
  else{
   if(!wardrobe.includes(pick.item))pick.item={...classifyGarment(pick.item),...pick.item,plannerProduct:product};
   pickedExamples.set(need.cat,pick);
  }
  return updateCombos();
 }
 case 'unpick-example':pickedExamples.delete(cat);return updateCombos();
 case 'try-combo':{
  const look=fittingLooks[Number(value)];
  if(pickedExamples.size)return comboFitting.openPlannerPreview(look,comboGender,[...pickedExamples.values()]);
  return comboFitting.open(look,comboGender,b.dataset.generate==='true');
 }
 case 'combo-edit':return combosDialog(comboBasis,true);
 case 'combo-fit-angle':return comboFitting.setAngle(value);
 case 'combo-fit-ai':return comboFitting.generate();
 case 'style-examples':exampleCategory=exampleCategory===value?'':value;return updateCombos();
 case 'register-owned':go('closet');return addForm();
 case 'day-plan':return planDialog();
 case 'clear-plan':closeDialog();return submitBrief('');
 case 'event':return submitBrief(brief()===value?'':value);
 case 'location':return locationDialog();
 case 'settings':return settingsDialog();
 case 'angle':angle=value;return render();
 case 'turn':{const live=fittingPreview(previewCombination?.key||dayItemsKey());const a=live?.front?orderedViews.filter(i=>live[i]):stageReviewKey()?orderedViews:availableAngles();if(a.length)angle=a[(a.indexOf(angle)+Number(value)+a.length)%a.length];return render();}
 case 'layer-view':innerPreview=!innerPreview;angle='front';return render();
 case 'filter':filter=value;return render();
 case 'toggle-optional':return toggleOptional(cat);
 case 'swap':return swap(cat,Number(step));
 case 'lock':{prepareChange();day().locks=day().locks.includes(id)?day().locks.filter(x=>x!==id):[...day().locks,id];persist();return render();}
 case 'apply-album':return applyAlbumLook(value);
 case 'preset':{const p=outfitOptions().find(p=>!p.design&&p.key===value);if(!p||!p.ids.every(id=>itemById(id)))return;prepareChange();day().automatic=false;selectOutfit(p.ids);return render();}
 case 'shuffle':if(activeChat())return submitBrief('같은 일정에 맞는 다른 조합을 추천해 줘');prepareChange();day().automatic=false;suggest(true);persist();return render();
 case 'favorite':return saveRecord(false);
 case 'wear-day':return saveRecord(true);
 case 'detail':return detail(id);
 case 'photo-index':return detail(detailId,Number(value));
 case 'gallery-prev':return detail(detailId,albumIndex-1);
 case 'gallery-next':return detail(detailId,albumIndex+1);
 case 'close':return closeDialog();
 case 'add':return addForm();
 case 'edit':return addForm(detailId);
 case 'compare':return comparison.start(detailId);
 case 'compare-mode':return comparison.mode(value);
 case 'fixed-choice':return comparison.select(b.dataset.slot,value);
 case 'compare-angle':return comparison.angle(value);
 case 'compare-fit':return comparison.fit();
 case 'compare-decision':return comparison.decision(value);
 case 'purchased':return purchaseCandidate(detailId);
 case 'ask-remove':if(candidateById(detailId))return dialog('remove','구매 후보 삭제','<p>'+esc(candidateById(detailId).name)+'을 후보에서 삭제할까요?</p>',footerClose()+mk('remove-candidate','후보 삭제 확인','삭제','btn primary'));return dialog('remove','옷 삭제','<p>'+esc(itemById(detailId)?.name)+'을 옷장에서 삭제할까요?</p>',footerClose()+mk('remove-item','삭제 확인','삭제','btn primary'));
 case 'remove-candidate':state.candidates=state.candidates.filter(i=>i.id!==detailId);repairIds();if(day().automatic)suggest();persist();closeDialog();render();return;
 case 'remove-item':return removeItem();
 case 'wear-item':{const i=itemById(detailId);if(!i)return;return wearItem(i);}
 case 'profile-set':return setProfile(field,value);
 case 'restore-model':{
  prepareChange();
  for(const key of ['height','weight','build','skin','modelId'])state.profile[key]=defaultProfile[key];state.profile.hair=hairChoices(state.profile.gender)[0];
  persist();render();return notify('기본 모델로 돌아왔어요.');
 }
 case 'profile-view':if(orderedViews.includes(b.dataset.value)){profileAngle=b.dataset.value;render();}return;
 case 'model-photo':return modelDialog();
 case 'ask-remove-model':{
  const model=state.models.find(m=>m.id===id);
  if(!model||id==='sample')return;
  return dialog('remove-model','모델 삭제','<p><strong>'+esc(model.name)+'</strong> 모델과 등록한 전신 사진을 삭제할까요?</p><p>기본 모델로 전환돼요. 코디 사진과 기록은 남아요.</p>',footerClose()+mk('remove-model','모델 삭제 확인','삭제','btn primary','data-id="'+esc(id)+'"'));
 }
 case 'remove-model':if(modal==='remove-model')return removeModel(id);return;
 case 'edit-model':return modelDialog(chosenModel(viewingProfile(usedProfile())));
 case 'model-directions':return modelDialog(state.models.find(m=>m.id===id)||chosenModel(viewingProfile(usedProfile())),true);
 case 'photo-dialog':return photoDialog();
 case 'ref-sheet':return referenceSheet(worn(),photoState());
 case 'select-fits':albumSelection=albumSelection?null:new Set();render();return document.querySelector('[data-action="select-fits"]')?.focus({preventScroll:true});
 case 'toggle-fit':{
  if(!albumSelection)return;
  if(albumSelection.has(id))albumSelection.delete(id);else albumSelection.add(id);
  render();return document.querySelector('[data-action="toggle-fit"][data-id="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
 }
 case 'ask-delete-fits':return confirmFitRemoval(id,value);
 case 'delete-fits':return removeSelectedFits(b);
 case 'view-fit':return showFitPhoto(id,value);
 case 'generate':return runFit();
 case 'upgrade-fit':return runFit(null,true);
 case 'drop-photo':draftPics=draftPics.filter(i=>i.id!==id);if(draftCover===id)draftCover=draftPics[0]?.id||'';return renderDraft();
 case 'cover-photo':draftCover=id;return renderDraft();
 case 'open-record':return openRecord(type,id);
 case 'remove-record':{if(type==='saved')state.saved=state.saved.filter(r=>r.id!==id);else for(const [k,r] of Object.entries(state.history))if(r.id===id)delete state.history[k];persist();return render();}
 }
}
const drawer=$('#drawer');
function previewGarment(button){
 const picker=button.closest('.fixed-picker'),img=picker.querySelector('.fixed-thumb img');
 if(img.dataset.previewId===button.dataset.value)return;
 const recommendation=pickedExamples.get(button.dataset.cat)?.item;
 const item=itemById(button.dataset.value)||(recommendation?.id===button.dataset.value?recommendation:null);
 const photo=isPlannerProduct(item)?item.plannerProduct.photo:'';
 const src=normalizeSrc(item?.img)||(photo?thumbnail(photo):'');
 if(photo)img.dataset.shopPhoto=photo;else delete img.dataset.shopPhoto;
 img.dataset.previewId=button.dataset.value;
 img.alt=src?item.name+' 사진':'';
 img.hidden=!src;
 if(src)img.src=src;else img.removeAttribute('src');
 const figure=picker.querySelector('.garment-preview');
 if(figure){
  figure.hidden=!item;
  figure.querySelector('figcaption').textContent=item?(src?item.name:'사진 없음'):'';
  picker.querySelector('.is-previewing')?.classList.remove('is-previewing');
  if(item)button.classList.add('is-previewing');
 }
}
function previewFixedOption(event){
 const button=event.target.closest('.fixed-list button');
 if(button)previewGarment(button);
}
drawer.addEventListener('pointerover',previewFixedOption);
drawer.addEventListener('focusin',previewFixedOption);
drawer.addEventListener('toggle',event=>{
 const picker=event.target;
 if(picker.matches?.('.fixed-picker[open]')){
  let selected=picker.querySelector('[aria-pressed="true"]');
  if(picker.matches('.garment-picker')&&!selected?.dataset.value)selected=picker.querySelector('.garment-group button');
  if(selected)previewGarment(selected);
 }
},true);
drawer.addEventListener('keydown',event=>{
 const picker=event.target.closest('.fixed-picker[open]');if(!picker)return;
 if(event.key==='Escape'){
  event.preventDefault();event.stopPropagation();picker.open=false;picker.querySelector('summary').focus();return;
 }
 const keys=['ArrowDown','ArrowUp','Home','End'];
 if(!keys.includes(event.key))return;
 const options=[...picker.querySelectorAll('button:not(:disabled)')];
 if(!options.length)return;
 event.preventDefault();const index=options.indexOf(event.target);
 const next=event.key==='Home'?0:event.key==='End'?options.length-1:event.key==='ArrowDown'?(index+1)%options.length:(index<=0?options.length-1:index-1);
 options[next].focus();
});
document.addEventListener('click',e=>{
 const openPicker=drawer.querySelector('.garment-picker[open]');
 if(openPicker&&!openPicker.contains(e.target))openPicker.open=false;
 const btn=e.target.closest('button');if(!btn)return;
 if(btn.dataset.nav){savedSnapshot=null;return go(btn.dataset.nav);}
 if(btn.dataset.action)Promise.resolve(act(btn)).catch(e=>showError(e.message));
});
$('#drawer').addEventListener('close',()=>{if(drawer.open)return;if(modal==='combo-fitting')comboFitting.leavePreview();if(modal==='model'){finishModel?.dispose?.();finishModel=null;}modal=null;fileBusy=false;if(focusReturn?.isConnected)focusReturn.focus({preventScroll:true});else document.querySelector('nav [aria-current=page]')?.focus({preventScroll:true});});
$('#drawer').addEventListener('click',e=>{if(e.target!==$('#drawer'))return;const box=e.target.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)closeDialog();});
document.addEventListener('keydown',e=>{if(modal==='detail'&&['ArrowLeft','ArrowRight'].includes(e.key)&&e.target.type!=='range'){e.preventDefault();detail(detailId,albumIndex+(e.key==='ArrowLeft'?-1:1));}});
document.addEventListener('input',e=>{const el=e.target;if(el.id==='brief')briefDrafts.set(draftKey(),el.value);if(el.form?.id==='item-form'&&el.name==='name'&&!detailId&&!el.form.dataset.categoryChosen&&!draftAnalysis.get(el.form)?.traits){
  const hint=suggestedSlot(el.value);if(hint){el.form.elements.cat.value=hint;syncHoodField(el.form);}
 }
 if(el.id==='search'){search=el.value;$('#closet-grid').innerHTML=gridContents();}if(el.dataset.slider)el.parentElement.querySelector('output').textContent=el.value+(el.dataset.unit||'');
 if(el.dataset.slider==='profile'&&['height','weight'].includes(el.dataset.field))paintModel($('.profile-stage .body-display'),previewProfile({...state.profile,[el.dataset.field]:Number(el.value)}));});
document.addEventListener('change',async e=>{
 const el=e.target;try{
 if(el.name==='appearance'){state.appearance=el.value;persist();return;}
 if(el.matches('[data-fit-speed]')){
  state.fastFit=el.checked;
  document.querySelectorAll('[data-fit-speed]').forEach(input=>{input.checked=state.fastFit;});
  persist();return;
 }
 if(el.id==='combo-candidate'){resetComboChoices();return updateCombos();}
 if(el.matches('[data-plan-activity]')){
  const input=el.form.elements[el.name+'Text'],show=el.value===otherActivity;
  input.closest('label').hidden=!show;input.disabled=!show;input.required=show;
  if(show)input.focus();
  return;
 }
 if(el.dataset.compareSlot)return comparison.select(el.dataset.compareSlot,el.value);
 if(el.form?.id==='item-form'&&el.name==='color')el.form.dataset.colorChosen='1';
 if(el.form?.id==='item-form'&&el.name==='cat'){el.form.dataset.categoryChosen='1';syncHoodField(el.form);}
 if(el.id==='date-picker')return setDate(el.value);
 if(el.dataset.profileSelect)return setProfile(el.dataset.profileSelect,el.value);
 if(el.id==='model-select')return setProfile('modelId',el.value);
 if(el.dataset.slider==='profile')return setProfile(el.dataset.field,Number(el.value));
 if(el.dataset.slider==='item'){state.edits[detailId]={...state.edits[detailId],[el.dataset.field]:Number(el.value)};persist();render();return;}
 if(el.dataset.photoRole){
  const photo=draftPics.find(p=>p.id===el.dataset.photoRole);if(!photo)return;
  if(['정면','옆면','뒷면'].includes(el.value)){
   for(const other of draftPics)if(other!==photo&&other.role===el.value)other.role='디테일';
  }
  photo.role=el.value;renderDraft();return;
 }
 if(el.id==='item-files'){
  const files=[...el.files];el.value='';if(files.length+draftPics.length>8)throw Error('아이템마다 사진을 최대 8장 등록할 수 있어요.');const form=$('#item-form');fileBusy=true;
  try{const start=draftPics.length, group=[];for(const [j,file] of files.entries())group.push({id:crypto.randomUUID(),src:await imageUpload(file),role:start+j===0?'정면':'디테일'});if(form?.isConnected){draftPics.push(...group);draftCover=draftCover||draftPics[0]?.id;renderDraft();$('#form-error').textContent='';}}finally{fileBusy=false;}return;
 }
 if(el.dataset.importAngle&&el.files.length){
  const key=dayItemsKey(),a=el.dataset.importAngle,src=await imageUpload(el.files[0]);
  const withUpload=previous=>({...previous,at:Date.now(),[a]:src,origins:{...previous?.origins,[a]:'upload'}});
  state.photos[key]={...withUpload(state.photos[key]),at:Date.now()};
  for(const r of [...state.saved,...Object.values(state.history)])if(photoKey(r.items,r.profile)===key)r.photos=withUpload(r.photos);
  if(savedSnapshot&&key===dayItemsKey())savedSnapshot.photos=withUpload(savedSnapshot.photos);
  persist();angle=a;closeDialog();render();notify(viewNames[a]+'모습을 등록했어요.');
 }
 }catch(err){showError(err.message);}
});
document.addEventListener('submit',async e=>{
 const f=e.target;e.preventDefault();const data=new FormData(f);const val=k=>String(data.get(k)||'').trim();
 try{
 if(f.id==='plan-form'){
  const plan=makePlan(val('first'),val('firstTime'),val('second'),val('secondTime'),val('firstText'),val('secondText'));
  const label=planLabel(plan),previous=corePieces(worn()),changed=label!==brief();
  prepareChange();delete day().schedule;day().plan=plan;day().comment=label;day().automatic=true;
  if(changed)day().previousCore=previous;
  suggest();persist();closeDialog();render();notify('두 일정에 맞는 한 벌을 골랐어요.');return;
 }
 if(f.id==='brief-form'){
  if(briefBusy){
   const key=draftKey();
   // A stopped request keeps its draft available for editing or resending.
   prepareChange();schedulePrompt.finish(key,'응답 받기를 멈췄어요','stopped');render();return;
  }
  const message=$('#brief').value.trim();if(message)return submitBrief(message);
  return;
 }
 if(f.id==='model-form'){
  if(f.dataset.saving)return;
  const name=val('name');if(!name)throw Error('모델 이름을 입력해 주세요.');
  f.dataset.saving='1';
  try{
   const editor=finishModel,m=await editor(name);
   if(!m||!f.isConnected||!drawer.open||modal!=='model')return;
   const i=state.models.findIndex(old=>old.id===m.id);
   if(i<0)state.models.push(m);else state.models[i]=m;
   if(!await setProfile('modelId',m.id))throw Error('기기 저장 공간을 확인한 뒤 다시 저장해 주세요. 생성 결과는 이 창에 남아 있어요.');
   await editor.committed?.(m);
   if(!f.isConnected||!drawer.open||modal!=='model')return;
   closeDialog();return notify(name+' 모델을 선택했어요.');
  }finally{delete f.dataset.saving;}
 }
 if(f.id==='loc-form'){prepareChange();const city=val('city');state.autoLocation=city==='auto';if(!state.autoLocation)state.location=city;
  if(data.has('manual')){const label=val('label'),glyph={'맑음':'sun','흐림':'cloud','비':'rain','눈':'snow','구름 조금':'partly'}[label];day().manualWeather={label,icon:glyph,feel:Number(val('feel')),humidity:Number(val('humidity')),example:false};}
  else delete day().manualWeather;
  if(day().manualWeather&&day().automatic)suggest();persist();closeDialog();weather.place=state.location;void refreshWeather(state.location,state.autoLocation,weatherChanged);render();return;
 }
 if(f.id==='item-form'){
  const candidate=f.dataset.candidate==='1';
  if(fileBusy)throw Error('사진을 처리하고 있어요.');if(!draftPics.length)throw Error('상품 사진을 한 장 이상 선택해 주세요.');if(!candidate&&!val('name'))throw Error('옷 이름을 입력해 주세요.');if(val('shop')&&!/^https?:\/\//i.test(val('shop')))throw Error('구매처 링크는 https:// 또는 http://로 시작해야 해요.');
  const analysis=analyzeDraft(f);
  if(analysis&&!analysis.traits&&!(f.dataset.categoryChosen&&f.dataset.colorChosen)){
   if(f.dataset.saving)return;f.dataset.saving='1';
   try{await analysis.promise;}finally{delete f.dataset.saving;}
   if(!f.isConnected||!drawer.open||analysis!==draftAnalysis.get(f))return;
  }
  data.set('cat',f.elements.cat.value);data.set('color',f.elements.color.value);
  const colors=colorSwatches;
  const i={id:detailId||'u'+crypto.randomUUID(),gender:val('gender')||(candidate?'공용':state.profile.gender),name:val('name')||('후보 '+val('cat')),cat:val('cat'),brand:val('brand')||(candidate?'':'내 옷'),pattern:'무지',color:val('color'),swatch:colors[val('color')],shop:val('shop'),coverId:draftCover,img:(draftPics.find(p=>p.id===draftCover)||draftPics[0]).src,photos:draftPics.slice()};
  const previous=candidate?candidateById(i.id):itemById(i.id);i.slotReviewed=true;
  if(!previous&&!f.dataset.categoryChosen&&!analysis?.traits)i.cat=suggestedSlot(i.name)||i.cat;
  if(previous?.cat===i.cat&&previous.name===i.name&&previous.kind)i.kind=previous.kind;
  if(['아우터','상의'].includes(i.cat)&&['yes','no'].includes(val('hooded')))i.hooded=val('hooded')==='yes';
  const sameReferences=previous&&previous.cat===i.cat&&hoodState(previous)===hoodState(i)&&previous.color===i.color&&previous.coverId===i.coverId&&previous.photos?.length===i.photos.length&&i.photos.every((p,n)=>p.src===previous.photos[n].src&&p.role===previous.photos[n].role);
  i.revision=sameReferences?previous.revision:crypto.randomUUID();
  const changed=!previous||['cat','name','color','img'].some(k=>previous[k]!==i[k]);
  Object.assign(i,changed?classifyGarment(i):{style:previous.style,warmth:previous.warmth,formality:previous.formality});
  if(analysis?.traits){
   const {style,warmth,formality}=analysis.traits;Object.assign(i,{style,warmth,formality,gptTraits:true});
  }else if(canUsePaidAI&&personalStudio&&!localStudio&&(changed||!previous?.gptTraits)){
   void classifyPhoto(i).then(traits=>{
    const saved=(candidate?state.candidates:state.userItems).find(row=>row.id===i.id);
    if(!saved||saved.revision!==i.revision||saved.name!==i.name||saved.color!==i.color||saved.img!==i.img)return;
    Object.assign(saved,traits,{gptTraits:true});persist();render();
   }).catch(()=>notify('GPT 옷 분석을 마치지 못해 기본 보온 값을 표시해요.'));
  }else if(previous?.gptTraits&&!changed)i.gptTraits=true;
  if(candidate){
   const n=state.candidates.findIndex(row=>row.id===i.id);
   if(n<0)state.candidates.unshift(i);else state.candidates[n]=i;
   persist();filter='전체';search='';go('candidates');notify('구매 후보에 저장했어요.');return;
  }
  const n=state.userItems.findIndex(x=>x.id===i.id);if(n<0)state.userItems.unshift(i);else state.userItems[n]=i;delete state.edits[i.id];persist();filter='전체';search='';
  if(canUsePaidAI&&!previous&&e.submitter?.name!=='save-only'){await wearItem(i,true);}
  else{closeDialog();go('closet');notify('옷장에 저장했어요.');}

  return;
 }
 }catch(err){showError(err.message);}
});
window.addEventListener('popstate',()=>{if(modal)closeDialog();page=pageFromLocation();render();});
function migrateGarmentSlots(){
 const corrected=new Set();
 for(const item of state.userItems){
  const slot=suggestedSlot(item.name,{legacy:true});
  if(item.slotReviewed||item.cat!=='상의'||!slot)continue;
  item.cat=slot;item.slotReviewed=true;Object.assign(item,classifyGarment(item));corrected.add(item.id);
 }
 if(!corrected.size)return;
 for(const [key,d] of Object.entries(state.days)){
  if(d.archiveKey)continue;
  const selected=(d.ids||[]).filter(id=>corrected.has(id));if(!selected.length)continue;
  const parts=d.ids.map(itemById).filter(Boolean);
  d.ids=onePerSlot(parts,[...(d.locks||[]),...selected]).map(i=>i.id);
  d.locks=(d.locks||[]).filter(id=>d.ids.includes(id));
  if(!d.ids.some(id=>itemById(id)?.cat==='상의')){
   const rank=p=>p.ids.filter(id=>d.ids.includes(id)).length;
   const tops=looksFor(key.startsWith('여성/')?'여성':'남성').sort((a,b)=>rank(b)-rank(a)).flatMap(p=>p.ids);
   const top=tops.find(id=>itemById(id)?.cat==='상의');if(top)d.ids.push(top);
  }
  d.ids.sort((a,b)=>categories.indexOf(itemById(a)?.cat)-categories.indexOf(itemById(b)?.cat));
  d.reason='';
 }
 persist();
}
async function init(){
 const [rows]=await Promise.all([fetch('/room/closet/catalog.json').then(r=>{if(!r.ok)throw Error('옷장을 불러오지 못했어요.');return r.json();}),load()]);
 catalog=rows.map(i=>{const dir='/room/closet/';return {...i,img:dir+i.img,coverId:i.id+'-front',photos:[{id:i.id+'-front',role:'정면',src:dir+i.img},{id:i.id+'-detail',role:i.detailRole||'디테일',src:dir+i.detail}]};});
 stockItems=new Map(catalog.map(i=>[i.id,i]));
 setPortraitCatalog(stockItems);
 state.appearance??=document.documentElement.dataset.theme||'dark';
 applyTheme();
 await loadFitLibrary(state);
 migrateGarmentSlots();
 for(const i of state.userItems){i.photos=i.photos?.length?i.photos:[{id:i.id+'-front',src:i.img,role:'정면'}];}
 weather.place=state.location;startWeather(today);getDay(today);repairIds();if(day().automatic||(!day().schedule&&!day().ids.length&&!day().archiveKey))suggest();render();
 if(wardrobeAccount){
  const refresh=()=>{if(!document.hidden&&!['item','detail','model','fit-review'].includes(modal))void wardrobeSync.run()};
  window.addEventListener('online',refresh);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,60000);
  void wardrobeSync.run();
 }
 void refreshWeather(state.location,state.autoLocation,weatherChanged);

}
init().catch(e=>{$('#main').innerHTML='<p class="empty">'+esc(e.message)+' <button onclick="location.reload()">다시 열기</button></p>';});
