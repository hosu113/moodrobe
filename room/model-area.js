import {escapeHTML,viewNames} from './common.js';
import {loadBitmap} from './photo-cutout.js';
import {imageUpload} from './fitting.js';

export function editModelArea(model,dialog,onSave){
 if(!model)return;
 let angle='front',views={...model.views,front:model.views?.front||model.img},areas=structuredClone(model.clothingAreas||{}),heads=structuredClone(model.protectedHeads||{}),mode='head';
 function open(){
  const src=views[angle],clothes=areas[angle]||[],head=heads[angle]||[];
  const points=mode==='head'?head:clothes;
  const tabs=Object.entries(viewNames).map(([key,label])=>'<button type="button" class="chip" data-area-angle="'+key+'" aria-pressed="'+(key===angle)+'">'+label+'</button>').join('');
  dialog('model-area','원본 및 의상 영역','<p>먼저 머리카락과 얼굴 전체를 둘러싸는 사각형의 두 모서리를 누르세요. 이어서 옷의 테두리를 차례로 눌러 주세요. 손은 옷 영역 밖에 두세요.</p><div class="gallery-tabs">'+tabs+'</div>'+
   (src?'<div class="gallery-tabs"><button class="chip" data-mode="head" aria-pressed="'+(mode==='head')+'">머리 보호 영역</button><button class="chip" data-mode="clothes" aria-pressed="'+(mode==='clothes')+'">옷 영역</button></div><canvas class="area-editor" aria-label="의상 영역 그리기"></canvas><div class="actions"><button class="btn" data-area-undo>한 점 되돌리기</button><button class="btn" data-area-clear>다시 그리기</button></div>':'<label>'+escapeHTML(viewNames[angle])+'모습 원본 등록<input type="file" data-area-file accept="image/*"></label>')+
   '<p role="status" data-area-message></p>','<button class="btn" data-action="close">취소</button><button class="btn primary" data-area-save>저장</button>');
  const body=document.querySelector('#dialog-body'),canvas=body.querySelector('canvas'),message=body.querySelector('[data-area-message]');
  body.querySelectorAll('[data-area-angle]').forEach(b=>b.onclick=()=>{angle=b.dataset.areaAngle;mode='head';open();});
  body.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;open();});
  const upload=body.querySelector('[data-area-file]');
  if(upload)upload.onchange=async()=>{try{if(upload.files[0]){views[angle]=await imageUpload(upload.files[0]);open();}}catch(e){message.textContent=e.message;}};
  body.querySelector('[data-area-save]').onclick=()=>{
   if(Object.values(areas).some(vertices=>vertices.length>0&&vertices.length<3)){message.textContent='표시한 영역에는 점이 세 개 이상 필요해요.';return;}
   if(Object.entries(areas).some(([a,v])=>v.length>=3&&heads[a]?.length!==2)){message.textContent='옷을 표시한 방향은 머리 보호 영역의 두 모서리도 선택해 주세요.';return;}
   model.views={...views};model.clothingAreas=structuredClone(areas);model.protectedHeads=structuredClone(heads);onSave();document.querySelector('#drawer').close();
  };
  if(!canvas)return;
  areas[angle]=clothes;heads[angle]=head;
  loadBitmap(src).then(img=>{
   if(!canvas.isConnected)return;
   const scale=Math.min(1,680/Math.max(img.width,img.height));
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
   function draw(){
    const w=canvas.width,h=canvas.height,c=canvas.getContext('2d');
    c.clearRect(0,0,w,h);c.drawImage(img,0,0,w,h);
    c.strokeStyle='#ffb44d';c.fillStyle='#ffb44d33';c.lineWidth=2;
    if(head.length===2){const [[x,y],[x2,y2]]=head;c.fillRect(x*w,y*h,(x2-x)*w,(y2-y)*h);c.strokeRect(x*w,y*h,(x2-x)*w,(y2-y)*h);}
    else if(head.length){c.beginPath();c.arc(head[0][0]*w,head[0][1]*h,4,0,2*Math.PI);c.fill();}
    if(!clothes.length)return;
    c.lineWidth=2;c.strokeStyle='#00e8df';c.fillStyle='#00e8df44';c.beginPath();
    clothes.forEach(([x,y],i)=>i?c.lineTo(x*w,y*h):c.moveTo(x*w,y*h));c.closePath();c.fill();c.stroke();
    clothes.forEach(([x,y])=>{c.beginPath();c.arc(x*w,y*h,3,0,2*Math.PI);c.fillStyle='#00e8df';c.fill();});
   }
   draw();canvas.onclick=e=>{const r=canvas.getBoundingClientRect();if(mode==='head'&&points.length===2)points.length=0;points.push([(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]);draw();};
   body.querySelector('[data-area-clear]').onclick=()=>{points.length=0;draw();};
   body.querySelector('[data-area-undo]').onclick=()=>{points.pop();draw();};
  }).catch(()=>{message.textContent='원본 사진을 열 수 없어요.';});
 }
 open();
}
