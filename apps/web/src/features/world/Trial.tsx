import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import {
  Command,
  StaffPageMessage,
  staffPageSandbox,
  type StaffPageError,
  type StaffRunView,
  type StaffTrialReport,
} from "@aurora/contracts";
import { baseName, trialUrl } from "./open.ts";
import { runningTrial } from "./talk.ts";
import "./trial.css";

// 社員が作ったものを、動かして確かめる枠（T-103）。社員が頼むと（try_page）、開いているこの画面が、
// 開く画面と同じ隔離した枠でページを動かし、出たエラーと画面の様子をサーバーに返す。
// 枠は、話す画面では小さく見せ（Talk.tsx）、ほかの画面では見えない形で画面の中に置く（HiddenTrials）。
// 画面の外に置くと、ブラウザが動きを止める。枠から届くものはAIが書いたコードも作れるので、資料として渡すだけ。

/** 動かすもの。ふつうはサーバーから読む。試しの部屋（/lab/talk）は、手元の中身を渡す。 */
export type TrialSource = (file: {
  workId: string;
  path: string;
  version: number;
}) => { src: string } | { srcDoc: string };
const server: TrialSource = (file) => ({ src: trialUrl(file) });

/** 試しの枠では、alert や confirm の窓で、利用者の画面を止めない。 */
const sandbox = staffPageSandbox.replace(" allow-modals", "");

/** 動き始めてから、画面の様子を待つ時間（ミリ秒）。触りながら見るので、ふつうは約10秒で届く（T-122）。サーバーは40秒まで待つ。 */
const patience = 20_000;
const errorLimit = 5;

const seen = () => document.visibilityState !== "hidden";
function watchSeen(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

/**
 * 1回分の枠。run の、結果を待っている回を動かす。なければ何も出さない。
 * Aurora の画面が隠れている間は、ブラウザが動きを止めるので動かさず、見えたときに、はじめから動かす。
 */
export function Trial({
  run,
  send,
  source = server,
}: {
  run: StaffRunView;
  send: (command: Command) => Promise<void>;
  source?: TrialSource;
}) {
  const visible = useSyncExternalStore(watchSeen, seen);
  const trial = runningTrial(run);
  if (!trial || !visible) return null;
  const { path, version } = trial;
  return (
    <Frame
      key={trial.trial}
      title={baseName(path)}
      page={source({ workId: run.workId, path, version })}
      finish={(report) => {
        const command = Command.safeParse({ type: "staff.tried", runId: run.id, trial: trial.trial, report });
        // 届かなければ、サーバーが期限で「確かめられなかった」にする。
        if (command.success) send(command.data).catch(() => undefined);
      }}
    />
  );
}

function Frame({
  title,
  page,
  finish,
}: {
  title: string;
  page: ReturnType<TrialSource>;
  finish: (report: StaffTrialReport) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const report = useEffectEvent(finish);
  useEffect(() => {
    const errors: StaffPageError[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    function end(screens?: StaffTrialReport["screens"]) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      report({ errors, ...(screens ? { screens } : {}) });
    }
    function receive(event: MessageEvent<unknown>) {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const message = StaffPageMessage.safeParse(event.data);
      if (!message.success) return;
      switch (message.data.kind) {
        case "running":
          timer ??= setTimeout(end, patience);
          return;
        case "error":
          if (errors.length < errorLimit) errors.push(message.data.error);
          return;
        case "tried": {
          const { opened, pressed, after, moments } = message.data;
          end({
            opened,
            ...(pressed === undefined ? {} : { pressed }),
            after,
            ...(moments === undefined ? {} : { moments }),
          });
          return;
        }
        case "kept":
          // 試しに書いたことは、残さない。
          return;
      }
    }
    addEventListener("message", receive);
    return () => {
      done = true;
      clearTimeout(timer);
      removeEventListener("message", receive);
    };
  }, []);
  return (
    <iframe
      ref={frame}
      className="wr-frame"
      title={title + "を試しに動かす枠"}
      tabIndex={-1}
      sandbox={sandbox}
      {...page}
    />
  );
}

/** 話す画面に出していない頼みの枠。見えないが、画面の中にある。触れない。 */
export function HiddenTrials({
  runs,
  send,
}: {
  runs: readonly StaffRunView[];
  send: (command: Command) => Promise<void>;
}) {
  const waiting = runs.filter((run) => runningTrial(run));
  if (waiting.length === 0) return null;
  return (
    <div className="wr-away" aria-hidden="true" inert>
      {waiting.map((run) => (
        <Trial key={run.id} run={run} send={send} />
      ))}
    </div>
  );
}
