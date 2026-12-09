import assert from 'node:assert/strict';
import test from 'node:test';
import {joinNeck} from '../room/personal/standing-neck.js';
import {rearShoulderLift} from '../room/personal/standing-outfit.js';
import {fitFrontCollar} from '../room/personal/front-collar.js';
import {registrationOffset} from '../room/personal/full-person.js';
import {blendCollarCorners,registrationNeck} from '../room/personal/registration-neck.js';

test('only appreciable head displacement moves toward the shoulder midpoint',()=>{
 const p=Array.from({length:33},()=>({x:.5,y:.14,visibility:.99}));
 p[2].y=p[5].y=.09;p[9].y=p[10].y=.12;
 p[11]={x:.32,y:.22,visibility:1};p[12]={x:.68,y:.22,visibility:1};
 assert.equal(registrationOffset(p,500,1000),null);
 for(const i of [2,5,7,8,9,10])p[i].x-=.04;
 assert.equal(registrationOffset(p,500,1000).shift,20);
 p[11].visibility=.3;assert.equal(registrationOffset(p,500,1000),null);
});

test('an inner crewneck follows each registered photograph between raised lapels',t=>{
 const width=320,height=320,center=160,sourceX=281,jaw=174,scale=.7;
 const body={width:560,height:400},source=new Uint8ClampedArray(body.width*body.height*4);
 for(let x=0;x<body.width;x++){
  const side=Math.abs(x-sourceX);
  const edge=side<45?269-Math.round(side*side*.004):216+Math.round(Math.abs(side-46)*.60);
  for(let y=edge;y<body.height;y++)source.set([95,94,90,255],4*(y*body.width+x));
 }
 body.getContext=()=>({getImageData:(x,y,w,h)=>{
  const data=new Uint8ClampedArray(w*h*4);
  for(let row=0;row<h;row++)data.set(source.subarray(4*((y+row)*body.width+x),4*((y+row)*body.width+x+w)),4*row*w);
  return {data};
 }});
 let patch;
 const previous=globalThis.document;
 globalThis.document={createElement:()=>({getContext:()=>({
  drawImage(){},createImageData:(w,h)=>({width:w,data:new Uint8ClampedArray(4*w*h)}),
  putImageData:(frame,x,y)=>{patch={...frame,x,y};}
 })})};
 t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
 for(const [half,depth] of [[31,207],[27,200]]){
  const raw=new Uint8ClampedArray(4*width*height);
  const seam=dx=>Math.ceil(depth-.009*dx*dx);
  for(let x=0;x<width;x++)for(let y=145;y<height;y++){
   const dx=Math.abs(x-center),edge=dx<half+5?seam(dx):seam(half+5)+(dx-half-5)*.5;
   if(y>=edge)raw.set([148,148,149,255],4*(y*width+x));
   else if(dx<=half)raw.set([192,147,128,255],4*(y*width+x));
  }
  const pose={w:width,h:height,raw,origin:{y:236}};
  const neck={throat:{left:center-half,right:center+half,chroma:.31},joinY:174,crewY:depth-2};
  const result=fitFrontCollar(body,neck,{cat:'아우터'},{kind:'sweatshirt'},pose,
   {cx:center,jaw,xScale:scale,yScale:scale,sourceX});
  assert.notEqual(result,body);
  for(const offset of [-15,0,15]){
   const x=Math.round(sourceX+offset/scale)-patch.x;
   let row=0;while(row<patch.data.length/(4*patch.width)&&patch.data[4*(row*patch.width+x)+3]<145)row++;
   assert.ok(Math.abs(jaw+(patch.y+row-211)*scale-seam(offset))<1.7);
  }
 }
});

test('a diagonal gray registration collar contributes no pixels to the exposed neck',t=>{
 let pixels;
 const ctx={createImageData:(w,h)=>({width:w,data:new Uint8ClampedArray(w*h*4)}),putImageData:frame=>{pixels=frame;}};
 const saved=globalThis.document;
 globalThis.document={createElement:()=>({getContext:()=>ctx})};
 t.after(()=>{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;});
 const w=80,h=110,face={x:18,y:4,w:44,h:42},origin={y:67},length=50;
 const pts=Array.from({length:33},()=>({x:40,y:27}));pts[2].y=pts[5].y=16;
 for(const rgb of [[215,162,135],[101,72,62]]){
  const raw=new Uint8ClampedArray(w*h*4);
  for(let y=20;y<h;y++)for(let x=20;x<=60;x++){
   if(x>=29&&x<=51&&y<48+(x-29)*.3)raw.set([...rgb,255],4*(y*w+x));
   else if(y>=48)raw.set([155,154,153,255],4*(y*w+x));
  }
  const layer=registrationNeck({raw,w,h,pts,face,origin,length},'front');
  assert.ok(layer&&layer.joinY<48);
  for(let y=46;y<=64;y++)for(let x=34;x<=46;x++){
   const k=4*((y-layer.y)*pixels.width+x-layer.x);
   assert.deepEqual(Array.from(pixels.data.slice(k,k+4)),[...rgb,255]);
  }
 }
 // With a real tonal gradient at the base of the throat, a low collar
 // must not expose repeated stripes from a reflected strip of skin.
 const raw=new Uint8ClampedArray(w*h*4);
 for(let y=20;y<h;y++)for(let x=29;x<=51;x++)
  raw.set(y<52?[125+y,91+y,73+y,255]:[155,154,153,255],4*(y*w+x));
 const layer=registrationNeck({raw,w,h,pts,face,origin,length},'front');
 const channel=y=>pixels.data[4*((y-layer.y)*pixels.width+40-layer.x)];
 assert.ok(channel(47)>channel(45));
 assert.equal(new Set(Array.from({length:8},(_,i)=>channel(57+i))).size,1);
});

test('a wider crewneck closes against skin while the open background stays transparent',()=>{
 const width=80,height=60,data=new Uint8ClampedArray(width*height*4);
 const skin=[189,139,110],cloth=[70,72,75];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  if(x>=26&&x<=52)data.set([...skin,255],4*(y*width+x));
  else if(y>=33&&((x>=19&&x<=21)||(x>=57&&x<=60)))data.set([...cloth,255],4*(y*width+x));
 }
 blendCollarCorners({width,height,data},0,0,{x:14,w:52,h:53},{joinY:19,tones:[{rgb:skin}]});
 const pixel=(x,y)=>Array.from(data.slice(4*(y*width+x),4*(y*width+x)+4));
 assert.deepEqual(pixel(24,34),[...skin,255]);assert.deepEqual(pixel(55,34),[...skin,255]);
 assert.deepEqual(pixel(20,34),[...cloth,255]);assert.deepEqual(pixel(8,34),[0,0,0,0]);
 assert.deepEqual(pixel(20,20),[0,0,0,0]);
});

test('a lowered hood keeps the throat contour when the original collar flares outward',t=>{
 const original=globalThis.document;
 globalThis.document={createElement:()=>{
  const canvas={};
  canvas.getContext=()=>({
   createImageData:(w,h)=>({width:w,data:new Uint8ClampedArray(w*h*4)}),
   putImageData:frame=>{canvas.frame=frame;}
  });
  return canvas;
 }};
 t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
 const w=90,h=100,raw=new Uint8ClampedArray(w*h*4);
 const pts=Array.from({length:33},()=>({x:45,y:26}));pts[2].y=pts[5].y=16;
 for(let y=20;y<h;y++)for(let x=10;x<=80;x++){
  const dx=Math.abs(x-45);
  if(y<55&&(dx<13||y===51&&dx<20))raw.set([204,153,126,255],4*(y*w+x));
  else if(y>=49)raw.set([142,143,145,255],4*(y*w+x));
 }
 const pose={w,h,raw,pts,face:{x:20,y:4,w:50,h:43},origin:{y:67},length:52};
 const neck=registrationNeck(pose,'front'),hood=neck.insideHood();
 const index=(x,y)=>4*((y-neck.y)*hood.frame.width+x-neck.x);
 const spur=index(63,51),throat=index(45,47);
 assert.equal(neck.canvas.frame.data[spur+3],255);
 assert.equal(hood.frame.data[spur+3],0);
 assert.deepEqual(hood.frame.data.slice(throat,throat+4),raw.slice(4*(47*w+45),4*(47*w+45)+4));
 assert.equal(neck.insideHood(),hood);
});

test('a low back panel follows the photographed shoulders and leaves a high collar seated',()=>{
 const w=560,h=400,cx=281,jaw=211,raw=new Uint8ClampedArray(w*h*4);
 const shoulderY=x=>jaw+Math.round(Math.abs(x-cx)*.34);
 for(let x=0;x<w;x++)for(let y=shoulderY(x);y<h;y++)raw[4*(y*w+x)+3]=255;
 const pts=[];pts[11]={x:147};pts[12]={x:415};
 const pose={w,h,pts,raw,face:{w:100,h:130},origin:{y:288}};
 function garment(offset){
  return {width:w,height:h,getContext:()=>({getImageData:(left,top,width,height)=>{
   const data=new Uint8ClampedArray(width*height*4);
   for(let x=0;x<width;x++)for(let y=Math.max(0,shoulderY(left+x)+offset-top);y<height;y++)
    data[4*(y*width+x)+3]=255;
   return {data,height};
  }})};
 }
 assert.equal(rearShoulderLift(pose,garment(23),cx,jaw,1,1),23);
 assert.equal(rearShoulderLift(pose,garment(-14),cx,jaw,1,1),0);
 assert.equal(rearShoulderLift(pose,garment(0),cx,jaw,1,1),0);
});

test('a shoulder tip on the opposite side cannot interrupt the center of an exposed nape',()=>{
 const w=40,h=60;
 const raw=new Uint8ClampedArray(w*h*4);
 const flesh=[208,160,125,255],shirt=[238,240,241,255];
 const px=(x,y)=>4*(y*w+x);
 const face={x:10,y:0,w:20,h:26},pose={face,w,h,origin:{y:47},length:44,raw};
 const top=Math.floor(face.h*.77);
 const frame=new Uint8ClampedArray(w*(h-top)*4);
 for(let y=top;y<h;y++)for(let x=9;x<=31;x++){
  raw[px(x,y)+3]=255;
  if(y<=28&&x>=16&&x<=24)frame.set(flesh,px(x,y-top));
  if(y>=33)frame.set(shirt,px(x,y-top));
 }
 // A tiny isolated sloping part of the garment is the only filled span
 // on rows 29–32, despite the shirt covering the entire central neck below.
 for(let y=29;y<33;y++)frame.set(shirt,px(31,y-top));
 const ctx={save(){},restore(){},resetTransform(){},getImageData(){return {data:frame};},putImageData(){}};
 const coverage=x=>x>=16&&x<=24?1:0;
 joinNeck(ctx,0,pose,{rear:true,coverage,tones:[{x:20,rgb:flesh.slice(0,3)}]});
 const sample=(x,y)=>Array.from(frame.slice(px(x,y-top),px(x,y-top)+4));
 for(let y=29;y<33;y++){
  assert.deepEqual(sample(20,y),flesh);
  assert.deepEqual(sample(13,y),[0,0,0,0]);
  assert.deepEqual(sample(31,y),shirt);
 }
 assert.deepEqual(sample(20,33),shirt);
});
