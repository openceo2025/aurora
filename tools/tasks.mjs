// タスク票（tasks/T-*.md）の先頭の項目を読み、一覧を出す。
//   node tools/tasks.mjs           一覧と、いま着手できる票
//   node tools/tasks.mjs --check   不備があれば終了コード1
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "tasks");
const MODELS = new Set(["fable", "opus", "gpt", "deepseek", "owner"]);
const STATUSES = new Set(["pending", "in_progress", "review", "done", "blocked"]);
const REQUIRED = ["id", "title", "model", "wave", "status", "deps", "owns"];

function parse(file) {
  const text = readFileSync(join(dir, file), "utf8").replace(/^﻿/, "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return { file, errors: ["先頭の項目（--- で囲んだ部分）がありません"], meta: {} };
  const meta = {};
  const errors = [];
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const at = line.indexOf(":");
    if (at < 0) {
      errors.push(`読めない行: ${line}`);
      continue;
    }
    const key = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (value.startsWith("[") && value.endsWith("]")) {
      const inner = value.slice(1, -1).trim();
      meta[key] = inner ? inner.split(",").map((part) => part.trim()) : [];
    } else {
      meta[key] = value;
    }
  }
  return { file, errors, meta };
}

const files = readdirSync(dir)
  .filter((name) => /^T-\d{3}-.+\.md$/.test(name))
  .sort();
const tasks = files.map(parse);
const byId = new Map(tasks.map((task) => [task.meta.id, task]));

for (const task of tasks) {
  const { meta, errors, file } = task;
  for (const key of REQUIRED) {
    if (meta[key] === undefined || meta[key] === "") errors.push(`「${key}」がありません`);
  }
  if (meta.id && !file.startsWith(`${meta.id}-`)) errors.push(`id（${meta.id}）がファイル名と合いません`);
  if (meta.model && !MODELS.has(meta.model)) errors.push(`model が不正です: ${meta.model}`);
  if (meta.status && !STATUSES.has(meta.status)) errors.push(`status が不正です: ${meta.status}`);
  if (meta.wave && !/^\d+$/.test(meta.wave)) errors.push(`wave は数字にします: ${meta.wave}`);
  for (const key of ["deps", "owns"]) {
    if (meta[key] !== undefined && !Array.isArray(meta[key])) errors.push(`「${key}」は [a, b] の形にします`);
  }
  for (const dep of Array.isArray(meta.deps) ? meta.deps : []) {
    if (!byId.has(dep)) errors.push(`deps に、存在しない票があります: ${dep}`);
  }
}

const broken = tasks.filter((task) => task.errors.length > 0);
if (broken.length > 0) {
  for (const task of broken) {
    console.error(`tasks/${task.file}`);
    for (const error of task.errors) console.error(`  - ${error}`);
  }
  process.exit(1);
}

if (process.argv.includes("--check")) {
  console.log(`タスク票 ${tasks.length} 枚：不備なし`);
  process.exit(0);
}

const done = (id) => byId.get(id)?.meta.status === "done";
const ready = tasks.filter((task) => task.meta.status === "pending" && task.meta.deps.every(done));

const pad = (text, width) => {
  let shown = 0;
  for (const char of String(text)) shown += char.charCodeAt(0) > 0xff ? 2 : 1;
  return String(text) + " ".repeat(Math.max(0, width - shown));
};

console.log("すべての票");
for (const { meta } of tasks) {
  console.log(`  ${meta.id}  第${meta.wave}波  ${pad(meta.model, 9)} ${pad(meta.status, 12)} ${meta.title}`);
}

console.log("\nいま着手できる票（依存がすべて done）");
if (ready.length === 0) console.log("  なし");
for (const model of MODELS) {
  const mine = ready.filter((task) => task.meta.model === model);
  if (mine.length === 0) continue;
  console.log(`  ${model}`);
  for (const { meta, file } of mine) console.log(`    tasks/${file}`);
}
