import { islandPortrait } from "../../lab/launch-cast.ts";
import { Emotion, type AgentId, type HomeId } from "@aurora/contracts";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { createHttpTransport, prepareCommand } from "../../net/index.ts";
import { BottomSheet, Button, DialogueWindow, Notice } from "../../ui/index.ts";
import "./home-scene.css";

const Dialogue = z.object({
  title: z.string(),
  lines: z
    .array(z.object({ text: z.string(), emotion: Emotion, callOptions: z.array(z.string()).optional() }))
    .nonempty(),
});
const Scene = z.union([
  Dialogue.extend({ id: z.enum(["intro", "debut", "audience"]) }),
  Dialogue.extend({ id: z.literal("morning"), date: z.iso.date() }),
]);
const Visit = z.object({ introduced: z.boolean(), scene: Scene.nullable() });
type Scene = z.infer<typeof Scene>;
const transport = createHttpTransport();

export function useHomeScene(homeId: HomeId, refreshKey?: string) {
  const url = `/api/homes/${homeId}/scene`;
  const [visit, setVisit] = useState<z.infer<typeof Visit> | null>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("home scene");
        const data = Visit.parse(await response.json());
        if (!controller.signal.aborted) setVisit(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setVisit(null);
      });
    return () => controller.abort();
  }, [url, refreshKey]);

  async function finish(scene: Scene) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(scene.id === "morning" ? { scene: scene.id, date: scene.date } : { scene: scene.id }),
    });
    if (!response.ok) throw new Error("home scene");
    setVisit({ introduced: true, scene: null });
  }

  return { loading: visit === undefined, introduced: visit?.introduced, scene: visit?.scene, finish };
}

export function HomeScene({
  scene,
  agent,
  endLabel,
  onFinish,
  onLine,
}: {
  scene: Scene;
  agent: { id: AgentId; name: string; lookId: string };
  endLabel: string;
  onFinish: (completed: boolean) => Promise<void>;
  onLine?: (line: { index: number; emotion: Emotion }) => void;
}) {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const line = scene.lines[index]!;
  const expression = islandPortrait(agent.lookId, line.emotion + "_2");
  const neutral = islandPortrait(agent.lookId);
  const [missing, setMissing] = useState<string>();
  const final = index === scene.lines.length - 1;
  useEffect(() => {
    onLine?.({ index, emotion: line.emotion });
  }, [index, line.emotion, onLine]);

  async function next(completed: boolean, callName?: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (callName) {
        const result = await prepareCommand(transport, {
          type: "profile.set_call_name",
          agentId: agent.id,
          callName,
        }).send();
        if (!result.ok) {
          setError(result.message);
          return;
        }
      }
      if (final || !completed) await onFinish(completed);
      else setIndex(index + 1);
    } catch {
      setError("接続を確かめて、もう一度押してください。");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <BottomSheet open title={scene.title} onClose={() => void next(false)}>
      <div
        className="home-scene"
        onErrorCapture={(event) => {
          if (
            expression !== neutral &&
            event.target instanceof HTMLImageElement &&
            event.target.getAttribute("src") === expression
          )
            setMissing(expression);
        }}
      >
        <DialogueWindow
          name={agent.name}
          text={<span aria-live="polite">{line.text}</span>}
          portrait={{ src: expression === missing ? neutral : expression, alt: "" }}
        />
        {error && <Notice kind="warning">{error}</Notice>}
        <div className="home-scene-actions">
          {line.callOptions?.map((choice) => (
            <Button key={choice} disabled={busy} onClick={() => void next(true, choice)}>
              {choice}
            </Button>
          ))}
          <Button
            variant={line.callOptions?.length ? "secondary" : "primary"}
            disabled={busy}
            onClick={() => void next(true)}
          >
            {line.callOptions?.length ? "いまの呼び方のまま" : final ? endLabel : "次へ"}
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
