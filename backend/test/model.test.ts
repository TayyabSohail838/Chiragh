// Checks that the backend gives the same answers as the training code, using sample photos exported by the training run.
// Skipped when no model is installed.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadEyeModel, preparePhoto } from '../src/vision.ts';

const root = join(import.meta.dirname, '..'), samples = join(import.meta.dirname, 'parity');
const ready = existsSync(join(root, 'models/model.onnx')) && existsSync(join(samples, 'expected.json'));

test('backend matches the training code on sample photos', { skip: !ready && 'no model installed' }, async (t) => {
  const model = (await loadEyeModel(join(root, 'models')))!;
  const expected = JSON.parse(readFileSync(join(samples, 'expected.json'), 'utf8')) as { file: string; refer: number; quality: number }[];
  let worst = 0, changed = 0;
  for (const e of expected) {
    const photo = await preparePhoto(readFileSync(join(samples, e.file)), model.info.size);
    const p = await model.predict(photo.rgb);
    const gap = Math.abs(p.refer - e.refer);
    worst = Math.max(worst, gap);
    if (p.refer >= model.info.referThreshold !== e.refer >= model.info.referThreshold) changed++;
    t.diagnostic(`${e.file} training ${e.refer.toFixed(3)} backend ${p.refer.toFixed(3)} quality ${e.quality.toFixed(2)}/${p.quality.toFixed(2)} ${photo.problem ?? ''}`);
    assert.equal(photo.problem, null, `${e.file}: a real retina photo was rejected`);
  }
  t.diagnostic(`largest difference ${worst.toFixed(3)}, changed decisions ${changed} of ${expected.length}`);
  assert.ok(worst < 0.1, `largest difference ${worst}`);
  assert.equal(changed, 0);
});
