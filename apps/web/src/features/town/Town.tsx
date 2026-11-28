import {
  Agency,
  ArtifactRef,
  creativeGenres,
  genreForRecipe,
  IsoTime,
  Place,
  RecipeId,
  Review,
  Studio,
  Tally,
  VenueId,
  WorkId,
  WorldView,
} from "@aurora/contracts";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { z } from "zod";
import { OfficeArtifact } from "../../diorama/Artifact.tsx";
import { BottomSheet, Button, Loading, Notice, Screen } from "../../ui/index.ts";
import { ApplauseButton } from "./ApplauseButton.tsx";
import { HiringDesk, HiringTerms } from "./HiringDesk.tsx";
import { ExhibitOrder } from "./ExhibitOrder.tsx";
import "./town.css";

const Catalog = z.object({
  places: z.array(Place),
  studios: z.array(Studio),
  agencies: z.array(Agency.pick({ id: true, name: true, strengths: true })),
  hiring: HiringTerms.optional(),
});
const Exhibits = z.object({
  works: z.array(
    z.object({
      id: WorkId,
      title: z.string(),
      recipeId: RecipeId,
      venue: VenueId,
      releasedAt: IsoTime,
      mine: z.boolean(),
      applauded: z.boolean(),
      ranking: z.object({ position: z.number().int().positive(), buys: z.number().int().positive() }).optional(),
      pageKey: z.uuid().optional(),
      residents: Tally,
      humans: Tally,
      review: Review.optional(),
    }),
  ),
});
type Exhibit = z.infer<typeof Exhibits>["works"][number];
function exhibitKind(work: Exhibit) {
  const genre = genreForRecipe(work.recipeId);
  if (genre) return creativeGenres[genre].label;
  if (work.recipeId === "minigame") return "ゲーム";
  if (work.recipeId === "quiz") return "診断";
  return "物語";
}
const Applause = z.object({ applauded: z.literal(true), likes: z.number().int().nonnegative() });
type Applause = z.infer<typeof Applause>;
const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  timeZone: "Asia/Tokyo",
});

function useTownData<T>(url: string, read: (response: Response) => Promise<T>) {
  const [state, setState] = useState<{ url: string; data?: T; failed?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await read(response);
        if (!controller.signal.aborted) setState({ url, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ url, failed: true });
      });
    return () => controller.abort();
  }, [url, read, attempt]);
  return {
    ...(state?.url === url ? state : {}),
    refresh: () => setAttempt((n) => n + 1),
    retry: () => {
      setState(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
const readCatalog = async (response: Response) => Catalog.parse(await response.json());
const readExhibits = async (response: Response) => Exhibits.parse(await response.json());
const readText = (response: Response) => response.text();
const readWorld = async (response: Response) => WorldView.parse(await response.json());

function TownHiring({ terms }: { terms: z.infer<typeof HiringTerms> }) {
  const { data, failed, retry, refresh } = useTownData("/api/view", readWorld);
  if (failed) return <Button onClick={retry}>事務所を読み直す</Button>;
  if (!data) return <Loading label="事務所を確認しています" />;
  return <HiringDesk terms={terms} world={data} refresh={refresh} />;
}

export default function Town() {
  const theme = useParams().front === "ceo" ? "ceo" : "oshi";
  const [params] = useSearchParams();
  const { data, failed, retry } = useTownData("/api/town", readCatalog);
  const at = data?.places.find(({ id }) => id === params.get("at"));
  const highlighted = params.get("work");
  const town = `/home/town/${theme}`;
  const back = theme === "ceo" ? "/home/office" : "/home/story";
  const backLabel = theme === "ceo" ? "事務所へ戻る" : "部屋へ戻る";
  function toPlace(id: string) {
    const search = new URLSearchParams(params);
    search.set("at", id);
    return `${town}?${search}`;
  }
  return (
    <Screen
      theme={theme}
      className="town-screen"
      header={
        <div className="town-heading">
          <h1>{at?.name ?? "Auroraの街"}</h1>
          <nav aria-label="街と拠点の移動">
            {at && <Link to={town}>街の地図</Link>}
            <Link to={back}>{backLabel}</Link>
          </nav>
        </div>
      }
    >
      {failed ? (
        <div className="town-interior">
          <Notice kind="warning">街を読み込めませんでした。</Notice>
          <Button onClick={retry}>読み直す</Button>
        </div>
      ) : !data ? (
        <div className="town-interior">
          <Loading label="街を開いています" />
        </div>
      ) : at ? (
        <div className="town-interior">
          {at.kind === "plaza" ||
          at.venue === "bookstore" ||
          at.venue === "arcade" ||
          at.venue === "tool_shop" ||
          at.venue === "theater" ? (
            <TownExhibits
              key={at.id}
              staged={theme === "oshi" && Boolean(at.venue)}
              venue={at.venue}
              highlighted={highlighted}
              description={at.kind === "plaza" ? "街に出た物語や遊べる作品を、ここから見つけられます。" : at.blurb}
            />
          ) : at.kind === "studios" ? (
            <>
              <p>{theme === "ceo" ? "事務所で扱える仕事を増やしていく場所。" : "つくり手が新しい表現を覚える場所。"}</p>
              <ul className="town-list">
                {data.studios.map((studio) => (
                  <li key={studio.id}>
                    <div>
                      <h2>{studio.name}</h2>
                      <p>{studio.blurb}</p>
                    </div>
                    <span>
                      {studio.priceCoins ? `${studio.priceCoins.toLocaleString("ja-JP")} コイン` : "基本の力"}
                    </span>
                  </li>
                ))}
              </ul>
              <Notice>ここでは工房と価格を見られます。購入・レッスンは開業準備中です。</Notice>
            </>
          ) : at.kind === "agencies" ? (
            <>
              <p>得意の違うつくり手を探す場所。</p>
              {theme === "ceo" && data.hiring && <TownHiring terms={data.hiring} />}
              <ul className="town-list">
                {data.agencies.map((agency) => (
                  <li key={agency.id}>
                    <div>
                      <h2>{agency.name}</h2>
                      <p>{agency.strengths.join("・")}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <Notice>上位の派遣元への依頼と、同じ仕事での比較は準備中です。</Notice>
            </>
          ) : (
            <>
              <p>{at.blurb}</p>
              <Notice>開業準備中です。</Notice>
            </>
          )}
        </div>
      ) : (
        <div className="town-map-view">
          <p>{theme === "ceo" ? "事務所を出て、街の会場や会社を訪ねる。" : "つくり手と出かけて、街で作品に出会う。"}</p>
          <div className="town-map" aria-label="Auroraの街の地図">
            {[...data.places]
              .sort((a, b) => a.map.y - b.map.y || a.map.x - b.map.x)
              .map((place) => (
                <Link
                  className="town-building"
                  key={place.id}
                  data-place={place.id}
                  data-open={[
                    "home",
                    "bookstore",
                    "arcade",
                    "tool_shop",
                    "theater",
                    "plaza",
                    "studios",
                    "agencies",
                  ].includes(place.id)}
                  to={place.kind === "home" ? back : toPlace(place.id)}
                >
                  <span className="town-building-art" aria-hidden="true">
                    <i />
                    <b />
                    <b />
                    <b />
                  </span>
                  <span>{place.kind === "home" ? (theme === "ceo" ? "事務所" : "部屋") : place.name}</span>
                </Link>
              ))}
          </div>
        </div>
      )}
    </Screen>
  );
}

function TownExhibits({
  venue,
  highlighted,
  description,
  staged,
}: {
  venue?: string;
  staged: boolean;
  highlighted: string | null;
  description: string;
}) {
  const [order, setOrder] = useState<ExhibitOrder>("new");
  const eligible = venue === "bookstore" || venue === "arcade";
  const ranked = eligible && order !== "new";
  const query = new URLSearchParams();
  if (venue) query.set("venue", venue);
  if (ranked) query.set("rank", order);
  const { data, failed, retry, refresh } = useTownData(
    query.size ? `/api/town/works?${query}` : "/api/town/works",
    readExhibits,
  );
  const [openedId, setOpenedId] = useState<WorkId>();
  const opened = data?.works.find(({ id }) => id === openedId);
  const [sent, setSent] = useState<Record<string, Applause>>({});
  return (
    <>
      {!staged && <p>{description}</p>}
      {eligible && <ExhibitOrder value={order} onChange={setOrder} />}
      {ranked && <p>日本時間で、AI住民に購入された件数の順です。</p>}
      {failed ? (
        <>
          <Notice kind="warning">作品を読み込めませんでした。</Notice>
          <Button onClick={retry}>読み直す</Button>
        </>
      ) : !data ? (
        <Loading label="発表された作品を探しています" />
      ) : !data.works.length ? (
        <Notice>{ranked ? "この日に購入された公開作品はありません。" : "まだ発表された作品はありません。"}</Notice>
      ) : (
        <ul className={staged ? "town-venue-display" : "town-list"} data-venue={venue}>
          {data.works.map((work) => {
            const verb = work.pageKey ? (work.venue === "arcade" ? "遊ぶ" : "開く") : "読む";
            const contents = (
              <>
                <span className="town-work-kind">{exhibitKind(work)}</span>
                <span className="town-work-title">{work.title}</span>
                {work.ranking && (
                  <span className="town-work-meta">
                    <strong>{work.ranking.position}位</strong> · AI住民の購入 {work.ranking.buys}件
                  </span>
                )}
                <span className="town-work-meta">
                  {work.id === highlighted ? "今回の作品 · " : work.mine ? "あなたの作品 · " : ""}
                  {dateFormat.format(new Date(work.releasedAt))}
                </span>
              </>
            );
            return (
              <li key={work.id} data-highlighted={work.id === highlighted}>
                {staged ? (
                  <button
                    type="button"
                    className="town-venue-object"
                    onClick={() => setOpenedId(work.id)}
                    aria-label={work.title + "を" + verb}
                  >
                    <span className="town-venue-object-face">{contents}</span>
                    <span className="town-venue-object-action">{verb}</span>
                  </button>
                ) : (
                  <>
                    <div>{contents}</div>
                    <Button onClick={() => setOpenedId(work.id)} aria-label={work.title + "を" + verb}>
                      {verb}
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <BottomSheet open={Boolean(opened)} title={opened?.title ?? "作品"} onClose={() => setOpenedId(undefined)}>
        {opened && (
          <TownWork
            key={opened.id}
            work={opened}
            readReview={refresh}
            applause={sent[opened.id]}
            onApplause={(applause) => setSent((previous) => ({ ...previous, [opened.id]: applause }))}
          />
        )}
      </BottomSheet>
    </>
  );
}

function TownWork({
  work,
  readReview,
  applause,
  onApplause,
}: {
  work: Exhibit;
  readReview: () => void;
  applause?: Applause;
  onApplause: (response: Applause) => void;
}) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  async function applaud() {
    if (sending || work.applauded || applause) return;
    setSending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/town/works/${work.id}/applause`, { method: "POST" });
      if (response.ok) onApplause(Applause.parse(await response.json()));
      else if (response.status === 429) setMessage("今日はこれ以上拍手を送れません。");
      else if (response.status === 404) setMessage("この作品の公開が終わりました。");
      else setMessage("拍手を送れませんでした。");
    } catch {
      setMessage("つながりませんでした。もう一度お試しください。");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {work.pageKey ? (
        <OfficeArtifact
          artifact={ArtifactRef.parse({
            id: work.pageKey,
            kind: "html",
            mime: "text/html",
            url: `/media/${work.pageKey}/page`,
          })}
        />
      ) : (
        <TownStory id={work.id} />
      )}
      <div className="town-reactions">
        <h3>作品への反応</h3>
        <p>
          AI住民 閲覧 {work.residents.views}・拍手 {work.residents.likes}・購入 {work.residents.buys}
        </p>
        <p>利用者の拍手 {applause?.likes ?? work.humans.likes}</p>
        {!work.mine && (
          <ApplauseButton sent={work.applauded || Boolean(applause)} sending={sending} onSend={() => void applaud()} />
        )}
        {message && <Notice kind="warning">{message}</Notice>}
        {work.mine &&
          (work.review ? (
            <>
              <p>
                {work.review.source === "local" ? "試用の簡易評" : "AIの評"} {work.review.good}
              </p>
              <p>次に向けて {work.review.hint}</p>
              {work.review.notJudged.includes("実際の操作と見た目") && (
                <p>この評では、実際の操作と見た目は確認していません。</p>
              )}
            </>
          ) : (
            <>
              <p>作品の中身への評はまだ届いていません。</p>
              <Button onClick={readReview}>評を読み直す</Button>
            </>
          ))}
      </div>
    </>
  );
}

function TownStory({ id }: { id: string }) {
  const { data, failed, retry } = useTownData("/api/town/stories/" + id, readText);
  if (failed)
    return (
      <>
        <Notice kind="warning">本文を開けませんでした。</Notice>
        <Button onClick={retry}>読み直す</Button>
      </>
    );
  return data === undefined ? (
    <Loading label="本文を開いています" />
  ) : (
    <article className="town-story-text">{data}</article>
  );
}
