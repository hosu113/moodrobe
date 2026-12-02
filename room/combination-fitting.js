import {personalReference,portraitImage} from './portrait.js';
import {escapeHTML as esc, hairChoices, normalizeSrc, viewNames} from './common.js';
import {getViews, photoKey, stockModel, personalModel} from './fitting.js';
import {ensureFit,needsGarmentFit} from './fit-library.js';

export function createCombinationFitting({state, dialog, isOpen, persist, addedGarment, localStudio=()=>null}) {
  let session;
  const generating = new Set();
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
    const photos=wornPhotos(items, profile);
    if (Object.values(photos).some(Boolean)) return {label:'착장 사진 보기'};
    if (needsGarmentFit(items,photos,addedGarment)) return {label:'AI로 모델에 입혀보기 · 크레딧 사용', generate:true};
    return {label:localStudio(items,profile)?'착장 미리보기':'조합 보기'};
  }

  function open(items, gender, allowGeneration) {
    if (!items?.length) return;
    const profile = profileFor(gender);
    const photos = wornPhotos(items, profile);
    const angle = angles.find(a => photos[a]);
    session = {items, profile, angle:angle || 'front', key:photoKey(items, profile), error:''};
    if (allowGeneration && needsGarmentFit(items,photos,addedGarment) && !generating.has(session.key)) return generate();
    draw();
  }

  function draw() {
    const {items, profile, key, error} = session;
    const saved = wornPhotos(items, profile);
    const studio=localStudio(items,profile);
    const available = angles.filter(a => saved[a]||(studio&&(!personalModel(profile)||personalReference(profile,a,state))));
    const angle = available.includes(session.angle) ? session.angle : available[0];
    const names = items.map(i => i.name).join(' · ');
    const busy = generating.has(key);
    const fitted = angle&&state.photos[key]?.[angle]===saved[angle]&&Boolean(saved[angle]);
    const generated = fitted&&state.photos[key]?.aiFit;
    const caption = (generated?'AI로 만든 ':'')+viewNames[angle]+'모습';
    const photo = angle&&!busy ? '<figure class="combo-fit-stage">'+portraitImage(saved[angle]||'',profile,angle,state,{studio:fitted?{fittedView:true,items}:saved[angle]?null:studio,ids:items.map(i=>i.id),cls:'combo-fit-photo',alt:names+' 착장 '+caption})+'<figcaption>'+caption+'</figcaption></figure>' : '';
    const tabs = available.length > 1 ? '<div class="gallery-tabs">'+available.map(a =>
      '<button type="button" class="chip" data-action="combo-fit-angle" data-value="'+a+'" aria-pressed="'+(angle===a)+'">'+viewNames[a]+'</button>').join('')+'</div>' : '';
    const progress = busy ? '<div class="combo-fit-status" role="status"><span class="combo-fit-spinner" aria-hidden="true"></span><strong>모델이 이 조합을 입은 사진을 만들고 있어요.</strong><p>완성된 앞·옆·뒤 사진은 이 브라우저에 저장돼요.</p></div>' : '';
    const needsFit=needsGarmentFit(items,saved,addedGarment);
    const generateButton = !busy&&needsFit ? '<button type="button" class="btn primary" data-action="combo-fit-ai">'+(error?'다시 생성하기':'AI로 모델에 입혀보기')+' · 크레딧 사용</button>' : '';
    const products=!angle&&!busy&&!needsFit?'<div class="combo-look">'+items.map(i=>'<img width="72" height="72" src="'+esc(normalizeSrc(i.img))+'" alt="'+esc(i.name)+'">').join('')+'</div>':'';
    dialog('combo-fitting', '조합 입어보기', photo+tabs+progress+
      (error?'<p role="alert" class="error">'+esc(error)+'</p>':'')+
      products+'<p class="combo-fit-names">'+esc(names)+'</p>'+generateButton,
      '<button type="button" class="btn" data-action="combo-edit">조합 다시 고르기</button><button type="button" class="btn primary" data-action="close">닫기</button>');
  }

  function setAngle(angle) {
    if (!session || !angles.includes(angle)) return;
    session.angle = angle;
    draw();
  }

  async function generate() {
    if (!session || generating.has(session.key)) return;
    const {items, profile, key} = session;
    const existing = wornPhotos(items, profile);
    if (!needsGarmentFit(items,existing,addedGarment)) return draw();
    generating.add(key);
    session.error = '';
    draw();
    try {
      await ensureFit({items, state:{...state, profile}, existing, signal:AbortSignal.timeout(240000)});
      persist();
    } catch (error) {
      if (session?.key === key) session.error = error.name === 'TimeoutError' ? '생성 시간이 초과됐어요. 다시 시도해 주세요.' : error.message;
    } finally {
      generating.delete(key);
      if (isOpen() && session?.key === key) draw();
    }
  }
  return {actionFor, open, setAngle, generate};
}
