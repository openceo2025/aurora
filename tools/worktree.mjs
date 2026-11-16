// タスク票1枚につき、作業フォルダ1つとブランチ1本を作り、検査を通してから main に取り込む。
//   node tools/worktree.mjs new  T-001   ../aurora-worktrees/T-001 と t/T-001 を作る
//   node tools/worktree.mjs land T-001   main を取り込み、検査し、main を進め、片付ける
//   node tools/worktree.mjs clean T-001  残った作業フォルダを片付ける
//   node tools/worktree.mjs list
//
// land と clean は、元のフォルダ（main の checkout）から実行する。
// Windows では、作業フォルダの中から実行すると、自分のいるフォルダを消せない。
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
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

const usage = "使い方: worktree <new|land|clean|list> T-001";
if (!/^T-\d{3}$/.test(id ?? "")) fail(usage);
const dir = join(home, id);
const branch = `t/${id}`;

// git が作業フォルダとして覚えているか。
function registered() {
  const listed = git(["worktree", "list", "--porcelain"], main, { quiet: true }).stdout;
  const wanted = dir.replaceAll("\\", "/").toLowerCase();
  return listed
    .split(/\r?\n/)
    .some(
      (line) => line.startsWith("worktree ") && line.slice(9).trim().replaceAll("\\", "/").toLowerCase() === wanted,
    );
}

// 作業フォルダを片付ける。消せたら true。中で動いているプロセスがあると、Windows では消せない。
function removeFolder() {
  if (registered()) git(["worktree", "remove", "--force", dir], main, { quiet: true });
  if (existsSync(dir)) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    } catch {
      // 下の existsSync で判断する。
    }
  }
  git(["worktree", "prune"], main, { quiet: true });
  return !existsSync(dir);
}

if (action === "new") {
  const packet = readdirSync(join(main, "tasks")).find((name) => name.startsWith(`${id}-`));
  if (!packet) fail(`tasks/${id}-*.md がありません。`);
  if (existsSync(dir)) {
    // 前の片付けで空のフォルダだけが残っていることがある。それは消して進む。
    const leftover = !registered() && readdirSync(dir).length === 0;
    if (!leftover) fail(`すでにあります: ${dir}`);
    if (!removeFolder())
      fail(`空のフォルダが残っていて、消せません。そのフォルダを開いているものを閉じてください: ${dir}`);
  }
  const added = git(["worktree", "add", dir, "-b", branch, "main"], main);
  if (added.status !== 0)
    fail("作業フォルダを作れませんでした。.git に書けない環境では、ここで止まって報告してください。");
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
    fail(
      "main を進められませんでした。別の取り込みが先に入ったか、main に未コミットの変更があります。もう一度 land を実行してください。",
    );
  }
  const removed = removeFolder();
  git(["branch", "-d", branch], main);
  console.log(`\n${id} を main に取り込みました。`);
  if (!removed) {
    console.log(
      [
        "作業フォルダだけ、消せずに残りました（その中で動いているものがあるため）。取り込みは済んでいます。",
        "元のフォルダへ移ってから、次を実行してください。",
        `  cd "${main}"`,
        `  corepack pnpm run worktree clean ${id}`,
      ].join("\n"),
    );
  }
  process.exit(0);
}

if (action === "clean") {
  // まだ取り込んでいないブランチが残っているなら、消さない。
  const unmerged = git(["branch", "--list", branch, "--no-merged", "main"], main, { quiet: true }).stdout.trim();
  if (unmerged)
    fail(`${branch} は、まだ main に取り込まれていません。先に land するか、要らないなら自分で消してください。`);
  // 作業の途中のフォルダを、間違って消さない。
  if (registered()) {
    const dirty = git(["status", "--porcelain"], dir, { quiet: true });
    if (dirty.stdout.trim()) fail("コミットしていない変更があります。片付けません。");
  }
  if (!removeFolder())
    fail(`消せませんでした。そのフォルダを開いているものを閉じてから、もう一度実行してください: ${dir}`);
  git(["branch", "-d", branch], main, { quiet: true });
  console.log(`${id} の作業フォルダを片付けました。`);
  process.exit(0);
}

fail(usage);
