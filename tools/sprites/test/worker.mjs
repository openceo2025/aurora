import { run, readJson, atomicJson } from '../pipeline.mjs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const [dir, mode] = process.argv.slice(2);
const queue = await readJson(join(dir,'queue.json'));
const config = await readJson(join(dir,'config.json'));
const comfy = {
  upload: async()=> 'ref.png',
  submit: async(_, token)=>{ await atomicJson(join(dir,'accepted.json'),{ token }); return 'one-prompt'; },
  recover: async token => (await readJson(join(dir,'accepted.json'))).token === token ? 'one-prompt' : undefined,
  poll: async()=>{ await atomicJson(join(dir,'polling.json'),{ pid:process.pid }); if(mode==='pause') { await delay(1000); return undefined; } return { history:{} }; },
  image: async()=>Buffer.from('fake image for lifecycle testing')
};
await run(queue,join(dir,'state.json'),config,{ comfy, inspect:async()=>({ calibrated:true,passed:true }),gpuMemory:()=>12,pollMs:1 });
