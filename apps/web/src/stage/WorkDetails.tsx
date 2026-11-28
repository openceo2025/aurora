import type { WorkView } from "@aurora/contracts";
import { useState } from "react";
import { Button, Notice } from "../ui/index.ts";
import { ArtifactPreview } from "./ArtifactPreview.tsx";
import type { StageReaction } from "./director.ts";

export const reactionText = (reaction: StageReaction) =>
  reaction.text ??
  (reaction.kind === "buy"
    ? "作品が購入されました"
    : reaction.kind === "like"
      ? "拍手が届きました"
      : "作品を見にきました");

function ShareWork({ url }: { url: string }) {
  const [result, setResult] = useState<"idle" | "copied" | "manual">("idle");

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
      setResult("copied");
    } catch {
      setResult("manual");
    }
  }

  return (
    <section className="adv-work-share" aria-label="作品を共有">
      <div className="adv-work-share-actions">
        <a href={url} target="_blank" rel="noreferrer">
          公開ページを開く
        </a>
        <Button onClick={() => void copyUrl()}>URLをコピー</Button>
      </div>
      <div role="status">
        {result === "copied" && "URLをコピーしました。"}
        {result === "manual" && "下の公開URLを選んでコピーしてください。"}
      </div>
      {result === "manual" && (
        <input aria-label="公開URL" value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
      )}
    </section>
  );
}

function ExternalPublication({ publish }: { publish: () => Promise<string | undefined> }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  async function submit() {
    setPending(true);
    setProblem("");
    try {
      const failure = await publish();
      if (failure) setProblem(failure);
      else setConfirming(false);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="adv-work-share" aria-label="ゲームの外へ公開">
      {confirming ? (
        <>
          <p>誰でも開けるページとして公開します。</p>
          <Button variant="primary" onClick={() => void submit()} disabled={pending}>
            公開ページを作る
          </Button>
          <Button
            onClick={() => {
              setConfirming(false);
              setProblem("");
            }}
            disabled={pending}
          >
            今は公開しない
          </Button>
          {problem && <Notice kind="warning">{problem}</Notice>}
        </>
      ) : (
        <Button onClick={() => setConfirming(true)}>ゲームの外にも出す</Button>
      )}
    </section>
  );
}

export function WorkDetails({
  work,
  reactions,
  showResults,
  onPublish,
  onPublishExternal,
}: {
  work: WorkView;
  reactions: readonly StageReaction[];
  showResults: boolean;
  onPublish?: () => void;
  onPublishExternal?: () => Promise<string | undefined>;
}) {
  return (
    <>
      {work.state === "released" && work.review && (
        <section aria-label="街からの評">
          <h3>{work.review.source === "local" ? "試用の簡易評" : "街からの評"}</h3>
          <p>{work.review.good}</p>
          <p>次に向けて {work.review.hint}</p>
          {work.review.notJudged.length > 0 && <p>確認できていない点 · {work.review.notJudged.join("、")}</p>}
        </section>
      )}
      {work.state === "blocked" && work.viewer === "page" ? (
        <Notice kind="warning">公開の検査に通らなかったため、このページは表示できません。</Notice>
      ) : (
        work.parts.map((part) => <ArtifactPreview key={part.id} artifact={part} />)
      )}
      {work.state === "released" && work.publicUrl?.startsWith("https://") && (
        <ShareWork key={work.publicUrl} url={work.publicUrl} />
      )}
      {work.state === "private" && onPublish && (
        <Button variant="primary" onClick={onPublish}>
          ゲーム内に発表する
        </Button>
      )}
      {showResults && work.state === "released" && (
        <section aria-label="発表の結果">
          <h3>発表の結果</h3>
          <p>
            AI住民 · 閲覧 {work.residents.views} · 拍手 {work.residents.likes} · 購入 {work.residents.buys}
          </p>
          <p>
            利用者 · 閲覧 {work.humans.views} · 拍手 {work.humans.likes} · 購入 {work.humans.buys}
          </p>
          <p>売上 {work.coins} コイン</p>
        </section>
      )}
      {work.state === "released" && work.review && !work.publicUrl && onPublishExternal && (
        <ExternalPublication key={work.id} publish={onPublishExternal} />
      )}
      {reactions.length > 0 && (
        <section aria-label="届いた声">
          <h3>届いた声</h3>
          {reactions.map((reaction, index) => (
            <article key={index}>
              <p>
                {reaction.from === "resident" ? "AI住民" : "人"} · {reaction.name}
              </p>
              <p>{reactionText(reaction)}</p>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
