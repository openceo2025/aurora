import type { WorkView } from "@aurora/contracts";
import { ArtifactPreview } from "./ArtifactPreview.tsx";
import type { StageReaction } from "./director.ts";

export const reactionText = (reaction: StageReaction) =>
  reaction.text ??
  (reaction.kind === "buy"
    ? "作品が購入されました"
    : reaction.kind === "like"
      ? "拍手が届きました"
      : "作品を見にきました");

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
        <a href={work.publicUrl} target="_blank" rel="noreferrer">
          公開ページを開く
        </a>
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
