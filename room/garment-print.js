import {normalizeSrc} from './common.js';
import {requestAnalysis} from './generation.js';
import {loadBitmap,surface} from './photo-cutout.js';
import {restorePrint,torsoBounds} from './restore-print.js';
import {hoodState} from './garment.js';

export function printReferences(items,state){
 const refs=[];
 for(const item of items){
  if(!['상의','아우터'].includes(item.cat))continue;
  const photos=(item.photos||[]).filter(p=>normalizeSrc(p.src));
  const front=photos.find(p=>p.role==='정면')||photos.find(p=>p.id===item.coverId)||photos[0];
  const src=normalizeSrc(front?.src||item.img);
  if(!src||src.startsWith('/room/closet/')&&!state.userItems?.some(i=>i.id===item.id))continue;
  const detail=photos.find(p=>p.role==='디테일'&&p.src!==src)?.src;
  refs.push({slot:item.cat,src,detail});
 }
 return refs;
}

async function jpeg(src,torso=false,maximum=900){
 const im=await loadBitmap(src);
 const [y,h]=torso?torsoBounds(im.height):[0,im.height];
 const s=Math.min(1,maximum/Math.max(im.width,h));
 const c=surface(Math.max(1,Math.round(im.width*s)),Math.max(1,Math.round(h*s)));
 const ctx=c.getContext('2d');ctx.fillStyle='#d6d3cc';ctx.fillRect(0,0,c.width,c.height);
 ctx.drawImage(im,0,y,im.width,h,0,0,c.width,c.height);
 return c.toDataURL('image/jpeg',.94);
}

export async function verifyOutfit(items,record,signal){
 const angles=['front','side','back'];
 const garments=await Promise.all(items.map(async item=>{
  const photos=(item.photos||[]).filter(p=>normalizeSrc(p.src));
  const src=photos.find(p=>p.role==='정면')?.src||photos.find(p=>p.id===item.coverId)?.src||photos[0]?.src||item.img;
  return {slot:item.cat,name:item.name,hooded:hoodState(item),photo:await jpeg(src,false,480)};
 }));
 const views=Object.fromEntries(await Promise.all(angles.map(async a=>[a,await jpeg(record[a],false,800)])));
 const response=await requestAnalysis('/api/fit-outfit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({garments,views}),signal});
 if(!response.ok)throw Error('착장 대조를 마치지 못했어요.');
 const data=await response.json();
 if(!angles.every(a=>typeof data[a]==='boolean')||data.matches!==angles.every(a=>data[a]))throw Error('착장 대조 결과를 읽을 수 없어요.');
 return angles.filter(a=>!data[a]);
}

// Check only a newly produced front view. Network failures retain the raw
// sheet in the archive, so retrying verification need not buy another image.
export async function verifyGarmentPrint(items,state,front,signal,printTop){
 const refs=printReferences(items,state);
 if(!refs.length)return front;
 const garments=await Promise.all(refs.map(async({slot,src,detail})=>({
  slot,front:await jpeg(src),...(detail&&{detail:await jpeg(detail)})
 })));
 async function review(photo){
  const res=await requestAnalysis('/api/fit-print',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({garments,worn:await jpeg(photo,true)}),signal});
  const data=await res.json().catch(()=>({}));
  if(!res.ok||typeof data.matches!=='boolean')throw Error(data.error||'상품 무늬 확인을 마치지 못했어요. 다시 시도해 주세요.');
  return data;
 }
 const result=await review(front);
 if(result.matches)return front;
 const fix=result.repair,src=Number.isInteger(fix?.index)&&refs[fix.index]?.src;
 if(src){
  const corrected=await restorePrint(front,src,fix,printTop);
  if(corrected&&(await review(corrected)).matches)return corrected;
 }
 throw Object.assign(new Error('상품 사진에 있던 로고나 프린트가 착장과 달라 저장하지 않았어요. 다시 생성할 수 있어요.'),{code:'INVALID_FIT_OUTPUT'});
}

