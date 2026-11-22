import { Emotion, LineId, QuestionId, RecipeId, SpriteId, type Command, type HomeView } from "@aurora/contracts";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Link } from "react-router";
import { findLaunchCharacter, loadLaunchActor } from "../../lab/launch-cast.ts";
import { createHttpTransport, createWorldStore, prepareCommand } from "../../net/index.ts";
import type { StageActor } from "../../stage/assets.ts";
import type { StageReaction, StageState } from "../../stage/director.ts";
import { roomArt } from "../../stage/placeholder-art.ts";
import { Stage } from "../../stage/Stage.tsx";
import { BottomSheet, Button, Loading, Notice, Screen } from "../../ui/index.ts";
import { HomeScene, useHomeScene } from "../home/HomeScene.tsx";
import { mergeStoryReactions, readStoryReactions } from "./reactions.ts";
import { morningStoryReport } from "./morning.ts";
import { Shelf } from "./Shelf.tsx";
import "./story.css";

const transport = createHttpTransport();
const storyId = RecipeId.parse("story");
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
      serverTime={view.serverTime}
      reactions={reactions}
      wallet={view.wallet}
    />
  );
}

function StoryRoom({
  home,
  character,
  connected,
  serverTime,
  reactions,
  wallet,
}: {
  home: HomeView;
  character: NonNullable<ReturnType<typeof findLaunchCharacter>>;
  connected: boolean;
  serverTime: string;
  reactions: readonly StageReaction[];
  wallet: NonNullable<StageState["wallet"]>;
}) {
  const [art, setArt] = useState<StageActor | false>();
  const [history, setHistory] = useState<{ workId: string; entries: readonly StageReaction[] }>();
  const [readReport, setReadReport] = useState<string>();
  const [met, setMet] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState<ReturnType<typeof prepareCommand>>();
  const visit = useHomeScene(home.id);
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

  const project = home.projects.findLast(({ recipeId }) => recipeId === storyId);
  const work = project
    ? home.works.find(({ id }) => id === project.workId)
    : home.works.find(({ recipeId }) => recipeId === storyId);
  const releasedWorkId = work?.state === "released" ? work.id : undefined;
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
  const price = home.recipePrices?.[storyId]?.standard;
  const ready = home.recipes.includes(storyId) && price !== undefined;
  const report = work?.id !== readReport ? morningStoryReport(work, serverTime) : undefined;
  const scene = briefOpen || shelfOpen || producing ? undefined : visit.scene;
  const firstQuestion = (met || visit.introduced) && !producing && !work && !project;
  const line =
    scene && sceneLine
      ? {
          type: "agent.line" as const,
          agentId: home.leadAgentId,
          lineId: LineId.parse(`10000000-0000-4000-8000-${String(sceneLine.index + 100).padStart(12, "0")}`),
          text: "",
          emotion: sceneLine.emotion,
          intensity: 2 as const,
          spriteId: SpriteId.parse(`${sceneLine.emotion}_2`),
        }
      : report || firstQuestion
        ? {
            type: "agent.line" as const,
            agentId: home.leadAgentId,
            lineId: LineId.parse(report && work ? work.id : "10000000-0000-4000-8000-000000000038"),
            text: report ?? "最近、心に残っている言葉や景色はありますか？ そこから、小さな物語を作りたいです。",
            emotion: Emotion.parse("neutral"),
            intensity: 1 as const,
            spriteId: SpriteId.parse("neutral_2"),
          }
        : undefined;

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
  function start(event: FormEvent) {
    event.preventDefault();
    if (!brief.trim() || price === undefined || producing || work?.state === "private") return;
    run({
      type: "project.start",
      homeId: home.id,
      recipeId: storyId,
      brief: brief.trim(),
      quality: "standard",
      expectedMilliEnergy: price,
    });
  }
  function advance() {
    if (visit.loading || scene) return;
    if (report && work) {
      setReadReport(work.id);
      return;
    }
    if (!ready || busy || producing || work) return;
    if (!met && !visit.introduced && !project) setMet(true);
    else setBriefOpen(true);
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
    history: line ? [line] : [],
    pendingCount: 0,
    upcoming: [],
    question: home.questions.find(({ projectId }) => projectId === project?.id),
    step: producing
      ? { label: step ? step.label : "制作を準備しています", status: "running", ratio: step ? step.ratio : undefined }
      : undefined,
    work,
    released: work?.state === "released",
    reactions: reactions.filter(({ workId }) => workId === work?.id),
    wallet,
    diagnostics: [],
    notice: !ready
      ? { level: "info", text: "いまは物語を作れません。" }
      : work?.state === "blocked"
        ? { level: "warning", text: "公開の検査に通らなかったため、この作品は拠点でだけ読めます。" }
        : project?.state === "failed"
          ? { level: "warning", text: "物語を仕上げられませんでした。もう一度、言葉を選べます。" }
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
        onNext={advance}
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
        paused={briefOpen || shelfOpen || Boolean(scene) || visit.loading}
        label="支える"
        onContinue={
          ready && connected && !busy
            ? () => {
                setBrief("");
                setBriefOpen(true);
              }
            : undefined
        }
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
            <Link to="/home">拠点へ戻る</Link>
            <Link to={releasedWorkId ? `/home/town/oshi?work=${releasedWorkId}` : "/home/town/oshi"}>街へ出る</Link>
            {ready && <Button onClick={() => setShelfOpen(true)}>作品棚</Button>}
          </nav>
        }
      >
        {scene && lead && (
          <HomeScene
            key={scene.id}
            scene={scene}
            agent={{ id: lead.id, name: lead.name, lookId: character.id }}
            endLabel={scene.id === "intro" && ready && !work ? "一緒に作る" : "アトリエへ"}
            onLine={setSceneLine}
            onFinish={async (completed) => {
              await visit.finish(scene.id);
              if (completed && scene.id === "intro" && ready && !work) setBriefOpen(true);
            }}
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
        <BottomSheet
          open={briefOpen}
          title="物語に入れる言葉"
          onClose={() => {
            if (!busy) setBriefOpen(false);
          }}
        >
          <form className="story-brief" onSubmit={start}>
            <label>
              心に残った言葉や景色
              <input
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
                maxLength={500}
                disabled={busy}
                placeholder="雨上がりの窓辺"
              />
            </label>
            {price !== undefined && <p>必要なエネルギー {(price / 1000).toLocaleString("ja-JP")}E</p>}
            {error}
            <Button type="submit" variant="primary" disabled={busy || price === undefined || !brief.trim()}>
              この言葉で作る
            </Button>
          </form>
        </BottomSheet>
      </Stage>
    </div>
  );
}
