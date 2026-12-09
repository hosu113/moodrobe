// A profile opening follows the front of the chest. A tucked shirt can sit
// behind that edge. Use the photographed cardigan outline to locate its
// opening and continue only the selected shirt's fabric into it.
export function fitProfileOpening(ctx,torso,opening,reference,trimTailFrom){
 const {box,image,joints}=torso,w=ctx.canvas.width,h=ctx.canvas.height;
 const surface=document.createElement('canvas');surface.width=w;surface.height=h;
 const g=surface.getContext('2d',{willReadFrequently:true});
 const read=({image,box})=>{
  g.clearRect(0,0,w,h);g.drawImage(image,...box);return g.getImageData(0,0,w,h).data;
 };
 const shell=read({image,box}),silhouette=read(reference),aperture=read(opening);
 const frame=ctx.getImageData(0,0,w,h),data=frame.data;
 // The photographed shirt has a pointed shirttail below the cardigan's
 // back hem. Keep its shape only when the selected garment has shirt tails.
 if(Number.isFinite(trimTailFrom)){
  for(let x=Math.ceil(trimTailFrom);x<w;x++){
   for(let y=h-1;y>=0;y--){
    const i=4*(y*w+x)+3;
    if(shell[i]>=100)break;
    silhouette[i]=0;
   }
  }
 }
 const collarEnd=(joints?.neck[1]??box[1]+15)+12;
 for(let y=0;y<h;y++){
  const reach=y-collarEnd;
  const row=y*w*4;
  let first=-1,last=-1;
  for(let x=0;x<w;x++)if(data[row+x*4+3]>220){if(first<0)first=x;last=x;}
  for(let x=0;x<w;x++){
   const i=row+4*x;
   if(reach<0){data[i+3]=data[i+3]*aperture[i+3]/255;continue;}
   if(first<0||!silhouette[i+3]||shell[i+3]===255){data[i+3]=0;continue;}
   // At the throat a narrow polo can start well behind the opening.
   // Ease towards its real edge instead of extending a single pixel across it.
   if(x<first&&reach<30){
    const coverage=Math.max(0,Math.min(1,x-first+1+reach*1.5));
    if(!coverage){data[i+3]=0;continue;}
    silhouette[i+3]*=coverage;
   }
   if(x<first||x>last){
    const sample=row+4*(x<first?Math.min(last,first+Math.min(8,first-x)):last);
    for(let c=0;c<3;c++)data[i+c]=data[sample+c];
   }
   data[i+3]=silhouette[i+3];
  }
 }
 ctx.putImageData(frame,0,0);
}
