import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { Command, type StaffFileView, type StaffLogEntry, type StaffRunView } from "@aurora/contracts";
import { newId as makeId } from "../../net/id.ts";
import { type Company } from "./game.ts";
import { Glyph } from "./Glyph.tsx";
import { firstFile, nameOf } from "./open.ts";
import {
  answerLine,
  endingLine,
  expiresLine,
  greeting,
  heardLine,
  ideas,
  plain,
  runningTrial,
  stateLine,
  toolLine,
  trialLine,
  waitingQuestion,
  type QuestionEntry,
} from "./talk.ts";
import { Trial, type TrialSource } from "./Trial.tsx";
import "./talk.css";

// 社員と話す画面（T-099）。上に社員、中にやりとり（ここだけ動く）、下に入力と主ボタン。
// やりとりは写しと出来事（頼みの log）から作る。押したら、出来事が届く前に、送っている言葉を出す。

/** 話す画面に出す作品。runs は古い順。files は、できたもの。 */
export interface TalkWork {
  title: string;
  runs: StaffRunView[];
  files?: StaffFileView[];
}

/** ほかの作品への口。 */
export interface WorkLink {
  id: string;
  title: string;
}

/** 送って、出来事でまだ届いていない言葉。sent：命令が通った。 */
type Pending = { key: string; text: string; sent: boolean } & (
  { kind: "ask"; workId: string; runId: string } | { kind: "say"; runId: string; base: number }
);

/** 字数の上限（型と同じ）。 */
const limits = { ask: 2000, say: 1000, answer: 200 } as const;

const saidCount = (run: StaffRunView | undefined) => run?.log.filter(({ kind }) => kind === "said").length ?? 0;

/** 命令の形にする。合わなければ（長すぎるなど）、画面に出せる一文で投げる。 */
function commandOf(input: unknown) {
  const parsed = Command.safeParse(input);
  if (!parsed.success) throw new Error("この言葉は送れませんでした。長さを確かめてください。");
  return parsed.data;
}
const portraitOf = (company: Company) => company.portrait ?? "/world/" + company.face + "-portrait.webp";

export function Talk({
  company,
  player,
  workId,
  work,
  busy,
  previous,
  seed = "",
  send,
  onOpen,
  onRead,
  newId = makeId,
  trialSource,
}: {
  company: Company;
  /** 利用者の呼び名。 */
  player: string;
  /** 開いている作品。null は新しい作品。 */
  workId: string | null;
  /** 開いている作品の頼み。頼んだばかりで、まだ写しにない作品は undefined。 */
  work?: TalkWork;
  /** 同じ社員が進めている、ほかの作品。 */
  busy?: WorkLink;
  /** 新しい作品のときに開ける、前の作品。 */
  previous?: WorkLink;
  /** 入力に最初から入れておく言葉（望遠鏡で見つけた記事など）。 */
  seed?: string;
  /** 命令を送る。断られたら、その一文で投げる。 */
  send: (command: Command) => Promise<void>;
  /** 作品を替える。null は新しい作品。 */
  onOpen: (workId: string | null) => void;
  /** できたものを開く（T-101）。 */
  onRead: (workId: string) => void;
  newId?: () => string;
  /** 社員が確かめるときに動かすもの（試しの部屋だけ）。 */
  trialSource?: TrialSource;
}) {
  const [text, setText] = useState(seed),
    [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [pending, setPending] = useState<Pending[]>([]),
    // 答えを送った頼みと、止めた頼み。出来事で答え・止まったことが届けば、出さない。
    [answered, setAnswered] = useState<{ runId: string; text: string } | null>(null),
    [stopped, setStopped] = useState<string | null>(null);
  const lock = useRef(false),
    log = useRef<HTMLOListElement>(null);
  const runs = work?.runs ?? [];
  // できたものの名前（ゲーム、アプリ、文書、またはファイルの名前）。まだファイルがなければ undefined。
  const made = work && firstFile(work.files ?? []);
  const thing = work && made && nameOf(made, work.title, runs);
  const [idea, setIdea] = useState(0);
  const latest = runs.at(-1);
  const working = latest?.state === "working";
  const question = waitingQuestion(latest);
  const mode = question ? "answer" : working ? "say" : "ask";
  const blocked = mode === "ask" && busy !== undefined;
  const answering = question && latest && answered?.runId === latest.id ? answered.text : null;
  const stopping = working && stopped === latest?.id;
  /** 送った言葉のうち、まだ出すもの。出来事で届いた言葉は、写しの側で出す。 */
  const visible = (item: Pending) => {
    if (item.kind === "ask") return item.workId === workId && !runs.some(({ id }) => id === item.runId);
    const run = runs.find(({ id }) => id === item.runId);
    return run !== undefined && saidCount(run) <= item.base;
  };
  const shown = pending.filter(visible);
  const asked = shown.find((item) => item.kind === "ask");
  // 新しいものが来たら、下まで送る。
  const size = runs.reduce((sum, run) => sum + run.log.length + (run.state === "working" ? 1 : 2), 0) + shown.length;
  useLayoutEffect(() => {
    const bottom = () => {
      const element = log.current;
      if (element) element.scrollTop = element.scrollHeight;
    };
    bottom();
    // 開いたばかりのときは、包む画面（ダイアログ）が出てから、もう一度送る。
    const frame = requestAnimationFrame(bottom);
    return () => cancelAnimationFrame(frame);
  }, [size, workId]);

  /** 送る。通ったら done、断られたら、その一文を出し、undo で戻す。 */
  async function act(task: () => Promise<void>, undo: () => void, done?: () => void) {
    setSending(true);
    setError("");
    try {
      await task();
      done?.();
    } catch (e) {
      undo();
      setError(e instanceof Error ? e.message : "送れませんでした。");
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  function ask(value: string, typed: boolean) {
    const body = value.trim();
    if (!body || lock.current) return;
    lock.current = true;
    const target = workId ?? newId();
    const runId = newId();
    const key = runId;
    setPending((list) => [
      ...list.filter(visible),
      { key, kind: "ask", workId: target, runId, text: body, sent: false },
    ]);
    if (typed) setText("");
    if (workId === null) onOpen(target);
    void act(
      () => send(commandOf({ type: "staff.ask", runId, workId: target, companyId: company.id, text: body })),
      () => {
        setPending((list) => list.filter((other) => other.key !== key));
        if (typed) setText(value);
        if (workId === null) onOpen(null);
      },
      () => sent(key),
    );
  }
  function say() {
    const body = text.trim();
    if (!body || !latest || lock.current) return;
    lock.current = true;
    const runId = latest.id;
    const base = saidCount(latest) + shown.filter((item) => item.kind === "say" && item.runId === runId).length;
    const key = runId + ":" + base;
    setPending((list) => [...list.filter(visible), { key, kind: "say", runId, text: body, base, sent: false }]);
    setText("");
    void act(
      () => send(commandOf({ type: "staff.say", runId, text: body })),
      () => {
        setPending((list) => list.filter((other) => other.key !== key));
        setText(body);
      },
      () => sent(key),
    );
  }
  function sent(key: string) {
    setPending((list) => list.map((item) => (item.key === key ? { ...item, sent: true } : item)));
  }
  /** 答える。value を省くと「おまかせ」。typed は入力に書いた答え。 */
  function answer(value?: string, typed = false) {
    const body = value?.trim();
    if ((value !== undefined && !body) || !latest || lock.current) return;
    lock.current = true;
    setAnswered({ runId: latest.id, text: body ?? "" });
    if (typed) setText("");
    void act(
      () => send(commandOf({ type: "staff.answer", runId: latest.id, ...(body ? { text: body } : {}) })),
      () => {
        setAnswered(null);
        if (typed && value !== undefined) setText(value);
      },
    );
  }
  function stop() {
    if (!latest || lock.current) return;
    lock.current = true;
    setStopped(latest.id);
    void act(
      () => send(commandOf({ type: "staff.stop", runId: latest.id })),
      () => setStopped(null),
    );
  }
  function change(id: string | null) {
    setText("");
    setError("");
    onOpen(id);
  }

  const retry = !blocked && (latest?.state === "failed" || latest?.state === "stopped") ? latest : undefined;
  const field =
    mode === "answer"
      ? { label: "答え", limit: limits.answer, placeholder: "選択肢にない答えを書く", button: "答える" }
      : mode === "say"
        ? {
            label: "伝えること",
            limit: limits.say,
            placeholder: "作業中の" + company.agent + "に伝える（たとえば、色は明るめに）",
            button: "伝える",
          }
        : {
            label: "頼みごと",
            limit: limits.ask,
            placeholder:
              workId === null
                ? "たとえば、" + ideas[0]
                : "続きの頼みごと（たとえば、" + (thing === "文書" ? "もう少し短くして" : "もっと速くして") + "）",
            button: company.agent + "に頼む",
          };
  return (
    <div className="wt-talk">
      <header className="wt-head">
        <span className="wt-face">
          <img src={portraitOf(company)} alt="" />
        </span>
        <div>
          <p className="wt-who">
            <b>{company.agent}</b>
            <small>AI社員 · {company.name}</small>
          </p>
          <p className="wt-now" role="status">
            <i data-active={working || asked !== undefined || undefined} />
            <span>
              {asked ? "頼みを届けています" : stateLine(latest)}
              <small>{work ? "「" + work.title + "」" : workId === null ? "新しい作品" : ""}</small>
            </span>
          </p>
        </div>
      </header>
      <ol className="wt-log" ref={log} aria-label="やりとり">
        {runs.length === 0 && !asked && (
          <li className="wt-row wt-theirs">
            <p className="wt-bubble">{player + "、" + greeting(company)}</p>
          </li>
        )}
        {runs.map((run) => (
          <Fragment key={run.id}>
            <li className="wt-row wt-mine">
              <p className="wt-bubble">{run.ask}</p>
            </li>
            {run.log.map((entry, index) => (
              <Entry
                key={index}
                entry={entry}
                run={run}
                agent={company.agent}
                waiting={entry === question}
                answering={entry === question ? answering : null}
                disabled={sending}
                answer={answer}
              />
            ))}
            {run.state === "done" && run.reply && (
              <li className="wt-row wt-theirs wt-report">
                <p className="wt-bubble">
                  <small>{company.agent}の報告</small>
                  {plain(run.reply)}
                </p>
                {run === latest && workId !== null && thing && (
                  <button type="button" className="wt-open" onClick={() => onRead(workId)}>
                    {thing}を開く
                  </button>
                )}
              </li>
            )}
            {endingLine(run) && (
              <li className="wt-row wt-theirs wt-end">
                <p className="wt-bubble">{endingLine(run)}</p>
              </li>
            )}
          </Fragment>
        ))}
        {shown.map((item) => (
          <li className="wt-row wt-mine wt-pending" key={item.key}>
            <p className="wt-bubble">{item.text}</p>
            <small>{!item.sent ? "送っています" : item.kind === "ask" ? "届きました" : "次の手で伝えます"}</small>
          </li>
        ))}
        {latest && runningTrial(latest) && (
          <li className="wr-stage" aria-hidden="true">
            <div inert>
              <Trial run={latest} send={send} source={trialSource} />
            </div>
            <small>いま動かしています</small>
          </li>
        )}
      </ol>
      <form
        className="wt-foot"
        onSubmit={(e) => {
          e.preventDefault();
          if (blocked && busy) change(busy.id);
          else if (mode === "answer") answer(text, true);
          else if (mode === "say") say();
          else ask(text, true);
        }}
      >
        {error && (
          <p className="wt-error" role="alert">
            {error}
          </p>
        )}
        {blocked && busy ? (
          <p className="wt-note">
            {company.agent}は「{busy.title}」を進めています。終わってから頼めます。
          </p>
        ) : (
          <label className="wt-field">
            <span>{field.label}</span>
            <textarea
              autoComplete="off"
              rows={2}
              maxLength={field.limit}
              value={text}
              placeholder={field.placeholder}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Ctrl（Mac は Command）と Enter で送る。Enter だけなら改行。
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </label>
        )}
        <div className="wt-actions">
          {mode !== "ask" && (
            <button type="button" onClick={stop} disabled={sending || stopping}>
              {stopping ? "止めています" : "止める"}
            </button>
          )}
          {retry && (
            <button type="button" onClick={() => ask(retry.ask, false)} disabled={sending}>
              もう一度頼む
            </button>
          )}
          {blocked && busy ? (
            <button className="wm-primary">その作品を開く</button>
          ) : (
            <button className="wm-primary" disabled={sending || asked !== undefined || !text.trim()}>
              {field.button}
            </button>
          )}
        </div>
        {mode !== "ask" && workId !== null && thing && (
          <div className="wm-textlinks">
            <button type="button" onClick={() => onRead(workId)}>
              いまの{thing}を開く
            </button>
          </div>
        )}
        {mode === "ask" && (
          <div className="wm-textlinks">
            {workId === null && !blocked && (
              <button
                type="button"
                onClick={() => {
                  setText(ideas[idea % ideas.length] ?? "");
                  setIdea(idea + 1);
                }}
              >
                たたき台をおまかせ
              </button>
            )}
            {workId === null && previous && (
              <button type="button" onClick={() => change(previous.id)}>
                前の作品を開く
              </button>
            )}
            {workId !== null && work && (
              <button type="button" onClick={() => onRead(workId)}>
                作品を開く
              </button>
            )}
            {workId !== null && !blocked && (
              <button type="button" onClick={() => change(null)}>
                新しい作品を頼む
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}

/** やりとりの1つ。 */
function Entry({
  entry,
  run,
  agent,
  waiting,
  answering,
  disabled,
  answer,
}: {
  entry: StaffLogEntry;
  run: StaffRunView;
  agent: string;
  /** 答えを待っている質問。 */
  waiting: boolean;
  /** 送っている答え（"" は「おまかせ」）。 */
  answering: string | null;
  disabled: boolean;
  answer: (value?: string) => void;
}) {
  switch (entry.kind) {
    case "thought":
      return (
        <li className="wt-row wt-theirs">
          <p className="wt-bubble wt-thought">{plain(entry.text)}</p>
        </li>
      );
    case "tool":
      return (
        <li className="wt-tool" data-ok={entry.ok}>
          <Glyph name={entry.tool === "write_file" || entry.tool === "edit_file" ? "quill" : "book"} size={15} />
          {toolLine(entry)}
        </li>
      );
    case "trial":
      return (
        <li className="wt-tool" data-ok={entry.state !== "unseen" && entry.errors === 0}>
          <Glyph name="gear" size={15} />
          {trialLine(entry, run)}
        </li>
      );
    case "said":
      return (
        <li className="wt-row wt-mine">
          <p className="wt-bubble">{entry.text}</p>
          <small>{heardLine(entry, run)}</small>
        </li>
      );
    case "question":
      return (
        <Question
          entry={entry}
          run={run}
          agent={agent}
          waiting={waiting}
          answering={answering}
          disabled={disabled}
          answer={answer}
        />
      );
  }
}

/** 社員の質問。答えを待っている間は、選択肢（おすすめに印）と「おまかせ」を出す。 */
function Question({
  entry,
  run,
  agent,
  waiting,
  answering,
  disabled,
  answer,
}: {
  entry: QuestionEntry;
  run: StaffRunView;
  agent: string;
  waiting: boolean;
  answering: string | null;
  disabled: boolean;
  answer: (value?: string) => void;
}) {
  return (
    <li className="wt-question">
      <small>{agent}からの質問</small>
      <p>{plain(entry.text)}</p>
      {waiting ? (
        answering !== null ? (
          <p className="wt-answer" role="status">
            {answering ? "「" + answering + "」で答えています" : "おまかせで答えています"}
          </p>
        ) : (
          <>
            <div className="wt-choices">
              {entry.choices.map((choice) => (
                <button
                  type="button"
                  key={choice}
                  aria-label={choice + (choice === entry.recommended ? "（おすすめ）" : "")}
                  data-recommended={choice === entry.recommended || undefined}
                  disabled={disabled}
                  onClick={() => answer(choice)}
                >
                  {choice}
                  {choice === entry.recommended && <small>おすすめ</small>}
                </button>
              ))}
              <button type="button" className="wt-omakase" disabled={disabled} onClick={() => answer()}>
                おまかせ
              </button>
            </div>
            <small>{expiresLine(entry)}</small>
          </>
        )
      ) : (
        <p className="wt-answer">{answerLine(entry, run)}</p>
      )}
    </li>
  );
}
