import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

it("サーバーの生成部品以外に外向きのHTTPクライアントを置かない", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const clients = new Set(["http", "https", "net", "tls", "http2", "undici", "axios", "ws", "node-fetch"]);
  const errors: string[] = [];
  for (const name of await readdir(root, { recursive: true, encoding: "utf8" })) {
    const parts = name.split(path.sep);
    if (parts[0] === "gateway" || parts[0] === "providers" || !name.endsWith(".ts") || name.endsWith(".test.ts"))
      continue;
    const file = ts.createSourceFile(name, await readFile(path.join(root, name), "utf8"), ts.ScriptTarget.Latest, true);
    function check(node: ts.Node) {
      if (
        ts.isStringLiteral(node) &&
        clients.has(node.text.replace(/^node:/, "")) &&
        (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent) || ts.isCallExpression(node.parent))
      ) {
        errors.push(name + ": " + node.text);
      }
      if (ts.isIdentifier(node) && ["fetch", "WebSocket", "XMLHttpRequest"].includes(node.text)) {
        errors.push(name + ": " + node.text);
      }
      ts.forEachChild(node, check);
    }
    check(file);
  }
  expect(errors).toEqual([]);
});
