import {
  creativeGenres,
  Emotion,
  genreForRecipe,
  LineId,
  QuestionId,
  RecipeId,
  SpriteId,
  type Command,
  type HomeView,
} from "@aurora/contracts";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { findLaunchCharacter, loadLaunchActor } from "../../lab/launch-cast.ts";
import { createHttpTransport, createWorldStore, prepareCommand } from "../../net/index.ts";
import type { StageActor } from "../../stage/assets.ts";
import type { StageReaction, StageState } from "../../stage/director.ts";
import { roomArt } from "../../stage/placeholder-art.ts";
import { Stage } from "../../stage/Stage.tsx";
import { Button, Loading, Notice, Screen } from "../../ui/index.ts";
import { HomeScene, useHomeScene } from "../home/HomeScene.tsx";
import { mergeStoryReactions, readStoryReactions } from "./reactions.ts";
import { Shelf } from "./Shelf.tsx";
import { AtelierConversation, type AtelierDraft } from "./AtelierConversation.tsx";
import { persistAtelierDraft, readAtelierDraft } from "./atelier-draft.ts";
import "./story.css";

const transport = createHttpTransport();
const isAtelier = (recipeId: string) => recipeId === "story" || Boolean(genreForRecipe(recipeId));
const background = roomArt("morning");

export default function Story() {
  const [store] = useState(() => createWorldStore(transport));
  const { view, connection } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [reactions, setReactions] = useState<readonly StageReaction[]>([]);
  useEffect(() => {
    const unsubscribe = store.onEvent(({ event }) => {
      if (event.type === "market.reaction") setReactions((previous) => [...previous.slice(-49), event]);
    });
    store.start();
    return () => {
      unsubscribe();
      store.stop();
    };
  }, [store]);

  if (!view)
    return (
      <Screen>
        <div className="story-loading">
          <Loading label={connection === "reconnecting" ? "接続を待っています" : "部屋を準備しています"} />
          <Link to="/home">拠点へ戻る</Link>
        </div>
      </Screen>
    );
  const home = view.profile.accepted
    ? view.homes.find((entry) => entry.id === view.activeHomeId && entry.front === "oshi")
    : undefined;
  const lead = home?.agents.find((agent) => agent.id === home.leadAgentId);
  const character = lead && findLaunchCharacter(lead.look.id);
  if (!home || !character)
    return (
      <Screen>
        <div className="story-loading">
          <Notice>拠点から「支える」の部屋を開いてください。</Notice>
          <Link to="/home">拠点へ戻る</Link>
        </div>
      </Screen>
    );
  return (
    <StoryRoom
      key={home.id}
      home={home}
      character={character}
      connected={connection === "live"}
      reactions={reactions}
      wallet={view.wallet}
    />
  );
}

function StoryRoom({
  home,
  character,
  connected,
  reactions,
  wallet,
}: {
  home: HomeView;
  character: NonNullable<ReturnType<typeof findLaunchCharacter>>;
  connected: boolean;
  reactions: readonly StageReaction[];
  wallet: NonNullable<StageState["wallet"]>;
}) {
  const [art, setArt] = useState<StageActor | false>();
  const [history, setHistory] = useState<{ workId: string; entries: readonly StageReaction[] }>();
  const [shelfOpen, setShelfOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const draftKey = "aurora-atelier:" + home.id;
  const [draft, setDraft] = useState(() => readAtelierDraft(draftKey));
  const [introIndex, setIntroIndex] = useState(() =>
    Math.max(0, Math.min(2, Number(readAtelierDraft(draftKey + ":intro").material) || 0)),
  );
  function updateDraft(value: AtelierDraft) {
    setDraft(value);
    persistAtelierDraft(draftKey, value);
  }
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState<ReturnType<typeof prepareCommand>>();
  const [sceneLine, setSceneLine] = useState<{ index: number; emotion: Emotion }>();
  const lead = home.agents.find((agent) => agent.id === home.leadAgentId);
  const actor = art && { ...art, id: home.leadAgentId, name: lead?.name ?? character.label };
  useEffect(() => {
    const controller = new AbortController();
    void loadLaunchActor(character, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) setArt(loaded);
      },
      () => {
        if (!controller.signal.aborted) setArt(false);
      },
    );
    return () => controller.abort();
  }, [character]);

  const project = home.projects.findLast(({ recipeId }) => isAtelier(recipeId));
  const work = project
    ? home.works.find(({ id }) => id === project.workId)
    : home.works.find(({ recipeId }) => isAtelier(recipeId));
  const releasedWorkId = work?.state === "released" ? work.id : undefined;
  const visit = useHomeScene(home.id, releasedWorkId);
  useEffect(() => {
    if (!releasedWorkId || !connected) return;
    const controller = new AbortController();
    void readStoryReactions(releasedWorkId, controller.signal).then(
      (entries) => {
        if (!controller.signal.aborted) setHistory({ workId: releasedWorkId, entries });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [releasedWorkId, connected]);
  const producing = project?.state === "running" || project?.state === "waiting_answer";
  const step = producing && project.steps.findLast(({ state }) => state === "running");
  const recipeId = draft.genre ? RecipeId.parse(creativeGenres[draft.genre].recipe) : undefined;
  const price = recipeId ? home.recipePrices?.[recipeId]?.standard : undefined;
  const ready = recipeId !== undefined && home.recipes.includes(recipeId) && price !== undefined;
  const scene = briefOpen || shelfOpen || producing ? undefined : visit.scene;
  const intro = scene?.id === "intro" ? scene : undefined;
  const milestone = scene?.id === "intro" ? undefined : scene;
  const dialogue = intro?.lines[Math.min(introIndex, intro.lines.length - 1)];
  const idle = !visit.loading && !scene && !producing && !work;
  const cue =
    dialogue ??
    (milestone && sceneLine ? { text: "", emotion: sceneLine.emotion } : undefined) ??
    (idle
      ? {
          text: character.id === "h14" ? "今日は何を一緒に作りましょうか。" : "ねえ、今日はどんなものを作ってみたい？",
          emotion: Emotion.parse("thinking"),
        }
      : undefined);
  const line = cue
    ? {
        type: "agent.line" as const,
        agentId: home.leadAgentId,
        lineId: LineId.parse(
          "10000000-0000-4000-8000-" +
            String(dialogue ? introIndex + 1 : (sceneLine?.index ?? 0) + 100).padStart(12, "0"),
        ),
        text: cue.text,
        emotion: cue.emotion,
        intensity: 2 as const,
        spriteId: SpriteId.parse(cue.emotion + "_2"),
      }
    : undefined;
  const historyLines =
    intro && line
      ? intro.lines.slice(0, introIndex + 1).map((entry, index) => ({
          ...line,
          ...entry,
          lineId: LineId.parse("10000000-0000-4000-8000-" + String(index + 1).padStart(12, "0")),
        }))
      : line
        ? [line]
        : [];

  async function send(request: ReturnType<typeof prepareCommand>) {
    setBusy(true);
    setRetry(undefined);
    setMessage("");
    try {
      const result = await request.send();
      if (result.ok) setBriefOpen(false);
      else setMessage(result.message);
      return result.ok;
    } catch {
      setRetry(request);
      setMessage("接続できませんでした。");
      return false;
    } finally {
      setBusy(false);
    }
  }
  function run(command: Command) {
    if (!busy) void send(prepareCommand(transport, command));
  }
  function start(material: string) {
    if (!recipeId || price === undefined || !ready || busy || producing || work?.state === "private") return;
    void send(
      prepareCommand(transport, {
        type: "project.start",
        homeId: home.id,
        recipeId,
        brief: material,
        quality: "standard",
        expectedMilliEnergy: price,
      }),
    ).then((ok) => {
      if (ok) updateDraft({ material: "" });
    });
  }
  async function advance() {
    if (busy || visit.loading || producing || milestone || shelfOpen || briefOpen) return;
    if (intro) {
      if (introIndex < intro.lines.length - 1) {
        const next = introIndex + 1;
        setIntroIndex(next);
        persistAtelierDraft(draftKey + ":intro", { material: String(next) });
        return;
      }
      setBusy(true);
      setMessage("");
      try {
        await visit.finish(intro);
      } catch {
        setMessage("接続を確かめて、もう一度押してください。");
        return;
      } finally {
        setBusy(false);
      }
    }
    setBriefOpen(true);
  }
  async function publishExternal() {
    if (!work || busy) return "作品を確かめています。";
    setBusy(true);
    try {
      const result = await prepareCommand(transport, { type: "work.publish_external", workId: work.id }).send();
      return result.ok ? undefined : result.message;
    } catch {
      return "接続を確かめて、もう一度押してください。";
    } finally {
      setBusy(false);
    }
  }

  if (!actor)
    return (
      <Screen>
        <div className="story-loading">
          {art === false ? (
            <Notice>立ち絵を読み込めませんでした。</Notice>
          ) : (
            <Loading label="立ち絵を読み込んでいます" />
          )}
          <Link to="/home">拠点へ戻る</Link>
        </div>
      </Screen>
    );

  const state: StageState = {
    seq: 0,
    actorId: actor.id,
    line,
    activities: {},
    history: historyLines,
    pendingCount: 0,
    upcoming: [],
    question: home.questions.find(({ projectId }) => projectId === project?.id),
    step: producing
      ? { label: step ? step.label : "制作を準備しています", status: "running", ratio: step ? step.ratio : undefined }
      : undefined,
    preview: producing ? project.steps.findLast(({ preview }) => preview?.kind === "json")?.preview : undefined,
    work,
    released: work?.state === "released",
    reactions: reactions.filter(({ workId }) => workId === work?.id),
    wallet,
    diagnostics: [],
    notice:
      work?.state === "blocked"
        ? {
            level: "warning",
            text:
              work.viewer === "page"
                ? "公開の検査に通らなかったため、このページは表示できません。"
                : "公開の検査に通らなかったため、この作品は拠点でだけ読めます。",
          }
        : project?.state === "failed"
          ? { level: "warning", text: "作品を仕上げられませんでした。相談からもう一度試せます。" }
          : undefined,
  };
  const error = message && (
    <div role="alert">
      {message}
      {retry && (
        <Button disabled={busy} onClick={() => void send(retry)}>
          もう一度試す
        </Button>
      )}
    </div>
  );
  return (
    <div className="story-room">
      <Stage
        state={state}
        actors={[actor]}
        reactionHistory={
          releasedWorkId
            ? mergeStoryReactions(history?.workId === releasedWorkId ? history.entries : [], state.reactions)
            : undefined
        }
        background={background}
        onNext={() => void advance()}
        advanceLabel={intro ? (introIndex === intro.lines.length - 1 ? "何を作ろうか" : "次へ") : "相談をひらく"}
        onPublishExternal={
          home.canPublishExternal && work && genreForRecipe(work.recipeId) ? publishExternal : undefined
        }
        onAnswer={(questionId, optionId) =>
          busy
            ? Promise.resolve(false)
            : send(
                prepareCommand(transport, {
                  type: "question.answer",
                  questionId: QuestionId.parse(questionId),
                  optionId: optionId === "auto" ? "omakase" : optionId,
                }),
              )
        }
        initialMuted
        connected={connected}
        paused={briefOpen || shelfOpen || Boolean(milestone) || visit.loading || busy}
        onContinue={connected && !busy ? () => setBriefOpen(true) : undefined}
        onWithdraw={
          connected && !busy && work?.state === "released"
            ? () => run({ type: "work.withdraw", workId: work.id })
            : undefined
        }
        onPublish={
          !busy && work?.state === "private" ? () => run({ type: "work.release", workId: work.id }) : undefined
        }
        navigation={
          <nav className="story-return" aria-label="部屋の移動">
            <Link to="/home" aria-label="拠点へ戻る">
              拠点
            </Link>
            <Link
              aria-label="街へ出る"
              to={
                releasedWorkId && work?.venue
                  ? "/home/town/oshi?at=" + work.venue + "&work=" + releasedWorkId
                  : "/home/town/oshi"
              }
            >
              街
            </Link>
            <Button onClick={() => setShelfOpen(true)}>作品棚</Button>
          </nav>
        }
      >
        {milestone && lead && (
          <HomeScene
            key={milestone.id}
            scene={milestone}
            agent={{ id: lead.id, name: lead.name, lookId: character.id }}
            endLabel="アトリエへ"
            onLine={setSceneLine}
            onFinish={async () => visit.finish(milestone)}
          />
        )}
        {shelfOpen && (
          <Shelf
            homeId={home.id}
            liveWorks={home.works}
            liveReactions={reactions}
            onClose={() => setShelfOpen(false)}
          />
        )}
        {!briefOpen && error && <div className="adv-notice">{error}</div>}
        {briefOpen && (
          <AtelierConversation
            name={actor.name}
            lookId={character.id}
            draft={draft}
            onDraft={updateDraft}
            onClose={() => {
              if (!busy) setBriefOpen(false);
            }}
            onStart={start}
            allowance={price}
            enabled={ready}
            busy={busy}
            connected={connected}
            feedback={error}
          />
        )}
      </Stage>
    </div>
  );
}
