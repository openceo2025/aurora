// 検査をまとめて順に走らせる。どれかが落ちたら、そこで止まる。
// 段を足すときは steps に1行足す。通常の検査はオフラインで動くこと。
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// pnpm から呼ばれたときは、その pnpm を使う。直接呼ばれたときは corepack を通す。
function pnpm(args) {
  const viaScript = process.env.npm_execpath;
  if (viaScript && /pnpm/.test(viaScript)) {
    return spawnSync(process.execPath, [viaScript, ...args], { cwd: root, stdio: "inherit" });
  }
  return spawnSync(`corepack pnpm ${args.join(" ")}`, { cwd: root, stdio: "inherit", shell: true });
}

function node(args) {
  return spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
}

// main から分かれたあとの変更（コミット済みも、まだのものも）に、行末の空白やぶつかりの印がないか。
// main がまだない、または枝分かれの元が分からないときは、手元の変更だけを見る。
function whitespace() {
  const base = spawnSync("git", ["merge-base", "main", "HEAD"], { cwd: root, encoding: "utf8" });
  const from = base.status === 0 ? base.stdout.trim() : "HEAD";
  const head = spawnSync("git", ["rev-parse", "--verify", "HEAD"], { cwd: root, encoding: "utf8" });
  if (head.status !== 0) return { status: 0 };
  return spawnSync("git", ["diff", "--check", from], { cwd: root, stdio: "inherit" });
}

const steps = [
  ["タスク票の検査", () => node([join("tools", "tasks.mjs"), "--check"])],
  ["書式の検査", () => node([join("tools", "format.mjs"), "--check"])],
  ["型検査", () => pnpm(["-r", "--if-present", "run", "typecheck"])],
  ["lint（依存の向きを含む）", () => pnpm(["run", "lint"])],
  ["道具の試験（lint の規則）", () => node(["--test", "tools/**/*.test.mjs"])],
  ["試験", () => pnpm(["-r", "--if-present", "run", "test"])],
  ["データの検査", () => pnpm(["-r", "--if-present", "run", "content:check"])],
  ["ビルド", () => pnpm(["-r", "--if-present", "run", "build"])],
  ["空白の検査", whitespace],
];

for (const [name, run] of steps) {
  console.log(`\n== ${name}`);
  const result = run();
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`\n「${name}」で止まりました。`);
    process.exit(result.status ?? 1);
  }
}
console.log("\n検査はすべて通りました。");
