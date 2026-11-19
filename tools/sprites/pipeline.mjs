// ローカル作画専用。画像・状態・測定値は art-src に置く。
import { InspectorClient } from './inspector-client.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, rename, open, unlink, readdir, stat } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export const digest = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
export async function replaceAtomicFile(temp, path, renameFile = rename) {
  for (let attempt = 0; ; attempt++) {
    try { await renameFile(temp, path); return attempt + 1; }
    catch (error) {
      // Windows readers/AV may briefly deny replacement. Keep the destination
      // intact and retry the same atomic rename; never delete it first.
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 9) throw error;
      await delay(Math.min(20 * 2 ** attempt, 250));
    }
  }
}
export async function atomicJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  const handle = await open(temp, 'wx');
  try { await handle.writeFile(JSON.stringify(value, null, 2) + '\n'); await handle.sync(); }
  finally { await handle.close(); }
  await replaceAtomicFile(temp, path);
}
export function identifier(value) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value)) throw new Error(`不正な番号: ${String(value)}`);
  return value;
}
export function localEndpoint(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password || url.pathname !== '/') throw new Error('接続先は http://127.0.0.1:8190 のようなローカル限定の URL にしてください。');
  return url.origin;
}
export function validateQueue(queue) {
  if (queue.version !== 1 || !Array.isArray(queue.jobs) || queue.jobs.length === 0) throw new Error('version:1 と空でない jobs が必要です。');
  const keys = new Set();
  for (const j of queue.jobs) {
    identifier(j.look); identifier(j.sprite); identifier(j.model);
    if (j.key !== `${j.look}/${j.sprite}` || keys.has(j.key)) throw new Error('出力の番号が重複、または key が不正です。');
    keys.add(j.key);
    if (typeof j.prompt !== 'string' || !j.prompt.trim() || !Number.isSafeInteger(j.seed) || j.seed < 0 || j.seed > 0xffffffff) throw new Error(`指示文または seed が不正: ${j.key}`);
    if (!['base', 'reference', 'variant'].includes(j.phase ?? 'variant')) throw new Error('phase が不正です。');
    if (j.phase !== 'base' && (typeof j.reference !== 'string' || !j.reference || !Array.isArray(j.references) || j.references.length !== 4 || j.references.some(x => typeof x !== 'string' || !x))) throw new Error(`基準絵と参照4枚が必要: ${j.key}`);
    if (!/^#[0-9a-f]{6}$/i.test(j.background)) throw new Error(`背景色が不正: ${j.key}`);
  }
  return queue;
}
const field = (data, path) => path.split('.').reduce((v, k) => v?.[k], data);
// content の実際の項目名を fields で指定する。服の省略だけは契約と同じ既定値。
export async function plan(root, config, batch = 1, batchSize = 10) {
  if (![batch, batchSize].every(x => Number.isSafeInteger(x) && x > 0)) throw new Error('陣と人数は正の整数にしてください。');
  const dir = join(root, 'content', 'looks');
  let names;
  try { names = (await readdir(dir)).filter(x => x.endsWith('.json')).sort(); }
  catch (e) { if (e.code === 'ENOENT') throw new Error('content/looks がまだありません。T-023 の取り込みを待ってください。'); throw e; }
  const data = await readJson(join(root, 'content', 'sprites.json'));
  const sprites = Array.isArray(data) ? data : field(data, config.fields.catalogue);
  if (!Array.isArray(sprites) || !sprites.length) throw new Error('絵の目録を読めません。fields.catalogue を確認してください。');
  if (config.lookOrder?.length) {
    const requested = config.lookOrder.map(identifier);
    if (new Set(requested).size !== requested.length || requested.some(id => !names.includes(`${id}.json`))) throw new Error('lookOrder の番号が重複、または見た目のファイルにありません。');
    names = [...requested.map(id => `${id}.json`), ...names.filter(name => !requested.includes(name.slice(0,-5)))];
  }
  const jobs = [];
  for (const filename of names.slice((batch - 1) * batchSize, batch * batchSize)) {
    const look = await readJson(join(dir, filename));
    const id = identifier(field(look, config.fields.lookId));
    const appearance = field(look, config.fields.lookPrompt);
    // 服ちがいの見た目文（T-031）。人物データの outfits.<服>.prompt。設定の appearancePrompt があれば、そちらを優先する。
    const lookOutfits = config.fields.lookOutfits ? field(look, config.fields.lookOutfits) : undefined;
    const style = config.styles[field(look, config.fields.flavor)];
    const selected = config.looks[id];
    if (typeof appearance !== 'string' || !appearance.trim() || !style || !selected) throw new Error(`${id}: 見た目、味の共通文、基準絵の選択が足りません。`);
    for (const sprite of sprites) {
      const spriteId = identifier(field(sprite, config.fields.spriteId));
      const expression = field(sprite, config.fields.spritePrompt);
      // Sprite.outfit in contracts defaults to 'default' when omitted in JSON.
      const rawOutfit = field(sprite, config.fields.outfit);
      const outfit = identifier(rawOutfit === undefined ? 'default' : rawOutfit);
      const ref = selected.outfits?.[outfit];
      const ownOutfit = outfit === 'default' ? undefined : lookOutfits?.[outfit]?.prompt;
      const variantAppearance = ref?.appearancePrompt ?? ownOutfit ?? appearance;
      if (!ref || typeof expression !== 'string' || !expression.trim() || typeof variantAppearance !== 'string' || !variantAppearance.trim()) throw new Error(`${id}/${spriteId}: 服ごとの参照、または指示文が足りません。`);
      jobs.push({ key: `${id}/${spriteId}`, look: id, sprite: spriteId, model: selected.model,
        seed: Number.parseInt(digest(`${id}/${spriteId}`).slice(0, 8), 16),
        prompt: `${variantAppearance}. ${style}. ${expression}. ${config.commonPrompt} Solid flat background ${selected.background}.`,
        background: selected.background, reference: resolve(root, ref.reference), references: ref.references.map(x => resolve(root, x)) });
    }
  }
  return validateQueue({ version: 1, jobs });
}
export function fillTemplate(template, values) {
  function visit(value) {
    if (typeof value === 'string') {
      const match = /^\{\{([a-z0-9_]+)\}\}$/i.exec(value);
      if (match) { if (!(match[1] in values)) throw new Error(`テンプレートの値がありません: ${match[1]}`); return values[match[1]]; }
      if (value.includes('{{')) throw new Error('置き換えの印は値全体に書いてください。');
      return value;
    }
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)]));
    return value;
  }
  return visit(template);
}
export class Comfy {
  constructor(endpoint, fetcher = fetch) { this.base = localEndpoint(endpoint); this.fetch = fetcher; }
  async request(path, options = {}) {
    const response = await this.fetch(this.base + path, { ...options, signal: AbortSignal.timeout(30000), redirect: 'error' });
    if (!response.ok) {
      const error = new Error(`ComfyUI ${path}: HTTP ${response.status}`);
      // 400 は投入前の入力エラー。5xx・通信切断は受け付けた可能性がある。
      error.definite = response.status === 400;
      throw error;
    }
    return response;
  }
  async json(path, options) { return (await this.request(path, options)).json(); }
  async submit(prompt, token) {
    const data = await this.json('/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, client_id: token, extra_data: { auroraAttempt: token } }) });
    if (!data.prompt_id || Object.keys(data.node_errors ?? {}).length) throw Object.assign(new Error('ComfyUI が prompt_id を返しませんでした。結果を照合します。'), { definite: false });
    return data.prompt_id;
  }
  async recover(token) {
    const queue = await this.json('/queue');
    const history = await this.json('/history?max_items=1000');
    const hits = [...(queue.queue_running ?? []), ...(queue.queue_pending ?? []), ...Object.values(history).map(x => x.prompt)].filter(x => x?.[3]?.auroraAttempt === token);
    const ids = [...new Set(hits.map(x => x[1]))];
    if (ids.length > 1) throw new Error('同じ操作の結果が複数あります。手で確認してください。');
    return ids[0];
  }
  async poll(id) {
    const result = (await this.json(`/history/${encodeURIComponent(id)}`))[id];
    if (!result) {
      const q = await this.json('/queue');
      const present = [...(q.queue_running ?? []), ...(q.queue_pending ?? [])].some(x => x[1] === id);
      return present ? undefined : { lost: true };
    }
    if (result.status?.status_str === 'error' || result.status?.messages?.some(x => ['execution_error', 'execution_interrupted'].includes(x[0]))) return { failed: true, history: result };
    if (result.status?.completed !== true) return undefined;
    return { history: result };
  }
  async upload(path) {
    const bytes = await readFile(path);
    const name = `${digest(bytes)}.png`;
    const form = new FormData(); form.set('image', new Blob([bytes], { type: 'image/png' }), name); form.set('overwrite', 'false');
    const data = await this.json('/upload/image', { method: 'POST', body: form });
    if (!data.name || (data.subfolder && /(^|[/\\])\.\.([/\\]|$)/.test(data.subfolder))) throw new Error('アップロード先が不正です。');
    return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
  }
  async image(history, outputNode) {
    const images = history.outputs?.[outputNode]?.images;
    if (!Array.isArray(images) || images.length !== 1 || images[0].type !== 'output') throw new Error('指定した SaveImage の出力が1枚ではありません。');
    const query = new URLSearchParams(images[0]);
    const bytes = Buffer.from(await (await this.request(`/view?${query}`)).arrayBuffer());
    if (!bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('生成結果が PNG ではありません。');
    return bytes;
  }
}
export async function acquireLock(path) {
  await mkdir(dirname(path), { recursive: true });
  const handle = await open(path, 'wx');
  await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  return async () => { await handle.close(); await unlink(path); };
}
export async function unlockStopped(statePath) {
  const path = `${statePath}.lock`;
  const { pid } = await readJson(path);
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('ロックの PID が不正です。');
  try { process.kill(pid, 0); }
  catch (e) { if (e.code === 'ESRCH') { await unlink(path); return; } throw e; }
  throw new Error(`PID ${pid} は動いています。ロックは外しません。`);
}
export const attemptsOf = record => [...(record.previousRuns ?? []).flatMap(run => run.attempts ?? []), ...record.attempts];
export function progress(queue, state) {
  const records = queue.jobs.map(j => state.jobs[j.key]).filter(Boolean);
  const done = records.filter(x => x.status === 'done').length;
  const elapsed = records.reduce((s, x) => s + attemptsOf(x).reduce((t, a) => t + (a.totalSeconds ?? a.wallSeconds ?? 0), 0), 0);
  const looks = [...new Set(queue.jobs.map(j => j.look))];
  return { total: queue.jobs.length, done, reviewed: records.filter(x => x.status === 'review').length,
    failed: records.filter(x => x.status === 'failed').length, uncertain: records.filter(x => x.status === 'uncertain').length,
    peopleDone: looks.filter(id => queue.jobs.filter(j => j.look === id).every(j => state.jobs[j.key]?.status === 'done')).length,
    people: looks.length, measuredWallSeconds: elapsed,
    remainingHours: done ? ((queue.jobs.length - done) * elapsed / done / 3600) : null,
    full15000Hours: done ? 15000 * elapsed / done / 3600 : null };
}
export function gpuMemory() {
  const result = spawnSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits', '--id=0'], { encoding: 'utf8', windowsHide: true, timeout: 2000 });
  const value = Number(result.stdout?.trim());
  return result.status === 0 && Number.isFinite(value) ? value : null;
}
export function hamming(a, b) {
  if (!/^[0-9a-f]{16}$/i.test(a ?? '') || !/^[0-9a-f]{16}$/i.test(b ?? '')) return Infinity;
  let x = BigInt('0x' + a) ^ BigInt('0x' + b); let count = 0;
  while (x) { count++; x &= x - 1n; }
  return count;
}
export async function inspectImage(image, job, config) {
  const result = spawnSync(config.python, [config.inspector, '--image', image, '--reference', job.reference, '--background', job.background, '--model', config.dinoModel], {
    encoding: 'utf8', windowsHide: true, timeout: 180000,
    env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' }
  });
  if (result.status !== 0) throw new Error(`画像検査に失敗しました。画像は保存済みです。${result.stderr?.slice(-1000) ?? ''}`);
  return judgeMetrics(JSON.parse(result.stdout), config);
}
export function judgeMetrics(m, config) {
  const t = config.thresholds;
  const metrics = ['similarity', 'bboxDelta', 'borderBackgroundRatio', 'foregroundRatio', 'backgroundSpread'];
  if (metrics.some(k => !Number.isFinite(m[k]))) throw new Error('画像検査の数値が不正です。');
  const calibrated = t?.calibrated === true && ['similarityMin', 'bboxDeltaMax', 'borderBackgroundMin', 'foregroundMin', 'foregroundMax', 'duplicateHammingMax', 'backgroundSpreadMax'].every(k => Number.isFinite(t[k]));
  const passed = calibrated && m.geometryValid === true && m.referenceGeometryValid === true && m.backgroundSpread <= t.backgroundSpreadMax && m.similarity >= t.similarityMin && m.bboxDelta <= t.bboxDeltaMax && m.borderBackgroundRatio >= t.borderBackgroundMin && m.foregroundRatio >= t.foregroundMin && m.foregroundRatio <= t.foregroundMax;
  return { ...m, calibrated, passed };
}
export async function run(queue, statePath, config, options = {}) {
  validateQueue(queue);
  const release = await acquireLock(`${statePath}.lock`);
  const hash = digest(queue);
  const abort = options.signal;
  let state;
  let inspectionService;
  try {
    try { state = await readJson(statePath); } catch (e) { if (e.code !== 'ENOENT') throw e; state = { version: 1, queueHash: hash, jobs: {} }; }
    if (state.queueHash !== hash || state.version !== 1) throw new Error('待ち行列が前回から変わっています。別の状態ファイルを使ってください。');
    const comfy = options.comfy ?? new Comfy(config.endpoint);
    const inspect = options.inspect ?? (config.inspectionMode === 'persistent' ? async (path, job) => { inspectionService ??= new InspectorClient(config); return judgeMetrics(await inspectionService.inspect(path, job), config); } : (path, job) => inspectImage(path, job, config));
    const measure = options.gpuMemory ?? gpuMemory;
    const save = () => atomicJson(statePath, state);
    let processed = 0;
    for (const job of queue.jobs) {
      if (abort?.aborted || (options.limit && processed >= options.limit)) break;
      const record = state.jobs[job.key] ??= { status: 'pending', attempts: [] };
      if (['done', 'failed', 'uncertain', 'review'].includes(record.status)) continue;
      const model = config.models[job.model];
      if (!model) throw new Error(`モデルの設定がありません: ${job.model}`);
      const target = join(config.outputRoot, job.look, `${job.sprite}.png`);
      let attempt = record.attempts.at(-1);
      if (['submitting', 'submitted', 'inspect'].includes(record.status) && attempt) { attempt.resumedAt = new Date().toISOString(); attempt.excludeFromThroughput = true; }
      try {
        if (record.status === 'submitting') {
          const recovered = await comfy.recover(attempt.token);
          if (!recovered) { record.status = 'uncertain'; record.error = '投入の結果を照合できません。自動で送り直しません。'; await save(); continue; }
          attempt.promptId = recovered; record.status = 'submitted'; await save();
        }
        while (!abort?.aborted && !['done', 'failed', 'uncertain', 'review'].includes(record.status)) {
          if (record.status === 'pending') {
            if (record.attempts.length >= 4) { record.status = 'failed'; await save(); break; }
            const preparationStarted = Date.now();
            const references = [];
            for (const ref of job.references ?? []) references.push(await comfy.upload(ref));
            const template = await readJson(model.template);
            const prompt = fillTemplate(template, { prompt: job.prompt, seed: (job.seed + (record.seedOffset ?? 0) + record.attempts.length) >>> 0, ref0: references[0], ref1: references[1], ref2: references[2], ref3: references[3], prefix: `aurora/${job.look}/${job.sprite}` });
            attempt = { prepareSeconds: (Date.now() - preparationStarted) / 1000, token: randomUUID(), startedAt: new Date().toISOString(), payloadHash: digest(prompt), peakDeviceMiB: measure() };
            record.attempts.push(attempt); record.status = 'submitting'; await save();
            try { attempt.promptId = await comfy.submit(prompt, attempt.token); record.status = 'submitted'; await save(); }
            catch (e) {
              if (!e.definite) { record.error = e.message; await save(); throw e; }
              attempt.error = e.message; attempt.wallSeconds = (Date.now() - Date.parse(attempt.startedAt)) / 1000;
              record.status = 'pending'; await save(); continue;
            }
          }
          if (record.status === 'submitted') {
            const result = await comfy.poll(attempt.promptId);
            const sample = measure();
            if (sample !== null) attempt.peakDeviceMiB = Math.max(sample, attempt.peakDeviceMiB ?? 0);
            if (!result) { await save(); await delay(options.pollMs ?? 1000, undefined, { signal: abort }); continue; }
            if (result.lost) { record.status = 'uncertain'; record.error = 'ComfyUI の履歴と待ち行列から消えました。自動で送り直しません。'; await save(); break; }
            attempt.wallSeconds = (Date.now() - Date.parse(attempt.startedAt)) / 1000;
            attempt.finishedAt = new Date().toISOString();
            if (result.failed) { attempt.error = 'ComfyUI execution_error/interrupted'; record.status = 'pending'; await save(); continue; }
            const bytes = await comfy.image(result.history, model.outputNode);
            await mkdir(dirname(target), { recursive: true });
            // 再試行の絵と測定を残す。取り込み対象は art-src の外へ出さない。
            const archive = `${target}.${attempt.token}.png`;
            await writeFile(archive, bytes); await writeFile(target, bytes);
            attempt.imageHash = digest(bytes); record.status = 'inspect'; await save();
          }
          if (record.status === 'inspect') {
            const inspectionStarted = Date.now();
            const qc = ['base', 'reference'].includes(job.phase) ? { calibrated: false, passed: false, needsOwnerReview: true } : await inspect(target, job);
            attempt.inspectionSeconds = (Date.now() - inspectionStarted) / 1000;
            attempt.totalSeconds = (attempt.prepareSeconds ?? 0) + (attempt.wallSeconds ?? 0) + attempt.inspectionSeconds;
            const duplicate = Object.entries(state.jobs).some(([key, r]) => key !== job.key && r.status === 'done' && (r.attempts.at(-1)?.imageHash === attempt.imageHash || (key.split('/')[0] === job.look && hamming(r.attempts.at(-1)?.qc?.dhash, qc.dhash) <= (config.thresholds?.duplicateHammingMax ?? -1))));
            attempt.qc = { ...qc, duplicate }; await atomicJson(`${target}.json`, { job, attempt });
            record.status = !qc.calibrated ? 'review' : qc.passed && !duplicate ? 'done' : 'pending';
            await save();
          }
        }
      } catch (error) {
        record.error = String(error.message); await save();
        // 通信異常で他の画像を重ねて投入しない。状態を保って終了する。
        if (!abort?.aborted) throw error;
        break;
      }
      processed++;
      options.onProgress?.(progress(queue, state));
    }
    return state;
  } finally { try { await inspectionService?.close(); } finally { await release(); } }
}
export async function retry(statePath, keys, resolveUncertain = false) {
  const release = await acquireLock(`${statePath}.lock`);
  try {
    const state = await readJson(statePath);
    for (const key of keys) {
      const r = state.jobs[key];
      if (!r) throw new Error(`状態にない番号: ${key}`);
      if (['submitted', 'submitting', 'inspect'].includes(r.status)) throw new Error('実行中の番号は戻せません。まず run を再開してください。');
      if (r.status === 'uncertain' && !resolveUncertain) throw new Error('結果不明です。ComfyUI を手で照合し、--resolved-uncertain を付けてください。');
      r.previousRuns ??= []; r.previousRuns.push({ status: r.status, attempts: r.attempts, seedOffset: r.seedOffset ?? 0 });
      r.seedOffset = ((r.seedOffset ?? 0) + r.attempts.length) >>> 0;
      r.status = 'pending'; r.attempts = []; delete r.error;
    }
    await atomicJson(statePath, state);
  } finally { await release(); }
}
export async function assertReferences(queue) {
  for (const path of new Set(queue.jobs.flatMap(j => j.phase === 'base' ? [] : [j.reference, ...j.references]))) {
    if (!(await stat(path)).isFile()) throw new Error(`参照画像がありません: ${path}`);
  }
}
