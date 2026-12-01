// A profile opening follows the front of the chest. A tucked shirt can sit
// behind that edge. Use the photographed cardigan outline to locate its
// opening and continue only the selected shirt's fabric into it.
export function fitProfileOpening(ctx,torso,opening,reference){
 const {box,image,joints}=torso,w=ctx.canvas.width,h=ctx.canvas.height;
 const surface=document.createElement('canvas');surface.width=w;surface.height=h;
 const g=surface.getContext('2d',{willReadFrequently:true});
 const read=({image,box})=>{
  g.clearRect(0,0,w,h);g.drawImage(image,...box);return g.getImageData(0,0,w,h).data;
 };
 const shell=read({image,box}),silhouette=read(reference),aperture=read(opening);
 const frame=ctx.getImageData(0,0,w,h),data=frame.data;
 for(let y=0;y<h;y++){
  const belowCollar=y>=joints.neck[1]+12;
  const row=y*w*4;
  let first=-1,last=-1;
  for(let x=0;x<w;x++)if(data[row+x*4+3]>220){if(first<0)first=x;last=x;}
  for(let x=0;x<w;x++){
   const i=row+4*x;
   if(!belowCollar){data[i+3]=data[i+3]*aperture[i+3]/255;continue;}
   if(first<0||!silhouette[i+3]||shell[i+3]===255){data[i+3]=0;continue;}
   if(x<first||x>last){
    const sample=row+4*Math.min(last,Math.max(first,x));
    for(let c=0;c<3;c++)data[i+c]=data[sample+c];
   }
   data[i+3]=silhouette[i+3];
  }
 }
 ctx.putImageData(frame,0,0);
}
