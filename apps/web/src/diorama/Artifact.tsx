import { useEffect, useState } from "react";
import type { ArtifactRef } from "@aurora/contracts";
import { Notice } from "../ui/index.ts";
import "./office.css";
export function OfficeArtifact({ artifact }: { artifact: ArtifactRef }) {
  const [state, setState] = useState<{ url: string; text?: string; error?: boolean }>();
  const textual = ["text", "code", "json"].includes(artifact.kind);
  useEffect(() => {
    if (!textual) return;
    const abort = new AbortController();
    void fetch(artifact.url, { signal: abort.signal })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.text();
      })
      .then((text) => setState({ url: artifact.url, text }))
      .catch(() => {
        if (!abort.signal.aborted) setState({ url: artifact.url, error: true });
      });
    return () => abort.abort();
  }, [artifact.url, textual]);
  if (textual)
    return state?.url === artifact.url ? (
      state.error ? (
        <Notice kind="warning">作品を読み込めませんでした。</Notice>
      ) : (
        <pre className="office-artifact-text">{state.text}</pre>
      )
    ) : (
      <p role="status">作品を開いています…</p>
    );
  if (artifact.kind === "image")
    return <img className="office-artifact-image" src={artifact.url} alt="届いた作品の絵" />;
  if (artifact.kind === "audio")
    return (
      <audio className="office-artifact-media" controls preload="metadata" src={artifact.url}>
        音声を再生できません。
      </audio>
    );
  if (artifact.kind === "video")
    return (
      <video className="office-artifact-media" controls preload="metadata" src={artifact.url}>
        映像を再生できません。
      </video>
    );
  if (artifact.kind === "html")
    return <iframe title="届いた作品" sandbox="" src={artifact.url} className="office-artifact-html" />;
  return <Notice>この作品の表示には対応していません。</Notice>;
}
