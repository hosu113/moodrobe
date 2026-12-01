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
 for(let y=0;y<h;y++){
  const l=target.left[y],r=target.right[y];if(l>=r)continue;
  for(let x=l;x<=r;x++){
   const i=4*(y*w+x),u=x/(w-1),across=Math.abs(x-neckX)/w;
   const curve=collar-h*.048*Math.min(1,((x-neckX)/neckWidth)**2);
   let a=alpha[i+3];
   if(outer&&Math.abs(x-neckX)<w*.24&&y>curve&&y<hem)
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
   const rowU=(x-l)/(r-l),textureU=u*.78+rowU*.22;
   const sx=input.left[sy]+(input.right[sy]-input.left[sy])*textureU;
   const k=fabricPixel(input,sx,sy);
   const shade=.93+.07*Math.sin(Math.PI*u);
   for(let c=0;c<3;c++)data[i+c]=input.pixels[k+c]*shade;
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
export function directionalMaterial(source,reference,angle,provided,templateId){
 const rows=contours(source),{w,h,pixels}=rows,base=reference.image;
 const out=surface(base.width,base.height),ctx=out.getContext('2d');
 ctx.drawImage(base,0,0);const frame=ctx.getImageData(0,0,out.width,out.height),data=frame.data;
 if(!provided&&templateId==='g02'){
  // The zipper and chest logo are front-only details. Use the reverse
  // quilting on the worn puffer, keeping the uploaded shell's fabric colour.
  const fabric=fabricTones(pixels),original=fabricTones(data);
  for(let i=0;i<data.length;i+=4)if(data[i+3]){
   for(let c=0;c<3;c++)data[i+c]=fabric[c].base+
    (data[i+c]-original[c].base)*clamp(fabric[c].contrast/original[c].contrast,.55,2.4);
  }
  ctx.putImageData(frame,0,0);return {...reference,image:out,angle,uploaded:true};
 }
 for(let y=0;y<out.height;y++){
  const t=(y+.5)/out.height;
  // A missing reverse photo can supply the fabric, not an unseen logo or
  // front zipper. Take fabric from a single continuous panel of the upload.
  const sy=clamp(Math.round((provided?.015+t*.97:.24+t*.65)*(h-1)),0,h-1);
  const l=rows.left[sy],r=rows.right[sy];if(r<l)return null;
  for(let x=0;x<out.width;x++){
   const i=(y*out.width+x)*4;if(!data[i+3])continue;
   const u=(x+.5)/out.width,tx=provided?.025+u*.95:angle==='side'?.13+u*.20:.23+(1-Math.abs(u*2-1))*.15;
   let sx=clamp(Math.round(l+(r-l)*tx),l,r);
   // Move to fabric if the source sleeve and body separate in this row.
   for(let d=1;pixels[(sy*w+sx)*4+3]<160&&d<=r-l;d++){
    if(sx-d>=l&&pixels[(sy*w+sx-d)*4+3]>=160){sx-=d;break;}
    if(sx+d<=r&&pixels[(sy*w+sx+d)*4+3]>=160){sx+=d;break;}
   }
   const k=(sy*w+sx)*4,shade=.94+.065*Math.sin(Math.PI*u);
   for(let c=0;c<3;c++)data[i+c]=pixels[k+c]*shade;
  }
 }
 ctx.putImageData(frame,0,0);return {...reference,image:out,angle,uploaded:true};
}
