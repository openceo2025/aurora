import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { balance, issued, newTown, plots, type Move, type Town, type Work } from "./game.ts";
import { snapshot } from "./save.ts";
import { HarbourMap, type Camera, type LocationId } from "./HarbourMap.tsx";
import { Glyph } from "./Glyph.tsx";
import { AgentPanel, Customize, EditWork, Reader, Sheet } from "./Panels.tsx";
import { Room } from "./Room.tsx";
import "./world.css";

type Page =
  | "chart"
  | "companies"
  | "shelf"
  | "print"
  | "journal"
  | "options"
  | "coins"
  | "agent"
  | "seller"
  | "custom"
  | "plot"
  | "tools"
  | "reader"
  | "editor"
  | "archive"
  | "square"
  | "pier";
const positions = [
  { label: "時計広場", x: 777, y: 568 },
  { label: "運河西通り", x: 269, y: 474 },
  { label: "風見の丘", x: 1281, y: 343 },
  { label: "東波止場", x: 1204, y: 677 },
  { label: "帆船桟橋", x: 603, y: 874 },
];
const shelfTitle = (page: Page) => (page === "print" ? "刊行台" : page === "journal" ? "作品帳" : "書店の本棚");
export default function Harbour({ start = "town" }: { start?: "town" | "studio" | "bookshop" }) {
  const [query] = useSearchParams();
  const [game, setGame] = useState<Town>(newTown),
    [room, setRoom] = useState<string | null>(start === "town" ? null : start),
    [companyId, setCompany] = useState("studio");
  const [page, setPage] = useState<Page | null>(null),
    [plotId, pickPlot] = useState<string>("west"),
    [draftName, namePlot] = useState(""),
    [workId, pickWork] = useState("");
  const [saved, ready] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [toast, announce] = useState(""),
    [labels, setLabels] = useState(true);
  const [district, setDistrict] = useState("時計広場"),
    camera = useRef<Camera>(null),
    channel = useRef<BroadcastChannel | null>(null),
    lock = useRef(false);
  const company = game.companies.find((c) => c.id === companyId) ?? game.companies[0] ?? newTown().companies[0]!;
  const plot = plots.find((p) => p.id === plotId) ?? plots[0],
    item = game.works.find((w) => w.id === workId);
  const wallet = balance(game),
    num = issued(game),
    isBooks = room === "bookshop";
  const look = useCallback((x: number, y: number) => {
    const area =
      y > 733 ? "帆船桟橋" : x > 1020 ? (y < 418 ? "風見の丘" : "東波止場") : x < 467 ? "運河西通り" : "時計広場";
    setDistrict(area);
  }, []);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void snapshot().then(
        (s) => {
          if (active) {
            setGame(s);
            ready(true);
          }
        },
        () => {
          if (active) setError("街を保存できません。ブラウザのストレージを許可して、もう一度開いてください。");
        },
      );
    };
    refresh();
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("aurora-harbour");
      channel.current.onmessage = refresh;
    }
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      channel.current?.close();
      channel.current = null;
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => announce(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  function open(p: Page | null) {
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
    if (lock.current || !saved) return;
    lock.current = true;
    setBusy(true);
    setError("");
    void snapshot(action)
      .then(
        (s) => {
          setGame(s);
          channel.current?.postMessage(1);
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
    if (id === "bookshop") {
      setRoom("bookshop");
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
  function agent(id: string) {
    if (id === "bookseller") {
      open("seller");
      return;
    }
    setCompany(id);
    open("agent");
  }
  function back() {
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
    shelf: "書店の本棚",
    print: "刊行台",
    journal: "作品帳",
    options: "街の設定",
    coins: "コイン帳",
    agent: company.agent + "と相談",
    seller: "書店員・律",
    custom: "社員の設定",
    plot: plot.name,
    tools: "次の仕事道具",
    reader: item?.title ?? "作品",
    editor: "編集机",
    archive: "継続案件の資料棚",
    square: "時計広場",
    pier: "帆船桟橋",
  };
  function list(items: Work[], target: Page, empty: string) {
    return items.length ? (
      <div className="wm-list">
        {items
          .slice()
          .reverse()
          .map((w) => (
            <button key={w.id} onClick={() => selectWork(w, target)}>
              <span className="wm-list-icon">
                <Glyph name={w.printed ? "book" : "quill"} />
              </span>
              <span>
                <b>{w.title}</b>
                <small>
                  {game.companies.find((c) => c.id === w.company)?.name} · {w.format} ·{" "}
                  {w.printed ? "刊行済み" : "制作中"}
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
        <HarbourMap game={game} camera={camera} onSite={enter} onPerson={agent} onLook={look} labels={labels} />
      </div>
      {room && (
        <Room
          company={company}
          books={isBooks}
          person={() => agent(isBooks ? "bookseller" : company.id)}
          shelf={() => open(isBooks ? "shelf" : "archive")}
          desk={() => open(isBooks ? "print" : "journal")}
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
      {page && (
        <Sheet
          key={page}
          wide={page === "agent" || page === "seller" || page === "chart"}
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
                <img src="/world/chart.webp" alt="港の全景" />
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
              <h3>街の保存</h3>
              <p>このブラウザに会社・作品・コインを保存します。社員との相談と製本はこの端末で動きます。</p>
              <div className="wm-textlinks">
                <Link to="/account">アカウント</Link>
                <Link to="/account/stories">オンラインの制作記録</Link>
                <a href="/world/credits.txt" target="_blank" rel="noreferrer">
                  美術クレジット
                </a>
              </div>
            </div>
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
          {page === "agent" && (
            <AgentPanel
              company={company}
              game={game}
              submit={commit}
              custom={() => open("custom")}
              tools={() => open("tools")}
              work={(id) => {
                pickWork(id);
                open(game.press ? "editor" : "tools");
              }}
            />
          )}
          {page === "custom" && <Customize company={company} submit={commit} back={() => open("agent")} />}
          {page === "seller" && (
            <div className="wm-dialogue">
              <aside className="wm-portrait">
                <img src="/world/seller-portrait.webp" alt="律の立ち絵" />
                <span>AI書店員</span>
              </aside>
              <div className="wm-conversation">
                <p className="wm-speaker">灯台書房 ／ 律</p>
                <p className="wm-line">
                  {num
                    ? "また新しい一冊かい？ 前に届けてくれた作品も、棚に並んでいるよ。"
                    : "ここの棚、ひと区画あけてあるよ。君の会社の最初の作品を置いてみる？"}
                </p>
                <div className="wm-buttons">
                  <button className="wm-primary" onClick={() => open("shelf")}>
                    本棚をのぞく
                  </button>
                  <button onClick={() => open("print")}>刊行台へ</button>
                </div>
              </div>
            </div>
          )}
          {(page === "shelf" || page === "print" || page === "journal") && (
            <div className="wm-content">
              <p className="wm-pref">
                {page === "print"
                  ? "新作を棚に置くと、刊行祝いが120コイン届きます。"
                  : page === "journal"
                    ? "会社をまたいで、企画と作品を読み返せます。"
                    : "この港で刊行した作品が並びます。"}
              </p>
              {list(
                game.works.filter((w) => (page === "shelf" ? w.printed : page === "print" ? !w.printed : true)),
                "reader",
                shelfTitle(page) + "にはまだ作品がありません。",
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
          {page === "reader" && item && (
            <Reader
              canPrint={game.press}
              item={item}
              company={game.companies.find((c) => c.id === item.company) ?? company}
              edit={() => open("editor")}
              submit={commit}
              after={() => {
                announce("灯台書房の棚に作品が並びました。");
                setRoom("bookshop");
                open("shelf");
              }}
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
                  announce(draftName + "が建ちました。建物を押して中へ。");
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
                設立条件 書店に{plot.books}作を刊行（現在{num}作）
              </p>
              <label>
                会社名
                <input value={draftName} maxLength={42} onChange={(e) => namePlot(e.target.value)} required />
              </label>
              <button className="wm-primary" disabled={num < plot.books || wallet < plot.cost || busy || !saved}>
                設立する · {plot.cost}コイン
              </button>
            </form>
          )}
          {page === "tools" && (
            <div className="wm-content">
              <p className="wm-speaker">{company.agent}からの提案</p>
              {!game.press ? (
                <>
                  <h3>企画を一冊に仕立てませんか？</h3>
                  <p>制作道具をそろえると、編集机で本文を整え、書店に置けます。準備は一度だけです。</p>
                  <button
                    className="wm-primary"
                    disabled={!game.works.length || wallet < 20 || busy}
                    onClick={() =>
                      commit({ kind: "tool", id: "press" }, () => {
                        const w = item ?? game.works.filter((w) => w.company === company.id).at(-1);
                        if (w) selectWork(w, "editor");
                        else open("journal");
                      })
                    }
                  >
                    制作道具をそろえる · 20コイン
                  </button>
                </>
              ) : !game.archive ? (
                <>
                  <h3>前の仕事を継続案件に</h3>
                  {game.companies.length === 2 && company.id !== "studio" && (
                    <p>{company.name}の制作室が開きました。ここで前の仕事を引き継げます。</p>
                  )}
                  <p>資料棚には、作品ごとの資料と改訂前の原稿を残せます。最初の刊行と二社目の設立で開きます。</p>
                  <button
                    className="wm-primary"
                    disabled={!num || game.companies.length < 2 || wallet < 40 || busy}
                    onClick={() => commit({ kind: "tool", id: "archive" }, () => open("archive"))}
                  >
                    資料棚を置く · 40コイン
                  </button>
                </>
              ) : (
                <>
                  <p>制作道具と継続案件の資料棚が使えます。</p>
                  <button onClick={() => open("archive")}>資料棚を開く</button>
                </>
              )}
            </div>
          )}
          {page === "archive" && (
            <div className="wm-content">
              {game.archive ? (
                <Archive game={game} submit={commit} />
              ) : (
                <>
                  <p>会社が増えたら、前回の原稿と仕事の資料をまとめて引き継げます。</p>
                  <button className="wm-primary" onClick={() => open("tools")}>
                    社員の提案を見る
                  </button>
                </>
              )}
            </div>
          )}
          {(page === "square" || page === "pier") && (
            <div className="wm-content">
              <p>
                {page === "square"
                  ? "時計塔を囲む広場。西の灯台書房では、街で仕上げた作品を手に取れます。"
                  : "荷揚げ場から東へ向かうと、会社を建てられる波止場の空地があります。"}
              </p>
              <button className="wm-primary" onClick={() => (page === "square" ? enter("bookshop") : jump(1204, 677))}>
                {page === "square" ? "灯台書房に入る" : "波止場の空地を見る"}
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
          {work.editions.map((v, i) => (
            <details key={i}>
              <summary>
                旧稿 {i + 1} · {v.title}
              </summary>
              <p>{v.body}</p>
            </details>
          ))}
        </form>
      )}
    </>
  );
}
