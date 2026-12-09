import {modelEditorForm,mountModelEditor} from './model-editor.js';
import {registrationForm,mountRegistration} from './model-registration.js';

const directions=['front','side','back'];
export function modelModePicker(mode){
 const option=(value,label)=>'<label><input type="radio" name="modelMode" value="'+value+'"'+(value===mode?' checked':'')+'><span>'+label+'</span></label>';
 return '<fieldset class="model-mode" data-model-mode><legend>모델 등록 방식</legend>'+
  option('original','원본 사진 사용')+option('ai','AI 모델 생성')+'</fieldset><div data-model-panels></div>';
}

// Retain each editor while switching so a completed generation, a manual head
// selection or a pending local preview can be revisited until the photos change.
export function mountModelModes(dialog,model,profile,initial,showDirections){
 const host=dialog.querySelector('[data-model-panels]'),picker=dialog.querySelector('[data-model-mode]');
 const submit=dialog.querySelector('button[form="model-form"]');
 const editors=new Map(),id=model?.id||crypto.randomUUID();
 let mode,name=model?.name||'',changed=false;
 let photos=model?.registration?.references||{...model?.views,front:model?.views?.front||model?.img};
 function show(next){
  const old=editors.get(mode);
  if(old){
   name=old.form.elements.name.value;photos=old.finish.photos();
   old.form.removeAttribute('id');old.form.querySelector('.error').removeAttribute('id');old.form.hidden=true;
  }
  mode=next;submit.disabled=false;submit.textContent='저장하고 선택';
  let entry=editors.get(mode);
  if(!entry){
   const ai=mode==='ai',savedAI=model?.registration?.version===1;
   const refs=Object.fromEntries(Object.entries(photos).filter(([,v])=>typeof v==='string'&&v));
   const base={id,name,settings:model?.settings,originalSettings:model?.originalSettings};
   let seed;
   if(model&&!changed&&ai===savedAI)seed={...model};
   else if(ai)seed={...base,registration:{version:1,references:refs,wearMask:model?.registration?.wearMask===true}};
   else seed={...base,img:refs.front,views:refs,photoRevision:crypto.randomUUID()};
   if(!ai)seed.photoMode='original';
   host.insertAdjacentHTML('beforeend',ai?registrationForm(seed):modelEditorForm(seed,true));
   const form=host.lastElementChild,finish=ai?mountRegistration(form,seed,profile,model?.id||'new'):mountModelEditor(form,seed,profile);
   entry={form,finish};editors.set(mode,entry);
   for(const angle of directions){
    if(!(photos[angle] instanceof File))continue;
    const transfer=new DataTransfer();transfer.items.add(photos[angle]);
    form.elements[angle].files=transfer.files;form.elements[angle].dispatchEvent(new Event('change'));
   }
   if(showDirections)form.querySelector('.model-directions').open=true;
   function invalidateOther(){
    changed=true;
    const key=ai?'original':'ai',other=editors.get(key);
    if(other){other.finish.dispose?.();other.form.remove();editors.delete(key);}
   }
   form.addEventListener('change',e=>{if(e.target.type==='file')invalidateOther();});
   form.addEventListener('click',e=>{if(e.target.closest('[data-drop-photo],[data-remove-ref]'))invalidateOther();});
  }
  entry.form.hidden=false;entry.form.id='model-form';entry.form.querySelector('.error').id='form-error';
  entry.form.elements.name.value=name;entry.finish.update?.();
 }
 picker.onchange=e=>{
  if(picker.disabled||editors.get(mode)?.form.dataset.saving){picker.elements.namedItem('modelMode').value=mode;return;}
  show(e.target.value);
 };
 show(initial);
 const finish=name=>editors.get(mode).finish(name);
 finish.committed=m=>editors.get('ai')?.finish.committed?.(m);
 finish.dispose=()=>{for(const editor of editors.values())editor.finish.dispose?.();};
 return finish;
}
