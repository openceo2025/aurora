// 開発用に、サーバーと画面をいっしょに起こす。
//   node tools/dev.mjs          自分のPCだけで開く（画面は 127.0.0.1:5273、サーバーは 127.0.0.1:4310）
//   node tools/dev.mjs --lan    画面を、同じネットワークのスマホからも開けるようにする（画面だけ 0.0.0.0）
//
// サーバーは、いつも 127.0.0.1 だけで待ち受ける。スマホは画面に入り、画面が /api をサーバーへ中継する。
// 開発の間は偽のログインが有効なので、--lan は、自分が信用できるネットワークでだけ使うこと。
import { spawn } from "node:child_process";

const lan = process.argv.includes("--lan");
const env = { ...process.env };
if (lan && !env.WEB_HOST) env.WEB_HOST = "0.0.0.0";

const args = ["--filter", "@aurora/server", "--filter", "@aurora/web", "--parallel", "run", "dev"];
const pnpmCli = process.env.npm_execpath;
const viaScript = pnpmCli && /pnpm/i.test(pnpmCli);

console.log(
  [
    `サーバー: http://127.0.0.1:${env.PORT ?? 4310}`,
    `画面    : http://${lan ? "（下に出る Network のURL）" : `127.0.0.1:${env.WEB_PORT ?? 5273}`}`,
    lan ? "スマホから開くときは、Vite が出す「Network:」のURLを使う。" : "スマホから開くには、dev:lan を使う。",
    "",
  ].join("\n"),
);

const child = viaScript
  ? spawn(process.execPath, [pnpmCli, ...args], { stdio: "inherit", env })
  : spawn(`corepack pnpm ${args.join(" ")}`, { stdio: "inherit", env, shell: true });

child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
