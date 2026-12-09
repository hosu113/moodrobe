// The generator reports phases rather than a percentage. Keep the final stretch
// reserved for processing the returned image and committing the fitting result.
const stages = {
  preparing: [0.04, 0.12, 5000],
  queued: [0.15, 0.15, 1],
  offline: [0, 0, 1],
  working: [0.20, 0.82, 65000],
  processing: [0.85, 0.93, 4500],
  saving: [0.95, 0.97, 1500],
};
const jobs = new Map();
let nextId = 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function createImageProgress() {
  const id = String(++nextId);
  const changes = new EventTarget();
  let phase = 'preparing', since = performance.now(), floor = 0, start = 0, span = 1;
  let completedAt = null;
  const fraction = now => {
    if (completedAt !== null) return 1;
    const [low, high, duration] = stages[phase];
    return Math.max(floor, start + span * (low + (high - low) * (1 - Math.exp(-Math.max(0, now - since) / duration))));
  };
  const report = next => {
    if (!Object.hasOwn(stages, next) || next === phase || completedAt !== null) return;
    const now = performance.now();
    floor = fraction(now);
    since = now;
    phase = next;
    changes.dispatchEvent(new Event('change'));
  };
  const job = {
    markup: '<moodrobe-image-progress data-job="' + id + '"></moodrobe-image-progress>',
    fraction, report, changes,
    get phase() { return phase; },
    get completedAt() { return completedAt; },
    segment(index, count) {
      floor = fraction(performance.now());
      start = index / count;
      span = 1 / count;
      phase = 'preparing';
      since = performance.now();
      changes.dispatchEvent(new Event('change'));
      return report;
    },
    async run(work) {
      let value, review;
      try { value = await work(); }
      catch (error) {
        if (error?.code !== 'FIT_REVIEW') throw error;
        review = error;
      }
      completedAt = performance.now();
      changes.dispatchEvent(new Event('change'));
      if (globalThis.document?.visibilityState === 'visible' &&
          document.querySelector('moodrobe-image-progress[data-job="' + id + '"]')) {
        await sleep(reducedMotion() ? 400 : 1000);
      }
      if (review) throw review;
      return value;
    },
    dispose() { jobs.delete(id); },
  };
  jobs.set(id, job);
  return job;
}

// DesignBookmark's release, morph and success springs, with unit mass.
function spring(position, velocity, target, k, damping, dt) {
  for (let n = 0; n < 4; n++) {
    velocity += (-k * (position - target) - damping * velocity) * dt / 4;
    position += velocity * dt / 4;
  }
  return [position, velocity];
}

if (globalThis.customElements && !customElements.get('moodrobe-image-progress')) {
  customElements.define('moodrobe-image-progress', class extends HTMLElement {
    connectedCallback() {
      const job = jobs.get(this.dataset.job);
      if (!job) return;
      this.innerHTML = '<span class="image-progress-slot" aria-hidden="true"><span class="image-progress-track">' +
        '<span class="image-progress-label">이미지 생성중</span>' +
        '<span class="image-progress-fill"><span class="image-progress-label">이미지 생성중</span></span>' +
        '<svg class="image-progress-check" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1"/></svg></span></span>' +
        '<span class="image-progress-status" role="status"></span>';
      const track = this.querySelector('.image-progress-track');
      const status = this.querySelector('[role="status"]');
      let last = performance.now(), fill = job.fraction(last), fillSpeed = 0;
      let morph = 0, morphSpeed = 0, scale = 1, scaleSpeed = 0, checked = false;
      const frame = now => {
        this.frame = 0;
        const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
        last = now;
        const reduced = reducedMotion();
        const done = job.completedAt !== null && (reduced || now - job.completedAt >= 130);
        if (done && !checked) {
          checked = true;
          this.dataset.complete = '';
          scaleSpeed = 2.5;
        }
        if (reduced) {
          fill = job.fraction(now); morph = done ? 1 : 0; scale = 1;
        } else {
          [fill, fillSpeed] = spring(fill, fillSpeed, job.fraction(now), 260, 14, dt);
          [morph, morphSpeed] = spring(morph, morphSpeed, done ? 1 : 0, 320, 20, dt);
          [scale, scaleSpeed] = spring(scale, scaleSpeed, 1, 520, 20, dt);
        }
        track.style.setProperty('--fill', (done ? 100 : Math.min(job.completedAt === null ? 98 : 100, fill * 100)) + '%');
        track.style.setProperty('--morph', morph);
        track.style.transform = 'scale(' + scale + ')';
        const offline = !done && job.phase === 'offline';
        const text = done ? '이미지 생성 완료' : offline ? '연결된 PC가 오프라인이에요. 켜면 생성을 이어갑니다.' : '이미지 생성중';
        if (status.textContent !== text) status.textContent = text;
        status.classList.toggle('is-visible', offline);
        const stationary = done || job.phase === 'offline' || job.phase === 'queued';
        const settling = Math.abs(fill - job.fraction(now)) + Math.abs(fillSpeed) +
          Math.abs(morph - (done ? 1 : 0)) + Math.abs(morphSpeed) + Math.abs(1 - scale) + Math.abs(scaleSpeed) > .002;
        if ((!stationary && !reduced) || (!reduced && settling) || (!done && job.completedAt !== null)) wake();
      };
      const wake = () => {
        if (!this.frame) this.frame = requestAnimationFrame(frame);
      };
      job.changes.addEventListener('change', wake);
      this.unsubscribe = () => job.changes.removeEventListener('change', wake);
      delete this.dataset.complete;
      frame(last);
    }
    disconnectedCallback() {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.unsubscribe?.();
    }
  });
}
