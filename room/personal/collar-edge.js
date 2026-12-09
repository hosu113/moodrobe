// The studio camera uses a 560 × 1440 frame. Refine the garment before
// registering it on the wearer, so the face and the throat never enter the filter.
export function finishCollar(ctx,angle,top,outer,hasDonor=false){
 if(angle!=='side'&&angle!=='back')return;
 const side=angle==='side',x0=side?160:116,y0=156;
 const frame=ctx.getImageData(x0,y0,side?236:330,166),{data,width:w,height:h}=frame;
 const at=(x,y)=>4*(y*w+x);
 // Clean small openings in the cream strap.
 // Sample a neighbouring line of the same fabric, never the garment underneath.
 if(side&&top==='f06'&&!outer){
  const [left,right,from,to]=[313,337,284,294];
  for(let py=from;py<=to;py++)for(let px=left;px<=right;px++){
   const i=at(px-x0,py-y0);
   if(data[i+3]>190)continue;
   const ref=at(px-x0,py-3-y0);
   if(data[ref+3]>235&&data[ref+2]>198)data.copyWithin(i,ref,ref+4);
  }
 }
 // Two high rear collars contain a notch or isolated spots from the
 // photographed hair at the centre. Bridge only that part of the collar
 // between the intact left and right folds, preserving the seam below it.
 if(!side&&(outer==='ww01'||outer==='fw01')){
  const padded=outer==='ww01',left=padded?254:275,right=padded?321:333;
  const base=padded?217:246,depth=padded?33:12;
  if(hasDonor&&!padded){
   // The stock blazer also has a translucent halo wider than the notch.
   for(let x=250;x<=351;x++){
    const ref=at(x-x0,base+3-y0);
    for(let y=base-14;y<=base+1;y++){
     const i=at(x-x0,y-y0);
     if(y<base-1)data[i+3]=0;
     else if(data[ref+3]>220)for(let c=0;c<3;c++)data[i+c]=data[ref+c];
    }
   }
  }
  for(let px=left+1;px<right;px++){
   const t=(px-left)/(right-left),seam=base+(padded?2.2:0)*Math.sin(Math.PI*t);
   for(let py=base-10;py<=base+depth;py++){
    const i=at(px-x0,py-y0);
    const row=Math.max(py,base+2)-y0;
    const a=at(left-x0,row),b=at(right-x0,row);
    if(data[a+3]<225||data[b+3]<225)continue;
    const fade=Math.min(1,(px-left)/10,(right-px)/10,(base+depth-py)/(padded?9:5));
    for(let c=0;c<3;c++)data[i+c]+=fade*(data[a+c]*(1-t)+data[b+c]*t-data[i+c]);
    data[i+3]+=fade*(255*Math.max(0,Math.min(1,py+1-seam))-data[i+3]);
   }
  }
 }
 // Stock layers already contain their own neck and may have a translucent
 // transition. Only apply the fabric repairs above to those photographs.
 if(hasDonor){ctx.putImageData(frame,x0,y0);return;}
 const edge=new Float32Array(w).fill(h);
 for(let x=0;x<w;x++){
  for(let y=0;y<h-8;y++){
   const i=at(x,y);
   if(data[i+3]<125||data[i+4*w+3]<140||data[i+12*w+3]<150)continue;
   edge[x]=y+1-data[i+3]/255-(y?data[i-4*w+3]/255:0);
   break;
  }
 }
 // Reject narrow spikes and detached matte traces, then give each column
 // fractional coverage. Large departures are real collar tips or lapels.
 const line=edge.slice();
 for(let x=6;x<w-6;x++){
  const samples=edge.slice(x-6,x+7).sort(),median=samples[6];
  if(median>=h-10)continue;
  if(edge[x]<median-4&&samples[10]-median<7)line[x]=median;
 }
 for(let x=7;x<w-7;x++){
  const start=line[x];
  if(start>=h-10)continue;
  let sum=0,weight=0;
  for(let dx=-7;dx<=7;dx++){
   const v=line[x+dx],k=8-Math.abs(dx);
   if(Math.abs(v-start)>12||v>=h-8)continue;
   sum+=v*k;weight+=k;
  }
  const px=x+x0;
  let seam=sum/weight;
  // The track jacket matte has a two-pixel remnant of the studio hair
  // above its right shoulder stripe.
  if(side&&outer==='f01'&&px>=308&&px<=330){
   seam=Math.max(seam,270+(px-308)*.34-y0);
  }
  // The cable knit swatch ends in two square steps on the back of the neck.
  // Follow its ribbed band up to the point where the shoulder rolls down.
  if(side&&top==='g13'&&(!outer||outer==='g05')&&px>=270&&px<=321){
   const t=(px-270)/51;
   const band=231-32*t+17*t*t+15*t**6;
   const mix=Math.min(1,(px-270)/8,(321-px)/8);
   seam+=mix*(band-y0-seam);
  }
  const cable=side&&top==='g13'&&(!outer||outer==='g05')&&px>=210&&px<=350;
  if(cable&&outer&&px>322&&px<350){
   // Ease the two fabrics into one shoulder rather than leaving the vertical
   // boundary where the cardigan's opening mask ends.
   const t=(px-322)/28;
   seam=231-y0+49*t-7*t*(1-t)*(1-2*t);
  }
  const end=Math.min(h-1,Math.ceil(Math.max(seam,edge[x]))+(cable?11:5));
  let source=Math.min(end,Math.max(0,Math.ceil(seam)+(cable?8:2)));
  while(source<end&&data[at(x,source)+3]<240)source++;
  const ref=at(x,source);
  if(data[ref+3]<200){
   for(let y=0;y<Math.floor(seam)-1;y++)data[at(x,y)+3]=0;
   continue;
  }
  for(let y=0;y<=end;y++){
   const i=at(x,y),alpha=Math.max(0,Math.min(1,y+1-seam));
   if(!alpha){data[i+3]=0;continue;}
   const fringe=y<seam+2.5&&(data[i+3]<225||data[i]-data[i+2]>data[ref]-data[ref+2]+12);
   const hole=cable&&y>=seam&&data[i+3]<250;
   const residue=cable&&y<seam+10&&data[i]<data[ref]-14;
   if(hole||residue||fringe||y<edge[x]){
    for(let c=0;c<3;c++)data[i+c]=data[ref+c];
   }
   if(hole||y<=Math.max(edge[x],seam)+1)data[i+3]=255*alpha;
  }
 }
 ctx.putImageData(frame,x0,y0);
}
