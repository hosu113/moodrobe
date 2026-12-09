import {hoodState} from '../garment.js';
import {cached,loadBitmap,productCutout,surface} from '../photo-cutout.js';
import {normalizeSrc} from '../common.js';
import {capAppearance,capView,isBallCap,projectCap} from './cap-textures.js';

const textures=new Map();
const isolatedUploads=new Map();
const signatures=new Map();
const identified=new Map();
let stockList;
const stockRoot='/room/closet/';
const facefreeShoes=new Set(['g21','g22','g23','g24','mg02','f10','f11','f12','fw03','ww03']);
const stockHats=new Set(['g25','g26']);
const role={front:'정면',side:'옆면',back:'뒷면'};
let indexPromise;
function index(){
 return indexPromise??=fetch('/room/personal/textures/texture-index.json').then(r=>{
  if(!r.ok)throw Error('옷감 사진 정보를 불러오지 못했어요.');
  return r.json();
 }).catch(e=>{indexPromise=null;throw e;});
}
export const neutralItems=[
 {id:'g08',cat:'상의',name:'그레이 크루넥 맨투맨',kind:'sweatshirt',img:stockRoot+'g08.webp'},
 {id:'g16',cat:'하의',name:'차콜 스트레이트 슬랙스',kind:'slacks',img:stockRoot+'g16.webp'},
 {id:'g21',cat:'신발',name:'화이트 레더 스니커즈',kind:'sneakers',img:stockRoot+'g21.webp'}
];

function bitmapCanvas(im){
 const c=surface(im.naturalWidth||im.width,im.naturalHeight||im.height);
 c.getContext('2d').drawImage(im,0,0);
 return c;
}
function crop(im,rect){
 const [x,y,w,h]=rect,canvas=surface(Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));
 canvas.getContext('2d').drawImage(im,x,y,w,h,0,0,canvas.width,canvas.height);
 return canvas;
}
async function catalogFront(data,key,file){
 const [atlas,photo]=await Promise.all([loadBitmap('/room/personal/textures/product-masks.webp'),loadBitmap(file)]);
 const {crop:rect,slot}=data.masks[key],cell=256;
 const [x,y,w,h]=rect,scale=Math.min(1,580/Math.max(photo.width*w,photo.height*h));
 const canvas=surface(Math.max(1,Math.round(photo.width*w*scale)),Math.max(1,Math.round(photo.height*h*scale)));
 const ctx=canvas.getContext('2d');
 ctx.drawImage(photo,x*photo.width,y*photo.height,w*photo.width,h*photo.height,0,0,canvas.width,canvas.height);
 ctx.globalCompositeOperation='destination-in';
 ctx.drawImage(atlas,((slot%6)+x)*cell,(Math.floor(slot/6)+y)*cell,w*cell,h*cell,0,0,canvas.width,canvas.height);
 return canvas;
}
function sleeves(item){
 if(!['상의','아우터'].includes(item.cat)||item.kind==='tank'||/나시|탱크|민소매|sleeveless|tank/i.test(item.name))return 'none';
 if(/긴팔|롱슬리브|long.?sleeve/i.test(item.name))return 'long';
 return ['tee','polo'].includes(item.kind)||/반팔|티셔츠|카라 티|short.?sleeve|t-shirt/i.test(item.name)?'short':'long';
}
function sourceFor(item,a){
 const selected=item.photos?.find(p=>p.role===role[a]&&p.src);
 const stock=stockRoot+item.id,stale=selected?.src?.startsWith(stock)&&item.img&&item.img!==stock+'.webp'&&item.img!==item.id+'.webp';
 const src=(!stale&&selected?.src)||(a==='front'?item.img:'');
 return normalizeSrc(src)||(src===item.id+'.webp'?stockRoot+src:'');
}
async function sameView(a,b,strict=false){
 if(a===b)return true;
 if(!a||!b)return false;
 const stamp=src=>cached(signatures,src,async()=>{
  const photo=await loadBitmap(src),ctx=surface(80,80).getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='white';ctx.fillRect(0,0,80,80);ctx.drawImage(photo,0,0,80,80);
  return {ratio:photo.width/photo.height,data:ctx.getImageData(0,0,80,80).data};
 },24);
 const [one,two]=await Promise.all([stamp(a),stamp(b)]);
 if(Math.abs(one.ratio/two.ratio-1)>(strict?.006:.04))return false;
 let changed=0,total=0,max=0;
 for(let i=0;i<one.data.length;i+=4){
  const d=Math.max(...[0,1,2].map(c=>Math.abs(one.data[i+c]-two.data[i+c])));
  if(d>12)changed++;total+=d;max=Math.max(max,d);
 }
 return strict?changed<5&&max<45&&total<80*80:changed<34&&total<80*80*2;
}
export async function matchPhotographedItem(item,angle){
 const src=sourceFor(item,'front');
 if(!src||src===stockRoot+item.id+'.webp')return item;
 const directional=angle!=='front'&&sourceFor(item,angle);
 if(directional&&!await sameView(src,directional))return item;
 const key=JSON.stringify([item.cat,item.name,src]);
 const found=await cached(identified,key,async()=>{
  stockList??=fetch(stockRoot+'catalog.json').then(r=>r.json()).catch(e=>{stockList=null;throw e;});
  const options=(await stockList).filter(i=>i.cat===item.cat&&(i.name===item.name||item.cat==='신발'));
  for(const i of options){
   if(await sameView(src,stockRoot+i.img,true))return {...i,img:stockRoot+i.img};
  }
  return null;
 },24);
 return found||item;
}
function geometry(item,sleeve){
 // Rectangles are normalized to the cutout. The fabric sample is an interior
 // patch, while the other zones include their actual curved hems and cuffs.
 if(item.cat==='하의'){
  return {waist:[.04,0,.92,.22],legLeft:[0,.18,.5,.82],legRight:[.5,.18,.5,.82],fabric:[.19,.27,.16,.20]};
 }
 if(item.cat==='신발')return {foot:[0,0,1,1],fabric:[.35,.53,.25,.21]};
 if(item.cat==='모자')return {crown:[0,0,1,1],fabric:[.36,.37,.24,.20]};
 const margin=sleeve==='short'?.24:sleeve==='none'?.06:.20;
 const end=sleeve==='short'?.43:.98;
 return {torso:[margin,.035,1-2*margin,.965],sleeveLeft:[0,.08,margin+.08,end-.08],
  sleeveRight:[1-margin-.08,.08,margin+.08,end-.08],fabric:[.30,.34,.13,.16]};
}
function garmentBounds(image){
 const ctx=image.getContext('2d'),{width:w,height:h}=image,p=ctx.getImageData(0,0,w,h).data;
 let left=w,top=h,right=-1,bottom=-1,count=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(p[4*(y*w+x)+3]<=64)continue;
  count++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 return count>w*h*.013?[left,top,right-left+1,bottom-top+1]:null;
}
async function isolateUploaded(src,cat){
 const isolated=await productCutout(src,cat==='아우터'?'outer':cat==='상의'?'top':cat==='하의'?'bottom':false);
 // A person wearing a photographed product must never become the model
 // texture. Detect human material locally, then retain only clothing pixels.
 const photo=await loadBitmap(src),scale=Math.min(1,480/Math.max(photo.width,photo.height));
 const preview=surface(Math.max(1,Math.round(photo.width*scale)),Math.max(1,Math.round(photo.height*scale)));
 preview.getContext('2d').drawImage(photo,0,0,preview.width,preview.height);
 const {personParser,faceDetector}=await import('./head-extraction.js');
 const task=await personParser();
 let wearer=false,clothMask=null,checkShoeLining=false;
 task.segment(preview,result=>{
  const cm=result.confidenceMasks,m=cm.map(v=>v.getAsFloat32Array()),n=m[0].length;
  const w=cm[0].width,h=cm[0].height,faceRows=new Uint16Array(h),hairRows=new Uint16Array(h);
  let face=0,limb=0,clothing=0;
  for(let i=0;i<n;i++){
   const row=Math.floor(i/w);
   if(m[3][i]>.72){face++;faceRows[row]++;}
   if(m[1][i]>.7)hairRows[row]++;
   if(m[2][i]>.78)limb++;
   if(m[4][i]>.65)clothing++;
  }
  // A mask can leave only a short strip of exposed face. Use coherent
  // face/hair rows to measure head size at different camera distances.
  const minRow=Math.max(2,w*.02);
  const faceStart=faceRows.findIndex(count=>count>minRow),faceEnd=faceRows.findLastIndex(count=>count>minRow);
  const hairStart=hairRows.findIndex(count=>count>minRow),hairEnd=hairRows.findLastIndex(count=>count>minRow);
  const reliableHair=hairStart>=0&&faceStart>=hairStart&&faceStart-hairEnd<(hairEnd-hairStart+1)*.8;
  const masked=face>n*.0005&&limb>n*.008&&clothing>n*.035&&reliableHair;
  wearer=face>n*.003||limb>n*.035&&clothing>n*.03||masked;
  checkShoeLining=wearer&&cat==='신발'&&isolated.clear&&limb<n*.01&&clothing<n*.025;
  if(!wearer||!['상의','아우터','하의'].includes(cat))return;
  // Never include a second outfit item or a bare limb as substitute fabric.
  // A full body photo is ambiguous when upper and lower pieces touch.
  const headStart=reliableHair?hairStart:faceStart;
  let lastCloth=-1;
  for(let i=0;i<n;i++)if(m[4][i]>.7)lastCloth=Math.max(lastCloth,Math.floor(i/w));
  if(headStart>=0&&lastCloth-faceEnd>4.7*(faceEnd-headStart+1))return;
  if(cat==='하의'&&faceStart>=0)return;
  clothMask=surface(w,h);const ctx=clothMask.getContext('2d'),alpha=ctx.createImageData(w,h);
  for(let i=0;i<n;i++){
   if(m[4][i]<.62||m[2][i]>.14||m[3][i]>.08||m[1][i]>.12)continue;
   alpha.data[i*4+3]=Math.round(255*Math.min(1,(m[4][i]-.62)/.25));
  }
  ctx.putImageData(alpha,0,0);
 });
 if(checkShoeLining)wearer=(await faceDetector()).detect(preview).detections.length>0;
 if(wearer){
  if(!clothMask)throw Error('착용한 사람과 옷을 구분하기 어려워요. 옷 한 벌만 나온 상품 사진을 선택해 주세요.');
  const ctx=preview.getContext('2d');ctx.globalCompositeOperation='destination-in';ctx.drawImage(clothMask,0,0,preview.width,preview.height);
  const rect=garmentBounds(preview);if(rect)return crop(preview,rect);
  throw Error('착용 사진에서 옷을 분리하기 어려워요. 옷만 나온 상품 사진을 선택해 주세요.');
 }
 if(!isolated.clear)throw Error('옷의 테두리를 찾기 어려워요. 옷 한 벌과 배경이 구분되는 사진을 선택해 주세요.');
 return isolated.image;
}
function fittedHood(image){
 // Keep a flat-lay hood at the collar, below the wearer's real head.
 const hood=Math.round(image.height*.27),low=Math.max(2,Math.round(hood*.40));
 const c=surface(image.width,image.height-hood+low),ctx=c.getContext('2d');
 ctx.drawImage(image,0,0,image.width,hood,0,0,c.width,low);
 ctx.drawImage(image,0,hood,image.width,image.height-hood,0,low,c.width,c.height-low);
 return c;
}
function uploadCollar(item){
 const style=String(item.kind||'')+' '+String(item.name||'');
 if(hoodState(item))return [.38,.62,.18];
 if(/blazer|브이넥|블레이저|v-neck/i.test(style))return [.38,.62,.19];
 if(/tank|민소매|나시|탱크/i.test(style))return [.31,.69,.14];
 return [.40,.60,.062];
}
function openCollar(image,[left,right,depth]){
 const c=bitmapCanvas(image),ctx=c.getContext('2d');
 ctx.save();ctx.scale(c.width,c.height);ctx.globalCompositeOperation='destination-out';
 ctx.beginPath();ctx.moveTo(left,0);ctx.lineTo(right,0);
 ctx.bezierCurveTo(right,depth*.6,(left+right)/2+.035,depth,(left+right)/2,depth);
 ctx.bezierCurveTo((left+right)/2-.035,depth,left,depth*.6,left,0);
 ctx.closePath();ctx.fill();ctx.restore();return c;
}
function fabricView(image,panel,neckline,angle){
 const c=surface(image.width,image.height),ctx=c.getContext('2d');
 ctx.drawImage(panel,0,0,c.width,c.height);
 let silhouette=image;
 if(neckline){
  // A back yoke is continuous under the nape. A front buttoned V or lapel
  // must not leave a deep V-shaped window on the back of the jacket.
  silhouette=bitmapCanvas(image);
  const mask=silhouette.getContext('2d'),[l,r]=neckline;
  const w=c.width,h=c.height,alpha=mask.getImageData(0,0,w,h).data;
  const left=Math.round(l*w),right=Math.round(r*w);
  for(let x=left;x<right;x++){
   let first=0;while(first<h*.48&&alpha[(first*w+x)*4+3]<140)first++;
   if(first===0||first>=h*.48)continue;
   const t=(x-left)/(right-left),fade=Math.min(1,t/.12,(1-t)/.12);
   const start=first*(1-(angle==='back'?.73:.46)*fade);
   mask.fillRect(x,start,1,first-start+1);
  }
 }
 ctx.globalCompositeOperation='destination-in';ctx.drawImage(silhouette,0,0);
 return c;
}
async function capTexture(image,angle,directed){
 const pixels=image.getContext('2d').getImageData(0,0,image.width,image.height);
 const appearance=capAppearance(pixels),view=capView(angle,directed,appearance);
 if(view==='photo')return {image,capCenter:appearance.center};
 if(view==='mirror'){
  const flipped=surface(image.width,image.height),ctx=flipped.getContext('2d');
  ctx.translate(image.width,0);ctx.scale(-1,1);ctx.drawImage(image,0,0);
  return {image:flipped,capCenter:1-appearance.center};
 }
 const guide=bitmapCanvas(await loadBitmap('/room/portraits/fitted-hat-g25-'+angle+'.webp'));
 const ctx=guide.getContext('2d'),mask=ctx.getImageData(0,0,guide.width,guide.height);
 mask.data.set(projectCap(pixels,mask,angle,appearance));
 ctx.putImageData(mask,0,0);
 return {image:guide,hatTemplate:'g25'};
}
async function prepare(item,a){
 const data=await index(),id=item.id,stockPath=stockRoot+id+'.webp';
 const front=sourceFor(item,'front'),stock=!front||front===stockPath;
 let directed=a==='front'?'':sourceFor(item,a);
 if(directed&&await sameView(front,directed))directed='';
 let image,originalProduct,hatTemplate,capCenter,inferred=false,singleLeg=false,source='product';
 const upper=['상의','아우터'].includes(item.cat),hood=hoodState(item);
 const collar=stock&&data.neckline[id]||uploadCollar(item);
 if(stock&&!directed&&facefreeShoes.has(id)){
  image=bitmapCanvas(await loadBitmap('/room/studio-fit/shoe-'+id+'-'+a+'.webp'));
 }else if(stock&&stockHats.has(id)&&(!directed||directed===stockRoot+id+'-detail.webp')){
  image=bitmapCanvas(await loadBitmap('/room/portraits/fitted-hat-'+id+'-'+a+'.webp'));
  source='worn-headwear';
 }else if(stock&&!directed&&item.cat==='하의'&&a!=='front'&&data.masks[id]){
  // The directional trouser and skirt photos end at the cloth hem. The
  // model's ankles, hands and shoes are separate from these garment assets.
  image=bitmapCanvas(await loadBitmap('/room/studio-fit/lower-'+id+'-'+a+'.webp'));
  singleLeg=a==='side'&&item.kind!=='skirt';
 }else if(stock&&data.masks[id]&&(!directed||directed===stockRoot+id+'-detail.webp'&&data.masks[id+'-'+a])){
  const key=a==='back'&&data.masks[id+'-back']?id+'-back':id;
  image=await catalogFront(data,key,key===id?stockPath:stockRoot+id+'-detail.webp');
  if(item.kind==='hoodie'&&key===id)image=fittedHood(image);
  if(a!=='front'&&key===id){
   const [file,rect]=data.panels[id][a];
   const panel=crop(await loadBitmap('/room/studio-fit/'+file),rect);
   image=fabricView(image,panel,data.neckline[id],a);inferred=true;source='directional-fabric';
  }
 }else{
  const src=directed||front;
  if(!src)throw Error('피팅에 쓸 상품 사진을 등록해 주세요.');
  image=await cached(isolatedUploads,item.cat+'|'+src,()=>isolateUploaded(src,item.cat),12);
  if(isBallCap(item)){
   ({image,hatTemplate,capCenter}=await capTexture(image,a,Boolean(directed)));
   if(hatTemplate){inferred=true;source='directional-cap';}
  }
  if(upper||item.cat==='하의')originalProduct=image;
  if(upper&&!directed){
   image=openCollar(image,collar);
   if(hood)image=fittedHood(image);
  }
  if(a!=='front'&&!directed&&!hatTemplate){
   const zone=geometry(item,sleeves(item)).fabric;
   const rect=zone.map((v,i)=>v*(i%2?image.height:image.width));
   image=fabricView(image,crop(image,rect),upper?collar:null,a);inferred=true;source='front-fabric';
  }
 }
 const sleeve=sleeves(item),zones=geometry(item,sleeve);
 const [l,r,dep]=collar;
 const neckline=[(l+r)/2,l,r,hood&&a!=='back'?dep*.48:dep];
 return {image,originalProduct,hatTemplate,capCenter,zones,neckline,sleeve,singleLeg,kind:item.kind||item.cat,
  openFront:item.cat==='아우터'&&a==='front',inferred,source};
}
export function garmentTexture(item,angle='front'){
 if(!Object.hasOwn(role,angle))return Promise.reject(Error('지원하지 않는 착장 방향이에요.'));
 const key=JSON.stringify([item.id,item.cat,item.kind,item.name,item.revision||'',angle,sourceFor(item,'front'),sourceFor(item,angle)]);
 return cached(textures,key,()=>prepare(item,angle),24);
}
