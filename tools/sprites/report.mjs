import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readJson, validateQueue, progress, attemptsOf } from './pipeline.mjs';
const [queuePath,statePath,outputPath]=process.argv.slice(2);
if(!outputPath) throw new Error('使い方: node tools/sprites/report.mjs <待ち行列JSON> <状態JSON> <報告.md>');
const queue=validateQueue(await readJson(queuePath));
const state=await readJson(statePath);
const average=values=>{const finite=values.filter(Number.isFinite);return finite.length?(finite.reduce((a,b)=>a+b,0)/finite.length).toFixed(3):'未測定';};
const rows=['# 立ち絵の実行結果','','生成待ち・準備・検査を分けて記録します。古い試行で合計がない場合は生成待ちだけを使います。手動描き直し前の履歴も時間に含みます。VRAMは端末全体のサンプル最大値。人の判定は別です。','', '| モデル | 枚数 | 合格 | 要確認 | 失敗 | 平均生成待ち秒 | 平均検査秒 | 平均合計秒 | 最大 VRAM(MiB) |','|---|---:|---:|---:|---:|---:|---:|---:|---:|'];
for(const model of new Set(queue.jobs.map(x=>x.model))){
  const records=queue.jobs.filter(j=>j.model===model).map(j=>state.jobs[j.key]).filter(Boolean);
  const attempts=records.flatMap(attemptsOf);
  const memory=attempts.map(x=>x.peakDeviceMiB).filter(Number.isFinite);
  rows.push(`|${model}|${queue.jobs.filter(x=>x.model===model).length}|${records.filter(x=>x.status==='done').length}|${records.filter(x=>x.status==='review').length}|${records.filter(x=>x.status==='failed').length}|${average(attempts.map(x=>x.wallSeconds))}|${average(attempts.map(x=>x.inspectionSeconds))}|${average(attempts.map(x=>x.totalSeconds??x.wallSeconds))}|${memory.length?Math.max(...memory):'未測定'}|`);
}
rows.push('', '```json',JSON.stringify(progress(queue,state),null,2),'```','','## 1枚ずつ','','| 番号 | 状態 | 近さ | 外枠のずれ | 背景の割合 | 検査秒 | 合計秒 |','|---|---|---:|---:|---:|---:|---:|');
for(const j of queue.jobs){const r=state.jobs[j.key];const a=r?.attempts.at(-1);const q=a?.qc;rows.push(`|${j.key}|${r?.status??'未実行'}|${q?.similarity??'未測定'}|${q?.bboxDelta??'未測定'}|${q?.borderBackgroundRatio??'未測定'}|${a?.inspectionSeconds??'未測定'}|${a?.totalSeconds??'未測定'}|`);}
await writeFile(resolve(outputPath),rows.join('\n')+'\n');
