import {loadBitmap,surface} from './photo-cutout.js';

const middle=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const clamp=n=>Math.max(0,Math.min(1,n));
const luma=(r,g,b)=>.299*r+.587*g+.114*b;
const pointValue=v=>Number.isFinite(v)&&v>=0&&v<=1;
function rectangle(box){
 return Array.isArray(box)&&box.length===4&&box.every(pointValue)&&box[2]-box[0]>.012&&box[3]-box[1]>.012;
}
function inQuad(x,y,quad){
 let inside=false;
 for(let i=0,j=3;i<4;j=i++){
  const [a,b]=quad[i],[c,d]=quad[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }
 return inside;
}

export function torsoBounds(h){return [Math.floor(h*.15),Math.ceil(h*.51)];}

// Transfer only contrasting ink from the original product onto a verified
// blank, visible fabric panel. Preserve target fabric shading, jacket and ties.
export async function restorePrint(front,reference,repair,printTop=0){
 if(!repair||!rectangle(repair.source)||!rectangle(repair.target)||
  !Array.isArray(repair.visible)||repair.visible.length!==4||
  !repair.visible.every(p=>Array.isArray(p)&&p.length===2&&p.every(pointValue))||
  !['light','dark'].includes(repair.ink))return null;
 const [worn,product]=await Promise.all([loadBitmap(front),loadBitmap(reference)]);
 const w=worn.width,h=worn.height,[y0,torsoH]=torsoBounds(h);
 const [sx,sy,sr,sb]=repair.source,[tx,ty,tr,tb]=repair.target;
 const x=Math.round(tx*w),y=y0+Math.round(ty*torsoH);
 const dw=Math.min(w-x,Math.round((tr-tx)*w)),dh=Math.min(h-y,Math.round((tb-ty)*torsoH));
 if(dw<5||dh<4)return null;
 const source=surface(dw,dh).getContext('2d',{willReadFrequently:true});
 source.drawImage(product,sx*product.width,sy*product.height,(sr-sx)*product.width,(sb-sy)*product.height,0,0,dw,dh);
 const ink=source.getImageData(0,0,dw,dh).data;
 const canvas=surface(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(worn,0,0);
 const patch=ctx.getImageData(x,y,dw,dh),cloth=patch.data;
 const productTone=[[],[],[]],fabricTone=[[],[],[]],visible=new Uint8Array(dw*dh);
 for(let row=0;row<dh;row++)for(let col=0;col<dw;col++){
  const pt=row*dw+col,i=pt*4;
  if(ink[i+3]<230)continue;
  for(let c=0;c<3;c++)productTone[c].push(ink[i+c]);
  if(y+row<printTop||cloth[i+3]<245||!inQuad((x+col+.5)/w,(y-y0+row+.5)/torsoH,repair.visible))continue;
  visible[pt]=1;for(let c=0;c<3;c++)fabricTone[c].push(cloth[i+c]);
 }
 if(fabricTone[0].length<12||productTone[0].length<24)return null;
 const paper=productTone.map(middle),fabric=fabricTone.map(middle);
 const polarity=repair.ink==='light'?1:-1;
 let applied=0;
 for(let pt=0;pt<visible.length;pt++){
  if(!visible[pt])continue;
  const i=pt*4,dr=ink[i]-paper[0],dg=ink[i+1]-paper[1],db=ink[i+2]-paper[2];
  const contrast=polarity*luma(dr,dg,db);
  if(contrast<=13)continue;
  // A lighter cord, zipper or different panel should stay in front.
  const distance=Math.max(...fabric.map((v,c)=>Math.abs(v-cloth[i+c])));
  const weight=clamp((41-distance)/17)*clamp((contrast-13)/15);
  if(!weight)continue;
  cloth[i]+=dr*weight;cloth[i+1]+=dg*weight;cloth[i+2]+=db*weight;applied++;
 }
 if(applied<8||applied>fabricTone[0].length*.65)return null;
 ctx.putImageData(patch,x,y);return canvas.toDataURL('image/png');
}

