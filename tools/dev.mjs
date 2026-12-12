// 開発用に、サーバーと画面をいっしょに起こす。
//   node tools/dev.mjs                自分のPCだけで開く（画面は 127.0.0.1:5273、サーバーは 127.0.0.1:4310）
//   node tools/dev.mjs --lan          画面を、同じネットワークのスマホからも開けるようにする（画面だけ 0.0.0.0）
//   node tools/dev.mjs --try          手元の試用。スマホから、模擬の社員に頼む（外部のAIを呼ばない）
//   node tools/dev.mjs --try --live   手元の試用。スマホから、実AIの社員に頼む（費用がかかる。1日の上限で止まる）
//
// サーバーは、いつも 127.0.0.1 だけで待ち受ける。スマホは画面に入り、画面が /api をサーバーへ中継する。
// 開発の間は偽のログインが有効なので、--lan と --try は、自分が信用できるネットワークでだけ使うこと。
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { networkInterfaces } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * 子に渡す環境変数。ここで渡した値は、`.env` の値より優先される（Node の --env-file は、ある値を上書きしない）。
 * 実AIの切り替え（AURORA_LOCAL_LIVE）は、ターミナルに残った値を使わず、いつもこの起動の指定で決める。
 */
export function launchEnv(from, { lan = false, trial = false, live = false } = {}) {
  const env = { ...from, AURORA_LOCAL_LIVE: trial && live ? "1" : "0" };
  if (lan && !env.WEB_HOST) env.WEB_HOST = "0.0.0.0";
  if (!trial) return env;
  const port = env.PORT || "4310";
  const webPort = env.WEB_PORT || "5273";
  return {
    ...env,
    AURORA_LOCAL_STORY: "1",
    AURORA_LIVE_STORY: "0",
    AURORA_LIVE_OFFICE: "0",
    AURORA_LIVE_REVIEW: "0",
    AURORA_LIVE_HARBOUR: "0",
    NODE_ENV: "development",
    AUTH_MODE: "fake",
    HOST: "127.0.0.1",
    PORT: port,
    PUBLIC_ORIGIN: `http://localhost:${webPort}`,
    // 要求ごとの記録で、スマホで開くURLを流さない。
    LOG_LEVEL: "warn",
    WEB_HOST: "0.0.0.0",
    WEB_PORT: webPort,
    AURORA_SERVER_ORIGIN: `http://127.0.0.1:${port}`,
  };
}

/** スマホで開けそうなアドレス。Wi-Fi を先に、仮想のものは除く。 */
function phoneAddresses() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !/^(vEthernet|VirtualBox|VMware|docker|br-)/i.test(name))
    .flatMap(([name, list = []]) =>
      list
        .filter(({ family, internal, address }) => family === "IPv4" && !internal && !address.startsWith("169.254."))
        .map(({ address }) => ({ name, address })),
    )
    .sort((a, b) => Number(/wi-?fi|wlan/i.test(b.name)) - Number(/wi-?fi|wlan/i.test(a.name)));
}

const inUse = (port) =>
  new Promise((done) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
    const end = (used) => {
      socket.destroy();
      done(used);
    };
    socket.once("connect", () => end(true));
    socket.once("error", () => end(false));
  });

/** 手元の試用。サーバーが止まったら（設定が足りないなど）、画面も止めて終わる。 */
async function startTrial(env) {
  for (const port of [env.PORT, env.WEB_PORT]) {
    if (await inUse(port)) {
      console.error(
        `${port} 番は、もう使われています。前に起こしたものを Ctrl+C で止めてから、もう一度打ってください。`,
      );
      process.exit(1);
    }
  }
  const server = join(root, "apps", "server");
  const web = join(root, "apps", "web");
  // --watch は付けない。途中でファイルが変わっても、社員の仕事の最中に起き直さない。
  const children = [
    spawn(process.execPath, ["--env-file-if-exists=../../.env", "src/main.ts"], { cwd: server, stdio: "inherit", env }),
    spawn(process.execPath, [join("node_modules", "vite", "bin", "vite.js"), "--logLevel", "warn"], {
      cwd: web,
      stdio: "inherit",
      env,
    }),
  ];
  let left = children.length;
  let code;
  let stopping = false;
  const stopAll = () => {
    for (const child of children) child.kill("SIGTERM");
  };
  for (const child of children) {
    child.on("exit", (status, signal) => {
      code ??= status ?? (signal ? 1 : 0);
      left -= 1;
      if (left === 0) process.exit(stopping ? 0 : code);
      if (!stopping) stopAll();
    });
  }
  // Ctrl+C は子にも届く。Windows の kill は即座に打ち切るので、データベースを閉じ終わるまで待ち、残ったら止める。
  process.on("SIGINT", () => {
    stopping = true;
    setTimeout(stopAll, 10_000).unref();
  });
  process.on("SIGTERM", stopAll);

  while (code === undefined && !stopping && !((await inUse(env.PORT)) && (await inUse(env.WEB_PORT)))) {
    await new Promise((done) => setTimeout(done, 300));
  }
  if (code !== undefined || stopping) return;
  const urls = phoneAddresses().map(({ name, address }) => `  http://${address}:${env.WEB_PORT}/home （${name}）`);
  console.log(
    [
      "",
      "同じ Wi-Fi のスマホで、次のURLを開いてください。",
      ...(urls.length > 0 ? urls : ["  （アドレスが見つかりません。Wi-Fi につながっているか確かめてください）"]),
      `このPCで開くとき：http://127.0.0.1:${env.WEB_PORT}/home`,
      "止めるとき：Ctrl+C",
      "",
    ].join("\n"),
  );
}

function startDev(env, lan) {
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
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const has = (name) => process.argv.includes(name);
  const options = { lan: has("--lan"), trial: has("--try"), live: has("--live") };
  const env = launchEnv(process.env, options);
  if (options.live && !options.trial) {
    console.error("--live は --try と一緒に使います（corepack pnpm run try:live）。");
    process.exit(1);
  }
  if (options.trial) await startTrial(env);
  else startDev(env, options.lan);
}
