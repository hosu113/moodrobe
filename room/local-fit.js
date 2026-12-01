import {fitReferenceHat,sampleReference} from './portrait.js';
import {looksFor,normalizeSrc} from './common.js';
import {getViews,photoKey} from './fitting.js';
import {cached,productCutout,surface} from './photo-cutout.js';
import {catalogHasView,drawCatalogLayer,prepareNeutralTop,prepareNeutralBottom,prepareNeutralShoes} from './catalog-layers.js';

const order=['하의','신발','상의','아우터','모자','가방'];
const roles={front:'정면',side:'옆면',back:'뒷면'};
const composites=new Map();
const standard=p=>!p.modelId||p.modelId==='sample';
function productPhoto(item,angle){
 const photos=item.photos||[];
 const exact=photos.find(p=>p.role===roles[angle]&&normalizeSrc(p.src));
 return exact?.src||(angle==='front'?normalizeSrc(item.img):'');
}
// Existing directional outfit photos can carry the unchanged pieces exactly.
function companionLook(items,profile,catalog){
 if(!standard(profile))return null;
 const ids=new Set(items.map(i=>i.id)),slots=new Map(items.map(i=>[i.cat,i]));
 const stock=items.filter(i=>catalog.has(i.id));
 if(!stock.length)return null;
 return looksFor(profile.gender).filter(p=>stock.every(i=>p.ids.includes(i.id))&&p.ids.every(id=>{
  const donor=catalog.get(id),selected=slots.get(donor?.cat);
  return selected&&(ids.has(id)||!catalog.has(selected.id));
 })).sort((a,b)=>b.ids.length-a.ids.length)[0]||null;
}
export function localPlan(items,profile,angle,catalog,model,withoutOuter=false){
 const layers=withoutOuter?items.filter(i=>i.cat!=='아우터'):items;
 if(!layers.length)return null;
 const companion=companionLook(layers,profile,catalog);
 if(angle!=='front'){
  if(!standard(profile)&&!normalizeSrc(model?.views?.[angle]))return null;
  if(layers.some(i=>catalog.has(i.id)?!companion&&!(standard(profile)&&i.cat==='모자')&&!catalogHasView(i.id,angle):!productPhoto(i,angle)))return null;
 }
 const useDonor=angle!=='front'&&companion;
 let reference=standard(profile)?sampleReference(profile,angle):normalizeSrc(model?.views?.[angle]||(angle==='front'?model?.img:''));
 if(useDonor)reference=getViews(companion.ids.map(id=>catalog.get(id)),{profile,photos:{}})[angle];
 if(!reference)return null;
 const selected=useDonor?layers.filter(i=>!catalog.has(i.id)):layers;
 return {key:photoKey(items,profile)+'|'+angle+(withoutOuter?'|inner':''),reference,profile,angle,
  layers:order.map(cat=>selected.find(i=>i.cat===cat)).filter(Boolean),catalog,donor:!!useDonor,personal:!standard(profile)};
}
function dimensions(cat,name,profile,angle){
 const side=angle==='side',female=profile.gender==='여성';
 const broad=profile.build==='듬직'&&angle==='front'?1.20:1;
 const cx=side?270:280;
 const sleeve=/반팔|티셔츠|민소매|탱크|나시|카라 티|쇼트 슬리브|short sleeve|t-shirt/i.test(name);
 const shorts=/쇼츠|반바지|shorts/i.test(name),skirt=/치마|스커트|skirt/i.test(name);
 const coat=/코트|트렌치|coat/i.test(name),hood=/후드|패딩|다운|puffer|hood/i.test(name);
 let y,h,w;
 switch(cat){
 case '아우터':y=hood?210:238;h=coat?785:552;w=side?226:(female?401:421);break;
 case '상의':y=female?253:245;h=sleeve?444:523;w=side?207:(female?360:384);break;
 case '하의':y=female?631:651;h=shorts?320:skirt?590:694;w=side?207:skirt?343:301;break;
 case '신발':return {x:side?112:133,y:/부츠|워커|boots?/i.test(name)?1242:1312,w:side?250:298,h:/부츠|워커|boots?/i.test(name)?177:106};
 case '모자':return {x:side?158:198,y:17,w:side?195:162,h:108};
 case '가방':return {x:side?254:358,y:535,w:side?142:165,h:224};
 default:throw Error('옷 종류를 확인해 주세요.');
 }
 w*=broad;return {x:cx-w/2,y,w,h};
}
const outlines={
 '아우터':[[.37,.01],[.63,.01],[.85,.14],[.99,.86],[.86,.93],[.76,.55],[.78,1],[.22,1],[.24,.55],[.14,.93],[.01,.86],[.15,.14]],
 '상의':[[.35,.01],[.65,.01],[.86,.12],[.99,.42],[.82,.49],[.75,.35],[.77,1],[.23,1],[.25,.35],[.18,.49],[.01,.42],[.14,.12]],
 '하의':[[.15,0],[.85,0],[.97,1],[.54,1],[.50,.43],[.46,1],[.03,1]],
 '모자':[[.05,.7],[.13,.3],[.37,.04],[.63,.04],[.85,.24],[.94,.66],[1,.9],[.04,.99]],
 '신발':[[.02,.88],[.09,.57],[.33,.15],[.47,.22],[.53,.08],[.79,.06],[1,.61],[.99,.84],[.53,.98],[.37,.88],[.13,.99]],
 '가방':[[.04,.29],[.27,.22],[.34,.03],[.65,.03],[.77,.21],[.96,.28],[.95,.96],[.05,.96]]
};
function clipFallback(ctx,cat,d){
 const points=outlines[cat];ctx.beginPath();points.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](d.x+x*d.w,d.y+y*d.h));ctx.closePath();ctx.clip();
}
// A flat-lay pullover may have its empty hood standing upright. Compress that
// portion into the collar so the shoulder seam meets the model's shoulders.
function uprightHoodHeight(image){
 if(!image.getContext)return 0;
 const {width:w,height:h}=image;
 const data=image.getContext('2d').getImageData(0,0,w,h).data;
 for(let y=0;y<h*.4;y+=2){
  let left=w,right=-1;
  for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>96){left=Math.min(left,x);right=x;}
  if(right-left>w*.54)return y>h*.10?y:0;
 }
 return 0;
}
function drawProduct(ctx,item,cut,profile,angle){
 const d=dimensions(item.cat,item.name,profile,angle),img=cut.image;
 ctx.save();
 if(!cut.clear)clipFallback(ctx,item.cat,d);
 if(item.cat==='아우터'||item.cat==='상의'){
  // Bring the flat-lay cuffs closer to the wrists while preserving the center print and zipper.
  // Sleeves keep their own photographed proportions; the body and collar share one centre line.
  const hood=angle==='front'&&cut.clear&&/후디|후드티|후드|hood/i.test(item.name)?uprightHoodHeight(img):0;
  const collar=hood?d.h*.075:0;
  const sourceY=y=>hood?(y<collar?hood*y/collar:hood+(img.height-hood)*(y-collar)/(d.h-collar)):y*img.height/d.h;
  for(let y=0;y<d.h;y+=5){
   const t=y/d.h,width=d.w*(hood?1.12:1)*(1-.085*Math.max(0,(t-.26)/.74));
   const sy=sourceY(y);
   const band=Math.min(5,d.h-y);
   ctx.drawImage(img,0,sy,img.width,sourceY(y+band)-sy,d.x+(d.w-width)/2,d.y+y,width,band+.25);
  }
 }else if(item.cat==='신발'&&angle==='front'){
  if(item.pairedFront){
   const half=Math.floor(img.width/2),foot=d.w*.35;
   ctx.drawImage(img,0,0,half,img.height,d.x+8,d.y,foot,d.h);
   ctx.drawImage(img,half,0,img.width-half,img.height,d.x+d.w-foot-8,d.y,foot,d.h);
   ctx.restore();return;
  }
  const pair=img.width/img.height>1.12;
  const sampleWidth=pair?Math.ceil(img.width*.54):img.width;
  const foot=d.w*.35;
  ctx.drawImage(img,0,0,sampleWidth,img.height,d.x+8,d.y,foot,d.h);
  ctx.translate(d.x+d.w-8,d.y);ctx.scale(-1,1);
  ctx.drawImage(img,pair?img.width-sampleWidth:0,0,sampleWidth,img.height,0,0,foot,d.h);
 }else ctx.drawImage(img,d.x,d.y,d.w,d.h);
 ctx.restore();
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
  else if(plan.personal){
   const cut=await productCutout(plan.reference);
   mapBody(ctx,cut.clear?cut.image:base);
  }else ctx.drawImage(base,0,0,560,1440);
  const neutral=!plan.personal&&!plan.donor&&plan.angle==='front';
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
   if(item.cat==='모자'&&!plan.personal&&plan.catalog.has(item.id)&&await fitReferenceHat(ctx,item.id,plan.angle,plan.profile))continue;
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
