import { useEffect, useRef, useState, type ReactNode } from "react";
import { castIds, formats, tones, type Company, type Move, type Town, type Work } from "./game.ts";
import { importPortrait } from "./portrait.ts";
import { Glyph } from "./Glyph.tsx";
export function Sheet({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const prev = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"wm-sheet " + (wide ? "wm-wide" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="wm-paper">
        <header>
          <h2>{title}</h2>
          <button className="wm-iconbutton" aria-label="閉じる" onClick={onClose}>
            <Glyph name="close" />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
type Submit = (move: Move, after?: () => void) => void;
export function AgentPanel({
  player,
  company,
  game,
  submit,
  custom,
  tools,
  work,
}: {
  company: Company;
  player: string;
  game: Town;
  submit: Submit;
  custom: () => void;
  tools: () => void;
  work: (id: string) => void;
}) {
  const [brief, setBrief] = useState(""),
    [format, setFormat] = useState<Work["format"]>("小冊子");
  const recent = game.works.filter((w) => w.company === company.id).at(-1);
  const invite =
    company.tone === "端的"
      ? "何を作る？ まず、あなたの案を聞かせて。"
      : company.tone === "気さく"
        ? "今日は何を作ろうか。思いついたことから聞かせて。"
        : "今日は、何を作りましょうか。まだ名前のないアイデアでも、聞かせてください。";
  return (
    <div className="wm-dialogue">
      <aside className="wm-portrait">
        <img alt={company.agent + "の立ち絵"} src={company.portrait ?? "/world/" + company.face + "-portrait.webp"} />
        <span>AI社員</span>
      </aside>
      <div className="wm-conversation">
        <p className="wm-speaker">
          {company.name} ／ {company.agent}
        </p>
        <p className="wm-line">
          {player}、{company.greeting || invite}
        </p>
        {company.preference && <p className="wm-pref">あなたとの約束 {company.preference}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
              n.toString(16).padStart(2, "0"),
            ).join("");
            submit({ kind: "idea", id, company: company.id, brief, format }, () => work(id));
          }}
        >
          <label>
            作りたいもの
            <textarea
              autoComplete="off"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              maxLength={1600}
              placeholder="たとえば、夜の港で見つけた手紙の話"
              required
            />
          </label>
          <div className="wm-formrow">
            <label>
              仕立て方
              <select
                value={format}
                onChange={(e) => {
                  const f = formats.find((v) => v === e.target.value);
                  if (f) setFormat(f);
                }}
              >
                {formats.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <button className="wm-primary" disabled={!brief.trim()}>
              企画を残す
            </button>
          </div>
        </form>
        <div className="wm-textlinks">
          {!brief && (
            <button
              onClick={() =>
                setBrief(
                  recent
                    ? "「" + recent.title + "」の続きを、違う視点から描く"
                    : "灯台守が集めた、港に届く手紙の小冊子",
                )
              }
            >
              企画のたたき台をおまかせ
            </button>
          )}
          <button onClick={custom}>社員の設定</button>
          {game.companies.length > 1 && !game.archive && <button onClick={tools}>継続案件の相談</button>}
          {recent && <button onClick={() => work(recent.id)}>前の企画を開く</button>}
        </div>
      </div>
    </div>
  );
}
export function Customize({ company, submit, back }: { company: Company; submit: Submit; back: () => void }) {
  const [greeting, setGreeting] = useState(company.greeting ?? "");
  const [portrait, setPortrait] = useState(company.portrait),
    [imageError, setImageError] = useState(""),
    [loading, setLoading] = useState(false);
  const [name, setName] = useState(company.agent),
    [face, setFace] = useState(company.face),
    [tone, setTone] = useState(company.tone),
    [pref, setPref] = useState(company.preference);
  return (
    <form
      className="wm-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ kind: "custom", id: company.id, agent: name, face, tone, preference: pref, portrait, greeting }, back);
      }}
    >
      <fieldset>
        <legend>立ち姿</legend>
        <div className="wm-faces">
          {castIds.map((id, i) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === face}
              aria-label={"立ち姿 " + (i + 1)}
              onClick={() => {
                setFace(id);
                setPortrait(undefined);
              }}
            >
              <img src={"/world/" + id + "-portrait.webp"} alt="" />
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        自分の立ち絵を使う
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={loading}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setLoading(true);
            setImageError("");
            try {
              setPortrait(await importPortrait(file));
            } catch (err) {
              setImageError(err instanceof Error ? err.message : "画像を読み込めませんでした。");
            } finally {
              setLoading(false);
            }
          }}
        />
      </label>
      {portrait && <img className="wm-own-portrait" src={portrait} alt="選んだ立ち絵" />}
      {imageError && <p role="alert">{imageError}</p>}
      <div className="wm-formrow">
        <label>
          名前
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={42} />
        </label>
        <label>
          口調
          <select
            value={tone}
            onChange={(e) => {
              const t = tones.find((k) => k === e.target.value);
              if (t) setTone(t);
            }}
          >
            {tones.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        相談を始めるひとこと
        <input
          maxLength={150}
          value={greeting}
          onChange={(e) => setGreeting(e.target.value)}
          placeholder="空欄なら選んだ口調で話します"
        />
      </label>
      <label>
        一緒に仕事をするときの約束
        <textarea
          value={pref}
          onChange={(e) => setPref(e.target.value)}
          maxLength={180}
          placeholder="結論から短く、まずは手描きで考える"
        />
      </label>
      <button className="wm-primary" disabled={loading}>
        この社員設定を保存
      </button>
    </form>
  );
}
export function EditWork({
  item,
  game,
  submit,
  after,
  tools,
}: {
  item: Work;
  game: Town;
  submit: Submit;
  after: () => void;
  tools: () => void;
}) {
  const [title, setTitle] = useState(item.title),
    [text, setText] = useState(item.body),
    [answer, setAnswer] = useState(item.answer);
  if (!game.press || (item.printed && !game.archive))
    return (
      <div className="wm-content">
        <p>
          「{item.title}」の{item.printed ? "改訂には継続案件の資料棚" : "編集には制作道具"}を使います。
        </p>
        <button className="wm-primary" onClick={tools}>
          道具の提案を見る
        </button>
      </div>
    );
  return (
    <form
      className="wm-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ kind: "edit", id: item.id, title, body: text, answer }, after);
      }}
    >
      <p className="wm-pref">企画 {item.brief}</p>
      <label>
        作品名
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={42} required />
      </label>
      <label>
        {item.format === "謎解き" ? "問題文" : item.format === "絵札" ? "絵札に刷る言葉" : "本文"}
        <textarea
          className="wm-body-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1600}
          required
        />
      </label>
      {item.format === "謎解き" && (
        <label>
          答え
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={80} required />
        </label>
      )}
      <button className="wm-primary">原稿を保存</button>
    </form>
  );
}
export function Reader({
  canPrint,
  item,
  company,
  edit,
  submit,
  after,
}: {
  item: Work;
  company: Company;
  edit: () => void;
  canPrint: boolean;
  submit: Submit;
  after: () => void;
}) {
  const [guess, setGuess] = useState(""),
    [feedback, setFeedback] = useState("");
  return (
    <div className="wm-content">
      <div className={"wm-page wm-page-" + formats.indexOf(item.format)}>
        <small>
          {item.format} ／ {company.name}
        </small>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
        {item.format === "謎解き" && item.answer && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFeedback(guess.trim() === item.answer.trim() ? "正解です。" : "もう一度考えてみましょう。");
            }}
          >
            <label>
              あなたの答え
              <input value={guess} onChange={(e) => setGuess(e.target.value)} />
            </label>
            <button>答え合わせ</button>
            <span role="status">{feedback}</span>
          </form>
        )}
      </div>
      <div className="wm-buttons">
        <button onClick={edit}>編集机へ</button>
        {!item.printed && canPrint && (
          <button className="wm-primary" onClick={() => submit({ kind: "shelve", id: item.id }, after)}>
            書店の棚に置く
          </button>
        )}
      </div>
    </div>
  );
}
