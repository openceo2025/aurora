// 書式（Prettier）を検査する・直す。対象は、このフォルダの外の道具や文書を含まない。
//   node tools/format.mjs           書き直す
//   node tools/format.mjs --check   直すべきファイルがあれば、一覧を出して終了コード1
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const prettier = path.join(root, "node_modules", "prettier", "bin", "prettier.cjs");

// 文書（docs、tasks）、データ（content）、ほかの票が持つ道具（tools/sprites など）は、対象にしない。
const targets = [
  "apps/**/*.{ts,tsx,css,html,json,webmanifest}",
  "packages/**/*.{ts,tsx,json}",
  "tools/*.mjs",
  "tools/lint/**/*.mjs",
  "*.{js,json,yaml}",
];

const mode = process.argv.includes("--check") ? "--check" : "--write";
const result = spawnSync(process.execPath, [prettier, mode, "--no-error-on-unmatched-pattern", ...targets], {
  cwd: root,
  stdio: "inherit",
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
