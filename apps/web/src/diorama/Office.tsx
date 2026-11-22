import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { WalletView, WorkView } from "@aurora/contracts";
import { Balance, BottomSheet, Button, Loading, Notice, Screen, useReducedMotion } from "../ui/index.ts";
import { OfficeRenderer, type OfficeStats, type OfficeTime } from "./renderer.ts";
import { OfficeArtifact } from "./Artifact.tsx";
import type { OfficeEngine } from "./engine.ts";
import "./office.css";
export function OfficeCanvas({
  engine,
  time,
  onStats,
  onNote,
  focusId,
}: {
  engine: OfficeEngine;
  time: OfficeTime;
  onStats: (stats: OfficeStats) => void;
  onNote: (id: string, text: string) => void;
  focusId?: { id: string };
}) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<OfficeRenderer>(null);
  const reduced = useReducedMotion(),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!host.current) return;
    const renderer = new OfficeRenderer(host.current, engine, {
      time,
      reduced,
      onStats,
      onNote,
      onReady: () => {
        setReady(true);
        void renderer.setPreview(engine.getSnapshot().preview?.artifact, engine.getSnapshot().preview?.agentId);
      },
      onError: setError,
    });
    view.current = renderer;
    const unsubscribe = engine.subscribe(() => {
      const preview = engine.getSnapshot().preview;
      void renderer.setPreview(preview?.artifact, preview?.agentId);
    });
    return () => {
      unsubscribe();
      renderer.destroy();
      view.current = null;
    };
    // 設定だけの変更でWebGLを作り直さない。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, onNote, onStats]);
  useEffect(() => view.current?.setTime(time), [time]);
  useEffect(() => view.current?.setReduced(reduced), [reduced]);
  useEffect(() => {
    if (focusId) view.current?.focus(focusId.id);
  }, [focusId]);
  return (
    <div className="office-canvas-wrap">
      <div
        className="office-canvas"
        ref={host}
        role="img"
        aria-label="AIのつくり手が働く事務所。床で分身を移動し、人物を押すと話しかけます。"
        data-ready={ready}
      />
      {!ready && (
        <div className="office-loading">
          {error ? <Notice kind="warning">{error}</Notice> : <Loading label="事務所の灯りをつけています" />}
        </div>
      )}
    </div>
  );
}
export function Office({
  engine,
  time,
  connected = true,
  onStart,
  onStats,
  controls,
  focusId,
  production,
}: {
  engine: OfficeEngine;
  time: OfficeTime;
  connected?: boolean;
  onStart: () => void;
  onStats: (stats: OfficeStats) => void;
  controls?: ReactNode;
  focusId?: { id: string };
  production?: {
    secretary: string;
    status: string;
    wallet: WalletView;
    work?: WorkView;
    canStart: boolean;
    release?: () => void;
    busy: boolean;
    message?: string;
  };
}) {
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot),
    [note, setNote] = useState<{ name: string; text: string }>(),
    [workOpen, setWorkOpen] = useState(false);
  const onNote = useCallback(
    (id: string, text: string) => setNote({ name: engine.getActor(id)?.name ?? "つくり手", text }),
    [engine],
  );
  const work = production ? production.work : state.work;
  const artifact = work?.parts[0] ?? (production ? undefined : state.preview?.artifact);
  const wallet = production?.wallet ?? state.wallet;
  return (
    <Screen
      theme="ceo"
      className="office-screen"
      header={
        <div className="office-heading">
          <div>
            <p className="ui-eyebrow">OUR LITTLE STUDIO</p>
            <h1>小さな制作室</h1>
          </div>
          {wallet && <Balance {...wallet} />}
        </div>
      }
      footer={
        <div className="office-footer">
          <p className="office-secretary">
            <span>
              {production?.secretary ??
                (state.lastLine ? (engine.getActor(state.lastLine.agentId)?.name ?? "つくり手") : "制作室")}{" "}
              {(production || state.lastLine) && <span className="ui-ai-label">AIのつくり手</span>}
            </span>
            <span role={production ? "status" : undefined}>
              {production?.status ?? state.lastLine?.text ?? "つくり手を押すと、隣へ歩きます。"}
            </span>
          </p>
          <div className="office-actions">
            <Button variant="primary" onClick={onStart} disabled={production ? !production.canStart : false}>
              次の仕事をはじめる ↗
            </Button>
            {artifact && <Button onClick={() => setWorkOpen(true)}>{work ? "できた作品" : "作りかけ"}を見る</Button>}
          </div>
        </div>
      }
    >
      <OfficeCanvas engine={engine} time={time} onStats={onStats} onNote={onNote} focusId={focusId} />
      <div className="office-bands">
        {!connected && <Notice>接続を待っています。事務所はこのまま見られます。</Notice>}
        {state.notice && <Notice>{state.notice}</Notice>}
      </div>
      {controls}
      <BottomSheet
        open={Boolean(note)}
        title={`${note?.name ?? "つくり手"}の途中経過`}
        onClose={() => setNote(undefined)}
      >
        <p>{note?.text}</p>
        <p className="office-muted">AIのつくり手から届いた一行</p>
      </BottomSheet>
      <BottomSheet open={workOpen} title={work?.title ?? "届いている作りかけ"} onClose={() => setWorkOpen(false)}>
        {work
          ? work.parts.map((part) => <OfficeArtifact key={part.id} artifact={part} />)
          : artifact && <OfficeArtifact artifact={artifact} />}
        {work && !production && <p className="office-muted">この作品は試しの部屋にだけ保存されています。</p>}
        {production?.message && <Notice kind="warning">{production.message}</Notice>}
        {production?.release && (
          <Button variant="primary" disabled={production.busy || !connected} onClick={production.release}>
            ゲームセンターに発表
          </Button>
        )}
        {production && work?.state === "released" && <p role="status">ゲームセンターに発表しました。</p>}
      </BottomSheet>
    </Screen>
  );
}
