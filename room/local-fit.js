import {drawProduct,productPhoto} from './product-layer.js';
import {fitReferenceHat,sampleReference} from './portrait.js';
import {looksFor} from './common.js';
import {getViews,photoKey} from './fitting.js';
import {cached,productCutout,surface} from './photo-cutout.js';
import {catalogHasView,drawCatalogLayer,prepareNeutralTop,prepareNeutralBottom,prepareNeutralShoes} from './catalog-layers.js';

const order=['하의','신발','상의','아우터','모자','가방'];

const composites=new Map();
const standard=p=>!p.modelId||p.modelId==='sample';
// Existing directional outfit photos can carry the unchanged pieces exactly.
function companionLook(items,profile,catalog){
 const ids=new Set(items.map(i=>i.id)),slots=new Map(items.map(i=>[i.cat,i]));
 const stock=items.filter(i=>catalog.has(i.id));
 if(!stock.length)return null;
 return looksFor(profile.gender).filter(p=>stock.every(i=>p.ids.includes(i.id))&&p.ids.every(id=>{
  const donor=catalog.get(id),selected=slots.get(donor?.cat);
  return selected&&(ids.has(id)||!catalog.has(selected.id));
 })).sort((a,b)=>b.ids.length-a.ids.length)[0]||null;
}
export function localPlan(items,profile,angle,catalog,withoutOuter=false){
 if(!standard(profile))return null;
 const layers=withoutOuter?items.filter(i=>i.cat!=='아우터'):items;
 if(!layers.length)return null;
 const companion=companionLook(layers,profile,catalog);
 if(angle!=='front'){
  if(layers.some(i=>catalog.has(i.id)?!companion&&i.cat!=='모자'&&!catalogHasView(i.id,angle):!productPhoto(i,angle)))return null;
 }
 const useDonor=angle!=='front'&&companion;
 let reference=sampleReference(profile,angle);
 if(useDonor)reference=getViews(companion.ids.map(id=>catalog.get(id)),{profile,photos:{}})[angle];
 if(!reference)return null;
 const selected=useDonor?layers.filter(i=>!catalog.has(i.id)):layers;
 return {key:photoKey(items,profile)+'|'+angle+(withoutOuter?'|inner':''),reference,profile,angle,
  layers:order.map(cat=>selected.find(i=>i.cat===cat)).filter(Boolean),catalog,donor:!!useDonor};
}
function mapBody(ctx,image){
 const source=surface(560,1440),s=source.getContext('2d',{willReadFrequently:true});
 const scale=Math.min(560/image.width,1440/image.height);
 const w=image.width*scale,h=image.height*scale;s.drawImage(image,(560-w)/2,(1440-h)/2,w,h);
 const {data}=s.getImageData(0,0,560,1440);let top=0,bottom=1439;
 function visible(y){let n=0;for(let x=0;x<560;x++)if(data[(y*560+x)*4+3]>110)n++;return n>8}
 while(top<1439&&!visible(top))top++;while(bottom>top&&!visible(bottom))bottom--;
 const factor=1388/Math.max(1,bottom-top+1);
 ctx.drawImage(source,280-280*factor,27-top*factor,560*factor,1440*factor);
}
export function composeLocal(plan,base){
 return cached(composites,plan.key,async()=>{
  const c=surface(560,1440),ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';
  if(plan.donor)mapBody(ctx,base);
  else ctx.drawImage(base,0,0,560,1440);
  const neutral=!plan.donor&&plan.angle==='front';
  const outer=plan.layers.find(i=>i.cat==='아우터');
  if(neutral&&plan.layers.some(i=>i.cat==='신발'))prepareNeutralShoes(ctx);
  if(neutral&&plan.layers.some(i=>i.cat==='상의'))prepareNeutralTop(ctx,plan.profile);
  for(const item of plan.layers){
   const clipped=!!outer&&item.cat==='상의'&&plan.angle==='front';
   ctx.save();
   if(clipped){
    ctx.beginPath();ctx.moveTo(196,226);ctx.lineTo(364,226);ctx.lineTo(397,420);
    ctx.lineTo(389,682);ctx.lineTo(170,682);ctx.lineTo(162,420);ctx.closePath();ctx.clip();
   }
   try{
   if(item.cat==='모자'&&plan.catalog.has(item.id)&&await fitReferenceHat(ctx,item.id,plan.angle,plan.profile))continue;
   if(plan.catalog.has(item.id)&&await drawCatalogLayer(ctx,item,plan.angle,plan.profile))continue;
   const src=productPhoto(item,plan.angle);
   if(!src)throw Error('이 방향의 상품 사진을 추가해 주세요.');
   const cut=await productCutout(src,item.cat==='신발');
   if(neutral&&item.cat==='하의')await prepareNeutralBottom(ctx,plan.profile,/쇼츠|반바지|치마|스커트|shorts|skirt/i.test(item.name));
   drawProduct(ctx,item,cut,plan.profile,plan.angle);
   }finally{ctx.restore();}

  }
  return c;
 },4);
}
