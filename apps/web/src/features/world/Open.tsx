import { useEffect, useState } from "react";
import { staffFileKind, staffPageSandbox, type StaffFileView, type StaffRunView } from "@aurora/contracts";
import { Document } from "./Document.tsx";
import { baseName, fileUrl, firstFile, nameOf, pageUrl, saveUrl } from "./open.ts";
import "./open.css";

// できたものを開く画面（T-101）。上に何を開いているか、中にできたもの（ゲーム・アプリはその場で動き、文書は読める）、
// 下に操作。ページは、本体のログイン・データ・画面に触れない隔離した枠で動かす。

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
}: {
  work: OpenedWork;
  /** 社員の名前。 */
  agent: string;
  /** 命令を送っている。 */
  busy?: boolean;
  /** 社員に直してもらう（話す画面へ）。 */
  onTalk?: () => void;
  onRelease: () => void;
  source?: FileSource;
}) {
  // 社員が作業している間は、開いたときの版のまま出す（遊んでいる途中で、作りかけに替えない）。終わったら新しい版にする。
  const [files, setFiles] = useState(work.files);
  if ((!work.working || files.length === 0) && signature(files) !== signature(work.files)) setFiles(work.files);
  const [chosen, choose] = useState<string | null>(null),
    [listing, list] = useState(false);
  const file = files.find(({ path }) => path === chosen) ?? firstFile(files);
  const thing = file && nameOf(file, work.title, work.runs);
  return (
    <div className="wo-open">
      <p className="wo-state" role="status">
        <b>{thing ?? "まだ何もありません"}</b>
        {work.asking ? (
          <span>{agent}が質問しています</span>
        ) : work.working ? (
          <span>
            <i />
            {agent}が作業しています{file && "。終わると新しくなります"}
          </span>
        ) : (
          file && <span>{file.version === 1 ? "できたて" : "直したもの（" + file.version + "版目）"}</span>
        )}
      </p>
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
          <Content key={`${file.path}@${file.version}`} file={file} source={source} />
        ) : (
          <p className="wo-none">
            {work.working ? "できあがると、ここに出ます。" : `${agent}に頼むと、できたものがここに出ます。`}
          </p>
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
          <button type="button" className="wm-primary" onClick={onTalk}>
            {work.working ? agent + "と話す" : file ? agent + "に直してもらう" : agent + "に頼む"}
          </button>
        )}
      </footer>
    </div>
  );
}

/** ファイルの中身。ページは枠の中で動かし、ほかは読む。 */
function Content({ file, source }: { file: StaffFileView; source: FileSource }) {
  const kind = staffFileKind(file.path);
  if (kind === "page") {
    return (
      <iframe className="wo-frame" title={baseName(file.path)} sandbox={staffPageSandbox} {...source.page(file)} />
    );
  }
  return <Text file={file} source={source} markdown={/\.(?:md|markdown)$/iu.test(file.path)} />;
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
