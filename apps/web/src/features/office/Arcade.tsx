import { ArtifactRef, WorkId } from "@aurora/contracts";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { z } from "zod";
import { OfficeArtifact } from "../../diorama/Artifact.tsx";
import { BottomSheet, Button, Loading, Notice, Screen } from "../../ui/index.ts";
import "./office-home.css";

const ArcadeList = z.object({
  works: z.array(z.object({ id: WorkId, title: z.string(), pageKey: z.uuid(), mine: z.boolean() })),
});
type Listing = z.infer<typeof ArcadeList>["works"];

export default function Arcade() {
  const [params] = useSearchParams();
  const highlighted = params.get("work");
  const [attempt, setAttempt] = useState(0);
  const [works, setWorks] = useState<Listing | "error">();
  const [opened, setOpened] = useState<Listing[number]>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/arcade", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return ArcadeList.parse(await response.json());
      })
      .then(({ works }) => {
        if (!controller.signal.aborted) setWorks(works);
      })
      .catch(() => {
        if (!controller.signal.aborted) setWorks("error");
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <Screen
      theme="ceo"
      header={
        <div className="arcade-heading">
          <h1>ゲームセンター</h1>
          <Link to="/home/office">事務所へ戻る</Link>
        </div>
      }
    >
      <section className="arcade">
        <h2>発表された診断</h2>
        <p>街に並んだ作品を選んで遊べます。</p>
        {works === "error" ? (
          <>
            <Notice kind="warning">作品を読み込めませんでした。</Notice>
            <Button
              onClick={() => {
                setWorks(undefined);
                setAttempt((value) => value + 1);
              }}
            >
              読み込み直す
            </Button>
          </>
        ) : !works ? (
          <Loading label="作品を探しています" />
        ) : !works.length ? (
          <Notice>まだ発表された診断はありません。事務所で最初の診断を作れます。</Notice>
        ) : (
          <ul className="arcade-list">
            {works.map((work) => (
              <li key={work.id} data-highlighted={work.id === highlighted}>
                <div>
                  <h3>{work.title}</h3>
                  {work.mine && <span>{work.id === highlighted ? "今発表した作品" : "あなたの作品"}</span>}
                </div>
                <Button onClick={() => setOpened(work)} aria-label={`${work.title}で遊ぶ`}>
                  遊ぶ
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <BottomSheet open={Boolean(opened)} title={opened?.title ?? "診断"} onClose={() => setOpened(undefined)}>
        {opened && (
          <OfficeArtifact
            artifact={ArtifactRef.parse({
              id: opened.pageKey,
              kind: "html",
              mime: "text/html",
              url: `/media/${opened.pageKey}/page`,
            })}
          />
        )}
      </BottomSheet>
    </Screen>
  );
}
