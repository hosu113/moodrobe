import {stepSpring} from './spring.js';

// DesignBookmark shared/tokens.css: --spring-lead and --spring-trail.
const lead = [620, 36];
const trail = [190, 19];
const shelves = [['closet', '내 옷장'], ['candidates', '구매 후보']];

export function createShelfTabs() {
  const list = document.createElement('div');
  list.className = 'closet-tabs';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', '옷장 구분');
  list.innerHTML = '<span class="closet-tab-pill" aria-hidden="true"></span>' +
    shelves.map(([route, label]) =>
      '<button type="button" role="tab" id="shelf-tab-' + route + '" data-nav="' + route +
      '" aria-controls="shelf-panel">' + label + '</button>'
    ).join('');

  const pill = list.firstElementChild;
  const buttons = Array.from(list.querySelectorAll('button'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const left = {x: 0, v: 0, target: 0, spring: trail};
  const right = {x: 0, v: 0, target: 0, spring: lead};
  let selected = null, frame = 0, last = 0;

  function paint() {
    pill.style.transform = 'translateX(' + left.x.toFixed(2) + 'px)';
    pill.style.width = Math.max(0, right.x - left.x).toFixed(2) + 'px';
  }

  function snap() {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const edge of [left, right]) {
      edge.x = edge.target;
      edge.v = 0;
    }
    paint();
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    for (const edge of [left, right]) {
      [edge.x, edge.v] = stepSpring(edge.x, edge.v, edge.target, ...edge.spring, dt);
    }
    if ([left, right].every(edge => Math.abs(edge.x - edge.target) < .02 && Math.abs(edge.v) < .08)) {
      snap();
      return;
    }
    paint();
    frame = requestAnimationFrame(tick);
  }

  function measure(animate) {
    const x = selected.offsetLeft, end = x + selected.offsetWidth;
    if (x === left.target && end === right.target) return;
    const forward = x >= left.target;
    left.target = x;
    right.target = end;
    left.spring = forward ? trail : lead;
    right.spring = forward ? lead : trail;
    if (!animate || reduced.matches) return snap();
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const resize = new ResizeObserver(() => { if (selected && list.isConnected) measure(false); });
  reduced.addEventListener('change', () => { if (reduced.matches && frame) snap(); });
  list.addEventListener('keydown', event => {
    const index = buttons.indexOf(event.target);
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    let next;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % buttons.length; break;
      case 'ArrowLeft': next = (index + buttons.length - 1) % buttons.length; break;
      case 'Home': next = 0; break;
      case 'End': next = buttons.length - 1; break;
      default: return;
    }
    event.preventDefault();
    buttons[next].focus({preventScroll: true});
    if (buttons[next] !== selected) buttons[next].click();
  });

  // The app rebuilds the content on navigation and sync. Reuse the same pill
  // and its current velocities so reversing direction mid-slide stays smooth.
  return function mount(slot, route, previousFocus) {
    if (!slot) {
      if (selected) {
        resize.disconnect();
        snap();
        selected = null;
      }
      return;
    }
    const previous = selected;
    const restoreFocus = list.contains(previousFocus);
    slot.replaceWith(list);
    selected = buttons.find(button => button.dataset.nav === route);
    for (const button of buttons) {
      const active = button === selected;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    measure(Boolean(previous && previous !== selected));
    if (!previous) {
      resize.observe(list);
      for (const button of buttons) resize.observe(button);
    }
    if (restoreFocus) selected.focus({preventScroll: true});
  };
}
