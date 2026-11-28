import {stylePortrait} from './model-preview.js';
import {defaultProfile} from './common.js';
import {basePhoto,escapeHTML,hairChoices,normalizeSrc} from './common.js';
import {cached,isolate,loadBitmap,surface} from './photo-cutout.js';
import {cardPortrait} from './portrait-matte.js';

const plateTag='#moodrobe-clothing-1', plates=new Map(), portraits=new Map(), jobs=new Map();
const pw=372,ph=920,neck=.148;
let nextJob=0;
const isPersonal=p=>!!p.modelId&&p.modelId!=='sample';
export function identityReference(profile,models,angle='front'){
 if(isPersonal(profile)){
  const model=models.find(m=>m.id===profile.modelId);
  return normalizeSrc(model?.views?.[angle]||(angle==='front'&&model?.img));
 }
 if(angle==='front')return basePhoto(profile);
 // The directional reference set exists only for the default haircut and build.
 if(profile.hair===hairChoices(profile.gender)[1]||profile.build==='듬직')return '';
 return '/room/models/'+(profile.gender==='여성'?'female':'male')+'-fit-'+angle+'.webp';
}
function raster(image,w,h){
 const c=surface(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0,w,h);
 return {c,ctx,p:ctx.getImageData(0,0,w,h)};
}
function bounds(p){
 let left=p.width,right=-1,top=p.height,bottom=-1,count=0;
 for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
  if(p.data[(y*p.width+x)*4+3]<64)continue;
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);count++;
 }
 const w=right-left+1,h=bottom-top+1;
 let box;
 // Some older studio exports have transparent padding around a solid white
 // photo. Remove that padding before sampling the actual background edges.
 if(w>0&&h>0&&(w<p.width||h<p.height)&&count>w*h*.925){
  const inner=new ImageData(w,h);
  for(let y=0;y<h;y++){const start=((top+y)*p.width+left)*4;inner.data.set(p.data.subarray(start,start+w*4),y*w*4);}
  const cut=isolate(inner);
  if(cut){
   const mask=new Uint8Array(p.width*p.height);
   for(let y=0;y<h;y++)mask.set(cut.mask.subarray(y*w,(y+1)*w),(top+y)*p.width+left);
   box={...cut,left:left+cut.left,top:top+cut.top,mask};
  }
 }else box=isolate(p);
 if(!box)throw Error('사진에서 전신 윤곽을 찾을 수 없어요.');
 const rows=[];
 for(let y=box.top;y<box.top+box.height;y++){
  let l=box.left,r=l+box.width-1;
  while(l<=r&&!box.mask[y*p.width+l])l++;
  while(r>=l&&!box.mask[y*p.width+r])r--;
  rows[y]=[l,r];
 }
 return {...box,rows};
}
function skin(d,i){return d[i]>64&&d[i]-d[i+1]>9&&d[i+1]-d[i+2]>3&&d[i]-d[i+2]>22;}
function protectedSkin(d,i,v,u,female){
 if(v<.15)return true;
 if(v<.222){
  if(skin(d,i))return true;
  if(female&&Math.max(d[i],d[i+1],d[i+2])<106)return true;
 }
 return v>.495&&v<.625&&skin(d,i)&&(u<.24||u>.76);
}
function canvasPNG(canvas){return canvas.toDataURL('image/png');}
// A plate is a row-normalized texture for clothing only. It carries no head,
// subject silhouette or placement coordinates into the destination photograph.
async function extractPlate(source){
 if(typeof source==='string'&&source.endsWith(plateTag))return loadBitmap(source.slice(0,-plateTag.length));
 const image=typeof source==='string'?await loadBitmap(source):source;
 const scale=Math.min(1,1200/Math.max(image.width,image.height));
 const {p}=raster(image,Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
 const b=bounds(p),out=surface(pw+1,ph),ctx=out.getContext('2d'),texture=ctx.createImageData(pw+1,ph);
 for(let y=Math.ceil(ph*neck);y<ph;y++){
  const v=(y+.5)/ph,sy=b.top+Math.min(b.height-1,Math.floor(v*b.height));
  const [l,r]=b.rows[sy];
  if(r<=l)continue;
  const end=(y*(pw+1)+pw)*4;
  const width=Math.min(65535,Math.round((r-l+1)/b.height*65535));
  texture.data.set([width>>8,width&255,0,255],end);
  for(let x=0;x<pw;x++){
   const u=(x+.5)/pw,sx=l+Math.floor(u*(r-l+1)),pos=sy*p.width+sx,i=pos*4;
   if(!b.mask[pos]||p.data[i+3]<100)continue;
   if(skin(p.data,i)&&(v<.195&&Math.abs(u-.5)<.26||v>.47&&v<.625&&(u<.19||u>.81)))continue;
   const j=(y*(pw+1)+x)*4;
   texture.data[j]=p.data[i];texture.data[j+1]=p.data[i+1];texture.data[j+2]=p.data[i+2];texture.data[j+3]=255;
  }
 }
 ctx.putImageData(texture,0,0);return out;
}
export async function savedClothing(source){
 const plate=await extractPlate(source);
 return plate.toDataURL('image/png')+plateTag;
}
function plateFor(src){return typeof src==='string'?cached(plates,src,()=>extractPlate(src),6):extractPlate(src);}
function personalArea(w,h,points){
 const c=surface(w,h),ctx=c.getContext('2d');
 ctx.beginPath();points.forEach(([u,v],i)=>i?ctx.lineTo(u*w,v*h):ctx.moveTo(u*w,v*h));ctx.closePath();ctx.fill();
 const d=ctx.getImageData(0,0,w,h).data,mask=new Uint8Array(w*h),rows=[];
 let top=h,end=-1;
 for(let y=0;y<h;y++){
  let l=w,r=-1;
  for(let x=0;x<w;x++){const i=y*w+x;if(d[i*4+3]===255){mask[i]=1;l=Math.min(l,x);r=x;}}
  rows[y]=[l,r];if(r>=l){top=Math.min(top,y);end=y;}
 }
 return {top,height:end-top+1,mask,rows};
}
async function composite(donor,profile,models,angle){
 const ref=identityReference(profile,models,angle);
 if(!ref)throw Error('이 방향의 원본 모델 사진이 필요해요.');
 const model=models.find(m=>m.id===profile.modelId),personal=isPersonal(profile);
 const points=model?.clothingAreas?.[angle],head=model?.protectedHeads?.[angle];
 if(personal&&(!(points?.length>=3)||head?.length!==2))return {src:ref,status:'reference'};
 const original=await loadBitmap(ref);
 const {c,ctx,p}=raster(original,original.width,original.height);
 const headBox=personal?[Math.min(head[0][0],head[1][0])*p.width,Math.min(head[0][1],head[1][1])*p.height,Math.max(head[0][0],head[1][0])*p.width,Math.max(head[0][1],head[1][1])*p.height]:null;
 const area=personal?personalArea(p.width,p.height,points):bounds(p);
 const plate=await plateFor(donor),stride=pw+1,tex=raster(plate,stride,ph).p.data;
 const female=profile.gender==='여성',ratio=y=>{const at=(y*stride+pw)*4;return ((tex[at]<<8)+tex[at+1])/65535;};
 const shoulder=.265,referenceRow=area.rows[area.top+Math.floor(shoulder*area.height)];
 const shoulderRatio=(referenceRow[1]-referenceRow[0]+1)/area.height;
 const donorRatio=ratio(Math.floor(shoulder*ph));
 const scale=donorRatio?Math.min(1.18,Math.max(.85,shoulderRatio/donorRatio)):1;
 for(let y=area.top;y<area.top+area.height;y++){
  const by=(y-area.top+.5)/area.height,v=personal?neck+(1-neck)*by:by;
  if(v<neck)continue;
  const sy=Math.min(ph-1,Math.floor(v*ph)),[l,r]=area.rows[y];
  if(r<l)continue;
  const natural=ratio(sy)*area.height*scale;
  // Fabric may hang outside the reference pose. Keep the original head,
  // shoulders, wrist positions and height as anchors for every garment.
  const width=personal?r-l+1:Math.max(1,Math.min(natural,(r-l+1)*1.55));
  const start=(l+r+1-width)/2,from=Math.max(0,Math.floor(Math.min(l,start))),to=Math.min(p.width-1,Math.ceil(Math.max(r,start+width)));
  for(let x=from;x<=to;x++){
   const pos=y*p.width+x,i=pos*4,originalPixel=p.data[i+3]>30;
   if(personal&&(!area.mask[pos]||x>=headBox[0]&&y>=headBox[1]&&x<=headBox[2]&&y<=headBox[3]))continue;
   const baseU=(x-l+.5)/(r-l+1);
   if(!personal&&originalPixel&&protectedSkin(p.data,i,v,baseU,female))continue;
   const u=(x-start+.5)/width;
   let j=-1;
   if(u>=0&&u<1)j=(sy*stride+Math.min(pw-1,Math.floor(u*pw)))*4;
   if(j<0||tex[j+3]<120){
    if(!personal&&v>.205)p.data[i+3]=0;
    continue;
   }
   if(!personal&&v<.168&&!originalPixel)continue;
   p.data[i]=tex[j];p.data[i+1]=tex[j+1];p.data[i+2]=tex[j+2];
   if(!personal)p.data[i+3]=tex[j+3];
  }
 }
 ctx.putImageData(p,0,0);return {src:canvasPNG(c),status:'locked'};
}
export function identityPortrait(donor,profile,models,angle='front'){
 const ref=identityReference(profile,models,angle);
 if(typeof donor!=='string')return composite(donor,profile,models,angle);
 const model=models.find(m=>m.id===profile.modelId);
 return cached(portraits,JSON.stringify([ref,angle,model?.clothingAreas?.[angle],model?.protectedHeads?.[angle],donor]),()=>composite(donor,profile,models,angle),6);
}
export function identityImage(donor,profile,models,angle='front',alt='',cls='',card=false){
 const id=String(++nextJob);
 jobs.set(id,{donor,profile:{...profile},models,angle,card});
 return '<img data-identity="'+id+'" class="'+escapeHTML(cls)+'" alt="'+escapeHTML(alt)+'" draggable="false"'+(card?' data-card-photo="identity"':'')+'>';
}
export function paintIdentityImages(scope){
 for(const img of scope.querySelectorAll('img[data-identity]')){
  const job=jobs.get(img.dataset.identity);if(!job)continue;
  jobs.delete(img.dataset.identity);
  const {donor,profile,models,angle,card}=job;
  (async()=>{
   const ref=identityReference(profile,models,angle);
   if(!ref){img.alt='이 방향은 모델 원본 사진이 필요해요.';img.dataset.identityStatus='missing';return;}
   const result=await Promise.resolve().then(async()=>identityPortrait(typeof donor==='function'?await donor():donor,profile,models,angle)).catch(err=>({src:ref,status:'reference',reason:err.message}));
   const model=models.find(m=>m.id===profile.modelId);
   const adjusted=isPersonal(profile)?{...defaultProfile,...Object.fromEntries(['skin','height','weight','build'].filter(k=>profile[k]!==model?.originalSettings?.[k]).map(k=>[k,profile[k]]))}:profile;
   const styled=await stylePortrait(result.src,adjusted,ref.includes('-stocky-'));
   const src=card?await cardPortrait(await loadBitmap(styled),false,await loadBitmap(await stylePortrait(ref,adjusted,ref.includes('-stocky-')))):styled;
   if(!img.isConnected)return;
   img.src=src;img.dataset.identityStatus=result.status;
   if(result.status==='reference')img.title=result.reason||'의상 영역을 지정하면 이 사진에 옷을 입힐 수 있어요.';
  })().catch(()=>{img.alt='원본 모델 사진을 표시할 수 없어요.';img.dataset.identityStatus='error';}).finally(()=>{delete img.dataset.cardPhoto;});
 }
}
