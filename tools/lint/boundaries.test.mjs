// 依存の向きの規則（boundaries.mjs）が、落とすべきものを落とし、通すべきものを通すことを確かめる。
// 実際の eslint.config.js をそのまま読み込み、ファイルの場所を決めて、コードの文字列を検査する。
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const eslint = new ESLint({ cwd: root });

async function lint(code, file) {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
  return result.messages.filter((message) => message.severity === 2);
}

const ruleIds = (messages) => messages.map((message) => message.ruleId);

async function rejects(code, file, ruleId = "aurora/boundaries") {
  const messages = await lint(code, file);
  assert.ok(ruleIds(messages).includes(ruleId), `${ruleId} が出るはずだった: ${JSON.stringify(messages)}`);
  return messages;
}

async function accepts(code, file) {
  const messages = await lint(code, file);
  const hits = messages.filter((m) => m.ruleId?.startsWith("aurora/") || m.ruleId?.startsWith("no-restricted-"));
  assert.deepEqual(hits, [], `通るはずだった: ${JSON.stringify(hits)}`);
}

const WEB = "apps/web/src/net/example.ts";
const SERVER = "apps/server/src/api/example.ts";
const CORE = "packages/core/src/example.ts";
const CONTRACTS = "packages/contracts/src/example.ts";

test("画面は @aurora/core を読み込めない", async () => {
  const [message] = await rejects('import { x } from "@aurora/core";\nexport const y = x;\n', WEB);
  assert.match(message.message, /@aurora\/core/);
});

test("画面は @aurora/server を読み込めない", async () => {
  await rejects('import { x } from "@aurora/server";\nexport const y = x;\n', WEB);
});

test("画面は Node の部品とサーバーの部品を読み込めない", async () => {
  await rejects('import fs from "node:fs";\nexport const y = fs;\n', WEB);
  await rejects('import Fastify from "fastify";\nexport const y = Fastify;\n', WEB);
});

test("画面から、サーバーを相対パスで読み込めない", async () => {
  const [message] = await rejects('import { x } from "../../../server/src/main.ts";\nexport const y = x;\n', WEB);
  assert.match(message.message, /apps\/server\/src\/main\.ts/);
});

test("動的な読み込みも検査する", async () => {
  await rejects('export const load = () => import("@aurora/core");\n', WEB);
});

test("画面が読み込んでよいもの", async () => {
  await accepts(
    [
      'import { CommandEnvelope } from "@aurora/contracts";',
      'import { useState } from "react";',
      'import { a } from "./local.ts";',
      'import { b } from "../ui/button.ts";',
      "export const all = [CommandEnvelope, useState, a, b];",
      "",
    ].join("\n"),
    WEB,
  );
});

test("サーバーは画面の部品を読み込めない", async () => {
  await rejects('import { createRoot } from "react-dom/client";\nexport const y = createRoot;\n', SERVER);
  await rejects('import { x } from "@aurora/web";\nexport const y = x;\n', SERVER);
});

test("サーバーが読み込んでよいもの", async () => {
  await accepts(
    [
      'import Fastify from "fastify";',
      'import { readFile } from "node:fs/promises";',
      'import { CommandEnvelope } from "@aurora/contracts";',
      'import * as core from "@aurora/core";',
      "export const all = [Fastify, readFile, CommandEnvelope, core];",
      "",
    ].join("\n"),
    SERVER,
  );
});

test("core は contracts のほかを読み込めない", async () => {
  await rejects('import Fastify from "fastify";\nexport const y = Fastify;\n', CORE);
  await rejects('import fs from "node:fs";\nexport const y = fs;\n', CORE);
  await accepts('import { Command } from "@aurora/contracts";\nexport const y = Command;\n', CORE);
});

test("core は時計・乱数・通信に触れない", async () => {
  await rejects("export const t = Date.now();\n", CORE, "no-restricted-properties");
  await rejects("export const t = new Date();\n", CORE, "no-restricted-syntax");
  await rejects("export const r = Math.random();\n", CORE, "no-restricted-properties");
  await rejects('export const f = () => fetch("https://example.test");\n', CORE, "no-restricted-globals");
  await rejects("export const e = process.env;\n", CORE, "no-restricted-globals");
});

test("core は、渡された時刻から日付を作れる", async () => {
  await accepts("export const t = (ms: number) => new Date(ms).toISOString();\n", CORE);
});

test("core の試験は、時計や Node の部品を使ってよい", async () => {
  await accepts('import { it } from "vitest";\nit("x", () => { Date.now(); });\n', "packages/core/src/example.test.ts");
});

test("contracts は zod のほかを読み込めない", async () => {
  await rejects('import { x } from "@aurora/core";\nexport const y = x;\n', CONTRACTS);
  await rejects('import fs from "node:fs";\nexport const y = fs;\n', CONTRACTS);
  await accepts('import { z } from "zod";\nexport const y = z.string();\n', CONTRACTS);
});

test("試験も、相対パスでパッケージの外へは出られない", async () => {
  await rejects('import { x } from "../../server/src/main.ts";\nexport const y = x;\n', "apps/web/src/example.test.ts");
});

test("tools など、パッケージの外のファイルには、この規則を掛けない", async () => {
  await accepts('import { x } from "../apps/web/src/x.ts";\nexport const y = x;\n', "tools/example.mjs");
});
