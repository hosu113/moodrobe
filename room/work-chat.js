const active=new Map();
let tray,dialogObserver;
function placeTray(){
 const parent=Array.from(document.querySelectorAll('dialog[open]')).at(-1)||document.body;
 if(tray.parentElement!==parent)parent.append(tray);
 if(tray.showPopover&&!tray.matches(':popover-open'))tray.showPopover();
}
export function showWorkRequest(id,chat,picture){
 if(typeof document==='undefined'||!/^https:\/\/chatgpt\.com\/c\/[0-9a-f-]{36}$/.test(chat)||!/^\d{13}-[a-f0-9-]{36}$/.test(id))return ()=>{};
 if(!tray){
  tray=document.createElement('aside');
  tray.className='work-chat-tray';tray.setAttribute('aria-label','Work 요청');
  tray.setAttribute('popover','manual');placeTray();
  dialogObserver=new MutationObserver(placeTray);
  dialogObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 }
 let entry=active.get(id);
 if(!entry){
  const row=document.createElement('section'),title=document.createElement('strong'),hint=document.createElement('p');
  const copy=document.createElement('button'),link=document.createElement('a'),actions=document.createElement('div');
  const effort=picture?'High':'Extra High';
  const prompt='무드로브 요청 '+id+'을 처리해 줘. GPT-6.2 Astra '+effort+'로 Moodrobe 플러그인의 read_request를 열고 참고 사진을 확인해 줘. '+(picture?'내장 이미지 생성으로 만든 실제 파일을 응답의 image_upload로 보내 줘. 외부 전송이 안 되면 같은 파일을 save_image_data로 전달해 줘.':'요청 형식에 맞춘 결과를 save_analysis로 보내 줘.');
  title.textContent=(picture?'이미지 생성':'AI 분석')+' · Astra '+effort;
  hint.textContent='채팅을 열면 요청이 복사돼요. 붙여넣고 전송해 주세요.';
  hint.setAttribute('role','status');
  copy.type='button';copy.className='btn';copy.textContent='요청 복사';
  const details=document.createElement('details'),label=document.createElement('summary'),field=document.createElement('input');
  label.textContent='요청 번호';field.readOnly=true;field.value=id;field.setAttribute('aria-label','Work 요청 번호');
  field.addEventListener('focus',()=>field.select());
  details.append(label,field);
  const copyRequest=async()=>{
   try{await navigator.clipboard.writeText(prompt);hint.textContent='복사했어요. Work에서 '+effort+'를 선택하고 붙여넣어 주세요.';}
   catch{details.open=true;hint.textContent='아래 번호를 복사해서 Work에 보내 주세요.';}
  };
  copy.onclick=copyRequest;
  link.className='btn primary';link.href=chat;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Work 채팅 열기';
  link.addEventListener('click',copyRequest);
  actions.className='actions';actions.append(copy,link);row.append(title,hint,actions,details);tray.append(row);
  entry={row,users:0};active.set(id,entry);
 }
 entry.users++;
 return ()=>{
  if(--entry.users>0)return;
  entry.row.remove();active.delete(id);
  if(!active.size){dialogObserver.disconnect();tray.remove();tray=null;}
 };
}
