import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  StaffPageMessage,
  staffFileKind,
  staffPageSandbox,
  type StaffFileView,
  type StaffPageError,
  type StaffRunView,
} from "@aurora/contracts";
import { Document } from "./Document.tsx";
import { keeper as serverKeeper, useKeptState, type Keeper } from "./kept.ts";
import { baseName, faultAsk, fileUrl, firstFile, nameOf, pageUrl, saveUrl } from "./open.ts";
import "./open.css";

// できたものを開く画面（T-101）。上に何を開いているか、中にできたもの（ゲーム・アプリはその場で動き、文書は読める）、
// 下に操作。ページは、本体のログイン・データ・画面に触れない隔離した枠で動かす。
// アプリに書いたことは、枠から受け取って残す（T-119。kept.ts）。
// 使っていてエラーが出たら知らせ、社員に直してもらう頼みに、エラーの文を添える（T-103）。送るのは利用者。

export interface OpenedWork {
  id: string;
  title: string;
  released: boolean;
  working: boolean;
  asking: boolean;
  files: StaffFileView[];
  /** 古い順。 */
  runs: StaffRunView[];
}

/** 中身の読み方。ふつうはサーバーから。試しの部屋（/lab/open）は、手元の中身を渡す。 */
export interface FileSource {
  /** 枠に入れるページ。 */
  page(file: StaffFileView): { src: string } | { srcDoc: string };
  text(file: StaffFileView, signal: AbortSignal): Promise<string>;
  save(file: StaffFileView): string;
}

const server: FileSource = {
  page: (file) => ({ src: pageUrl(file) }),
  async text(file, signal) {
    const response = await fetch(fileUrl(file), { signal, cache: "no-store" });
    if (!response.ok) throw new Error("読めませんでした。");
    return response.text();
  },
  save: saveUrl,
};

const signature = (files: readonly StaffFileView[]) =>
  files.map(({ path, version }) => `${path}@${version}`).join("\n");

export function Open({
  work,
  agent,
  busy = false,
  onTalk,
  onRelease,
  source = server,
  keeper = serverKeeper,
}: {
  work: OpenedWork;
  /** 社員の名前。 */
  agent: string;
  /** 命令を送っている。 */
  busy?: boolean;
  /** 社員に直してもらう（話す画面へ）。words は、頼みの欄に入れておく言葉。 */
  onTalk?: (words?: string) => void;
  onRelease: () => void;
  source?: FileSource;
  /** アプリに書いたことを残すもの。 */
  keeper?: Keeper;
}) {
  // 社員が作業している間は、開いたときの版のまま出す（遊んでいる途中で、作りかけに替えない）。終わったら新しい版にする。
  const [files, setFiles] = useState(work.files);
  if ((!work.working || files.length === 0) && signature(files) !== signature(work.files)) setFiles(work.files);
  const [chosen, choose] = useState<string | null>(null),
    [listing, list] = useState(false),
    [erasing, setErasing] = useState<"asking" | "busy" | "failed" | null>(null),
    // 書いたことを消した回数。消したら、枠をはじめから開き直す。
    [erased, setErased] = useState(0),
    // いま開いている中身（of）で出たエラー。違う3つまで。
    [fault, setFault] = useState<{ of: string; errors: StaffPageError[] } | null>(null);
  const kept = useKeptState(keeper, work.id);
  const file = files.find(({ path }) => path === chosen) ?? firstFile(files);
  const thing = file && nameOf(file, work.title, work.runs);
  const page = file !== undefined && staffFileKind(file.path) === "page";
  const opening = file ? `${file.path}@${file.version}#${erased}` : "";
  const errors = !listing && fault?.of === opening ? fault.errors : [];
  const failed = (error: StaffPageError) =>
    setFault((known) => {
      const before = known?.of === opening ? known.errors : [];
      if (before.length >= 3 || before.some(({ message }) => message === error.message)) return known;
      return { of: opening, errors: [...before, error] };
    });
  async function erase() {
    setErasing("busy");
    try {
      await keeper.erase(work.id);
      setErased((times) => times + 1);
      setErasing(null);
    } catch {
      setErasing("failed");
    }
  }
  return (
    <div className="wo-open">
      <div className="wo-state">
        <p role="status">
          <b>{thing ?? "まだ何もありません"}</b>
          {work.asking ? (
            <span>{agent}が質問しています</span>
          ) : work.working ? (
            <span>
              <i />
              {agent}が作業しています{file && "。終わると新しくなります"}
            </span>
          ) : (
            file && errors.length === 0 && <span>{file.version}版目</span>
          )}
          {errors.length > 0 && <strong>エラーが出ました</strong>}
          {kept === "waiting" && <em>書いたことを、まだ保存できていません。つながると保存します。</em>}
          {kept === "refused" && <em>書いたことを、保存できませんでした。</em>}
        </p>
        {page && !listing && (
          <button type="button" disabled={erasing !== null} onClick={() => setErasing("asking")}>
            書いたことを消す
          </button>
        )}
      </div>
      <div className="wo-stage">
        {listing ? (
          <ul className="wo-files" aria-label="ファイル">
            {files.map((one) => (
              <li key={one.path}>
                <button
                  type="button"
                  aria-current={one === file || undefined}
                  onClick={() => {
                    choose(one.path);
                    list(false);
                  }}
                >
                  {one.path}
                  <small>{one.chars.toLocaleString("ja-JP")}字</small>
                </button>
              </li>
            ))}
          </ul>
        ) : file ? (
          <Content key={opening} file={file} source={source} keeper={keeper} onError={failed} />
        ) : (
          <p className="wo-none">
            {work.working ? "できあがると、ここに出ます。" : `${agent}に頼むと、できたものがここに出ます。`}
          </p>
        )}
        {erasing && page && !listing && (
          <div className="wo-erase" role="alertdialog" aria-label="書いたことを消す">
            <p>
              {erasing === "failed"
                ? "消せませんでした。つながっているか確かめて、もう一度お試しください。"
                : `この${thing}に書いたことや記録を、全部消します。元には戻せません。`}
            </p>
            <div>
              <button type="button" disabled={erasing === "busy"} onClick={() => setErasing(null)}>
                やめる
              </button>
              <button type="button" disabled={erasing === "busy"} onClick={() => void erase()}>
                {erasing === "busy" ? "消しています" : "消す"}
              </button>
            </div>
          </div>
        )}
      </div>
      <footer className="wo-foot">
        <div className="wo-more">
          {files.length > 1 && (
            <button type="button" aria-expanded={listing} onClick={() => list(!listing)}>
              {listing ? "一覧を閉じる" : "ほかのファイル"}
            </button>
          )}
          {file && (
            <a href={source.save(file)} download={baseName(file.path)}>
              端末に保存
            </a>
          )}
          {!work.released && files.length > 0 && (
            <button type="button" disabled={busy || work.working} onClick={onRelease}>
              街に出す
            </button>
          )}
        </div>
        {onTalk && (
          <button
            type="button"
            className="wm-primary"
            onClick={() => onTalk(file && errors.length > 0 && !work.working ? faultAsk(file, errors) : undefined)}
          >
            {work.working ? agent + "と話す" : file ? agent + "に直してもらう" : agent + "に頼む"}
          </button>
        )}
      </footer>
    </div>
  );
}

interface PageProps {
  file: StaffFileView;
  source: FileSource;
  keeper: Keeper;
  /** 作品のコードがエラーを出した。 */
  onError: (error: StaffPageError) => void;
}

/** ファイルの中身。ページは枠の中で動かし、ほかは読む。 */
function Content({ file, source, ...rest }: PageProps) {
  if (staffFileKind(file.path) === "page") return <Page file={file} source={source} {...rest} />;
  return <Text file={file} source={source} markdown={/\.(?:md|markdown)$/iu.test(file.path)} />;
}

/** ページの枠。枠から渡されたもの（StaffPageMessage）は、この枠から来て、形が合うものだけを受ける。 */
function Page({ file, source, keeper, onError }: PageProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  // 前に書いたことを送り終わる前に開くと、古い中身で始まる。送り終わってから開く。
  const state = useKeptState(keeper, file.workId);
  const sent = state === "saved" || state === "refused";
  const [opened, open] = useState(sent);
  if (sent && !opened) open(true);
  const { workId } = file;
  const failed = useEffectEvent(onError);
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const message = StaffPageMessage.safeParse(event.data);
      if (!message.success) return;
      if (message.data.kind === "kept") keeper.put(workId, message.data.entries);
      if (message.data.kind === "error") failed(message.data.error);
    };
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
  }, [keeper, workId]);
  if (!opened) return <p className="wo-none">書いたことを保存してから、開きます。</p>;
  return (
    <iframe
      ref={frame}
      className="wo-frame"
      title={baseName(file.path)}
      sandbox={staffPageSandbox}
      {...source.page(file)}
    />
  );
}

function Text({ file, source, markdown }: { file: StaffFileView; source: FileSource; markdown: boolean }) {
  const [text, setText] = useState<string | null>(null),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  // 同じ版なら中身は変わらない。写しが新しくなるたびに読み直さないよう、場所で見分ける。
  const { workId, path, version } = file;
  useEffect(() => {
    const stop = new AbortController();
    source.text({ ...file, workId, path, version }, stop.signal).then(setText, () => {
      if (!stop.signal.aborted) setFailed(true);
    });
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 上のとおり、file そのものは見ない。
  }, [source, workId, path, version, attempt]);
  if (failed) {
    return (
      <div className="wo-none">
        <p>うまく読めませんでした。</p>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            retry(attempt + 1);
          }}
        >
          もう一度読む
        </button>
      </div>
    );
  }
  if (text === null) return <p className="wo-none">読んでいます</p>;
  return (
    <div className="wo-reading" tabIndex={0} role="document" aria-label={baseName(file.path)}>
      <Document text={text} markdown={markdown} />
    </div>
  );
}
