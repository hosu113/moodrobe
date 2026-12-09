import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultProfile} from '../room/common.js';
import {photoKey,splitFitSheet} from '../room/fitting.js';
import {loadFitLibrary,pendingReview,ensureFit,decideReview,savedFits,fittingPreview} from '../room/fit-library.js';
import {reviewList,reviewPanel,stageReviewPhoto,fitReviewUI} from '../room/fit-review.js';
import {createCombinationFitting} from '../room/combination-fitting.js';

// In-memory request ordering for the two existing local stores.
function archive(){
 const stores={sheets:new Map(),views:new Map()};
 const request=result=>{
  const req={result};
  queueMicrotask(()=>req.onsuccess?.());
  return req;
 };
 const db={transaction(){
  const tx={objectStore(name){
   const store=stores[name];
   return {
    get:key=>request(store.get(key)),put:(value,key)=>store.set(key,value),delete:key=>store.delete(key),
    openCursor(){
     const entries=store.entries(),req={};
     const advance=()=>queueMicrotask(()=>{
      const {value}=entries.next();
      req.result=value&&{key:value[0],value:value[1],continue:advance};
      req.onsuccess();
     });
     advance();return req;
    }
   };
  }};
  setImmediate(()=>tx.oncomplete?.());return tx;
 }};
 globalThis.indexedDB={open:()=>request(db)};
 return stores;
}
const stores=archive();
const photo='data:image/png;base64,YQ==';
const wardrobe=()=>({profile:{...defaultProfile},photos:{},saved:[],history:{},days:{},models:[]});
const items=[{id:'my-jacket',name:'<패딩>',cat:'아우터'}];
const key=photoKey(items,defaultProfile);

test('an invalid panel retains the raw sheet and all views until explicit approval',async()=>{
 globalThis.Image=class {width=30;height=20;set src(_){this.onload();}};
 globalThis.document={createElement:()=>({
  getContext:()=>({drawImage(){},putImageData(){},getImageData:()=>({data:new Uint8ClampedArray(800)})}),
  toDataURL:()=>photo
 })};
 const sheet={photo,origin:'pose'};
 stores.sheets.set(key,sheet);
 const state=wardrobe();
 await loadFitLibrary(state);
 const frames=[],joined=[];
 let subscriber;
 const request=ensureFit({items,state,onView:angle=>{
  frames.push(angle);
  assert.deepEqual(Object.keys(fittingPreview(key)),frames);
  assert.deepEqual(state.photos,{});
  assert.equal(pendingReview(key),undefined);
  if(angle==='side')subscriber=ensureFit({items,state,onView:a=>joined.push(a)});
 }});
 await assert.rejects(request,{code:'FIT_REVIEW'});
 assert.equal(request,subscriber);
 assert.deepEqual(frames,['front','side','back']);
 assert.deepEqual(joined,frames);
 assert.equal(fittingPreview(key),undefined);
 const draft=pendingReview(key);
 assert.deepEqual(draft.issues.map(i=>i.angle),['front','side','back']);
 assert.equal(stores.sheets.get(key).photo,photo);
 assert.deepEqual(savedFits(state.photos),[]);
 await assert.rejects(ensureFit({items,state}),{code:'FIT_REVIEW'});
 assert.equal(pendingReview(key).id,draft.id);
 assert.match(reviewList(),/&lt;패딩&gt;/);
 const {body,footer}=reviewPanel(key,state,()=>({}));
 assert.equal((body.match(/class="review-photo"/g)||[]).length,3);
 assert.match(footer,/나중에 확인/);
 assert.match(footer,/세 장 저장/);
 for(const [angle,label] of [['front','앞'],['side','옆'],['back','뒤']]){
  const html=stageReviewPhoto(key,state,angle,()=>({note:angle==='front'?'':'AI 예상 '+label+'모습'}));
  assert.match(html,/class="fit-figure"/);assert.ok(html.includes('기본 모델 '+label+'모습'));
  if(angle!=='front')assert.ok(html.includes('AI 예상 '+label+'모습'));
 }
 assert.deepEqual(state.photos,{});
 const combo=createCombinationFitting({state,showResult:k=>k,addedGarment:()=>true,dialog:()=>assert.fail('review opened a drawer')});
 assert.equal(combo.actionFor(items,state.profile.gender).label,'피팅 사진 확인');
 assert.equal(combo.open(items,state.profile.gender,true),key);
 const tab=await import('../room/fit-library.js?other-tab');
 await tab.loadFitLibrary(wardrobe());
 assert.equal(tab.pendingReview(key).id,draft.id);
 await decideReview(state,key,draft.id,true);
 assert.equal(stores.sheets.has(key),false);
 assert.equal(savedFits(state.photos).length,1);
 assert.ok(['front','side','back'].every(a=>stores.views.get(key)[a]===photo));
 await assert.rejects(tab.decideReview(state,key,draft.id,false),/다른 탭/);
 assert.ok(stores.views.get(key).reviewed);
 await assert.rejects(splitFitSheet({...sheet,origin:'model-registration'},state,items,{issues:[]}),{code:'INVALID_FIT_OUTPUT'});
});

test('discard asks for confirmation and leaves an earlier saved outfit intact',async()=>{
 const state=wardrobe(),original={aiFit:true,front:photo,side:photo,back:photo,items,names:['패딩'],at:1};
 stores.views.set(key,original);
 const review={record:original,id:'replacement',issues:[],model:'기본 모델'};
 stores.sheets.set(key,{photo,review});
 await loadFitLibrary(state);
 let footer,finished=false;
 const ui=fitReviewUI({state,directionInfo:()=>({}),dialog:(_panel,_title,_body,f)=>{footer=f;},finish:()=>{finished=true;}});
 ui.open(key);
 await ui.act('review-ask');
 assert.match(footer,/복구할 수 없어요/);
 await ui.act('review-back');
 assert.ok(stores.sheets.has(key));
 await ui.act('review-ask');
 await ui.act('review-drop');
 assert.ok(finished);
 assert.equal(pendingReview(key),undefined);
 assert.equal(stores.sheets.has(key),false);
 assert.equal(stores.views.get(key),original);
});


test('a shortage preview reuses a saved photo or pending review without applying or saving it',async()=>{
 const state=wardrobe(),part={id:'musinsa-100',cat:'상의',name:'추천 후드'},outfit=[part],picks=[{item:part}];
 const previewKey=photoKey(outfit,state.profile);
 const record={front:photo,side:photo,back:photo,items:outfit,aiFit:true};
 let body,footer;
 const fail=()=>assert.fail('a planner preview entered the permanent fitting flow');
 const ui=createCombinationFitting({state,addedGarment:()=>true,persist:fail,showResult:fail,showPreview:fail,
  dialog:(_panel,title,html,controls)=>{assert.equal(title,'추천 상품 피팅 미리보기');body=html;footer=controls;}});
 state.photos[previewKey]=record;
 for(const review of [false,true]){
  if(review){
   delete state.photos[previewKey];
   stores.sheets.set(previewKey,{review:{id:'existing-review',record,issues:[{angle:'back',message:'뒷면 확인'}]}});
   await loadFitLibrary(state);
  }
  const before=structuredClone(state);
  assert.equal(ui.actionFor(outfit,state.profile.gender,true).label,'AI 피팅 미리보기');
  await ui.openPlannerPreview(outfit,state.profile.gender,picks);
  for(const angle of ['front','side','back']){
   ui.setAngle(angle);
   assert.ok(body.includes('data-value="'+angle+'" aria-pressed="true"'));
  }
  if(review){assert.ok(body.includes('뒷면 확인'));assert.equal(pendingReview(previewKey).id,'existing-review');}
  assert.doesNotMatch(footer,/저장|적용/);
  assert.deepEqual(state,before);
  ui.leavePreview();
  ui.setAngle('front');
 }
});
