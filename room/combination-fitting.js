import {createImageProgress} from './image-progress.js';
import {loadProductPhoto} from './schedule-chat.js';
import {isPlannerProduct,thumbnail} from './musinsa.js';
import {generationTimeout,generationCost,personalStudio} from './generation.js';
import {personalReference,portraitImage} from './portrait.js';
import {escapeHTML as esc, hairChoices, normalizeSrc, viewNames} from './common.js';
import {getViews, photoKey, stockModel, personalModel, fittedStudio} from './fitting.js';
import {completeFit,ensureFit,needsGarmentFit,pendingReview} from './fit-library.js';

export function createCombinationFitting({state, dialog, showResult, showPreview, refreshPreview, finishPreview, isOpen, persist, addedGarment, localStudio=()=>null, directionInfo=()=>({})}) {
  let session;
  const generating = new Map();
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

  function actionFor(items, gender) {
    const profile = profileFor(gender);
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
    draw();
  }

  async function generate() {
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
      if(picked.size){
        opened.items=await Promise.all(items.map(async item=>{
          const product=picked.get(item.id);
          if(!product||normalizeSrc(item.img))return item;
          const img=await (recommendation?.readPhoto||loadProductPhoto)(product);
          return {...item,img,photos:[{role:'정면',src:img}]};
        }));
      }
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
  return {actionFor, open, setAngle, generate};
}
