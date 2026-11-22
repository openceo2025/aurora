import type { WorkView } from "@aurora/contracts";
import { useState } from "react";
import { Button } from "../ui/index.ts";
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

export function WorkDetails({
  work,
  reactions,
  showResults,
}: {
  work: WorkView;
  reactions: readonly StageReaction[];
  showResults: boolean;
}) {
  return (
    <>
      {work.parts.map((part) => (
        <ArtifactPreview key={part.id} artifact={part} />
      ))}
      {work.state === "released" && work.publicUrl?.startsWith("https://") && (
        <ShareWork key={work.publicUrl} url={work.publicUrl} />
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
      {work.state === "released" && work.review && (
        <section aria-label="街からの評">
          <h3>{work.review.source === "local" ? "試用の簡易評" : "街からの評"}</h3>
          <p>{work.review.good}</p>
          <p>次に向けて {work.review.hint}</p>
        </section>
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
