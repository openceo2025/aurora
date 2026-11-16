// 依存の向きを守らせる ESLint の規則と設定。AGENTS.md の5、docs/07-architecture.md の2 に従う。
//
//   packages/contracts … zod だけを読み込める
//   packages/core      … @aurora/contracts だけ。通信・時計・乱数・ファイルに触れない（純粋）
//   apps/server        … 画面の部品（@aurora/web、react、vite など）を読み込めない
//   apps/web           … サーバーの部品と @aurora/core を読み込めない。読み込めるのは @aurora/contracts
//   どの package も、相対パスで、自分のフォルダの外を読み込めない
//
// 試験（*.test.ts）は、「相対パスで、自分のフォルダの外を読み込まない」だけを守ればよい。
import { builtinModules } from "node:module";
import path from "node:path";

const NODE_BUILTINS = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));

const isNodeBuiltin = (spec) => spec.startsWith("node:") || NODE_BUILTINS.has(spec);
const isRelative = (spec) => spec === "." || spec === ".." || spec.startsWith("./") || spec.startsWith("../");
const matchesPackage = (spec, name) => spec === name || spec.startsWith(`${name}/`);

// apps/<名前> か packages/<名前> の、フォルダの場所。それ以外のファイル（tools など）は null。
function packageRootOf(root, filename) {
  const relative = path.relative(root, filename);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  const [top, name] = relative.split(path.sep);
  return (top === "apps" || top === "packages") && name ? path.join(root, top, name) : null;
}

const rule = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: {
          root: { type: "string" },
          forbid: {
            type: "array",
            items: {
              type: "object",
              properties: { name: { type: "string" }, message: { type: "string" } },
              required: ["name", "message"],
              additionalProperties: false,
            },
          },
          allowOnly: { type: "array", items: { type: "string" } },
          forbidNodeBuiltins: { type: "boolean" },
          message: { type: "string" },
        },
        required: ["root"],
        additionalProperties: false,
      },
    ],
    messages: {
      escape:
        "相対パスで、このパッケージの外（{{target}}）を読み込まない。パッケージ名で読み込む（docs/07-architecture.md の2）。",
      forbidden: "{{message}}",
      builtin: "Node の部品「{{spec}}」は、ここでは読み込めない。{{message}}",
      notAllowed: "「{{spec}}」は、ここでは読み込めない。読み込めるのは {{allowed}} だけ。",
    },
  },
  create(context) {
    const options = context.options[0];
    const filename = context.filename;
    const packageRoot = packageRootOf(options.root, filename);

    function check(node, spec) {
      if (typeof spec !== "string") return;

      if (isRelative(spec)) {
        if (!packageRoot) return;
        const target = path.resolve(path.dirname(filename), spec);
        if (target !== packageRoot && !target.startsWith(packageRoot + path.sep)) {
          const shown = path.relative(options.root, target).split(path.sep).join("/");
          context.report({ node, messageId: "escape", data: { target: shown } });
        }
        return;
      }

      if (options.forbidNodeBuiltins && isNodeBuiltin(spec)) {
        context.report({ node, messageId: "builtin", data: { spec, message: options.message ?? "" } });
        return;
      }
      for (const entry of options.forbid ?? []) {
        if (matchesPackage(spec, entry.name)) {
          context.report({ node, messageId: "forbidden", data: { message: entry.message } });
          return;
        }
      }
      if (options.allowOnly && !isNodeBuiltin(spec) && !options.allowOnly.some((name) => matchesPackage(spec, name))) {
        context.report({ node, messageId: "notAllowed", data: { spec, allowed: options.allowOnly.join("、") } });
      }
    }

    const literal = (node) => (node && node.type === "Literal" ? node.value : undefined);

    return {
      ImportDeclaration: (node) => check(node.source, node.source.value),
      ExportAllDeclaration: (node) => check(node.source, node.source.value),
      ExportNamedDeclaration: (node) => {
        if (node.source) check(node.source, node.source.value);
      },
      ImportExpression: (node) => check(node.source, literal(node.source)),
      CallExpression: (node) => {
        if (node.callee.type === "Identifier" && node.callee.name === "require") {
          check(node.arguments[0], literal(node.arguments[0]));
        }
      },
    };
  },
};

const plugin = { rules: { boundaries: rule } };

const TESTS = ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"];

// 純粋な部品が、触れてはいけないもの。必要な値は、引数で受け取る。
const PURE_GLOBALS = [
  ["fetch", "通信はしない。"],
  ["XMLHttpRequest", "通信はしない。"],
  ["WebSocket", "通信はしない。"],
  ["EventSource", "通信はしない。"],
  ["process", "環境には触れない。必要な値は引数で受け取る。"],
  ["require", "ファイルや部品を、実行中に読み込まない。"],
  ["setTimeout", "時計を使わない。時間は引数で受け取る。"],
  ["setInterval", "時計を使わない。時間は引数で受け取る。"],
  ["crypto", "乱数を使わない。乱数は引数で受け取る。"],
  ["performance", "時計を使わない。時間は引数で受け取る。"],
].map(([name, message]) => ({ name, message: `packages/core は純粋に保つ。${message}` }));

export function boundaryConfigs(root) {
  const withRule = (options) => ({ "aurora/boundaries": ["error", { root, ...options }] });

  return [
    {
      name: "aurora/boundaries/relative",
      files: ["apps/*/**/*.{ts,tsx,js,mjs}", "packages/*/**/*.{ts,tsx,js,mjs}"],
      plugins: { aurora: plugin },
      rules: withRule({}),
    },
    {
      name: "aurora/boundaries/contracts",
      files: ["packages/contracts/src/**/*.ts"],
      ignores: TESTS,
      rules: withRule({
        allowOnly: ["zod"],
        forbidNodeBuiltins: true,
        message: "packages/contracts は型の置き場。ほかのものに依存しない。",
      }),
    },
    {
      name: "aurora/boundaries/core",
      files: ["packages/core/src/**/*.ts"],
      ignores: TESTS,
      rules: {
        ...withRule({
          allowOnly: ["@aurora/contracts"],
          forbidNodeBuiltins: true,
          message: "packages/core は純粋に保つ。ファイル・通信・時計に触れない。",
        }),
        "no-restricted-globals": ["error", ...PURE_GLOBALS],
        "no-restricted-properties": [
          "error",
          { object: "Math", property: "random", message: "packages/core は純粋に保つ。乱数は引数で受け取る。" },
          { object: "Date", property: "now", message: "packages/core は純粋に保つ。時刻は引数で受け取る。" },
        ],
        "no-restricted-syntax": [
          "error",
          {
            selector: "NewExpression[callee.name='Date'][arguments.length=0]",
            message: "引数なしの new Date() は、いまの時刻を読む。時刻は引数で受け取る。",
          },
          {
            selector: "CallExpression[callee.name='Date']",
            message: "Date() は、いまの時刻を返す。時刻は引数で受け取る。",
          },
        ],
      },
    },
    {
      name: "aurora/boundaries/server",
      files: ["apps/server/src/**/*.ts"],
      ignores: TESTS,
      rules: withRule({
        forbid: ["@aurora/web", "react", "react-dom", "react-router", "vite", "pixi.js"].map((name) => ({
          name,
          message: `サーバーに画面の部品（${name}）を入れない。`,
        })),
      }),
    },
    {
      name: "aurora/boundaries/web",
      files: ["apps/web/src/**/*.{ts,tsx}"],
      ignores: TESTS,
      rules: withRule({
        forbidNodeBuiltins: true,
        message: "画面にサーバーの部品を入れない。",
        forbid: [
          {
            name: "@aurora/core",
            message: "画面は @aurora/core を読み込まない。読み込めるのは @aurora/contracts だけ。",
          },
          {
            name: "@aurora/server",
            message: "画面は @aurora/server を読み込まない。サーバーとは、命令と出来事で話す。",
          },
          ...["fastify", "pg", "pino", "@electric-sql/pglite"].map((name) => ({
            name,
            message: `画面にサーバーの部品（${name}）を入れない。`,
          })),
        ],
      }),
    },
  ];
}
