import {hoodState} from './garment.js';
import {normalizeSrc} from './common.js';
const roles={front:'정면',side:'옆면',back:'뒷면'};
export function productPhoto(item,angle){
 const photos=item.photos||[];
 const exact=photos.find(p=>p.role===roles[angle]&&normalizeSrc(p.src));
 return exact?.src||(angle==='front'?normalizeSrc(item.img):'');
}
function dimensions(item,profile,angle){
 const {cat,name}=item;
 const side=angle==='side',female=profile.gender==='여성';
 const broad=profile.build==='듬직'&&angle==='front'?1.20:1;
 const cx=side?270:280;
 const sleeve=/반팔|티셔츠|민소매|탱크|나시|카라 티|쇼트 슬리브|short sleeve|t-shirt/i.test(name);
 const shorts=/쇼츠|반바지|shorts/i.test(name),skirt=/치마|스커트|skirt/i.test(name);
 const coat=/코트|트렌치|coat/i.test(name),hood=hoodState(item)??/패딩|다운|puffer/i.test(name);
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
export function drawProduct(ctx,item,cut,profile,angle){
 const d=dimensions(item,profile,angle),img=cut.image;
 ctx.save();
 if(!cut.clear)clipFallback(ctx,item.cat,d);
 if(item.cat==='아우터'||item.cat==='상의'){
  // Bring the flat-lay cuffs closer to the wrists while preserving the center print and zipper.
  // Sleeves keep their own photographed proportions; the body and collar share one centre line.
  const hood=angle==='front'&&cut.clear&&hoodState(item)?uprightHoodHeight(img):0;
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
