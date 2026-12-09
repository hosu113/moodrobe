// Follow only the foreground run connected to the selected near leg. A side
// pose estimate can end halfway down wide trousers even with both shoes in frame.
export function profileFeet(scan,points,parser){
 const {width:w,height:h}=scan,near=points[27].visibility>=points[28].visibility?0:1;
 const hip=points[23+near],knee=points[25+near],ankle=points[27+near];
 const sole=Math.max(ankle.y,points[29+near].y,points[31+near].y)*h;
 if(sole>h*.94||knee.y<=0||knee.y<=hip.y||sole-knee.y*h<h*.07)return null;
 const c=document.createElement('canvas'),size=448,s=size/Math.max(w,h);
 c.width=c.height=size;
 const ctx=c.getContext('2d'),dx=(size-w*s)/2,dy=(size-h*s)/2;
 const corner=scan.getContext('2d').getImageData(0,0,1,1).data;
 ctx.fillStyle='rgb('+Array.from(corner.slice(0,3)).join(',')+')';ctx.fillRect(0,0,size,size);
 ctx.drawImage(scan,dx,dy,w*s,h*s);
 let mask,mw,mh;
 parser.segment(c,result=>{
  const background=result.confidenceMasks[0];mw=background.width;mh=background.height;
  mask=Float32Array.from(background.getAsFloat32Array(),v=>1-v);
 });
 const prob=(x,y)=>{
  const u=Math.max(0,Math.min(mw-1,(dx+(x+.5)*s)*mw/size-.5)),v=Math.max(0,Math.min(mh-1,(dy+(y+.5)*s)*mh/size-.5));
  const a=Math.floor(u),b=Math.floor(v),r=Math.min(mw-1,a+1),d=Math.min(mh-1,b+1);
  const tx=u-a,ty=v-b;
  return (1-ty)*(mask[b*mw+a]*(1-tx)+mask[b*mw+r]*tx)+ty*(mask[d*mw+a]*(1-tx)+mask[d*mw+r]*tx);
 };
 const start=Math.round(knee.y*h),leg=(knee.y-hip.y)*h,rows=[];
 let left=Math.round(knee.x*w-leg*.20),right=Math.round(knee.x*w+leg*.20),min=w,max=0;
 for(let y=start;y<h;y++){
  let l=0,best=null,overlap=0;
  for(let x=0;x<=w;x++){
   if(x<w&&prob(x,y)>.55)continue;
   const shared=Math.min(x-1,right)-Math.max(l,left)+1;
   if(x-l>=3&&shared>overlap){best=[l,x-1];overlap=shared;}
   l=x+1;
  }
  if(!best||best[1]-best[0]>Math.min(w*.83,leg*1.5))break;
  [left,right]=best;min=Math.min(min,left);max=Math.max(max,right);rows.push(best);
 }
 const bottom=start+rows.length-1,extra=bottom-sole;
 if(extra<h*.035||extra>h*.30||bottom>=h-1||!rows.length)return null;
 return {left:min,right:max,bottom,start,rows,prob,scale:(bottom-hip.y*h)/(sole-hip.y*h)};
}
