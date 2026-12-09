import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultProfile} from '../room/common.js';
import {photoKey,selectedFitViews,fittedStudio} from '../room/fitting.js';
import {uploadedFit,needsGarmentFit,fitItemInfo,needsOutfitRefresh} from '../room/fit-library.js';
import {resolveSavedLook,garmentSwatch,availableSavedLook} from '../room/saved-styling.js';

const person={...defaultProfile,modelId:'personal'};
const shirt={id:'old-hood',cat:'상의',name:'워크샵 디비전 피그먼트 후드티 블랙 차콜',revision:0};
const denim={id:'jeans',cat:'하의',name:'연청 와이드 데님'};
const outfit=[denim,shirt],sampleKey=photoKey(outfit,defaultProfile),personalKey=photoKey(outfit,person);
const front='/room/personal-front.png',side='/room/personal-side.png',other='/room/sample.png';
test('selecting a personal model isolates library and diary images in every direction',()=>{
 const library={[sampleKey]:{front:other,side:other,back:other},[personalKey]:{front}};
 const stockDiary={profile:defaultProfile,archiveKey:sampleKey,photos:library[sampleKey]};
 assert.deepEqual(selectedFitViews(outfit,person,library,sampleKey,stockDiary),{front,side:'',back:''});
 assert.deepEqual(selectedFitViews(outfit,person,{[sampleKey]:library[sampleKey]},sampleKey,stockDiary),{front:'',side:'',back:''});
 const personalDiary={profile:person,archiveKey:personalKey,photos:{side}};
 assert.deepEqual(selectedFitViews(outfit,person,library,personalKey,personalDiary),{front,side,back:''});
 assert.equal(selectedFitViews(outfit,defaultProfile,library,personalKey,personalDiary).front,other);
});

test('a stale diary cannot mix hoodie photos into another top, even for the same wearer',()=>{
 const knit={...shirt,id:'crewneck'},selection=[knit,denim],key=photoKey(selection,person);
 const library={[key]:{front},[personalKey]:{side:other}};
 for(const diary of [
  {profile:person,items:outfit,photos:{side:other}},
  {profile:person,archiveKey:personalKey,photos:{side:other}},
  {profile:person,archiveKey:key,items:[{...knit,revision:2},denim],photos:{side:other}},
  {profile:person,photos:{side:other}}
 ])assert.deepEqual(selectedFitViews(selection,person,library,personalKey,diary),{front,side:'',back:''});
 assert.equal(selectedFitViews(selection,person,library,undefined,{profile:person,items:selection,photos:{side}}).side,side);
 const old={front,side,aiFit:true,origins:{front:'registered-photo',side:'upload'}};
 assert.equal(needsOutfitRefresh(old,'front'),true);
 assert.equal(needsOutfitRefresh(old,'side'),false);
 assert.equal(needsOutfitRefresh({...old,outfitRevision:1},'front'),false);
});

test('old names-only outfits recover the real cover and metadata from other records',()=>{
 const img='data:image/webp;base64,dGVzdA==',old={...shirt,brand:'워크샵 디비전',warmth:4,photos:[{role:'정면',src:img}]};
 const archived={names:[shirt.name,denim.name]};
 const result=resolveSavedLook(sampleKey,archived,person,[denim],undefined,[old]);
 const recovered=result.parts.find(item=>item.cat==='상의');
 assert.equal(recovered.id,shirt.id);assert.equal(recovered.img,img);
 assert.equal(recovered.brand,old.brand);assert.equal(recovered.warmth,4);
 assert.equal(fitItemInfo(old).img,img);assert.notEqual(garmentSwatch(recovered),garmentSwatch(denim));
 const unavailable=resolveSavedLook(sampleKey,archived,person,[denim]).parts.find(item=>item.cat==='상의');
 assert.equal(unavailable.img,'');assert.equal(unavailable.id,shirt.id);
});

test('old photos remain readable while deleted or unresolved pieces cannot re-enter a day',()=>{
 for(const record of [{items:outfit},{names:outfit.map(i=>i.name)}]){
  const saved=resolveSavedLook(sampleKey,record,person,[denim],undefined,[shirt]);
  assert.equal(availableSavedLook(saved,new Set([denim.id])),false);
  assert.equal(availableSavedLook(saved,new Set(outfit.map(i=>i.id))),true);
  const replacements=outfit.map(i=>({...i,id:'new-'+i.id}));
  const legacy=resolveSavedLook(sampleKey,record,person,replacements);
  assert.equal(availableSavedLook(legacy,new Set(replacements.map(i=>i.id))),false);
 }
 assert.equal(availableSavedLook(null,new Set()),false);
});

const wearer={id:person.modelId,img:front,views:{side},estimatedViews:{back:other}};
const angles={front,side,back:'/room/back.webp'};
const record={...angles,aiFit:true,at:1};
test('manual selection reuses the complete album in any order without requesting a paid fit',()=>{
 const prior=photoKey(outfit,{...person,modelRevision:'before',height:180});
 const photos={[prior]:record},state={photos,models:[wearer]};
 const original=structuredClone(state);
 const result=uploadedFit([shirt,denim],person,state);
 assert.equal(result.key,prior);
 assert.deepEqual(result.views,angles);
 assert.equal(needsGarmentFit(outfit,result.views,()=>true),false);
 for(const [a,src] of Object.entries(result.views)){
  const plan=fittedStudio(outfit,person,state,src,a);
  assert.equal(plan.fittedView,true);
  assert.equal(plan.originalPhoto,false);
 }
 assert.deepEqual(state,original);
});
test('only the same garments and revisions qualify, including optional slots',()=>{
 const state={photos:{[personalKey]:record},models:[wearer]};
 for(const selection of [[shirt],[shirt,denim,{id:'cap'}],[{...shirt,revision:'new'},denim],[shirt,{...denim,id:'other'}]]){
  assert.equal(uploadedFit(selection,person,state,personalKey).views.front,'');
 }
});
test('prefer the active model and never return an unregistered alternate face',()=>{
 const old=photoKey(outfit,{...person,modelRevision:'old'});
 const photos={[sampleKey]:{...record,at:5,front:other},[old]:record};
 const state={photos,models:[wearer]};
 assert.equal(uploadedFit(outfit,person,state).key,old);
 assert.equal(uploadedFit(outfit,person,{photos,models:[{id:person.modelId,img:front}]}).views.front,'');
 photos[personalKey]={...record,front:'/room/current.webp'};
 assert.equal(uploadedFit(outfit,person,state).views.front,'/room/current.webp');
 delete photos[personalKey];delete photos[old];
 assert.equal(uploadedFit(outfit,person,state).key,sampleKey);
 assert.equal(selectedFitViews(outfit,person,photos).front,'');
});
test('ignore deleted, partial, comparison and opposite wardrobe entries',()=>{
 const foreign=photoKey(outfit,{...person,gender:'여성'});
 for(const photos of [{[sampleKey]:{deleted:true}},{[sampleKey]:{...record,back:''}},{['compare::'+sampleKey]:record},{[foreign]:record},{}]){
  assert.equal(uploadedFit(outfit,person,{photos,models:[wearer]}).views.front,'');
 }
});
