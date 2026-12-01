import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { ReferenceSearchPort } from "@aurora/contracts";
import { balance, issued, type Town } from "./game.ts";
export function Equipment({
  game,
  busy,
  buy,
  use,
}: {
  game: Town;
  busy: boolean;
  buy: (id: "press" | "archive" | "telescope") => void;
  use: (id: "press" | "archive" | "telescope") => void;
}) {
  const printed = issued(game) > 0;
  const items = [
    {
      id: "press" as const,
      art: "desk",
      name: "編集机と椅子",
      ability: "原稿を編集して書店に届ける",
      ready: game.works.length > 0,
      need: "最初の企画を残す",
      cost: 20,
    },
    {
      id: "telescope" as const,
      art: "scope",
      name: "望遠鏡",
      ability: "インターネットで公開記事を探して企画に使う",
      ready: printed,
      need: "一冊を刊行する",
      cost: 30,
    },
    {
      id: "archive" as const,
      art: "shelf",
      name: "資料棚",
      ability: "作品ごとの資料と旧稿を次の仕事に引き継ぐ",
      ready: printed && game.companies.length >= 2,
      need: "一冊を刊行して二社目を開く",
      cost: 40,
    },
  ];
  return (
    <div className="ws-equipment">
      <p>設備は、この航海記録の制作室で共用します。</p>
      {items.map((f) => (
        <section key={f.id}>
          <img src={"/world/interiors/" + f.art + ".webp"} alt="" />
          <div>
            <h3>{f.name}</h3>
            <p>{f.ability}</p>
            {game[f.id] ? (
              <button onClick={() => use(f.id)}>使う</button>
            ) : (
              <button disabled={busy || !f.ready || balance(game) < f.cost} onClick={() => buy(f.id)}>
                {!f.ready ? f.need : f.name + "を置く"} · {f.cost}コイン
              </button>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
const response = z.object({
  query: z.object({ search: z.array(z.object({ title: z.string(), pageid: z.number().int().positive() })) }),
});
const wikipedia: ReferenceSearchPort<AbortSignal> = {
  async search(words, signal) {
    const url = new URL("https://ja.wikipedia.org/w/api.php");
    url.search = new URLSearchParams({
      action: "query",
      list: "search",
      srsearch: words,
      srnamespace: "0",
      srlimit: "4",
      srprop: "",
      format: "json",
      origin: "*",
    }).toString();
    const res = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) throw Error("search");
    return response
      .parse(await res.json())
      .query.search.map((data) => ({ title: data.title, url: "https://ja.wikipedia.org/?curid=" + data.pageid }));
  },
};
export function Telescope({ take }: { take: (source: string) => void }) {
  const [words, setWords] = useState(""),
    [results, setResults] = useState<{ title: string; url: string }[]>([]),
    [status, setStatus] = useState(""),
    [waiting, setWaiting] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  async function search() {
    const term = words.trim();
    if (!term) return;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setWaiting(true);
    setResults([]);
    setStatus("記事を探しています…");
    try {
      const hits = await wikipedia.search(term, request.signal);
      if (pending.current !== request) return;
      setResults(hits);
      setStatus(hits.length ? "" : "見つかりませんでした。別の言葉で探せます。");
    } catch {
      if (pending.current === request) setStatus("記事を読み込めませんでした。通信を確かめてもう一度探してください。");
    } finally {
      clearTimeout(timeout);
      if (pending.current === request) {
        setWaiting(false);
        pending.current = null;
      }
    }
  }
  return (
    <div className="wm-content">
      <form
        className="wm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <label>
          日本語版Wikipediaで調べる言葉
          <input value={words} maxLength={100} onChange={(e) => setWords(e.target.value)} />
        </label>
        <button className="wm-primary" disabled={waiting || !words.trim()}>
          公開記事を探す
        </button>
      </form>
      <p role="status">{status}</p>
      {results.map((r) => (
        <div key={r.url} className="ws-hit">
          <a href={r.url} target="_blank" rel="noreferrer">
            {r.title} ↗
          </a>
          <button onClick={() => take(r.title + "（日本語版Wikipedia）\n" + r.url)}>企画に使う</button>
        </div>
      ))}
    </div>
  );
}
