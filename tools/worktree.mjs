// タスク票1枚につき、作業フォルダ1つとブランチ1本を作り、検査を通してから main に取り込む。
//   node tools/worktree.mjs new  T-001   ../aurora-worktrees/T-001 と t/T-001 を作る
//   node tools/worktree.mjs land T-001   main を取り込み、検査し、main を進め、片付ける
//   node tools/worktree.mjs list
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";

function git(args, cwd, { quiet = false } = {}) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.error) fail(result.error.message);
  if (!quiet && result.stdout.trim()) console.log(result.stdout.trim());
  if (!quiet && result.stderr.trim()) console.error(result.stderr.trim());
  return result;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function corepackPnpm(args, cwd) {
  return spawnSync(`corepack pnpm ${args.join(" ")}`, { cwd, stdio: "inherit", shell: true });
}

// 最初に並ぶのが、元の checkout（main を置く場所）。
function mainCheckout() {
  const listed = git(["worktree", "list", "--porcelain"], process.cwd(), { quiet: true });
  if (listed.status !== 0) fail("git のリポジトリの中で実行してください。");
  const first = /^worktree (.+)$/m.exec(listed.stdout);
  if (!first) fail("作業フォルダの一覧を読めませんでした。");
  return first[1].trim();
}

const [action, id] = process.argv.slice(2);
const main = mainCheckout();
const home = join(dirname(main), `${basename(main)}-worktrees`);

if (action === "list") {
  git(["worktree", "list"], main);
  process.exit(0);
}

if (!/^T-\d{3}$/.test(id ?? "")) fail("使い方: worktree <new|land|list> T-001");
const dir = join(home, id);
const branch = `t/${id}`;

if (action === "new") {
  const packet = readdirSync(join(main, "tasks")).find((name) => name.startsWith(`${id}-`));
  if (!packet) fail(`tasks/${id}-*.md がありません。`);
  if (existsSync(dir)) fail(`すでにあります: ${dir}`);
  const added = git(["worktree", "add", dir, "-b", branch, "main"], main);
  if (added.status !== 0) fail("作業フォルダを作れませんでした。.git に書けない環境では、ここで止まって報告してください。");
  const installed = corepackPnpm(["install", "--frozen-lockfile", "--prefer-offline"], dir);
  if (installed.status !== 0) fail("依存の導入に失敗しました。");
  console.log(`\n作業フォルダ: ${dir}\nブランチ: ${branch}\nタスク票: tasks/${packet}`);
  process.exit(0);
}

if (action === "land") {
  if (!existsSync(dir)) fail(`作業フォルダがありません: ${dir}`);
  const dirty = git(["status", "--porcelain"], dir, { quiet: true });
  if (dirty.stdout.trim()) fail("コミットしていない変更があります。コミットしてから、もう一度実行してください。");

  // 先に main を取り込む。ぶつかったら、作業フォルダの中で直してもらう。
  const merged = git(["merge", "--no-edit", "main"], dir);
  if (merged.status !== 0) {
    fail("main の取り込みでぶつかりました。作業フォルダの中で直し、コミットしてから、もう一度実行してください。");
  }
  const installed = corepackPnpm(["install", "--frozen-lockfile", "--prefer-offline"], dir);
  if (installed.status !== 0) fail("依存の導入に失敗しました。");
  const gate = corepackPnpm(["run", "gate"], dir);
  if (gate.status !== 0) fail("検査が通りませんでした。main は変えていません。");

  // 検査した状態そのものへ、main を進める。
  const current = git(["rev-parse", "--abbrev-ref", "HEAD"], main, { quiet: true }).stdout.trim();
  if (current !== "main") fail(`元の checkout が main ではありません（いま: ${current}）。`);
  const forwarded = git(["merge", "--ff-only", branch], main);
  if (forwarded.status !== 0) {
    fail("main を進められませんでした。別の取り込みが先に入ったか、main に未コミットの変更があります。もう一度 land を実行してください。");
  }
  git(["worktree", "remove", dir], main);
  git(["branch", "-d", branch], main);
  console.log(`\n${id} を main に取り込みました。`);
  process.exit(0);
}

fail("使い方: worktree <new|land|list> T-001");
