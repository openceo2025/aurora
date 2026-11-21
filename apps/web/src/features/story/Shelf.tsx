import { WorkId, WorkView, type HomeId } from "@aurora/contracts";
import { useEffect, useState } from "react";
import { z } from "zod";
import type { StageReaction } from "../../stage/director.ts";
import { WorkDetails } from "../../stage/WorkDetails.tsx";
import { BottomSheet, Button, Loading } from "../../ui/index.ts";
import { mergeStoryReactions, readStoryReactions } from "./reactions.ts";

const pageSchema = z.object({ works: z.array(WorkView), before: WorkId.optional() });
const japanTime = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  dateStyle: "medium",
  timeStyle: "medium",
});
type Page = z.infer<typeof pageSchema>;
type Request = { before?: WorkId; attempt: number };

export function Shelf({
  homeId,
  liveWorks,
  liveReactions,
  onClose,
}: {
  homeId: HomeId;
  liveWorks: readonly WorkView[];
  liveReactions: readonly StageReaction[];
  onClose: () => void;
}) {
  const [request, setRequest] = useState<Request>({ attempt: 0 });
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState(false);
  const [selection, setSelection] = useState<WorkId>();
  const [history, setHistory] = useState<readonly StageReaction[]>([]);
  const work = liveWorks.find(({ id }) => id === selection) ?? page?.works.find(({ id }) => id === selection);
  const released = work?.state === "released" ? work.id : undefined;

  useEffect(() => {
    const abort = new AbortController();
    const query = request.before ? `?before=${request.before}` : "";
    void fetch(`/api/homes/${homeId}/stories${query}`, { signal: abort.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw Error("作品棚を読み込めませんでした。");
        const next = pageSchema.parse(await response.json());
        if (abort.signal.aborted) return;
        setPage((prior) => (request.before && prior ? { ...next, works: [...prior.works, ...next.works] } : next));
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [homeId, request]);

  useEffect(() => {
    if (!released) return;
    const abort = new AbortController();
    void readStoryReactions(released, abort.signal).then(
      (entries) => {
        if (!abort.signal.aborted) setHistory(entries);
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [released]);

  function requestPage(before?: WorkId) {
    setError(false);
    setRequest(({ attempt }) => ({ before, attempt: attempt + 1 }));
  }

  const pending = !error && (!page || Boolean(request.before && request.before === page.before));
  return (
    <BottomSheet open title={work?.title ?? "作品棚"} onClose={onClose}>
      {work ? (
        <>
          <Button
            onClick={() => {
              setSelection(undefined);
              setHistory([]);
            }}
          >
            作品棚へ戻る
          </Button>
          <WorkDetails
            work={work}
            showResults
            reactions={mergeStoryReactions(
              history.filter(({ workId }) => workId === work.id),
              liveReactions.filter(({ workId }) => workId === work.id),
            )}
          />
        </>
      ) : (
        <>
          {page && page.works.length === 0 && <p>まだ作品はありません。</p>}
          {page && page.works.length > 0 && (
            <ul className="story-shelf-list">
              {page.works.map((earlier) => {
                const entry = liveWorks.find(({ id }) => id === earlier.id) ?? earlier;
                return (
                  <li key={entry.id}>
                    <Button
                      onClick={() => {
                        setHistory([]);
                        setSelection(entry.id);
                      }}
                    >
                      <span>{entry.title}</span>
                      <span>
                        {japanTime.format(new Date(entry.completedAt))} ·{" "}
                        {entry.state === "released" ? "発表済み" : "未発表"}
                      </span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {pending && <Loading label="作品を読み込んでいます" />}
          {error && <Button onClick={() => requestPage(request.before)}>読み込みをやり直す</Button>}
          {page?.before && !pending && !error && <Button onClick={() => requestPage(page.before)}>さらに読む</Button>}
        </>
      )}
    </BottomSheet>
  );
}
