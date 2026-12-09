import {cached,loadBitmap,surface} from '../photo-cutout.js';

const photos=new Map();
const median=values=>values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)];

// A cut nape has a band of exposed skin ending on the same row across
// its width, with opaque garment material on both sides and below it.
function flatOpening({width:w,height:h,data}){
 const at=(x,y)=>4*(y*w+x);
 const skin=(x,y)=>{
  const k=at(x,y),r=data[k],g=data[k+1],b=data[k+2];
  return data[k+3]>220&&r>45&&r-g>2+r*.048&&r-b>Math.max(13,r*.13)&&g>=b*.96;
 };
 let top=0,left,right;
 for(;top<h*.32;top++){
  left=0;right=w-1;
  while(left<w&&data[at(left,top)+3]<170)left++;
  while(right>left&&data[at(right,top)+3]<170)right--;
  if(right-left>=w*.035)break;
 }
 if(top>=h*.32||right-left>w*.65)return;
 const axes=[];
 for(let y=top+Math.ceil(h*.035);y<=top+h*.08;y+=3){
  let l=0,r=w-1;
  while(l<w&&data[at(l,y)+3]<180)l++;
  while(r>l&&data[at(r,y)+3]<180)r--;
  if(r>l&&r-l<w*.65)axes.push((l+r)/2);
 }
 if(!axes.length)return;
 const cx=Math.round(median(axes)),gap=Math.max(2,Math.round(h*.0045));
 for(let y=top+Math.round(h*.095);y<top+h*.21;y++){
  if(!skin(cx,y)||skin(cx,y+1)||!skin(cx,y-gap)||!skin(cx,y-2*gap))continue;
  // Measure above the candidate edge. Measuring at the lowest skin row
  // would mistake just the flat few pixels at the tip of a curve for a neck.
  const above=y-Math.max(3*gap,Math.round(h*.012));
  if(!skin(cx,above))continue;
  let l=cx,r=cx;
  while(l>1&&skin(l-1,above))l--;
  while(r<w-2&&skin(r+1,above))r++;
  const span=r-l,margin=Math.max(3,Math.round(span*.13));
  if(span<h*.032||span>h*.125||Math.min(cx-l,r-cx)<span*.27||l<margin||r+margin>=w)continue;
  // A patch that borders empty studio is not an opening in the garment.
  const flank=[l-margin,r+margin];
  if(flank.some(x=>data[at(x,y-2*gap)+3]<220||skin(x,y-2*gap)))continue;
  const rows=[];
  for(let x=l+margin;x<=r-margin;x++){
   if(!skin(x,y-gap)||skin(x,y+gap)||data[at(x,y+gap)+3]<220)continue;
   let row=y-gap;
   while(row<y+gap&&skin(x,row+1))row++;
   rows.push(row);
  }
  if(rows.length<(span-2*margin)*.90)continue;
  rows.sort((a,b)=>a-b);
  if(rows[Math.floor(rows.length*.9)]-rows[Math.floor(rows.length*.1)]>Math.max(1,h*.0018))continue;
  return {l,r,y:rows[Math.floor(rows.length/2)],gap};
 }
}

export function softenRearOpening(frame){
 const seam=flatOpening(frame);
 if(!seam)return false;
 const {l,r,y:line,gap}=seam,{width:w,height:h,data}=frame;
 const span=r-l,depth=span*.15,above=Math.max(2,Math.round(span*.19));
 const top=line-above,bottom=Math.min(h-1,Math.ceil(line+depth+span*.24));
 const original=data.slice(top*w*4,(bottom+1)*w*4);
 for(let x=l+1;x<r;x++){
  const u=(2*x-l-r)/span;
  const drop=depth*(1-u*u)**1.3,edge=line+drop;
  for(let y=top+1;y<bottom;y++){
   // Re-map the two strips to their common curved boundary. Sampling
   // within each column preserves the actual lining, stitching and skin.
   const source=y<edge?top+(y-top)*above/(edge-top):line+(y-edge)*(bottom-line)/(bottom-edge);
   const row=Math.floor(source),mix=source-row,k=4*(y*w+x),a=4*((row-top)*w+x),b=a+w*4;
   if(original[a+3]<245||original[b+3]<245||data[k+3]<245)continue;
   const shade=1-.075*(1-u*u)*Math.max(0,1-Math.abs(y-edge+gap*.4)/(gap*1.7));
   for(let c=0;c<3;c++)data[k+c]=shade*(original[a+c]+mix*(original[b+c]-original[a+c]));
  }
 }
 return true;
}

export function rearFittingPhoto(src){
 return cached(photos,src,async()=>{
  const image=await loadBitmap(src),canvas=surface(image.naturalWidth,image.naturalHeight);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
  const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
  if(!softenRearOpening(frame))return src;
  ctx.putImageData(frame,0,0);return canvas.toDataURL('image/png');
 },5);
}
