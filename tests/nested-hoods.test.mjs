import {hoodState,suggestedSlot} from '../room/garment.js';
import {fitItemInfo} from '../room/fit-library.js';
import {outfitNotes} from '../room/outfit-notes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {nestedHoods,jacketTone,panelMap,drawNestedHoods,nestedPhoto,finishThroat,settleSide,hoodPocket} from '../room/personal/nested-hoods.js';
import {readFileSync} from 'node:fs';

test('hood dye comes from opaque shoulder cloth, not a green wardrobe chip or neck',()=>{
 const frame={width:210,height:160,data:new Uint8ClampedArray(210*160*4)};
 for(let y=0;y<160;y++)for(let x=0;x<210;x++){
  const color=y<67?[42,78,33,255]:x<40||x>180?[0,0,0,0]:x%9===0?[235,230,226,255]:[66,88,89,255];
  frame.data.set(color,4*(y*210+x));
 }
 for(const angle of ['back','side'])for(const right of [true,false]){
  const anchor={x:105,y:14,unit:1,right};
  assert.equal(jacketTone(frame,angle,anchor,'#528342'),'#425859');
  assert.equal(jacketTone(frame,angle,{...anchor,y:150},'#528342'),'#528342');
 }
});
test('registered triptychs use the visible head, with no guess on an empty or displaced frame',()=>{
 const rect=(w,h,x,y,width,height)=>{
  const data=new Uint8ClampedArray(w*h*4);
  for(let row=y;row<y+height;row++)for(let col=x;col<x+width;col++)data[(row*w+col)*4+3]=255;
  return data;
 };
 const pose={w:260,h:1024,raw:rect(260,1024,52,26,123,973),face:{h:139,w:123}};
 const panel={width:512,height:1024,data:rect(512,1024,184,26,123,973)};
 const map=panelMap(panel,pose);
 assert.ok(Math.abs(map.dx-132)<1&&Math.abs(map.dy)<1);
 panel.data.fill(0);assert.equal(panelMap(panel,pose),null);
 panel.data.fill(255);assert.equal(panelMap(panel,pose),null);
});

const hoodie={cat:'상의',name:'워크샵 디비전 피그먼트 후드티 블랙 차콜'};
const jacket={cat:'아우터',name:'시어 립스탑 후드 패딩'};
test('a second hood is added only to hooded outerwear with a hooded top',()=>{
 assert.equal(nestedHoods([hoodie,jacket]),true);
 assert.equal(nestedHoods([{cat:'아우터',name:'후디 다운 재킷'},{cat:'상의',kind:'hoodie'}]),true);
 for(const items of [undefined,[],[hoodie],[jacket],[jacket,{cat:'상의',name:'케이블 니트'}],
  [hoodie,{cat:'아우터',name:'숏 패딩'}],[hoodie,{cat:'아우터',name:'후드 없는 코트'}]])
  assert.equal(nestedHoods(items),false);
});
test('each angle has separate local shell and lining material',()=>{
 for(const view of ['front','side','back'])for(const file of ['personal/textures/ripstop-fold-','studio-fit/hood-g12-']){
  const bytes=readFileSync(new URL('../room/'+file+view+'.webp',import.meta.url));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
 }
});

test('hood settings survive archives and override garment labels, including explicit no',()=>{
 for(const name of ['후드 코트','후디 바람막이','모자 달린 재킷','탈부착 후드 야상','hooded parka','Hooded Shell Jacket']){
  const item={...jacket,name};
  assert.equal(nestedHoods([item,hoodie]),true,name);
  assert.equal(nestedHoods([fitItemInfo({...item,hooded:false}),hoodie]),false);
 }
 for(const name of ['후드가 없는 야상','후드리스 코트','후드 없음','Hoodless parka','non-hooded windbreaker','no hood','without a hood']){
  assert.equal(hoodState({...jacket,name}),false,name);
 }
 for(const name of ['하이넥 재킷','NEIGHBORHOOD 코트','바람막이','아노락','Storm Jacket']){
  const coat={...jacket,name};
  assert.equal(suggestedSlot(name),'아우터');
  assert.equal(hoodState(coat),undefined);
  const pair=[fitItemInfo({...coat,hooded:true}),fitItemInfo({...hoodie,name:'집업',hooded:true})];
  assert.equal(nestedHoods(pair),true);
  assert.match(outfitNotes(pair).wear,/겉옷 후드 안에/);
  assert.equal(nestedHoods([pair[0],{...hoodie,hooded:false}]),false);
 }
});

test('front cotton opening is visible over an opaque saved neckline, inside the lapels',t=>{
 const old=globalThis.Path2D;
 globalThis.Path2D=class {constructor(path){this.path=path;}};
 t.after(()=>{if(old===undefined)delete globalThis.Path2D;else globalThis.Path2D=old;});
 const stack=[],calls=[];
 const ctx={
  globalCompositeOperation:'source-over',
  save(){stack.push([this.globalCompositeOperation,this.clipPath]);},
  restore(){[this.globalCompositeOperation,this.clipPath]=stack.pop();},
  translate(){},scale(){},clip(path){this.clipPath=path.path;},
  drawImage(image,...box){calls.push({image,box,mode:this.globalCompositeOperation,clip:this.clipPath});}
 };
 drawNestedHoods(ctx,'front',{lining:'cotton',shell:'puffer'},{x:125,y:175,unit:1});
 const inner=calls.find(c=>c.image==='cotton');
 assert.equal(inner.mode,'source-over');
 assert.ok(inner.clip&&inner.box[1]<0&&inner.box[1]+inner.box[3]>25);
 assert.equal(calls.at(-1).image,'puffer');
 assert.equal(stack.length,0);
});

test('single hoods and crewnecks leave the saved image intact without decoding it',async()=>{
 for(const items of [[jacket,{cat:'상의',name:'메리노 크루넥 니트'}],[hoodie],
  [jacket,{...hoodie,hooded:false}],[],undefined]){
  assert.equal(await nestedPhoto('original','front',null,null,items),'original');
 }
});

test('neck contour heals both dark collar notches below a registered mask at several scales',()=>{
 for(const unit of [.71,1,1.55,2.5]){
  const x=121,y=83,skin=[222,183,162,255],hood=[30,27,25,255],mask=[21,20,17,255];
  let result,original;
  const ctx={
   getImageData(left,top,w,h){
    const data=new Uint8ClampedArray(w*h*4);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const u=Math.abs((left+i+.5-x)/unit),v=(top+j+.5-y)/unit;
     const notch=Math.abs(v)<1.5&&u>16;
     data.set(v<=-6?mask:u<22&&!notch?skin:hood,4*(j*w+i));
    }
    original=data.slice();return {data,width:w,height:h};
   },
   putImageData(frame,left,top){result={...frame,left,top};}
  };
  finishThroat(ctx,{x,y,unit});
  const {left,top,width,data}=result;
  for(const side of [-1,1]){
   const k=4*((y-top)*width+Math.floor(x-left+side*18*unit));
   assert.ok(data[k]>170,'no wedge at '+side+' / '+unit);
  }
  const last=4*width*Math.floor(y-top-5*unit);
  assert.deepEqual(data.slice(0,last),original.slice(0,last));
 }
});
test('side contour follows the direction of the photographed person',t=>{
 const old=globalThis.Path2D;
 globalThis.Path2D=class {};
 t.after(()=>{if(old===undefined)delete globalThis.Path2D;else globalThis.Path2D=old;});
 for(const right of [false,true]){
  const scales=[];
  const ctx={save(){},restore(){},clip(){},clearRect(){},translate(){},scale(...s){scales.push(s);}};
  settleSide(ctx,{x:120,y:60,unit:1.5,right});
  assert.deepEqual(scales,[[right?-1.5:1.5,1.5]]);
 }
});

test('the shell covers both sides of the lowered hood and opens smoothly over its centre',()=>{
 assert.ok(hoodPocket(0)>12);
 for(const s of [-1,1]){
  assert.ok(hoodPocket(38*s) < -3);
  assert.ok(hoodPocket(20*s)<hoodPocket(0));
  assert.equal(hoodPocket(60*s),0);
  for(let x=1;x<65;x++)assert.ok(Math.abs(hoodPocket(x*s)-hoodPocket((x-1)*s))<1.25);
 }
});
