import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {hatBox,clearBrows,profileCapSpan} from '../room/headwear.js';
import {studioHatBox} from '../room/studio-headwear.js';
import {capAppearance,capView,isBallCap,projectCap} from '../room/personal/cap-textures.js';

const folder=new URL('../room/portraits/',import.meta.url);
const index=JSON.parse(await readFile(new URL('index.json',folder),'utf8'));

test('the studio profile bill projects just past the nose for each photographed hairstyle',async()=>{
 for(const [key,nose] of [['models__male-fit-side',170],['hair__campus__side',196],['models__female-fit-side',194],['hair__w-summer__side',195]]){
  const head=index.heads[key],[cx,,width]=head.hatMount;
  const [tip,,span]=studioHatBox(head,index.headwear.g25.side,'side',true,true);
  assert.ok(nose-tip>=width*.11&&nose-tip<=width*.20);
  assert.ok(Math.abs(tip+span-(cx+width*.5))<=width*.02);
 }
 for(const angle of ['front','side']){
  const image=await readFile(new URL('worn-ballcap-'+angle+'.webp',folder));
  assert.equal(image.toString('ascii',8,12),'WEBP');
 }
});

test('cap and beanie fit the measured temples in each camera view',async()=>{
 for(const [id,views] of Object.entries(index.headwear)){
  for(const [angle,part] of Object.entries(views)){
   const bytes=await readFile(new URL(part.file+'.webp',folder));
   assert.equal(bytes.toString('ascii',8,12),'WEBP');
   assert.ok(part.crown[0][0]<.03&&part.crown.at(-1)[0]>.97);
   for(const head of Object.values(index.heads)){
    const [cx,brow,temples,depth]=head.hatMount;
    const [x,y,w,h]=hatBox(part,head.hatMount);
    assert.ok(temples>0&&depth>0);
    assert.ok(x<=cx-temples*.44&&x+w>=cx+temples*.44);
    assert.ok(y<brow-depth*.48);
    assert.ok(y+h<brow+depth*.32);
    if(id==='g25'&&angle==='side')assert.ok(x<cx-temples*.65);
   }
  }
 }
});

test('the cap projects ahead of the forehead in profile and the knit cuff follows both temples',()=>{
 const width=100,cx=120,mount=[cx,90,width,140];
 for(const [kind,views] of Object.entries(index.headwear)){
  for(const [view,part] of Object.entries(views)){
   const [x,,w]=hatBox(part,mount),rear=x+w;
   assert.ok(Math.abs(rear-(cx+width/2))<=width*.025);
   if(kind==='g25'&&view==='side'){
    const projection=cx-width/2-x;
    assert.ok(projection>=width*.30&&projection<=width*.40);
   }else assert.ok(w>=width*.99&&w<=width*1.05);
  }
 }
});

test('a profile cap keeps its rear band fixed and its brim within reach of the photographed brow',()=>{
 const [a,wa]=profileCapSpan(40,140,52,-.855,1.365);
 const [b,wb]=profileCapSpan(40,140,26,-.855,1.365);
 assert.equal(a,18.5);assert.ok(Math.abs(b-12)<1e-6);
 assert.equal(a+wa,141);assert.equal(b+wb,141);
 const [short,w]=profileCapSpan(40,140,26,-.60,1.1);
 assert.equal(short,30);assert.ok(Math.abs(w-110)<1e-6);
});

test('a registered profile seats the visor seam forward while keeping contact at the back',()=>{
 const {placement,crown}=index.headwear.g25.side;
 const args=[61,197,74,...placement.slice(0,2)];
 const [tip,span]=profileCapSpan(...args),[fitted,fittedSpan]=profileCapSpan(...args,86,crown);
 assert.ok(tip-fitted>5&&tip-fitted<11);
 assert.equal(fitted+fittedSpan,tip+span);
});

test('a curved brim clears each eye independently and can sit lower at the temples',()=>{
 const original=[40,10,68,43],eyes=[{x:60,y:52},{x:84,y:51}],depth=65;
 for(const part of Object.values(index.headwear)){
  const {hem}=part.front,[x,y,w,h]=clearBrows(original,hem,eyes,depth);
  assert.deepEqual([x,w,h],[original[0],original[2],original[3]]);
  for(const [i,t] of hem.entries()){
   const position=x+w*i/(hem.length-1);
   for(const eye of eyes)if(Math.abs(position-eye.x)<=depth*.065)assert.ok(y+h*t<=eye.y-depth*.075+1e-6);
  }
  assert.ok(y+h*Math.max(...hem)>eyes[1].y-depth*.075);
 }
 const lowTemple=[1,.55,.5,.55,1],seated=[0,20,100,45];
 assert.deepEqual(clearBrows(seated,lowTemple,[{x:42,y:53},{x:58,y:53}],65),seated);
});

test('an oblique ball cap cannot be reused as a front or rear silhouette',()=>{
 const oblique=capRaster(100,80,(x,y)=>
  y>=10&&y<59&&x>=45&&x<91||y>=56&&y<67&&x>=2&&x<81?[18,25,42,255]:[0,0,0,0]);
 const rear=capRaster(100,80,(x,y)=>
  y>=10&&y<72&&x>=11&&x<89?[18,25,42,255]:[0,0,0,0]);
 assert.equal(isBallCap({cat:'모자',name:'PA Ball Cap Navy'}),true);
 assert.equal(isBallCap({cat:'모자',name:'그레이 니트 비니'}),false);
 const measured=capAppearance(oblique);
 assert.ok(measured.center>.6);
 assert.deepEqual(measured.color,[18,25,42]);
 assert.equal(capView('front',false,measured),'guide');
 assert.equal(capView('side',false,measured),'guide');
 assert.equal(capView('back',false,measured),'guide');
 assert.equal(capView('back',true,measured),'guide');
 assert.equal(capView('side',true,measured),'photo');
 assert.equal(capView('side',true,{center:1-measured.center}),'mirror');
 assert.equal(capView('front',false,capAppearance(rear)),'photo');
 assert.equal(capView('back',true,capAppearance(rear)),'photo');
});

test('missing views borrow the cap shape without putting front embroidery on the back',()=>{
 const original=capRaster(100,80,(x,y)=>{
  if(y>=28&&y<39&&x>=49&&x<60)return [243,240,228,255];
  if(y>=10&&y<59&&x>=45&&x<91||y>=56&&y<67&&x>=2&&x<81)return [18,25,42,255];
  return [0,0,0,0];
 });
 const front=capRaster(72,54,(x,y)=>x>=4&&x<68&&y>=6&&y<50?[217,217,217,255]:[0,0,0,0]);
 const rear=capRaster(72,54,(x,y)=>{
  const strapOpening=x>=25&&x<46&&y>=36&&y<44;
  return x>=8&&x<64&&y>=6&&y<50&&!strapOpening?[217,217,217,255]:[0,0,0,0];
 });
 const frontPixels=projectCap(original,front,'front'),rearPixels=projectCap(original,rear,'back');
 assert.ok(frontPixels.some((value,i)=>i%4!==3&&value>160));
 assert.ok(rearPixels.every((value,i)=>i%4===3?value===rear.data[i]:value<65));
 assert.equal(rearPixels[4*(38*rear.width+34)+3],0);
 assert.equal(rearPixels[4*(38*rear.width+14)+3],255);
});

function capRaster(width,height,pixel){
 const data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(pixel(x,y),4*(y*width+x));
 return {data,width,height};
}
