import {surface} from '../photo-cutout.js';

// Measured on the g12 cloth mattes in studio coordinates. The extracted
// hood contains pieces of the donor jacket at both ends of its seam.
// Reconstruct only the fold, before a neck or another fabric is underneath.
const cleaned=new WeakMap();
// Cubic Hermite segments with measured tangents (dy/dx) avoid corners
// where the repaired arc meets the original edge.
function curve(x,anchors){
 const i=anchors.findIndex(([u])=>u>=x);
 if(i===0)return anchors[0][1];
 const [a,y,m]=anchors[i-1],[b,z,n]=anchors[i],t=(x-a)/(b-a);
 return y+(z-y)*smooth(t)+(b-a)*t*(1-t)*(m*(1-t)-n*t);
}
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
export function hoodFold(hood,angle){
 if(angle!=='side'&&angle!=='back')return hood;
 const {image,box}=hood;
 if(cleaned.has(image))return cleaned.get(image);
 const [left,top,w,h]=box,canvas=surface(w,h),ctx=canvas.getContext('2d');
 ctx.drawImage(image,0,0,w,h);
 const frame=ctx.getImageData(0,0,w,h),{data}=frame,original=data.slice();
 const at=(x,y)=>4*((y-top)*w+x-left);
 // Use intact fibres on the inside of the same column. A short feather
 // keeps the fold's shading and the centre stitching, with subpixel coverage.
 function edge(x,y,sign,depth){
  const start=sign===1?top:top+h-1;
  const ref=at(x,Math.round(y+sign*depth));
  if(original[ref+3]<235&&sign===1)return;
  for(let row=start;(row-y)*sign<depth;row+=sign){
   const i=at(x,row),d=(row+.5-y)*sign;
   data[i+3]=255*clamp(d+.5);
   if(d<=-.5||original[ref+3]<235)continue;
   const blend=smooth((depth-d)/Math.min(5,depth));
   const shade=sign<0?.59+.41*smooth(d/depth):1+.14*Math.sin(Math.PI*d/depth);
   for(let c=0;c<3;c++){
    const fibre=(original[ref+c]*2+original[ref+c-4]+original[ref+c+4])/4;
    data[i+c]=original[i+c]*(1-blend)+fibre*shade*blend;
   }
  }
 }
 if(angle==='back'){
  // Continue the centre rib into both shoulders instead of copying dark
  // pixels onto the checked wool, which is visible above the hood.
  for(let x=207;x<=350;x++){
   const t=x<278?(278-x)/71:(x-278)/72;
   edge(x,216+(x<278?13.5:12)*smooth(t),1,15);
  }
  // Two stray horizontal threads from the donor sit below the rear fold.
  const hem=[[200,318,1],[245,350,.5],[278,363.5,0],[311,351,-.52],[359,316,-.93]];
  for(let x=200;x<=359;x++)edge(x,curve(x,hem),-1,6);
 }else{
  // The crown must overlap the field collar without raising the neck side.
  const crown=[[289,230,-.53],[321,211,-.34],[338,208,0],[380,215,.22]];
  for(let x=289;x<=380;x++)edge(x,curve(x,crown),1,10);
  // Follow the shoulder roll across the protruding denim seam. End the
  // fold on a rounded tip, above the donor's last loose stitch.
  const roll=[[225,293,-.6],[263,278,-.22],[308,271.5,0],[345,280.8,.57]];
  for(let x=225;x<=345;x++)edge(x,curve(x,roll),-1,10);
  const tip=[[381,325,2.5],[387,339.5,0],[395,337,-.55]];
  for(let x=381;x<=395;x++)edge(x,curve(x,tip),-1,5);
 }
 ctx.putImageData(frame,0,0);
 const result={image:canvas,box};
 cleaned.set(image,result);
 return result;
}
