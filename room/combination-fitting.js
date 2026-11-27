import {escapeHTML as esc, hairChoices, normalizeSrc, viewNames} from './common.js';
import {getViews, photoKey} from './fitting.js';
import {completeFit, ensureFit} from './fit-library.js';
import {localPlan, composeLocal} from './local-fit.js';
import {modelFigure, paintModel} from './model-preview.js';

export function createCombinationFitting({state, catalog, dialog, isOpen, persist}) {
  let session;
  const generating = new Set();

  function open(items, gender) {
    if (!items?.length) return;
    const profile = {...state.profile};
    if (profile.gender !== gender) {
      profile.gender = gender;
      profile.modelId = 'sample';
      profile.hair = state.hairByGender?.[gender] || hairChoices(gender)[0];
    }
    session = {items, profile, angle:'front', key:photoKey(items, profile), error:''};
    draw();
  }

  function draw() {
    const {items, profile, key, angle, error} = session;
    const saved = getViews(items, {...state, profile});
    const source = normalizeSrc(saved[angle]);
    const plan = source ? null : localPlan(items, profile, angle, catalog(), state.models.find(m => m.id === profile.modelId));
    const names = items.map(i => i.name).join(' · ');
    const label = names + ' 착장 ' + viewNames[angle] + '모습';
    const visual = source ? '<img class="combo-fit-photo" src="'+esc(source)+'" alt="'+esc(label)+'">'
      : plan ? modelFigure(plan.reference, label, plan.key) : '';
    const angles = Object.keys(viewNames).filter(a => saved[a] || a === 'front');
    const controls = angles.length > 1 ? '<div class="gallery-tabs">'+angles.map(a =>
      '<button class="chip" data-action="combo-fit-angle" data-value="'+a+'" aria-pressed="'+(angle===a)+'">'+viewNames[a]+'</button>').join('')+'</div>' : '';
    const busy = generating.has(key);
    const generate = completeFit(saved) ? '' : '<div class="combo-fit-generate"><p>AI로 전신 착장 사진을 만들면 API 크레딧을 사용해요. 같은 조합의 사진은 저장돼요.</p><button type="button" class="btn" data-action="combo-fit-ai" '+(busy?'disabled':'')+'>'+(busy?'사진 생성 중…':'AI 착장 사진 만들기')+'</button></div>';
    const status = !visual ? '미리보기에 사용할 모델 사진을 찾을 수 없어요.' : !source ? '상품 사진으로 합성한 정면 미리보기' : '저장된 착장 사진';
    dialog('combo-fitting', '조합 입어보기',
      '<div class="combo-fit-stage">'+visual+'<p data-preview-message role="status">'+status+'</p></div>'+controls+
      '<p class="combo-fit-names">'+esc(names)+'</p>'+generate+(error?'<p role="alert" class="error">'+esc(error)+'</p>':''),
      '<button type="button" class="btn" data-action="combo-edit">조합 다시 고르기</button><button type="button" class="btn primary" data-action="close">닫기</button>');
    if (plan) paintModel(document.querySelector('.combo-fit-stage .body-display'), profile, base => composeLocal(plan, base));
  }

  function setAngle(angle) {
    if (!session || !Object.hasOwn(viewNames, angle)) return;
    session.angle = angle;
    draw();
  }

  async function generate() {
    const current = session;
    if (!current || generating.has(current.key)) return;
    const {items, profile, key} = current;
    const snapshot = {...state, profile};
    const existing = getViews(items, snapshot);
    if (completeFit(existing)) return draw();
    generating.add(key);
    current.error = '';
    draw();
    try {
      await ensureFit({items, state:snapshot, existing, signal:AbortSignal.timeout(240000)});
      persist();
    } catch (error) {
      current.error = error.name === 'TimeoutError' ? '생성 시간이 초과됐어요. 다시 시도해 주세요.' : error.message;
    } finally {
      generating.delete(key);
      if (isOpen() && session?.key === key) draw();
    }
  }
  return {open, setAngle, generate};
}
