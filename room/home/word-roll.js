import {stepSpring} from '../spring.js';

const button = document.querySelector('.word-roll');
const slot = button.querySelector('.roll-slot');
const words = [slot.textContent.trim(), 'closet', 'look'];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0;
let layers = [];
let width = 0, widthVelocity = 0, targetWidth = 0;
let frame = 0, timer, lastTime;

function measure() {
  targetWidth = layers.at(-1).element.offsetWidth;
  if (!frame) {
    width = targetWidth;
    widthVelocity = 0;
    slot.style.width = width + 'px';
  }
}
const sizing = new ResizeObserver(measure);

function showWord(animate) {
  sizing.disconnect();
  const previous = layers.at(-1);
  if (animate && previous) {
    previous.leaving = true;
    previous.age = 0;
  } else {
    cancelAnimationFrame(frame);
    frame = 0;
    layers = [];
    slot.replaceChildren();
  }

  const element = document.createElement('span');
  element.className = 'roll-word';
  const letters = Array.from(words[index], char => {
    const span = document.createElement('span');
    span.className = 'roll-letter';
    span.textContent = char;
    if (animate) span.style.transform = 'translateY(105%)';
    element.append(span);
    return {span, y: animate ? 1 : 0, velocity: 0};
  });
  slot.append(element);
  layers.push({element, letters, leaving: false, age: 0});
  button.setAttribute('aria-label', 'Your ' + words[index] + '. Show next phrase.');
  if (animate && !frame) {
    lastTime = performance.now();
    frame = requestAnimationFrame(draw);
  }
  measure();
  sizing.observe(element);
}

function draw(now) {
  const dt = Math.min((now - lastTime) / 1000, 1 / 30);
  lastTime = now;
  [width, widthVelocity] = stepSpring(width, widthVelocity, targetWidth, 320, 30, dt);
  slot.style.width = width + 'px';
  for (const layer of layers) {
    layer.age += dt;
    layer.letters.forEach((letter, i) => {
      const delay = layer.leaving ? i * 0.022 : 0.06 + i * 0.028;
      if (layer.age >= delay) {
        const target = layer.leaving ? -1 : 0;
        [letter.y, letter.velocity] = stepSpring(letter.y, letter.velocity, target, 420, 26, dt);
      }
      letter.span.style.transform = 'translateY(' + letter.y * 105 + '%)';
      letter.span.style.opacity = Math.max(0, 1 - Math.abs(letter.y) * 0.9);
    });
  }
  layers = layers.filter(layer => {
    if (!layer.leaving || layer.age < 1) return true;
    layer.element.remove();
    return false;
  });
  if (layers.length === 1 && layers[0].age >= 1) {
    frame = 0;
    for (const letter of layers[0].letters) {
      letter.y = letter.velocity = 0;
      letter.span.removeAttribute('style');
    }
    measure();
    return;
  }
  frame = requestAnimationFrame(draw);
}

function schedule() {
  clearTimeout(timer);
  if (!document.hidden && !reducedMotion.matches && !button.matches(':focus-visible')) {
    timer = setTimeout(advance, 2400);
  }
}
function advance() {
  index = (index + 1) % words.length;
  showWord(!reducedMotion.matches);
  schedule();
}
function reset() {
  showWord(false);
  schedule();
}

button.addEventListener('click', advance);
button.addEventListener('focus', schedule);
button.addEventListener('blur', schedule);
document.addEventListener('visibilitychange', reset);
reducedMotion.addEventListener('change', reset);
reset();
