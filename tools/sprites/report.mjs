import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readJson, validateQueue, progress } from './pipeline.mjs';
const [queuePath,statePath,outputPath]=process.argv.slice(2);
if(!outputPath) throw new Error('使い方: node tools/sprites/report.mjs <待ち行列JSON> <状態JSON> <報告.md>');
const queue=validateQueue(await readJson(queuePath));
const state=await readJson(statePath);
const rows=['# 立ち絵の実行結果','','測定には待ち時間・読み込み・再試行を含みます。VRAM は GPU 全体のサンプル最大値です。人の判定は別です。','', '| モデル | 枚数 | 合格 | 要確認 | 失敗 | 平均秒/完了した試行 | 最大 VRAM(MiB) |','|---|---:|---:|---:|---:|---:|---:|'];
for(const model of new Set(queue.jobs.map(x=>x.model))){
  const records=queue.jobs.filter(j=>j.model===model).map(j=>state.jobs[j.key]).filter(Boolean);
  const attempts=records.flatMap(x=>x.attempts);
  const times=attempts.map(x=>x.wallSeconds).filter(Number.isFinite);
  const memory=attempts.map(x=>x.peakDeviceMiB).filter(Number.isFinite);
  rows.push(`|${model}|${queue.jobs.filter(x=>x.model===model).length}|${records.filter(x=>x.status==='done').length}|${records.filter(x=>x.status==='review').length}|${records.filter(x=>x.status==='failed').length}|${times.length?(times.reduce((a,b)=>a+b,0)/times.length).toFixed(2):'未測定'}|${memory.length?Math.max(...memory):'未測定'}|`);
}
rows.push('', '```json',JSON.stringify(progress(queue,state),null,2),'```','','## 1枚ずつ','','| 番号 | 状態 | 近さ | 外枠のずれ | 背景の割合 |','|---|---|---:|---:|---:|');
for(const j of queue.jobs){const r=state.jobs[j.key];const q=r?.attempts.at(-1)?.qc;rows.push(`|${j.key}|${r?.status??'未実行'}|${q?.similarity??'未測定'}|${q?.bboxDelta??'未測定'}|${q?.borderBackgroundRatio??'未測定'}|`);}
await writeFile(resolve(outputPath),rows.join('\n')+'\n');
