import { useEffect, useRef, useState, type ReactNode } from "react";
import { castIds, kindNames, newWorkId, tones, type Company, type Move, type Town, type Work } from "./game.ts";
import { importPortrait } from "./portrait.ts";
import type { OnlineWork } from "./server.ts";
import { Glyph } from "./Glyph.tsx";
export function Sheet({
  title,
  onClose,
  children,
  wide = false,
  scene = false,
  fill = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  scene?: boolean;
  /** 高さを決めて、中身（話す画面。T-099）が自分で動く場所を持つ。狭い画面では全体に広げる。 */
  fill?: boolean;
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
      className={scene ? "ws-dialog" : "wm-sheet " + (wide ? "wm-wide" : fill ? "wm-fill" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {scene ? (
        <>
          {children}
          <button className="ws-leave" aria-label="閉じる" onClick={onClose}>
            <Glyph name="back" /> 戻る
          </button>
        </>
      ) : (
        <section className="wm-paper">
          <header>
            <h2>{title}</h2>
            <button className="wm-iconbutton" aria-label="閉じる" onClick={onClose}>
              <Glyph name="close" />
            </button>
          </header>
          {children}
        </section>
      )}
    </dialog>
  );
}
type Submit = (move: Move, after?: () => void) => void;
/** 端末の港の企画の画面。アカウントの港では、社員と話す画面（Talk.tsx。T-099）で頼む。 */
export function Brief({
  company,
  game,
  submit,
  work,
  seed,
}: {
  company: Company;
  game: Town;
  submit: Submit;
  work: (id: string) => void;
  seed: string;
}) {
  const [brief, setBrief] = useState(seed);
  const recent = game.works.filter((w) => w.company === company.id).at(-1);
  return (
    <div className="wm-content ws-brief">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const id = newWorkId();
          submit({ kind: "idea", id, company: company.id, brief }, () => work(id));
        }}
      >
        <label>
          作りたいもの
          <textarea
            autoComplete="off"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            maxLength={1600}
            placeholder="たとえば、友だちの誕生日に送るメッセージ"
            required
          />
        </label>
        <button className="wm-primary" disabled={!brief.trim()}>
          企画を残す
        </button>
      </form>
      <div className="wm-textlinks">
        <button
          onClick={() =>
            setBrief(recent ? "「" + recent.title + "」の続きを、違う視点から考える" : "港の朝市を紹介する、短い案内文")
          }
        >
          企画のたたき台をおまかせ
        </button>
        {recent && <button onClick={() => work(recent.id)}>前の企画を開く</button>}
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
    [text, setText] = useState(item.body);
  if (item.released && !game.archive)
    return (
      <div className="wm-content">
        <p>街に出した「{item.title}」を直すには、継続案件の資料棚を使います。前の版を残すためです。</p>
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
        submit({ kind: "edit", id: item.id, title, body: text }, after);
      }}
    >
      <p className="wm-pref">企画 {item.brief}</p>
      <label>
        作品名
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={42} required />
      </label>
      <label>
        本文
        <textarea
          className="wm-body-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1600}
          required
        />
      </label>
      <button className="wm-primary">文章を保存</button>
    </form>
  );
}
export function Reader({
  item,
  company,
  online,
  edit,
  talk,
  submit,
  after,
}: {
  item: Work;
  company: Company;
  /** アカウントの港（T-098）のとき、社員の進み。手では直さず、作業が終わってファイルがあれば街に出せる。 */
  online?: OnlineWork;
  edit: () => void;
  /** アカウントの港で、この作品の話す画面を開く（T-099）。 */
  talk?: () => void;
  submit: Submit;
  after: () => void;
}) {
  const releasable = !online || (!online.working && online.files.length > 0);
  return (
    <div className="wm-content">
      <div className="wm-page">
        <small>
          {online
            ? online.asking
              ? "質問しています"
              : online.working
                ? "作業中"
                : online.reported
                  ? company.agent + "の報告"
                  : "作品"
            : kindNames[item.kind]}{" "}
          ／ {company.name}
        </small>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
        {online && online.files.length > 0 && <small>ファイル {online.files.join("、")}</small>}
      </div>
      <div className="wm-buttons">
        {!online && <button onClick={edit}>直す</button>}
        {talk && <button onClick={talk}>{company.agent}と話す</button>}
        {!item.released && (
          <button
            className="wm-primary"
            disabled={!releasable}
            onClick={() => submit({ kind: "release", id: item.id }, after)}
          >
            街に出す
          </button>
        )}
      </div>
    </div>
  );
}
