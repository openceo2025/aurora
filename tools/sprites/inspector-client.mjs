import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

// Requests are serial; the Python process keeps only the local CPU DINO model.
export class InspectorClient {
  constructor(config) { this.config = config; this.sequence = 0; this.finished = false; }
  start() {
    this.child = spawn(this.config.python, [this.config.inspector, '--serve'], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', PYTHONDONTWRITEBYTECODE: '1' }
    });
    this.closed = new Promise(resolve => this.child.once('close', () => { this.finished = true; this.fail(new Error('画像検査プロセスが終了しました。画像は保存済みです。')); resolve(); }));
    this.child.once('error', () => this.fail(new Error('画像検査プロセスを起動できません。')));
    this.child.stdin.on('error', error => this.fail(error));
    this.child.stderr.on('data', () => {}); // Model progress must not block the pipe.
    createInterface({ input: this.child.stdout }).on('line', line => {
      if (!line.trim()) return;
      try {
        const data = JSON.parse(line);
        if (!this.pending || data.id !== this.pending.id) throw new Error('画像検査の応答が一致しません。');
        const current = this.pending; this.pending = undefined; clearTimeout(current.timer);
        if (data.ok !== true) current.reject(new Error('画像検査に失敗しました。画像は保存済みです。'));
        else current.resolve(data.metrics);
      } catch (error) { this.fail(error); this.child.kill(); }
    });
  }
  fail(error) {
    if (this.pending) { const current = this.pending; this.pending = undefined; clearTimeout(current.timer); current.reject(error); }
  }
  inspect(image, job) {
    if (this.finished) return Promise.reject(new Error('画像検査は終了済みです。'));
    if (this.pending) return Promise.reject(new Error('画像検査を同時に要求できません。'));
    if (!this.child) this.start();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.fail(new Error('画像検査が制限時間を超えました。画像は保存済みです。')); this.child.kill(); }, this.config.inspectionTimeoutMs ?? 180000);
      this.pending = { id, resolve, reject, timer };
      this.child.stdin.write(JSON.stringify({ id, image, reference: job.reference, background: job.background, model: this.config.dinoModel }) + '\n', error => { if (error) this.fail(error); });
    });
  }
  async close() {
    if (!this.child || this.finished) return;
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill(), 3000);
    try { await this.closed; } finally { clearTimeout(timer); }
  }
}
