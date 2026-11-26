// Cutouts are registered against the actual studio photographs, on a 100 × 300
// full-frame coordinate grid. The source WebP's alpha supplies the outside
// silhouette; the paths separate overlapping garments, hands and collars.
const outer = (donor,slit,leftCuff,rightCuff,hem,neck=48) => {
  const [lx,rx,lEnd,rEnd]=slit;
  return {donor,type:'outer',front:[
    [0,neck,40,neck,...lx, lEnd,hem,30,hem,30,leftCuff-3,18,leftCuff+1,0,leftCuff+1],
    [100,neck,60,neck,...rx,rEnd,hem,70,hem,70,rightCuff-3,82,rightCuff+1,100,rightCuff+1]
  ],neck,cuff:(leftCuff+rightCuff)/2,hem};
};
const inner=(donor,neck,waist,cuff,front)=>({donor,type:'top',neck,hem:waist,cuff,front:[front]});
const bottom=(donor,hem,waist,front,skin=false)=>({donor,type:'bottom',hem,waist,skin,front:[front]});
const shoes=(donor,heel,left,right)=>({donor,type:'shoe',hem:heel,front:[left,right]});
const hat=(donor,front,lower)=>({donor,type:'hat',hem:lower,front:[front]});
const layers={
 g01:outer('coat',[[42,62,45.7,145,46.3,194],[59,62,56,145,56.7,194],46,57],151,151,205,49),
 g02:outer('puffer',[[40,63,45,77,46,144],[60,63,56,77,58.2,144],46,58.5],152,152,150,48),
 g03:outer('m-guest',[[40,63,49.8,107,49.8,141],[60,63,50.3,107,50.3,141],48,52],149,149,160,49),
 g04:outer('field',[[41,61,46.8,81,47.6,151],[59,61,55.3,81,55.5,151],47.8,55.5],151,151,159,48),
 g05:outer('m-family',[[41,60,44,88,44.7,145],[60,60,56.8,90,56.8,145],44.7,56.8],150,150,154,46),
 g06:outer('m-trucker',[[41.3,61,44.9,74,46.7,141],[59.5,61,54.9,74,54.8,141],46.3,56.1],155,155,149,51),
 f01:outer('w-campus',[[40,63,46.6,75,45,123],[60,63,54.4,76,56.2,123],45,56.2],151,151,133,55),
 f02:outer('w-denim',[[40,63,47,67,45.8,118],[60.1,63,55.6,67,54.7,118],45.5,55.1],151,151,125.5,55),
 f03:outer('w-knit',[[41,67,42.1,77,40.5,133],[58.6,67,57.9,77,60,133],40,60.2],153,153,139,57),
 fw01:outer('w-interview',[[42,62,48,96,49.3,111],[57,62,52.5,96,51.6,111],49,52],149.4,149.4,151,53),
 ww01:outer('w-winter',[[39,63,43.8,76,43.7,132],[61,63,55.4,76,57.4,132],43.4,57.7],152.5,152.5,141.8,52),
 g12:inner('campus',44,158,157,[0,45,39,44,42,49,50,57,58,49,60,44,100,45,100,157,75,157,70,156,69,159,31,159,29,156,24,158,0,158]),
 g14:inner('m-polo',48,151,99,[0,49,39,48,43,53,50,59,57,54,60,49,100,49,100,98,76,99.4,69,99,69.4,150.5,30.5,150.5,30.5,99,23,99.3,0,98]),
 mg01:inner('m-talk',44,119,147,[0,44,41,44,46,51,50,56,54,51,59,44,100,44,100,147,70,147,69,141,68,118.3,60,120.3,44,120.5,32,117.5,31,139,28.5,147.7,0,147.7]),
 fw04:inner('w-talk',54,116.5,151,[0,55,41,53,46,60,50,67,55,59,59,53,100,55,100,151,70.5,151,68.5,146,66.5,115,61,116.8,50,117.4,40,116.8,34,115,33.4,144,30.5,151,0,151]),
 fw05:inner('w-guest',53,113,150,[0,54,40,52,45,57,50.5,64,56,55,60,52,100,54,100,150,70,151,67.4,143,65,112.8,34,113.2,32.5,142,29,151,0,151]),
 f04:inner('w-summer',55,117,79,[0,55,40,55,44,59.5,50,60.3,56,59.5,59,55,100,55,100,78.6,71,80.2,65.1,79,65.2,117.1,52.5,119,36,117.2,36.1,80,30,79.6,0,77]),
 g15:bottom('puffer',274,151,[30.4,150.8,69.8,150.8,69.7,169,70.4,272.4,56.5,274,50,188,47,219,45.5,273.2,30,273.2,30.8,171]),
 g16:bottom('m-talk',279,120,[30.8,118.2,43,120.7,60,120.6,68.8,117.8,69.1,144,70,156,69.1,170,71.1,178,73,280.4,56.3,280.4,50.1,177.2,47.6,280.2,28.8,280.3,28.8,177,30.7,169,31.3,155,31,142]),
 g17:bottom('m-layer',279,156,[32,157,41,157.9,44,159.3,57.2,159.5,60,157.7,68.3,157,68.6,171,71.7,279.2,51.4,279.4,50.4,180,48,279.2,28.6,279.2,30.4,172]),
 g18:bottom('field',271,160,[29.5,160.2,70.4,160.2,70.3,169,74,171.5,75.5,258,69.2,270.1,54.8,270.1,51,180,46.5,270.7,31.7,270.1,25.8,258,25.4,174.2,30.5,169]),
 g19:bottom('m-polo',277,151,[30.5,152,68.6,152,68.1,171,72,178,74,270,65,277.3,55.4,277,50.8,192,48.1,266,45.1,277.5,34.6,277.6,28,272,26.4,180,31,171],true),
 g20:bottom('campus',279,159,[30.3,159.8,69.9,159.8,69.4,175,72.6,177,74,279.3,52.1,279.6,50.2,184,48.2,279.6,27.1,279,27.4,178.2,30.5,173.8]),
 f07:bottom('w-summer',280,121,[33.2,119.5,45,122.1,54,122,66.1,119.6,69.6,136.5,70.2,149,69.6,163.8,76.3,177.4,76,280.8,52.4,281,50.5,181,48.5,281,27.3,280.6,26.8,174,30,160,29.9,146]),
 f08:bottom('w-guest',278,114,[35,113.4,65,113.4,69.1,143,68.5,166.5,73.2,168,84,249,85,268,65,278.8,53.2,279,50,265,47.3,279,31,279,15,267,15.5,247,25.2,168.5,31,166.1,31.3,144],true),
 f09:bottom('w-talk',278,117,[34,115.7,44,117.7,55,117.8,65,115.7,68,142,68.3,166.5,71.8,170.6,73,278.8,52.2,279.1,50.2,184,48.2,279.1,27.6,278.7,27.6,172,31.6,165.1,31.8,141]),
 g21:shoes('m-polo',295,[27,276.5,35.7,275.7,43.7,277.1,45,297,26,297],[52.8,277.1,62,275.4,70.2,276.5,72,297,52,297]),
 g22:shoes('m-talk',296,[26.5,286,32.8,280,39,280.1,45.5,279,48,279.7,47.5,297.6,25,297.6],[52.1,279.7,56.4,279,62.2,280.3,67.8,279.5,72.6,287,73.5,297.6,52,297.6]),
 g23:shoes('puffer',291,[26,280,31,273.2,36,273,43,273,46.3,274,47.5,293,25,293],[53.4,274,57,273.6,65.4,272.6,71.4,274.5,74,293,53,293]),
 g24:shoes('field',291,[27.6,279,32.1,269.7,40,270.8,45.8,269.2,47,293.5,25.5,293.5],[53.6,269.1,61.5,270.5,68.7,268.9,72.3,279.2,73,293.5,53,293.5]),
 mg02:shoes('m-guest',295,[26,284,30.4,275.4,37.3,276.3,45.1,274.9,47.2,296.3,25,296.3],[52.7,275.2,60,276.2,67.1,274.9,73,284,74,296.3,52.3,296.3]),
 f10:shoes('w-campus',289,[29,280,33.8,274.8,39.6,273.9,46.6,276.4,49.7,291,28.6,291],[50.3,276.8,55.2,274.2,64,273.4,68.5,276,72,291,50.1,291]),
 f11:shoes('w-guest',289,[35,284,41,276.1,44,275,47.7,276,49,279.2,49.9,291,34.8,291],[50.2,279.2,52.4,276,56.6,275,60,276.3,66,284,66.2,291,50.2,291]),
 f12:shoes('w-knit',289,[30.6,280.6,35,277.8,41.7,278.7,46.5,281,47.6,291,28.8,291],[52.6,281,57.4,278.4,62.6,278.4,67.6,280.1,70,291,52,291]),
 fw03:shoes('w-talk',289,[31.2,282.5,35.7,278.1,41.8,278.5,47.3,278.2,49.7,291,29.2,291],[51.4,278.6,57.6,278.2,64.6,277.9,69.3,282.6,72,291,50.6,291]),
 ww03:shoes('w-winter',289,[28.6,285,31.6,272.6,37.4,273.6,45.3,272.8,48.5,291,27.3,291],[51.3,273.4,57.4,273,65.8,272.8,71.4,283.3,72,291,51.2,291]),
 g25:hat('coat',[34,7,66,7,66,23,60.3,24.5,55,20.5,50.2,19.3,45,20.5,40,24,35,25],24),
 g26:hat('m-trucker',[34,4,67,4,66,24.4,61,24.4,58,20.6,55.1,17.9,48,16.8,43.7,18.7,39.1,22.9,35,25.4],25)
};

// Open jackets hide much of their underlying shirt. Those shirts use their
// full garment photograph through the same fitting path as a user-added piece.
const sourceImages=new Map();
function photograph(donor,angle){
 const src='/room/looks/'+donor+'/'+angle+'.webp';
 if(!sourceImages.has(src))sourceImages.set(src,new Promise((resolve,reject)=>{
  const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>{sourceImages.delete(src);reject(new Error('착장 이미지를 읽을 수 없어요.'));};img.src=src;
 }));
 if(sourceImages.size>16)sourceImages.delete(sourceImages.keys().next().value);
 return sourceImages.get(src);
}
function path(ctx,points){
 ctx.moveTo(points[0],points[1]);
 for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
 ctx.closePath();
}
function blit(ctx,img,polygon,xScale,yScale,targetX,sourceX,targetY,sourceY,fromY=0,toY=300){
 ctx.save();
 ctx.translate(targetX,targetY);ctx.scale(xScale,yScale);ctx.translate(-sourceX,-sourceY);
 ctx.beginPath();path(ctx,polygon);ctx.clip();
 if(fromY||toY!==300){ctx.beginPath();ctx.rect(0,fromY,100,toY-fromY);ctx.clip();}
 ctx.drawImage(img,0,0,100,300);ctx.restore();
}
const modest=(a,b,t)=>Math.max(a,Math.min(b,t));
function frontLayer(ctx,img,m,profile,legs){
 const female=profile.gender==='여성',stocky=profile.build==='듬직';
 const wider=stocky?(female?1.23:1.21):1;
 const waist=(female?122:129)+(stocky?2:0);
 if(m.type==='bottom'){
  // Retain the original hands at the sides of the waistband and upper thigh.
  // The donor supplies the full lower legs, including bare skin for skirts/shorts.
  ctx.save();ctx.translate(50,0);ctx.scale(wider,1);ctx.translate(-50,0);
  ctx.beginPath();path(ctx,[29,waist,71,waist,75,146,74,162,78,174,92,174,92,278.5,8,278.5,8,174,22,174,26,162,25,146]);ctx.clip();ctx.clearRect(-20,0,140,300);ctx.restore();
  const xStretch=({campus:1.17,'m-talk':1.22,'m-layer':1.2,'m-polo':1.2,'w-summer':1.19,'w-talk':1.21,field:1.02,puffer:1.09,'w-guest':1.04}[m.donor]||1.12)*wider;
  const sy=(279.9-waist)/(m.hem-m.waist);
  if(legs)drawBareLegs(ctx,legs,profile);
  const garmentEnd=m.donor==='m-polo'?199:m.donor==='w-guest'?265.2:300;
  for(const p of m.front)blit(ctx,img,p,xStretch,sy,50,50,waist,m.waist,0,garmentEnd);
 }else if(m.type==='shoe'){
  const sourceTop=Math.min(...m.front.flatMap(p=>p.filter((_,i)=>i%2)));
  const targetTop=m.donor==='field'||m.donor==='w-winter'?271.1:278.1;
  const sy=(295-targetTop)/(m.hem-sourceTop);
  if(!cleanShoes.has(ctx))ctx.clearRect(3,280.5,94,19.5);
  m.front.forEach((p,i)=>{
   const xs=p.filter((_,n)=>n%2===0),lo=Math.min(...xs),hi=Math.max(...xs);
   const destination=50+(i?1:-1)*(female?13.5:14.3)*(stocky?1.1:1);
   const center=m.donor==='m-polo'?[41.5,58.4][i]:m.donor==='w-guest'?[45,54.9][i]:(lo+hi)/2;
   const sx=m.donor==='w-guest'?1.47:modest(.81,1.3,20/(hi-lo));
   blit(ctx,img,p,sx,sy,destination,center,295,m.hem);
  });
 }else if(m.type==='hat'){
  for(const p of m.front)blit(ctx,img,p,1.22,1.17,50,50,23.5,m.hem);
 }else{
  const targetNeck=female?54:48;
  const targetCuff=m.cuff<103?(m.cuff<85?84:99):151;
  const sy=(targetCuff-targetNeck)/(m.cuff-m.neck);
  const sx=({ 'm-trucker':1.15,'w-knit':1.16,'w-family':1.16,'w-guest':1.16,'w-campus':1.13,'w-denim':1.12,'w-interview':1.17,'w-winter':1.05,'w-summer':1.29,'w-talk':1.23,'m-polo':1.24,field:1.02,puffer:1.01}[m.donor]||1.1)*wider;
  for(const p of m.front){
   if(m.type==='top'&&m.hem<135&&m.cuff>130){
    // A tucked shirt joins the actual waistband even when the donor's torso is shorter.
    const join=waist+1,tail=(targetCuff-join)/(m.cuff-m.hem);
    blit(ctx,img,p,sx,(join-targetNeck)/(m.hem-m.neck),50,50,targetNeck,m.neck,0,m.hem+.35);
    blit(ctx,img,p,sx,tail,50,50,join,m.hem,m.hem,300);
   }else blit(ctx,img,p,sx,sy,50,50,targetNeck,m.neck);
  }
 }
}
const cleanShoes=new WeakSet();
function drawBareLegs(ctx,img,profile){
 const female=profile.gender==='여성',stocky=profile.build==='듬직';
 // These are the actual neutral-model calves (or the polo look's exposed
 // knees and shins). Sample the left/right legs separately so ankles meet shoes.
 const samples=female?[[37.5,49.5,44.2],[51,62.4,55.3]]:[[33,48.6,41.5],[51.5,67.2,58.5]];
 const sourceTop=female?253:200,sourceBottom=female?274:267.5;
 for(const [number,[left,right,anchor]] of samples.entries()){
  const foot=50+(number?1:-1)*(female?13.5:14.3)*(stocky?1.1:1);
  const xScale=(female?1.38:1.19)*(stocky?1.09:1);
  const top=female?190:179,bottom=284;
  ctx.drawImage(img,left/100*img.width,sourceTop/300*img.height,(right-left)/100*img.width,(sourceBottom-sourceTop)/300*img.height,
   foot+(left-anchor)*xScale,top,(right-left)*xScale,bottom-top);
 }
}
export async function prepareNeutralBottom(ctx,profile,shortHem=false){
 const female=profile.gender==='여성',stocky=profile.build==='듬직';
 const start=Math.floor((female?(stocky?121:118):stocky?127:125)*4.8),end=Math.ceil(279.4*4.8);
 const pixels=ctx.getImageData(0,start,560,end-start),a=pixels.data;
 for(let y=0;y<pixels.height;y++)for(let x=0,k=2240*y;x<560;x++,k+=4){
  if(!a[k+3])continue;
  const r=a[k],g=a[k+1],b=a[k+2],row=(y+start)/4.8;
  if((row>176&&row<273)||(r<112&&g<114&&b<123&&Math.abs(r-g)<14&&Math.abs(g-b)<19))a[k+3]=0;
 }
 ctx.putImageData(pixels,0,start);
 if(shortHem){
  const legs=await photograph(female?'w-denim':'m-polo','front');
  ctx.save();ctx.scale(5.6,4.8);drawBareLegs(ctx,legs,profile);ctx.restore();
 }
}
export function prepareNeutralShoes(ctx){
 const start=1292,pixels=ctx.getImageData(0,start,560,1440-start),a=pixels.data;
 for(let y=0;y<pixels.height;y++)for(let k=y*2240,end=k+2240;k<end;k+=4){
  if(y+start>=1342||(Math.min(a[k],a[k+1],a[k+2])>90&&Math.abs(a[k]-a[k+2])<21))a[k+3]=0;
 }
 ctx.putImageData(pixels,0,start);cleanShoes.add(ctx);
}
// Only the app's neutral front references wear the calibrated grey T-shirt.
// Preserve real neck and lower-arm pixels. Continue the exposed upper arms
// under shorter sleeves using skin sampled independently from each forearm.
export function prepareNeutralTop(ctx,profile){
 const female=profile.gender==='여성',stocky=profile.build==='듬직';
 const w=560,h=1440,top=238,bottom=stocky?664:female?608:636;
 const pixels=ctx.getImageData(0,top,w,bottom-top);
 const a=pixels.data;
 for(let y=0;y<pixels.height;y++){
  const screenY=(top+y)*300/h;
  for(let x=0,k=4*y*w;x<w;x++,k+=4){
   if(!a[k+3])continue;
   const r=a[k],g=a[k+1],b=a[k+2];
   if(r-g>12||r-b>14)continue;
   // Keep the dark hair near the neckline and the trousers at the waist.
   if(screenY<61&&Math.max(r,g,b)<89)continue;
   if(screenY>(female?118:125)&&Math.max(r,g,b)<77)continue;
   a[k+3]=0;
  }
 }
 ctx.putImageData(pixels,0,top);
 const skinY=stocky?535:503;
 for(const side of [-1,1]){
  const cx=280+side*(stocky?180:148);
  const sample=ctx.getImageData(Math.round(cx-4),skinY,9,14).data;
  const skin=[];
  for(let k=0;k<sample.length;k+=4)if(sample[k+3]>150&&sample[k]-sample[k+1]>12)skin.push([sample[k],sample[k+1],sample[k+2]]);
  if(!skin.length)continue;
  const rgb=skin.reduce((s,p)=>s.map((v,j)=>v+p[j]),[0,0,0]).map(v=>Math.round(v/skin.length));
  ctx.save();ctx.translate(280,0);ctx.scale(side*(stocky?1.18:1),1);
  const g=ctx.createLinearGradient(103,0,173,0);
  g.addColorStop(0,'rgb('+rgb.map(v=>Math.round(v*.85)).join(',')+')');
  g.addColorStop(.68,'rgb('+rgb.join(',')+')');g.addColorStop(1,'rgb('+rgb.map(v=>Math.round(v*.96)).join(',')+')');
  ctx.fillStyle=g;ctx.globalCompositeOperation='destination-over';
  ctx.beginPath();ctx.moveTo(112,358);ctx.bezierCurveTo(118,331,142,329,149,367);
  ctx.bezierCurveTo(157,397,163,459,163,493);ctx.lineTo(157,515);ctx.lineTo(123,515);
  ctx.bezierCurveTo(119,475,103,423,107,392);ctx.closePath();ctx.fill();ctx.restore();
 }
}
export function catalogHasView(id,angle){
 return angle==='front'&&Object.hasOwn(layers,id);
}
export async function drawCatalogLayer(ctx,item,angle,profile){
 if(!catalogHasView(item.id,angle))return false;
 const m=layers[item.id],img=await photograph(m.donor,angle);
 const legs=m.skin?await photograph(profile.gender==='여성'?'w-denim':'m-polo','front'):null;
 ctx.save();ctx.scale(560/100,1440/300);
 try{frontLayer(ctx,img,m,profile,legs);}finally{ctx.restore();}
 return true;
}
