import { useEffect, useState } from "react";
import type { ArtifactRef } from "@aurora/contracts";
import { z } from "zod";
import { Loading, Notice } from "../ui/index.ts";

const Plan = z.object({
  title: z.string(),
  concept: z.string(),
  contribution: z.string(),
  outline: z.array(z.string()),
});

function readPlan(text?: string) {
  try {
    const result = Plan.safeParse(JSON.parse(text ?? ""));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

/** previewの中身だけを表示する。進捗の文字や絵を画面側で作り足さない。 */
export function ArtifactPreview({ artifact }: { artifact: ArtifactRef }) {
  const [result, setResult] = useState<{ url: string; text?: string; failed?: boolean }>();
  useEffect(() => {
    if (artifact.kind !== "text" && artifact.kind !== "code" && artifact.kind !== "json") return;
    const controller = new AbortController();
    void fetch(artifact.url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("preview_unavailable");
        return response.text();
      })
      .then((text) => {
        if (!controller.signal.aborted) setResult({ url: artifact.url, text });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ url: artifact.url, failed: true });
      });
    return () => controller.abort();
  }, [artifact.kind, artifact.url]);
  if (artifact.kind === "image")
    return <img className="adv-preview-image" src={artifact.url} alt="届いた作品の途中経過" />;
  if (artifact.kind === "audio")
    return (
      <div className="adv-preview-audio">
        <span aria-hidden="true">♫</span>
        <audio controls preload="metadata" src={artifact.url} aria-label="届いた音を聞く" />
      </div>
    );
  if (artifact.kind === "video")
    return (
      <video
        className="adv-preview-image"
        controls
        preload="metadata"
        src={artifact.url}
        aria-label="届いた映像を見る"
      />
    );
  if (artifact.kind === "html")
    return (
      <iframe
        className="adv-preview-frame"
        sandbox=""
        src={artifact.url}
        title="届いた作品"
        referrerPolicy="no-referrer"
      />
    );
  if (result?.url !== artifact.url) return <Loading label="作品を開いています" />;
  if (result.failed) return <Notice kind="warning">作品を開けませんでした。もう一度、開いてください。</Notice>;
  const plan = artifact.kind === "json" ? readPlan(result.text) : undefined;
  if (plan)
    return (
      <article className="adv-preview-text">
        <h3>{plan.title}</h3>
        <p>{plan.concept}</p>
        <p>{plan.contribution}</p>
        <ol>
          {plan.outline.map((beat, index) => (
            <li key={index}>{beat}</li>
          ))}
        </ol>
      </article>
    );
  return <pre className="adv-preview-text">{result.text}</pre>;
}
