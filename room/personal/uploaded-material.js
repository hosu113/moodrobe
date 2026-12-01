import {surface} from '../photo-cutout.js';

const clamp=(v,l,r)=>Math.max(l,Math.min(r,v));
const middle=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];

function contours(image){
 const w=image.width,h=image.height,pixels=image.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
 const left=new Int32Array(h).fill(w),right=new Int32Array(h).fill(-1),bottom=new Int32Array(w).fill(-1);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(pixels[(y*w+x)*4+3]<132)continue;
  left[y]=Math.min(left[y],x);right[y]=x;bottom[x]=y;
 }
 return {w,h,pixels,left,right,bottom};
}
function levelHem(image){
 const {w,h,bottom}=contours(image),slopes=[];
 // Compare matching locations on both front panels. Sleeve cuffs, the
 // central opening and rounded side vents do not define the waistline.
 for(let x=Math.ceil(w*.26);x<w*.43;x++){
  const other=w-x-1;
  if(bottom[x]>=h*.58&&bottom[other]>=h*.58)slopes.push((bottom[other]-bottom[x])/(other-x));
 }
 if(slopes.length<5)return image;
 const slope=middle(slopes);
 if(Math.abs(slope)<.055||Math.abs(slope)>.42||slopes.filter(s=>Math.abs(s-slope)<.075).length<slopes.length*.70)return image;
 const angle=-Math.atan(slope),cs=Math.abs(Math.cos(angle)),sn=Math.abs(Math.sin(angle));
 const out=surface(Math.ceil(w*cs+h*sn),Math.ceil(w*sn+h*cs)),ctx=out.getContext('2d');
 ctx.translate(out.width/2,out.height/2);ctx.rotate(angle);ctx.drawImage(image,-w/2,-h/2);
 const rows=contours(out),l=Math.min(...rows.left),r=Math.max(...rows.right),t=rows.right.findIndex(x=>x>=0),b=Math.max(...rows.bottom);
 if(t<0)return image;
 const result=surface(r-l+1,b-t+1);result.getContext('2d').drawImage(out,l,t,result.width,result.height,0,0,result.width,result.height);return result;
}
function opening(image,cx,shoulder,hip,halfWidth){
 const w=image.width,h=image.height,out=surface(w,h),ctx=out.getContext('2d');
 // The uploaded cloth itself occludes this aperture. Its zipper can be
 // closed, partly open, or open all the way to the hem.
 ctx.beginPath();ctx.moveTo(cx-halfWidth*.58,0);ctx.lineTo(cx+halfWidth*.58,0);
 ctx.quadraticCurveTo(cx+halfWidth,shoulder,cx+halfWidth*.94,hip);
 ctx.lineTo(cx+halfWidth*.94,h);ctx.lineTo(cx-halfWidth*.94,h);
 ctx.lineTo(cx-halfWidth*.94,hip);ctx.quadraticCurveTo(cx-halfWidth,shoulder,cx-halfWidth*.58,0);ctx.fill();
 return out;
}
// Register one photographic garment in its own coordinates. A single mesh
// carries its entire placket, both sleeves, hood and hem onto the wearer.
export function frontMaterial(source,item,texture){
 let image=levelHem(source);
 let rows=contours(image);
 if(rows.w<12||rows.h<16)return null;
 function shoulderLine({w,h,left,right}){
  let y=0;while(y<h*.48&&right[y]-left[y]<w*.74)y++;
  return clamp(y+h*.012,h*.095,h*.44);
 }
 let shoulder=shoulderLine(rows);
 if(/후드|후디|hood/i.test(item.name+' '+(item.kind||''))&&shoulder>rows.h*.27){
  // A flat product photo may show a raised hood. Fold its height down
  // behind the real head, preserving the body and the photographed print.
  const hood=Math.round(shoulder-rows.h*.09),fold=Math.round(rows.h*.085);
  const eased=surface(rows.w,rows.h-hood+fold),ctx=eased.getContext('2d');
  ctx.drawImage(image,0,0,rows.w,hood,0,0,rows.w,fold);
  ctx.drawImage(image,0,hood,rows.w,rows.h-hood,0,fold,rows.w,rows.h-hood);
  image=eased;rows=contours(image);shoulder=shoulderLine(rows);
 }
 const {w,h,left,right,bottom}=rows,row=clamp(Math.round(shoulder),0,h-1),cx=(left[row]+right[row])/2;
 const width=right[row]-left[row];if(width<w*.50)return null;
 const lower=[];for(let x=Math.ceil(w*.25);x<w*.75;x++)if(bottom[x]>h*.55)lower.push(bottom[x]);
 const hem=lower.length?middle(lower):h*.96;
 const coat=/트렌치|롱.?코트|코트|long.?coat/i.test(item.name+' '+(item.kind||''));
 const cropped=/크롭|cropped/i.test(item.name);
 const hip=shoulder+(hem-shoulder)/(coat?1.68:cropped?.86:item.cat==='아우터'?1.12:1.08);
 const joints={neck:[cx,shoulder-(hip-shoulder)*.17]};
 for(const [name,sign] of [['left',-1],['right',1]]){
  const at=(y,inset)=>{const yy=clamp(Math.round(y),0,h-1);return (sign<0?left[yy]:right[yy])-sign*inset;};
  const shoulderX=at(shoulder,w*.048),elbowY=shoulder+(hem-shoulder)*.49;
  const long=texture.sleeve==='long',cuffRows=[];
  for(let x=Math.round(w*(sign<0?.035:.78));x<Math.round(w*(sign<0?.22:.965));x++)
   if(bottom[x]>=hem*.60)cuffRows.push(bottom[x]);
  const wristY=long&&cuffRows.length?middle(cuffRows):shoulder+(hip-shoulder)*1.09;
  const wx=long?at(Math.min(wristY-h*.028,h*.91),w*.075):shoulderX+sign*w*.085;
  joints[name+'Shoulder']=[shoulderX,shoulder];
  joints[name+'Elbow']=[long?at(elbowY,w*.085):(shoulderX+wx)*.5,elbowY];
  joints[name+'Wrist']=[wx,wristY];
  joints[name+'Hip']=[cx+sign*width*.26,hip];
  joints[name+'Knee']=[cx+sign*width*.26,hip+(hip-shoulder)*.84];
  joints[name+'Ankle']=[cx+sign*width*.26,hip+(hip-shoulder)*1.69];
 }
 let openRows=0,total=0;
 for(let y=Math.floor(h*.30);y<h*.80;y+=2){
  const i=(y*w+Math.round(cx))*4;
  if(right[y]-left[y]<w*.55)continue;
  total++;if(rows.pixels[i+3]<90)openRows++;
 }
 return {image,box:[0,0,w,h],joints,hem,cat:item.cat,angle:'front',uploaded:true,
  openFront:item.cat==='아우터'&&total>0&&openRows>total*.43,
  openingImage:item.cat==='아우터'?opening(image,cx,shoulder,hip,width*.46):undefined};
}

export function shapeFor(item,texture){
 const type=item.name+' '+(item.kind||'');
 if(item.cat==='하의'){
  if(/치마|스커트|skirt/i.test(type))return 'f08';
  if(/반바지|쇼츠|버뮤다|shorts/i.test(type))return 'g19';
  if(/카고|cargo/i.test(type))return 'g18';
  if(/치노|chino/i.test(type))return 'g17';
  if(/와이드|트랙|조거|스트링|wide|track|jogger/i.test(type))return item.gender==='여성'?'f09':'g20';
  if(/데님|청바지|denim|jeans/i.test(type))return item.gender==='여성'?'f07':'g15';
  return item.gender==='여성'?'f09':'g16';
 }
 if(item.cat==='상의'){
  if(texture.sleeve==='none')return 'f06';
  if(texture.sleeve==='short')return /카라|폴로|polo/i.test(type)?'g14':'g11';
  if(/후드|후디|hood/i.test(type))return 'g12';
  return /맨투맨|sweatshirt/i.test(type)?'g08':/셔츠|shirt/i.test(type)?'g07':'g09';
 }
 if(/패딩|다운|누빔|퀼팅|puff|down|quilt/i.test(type))return 'g02';
 if(/코트|트렌치|coat/i.test(type))return 'g01';
 if(/크롭|cropped/i.test(type)){
  if(/데님|트러커|denim/i.test(type))return 'f02';
  if(/가디건|카디건|cardigan/i.test(type))return 'f03';
  return 'f01';
 }
 if(/가디건|카디건|cardigan/i.test(type))return 'g05';
 if(/데님|트러커|denim|trucker/i.test(type))return 'g06';
 return /블레이저|정장|blazer/i.test(type)?'g03':'g04';
}

function fabricPixel(rows,x,y){
 const {w,h,pixels,left,right}=rows,l=left[y],r=right[y],guard=clamp(Math.ceil(w*.012),1,6);
 x=clamp(Math.round(x),Math.min(r,l+guard),Math.max(l+guard,r-guard));
 const solid=col=>col>=l&&col<=r&&pixels[(y*w+col)*4+3]>195;
 if(solid(x)&&solid(x-guard)&&solid(x+guard))return (y*w+x)*4;
 for(let d=1;d<=r-l;d++){
  for(const col of [x-d,x+d])if(solid(col-guard)&&solid(col+guard)&&solid(col))return (y*w+col)*4;
 }
 return (Math.min(h-1,y)*w+clamp(x,l,r))*4;
}
function sampleFabric(rows,x,y,rgb){
 const {w,h,pixels}=rows;
 const xx=clamp(x,0,w-1),yy=clamp(y,0,h-1);
 const a=Math.floor(xx),b=Math.floor(yy),dx=xx-a,dy=yy-b,k=(b*w+a)*4;
 if(a+1<w&&b+1<h&&pixels[k+3]>220&&pixels[k+7]>220&&pixels[k+w*4+3]>220&&pixels[k+w*4+7]>220){
  for(let c=0;c<3;c++)rgb[c]=(pixels[k+c]*(1-dx)+pixels[k+4+c]*dx)*(1-dy)+(pixels[k+w*4+c]*(1-dx)+pixels[k+w*4+4+c]*dx)*dy;
 }else{
  const best=fabricPixel(rows,xx,Math.round(yy));
  for(let c=0;c<3;c++)rgb[c]=pixels[best+c];
 }
}

// Closed flat-lays lack the slope of a worn shoulder and can have extended
// sleeves. Register their actual product surface to the closest worn shape;
// use only its alpha. All print, quilting, seams and colours come from the
// uploaded image. A closed zipper stays closed on the fitted body.
export function closedMaterial(native,reference,templateId){
 const input=contours(native.image),target=contours(reference.image);
 const {w,h,pixels:alpha}=target,out=surface(w,h),ctx=out.getContext('2d'),frame=ctx.createImageData(w,h);
 const data=frame.data,outer=native.cat==='아우터',box=reference.box;
 const neckX=(reference.joints.neck[0]-box[0])/box[2]*w;
 const neckY=(reference.joints.neck[1]-box[1])/box[3]*h;
 const shoulder=(reference.joints.leftShoulder[1]-box[1])/box[3]*h;
 const collar=clamp(neckY+h*(templateId==='g03'?.115:.035),h*.04,h*.31);
 const sourceShoulder=native.joints.leftShoulder[1],sourceH=input.h;
 const neckWidth=w*.14;
 const hemRows=[];
 for(let x=Math.round(w*.24);x<w*.38;x++)for(const col of [x,w-x-1]){
  if(target.bottom[col]>h*.48)hemRows.push(target.bottom[col]);
 }
 const hem=hemRows.length?middle(hemRows):h-1;
 const open=native.openFront;
 const targetTones=fabricTones(alpha);
 const sample=new Float32Array(3);
 const sourceEndAt=(x,y)=>{
  // Studio shadows under a flat lay can survive background removal. Stop
  // inside its fabric before mapping the last row to a photographed hem.
  const col=clamp(Math.round(x),0,input.w-1),end=input.bottom[col];
  if(end<0)return y;
  const inset=Math.max(2,Math.ceil(sourceH*.015));
  let last=Math.max(0,end-inset);
  const light=(at)=>.25*input.pixels[at]+.60*input.pixels[at+1]+.15*input.pixels[at+2];
  const fabric=light((Math.max(0,last-inset*3)*input.w+col)*4);
  while(last>end-inset*5&&last>0&&light((last*input.w+col)*4)>fabric+38)last--;
  return Math.min(y,last);
 };
 const edge=(rows,y,center,sign)=>{
  let x=clamp(Math.round(center),0,rows.w-1);
  while(x>rows.left[y]&&x<rows.right[y]&&rows.pixels[(y*rows.w+x)*4+3]<110)x+=sign;
  return x;
 };
 for(let y=0;y<h;y++){
  const l=target.left[y],r=target.right[y];if(l>=r)continue;
  for(let x=l;x<=r;x++){
   const i=4*(y*w+x),across=Math.abs(x-neckX)/w;
   const curve=collar-h*.048*Math.min(1,((x-neckX)/neckWidth)**2);
   let a=alpha[i+3];
   if(outer&&!open&&Math.abs(x-neckX)<w*.24&&y>curve&&y<hem)
    a=Math.max(a,clamp(Math.min(y-curve,hem-y)*220,0,255));
   if(!a)continue;
   const sleeve=clamp((across-.23)/.11,0,1);
   const sourceEnd=native.hem+(sourceH-1-native.hem)*sleeve;
   const targetEnd=hem+(h-1-hem)*sleeve;
   // Crop length and cuff length are independent on a real jacket.
   const mapped=y<shoulder?y/Math.max(1,shoulder)*sourceShoulder:
    sourceShoulder+(sourceEnd-sourceShoulder)*(y-shoulder)/Math.max(1,targetEnd-shoulder);
   let sy=clamp(Math.round(mapped),0,sourceH-1);
   while(sy>0&&input.right[sy]-input.left[sy]<3)sy--;
   if(input.right[sy]-input.left[sy]<3)continue;
   const spine=native.joints.neck[0],left=x<neckX;
   const edgeX=left?input.left[sy]:input.right[sy],targetEdge=left?l:r;
   let sx=spine+(edgeX-spine)*clamp((x-neckX)/(targetEdge-neckX||1),0,1);
   if(open){
    const left=x<neckX,sign=left?-1:1,center=native.joints.neck[0];
    const to=edge(target,y,neckX,sign),from=edge(input,sy,center,sign);
    const targetEdge=left?l:r,inputEdge=left?input.left[sy]:input.right[sy];
    const fraction=clamp((x-targetEdge)/(to-targetEdge||1),0,1);
    sx=inputEdge+(from-inputEdge)*fraction;
   }
   sy=sourceEndAt(sx,sy);
   const safe=fabricPixel(input,sx,sy);
   sampleFabric(input,safe/4%input.w+(sx-Math.round(sx)),sy+(mapped-Math.round(mapped)),sample);
   const refL=.25*alpha[i]+.60*alpha[i+1]+.15*alpha[i+2];
   const refBase=(targetTones[0].base+targetTones[1].base+targetTones[2].base)/3;
   const shade=alpha[i+3]>165?clamp((refL+48)/(refBase+48),.72,1.3)**.65:1;
   for(let c=0;c<3;c++)data[i+c]=sample[c]*shade;
   data[i+3]=a;
  }
 }
 ctx.putImageData(frame,0,0);
 return {...reference,image:out,templateId,uploaded:true};
}

function fabricTones(pixels){
 const channels=[[],[],[]],stride=Math.max(1,Math.floor(pixels.length/4/4000));
 for(let i=0;i<pixels.length;i+=4*stride){
  if(pixels[i+3]<220)continue;
  for(let c=0;c<3;c++)channels[c].push(pixels[i+c]);
 }
 return channels.map(values=>{
  if(!values.length)return {base:100,contrast:35};
  values.sort((a,b)=>a-b);
  const quantile=p=>values[Math.floor((values.length-1)*p)];
  return {base:quantile(.54),contrast:Math.max(12,quantile(.85)-quantile(.15))};
 });
}

// Fit both legs separately below the crotch. A side view exposes just one
// outside seam. An inferred back retains the photographed seat and back folds.
export function lowerMaterial(source,reference,angle,inferred,templateId){
 const src=contours(source),dst=contours(reference.image);
 const out=surface(dst.w,dst.h),ctx=out.getContext('2d'),frame=ctx.createImageData(dst.w,dst.h);
 const fabric=fabricTones(src.pixels),worn=fabricTones(dst.pixels);
 const donor=surface(dst.w,dst.h).getContext('2d',{willReadFrequently:true});
 donor.fillStyle='rgb('+worn.map(c=>c.base).join(',')+')';donor.fillRect(0,0,dst.w,dst.h);
 donor.filter='blur('+Math.max(3,dst.w*.033)+'px)';donor.drawImage(reference.image,0,0);
 const shade=donor.getImageData(0,0,dst.w,dst.h).data;
 const luminance=(p,i)=>p[i]*.24+p[i+1]*.62+p[i+2]*.14;
 const nativeLight=luminance(worn.map(c=>c.base),0);
 const split=(rows,y)=>{
  const l=rows.left[y],r=rows.right[y];
  let center=Math.round((l+r)/2),lo=center,hi=center;
  // A flat lay may lean to one side; its actual inner seam is not
  // necessarily at the centre of the photograph.
  if(y>rows.h*.22){
   for(let x=Math.ceil(l+(r-l)*.32);x<=l+(r-l)*.68;x++){
    if(rows.pixels[(y*rows.w+x)*4+3]>=120)continue;
    const start=x;while(x<r&&rows.pixels[(y*rows.w+x)*4+3]<120)x++;
    if(x-start>hi-lo){lo=start;hi=x;}
   }
   center=Math.round((lo+hi)/2);
  }
  let a=center,b=center;
  while(a>l&&rows.pixels[(y*rows.w+a)*4+3]<120)a--;
  while(b<r&&rows.pixels[(y*rows.w+b)*4+3]<120)b++;
  return [l,a,b,r];
 };
 const profile=rows=>{
  const lines=Array.from({length:rows.h},(_,y)=>split(rows,y)),radius=Math.max(2,Math.round(rows.h*.013));
  return lines.map((line,y)=>{
   const result=[0,0,0,0];let total=0;
   for(let d=-radius;d<=radius;d++){
    const row=lines[clamp(y+d,0,rows.h-1)];if(row[3]<=row[0])continue;
    const weight=radius+1-Math.abs(d);total+=weight;
    for(let n=0;n<4;n++)result[n]+=row[n]*weight;
   }
   return total?result.map(x=>x/total):line;
  });
 };
 const srcRows=profile(src),dstRows=profile(dst),sample=new Float32Array(3);
 for(let y=0;y<dst.h;y++){
  const [l,da,db,r]=dstRows[y];if(r<=l)continue;
  const sy=(.015+.95*y/(dst.h-1))*(src.h-1);
  const [sl,sa,sb,sr]=srcRows[Math.round(sy)];if(sr<=sl)continue;
  for(let x=dst.left[y];x<=dst.right[y];x++){
   const i=4*(y*dst.w+x),a=dst.pixels[i+3];if(!a)continue;
   const u=(x-l)/(r-l),side=angle==='side'&&inferred;
   let sx=sl+u*(sr-sl);
   if(templateId!=='f08'&&angle!=='side'){
    const inset=Math.min(src.w*.027,(sa-sl)*.11,(sr-sb)*.11);
    const seam=clamp((sy/src.h-.31)*12,0,1)*inset;
    sx=x<=(da+db)/2?sl+inset+(sa-sl-inset-seam)*clamp((x-l)/(da-l||1),0,1):
     sb+seam+(sr-sb-inset-seam)*clamp((x-db)/(r-db||1),0,1);
   }
   if(side){
    // Run the photographed outer seam down the lateral face of the leg.
    sx=sl+Math.abs(u-.54)*.67*(sa-sl);
   }
   sampleFabric(src,sx,sy,sample);
   const rear=inferred&&angle==='back';
   const light=clamp((luminance(shade,i)+30)/(nativeLight+30),.45,1.85);
   const rim=rear&&y>dst.h*.23?clamp((.068-Math.min(u,1-u))/.04,0,1):0;
   for(let c=0;c<3;c++){
    const base=fabric[c].base,colour=rear?base+(sample[c]-base)*rim:sample[c];
    frame.data[i+c]=colour*Math.pow(light,rear?.95:.63);
   }
   frame.data[i+3]=a;
  }
 }
 ctx.putImageData(frame,0,0);return {...reference,image:out,templateId,uploaded:true};
}
// Only repeat a band of colour when it occurs across the fabric several
// times. A centred zipper, isolated pocket or chest graphic cannot supply
// the reverse pattern through this measurement.
function fabricBands(rows,vertical){
 const count=96,values=[];
 for(let n=0;n<count;n++){
  const strips=[];
  for(let s=0;s<21;s++){
   const u=vertical?.19+n/count*.62:.22+s/20*.56;
   const v=vertical?.35+s/20*.45:.22+n/count*.64;
   if(Math.abs(u-.5)<.065)continue;
   const x=Math.floor(u*(rows.w-1)),y=Math.floor(v*(rows.h-1)),i=4*(y*rows.w+x);
   if(rows.pixels[i+3]>210)strips.push(.24*rows.pixels[i]+.62*rows.pixels[i+1]+.14*rows.pixels[i+2]);
  }
  values.push(strips.length?middle(strips):null);
 }
 const solid=values.filter(v=>v!==null);if(solid.length<count*.64)return null;
 const base=middle(solid),deviations=values.map(v=>v===null?0:v-base);
 let changes=0,sign=0;
 for(const d of deviations){
  if(Math.abs(d)<8)continue;
  const next=Math.sign(d);if(sign&&next!==sign)changes++;sign=next;
 }
 return changes>=6?deviations:null;
}
export function directionalMaterial(source,reference,angle,provided,templateId){
 const rows=contours(source),{w,h,pixels}=rows,base=reference.image;
 const out=surface(base.width,base.height),ctx=out.getContext('2d');
 ctx.drawImage(base,0,0);const frame=ctx.getImageData(0,0,out.width,out.height),data=frame.data;
 const original=fabricTones(data),fabric=fabricTones(pixels);
 if(!provided){
  const horizontal=templateId==='g02'?null:fabricBands(rows,false);
  const vertical=templateId==='g02'?null:fabricBands(rows,true);
  const band=(values,t)=>values?values[Math.min(values.length-1,Math.floor(t*values.length))]*.48:0;
  for(let i=0;i<data.length;i+=4)if(data[i+3]){
   const x=(i/4%out.width)/out.width,y=Math.floor(i/4/out.width)/out.height;
   const weave=band(horizontal,y)+band(vertical,x);
   for(let c=0;c<3;c++)data[i+c]=fabric[c].base+weave+
    (data[i+c]-original[c].base)*clamp(fabric[c].contrast/original[c].contrast,.55,2.4);
  }
  ctx.putImageData(frame,0,0);return {...reference,image:out,angle,uploaded:true};
 }
 for(let y=0;y<out.height;y++){
  const t=(y+.5)/out.height;
  let sy=clamp(Math.round((.015+t*.97)*(h-1)),0,h-1);
  while(sy>0&&rows.right[sy]-rows.left[sy]<4)sy--;
  if(rows.right[sy]-rows.left[sy]<4)continue;
  const l=rows.left[sy],r=rows.right[sy];
  for(let x=0;x<out.width;x++){
   const i=(y*out.width+x)*4;if(!data[i+3])continue;
   const u=(x+.5)/out.width,tx=.025+u*.95;
   const k=fabricPixel(rows,l+(r-l)*tx,sy);
   for(let c=0;c<3;c++){
    const shade=clamp((data[i+c]+48)/(original[c].base+48),.57,1.65);
    data[i+c]=pixels[k+c]*shade**.48;
   }
  }
 }
 ctx.putImageData(frame,0,0);return {...reference,image:out,angle,uploaded:true};
}
