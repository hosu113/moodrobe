import {stepSpring} from './spring.js';

// Stiffness and damping from the Rubber Dock motion tokens (unit mass).
const lead = [640, 38], trail = [150, 16];
const dragLead = [1100, 56], dragTrail = [320, 26];
const openWidth = [340, 21], openHeight = [230, 21], close = [420, 30];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
function spring(x, tuning) {
  return {x, v: 0, target: x, tuning};
}

export function createRubberDock(nav, navigate, summary) {
  const rail = nav.querySelector('.dock-rail'), pill = rail.querySelector('.dock-pill');
  const shell = nav.querySelector('.dock-shell'), panel = shell.querySelector('.dock-details');
  const buttons = [...rail.querySelectorAll('button')];
  const labels = buttons.map(button => button.querySelector('.dock-label'));
  const ink = document.createElement('div');
  ink.className = 'dock-ink';
  ink.setAttribute('aria-hidden', 'true');
  const copies = labels.map(label => {
    const cell = document.createElement('span');
    const copy = label.cloneNode(true);
    copy.querySelector('[id]')?.removeAttribute('id');
    cell.append(copy);
    ink.append(cell);
    return copy;
  });
  rail.append(ink);

  const left = spring(0, trail), right = spring(0, lead), nudge = spring(0, [300, 18]);
  const width = spring(0, openWidth), height = spring(0, openHeight);
  const pops = buttons.map(() => spring(1, [520, 16]));
  const springs = [left, right, nudge, width, height, ...pops];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let route, active = 0, open = false, drag = null, suppressClick = false;
  let frame = 0, last = 0, restWidth = 0, railWidth = 0, railHeight = 0, barHeight = 0;

  function paint() {
    const pillWidth = Math.max(24, Math.abs(right.x - left.x));
    const pillHeight = railHeight * clamp(Math.sqrt(restWidth / pillWidth), .66, 1.1);
    const x = Math.min(left.x, right.x), y = (railHeight - pillHeight) / 2;
    pill.style.cssText = 'width:' + pillWidth + 'px;height:' + pillHeight + 'px;transform:translate3d(' + x + 'px,' + y + 'px,0)';
    ink.style.clipPath = 'inset(' + y + 'px ' + (railWidth-x-pillWidth) + 'px ' + y + 'px ' + x + 'px round ' + pillHeight/2 + 'px)';
    nav.style.setProperty('--dock-nudge', nudge.x + 'px');
    shell.style.width = width.x + 'px';
    shell.style.height = height.x + 'px';
    const inset = Math.max(0, (railWidth-width.x)/2);
    rail.style.clipPath = inset ? 'inset(0 ' + inset + 'px round 999px)' : '';
    pops.forEach((s, i) => {
      labels[i].style.transform = copies[i].style.transform = 'scale(' + s.x + ')';
    });
  }
  function settle() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const s of springs) { s.x = s.target; s.v = 0; }
    paint();
    if (!open) panel.hidden = true;
  }
  function tick(now) {
    const dt = Math.min((now-last)/1000, 1/30);
    last = now;
    for (const s of springs) [s.x, s.v] = stepSpring(s.x, s.v, s.target, ...s.tuning, dt);
    if (springs.every(s => Math.abs(s.x-s.target)<.02 && Math.abs(s.v)<.08)) return settle();
    paint();
    frame = requestAnimationFrame(tick);
  }
  function animate() {
    if (reduced.matches || document.hidden) return settle();
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const center = i => buttons[i].offsetLeft + buttons[i].offsetWidth/2;
  function aim(x, buttonWidth, dir, dragging = false) {
    if (!dir && left.target === x-buttonWidth/2 && right.target === x+buttonWidth/2) return;
    const fast = dragging ? dragLead : lead, slow = dragging ? dragTrail : trail;
    left.tuning = dir > 0 ? slow : fast;
    right.tuning = dir > 0 ? fast : slow;
    if (!dir) left.tuning = right.tuning = [600, 44];
    restWidth = buttonWidth;
    left.target = x - buttonWidth/2;
    right.target = x + buttonWidth/2;
  }
  function measure() {
    railWidth = rail.clientWidth;
    railHeight = rail.clientHeight;
    barHeight = nav.clientHeight;
    nav.style.setProperty('--dock-bar', barHeight+'px');
    const expandedWidth = Math.min(340, document.documentElement.clientWidth-24);
    nav.style.setProperty('--dock-panel-width', expandedWidth+'px');
    width.target = open ? expandedWidth : nav.clientWidth;
    height.target = barHeight + (open ? panel.offsetHeight : 0);
  }
  function disclosure() {
    buttons.forEach((button, i) => {
      if (button.dataset.nav === route) {
        button.setAttribute('aria-controls', panel.id);
        button.setAttribute('aria-expanded', String(open));
      } else {
        button.removeAttribute('aria-controls');
        button.removeAttribute('aria-expanded');
      }
      if (i === active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }
  function fillPanel(enter = false, dir = 0) {
    const {title, rows} = summary(buttons[active].dataset.nav);
    const heading = panel.querySelector('h2');
    const list = panel.querySelector('dl');
    if (!enter && heading.textContent === title && list.children.length === rows.length &&
        rows.every(([key, value], i) => list.children[i].firstChild.textContent === key &&
          list.children[i].lastChild.textContent === String(value))) return;
    heading.textContent = title;
    list.replaceChildren(...rows.map(([name, value]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt'), detail = document.createElement('dd');
      term.textContent = name; detail.textContent = value;
      row.append(term, detail);
      return row;
    }));
    if (enter && !reduced.matches) {
      [heading, ...list.children].forEach((entry, i) => {
        entry.animate([
          {transform:'translate(' + dir*28 + 'px,' + (dir ? 0 : 14) + 'px) scale(.98)', opacity:0},
          {transform:'none', opacity:1}
        ], {duration:400, delay:70+i*45, easing:'cubic-bezier(.16,1,.3,1)', fill:'backwards'});
      });
    }
  }
  function expand(value) {
    if (open === value) return;
    open = value;
    panel.inert = !open;
    panel.setAttribute('aria-hidden', String(!open));
    if (open) { panel.hidden = false; fillPanel(true); }
    width.tuning = open ? openWidth : [close[0]*.72, close[1]*.66];
    height.tuning = open ? openHeight : close;
    pops[active].v -= 2.4;
    disclosure();
    measure();
    animate();
  }
  function select(i, toggle = false) {
    const view = buttons[i].dataset.nav;
    if (view !== route) navigate(view);
    else if (toggle) expand(!open);
  }
  rail.addEventListener('click', event => {
    const i = buttons.indexOf(event.target.closest('button'));
    event.stopPropagation();
    if (i >= 0 && route && !(suppressClick && event.detail)) select(i, true);
  });
  rail.addEventListener('keydown', event => {
    const i = buttons.indexOf(event.target);
    if (i<0 || event.altKey || event.metaKey || event.ctrlKey) return;
    const destination = {ArrowLeft: Math.max(0,i-1), ArrowRight: Math.min(buttons.length-1,i+1), Home:0, End:buttons.length-1}[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    buttons[destination].focus({preventScroll:true});
    select(destination);
  });
  document.addEventListener('keydown', e => { if (open && e.key==='Escape') expand(false); });
  document.addEventListener('pointerdown', e => { if (open && !nav.contains(e.target)) expand(false); });
  nav.addEventListener('focusout', e => { if (open && !nav.contains(e.relatedTarget)) expand(false); });

  const nearest = x => buttons.reduce((best, _, i) => Math.abs(x-center(i)) < Math.abs(x-center(best)) ? i : best, 0);
  rail.addEventListener('pointerdown', e => {
    if (!route || !e.isPrimary || e.button!==0) return;
    suppressClick = false;
    drag = {id:e.pointerId, start:e.clientX, last:e.clientX, live:false, dir:0};
  });
  rail.addEventListener('pointermove', e => {
    if (!drag || drag.id!==e.pointerId) return;
    if (!drag.live) {
      if (Math.abs(e.clientX-drag.start)<=4) return;
      rail.setPointerCapture(e.pointerId);
      drag.live = true;
      nav.classList.add('is-dragging');
    }
    if (Math.abs(e.clientX-drag.last)>.5) drag.dir = Math.sign(e.clientX-drag.last);
    drag.last = e.clientX;
    const x = e.clientX - rail.getBoundingClientRect().left + nudge.x;
    const bounded = clamp(x, center(0), center(buttons.length-1));
    const delta = x - bounded;
    const give = Math.sign(delta)*46*(1-1/(Math.abs(delta)*.55/46+1));
    nudge.target = give*.35;
    aim(bounded+give, buttons[nearest(bounded)].offsetWidth, drag.dir, true);
    animate();
  });
  function release(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const gesture = drag;
    drag = null;
    if (!gesture.live) return;
    suppressClick = true;
    nav.classList.remove('is-dragging');
    nudge.target = 0;
    if (e.type==='pointerup') {
      const x = (left.target+right.target)/2;
      select(nearest(x+gesture.dir*restWidth*.18));
    }
    aim(center(active), buttons[active].offsetWidth, gesture.dir);
    animate();
  }
  rail.addEventListener('pointerup', release);
  rail.addEventListener('pointercancel', release);
  rail.addEventListener('lostpointercapture', release);
  rail.addEventListener('pointerleave', () => { if (drag && !drag.live) drag=null; });

  const resize = new ResizeObserver(() => {
    if (!route) return;
    measure();
    if (!drag?.live) aim(center(active), buttons[active].offsetWidth, 0);
    if (!frame) settle();
  });
  resize.observe(rail);
  reduced.addEventListener('change', () => { if (reduced.matches && route) settle(); });
  return function update(view, count) {
    const first = !route;
    const next = buttons.findIndex(button => button.dataset.nav===(view==='candidates'?'closet':view));
    const changed = next!==active;
    const dir = Math.sign(next-active);
    route = view;
    active = next;
    labels[1].querySelector('small').textContent = copies[1].querySelector('small').textContent = count;
    if (open && view==='candidates') expand(false);
    if (open) { fillPanel(changed, dir); height.tuning = [260, 20]; }
    disclosure();
    measure();
    if (!drag?.live) aim(center(active), buttons[active].offsetWidth, dir);
    if (first) {
      settle();
      nav.classList.add('is-ready');
      if (!reduced.matches) { width.x = buttons[active].offsetWidth+8; width.tuning = [220,15]; paint(); }
    } else if (changed) pops[active].v -= 3.2;
    animate();
  };
}
