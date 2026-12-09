import test from 'node:test';
import assert from 'node:assert/strict';
import {createImageProgress} from '../room/image-progress.js';

test('waiting for the PC pauses the fill and even a long running job stays below completion', async t => {
  const job = createImageProgress();
  t.after(() => job.dispose());
  job.report('queued');
  assert.equal(job.fraction(performance.now() + 3600000), .15);
  job.report('working');
  assert.ok(job.fraction(performance.now() + 10000) > job.fraction(performance.now()));
  assert.ok(job.fraction(performance.now() + 86400000) < 1);
  job.report('offline');
  const paused = job.fraction(performance.now());
  assert.equal(job.fraction(performance.now() + 3600000), paused);
  assert.equal(job.completedAt, null);
  job.report('processing');
  job.report('saving');
  assert.ok(job.fraction(performance.now()) >= .95);
  assert.equal(await job.run(async () => 'photo'), 'photo');
  assert.equal(job.fraction(performance.now()), 1);
});

test('failure and cancellation never check off a job, but a usable photo awaiting review does', async t => {
  for (const reason of [Error('failure'), new DOMException('cancelled', 'AbortError'), Object.assign(Error('review'), {code: 'FIT_REVIEW'})]) {
    const job = createImageProgress();
    t.after(() => job.dispose());
    await assert.rejects(job.run(async () => { throw reason; }), e => e === reason);
    assert.equal(job.completedAt !== null, reason.code === 'FIT_REVIEW');
  }
});

test('the second photo in a comparison continues from the first half of the track', t => {
  const job = createImageProgress();
  t.after(() => job.dispose());
  job.segment(0, 2)('saving');
  assert.ok(job.fraction(performance.now()) < .5);
  job.segment(1, 2)('working');
  assert.ok(job.fraction(performance.now()) >= .6);
  assert.equal(job.completedAt, null);
});
