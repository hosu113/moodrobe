// Width and horizontal offset use the head at the temples. Height and vertical
// offset use crown-to-jaw depth so a shaved head or a ponytail fits independently.
export function hatBox(part,[cx,brow,width,depth]){
 const [left,w,top,h]=part.placement;
 return [cx+left*width,brow+top*depth,w*width,h*depth];
}

// Keep the lowest part of a curved brim above both brows, including its
// descending edges next to the temples. Coordinates are in the upload's pixels.
export function clearBrows(box,hem,eyes,depth){
 const [x,y,w,h]=box,margin=depth*.18;
 const first=Math.max(0,Math.floor((Math.min(...eyes.map(p=>p.x))-margin-x)/w*(hem.length-1)));
 const last=Math.min(hem.length-1,Math.ceil((Math.max(...eyes.map(p=>p.x))+margin-x)/w*(hem.length-1)));
 if(last<first)return box;
 const rim=Math.max(...hem.slice(first,last+1)),brow=Math.min(...eyes.map(p=>p.y))-depth*.13;
 return [x,Math.min(y,brow-h*rim),w,h];
}
function shadeHair(ctx,part,[x,y,w,h],angle){
 const left=Math.max(0,Math.floor(x)),top=Math.max(0,Math.floor(y+h*.42));
 const right=Math.min(ctx.canvas.width,Math.ceil(x+w)),bottom=Math.min(ctx.canvas.height,Math.ceil(y+h*1.08));
 if(right<=left||bottom<=top)return;
 const px=ctx.getImageData(left,top,right-left,bottom-top),p=px.data;
 const reach=h*.065,hem=part.hem;
 ctx.save();
 ctx.globalCompositeOperation='source-atop';
 ctx.fillStyle='#000';
 for(let col=0;col<px.width;col++){
  const u=Math.max(0,Math.min(1,(left+col+.5-x)/w));
  // Keep the eyes, brows and central face in their original lighting.
  if(angle==='front'&&u>.22&&u<.78||angle==='side'&&u<.46)continue;
  const t=u*(hem.length-1),i=Math.min(hem.length-2,Math.floor(t));
  const rim=y+h*(hem[i]+(hem[i+1]-hem[i])*(t-i))-top;
  for(let row=Math.max(0,Math.ceil(rim));row<Math.min(px.height,rim+reach);row++){
   const k=(row*px.width+col)*4;
   if(p[k+3]<80||p[k]>76||p[k]-p[k+2]>16||p[k]-p[k+1]>10)continue;
   ctx.globalAlpha=.18*(1-(row-rim)/reach);
   ctx.fillRect(left+col,top+row,1,1);
  }
 }
 ctx.restore();
}
export function wearHat(ctx,photo,part,box,angle){
 const [x,y,w,h]=box,edge=part.crown;
 shadeHair(ctx,part,box,angle);
 // Tuck the loose crown inside the hat. Keep hair under the brim and in
 // the rear strap opening.
 ctx.save();
 ctx.translate(x,y);
 ctx.scale(w,h);
 ctx.beginPath();
 ctx.moveTo(-.35,-1);
 // Compress the loose hair at either temple until it meets the lower rim.
 // A horizontal cut across the bare head leaves a ledge behind a fitted cap.
 ctx.lineTo(-.35,1.2);
 ctx.bezierCurveTo(-.10,1.16,.015,1.02,.042,.86);
 ctx.lineTo(.042,edge[0][1]);
 for(const [u,v] of edge)ctx.lineTo(u,v);
 ctx.lineTo(.958,edge[edge.length-1][1]);
 ctx.lineTo(.958,.86);
 ctx.bezierCurveTo(.985,1.02,1.10,1.16,1.35,1.2);
 ctx.lineTo(1.35,-1);
 ctx.closePath();
 ctx.clip();
 ctx.clearRect(-.36,-1.01,1.72,2.23);
 ctx.restore();
 ctx.drawImage(photo,x,y,w,h);
}
