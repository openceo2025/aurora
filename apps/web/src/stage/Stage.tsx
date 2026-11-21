import { useEffect, useState, useSyncExternalStore } from "react";
import { Balance, BottomSheet, Button, DialogueWindow, Notice, Screen } from "../ui/index.ts";
import { motionMilliseconds } from "../ui/tokens/motion.ts";
import { ArtifactPreview } from "./ArtifactPreview.tsx";
import { chooseResolution, SpriteLoader, spriteSource, type StageActor, type SpriteReader } from "./assets.ts";
import type { StageReaction, StageState } from "./director.ts";
import { useBlink, usePresentedSprite, useTypewriter } from "./hooks.ts";
import { VoicePlayer } from "./voice.ts";
import "./stage.css";

const noop = () => {};
const reactionText = (reaction: StageReaction) =>
  reaction.text ??
  (reaction.kind === "buy"
    ? "作品が購入されました"
    : reaction.kind === "like"
      ? "拍手が届きました"
      : "作品を見にきました");
const watchViewport = (listener: () => void) => {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
};
const viewport = () => `${window.innerHeight}/${window.devicePixelRatio}`;
export interface StageProps {
  state: StageState;
  actors: readonly StageActor[];
  background: string;
  onNext: () => void;
  onAnswer: (questionId: string, optionId: string) => void;
  onDiagnostic?: (code: string, detail: string) => void;
  speed?: number;
  connected?: boolean;
  initialMuted?: boolean;
  imageLoader?: SpriteReader;
  voicePlayer?: VoicePlayer;
  onPublish?: () => void;
  onContinue?: () => void;
  reactionHistory?: readonly StageReaction[];
  label?: string;
  paused?: boolean;
  preloadVoices?: readonly string[];
}

export function Stage(props: StageProps) {
  const actor = props.actors.find((actor) => actor.id === props.state.actorId);
  const record = props.onDiagnostic ?? noop;
  useEffect(() => {
    if (!actor) record("unknown_actor", props.state.actorId);
  }, [actor, props.state.actorId, record]);
  if (!actor)
    return (
      <Screen>
        <Notice kind="warning">この人の絵を表示できませんでした。部屋の読み込みを待っています。</Notice>
      </Screen>
    );
  return <StageContent {...props} actor={actor} />;
}

function StageContent({
  state,
  actor,
  actors,
  background,
  onNext,
  onAnswer,
  onDiagnostic = noop,
  speed = 1,
  connected = true,
  initialMuted = false,
  imageLoader,
  voicePlayer,
  onPublish,
  onContinue,
  reactionHistory,
  label,
  paused = false,
  preloadVoices,
}: StageProps & { actor: StageActor }) {
  const [loader] = useState(() => imageLoader ?? new SpriteLoader());
  const [normalDuration] = useState(() => motionMilliseconds("normal") || 240);
  const [voice] = useState(() => voicePlayer ?? new VoicePlayer());
  const voiceStatus = useSyncExternalStore(voice.subscribe, voice.getSnapshot, voice.getSnapshot);
  const [auto, setAuto] = useState(false),
    [volume, setVolume] = useState(0.65),
    [muted, setMuted] = useState(initialMuted);
  const [layer, setLayer] = useState<"history" | "settings" | "work" | null>(null);
  const [optimistic, setOptimistic] = useState<{ question: string; option: string }>();
  const size = useSyncExternalStore(watchViewport, viewport, () => "640/1")
    .split("/")
    .map(Number);
  const resolution = chooseResolution(size[0] ?? 640, size[1] ?? 1);
  const shown = usePresentedSprite(actor, state.line, resolution, loader, onDiagnostic);
  const pace = Number.isFinite(speed) ? Math.max(0.25, Math.min(100, speed)) : 1;
  const typing = useTypewriter(shown.line, pace);
  const blink = useBlink(shown.actor, shown.id, shown.line?.lineId ?? state.question?.id ?? "rest", loader, resolution);
  const transitionPending = state.line?.lineId !== shown.line?.lineId;
  const selected =
    state.selectedOption ?? (optimistic?.question === state.question?.id ? optimistic?.option : undefined);
  const activity = state.activities[state.actorId];
  const work = state.work;
  const [room, setRoom] = useState<{ url: string; previous?: string }>({ url: background });
  useEffect(() => {
    let active = true;
    void loader
      .load(background)
      .then((url) => {
        if (active) setRoom((previous) => (previous.url === url ? previous : { url, previous: previous.url }));
      })
      .catch(() => {
        if (active) onDiagnostic("background_load_failed", "背景を引き続き表示します。");
      });
    return () => {
      active = false;
    };
  }, [background, loader, onDiagnostic]);
  useEffect(() => {
    voice.setOptions(volume, muted);
  }, [voice, volume, muted]);
  useEffect(() => {
    if (preloadVoices) voice.preload(preloadVoices);
  }, [voice, preloadVoices]);
  useEffect(() => {
    voice.start(shown.line?.voice?.url);
    return () => voice.stop();
  }, [voice, shown.line?.lineId, shown.line?.voice?.url]);
  useEffect(() => () => voice.dispose(), [voice]);
  useEffect(() => {
    const next = state.upcoming.flatMap((line) => {
      const owner = actors.find((actor) => actor.id === line.agentId);
      return owner ? [spriteSource(owner, line.spriteId, resolution).url] : [];
    });
    loader.preload(next);
    voice.preload([state.line, ...state.upcoming].flatMap((line) => (line?.voice ? [line.voice.url] : [])));
  }, [state.upcoming, state.line, actors, loader, resolution, voice]);
  const advance = () => {
    if (transitionPending || state.question) return;
    if (!typing.complete) typing.reveal();
    else {
      voice.stop();
      onNext();
    }
  };
  useEffect(() => {
    if (
      !auto ||
      paused ||
      !shown.line ||
      !typing.complete ||
      transitionPending ||
      state.question ||
      layer ||
      (!muted && shown.line.voice && voiceStatus !== "ended" && voiceStatus !== "blocked")
    )
      return;
    const timer = window.setTimeout(
      () => {
        voice.stop();
        onNext();
      },
      (normalDuration * 4) / pace,
    );
    return () => window.clearTimeout(timer);
  }, [
    auto,
    paused,
    shown.line,
    typing.complete,
    transitionPending,
    state.question,
    muted,
    voiceStatus,
    layer,
    onNext,
    voice,
    pace,
    normalDuration,
  ]);
  const answer = (option: string) => {
    if (!state.question || selected) return;
    setOptimistic({ question: state.question.id, option });
    voice.stop();
    onAnswer(state.question.id, option);
  };
  return (
    <Screen
      theme="oshi"
      accent={shown.actor.look.themeColor}
      className={`adv-stage ${state.reactions.length ? "adv-stage-reactions" : ""}`}
      header={
        <div className="adv-header">
          <div>
            <h1>{actor.name}のアトリエ</h1>
            <p>
              {label ? (
                <>
                  AI <span aria-hidden="true">·</span> {label}
                </>
              ) : (
                "AIのつくり手"
              )}
            </p>
          </div>
          <div className="adv-header-tools">
            <Button variant="round" aria-label="これまでの台詞" onClick={() => setLayer("history")}>
              ☷
            </Button>
            <Button
              variant="round"
              aria-label={auto ? "自動送りをオフ" : "自動送りをオン"}
              aria-pressed={auto}
              onClick={() => setAuto((value) => !value)}
            >
              {auto ? "Ⅱ" : "▷"}
            </Button>
            <Button variant="round" aria-label="声の設定" onClick={() => setLayer("settings")}>
              ♫
            </Button>
          </div>
        </div>
      }
      footer={
        <div className="adv-footer">
          {state.question ? (
            <div className="adv-question">
              <DialogueWindow name={actor.name} text={state.question.prompt} />
              <div className="adv-options" aria-label="好みを選ぶ">
                {state.question.options.map((option) => (
                  <Button
                    key={option.id}
                    variant={option.id === state.question?.recommended ? "primary" : "secondary"}
                    disabled={!!selected}
                    aria-pressed={selected === option.id}
                    onClick={() => answer(option.id)}
                  >
                    {option.label}
                    {option.id === state.question?.recommended && <span className="adv-recommend">おすすめ</span>}
                  </Button>
                ))}
                <Button disabled={!!selected} aria-pressed={selected === "auto"} onClick={() => answer("auto")}>
                  おまかせ
                </Button>
              </div>
              {selected && (
                <p className="adv-choice-status" role="status">
                  選びました。返事を待っています。
                </p>
              )}
            </div>
          ) : shown.line ? (
            <>
              <div
                onClick={advance}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    advance();
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label="台詞を進める"
                className="adv-line-click"
                data-line-id={shown.line.lineId}
                data-complete={typing.complete}
                data-voice-status={voiceStatus}
              >
                <DialogueWindow
                  name={shown.actor.name}
                  text={
                    <>
                      <span aria-hidden="true">
                        {typing.text}
                        <span className="adv-text-cursor" aria-hidden="true">
                          {typing.complete ? "" : "▏"}
                        </span>
                      </span>
                      <span className="ui-sr-only">{shown.line.text}</span>
                    </>
                  }
                />
              </div>
              <div className="adv-next-row">
                <span>
                  {voiceStatus === "blocked" && shown.line.voice ? (
                    <Button onClick={voice.resume}>声を聞く</Button>
                  ) : typing.complete ? (
                    ""
                  ) : (
                    "押すと、全文が出ます"
                  )}
                </span>
                <Button variant="primary" onClick={advance} disabled={transitionPending}>
                  {typing.complete ? "次へ" : "全文を出す"}
                  <span aria-hidden="true">↗</span>
                </Button>
              </div>
            </>
          ) : !work && !activity && !state.step ? (
            <>
              <div className="adv-welcome">
                <DialogueWindow name={actor.name} text="今日の一つを、ここから。" />
              </div>
              <div className="adv-next-row">
                <span>好きな言葉から、はじめよう</span>
                <Button variant="primary" disabled={transitionPending} onClick={onNext}>
                  会いにいく ↗
                </Button>
              </div>
            </>
          ) : (
            <div className="adv-rest">
              <p>{activity?.note ?? state.step?.label ?? "ここから、小さな作品が生まれます。"}</p>
              {work ? (
                <div className="adv-rest-actions">
                  <Button onClick={() => setLayer("work")}>作品を開く</Button>
                  {state.released && onContinue && (
                    <Button variant="primary" onClick={onContinue}>
                      次の物語をつくる
                    </Button>
                  )}
                  {!state.released && onPublish && (
                    <Button variant="primary" onClick={onPublish}>
                      発表する ↗
                    </Button>
                  )}
                </div>
              ) : (
                !state.step && (
                  <Button variant="primary" onClick={onNext}>
                    会いにいく ↗
                  </Button>
                )
              )}
              {state.released && state.wallet && <Balance {...state.wallet} />}
            </div>
          )}
        </div>
      }
    >
      {room.previous && (
        <div
          className="adv-room adv-room-previous"
          key={`old:${room.previous}`}
          style={{ backgroundImage: `url("${room.previous}")` }}
        />
      )}
      <div className="adv-room adv-room-current" key={room.url} style={{ backgroundImage: `url("${room.url}")` }} />
      <div className="adv-character-position">
        <div className="adv-character-breathe">
          <div
            className={
              selected
                ? "adv-character-react"
                : shown.line
                  ? `adv-character-speak-${shown.serial % 2}`
                  : "adv-character-idle"
            }
          >
            {shown.previous && (
              <img
                key={`previous:${shown.url}`}
                className="adv-character-image adv-character-previous"
                src={shown.previous}
                alt=""
                aria-hidden="true"
              />
            )}
            {shown.url && (
              <img
                key={shown.url}
                className="adv-character-image adv-character-current"
                data-sprite-id={shown.id}
                data-actor-id={shown.actor.id}
                src={shown.url}
                alt={`${shown.actor.name}の立ち絵`}
              />
            )}
            {blink.url && (
              <img
                className="adv-character-image adv-blink"
                src={blink.url}
                alt=""
                aria-hidden="true"
                style={{ opacity: blink.closed ? 1 : 0 }}
              />
            )}
            {shown.failed && (
              <div className="adv-art-unavailable" role="img" aria-label="立ち絵を読み込めませんでした">
                絵を読み込めませんでした
              </div>
            )}
          </div>
        </div>
      </div>
      {!connected && (
        <div className="adv-notice">
          <Notice kind="warning">接続を待っています</Notice>
        </div>
      )}
      {connected && state.notice && (
        <div className="adv-notice">
          <Notice kind={state.notice.level === "warning" ? "warning" : "info"}>{state.notice.text}</Notice>
        </div>
      )}
      {state.preview && !work && (
        <article className="adv-wip">
          <span className="ui-eyebrow">制作中</span>
          <strong>{state.step?.label ?? "いま届いたもの"}</strong>
          <div className="adv-wip-content" aria-hidden="true" inert>
            <ArtifactPreview artifact={state.preview} />
          </div>
          <Button onClick={() => setLayer("work")} aria-label="作りかけの作品を見る">
            見守る ↗
          </Button>
          {state.step?.ratio !== undefined && <progress value={state.step.ratio} max={1} aria-label="実際の進み具合" />}
        </article>
      )}
      {state.reactions.length > 0 && (
        <div className="adv-reactions" aria-live="polite">
          {state.reactions.slice(-2).map((reaction, index) => (
            <article className="adv-reaction" key={`${reaction.name}/${index}`}>
              <p>
                {reaction.from === "resident" ? "AI住民" : "人"} <span>{reaction.name}</span>
              </p>
              <p>{reactionText(reaction)}</p>
            </article>
          ))}
        </div>
      )}
      <BottomSheet open={layer === "history"} title="これまでの台詞" onClose={() => setLayer(null)}>
        {state.history.length ? (
          <ol className="adv-history">
            {state.history.map((line) => (
              <li key={line.lineId}>
                <strong>{actors.find((actor) => actor.id === line.agentId)?.name ?? "つくり手"}</strong>
                <p>{line.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p>まだ記録はありません。</p>
        )}
      </BottomSheet>
      <BottomSheet open={layer === "settings"} title="声の設定" onClose={() => setLayer(null)}>
        <label className="adv-setting">
          声を消す
          <input type="checkbox" checked={muted} onChange={(event) => setMuted(event.target.checked)} />
        </label>
        <label className="adv-setting">
          声の音量
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
          />
        </label>
        <p>次の台詞へ進むと、前の声は止まります。</p>
      </BottomSheet>
      {layer === "work" && (
        <div className="adv-work-layer">
          <BottomSheet open title={work?.title ?? "作品ができるまで"} onClose={() => setLayer(null)}>
            {work ? (
              <>
                {work.parts.map((part) => (
                  <ArtifactPreview key={part.id} artifact={part} />
                ))}
                {reactionHistory && work.state === "released" && (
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
                {(reactionHistory ?? state.reactions).length > 0 && (
                  <section aria-label="届いた声">
                    <h3>届いた声</h3>
                    {(reactionHistory ?? state.reactions).map((reaction, index) => (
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
            ) : state.preview ? (
              <ArtifactPreview artifact={state.preview} />
            ) : (
              <Notice>まだ作品は届いていません。</Notice>
            )}
          </BottomSheet>
        </div>
      )}
    </Screen>
  );
}
