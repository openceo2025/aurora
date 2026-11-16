import { InspectorClient } from './inspector-client.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, access, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { validateQueue, fillTemplate, localEndpoint, atomicJson, readJson, digest, run, retry, progress, acquireLock, hamming, Comfy, unlockStopped, plan, replaceAtomicFile, judgeMetrics } from './pipeline.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const job={ key:'m001/smile_2',look:'m001',sprite:'smile_2',model:'flux',prompt:'An adult smiling',seed:1,background:'#ff00ff',reference:'ref.png',references:['a.png','b.png','c.png','d.png'] };
const queue={version:1,jobs:[job]};
async function fixture(t) {
  const dir=await mkdtemp(join(process.env.SPRITES_TEST_TMPDIR ?? tmpdir(),'aurora-sprites-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const template=join(dir,'template.json');await atomicJson(template,{one:{class_type:'Fake',inputs:{text:'{{prompt}}',seed:'{{seed}}'}}});
  const config={outputRoot:join(dir,'out'),endpoint:'http://127.0.0.1:8190',models:{flux:{template,outputNode:'one'}}};
  const state=join(dir,'state.json');
  let submits=0;
  const comfy={ upload:async()=> 'ref.png',submit:async()=>{submits++;return 'one';},poll:async()=>({history:{}}),image:async()=>Buffer.from('result'),recover:async()=> 'one' };
  return {dir,config,state,comfy,count:()=>submits,inspect:async()=>({calibrated:true,passed:true}),gpuMemory:()=>10};
}
test('入力番号の重複とパス逸脱を拒む',()=>{
  assert.throws(()=>validateQueue({...queue,jobs:[job,job]}));
  assert.throws(()=>validateQueue({...queue,jobs:[{...job,look:'../escape'}]}));
  assert.throws(()=>validateQueue({...queue,jobs:[{...job,references:['a']}]}));
  assert.throws(()=>validateQueue({...queue,jobs:[{...job,seed:NaN}]}));
});
test('外部ホストと資格情報付き URL を拒む',()=>{
  for(const u of ['https://example.com','http://localhost:8190','http://127.0.0.1.evil.invalid','http://user:pw@127.0.0.1:8190']) assert.throws(()=>localEndpoint(u));
  assert.equal(localEndpoint('http://127.0.0.1:8190'),'http://127.0.0.1:8190');
});
test('テンプレートの seed は整数のまま、未設定は拒む',()=>{
  assert.deepEqual(fillTemplate({a:'{{seed}}',b:'{{prompt}}'},{seed:3,prompt:'test'}),{a:3,b:'test'});
  assert.throws(()=>fillTemplate({a:'{{missing}}'},{}));
});
test('同時起動を拒む',async t=>{
  const f=await fixture(t);const release=await acquireLock(f.state+'.lock');
  await assert.rejects(acquireLock(f.state+'.lock'),{code:'EEXIST'});await release();
});
test('完了済みは再投入しない',async t=>{
  const f=await fixture(t);const opts={...f};
  assert.equal((await run(queue,f.state,f.config,opts)).jobs[job.key].status,'done');
  await run(queue,f.state,f.config,opts);assert.equal(f.count(),1);
});
test('明確な失敗は初回と再試行3回で終える',async t=>{
  const f=await fixture(t);f.comfy.poll=async()=>({failed:true});
  const s=await run(queue,f.state,f.config,{...f});
  assert.equal(s.jobs[job.key].status,'failed');assert.equal(f.count(),4);
});
test('検査落ちは自動で戻し4回で印を付ける',async t=>{
  const f=await fixture(t);const s=await run(queue,f.state,f.config,{...f,inspect:async()=>({calibrated:true,passed:false})});
  assert.equal(s.jobs[job.key].status,'failed');assert.equal(f.count(),4);
});
test('未較正は合格に数えない',async t=>{
  const f=await fixture(t);const s=await run(queue,f.state,f.config,{...f,inspect:async()=>({calibrated:false,passed:false})});
  assert.equal(s.jobs[job.key].status,'review');assert.equal(progress(queue,s).remainingHours,null);
});
test('投入の通信切断を再開時に照合し、二重投入しない',async t=>{
  const f=await fixture(t);f.comfy.submit=async()=>{throw new Error('network disconnected after accept');};
  await assert.rejects(run(queue,f.state,f.config,{...f}));
  assert.equal((await readJson(f.state)).jobs[job.key].status,'submitting');
  f.comfy.submit=async()=>{throw new Error('must not submit twice');};
  const s=await run(queue,f.state,f.config,{...f});assert.equal(s.jobs[job.key].status,'done');
});
test('履歴で見つからない投入は結果不明にし、黙って描き直さない',async t=>{
  const f=await fixture(t);await atomicJson(f.state,{version:1,queueHash:digest(queue),jobs:{[job.key]:{status:'submitting',attempts:[{token:'x'}]}}});
  f.comfy.recover=async()=>undefined;
  const s=await run(queue,f.state,f.config,{...f});assert.equal(s.jobs[job.key].status,'uncertain');assert.equal(f.count(),0);
  await assert.rejects(retry(f.state,[job.key]));
  await retry(f.state,[job.key],true);assert.equal((await readJson(f.state)).jobs[job.key].status,'pending');
});
test('検査だけが失敗したときは、生成し直さず検査から再開',async t=>{
  const f=await fixture(t);await assert.rejects(run(queue,f.state,f.config,{...f,inspect:async()=>{throw new Error('missing local model');}}));
  assert.equal((await readJson(f.state)).jobs[job.key].status,'inspect');
  await run(queue,f.state,f.config,{...f});assert.equal(f.count(),1);
});
test('待ち行列を差し替えて同じ状態を使えない',async t=>{
  const f=await fixture(t);await run(queue,f.state,f.config,{...f});
  await assert.rejects(run({version:1,jobs:[{...job,prompt:'changed'}]},f.state,f.config,{...f}));
});
test('過去の投入を照合する HTTP の形',async()=>{
  const c=new Comfy('http://127.0.0.1:8190',async url=>Response.json(url.includes('/queue')?{queue_running:[[0,'id',{}, {auroraAttempt:'token'}]],queue_pending:[]} : {}));
  assert.equal(await c.recover('token'),'id');
});
test('画像の近似重複を判定する距離',()=>{
  assert.equal(hamming('0000000000000000','000000000000000f'),4);
  assert.equal(hamming(undefined,'000000000000000f'),Infinity);
});
test('10人ずつの陣と服ごとの参照を作り、不足は拒む',async t=>{
  const f=await fixture(t);await mkdir(join(f.dir,'content/looks'),{recursive:true});
  const c={fields:{catalogue:'sprites',lookId:'id',lookPrompt:'prompt',flavor:'flavor',spriteId:'id',spritePrompt:'prompt',outfit:'outfit'},styles:{clean:'anime'},commonPrompt:'same adult',looks:{},lookOrder:['m011','m001']};
  for(let i=1;i<=11;i++){
    const id='m'+String(i).padStart(3,'0');await atomicJson(join(f.dir,'content/looks',id+'.json'),{id,prompt:'an original adult',flavor:'clean'});
    c.looks[id]={model:'flux',background:'#ff00ff',outfits:{normal:{reference:'base.png',references:['a.png','b.png','c.png','d.png']}}};
  }
  await atomicJson(join(f.dir,'content/sprites.json'),{sprites:[{id:'smile_2',prompt:'smile',outfit:'normal'},{id:'think_2',prompt:'thinking',outfit:'normal'}]});
  const first=await plan(f.dir,c,1,10),second=await plan(f.dir,c,2,10);
  assert.equal(first.jobs.length,20);assert.equal(second.jobs.length,2);assert.equal(first.jobs[0].look,'m011');
  assert.equal(new Set([...first.jobs,...second.jobs].map(x=>x.key)).size,22);
  delete c.looks.m011.outfits.normal;await assert.rejects(plan(f.dir,c,1,10));
});
test('設定の保存先は全ワークフローの SaveImage と一致する',async()=>{
  const config=await readJson(join(here,'config.example.json'));
  const models=await readJson(join(here,'workflows/models.json'));
  assert.deepEqual(config.models,models);
  for(const m of Object.values(models)){
    const g=await readJson(join(here,'../..',m.template));assert.equal(g[m.outputNode].class_type,'SaveImage');
  }
});
test('実際の別プロセスを止めて、投入済みの1枚から再開',async t=>{
  const f=await fixture(t);await atomicJson(join(f.dir,'queue.json'),queue);await atomicJson(join(f.dir,'config.json'),f.config);
  const worker=join(here,'test/worker.mjs');
  const first=spawn(process.execPath,[worker,f.dir,'pause'],{windowsHide:true,stdio:'pipe'});
  t.after(()=>{if(first.exitCode===null)first.kill();});
  let ready=false;
  for(let i=0;i<100;i++){try{await access(join(f.dir,'polling.json'));ready=true;break;}catch{await delay(25);}}
  assert.ok(ready,'別プロセスが画像の完了待ちに入った');
  const stopped=once(first,'exit');first.kill();await stopped;
  assert.equal((await readJson(f.state)).jobs[job.key].status,'submitted');
  await unlockStopped(f.state);
  const acceptedBefore=await readFile(join(f.dir,'accepted.json'),'utf8');
  const second=spawn(process.execPath,[worker,f.dir,'finish'],{windowsHide:true,stdio:'pipe'});
  let errors='';second.stderr.on('data',x=>errors+=x);const [exitCode]=await once(second,'exit');assert.equal(exitCode,0,errors);
  assert.equal((await readJson(f.state)).jobs[job.key].status,'done');
  assert.equal(await readFile(join(f.dir,'accepted.json'),'utf8'),acceptedBefore);
});

test('参照の束は基準絵1枚を使い、差分は異なる4視点を使う', async()=>{
  const models=await readJson(join(here,'workflows/models.json'));
  for(const family of ['flux','flux3']){
    const reference=await readJson(join(here,'../..',models[family+'-reference'].template));
    const variants=await readJson(join(here,'../..',models[family].template));
    const loaded=g=>Object.values(g).filter(n=>n.class_type==='LoadImage').map(n=>n.inputs.image);
    assert.deepEqual(loaded(reference),['{{ref0}}']);
    assert.deepEqual(loaded(variants),['{{ref0}}','{{ref1}}','{{ref2}}','{{ref3}}']);
    const encodeCount=g=>Object.values(g).filter(n=>n.class_type==='VAEEncode').length;
    assert.equal(encodeCount(reference),1);assert.equal(encodeCount(variants),4);
  }
});

test('検査の待ち時間を合計と見積もりに含め、生成待ちと分ける',async t=>{
  const f=await fixture(t);
  const state=await run(queue,f.state,f.config,{...f,inspect:async()=>{await delay(30);return {calibrated:true,passed:true,dhash:'0011001100110011'};}});
  const attempt=state.jobs[job.key].attempts.at(-1);
  assert.ok(attempt.inspectionSeconds>=0.02);
  assert.ok(attempt.prepareSeconds>=0);
  assert.ok(attempt.totalSeconds>=attempt.wallSeconds+0.02);
  assert.equal(progress(queue,state).measuredWallSeconds,attempt.totalSeconds);
});

test('指定した描き直しは新しいseedを使い、古い試行も保持する',async t=>{
  const f=await fixture(t);const seeds=[];
  f.comfy.submit=async prompt=>{seeds.push(prompt.one.inputs.seed);return 'one';};
  await run(queue,f.state,f.config,{...f});
  await retry(f.state,[job.key]);
  const state=await run(queue,f.state,f.config,{...f});
  assert.deepEqual(seeds,[1,2]);
  assert.equal(state.jobs[job.key].previousRuns[0].attempts.length,1);
  const record=state.jobs[job.key];
  assert.equal(progress(queue,state).measuredWallSeconds,record.attempts[0].totalSeconds+record.previousRuns[0].attempts[0].totalSeconds);
});
test('連続検査は同じ子プロセスを使い、終了できる',async t=>{
  const f=await fixture(t);const worker=join(f.dir,'inspector.mjs');
  await writeFile(worker,`import{createInterface}from'node:readline';let n=0;createInterface({input:process.stdin}).on('line',line=>{const r=JSON.parse(line);console.log(JSON.stringify({id:r.id,ok:true,metrics:{n:++n,pid:process.pid}}));});`);
  const client=new InspectorClient({python:process.execPath,inspector:worker});t.after(()=>client.close());
  const a=await client.inspect('a',job),b=await client.inspect('b',job);
  assert.equal(a.pid,b.pid);assert.equal(a.n,1);assert.equal(b.n,2);
  await client.close();assert.equal(client.finished,true);
});
test('検査プロセスの異常終了を失敗として返す',async t=>{
  const f=await fixture(t);const worker=join(f.dir,'inspector.mjs');
  await writeFile(worker,`process.stdin.once('data',()=>process.exit(3));`);
  const client=new InspectorClient({python:process.execPath,inspector:worker});t.after(()=>client.close());
  await assert.rejects(client.inspect('a',job),/画像検査/);
});

test('比較に選んだ同じ参照4枚を両モデルへ渡す',async t=>{
  const f=await fixture(t);const refs=['front','angle','side','face'].map(view=>join(f.dir,view+'.png'));
  const outfits=Object.fromEntries(['normal','formal','sport','off'].map(outfit=>[outfit,refs]));
  const choice={base:join(f.dir,'base.png'),approvedBase:true,approvedReferences:{flux:true,flux3:true},referenceBundles:{flux:outfits,flux3:outfits}};
  const selection=join(f.dir,'selection.json'),target=join(f.dir,'pilot.json');
  await atomicJson(selection,{'pilot-nao':choice,'pilot-sumika':choice});
  const child=spawn(process.execPath,[join(here,'pilot.mjs'),'variants',target,selection],{windowsHide:true,stdio:'pipe'});
  let errors='';child.stderr.on('data',x=>errors+=x);const [code]=await once(child,'exit');assert.equal(code,0,errors);
  const actual=await readJson(target);assert.equal(actual.jobs.length,80);
  for(const j of actual.jobs)assert.deepEqual(j.references,refs);
});

test('一時的なWindowsの置換ロックは同じrenameで再試行する',async()=>{
  let calls=0;
  const count=await replaceAtomicFile('temp','target',async(from,to)=>{assert.equal(from,'temp');assert.equal(to,'target');if(++calls<3)throw Object.assign(new Error('locked'),{code:'EPERM'});});
  assert.equal(count,3);
  let fatal=0;await assert.rejects(replaceAtomicFile('temp','target',async()=>{fatal++;throw Object.assign(new Error('I/O failure'),{code:'EIO'});}),/I\/O failure/);
  assert.equal(fatal,1);
});

test('人物を測れても背景が不均一なら自動合格にしない',()=>{
  const config={thresholds:{calibrated:true,similarityMin:.7,bboxDeltaMax:.2,borderBackgroundMin:.88,foregroundMin:.2,foregroundMax:.65,duplicateHammingMax:-1,backgroundSpreadMax:30}};
  const metrics={similarity:.9,bboxDelta:.04,borderBackgroundRatio:.95,foregroundRatio:.4,backgroundSpread:15,geometryValid:true,referenceGeometryValid:true};
  assert.equal(judgeMetrics(metrics,config).passed,true);
  assert.equal(judgeMetrics({...metrics,geometryValid:false},config).passed,false);
  assert.equal(judgeMetrics({...metrics,backgroundSpread:60},config).passed,false);
  assert.throws(()=>judgeMetrics({...metrics,backgroundSpread:NaN},config));
});
