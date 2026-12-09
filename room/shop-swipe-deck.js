import {stepSpring} from './spring.js';

// DesignBookmark's swipe-deck springs (stiffness, damping), in CSS pixels.
const follow=[900,50], settle=[280,16], depthSpring=[260,22], release=[70,17];
const threshold=110;
const remembered=new Map();
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const axis=x=>({x,v:0,target:x});

function advance(s,pair,dt){
 [s.x,s.v]=stepSpring(s.x,s.v,s.target,...pair,dt);
 if(Math.abs(s.target-s.x)<.015&&Math.abs(s.v)<.1){s.x=s.target;s.v=0;}
 return s.x!==s.target||s.v!==0;
}

// Background search and weather updates can replace the whole panel mid-gesture.
export function deferDeckRefresh(root,refresh){
 const active=root?.querySelector('shop-swipe-deck[data-interacting]');
 if(!active)return false;
 active.refresh=refresh;
 return true;
}

class ShopSwipeDeck extends HTMLElement {
 connectedCallback(){
  this.events=new AbortController();
  this.cards=Array.from(this.querySelectorAll('.shop-card'),(el,i)=>({el,x:axis(0),y:axis(0),depth:axis(i),spring:follow,tilt:1}));
  if(!this.cards.length)return;
  this.counter=this.querySelector('output');
  this.reduced=matchMedia('(prefers-reduced-motion: reduce)');
  this.index=Math.max(0,this.cards.findIndex(c=>c.el.dataset.product===remembered.get(this.dataset.key)));
  this.direction=1;
  this.setOrder(true);
  this.paint();
  const listen=(name,fn,capture=false)=>this.addEventListener(name,fn,{capture,signal:this.events.signal});
  listen('pointerdown',e=>this.startDrag(e));
  listen('dragstart',e=>e.preventDefault());
  listen('click',e=>{
   const step=e.target.closest('[data-step]')?.dataset.step;
   if(step)this.turn(Number(step));
  },true);
  listen('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();this.turn(e.key==='ArrowLeft'?-1:1);
  });
 }
 disconnectedCallback(){
  this.events?.abort();this.pointerEvents?.abort();
  cancelAnimationFrame(this.frame);this.frame=0;this.drag=null;this.flight=null;
 }
 get top(){return this.cards[this.index];}
 setOrder(snap){
  const n=this.cards.length;
  this.cards.forEach((card,i)=>{
   const depth=((i-this.index)*this.direction+n)%n;
   card.depth.target=depth;
   if(snap)card.depth=axis(depth);
   card.el.inert=depth!==0;
  });
  if(this.counter)this.counter.textContent=(this.index+1)+' / '+n;
 }
 orient(direction){
  if(direction!==this.direction){this.direction=direction;this.setOrder(true);}
 }
 startDrag(e){
  if(!e.isPrimary||e.button!==0||this.cards.length<2||this.flight||this.drag||e.target.closest('button,a')||e.target.closest('.shop-card')!==this.top.el)return;
  this.toggleAttribute('data-interacting',true);
  const rect=this.top.el.getBoundingClientRect();
  this.top.tilt=e.clientY<rect.top+rect.height/2?1:-1;
  this.top.spring=follow;
  this.drag={id:e.pointerId,x:e.clientX-this.top.x.x,y:e.clientY-this.top.y.x,lastX:e.clientX,lastY:e.clientY,time:performance.now(),vx:0,vy:0,moved:false};
  e.preventDefault();
  // Track the gesture even if the browser releases capture on a moving image.
  this.pointerEvents=new AbortController();
  const options={signal:this.pointerEvents.signal,capture:true};
  window.addEventListener('pointermove',event=>this.move(event),options);
  window.addEventListener('pointerup',event=>this.endDrag(event,false),options);
  window.addEventListener('pointercancel',event=>this.endDrag(event,true),options);
  window.addEventListener('blur',()=>this.endDrag(e,true),options);
  this.setPointerCapture(e.pointerId);
 }
 move(e){
  const d=this.drag;
  if(!d||e.pointerId!==d.id)return;
  const x=e.clientX-d.x,y=e.clientY-d.y;
  if(!d.moved&&Math.abs(x)<5&&Math.abs(y)<5)return;
  d.moved=true;
  const now=performance.now(),dt=Math.max(1,now-d.time)/1000;
  d.vx=(d.vx+(e.clientX-d.lastX)/dt)*.5;
  d.vy=(d.vy+(e.clientY-d.lastY)/dt)*.5;
  d.lastX=e.clientX;d.lastY=e.clientY;d.time=now;
  if(Math.abs(x)>5)this.orient(x<0?1:-1);
  this.top.el.classList.add('is-dragging');
  this.top.x.target=x;this.top.y.target=y*.6;
  this.animate();
 }
 endDrag(e,cancelled){
  const d=this.drag;
  if(!d||e.pointerId!==d.id)return;
  if(!cancelled&&(e.clientX!==d.lastX||e.clientY!==d.lastY))this.move(e);
  this.drag=null;
  this.pointerEvents.abort();
  this.top.el.classList.remove('is-dragging');
  if(!d.moved){this.finishInteraction();return;}
  const x=this.top.x.target;
  const flick=performance.now()-d.time<110&&Math.abs(d.vx)>700&&Math.sign(d.vx)===Math.sign(x);
  if(!cancelled&&(Math.abs(x)>threshold||flick))return this.turn(x<0?1:-1,d.vx,d.vy);
  this.top.spring=settle;this.top.x.target=0;this.top.y.target=0;this.animate();
  this.finishInteraction();
 }
 finishInteraction(){
  this.removeAttribute('data-interacting');
  const refresh=this.refresh;this.refresh=null;
  if(refresh)requestAnimationFrame(()=>{if(this.isConnected)refresh();});
 }
 turn(direction,vx=0,vy=0){
  if(this.cards.length<2||this.drag)return;
  if(this.flight)this.recycle();
  this.orient(direction);
  const card=this.top,focused=card.el.contains(document.activeElement);
  const rise=clamp(Math.abs(card.x.x)/(threshold*1.6),0,1);
  for(const behind of this.cards)if(behind!==card)behind.depth.x=Math.max(0,behind.depth.x-rise);
  this.index=(this.index+direction+this.cards.length)%this.cards.length;
  remembered.delete(this.dataset.key);remembered.set(this.dataset.key,this.top.el.dataset.product);
  if(remembered.size>64)remembered.delete(remembered.keys().next().value);
  this.setOrder(false);
  if(focused)this.top.el.querySelector('a')?.focus({preventScroll:true});
  card.spring=release;
  card.x.v=-direction*Math.max(Math.abs(vx),1500);
  card.x.target=-direction*Math.max(this.clientWidth/2+360,Math.abs(card.x.x)+420);
  card.y.target=card.y.x+clamp(vy*.2,-120,120);
  this.toggleAttribute('data-interacting',true);
  this.flight={card,until:performance.now()+420};
  this.animate();
 }
 recycle(){
  const card=this.flight.card;
  card.x=axis(0);card.y=axis(0);card.spring=follow;
  card.depth.x=this.cards.length+.5;card.depth.v=0;
  this.flight=null;
  this.finishInteraction();
 }
 animate(){
  if(this.reduced.matches){
   if(this.flight)this.recycle();
   for(const c of this.cards)for(const s of [c.x,c.y,c.depth]){s.x=s.target;s.v=0;}
   this.paint();return;
  }
  if(this.frame)return;
  this.last=performance.now();
  const tick=now=>{
   this.frame=0;
   const dt=Math.min((now-this.last)/1000,1/30);this.last=now;
   if(this.flight&&now>=this.flight.until)this.recycle();
   let moving=Boolean(this.flight);
   for(const c of this.cards){
    const x=advance(c.x,c.spring,dt),y=advance(c.y,c.spring,dt),depth=advance(c.depth,depthSpring,dt);
    moving=moving||x||y||depth;
   }
   this.paint();
   if(moving)this.frame=requestAnimationFrame(tick);
  };
  this.frame=requestAnimationFrame(tick);
 }
 paint(){
  const progress=clamp(Math.abs(this.top.x.x)/(threshold*1.6),0,1);
  for(const c of this.cards){
   const flying=this.flight?.card===c,front=c===this.top;
   const depth=Math.max(0,c.depth.x-(front||flying?0:progress)),layer=Math.min(depth,3);
   const rotation=this.reduced.matches?0:c.x.x*.065*c.tilt;
   c.el.style.transform='translate('+c.x.x+'px,'+(c.y.x+layer*16)+'px) rotate('+rotation+'deg) scale('+(1-layer*.055)+')';
   c.el.style.opacity=clamp(3.6-depth,0,1);
   c.el.style.filter=layer>.01?'brightness('+(1-layer*.22)+')':'';
   c.el.style.zIndex=flying?50:40-c.depth.target;
   c.el.style.setProperty('--swipe-hint',front||flying?clamp(Math.abs(c.x.x)/threshold,0,1):0);
   c.el.dataset.gesture=c.x.x>0?'이전 상품':'다음 상품';
  }
 }
}
customElements.define('shop-swipe-deck',ShopSwipeDeck);
