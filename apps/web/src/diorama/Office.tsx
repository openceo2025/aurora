import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { WalletView, WorkId, WorkView } from "@aurora/contracts";
import { Link } from "react-router";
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
  showNames,
}: {
  engine: OfficeEngine;
  time: OfficeTime;
  onStats: (stats: OfficeStats) => void;
  onNote: (id: string, text: string) => void;
  focusId?: { id: string };
  showNames?: boolean;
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
      showNames,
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
  }, [engine, onNote, onStats, showNames]);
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
        aria-label={
          showNames
            ? "あなたの分身とAIのつくり手がいる事務所。床を押すと分身が移動します。"
            : "AIのつくり手が働く事務所。床で分身を移動し、人物を押すと話しかけます。"
        }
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
    portrait?: string;
    status: string;
    wallet: WalletView;
    work?: WorkView;
    works?: readonly WorkView[];
    workKind?: string;
    startLabel?: string;
    canStart: boolean;
    producing: boolean;
    arcadeUrl: string;
    release?: (workId: WorkId) => void;
    busy: boolean;
    message?: string;
  };
}) {
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot),
    [note, setNote] = useState<{ name: string; text: string }>(),
    [workOpen, setWorkOpen] = useState(false);
  const [openedWorkId, setOpenedWorkId] = useState<WorkId>();
  const onNote = useCallback(
    (id: string, text: string) => setNote({ name: engine.getActor(id)?.name ?? "つくり手", text }),
    [engine],
  );
  const work = production ? production.work : state.work;
  const artifact = work?.parts[0] ?? (production ? undefined : state.preview?.artifact);
  const wallet = production?.wallet ?? state.wallet;
  const released = work?.state === "released";
  const readyToPlay = work?.state === "private" && Boolean(artifact);
  const openWork = openedWorkId && production?.works ? production.works.find(({ id }) => id === openedWorkId) : work;
  const openReleased = openWork?.state === "released";
  const arcadeLink = production && (
    <Link className="ui-button ui-button-primary" to={production.arcadeUrl}>
      ゲームセンターへ
    </Link>
  );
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
          <div className="office-speaker">
            {production?.portrait && (
              <span className="office-speaker-portrait">
                <img src={production.portrait} alt="" />
              </span>
            )}
            <p className="office-secretary">
              <span>
                {production?.secretary ??
                  (state.lastLine ? (engine.getActor(state.lastLine.agentId)?.name ?? "つくり手") : "制作室")}{" "}
                {(production || state.lastLine) && (
                  <span className="ui-ai-label">{production ? "AI秘書" : "AIのつくり手"}</span>
                )}
              </span>
              <span role={production ? "status" : undefined}>
                {production?.status ?? state.lastLine?.text ?? "つくり手を押すと、隣へ歩きます。"}
              </span>
            </p>
          </div>
          <div className="office-actions">
            {production ? (
              production.producing && !readyToPlay ? (
                <Button variant="primary" disabled={!production.canStart} onClick={onStart}>
                  {production.canStart
                    ? (production.startLabel ?? "次の仕事を頼む")
                    : `${production.workKind ?? "診断"}を制作中…`}
                </Button>
              ) : readyToPlay ? (
                <>
                  <Button
                    variant="primary"
                    onClick={() => {
                      setOpenedWorkId(work.id);
                      setWorkOpen(true);
                    }}
                  >
                    完成した{production.workKind ?? "診断"}で遊ぶ
                  </Button>
                  {production.producing && production.canStart && (
                    <Button onClick={onStart}>{production.startLabel ?? "次の仕事を頼む"}</Button>
                  )}
                </>
              ) : released ? (
                <>
                  {arcadeLink}
                  <Button onClick={onStart} disabled={!production.canStart}>
                    {production.startLabel ?? "別の診断を頼む"}
                  </Button>
                </>
              ) : (
                <Button variant="primary" onClick={onStart} disabled={!production.canStart}>
                  {production.startLabel ?? "秘書に診断を頼む"}
                </Button>
              )
            ) : (
              <>
                <Button variant="primary" onClick={onStart}>
                  次の仕事をはじめる ↗
                </Button>
                {artifact && (
                  <Button onClick={() => setWorkOpen(true)}>{work ? "できた作品" : "作りかけ"}を見る</Button>
                )}
              </>
            )}
          </div>
        </div>
      }
    >
      <OfficeCanvas
        engine={engine}
        time={time}
        onStats={onStats}
        onNote={onNote}
        focusId={focusId}
        showNames={Boolean(production)}
      />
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
      <BottomSheet open={workOpen} title={openWork?.title ?? "届いている作りかけ"} onClose={() => setWorkOpen(false)}>
        {production && openReleased && (
          <div className="office-release" role="status">
            <strong>発表しました</strong>
            <span>ゲームセンターの一覧から、ほかの利用者も遊べます。</span>
            <Link
              className="ui-button ui-button-primary"
              to={production.works ? `/home/town/ceo?at=arcade&work=${openWork.id}` : production.arcadeUrl}
            >
              ゲームセンターへ
            </Link>
          </div>
        )}
        {openWork
          ? openWork.parts.map((part) => <OfficeArtifact key={part.id} artifact={part} />)
          : !production && artifact && <OfficeArtifact artifact={artifact} />}
        {openWork && !production && <p className="office-muted">この作品は試しの部屋にだけ保存されています。</p>}
        {production?.message && <Notice kind="warning">{production.message}</Notice>}
        {production?.release && openWork?.state === "private" && openWork.parts.length > 0 && (
          <div className="office-actions">
            <Button
              variant="primary"
              disabled={production.busy || !connected}
              onClick={() => production.release?.(openWork.id)}
            >
              ゲームセンターに発表
            </Button>
            <Button
              disabled={!production.canStart}
              onClick={() => {
                setWorkOpen(false);
                onStart();
              }}
            >
              {production.startLabel ?? "別の診断を頼む"}
            </Button>
          </div>
        )}
      </BottomSheet>
    </Screen>
  );
}
