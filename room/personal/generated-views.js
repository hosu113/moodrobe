import {cached,loadBitmap,surface} from '../photo-cutout.js';

// This reference describes the composition of the specific source photograph
// used to generate the two reverse views. Never reuse them for another upload.
const reference=Uint8Array.from(atob('/fz8/JwzMFnn/Pz9/Pz87j1NcT6h/f39/f38+opKRV7e/fz9/f39/dNaS5r9/f39/frIiHanqYVwsfL9+WoqLCooKCgpJz7nxyQdJicmJCUlHyCpmSIaISEjIyIhGyCHcR8YICQkIiIgHB9wXyA1IiMjISIgQB1ZWiElIyQiIiIiUCFMVCAlIyMiISEkNzZFdB4gICAgHx8hJi9uwI1xc19eWl1tdILK4rB/ioBxcH+GhLDs/POKhn6McnqAh+39/feNg3y6knqAjfb9/fuYfXjdund9lv39/f2cenbx4Hp5m/39/f2YeoD68Xd9ov39/fyVf4n9+YR7m/z9/PyTep/+/Yt7p/z8+/qee4L7+YV7rPv7+fmogJn584yKzvn59uGWcbbt5ap1oer19NLAq9np6NKivNv0'),c=>c.charCodeAt(0));
const folder='/room/personal/views/';
const directions={
 side:{path:folder+'side.webp',head:{x:389,y:72,width:173,height:185}},
 back:{path:folder+'back.webp',head:{x:408,y:73,width:143,height:162}}
};
const associated=new WeakMap(),checks=new Map();
const front=model=>model?.views?.front||model?.img;

export function sameSourcePhoto(pixels,imageWidth,imageHeight){
 const w=96,h=128,cols=new Uint16Array(w),rows=new Uint16Array(h),gray=new Uint8Array(w*h);
 for(let i=0;i<gray.length;i++){
  const k=4*i;
  gray[i]=Math.round((pixels[k]+pixels[k+1]+pixels[k+2])/3);
  if(gray[i]<176){rows[Math.floor(i/w)]++;cols[i%w]++;}
 }
 const l=cols.findIndex(v=>v>=3),t=rows.findIndex(v=>v>=2);
 const r=cols.findLastIndex(v=>v>=3)+1,b=rows.findLastIndex(v=>v>=2)+1;
 if(r-l<12||b-t<26||Math.abs((r-l)*imageWidth*h/((b-t)*imageHeight*w)-.287)>.03)return false;
 let error=0,outliers=0,count=0;
 // Use the clothing, stance and shoes in the original frame. Two people
 // having a similar face is never a reason to share a generated body view.
 for(let row=5;row<26;row++)for(let col=0;col<12;col++){
  const x0=l+Math.floor(col*(r-l)/12),x1=l+Math.floor((col+1)*(r-l)/12);
  const y0=t+Math.floor(row*(b-t)/26),y1=t+Math.floor((row+1)*(b-t)/26);
  let sum=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)sum+=gray[y*w+x];
  const distance=Math.abs(sum/((x1-x0)*(y1-y0))-reference[row*12+col]);
  error+=distance;count++;if(distance>24)outliers++;
 }
 return error/count<8&&outliers<=count*.075;
}
export async function linkGeneratedViews(model){
 const source=front(model);
 if(!source)return false;
 if(associated.get(model)===source)return true;
 const match=await cached(checks,source,async()=>{
  const image=await loadBitmap(source),ctx=surface(96,128).getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='white';ctx.fillRect(0,0,96,128);ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,96,128);
  return sameSourcePhoto(ctx.getImageData(0,0,96,128).data,image.width,image.height);
 },4);
 if(!match||front(model)!==source)return false;
 associated.set(model,source);return true;
}
export function generatedView(model,angle){
 if(!model||model.views?.[angle]||associated.get(model)!==front(model)||!front(model))return null;
 return directions[angle]||null;
}
export function generatedLimbs(model){
 return model&&front(model)&&associated.get(model)===front(model)?folder+'limbs.webp':'';
}

// Only exposed forearms and calves are in this atlas. Place each on the
// joints measured in the original front photo before drawing clothing.
const limbParts={
 arm:[{tile:[0,0,84,320],first:[46,106],last:[39,291]},{tile:[92,0,84,320],first:[39,99],last:[47,291]}],
 leg:[{tile:[0,334,129,451],first:[70,125],last:[58,405]},{tile:[145,334,129,451],first:[61,125],last:[66,405]}]
};
export function drawGeneratedLimb(ctx,image,type,screenLeft,start,end){
 const {tile,first,last}=limbParts[type][screenLeft?0:1];
 const sx=last[0]-first[0],sy=last[1]-first[1],dx=end.x-start.x,dy=end.y-start.y;
 const length2=sx*sx+sy*sy,scale=(sx*dx+sy*dy)/length2,turn=(sx*dy-sy*dx)/length2;
 ctx.save();ctx.translate(start.x,start.y);ctx.transform(scale,turn,-turn,scale,0,0);
 ctx.drawImage(image,...tile,-first[0],-first[1],tile[2],tile[3]);ctx.restore();
}
let figures;
export function generatedFigure(angle){
 figures??=fetch(folder+'figures.json').then(response=>{
  if(!response.ok)throw Error('AI 방향 사진을 불러오지 못했어요.');
  return response.json();
 }).catch(error=>{figures=null;throw error;});
 return figures.then(byAngle=>byAngle[angle]);
}

