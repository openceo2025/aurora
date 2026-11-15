import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, atomicJson, plan, validateQueue, run, progress, retry, assertReferences, unlockStopped } from './pipeline.mjs';

const [command, ...args] = process.argv.slice(2);
const opt = (key, fallback) => { const i = args.indexOf(key); return i < 0 ? fallback : args[i + 1]; };
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(opt('--root', join(here, '../..')));
const queuePath = resolve(opt('--queue', join(root, 'art-src/sprites/queue.json')));
const statePath = resolve(opt('--state', queuePath + '.state.json'));
try {
  if (command === 'unlock') {
    await unlockStopped(statePath);
  } else if (command === 'retry') {
    const keys = opt('--keys', '').split(',').filter(Boolean);
    if (!keys.length) throw new Error('--keys m001/smile_2,m001/think_2 の形で番号を指定してください。');
    await retry(statePath, keys, args.includes('--resolved-uncertain'));
  } else if (command === 'status') {
    console.log(JSON.stringify(progress(validateQueue(await readJson(queuePath)), await readJson(statePath)), null, 2));
  } else {
    const config = await readJson(resolve(opt('--config', join(here, 'config.local.json'))));
    for (const k of ['outputRoot', 'inspector', 'dinoModel']) config[k] = resolve(root, config[k]);
    for (const model of Object.values(config.models)) model.template = resolve(root, model.template);
    if (command === 'plan') {
      await atomicJson(queuePath, await plan(root, config, Number(opt('--batch', 1)), Number(opt('--batch-size', 10))));
      console.log(`待ち行列を書きました: ${queuePath}`);
    } else if (command === 'run') {
      if (!args.includes('--live-local')) throw new Error('作画は --live-local を付けたときだけ動きます。T-022 の了承後に使ってください。');
      const queue = validateQueue(await readJson(queuePath)); await assertReferences(queue);
      const controller = new AbortController();
      const stop = () => controller.abort(); process.once('SIGINT', stop); process.once('SIGTERM', stop);
      try {
        const limit = Number(opt('--limit', 0));
        if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('--limit は0以上の整数にしてください。');
        const state = await run(queue, statePath, config, { signal: controller.signal, limit, onProgress: x => console.log(JSON.stringify(x)) });
        console.log(JSON.stringify(progress(queue, state), null, 2));
        if (Object.values(state.jobs).some(x => ['uncertain', 'failed'].includes(x.status))) process.exitCode = 2;
      } finally { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); }
    } else throw new Error('使い方: node tools/sprites/cli.mjs <plan|run|status|retry> --config <設定JSON> [--queue <JSON>]');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
