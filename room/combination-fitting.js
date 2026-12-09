import {createImageProgress} from './image-progress.js';
import {loadProductPhoto} from './schedule-chat.js';
import {isPlannerProduct,thumbnail} from './musinsa.js';
import {generationTimeout,generationCost,personalStudio} from './generation.js';
import {personalReference,portraitImage} from './portrait.js';
import {escapeHTML as esc, hairChoices, normalizeSrc, viewNames} from './common.js';
import {getViews, photoKey, stockModel, personalModel, fittedStudio} from './fitting.js';
import {completeFit,ensureFit,needsGarmentFit,pendingReview,previewFit} from './fit-library.js';

export function createCombinationFitting({state, dialog, showResult, showPreview, refreshPreview, finishPreview, isOpen, persist, addedGarment, localStudio=()=>null, directionInfo=()=>({})}) {
  let session;
  const generating = new Map();
  const pendingPreviews = new Map();
  const angles = Object.keys(viewNames);

  function profileFor(gender) {
    const profile = {...state.profile};
    if (!personalModel(profile) && profile.gender !== gender) {
      profile.gender = gender;
      profile.hair = state.hairByGender?.[gender] || hairChoices(gender)[0];
    }
    return profile;
  }

  function wornPhotos(items, profile) {
    const archive = state.photos[photoKey(items, profile)] || {};
    if(personalModel(profile))return Object.fromEntries(angles.map(a=>[a,normalizeSrc(archive[a])]));
    const views = getViews(items, {...state, profile});
    const defaultHair = hairChoices(profile.gender)[0];
    const stockBody = stockModel({...profile, hair:defaultHair}) && items.every(item => !Number(item.revision));
    return Object.fromEntries(angles.map(angle => {
      const preset = views[angle];
      const matchingHair = profile.hair === defaultHair || preset.startsWith('/room/hair/');
      return [angle, normalizeSrc(archive[angle]) || (stockBody && matchingHair ? preset : '')];
    }));
  }

  function actionFor(items, gender, previewOnly=false) {
    const profile = profileFor(gender);
    if(previewOnly){
      const key=photoKey(items,profile);
      const requiresCredits=!personalStudio&&!pendingPreviews.has(key)&&!pendingReview(key)&&!completeFit(state.photos[key])&&items.some(addedGarment);
      return {label:requiresCredits?'AI 피팅 미리보기 · '+generationCost:'AI 피팅 미리보기'};
    }
    if (generating.has(photoKey(items, profile))) return {label:'생성 중인 착장 보기'};
    if(pendingReview(photoKey(items,profile)))return {label:'피팅 사진 확인'};
    const photos=wornPhotos(items, profile);
    if (Object.values(photos).some(Boolean)) return {label:'착장 사진 보기'};
    if (needsGarmentFit(items,photos,addedGarment)) return {label:'AI 피팅 만들기 · '+generationCost, generate:true};
    return {label:localStudio(items,profile)?'착장 미리보기':'조합 보기'};
  }

  function open(items, gender, allowGeneration, recommendation=null) {
    if (!items?.length) return;
    const profile = profileFor(gender);

    const photos = wornPhotos(items, profile);
    const angle = angles.find(a => photos[a]);
    session = {items, profile, angle:angle || 'front', key:photoKey(items, profile), error:'', recommendation};
    if (!generating.has(session.key) && (pendingReview(session.key) || (recommendation && completeFit(state.photos[session.key])))) {
      return showResult(session.key, recommendation);
    }
    if (allowGeneration && needsGarmentFit(items,photos,addedGarment) && !generating.has(session.key)) return generate();
    draw();
  }
  async function withProductPhotos(items,picked,readPhoto=loadProductPhoto){
    return Promise.all(items.map(async item=>{
      const product=picked.get(item.id);
      if(!product||normalizeSrc(item.img))return item;
      const img=await readPhoto(product);
      return {...item,img,photos:[{role:'정면',src:img}]};
    }));
  }

  function drawPlannerPreview(){
    const {views,items,profile,progress,error,issues,angle}=session;
    const names=items.map(item=>item.name).join(' · ');
    const available=angles.filter(a=>views[a]);
    const note=issues.find(issue=>!issue.angle||issue.angle===angle)?.message;
    const image=views[angle]?'<figure class="combo-fit-stage"><img class="combo-fit-photo" src="'+esc(views[angle])+'" alt="'+esc(names+' '+viewNames[angle]+'모습')+'"><figcaption>'+esc(directionInfo(profile,angle,{originalPhoto:true}).note||viewNames[angle]+'모습')+'</figcaption></figure>':'';
    const tabs=available.length>1?'<div class="gallery-tabs">'+available.map(a=>'<button type="button" class="chip" data-action="combo-fit-angle" data-value="'+a+'" aria-pressed="'+(angle===a)+'">'+viewNames[a]+'</button>').join('')+'</div>':'';
    const retry=error&&items.some(addedGarment)?'<button type="button" class="btn" data-action="combo-fit-ai">다시 시도</button>':'';
    const errorText=error?'<p role="alert" class="error">'+esc(error)+'</p>':'';
    dialog('combo-fitting','추천 상품 피팅 미리보기',image+tabs+(progress?.markup||'')+errorText+retry+
      (note?'<p class="muted">'+esc(note)+'</p>':'')+'<p class="combo-fit-names">'+esc(names)+'</p><p class="muted">미리보기는 옷장과 오늘의 착장에 저장되지 않아요.</p>',
      '<button type="button" class="btn" data-action="combo-edit">조합으로 돌아가기</button><button type="button" class="btn primary" data-action="close">닫기</button>');
  }

  async function openPlannerPreview(items,gender,picks){
    if(!items?.length||!picks.length)return;
    const profile=profileFor(gender),key=photoKey(items,profile);
    const running=pendingPreviews.get(key);
    if(running){session=running;drawPlannerPreview();return;}
    const draft=pendingReview(key),previous=draft?.record||state.photos[key];
    const opened={previewOnly:true,items,profile,angle:'front',key,picks,views:{},issues:[]};
    session=opened;
    if(completeFit(previous)){
      for(const a of angles)opened.views[a]=normalizeSrc(previous[a]);
      opened.issues=draft?.issues||[];
      drawPlannerPreview();return;
    }
    if(!items.some(addedGarment)){
      opened.error='이 계정에서는 AI 피팅을 생성할 수 없어요.';
      drawPlannerPreview();return;
    }
    const progress=createImageProgress();
    opened.progress=progress;pendingPreviews.set(key,opened);
    const refresh=()=>{if(session===opened&&isOpen())drawPlannerPreview();};
    drawPlannerPreview();
    try{
      const wearer={...state,profile,models:[...(state.models||[])]};
      const products=new Map(picks.map(pick=>[pick.item.id,pick.product]));
      const garments=await withProductPhotos(items,products);
      const result=await progress.run(()=>previewFit({items:garments,state:wearer,focusIds:[...products.keys()],
        signal:AbortSignal.timeout(generationTimeout),onPhase:progress.report,
        onView(angle,src){opened.views[angle]=src;refresh();}}));
      opened.issues=result.issues;
      for(const a of angles)opened.views[a]=result.record[a];
    }catch(error){
      opened.error=error.name==='TimeoutError'?'생성 시간이 초과됐어요. 다시 시도해 주세요.':error.message;
    }finally{
      progress.dispose();opened.progress=null;pendingPreviews.delete(key);refresh();
    }
  }
  function leavePreview(){if(session?.previewOnly)session=null;}
  function recommendedOutfit(items,profile,choice) {
    const picked=new Map(choice.picks.map(p=>[p.item.id,p.product]));
    const model=state.models?.find(m=>m.id===profile.modelId)?.name||'기본 모델';
    return '<section class="shop-fit-summary"><h3>'+esc(model)+'에 입어볼 조합</h3><ul>'+[...items.filter(i=>picked.has(i.id)),...items.filter(i=>!picked.has(i.id))].map(i=>{
      const chosen=picked.get(i.id);
      const src=normalizeSrc(i.img)||(chosen?thumbnail(chosen.photo):'');
      const image=src?'<img src="'+esc(src)+'" alt=""'+(chosen?' referrerpolicy="no-referrer" data-shop-photo="'+esc(chosen.photo)+'"':'')+'>':'';
      return '<li>'+image+'<span><small>'+esc(i.cat)+(chosen?' · 선택한 상품':'')+'</small><strong>'+esc(i.name)+'</strong></span></li>';
    }).join('')+'</ul></section>';
  }

  function draw() {
    const {items, profile, key, error, recommendation} = session;
    const saved = wornPhotos(items, profile);
    const studio=localStudio(items,profile);
    const available = angles.filter(a => saved[a]||(studio&&(!personalModel(profile)||personalReference(profile,a,state))));
    const angle = available.includes(session.angle) ? session.angle : available[0];
    const names = items.map(i => i.name).join(' · ');
    const busy = generating.has(key);
    const fitted = angle&&state.photos[key]?.[angle]===saved[angle]&&Boolean(saved[angle]);
    const generated = fitted&&state.photos[key]?.aiFit;
    const fit=fitted?fittedStudio(items,profile,state,saved[angle],angle):saved[angle]?null:studio;
    const direction=angle?directionInfo(profile,angle,fit):{};
    const caption = direction.note||(generated?'AI로 만든 ':'')+viewNames[angle]+'모습';
    const photo = angle&&!busy ? direction.gate||'<figure class="combo-fit-stage">'+portraitImage(saved[angle]||'',profile,angle,state,{studio:fit,ids:items.map(i=>i.id),cls:'combo-fit-photo',alt:names+' 착장 '+caption})+'<figcaption>'+esc(caption)+'</figcaption></figure>' : '';
    const tabs = !busy && available.length > 1 ? '<div class="gallery-tabs">'+available.map(a =>
      '<button type="button" class="chip" data-action="combo-fit-angle" data-value="'+a+'" aria-pressed="'+(angle===a)+'">'+viewNames[a]+'</button>').join('')+'</div>' : '';
    const progress = generating.get(key)?.markup || '';
    const needsFit=needsGarmentFit(items,saved,i=>addedGarment(i)||recommendation?.picks.some(p=>p.item.id===i.id));
    const generateButton = !busy&&needsFit ? '<button type="button" class="btn primary" data-action="combo-fit-ai">'+(error?'다시 생성하기':'AI 피팅 만들기')+' · '+generationCost+'</button>' : '';
    const products=!angle&&!busy&&!needsFit?'<div class="combo-look">'+items.map(i=>'<img width="72" height="72" src="'+esc(normalizeSrc(i.img))+'" alt="'+esc(i.name)+'">').join('')+'</div>':'';
    const summary=recommendation&&!busy&&!photo?recommendedOutfit(items,profile,recommendation):'';

    dialog('combo-fitting', recommendation?'추천 상품 입어보기':'조합 입어보기', summary+photo+tabs+progress+
      (error?'<p role="alert" class="error">'+esc(error)+'</p>':'')+
      products+(summary?'':'<p class="combo-fit-names">'+esc(names)+'</p>')+(!personalStudio&&!busy&&needsFit&&items.some(i=>addedGarment(i)&&['상의','아우터'].includes(i.cat))?'<p>무늬 검사에도 크레딧 사용</p>':'')+generateButton,
      recommendation?'<button type="button" class="btn" data-action="close">추천 목록으로</button>':'<button type="button" class="btn" data-action="combo-edit">조합 다시 고르기</button><button type="button" class="btn primary" data-action="close">닫기</button>');
  }

  function setAngle(angle) {
    if (!session || !angles.includes(angle)) return;
    session.angle = angle;
    if(session.previewOnly)return drawPlannerPreview();
    draw();
  }

  async function generate() {
    if(session?.previewOnly)return openPlannerPreview(session.items,session.profile.gender,session.picks);
    if (!session || generating.has(session.key)) return;
    const opened=session;
    const {items, profile, key, recommendation} = opened;
    const existing = wornPhotos(items, profile);
    if (!needsGarmentFit(items,existing,i=>addedGarment(i)||recommendation?.picks.some(p=>p.item.id===i.id))) return draw();
    const progress=createImageProgress();
    let onMain=false;
    const showReadyView=()=>{
      if(onMain){refreshPreview(opened);return;}
      if(isOpen()&&session===opened&&(!recommendation||recommendation.isCurrent())){
        onMain=true;showPreview(opened);
      }
    };
    generating.set(key,progress);
    session.error = '';
    draw();
    try {
      const wearer={...state,profile,models:[...(state.models||[])]};
      const picked=new Map(items.filter(isPlannerProduct).map(i=>[i.id,i.plannerProduct]));
      for(const pick of recommendation?.picks||[])picked.set(pick.item.id,pick.product);
      if(picked.size)opened.items=await withProductPhotos(items,picked,recommendation?.readPhoto);
      await progress.run(()=>ensureFit({items:opened.items,onPhase:progress.report,onView:showReadyView,state:wearer,focusIds:picked.size?[...picked.keys()]:undefined,existing,signal:AbortSignal.timeout(generationTimeout)}));
      persist();
    } catch (error) {
      if(error.code!=='FIT_REVIEW') opened.error = error.name === 'TimeoutError' ? '생성 시간이 초과됐어요. 다시 시도해 주세요.' : error.message;
    } finally {
      progress.dispose();
      generating.delete(key);
    }
    if(onMain){if(!finishPreview(opened))return;}
    else if(!isOpen()||session!==opened)return;
    if(!opened.error&&(!recommendation||recommendation.isCurrent()))return showResult(key,recommendation);
    draw();
  }
  return {actionFor, open, openPlannerPreview, leavePreview, setAngle, generate};
}
