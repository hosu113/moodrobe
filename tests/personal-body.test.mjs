import test from 'node:test';
import assert from 'node:assert/strict';
import {personalReference,portraitSource} from '../room/portrait.js';
import {bodySource,registeredFigure} from '../room/personal-body.js';
import {studioSelection} from '../room/studio-wardrobe.js';

const profile={modelId:'mine',gender:'남성'};
test('a replacement photograph is used in the editor preview before the draft is saved',()=>{
 assert.equal(bodySource({img:'old',views:{front:'new'}},'front'),'new');
});
test('a saved outfit or head-only record cannot supply a missing personal body view',async()=>{
 const model={id:'mine',img:'data:image/png;base64,AAAA',heads:{side:{src:'old face'}}};
 const state={models:[model],photos:{'mine|old':{side:'data:image/png;base64,BBBB'}}};
 assert.equal(personalReference(profile,'front',state),model.img);
 assert.equal(personalReference(profile,'side',state),'');
 await assert.rejects(portraitSource('/room/looks/campus/side.webp',profile,'side',state),/전신 사진/);
 assert.equal(studioSelection([{id:'shirt'}],profile,new Map()),null);
});
test('an existing prepared body view is reused only with its registered source photograph',async()=>{
 const prepared={revision:1,headBox:{x:.4,y:.05,width:.18,height:.13}};
 const m={img:'photo',figures:{front:prepared,back:prepared}};
 assert.equal(await registeredFigure(m,'front'),prepared);
 assert.throws(()=>registeredFigure(m,'back'),/전신 사진/);
});
