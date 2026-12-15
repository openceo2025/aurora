import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Command } from "@aurora/contracts";
import {
  balance,
  kindNames,
  newTown,
  openingWords,
  plots,
  releasedCount,
  type Move,
  type Town,
  type Work,
} from "./game.ts";
import { scenery, type Slot } from "./files.ts";
import { HarbourMap, type Camera, type LocationId } from "./HarbourMap.tsx";
import { Glyph } from "./Glyph.tsx";
import { Brief, Customize, EditWork, Reader, Sheet } from "./Panels.tsx";
import { Room } from "./Room.tsx";
import { Dialogue } from "./Dialogue.tsx";
import { Equipment, Telescope } from "./Equipment.tsx";
import { greeting } from "./talk.ts";
import { Open } from "./Open.tsx";
import { Talk } from "./Talk.tsx";
import { HiddenTrials } from "./Trial.tsx";
import { WorkingButton, WorkingList, workingNow } from "./Working.tsx";
import "./world.css";
import "./workshop.css";
import "./interior.css";
import type { InteriorId } from "./interiors.ts";
import type { OnlineWork } from "./server.ts";

type Page =
  | "chart"
  | "companies"
  | "display"
  | "counter"
  | "journal"
  | "options"
  | "coins"
  | "agent"
  | "welcome"
  | "brief"
  | "equipment"
  | "scope"
  | "keeper"
  | "custom"
  | "plot"
  | "tools"
  | "reader"
  | "editor"
  | "archive"
  | "square"
  | "pier"
  | "talk"
  | "working";
const positions = [
  { label: "時計広場", x: 777, y: 568 },
  { label: "運河西通り", x: 269, y: 474 },
  { label: "風見の丘", x: 1281, y: 343 },
  { label: "東波止場", x: 1204, y: 677 },
  { label: "帆船桟橋", x: 603, y: 874 },
];
const listTitle = (page: Page) => (page === "counter" ? "受付" : page === "journal" ? "作品帳" : "展示棚");
export default function Harbour({
  start = "town",
  game,
  player,
  slot,
  online,
  notice,
  onMove,
  onCommand,
  onTitle,
  onRename,
}: {
  start?: "town" | InteriorId;
  game: Town;
  player: string;
  /** 端末の記録の番号。アカウントの港（T-098）では省く。 */
  slot?: Slot;
  /**
   * アカウントの港（T-098）のとき、作品ごとの社員の進みとファイル。作品は社員に頼み、できたものを開く（T-101）。
   * 手で直すことと資料は、まだ出さない。
   */
  online?: Record<string, OnlineWork>;
  /** 開いたときに出す知らせ。 */
  notice?: string;
  onMove: (action: Move) => Promise<void>;
  /** アカウントの港で、社員と話す画面の命令を送る（T-099）。断られたら、その一文で投げる。 */
  onCommand?: (command: Command) => Promise<void>;
  onTitle: () => void;
  onRename: (name: string) => Promise<void>;
}) {
  const [query] = useSearchParams();
  const [room, setRoom] = useState<string | null>(game.welcome ? "studio" : start === "town" ? null : start),
    [companyId, setCompany] = useState<string>(game.companies.find((c) => c.id === start)?.id ?? "studio");
  const [page, setPage] = useState<Page | null>(game.welcome ? "welcome" : null),
    [plotId, pickPlot] = useState<string>("west"),
    [draftName, namePlot] = useState(""),
    [workId, pickWork] = useState(""),
    [talkWork, setTalkWork] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [toast, announce] = useState(notice ?? ""),
    [labels, setLabels] = useState(true);
  const [seed, setSeed] = useState(""),
    [entering, setEntering] = useState<LocationId | null>(null);
  const doorway = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(doorway.current), []);
  const [district, setDistrict] = useState("時計広場"),
    camera = useRef<Camera>(null),
    lock = useRef(false);
  const company = game.companies.find((c) => c.id === companyId) ?? game.companies[0] ?? newTown().companies[0]!;
  const roomCompany = game.companies.find((c) => c.id === room) ?? company;
  const plot = plots.find((p) => p.id === plotId) ?? plots[0]!,
    item = game.works.find((w) => w.id === workId);
  const wallet = balance(game),
    num = releasedCount(game),
    inGallery = room === "gallery";
  const look = useCallback((x: number, y: number) => {
    const area =
      y > 733 ? "帆船桟橋" : x > 1020 ? (y < 418 ? "風見の丘" : "東波止場") : x < 467 ? "運河西通り" : "時計広場";
    setDistrict(area);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => announce(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  function open(p: Page | null) {
    clearTimeout(doorway.current);
    setEntering(null);
    setError("");
    setPage(p);
  }
  function selectWork(w: Work, target: Page) {
    pickWork(w.id);
    open(target);
  }
  function read(id: string) {
    pickWork(id);
    open("reader");
  }
  function commit(action: Move, after?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    void onMove(action)
      .then(
        () => {
          after?.();
        },
        (e) => setError(e instanceof Error ? e.message : "記録できませんでした。"),
      )
      .finally(() => {
        lock.current = false;
        setBusy(false);
      });
  }
  function jump(x: number, y: number) {
    setRoom(null);
    open(null);
    camera.current?.jump(x, y);
    look(x, y);
  }
  function enter(id: LocationId) {
    const c = game.companies.find((c) => c.id === id);
    if (c) {
      setCompany(c.id);
      setRoom(c.id);
      open(null);
      return;
    }
    if (id === "gallery") {
      setRoom("gallery");
      open(null);
      return;
    }
    if (id === "square" || id === "pier") {
      open(id);
      return;
    }
    const l = plots.find((p) => p.id === id);
    if (l) {
      pickPlot(l.id);
      namePlot(l.idea);
      open("plot");
    }
  }
  function tapSite(id: LocationId) {
    clearTimeout(doorway.current);
    if (id !== "gallery" && !game.companies.some((c) => c.id === id)) {
      enter(id);
      return;
    }
    setEntering(id);
    doorway.current = setTimeout(() => enter(id), 360);
  }
  function leaveWelcome(next: Page | null) {
    commit({ kind: "greeted" }, () => open(next));
  }
  /** 社員が進めている作品。なければ null（新しい作品）。 */
  const workingOf = (id: string) => game.works.find((w) => w.company === id && online?.[w.id]?.working)?.id ?? null;
  /**
   * 企画を相談する。アカウントの港では社員と話す画面（T-099）で、社員が進めている作品か、新しい作品を開く。
   * 端末の港は、今までどおり企画の画面。
   */
  function consult() {
    setSeed("");
    if (online) setTalkWork(workingOf(company.id));
    const next = online ? "talk" : "brief";
    if (page === "welcome") leaveWelcome(next);
    else open(next);
  }
  /** 作品の話す画面を開く。words は、頼みの欄に入れておく言葉。 */
  function talkAbout(work: Work, words = "") {
    setCompany(work.company);
    setTalkWork(work.id);
    setSeed(words);
    open("talk");
  }
  function agent(id: string) {
    if (id === "keeper") {
      open("keeper");
      return;
    }
    setCompany(id);
    open("agent");
  }
  const companyOf = (work: Work) => game.companies.find((c) => c.id === work.company) ?? company;
  /** 街に出したあと、ギャラリーの展示棚を見せる。 */
  function released() {
    announce(
      num === 0
        ? "最初の作品を街に出しました。ギャラリーに灯りがともりました。"
        : "作品を街に出しました。ギャラリーの展示棚に並んでいます。",
    );
    setRoom("gallery");
    open("display");
  }
  function back() {
    if (page === "welcome") {
      leaveWelcome(null);
      return;
    }
    if (page) {
      open(null);
      return;
    }
    setRoom(null);
  }
  const dir = positions.find((p) => p.label === district) ?? positions[0]!;
  const titles: Record<Page, string> = {
    chart: "港の案内図",
    companies: "自分の会社",
    display: "ギャラリーの展示棚",
    counter: "ギャラリーの受付",
    journal: "作品帳",
    options: "街の設定",
    coins: "コイン帳",
    agent: company.agent + "と相談",
    welcome: "開業の日",
    brief: "企画の相談",
    equipment: "制作室の設備",
    scope: "窓辺の望遠鏡",
    keeper: "ギャラリーの主・律",
    custom: "社員の設定",
    plot: plot.name,
    tools: "次の仕事道具",
    reader: item?.title ?? "作品",
    editor: "机で直す",
    archive: "継続案件の資料棚",
    square: "時計広場",
    pier: "帆船桟橋",
    talk: company.agent + "と話す",
    working: "働いている社員",
  };
  const working = online ? workingNow(game.works, game.companies, online) : [];
  const talkItem = game.works.find((w) => w.id === talkWork);
  const busyWork = game.works.find((w) => w.company === company.id && w.id !== talkWork && online?.[w.id]?.working);
  const previousWork = talkWork === null ? game.works.filter((w) => w.company === company.id).at(-1) : undefined;
  function list(items: Work[], target: Page, empty: string) {
    return items.length ? (
      <div className="wm-list">
        {items
          .slice()
          .reverse()
          .map((w) => (
            <button key={w.id} onClick={() => selectWork(w, target)}>
              <span className="wm-list-icon">
                <Glyph name={w.released ? "pin" : "quill"} />
              </span>
              <span>
                <b>{w.title}</b>
                <small>
                  {game.companies.find((c) => c.id === w.company)?.name} ·{" "}
                  {online
                    ? online[w.id]?.asking
                      ? "質問しています"
                      : online[w.id]?.working
                        ? "作業中"
                        : w.released
                          ? "街に出した"
                          : "制作中"
                    : kindNames[w.kind] + " · " + (w.released ? "街に出した" : "制作中")}
                </small>
              </span>
              <Glyph name="arrow" />
            </button>
          ))}
      </div>
    ) : (
      <p className="wm-empty">{empty}</p>
    );
  }
  return (
    <main className="wm-game" aria-busy={busy}>
      <div className={"wm-map-wrap " + (room ? "wm-map-hidden" : "")} inert={room ? true : undefined}>
        <HarbourMap
          game={game}
          camera={camera}
          entering={entering}
          onSite={tapSite}
          onPerson={agent}
          onLook={look}
          labels={labels}
        />
      </div>
      {room && (
        <Room
          company={roomCompany}
          game={game}
          gallery={inGallery}
          paused={page !== null}
          equipment={() => open("equipment")}
          scope={() => open("scope")}
          person={() => agent(inGallery ? "keeper" : roomCompany.id)}
          shelf={() => open(inGallery ? "display" : "archive")}
          desk={() => open(inGallery ? "counter" : "journal")}
          back={() => setRoom(null)}
        />
      )}
      <header className="wm-hud">
        <div className="wm-brand">
          <span className="wm-brand-mark">
            <Glyph name="compass" size={29} />
          </span>
          <div>
            <h1>Aurora</h1>
            <span>汐灯港</span>
          </div>
        </div>
        <div className="wm-top-right">
          <WorkingButton entries={working} onOpen={() => open("working")} />
          <button
            className="wm-wallet"
            onClick={() => open("coins")}
            aria-label={"コイン帳、残高 " + wallet + " コイン"}
          >
            <Glyph name="coin" size={21} />
            <b>{wallet.toLocaleString("ja-JP")}</b>
            <small>コイン</small>
          </button>
          <button className="wm-settings" aria-label="街の設定" onClick={() => open("options")}>
            <Glyph name="gear" />
          </button>
        </div>
      </header>
      {!room && (
        <>
          <div className="wm-place">
            <span className="wm-location-symbol">
              <Glyph name="pin" size={15} />
            </span>
            <span>{district}</span>
          </div>
          <div className="wm-zoom">
            <button aria-label="拡大" onClick={() => camera.current?.zoom(1)}>
              <Glyph name="plus" />
            </button>
            <button aria-label="縮小" onClick={() => camera.current?.zoom(-1)}>
              <Glyph name="minus" />
            </button>
          </div>
        </>
      )}
      <nav className="wm-dock" aria-label="港のメニュー">
        <button onClick={() => open("chart")}>
          <Glyph name="map" />
          街案内
        </button>
        <button onClick={() => open("companies")}>
          <Glyph name="office" />
          会社
        </button>
        <button onClick={() => open("journal")}>
          <Glyph name="book" />
          作品帳
        </button>
      </nav>
      {!room && <p className="wm-hint">街をなぞって見回す · 建物や人を押す</p>}
      {toast && !page && (
        <div className="wm-toast" role="status">
          {toast}
        </div>
      )}
      {error && !page && (
        <div className="wm-toast" role="alert">
          {error}
        </div>
      )}
      {online && onCommand && (
        <HiddenTrials
          runs={Object.entries(online).flatMap(([id, { runs }]) =>
            page === "talk" && id === talkWork ? [] : runs.slice(-1),
          )}
          send={onCommand}
        />
      )}
      {page && (
        <Sheet
          key={page}
          scene={page === "agent" || page === "keeper" || page === "welcome" || page === "tools"}
          wide={page === "chart"}
          fill={page === "talk" || (page === "reader" && online !== undefined)}
          title={titles[page]}
          onClose={back}
        >
          {error && (
            <p className="wm-error" role="alert">
              {error}
            </p>
          )}
          {page === "chart" && (
            <div className="wm-chart-wrap">
              <div className="wm-chart">
                <img src={scenery(game).chart} alt="港の全景" />
                {positions.map((p) => (
                  <button
                    style={{ left: p.x / 16 + "%", top: p.y / 10.4 + "%" }}
                    aria-label={p.label + "を見る"}
                    key={p.label}
                    onClick={() => jump(p.x, p.y)}
                  >
                    <Glyph name="pin" size={16} />
                  </button>
                ))}
              </div>
              <div className="wm-chart-dirs">
                {positions.map((p) => (
                  <button key={p.label} onClick={() => jump(p.x, p.y)}>
                    <Glyph name="compass" />
                    {p.label}
                    {!room && dir === p && <small>現在地</small>}
                  </button>
                ))}
              </div>
            </div>
          )}
          {page === "options" && (
            <div className="wm-content">
              <label className="wm-toggle">
                <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
                地図に建物名を表示
              </label>
              <h3>
                {slot ? "ファイル " + slot : "アカウント"} · {player}
              </h3>
              <form
                className="wm-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const value = new FormData(e.currentTarget).get("player");
                  if (typeof value !== "string" || busy) return;
                  setBusy(true);
                  setError("");
                  try {
                    await onRename(value);
                    open(null);
                    announce("呼び名を変更しました。");
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "変更できませんでした。");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  あなたの呼び名
                  <input name="player" defaultValue={player} maxLength={20} required />
                </label>
                <button disabled={busy}>呼び名を保存</button>
              </form>
              <p>{scenery(game).label}</p>
              <button className="wm-primary" onClick={onTitle} disabled={busy}>
                航海記録に戻る
              </button>
              <p>
                {online
                  ? "会社・作品・コインは、アカウントに保存します。頼んだ仕事は、AI社員がサーバーで進めます。"
                  : "このブラウザに会社・作品・コインを保存します。社員との相談と作品づくりはこの端末で動きます。"}
              </p>
              <div className="wm-textlinks">
                <Link to="/account">アカウント</Link>
                <Link to="/account/stories">オンラインの制作記録</Link>
                <a href="/world/credits.txt" target="_blank" rel="noreferrer">
                  美術クレジット
                </a>
              </div>
            </div>
          )}
          {page === "working" && (
            <WorkingList
              entries={working}
              onTalk={(id) => {
                const work = game.works.find((w) => w.id === id);
                if (work) talkAbout(work);
              }}
            />
          )}
          {page === "companies" && (
            <div className="wm-content">
              <div className="wm-list">
                {game.companies.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setCompany(c.id);
                      setRoom(c.id);
                      open(null);
                    }}
                  >
                    <img src={"/world/" + c.face + ".png"} alt="" />
                    <span>
                      <b>{c.name}</b>
                      <small>AI社員 {c.agent}</small>
                    </span>
                    <Glyph name="arrow" />
                  </button>
                ))}
              </div>
              {plots
                .filter((l) => !game.companies.some((c) => c.id === l.id))
                .map((l) => (
                  <button
                    key={l.id}
                    className="wm-plot-link"
                    onClick={() => {
                      jump(l.x, l.y);
                      enter(l.id);
                    }}
                  >
                    <Glyph name="plot" />
                    {l.name}
                    <small>{l.cost} コイン</small>
                  </button>
                ))}
            </div>
          )}
          {page === "coins" && (
            <div className="wm-content">
              <div className="wm-balance">
                <Glyph name="coin" size={32} />
                <b>{wallet}</b>コイン
              </div>
              <div className="wm-ledger">
                {game.ledger
                  .slice()
                  .reverse()
                  .map((e) => (
                    <p key={e.id}>
                      <span>{e.label}</span>
                      <b>
                        {e.amount > 0 ? "+" : ""}
                        {e.amount}
                      </b>
                    </p>
                  ))}
              </div>
            </div>
          )}
          {(page === "agent" || page === "welcome") && (
            <Dialogue
              name={company.agent}
              role="AI社員"
              portrait={company.portrait ?? "/world/" + company.face + "-portrait.webp"}
              line={player + "、" + (page === "welcome" ? openingWords[company.face] : greeting(company))}
            >
              <button onClick={consult}>企画を相談する</button>
              {page === "welcome" ? (
                <button onClick={() => leaveWelcome(null)}>部屋を見てみる</button>
              ) : (
                <>
                  <button onClick={() => open("equipment")}>設備の相談</button>
                  <button onClick={() => open("custom")}>社員の設定</button>
                </>
              )}
            </Dialogue>
          )}
          {page === "brief" && (
            <>
              {company.preference && <p className="wm-pref">あなたとの約束 {company.preference}</p>}
              <Brief
                seed={seed}
                company={company}
                game={game}
                submit={commit}
                work={(id) => {
                  pickWork(id);
                  open("editor");
                }}
              />
            </>
          )}
          {page === "equipment" && (
            <Equipment
              game={game}
              busy={busy}
              buy={(id) =>
                commit({ kind: "tool", id }, () => {
                  setRoom(company.id);
                  open(null);
                  announce(
                    {
                      archive: "資料棚を置きました。次の仕事に資料を引き継げます。",
                      telescope: "望遠鏡を置きました。公開記事を調べられます。",
                    }[id],
                  );
                })
              }
              use={(id) => open(id === "archive" ? "archive" : "scope")}
            />
          )}
          {page === "scope" && game.telescope && (
            <Telescope
              take={(source) => {
                setSeed(source);
                // アカウントの港では、見つけた記事を新しい作品の頼みにする（T-099）。
                if (online) setTalkWork(null);
                open(online ? "talk" : "brief");
              }}
            />
          )}
          {page === "custom" && <Customize company={company} submit={commit} back={() => open("agent")} />}
          {page === "keeper" && (
            <Dialogue
              name="律"
              role="AI住民"
              portrait="/world/seller-portrait.webp"
              line={
                player +
                "、" +
                (num
                  ? "また新しい作品かの？ あの時のものも、今じゃうちの顔じゃよ。"
                  : "この棚の一段、おぬしのために空けてあるんじゃ。最初の作品ができたら持っておいで。")
              }
            >
              <button onClick={() => open("display")}>展示棚を見る</button>
              <button onClick={() => open("counter")}>受付へ</button>
            </Dialogue>
          )}
          {(page === "display" || page === "counter" || page === "journal") && (
            <div className="wm-content">
              <p className="wm-pref">
                {page === "counter"
                  ? "作品を街に出すと、お祝いのコインが120届きます。"
                  : page === "journal"
                    ? "会社をまたいで、企画と作品を読み返せます。"
                    : "この港で街に出した作品が並びます。"}
              </p>
              {list(
                game.works.filter((w) => (page === "display" ? w.released : page === "counter" ? !w.released : true)),
                "reader",
                listTitle(page) + "にはまだ作品がありません。",
              )}
              <div className="wm-buttons">
                <button onClick={() => agent(company.id)}>
                  <Glyph name="quill" />
                  社員に企画を相談
                </button>
              </div>
            </div>
          )}
          {page === "editor" && item && (
            <EditWork item={item} game={game} submit={commit} after={() => read(item.id)} tools={() => open("tools")} />
          )}
          {page === "reader" && item && online && (
            <Open
              key={item.id}
              work={{
                id: item.id,
                title: item.title,
                released: item.released,
                asking: online[item.id]?.asking ?? false,
                working: online[item.id]?.working ?? false,
                files: online[item.id]?.files ?? [],
                runs: online[item.id]?.runs ?? [],
              }}
              agent={companyOf(item).agent}
              busy={busy}
              onTalk={onCommand && ((words) => talkAbout(item, words))}
              onRelease={() => commit({ kind: "release", id: item.id }, released)}
            />
          )}
          {page === "reader" && item && !online && (
            <Reader
              item={item}
              company={companyOf(item)}
              edit={() => open("editor")}
              submit={commit}
              after={released}
            />
          )}
          {page === "plot" && (
            <form
              className="wm-form"
              onSubmit={(e) => {
                e.preventDefault();
                commit({ kind: "build", id: plot.id, name: draftName }, () => {
                  jump(plot.x, plot.y);
                  setCompany(plot.id);
                  announce(
                    draftName +
                      (game.companies.length === 1
                        ? "が開業しました。広場で修繕が始まっています。"
                        : game.companies.length === 2
                          ? "が開業しました。時計広場の足場が外れ、噴水を花が囲んでいます。"
                          : "が開業しました。"),
                  );
                  if (game.companies.length === 1) {
                    open("tools");
                  }
                });
              }}
            >
              <div className="wm-model">
                <img src={"/world/company-" + (plots.indexOf(plot) + 1) + ".webp"} alt="ここに建つ社屋" />
                <span>予定地 {plot.district}</span>
              </div>
              <p>ここに会社を設立すると、専属のAI社員と制作室が加わります。</p>
              <p className="wm-pref">
                設立条件 作品を{plot.released}つ街に出す（いま{num}つ）
              </p>
              <label>
                会社名
                <input value={draftName} maxLength={42} onChange={(e) => namePlot(e.target.value)} required />
              </label>
              <button className="wm-primary" disabled={num < plot.released || wallet < plot.cost || busy}>
                設立する · {plot.cost}コイン
              </button>
            </form>
          )}
          {page === "tools" && (
            <Dialogue
              name={company.agent}
              role="AI社員"
              portrait={company.portrait ?? "/world/" + company.face + "-portrait.webp"}
              line={
                player +
                "、" +
                (!game.archive
                  ? "前の仕事を継続案件にしましょう。資料棚があれば、作品のメモと前の版をしまっておけます。"
                  : "制作室で道具を使って、次の仕事を始めましょう。")
              }
            >
              {!game.archive ? (
                <button
                  disabled={!num || game.companies.length < 2 || wallet < 40 || busy}
                  onClick={() => commit({ kind: "tool", id: "archive" }, () => open("archive"))}
                >
                  資料棚を置く · 40コイン
                </button>
              ) : (
                <button onClick={() => open("archive")}>資料棚を開く</button>
              )}
              <button onClick={() => open("equipment")}>設備を見る</button>
            </Dialogue>
          )}
          {page === "archive" && (
            <div className="wm-content">
              {game.archive && online ? (
                <p>資料棚を置きました。これまでの作品は、作品帳から開けます。</p>
              ) : game.archive ? (
                <Archive game={game} submit={commit} />
              ) : (
                <>
                  <p>会社が増えたら、前の仕事の作品と資料をまとめて引き継げます。</p>
                  <button className="wm-primary" onClick={() => open("tools")}>
                    社員の提案を見る
                  </button>
                </>
              )}
            </div>
          )}
          {page === "talk" && online && onCommand && (
            <Talk
              company={company}
              player={player}
              workId={talkWork}
              work={talkItem && online[talkItem.id] ? { title: talkItem.title, ...online[talkItem.id]! } : undefined}
              busy={busyWork && { id: busyWork.id, title: busyWork.title }}
              previous={previousWork && { id: previousWork.id, title: previousWork.title }}
              seed={seed}
              send={onCommand}
              onOpen={setTalkWork}
              onRead={read}
            />
          )}
          {(page === "square" || page === "pier") && (
            <div className="wm-content">
              <p>
                {page === "square"
                  ? "時計塔を囲む広場。西の灯台ギャラリーでは、街に出した作品を見られます。"
                  : "荷揚げ場から東へ向かうと、会社を建てられる波止場の空地があります。"}
              </p>
              <button className="wm-primary" onClick={() => (page === "square" ? enter("gallery") : jump(1204, 677))}>
                {page === "square" ? "灯台ギャラリーに入る" : "波止場の空地を見る"}
              </button>
            </div>
          )}
        </Sheet>
      )}
      {query.get("login") === "failed" && !page && (
        <Link className="wm-toast" to="/account?login=failed">
          ログインを再確認
        </Link>
      )}
    </main>
  );
}
function Archive({ game, submit }: { game: Town; submit: (move: Move, after?: () => void) => void }) {
  const [id, setId] = useState(game.works[0]?.id ?? ""),
    [message, setMessage] = useState("");
  const work = game.works.find((w) => w.id === id);
  return (
    <>
      <label>
        案件
        <select
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setMessage("");
          }}
        >
          {game.works.map((w) => (
            <option value={w.id} key={w.id}>
              {w.title}
            </option>
          ))}
        </select>
      </label>
      {work && (
        <form
          key={work.id}
          className="wm-form"
          onSubmit={(e) => {
            e.preventDefault();
            const note = new FormData(e.currentTarget).get("notes");
            if (typeof note === "string")
              submit({ kind: "note", id: work.id, text: note }, () => setMessage("資料を保存しました。"));
          }}
        >
          <label>
            次回に引き継ぐ資料
            <textarea defaultValue={work.notes} name="notes" maxLength={1600} />
          </label>
          <button className="wm-primary">資料を保存</button>
          <span role="status">{message}</span>
          {work.versions.map((v, i) => (
            <details key={i}>
              <summary>
                前の版 {i + 1} · {v.title}
              </summary>
              <p>{v.body}</p>
            </details>
          ))}
        </form>
      )}
    </>
  );
}
