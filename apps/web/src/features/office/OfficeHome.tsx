import { RecipeId, type AgentView, type Command, type HomeView, type WalletView } from "@aurora/contracts";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Link } from "react-router";
import { Office } from "../../diorama/Office.tsx";
import { defaultOffice } from "../../diorama/data.ts";
import { OfficeEngine } from "../../diorama/engine.ts";
import { findLaunchCharacter, launchPortrait } from "../../lab/launch-cast.ts";
import { createHttpTransport, createWorldStore, prepareCommand } from "../../net/index.ts";
import { BottomSheet, Button, Loading, Notice, Screen } from "../../ui/index.ts";
import "./office-home.css";

const quizId = RecipeId.parse("quiz");
const transport = createHttpTransport();
const desk =
  defaultOffice.stations.find(({ kind, x, y }) => kind === "desk" && x === 6 && y === 13) ?? defaultOffice.avatar;
const noStats = () => undefined;

export default function OfficeHome() {
  const [store] = useState(() => createWorldStore(transport));
  const { view, connection } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);

  const home = view?.profile.accepted
    ? view.homes.find(({ id, front }) => id === view.activeHomeId && front === "ceo")
    : undefined;
  const lead = home?.agents.find(({ id }) => id === home.leadAgentId);
  if (!home || !lead || !view)
    return (
      <Screen theme="ceo">
        <div className="office-home-back">
          {view ? (
            <Notice>拠点から「率いる」の事務所を開いてください。</Notice>
          ) : (
            <Loading label="事務所を準備しています" />
          )}
          <Link to="/home">拠点へ戻る</Link>
        </div>
      </Screen>
    );
  return (
    <OfficeRoom
      key={home.id + lead.id}
      home={home}
      lead={lead}
      wallet={view.wallet}
      connected={connection === "live"}
      store={store}
    />
  );
}

function OfficeRoom({
  home,
  lead,
  wallet,
  connected,
  store,
}: {
  home: HomeView;
  lead: AgentView;
  wallet: WalletView;
  connected: boolean;
  store: ReturnType<typeof createWorldStore>;
}) {
  const [requestOpen, setRequestOpen] = useState(false);
  const [brief, setBrief] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedAfter, setStartedAfter] = useState<string | null>();
  const [retry, setRetry] = useState<{ command: ReturnType<typeof prepareCommand>; type: Command["type"] }>();
  const [engine] = useState(
    () =>
      new OfficeEngine(defaultOffice, [
        {
          id: lead.id,
          name: lead.name,
          art: lead.look.id === "g12" ? "agent_01" : "agent_00",
          tile: desk,
          activity: "idle",
        },
      ]),
  );
  useEffect(() => {
    let seq = engine.getSnapshot().seq;
    return store.onEvent((packet) => {
      // 利用者全体の通し番号から、この事務所に届く出来事だけを描画する。
      if (packet.homeId === home.id) engine.accept({ ...packet, seq: ++seq }, performance.now());
    });
  }, [engine, home.id, store]);

  const project = home.projects.findLast(({ recipeId }) => recipeId === quizId);
  const character = findLaunchCharacter(lead.look.id);
  const currentProjectId = project?.id ?? null;
  const running = project?.state === "running" || project?.state === "waiting_answer";
  const waitingForStart = startedAfter !== undefined && startedAfter === currentProjectId;
  const retryingStart = retry?.type === "project.start";
  const price = home.recipePrices?.[quizId]?.standard;
  const enabled = home.recipes.includes(quizId) && price !== undefined;
  const enough = price !== undefined && wallet.milliEnergy >= price;
  const latestWork = home.works.find(({ recipeId }) => recipeId === quizId);
  const work =
    latestWork?.state === "blocked"
      ? { ...latestWork, parts: [] }
      : latestWork && {
          ...latestWork,
          parts: latestWork.parts.map((part) =>
            part.kind === "html" ? { ...part, url: `/media/${part.id}/page` } : part,
          ),
        };
  const currentStep = project?.steps.find(({ state }) => state === "running");
  let status = "作りたい診断を教えてください。仕上げは私にお任せを。";
  if (!enabled) status = "この事務所では、まだ診断を作れません。";
  else if (running || waitingForStart) status = currentStep?.label ?? "診断の制作を進めています。";
  else if (project?.state === "failed") status = "仕上げられませんでした。別の題で、もう一度頼めます。";
  else if (work?.state === "blocked") status = "確認を通らなかったため、公開できません。別の題で作れます。";
  else if (work?.state === "released")
    status = work.review
      ? "評が届きました。ゲームセンターで読み、次の仕事の参考にしましょう。"
      : "発表した診断はゲームセンターで遊べます。";
  else if (work) status = "できあがりました。まずは遊んでみてください。";
  else if (!enough) status = "診断を作るエネルギーが足りません。";

  async function send(command: Command) {
    if (!connected || busy) return;
    const prepared = retry?.type === command.type ? retry.command : prepareCommand(transport, command);
    setBusy(true);
    setMessage("");
    try {
      const result = await prepared.send();
      setRetry(undefined);
      if (!result.ok) {
        setMessage(result.message ?? "操作を受け付けられませんでした。");
      } else if (command.type === "project.start") {
        setStartedAfter(currentProjectId);
        setRequestOpen(false);
        setBrief("");
      }
    } catch {
      setRetry({ command: prepared, type: command.type });
      setMessage("接続を確かめて、同じ操作をもう一度押してください。");
    } finally {
      setBusy(false);
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || (!retryingStart && (running || waitingForStart || !enough || !brief.trim()))) return;
    void send({
      type: "project.start",
      homeId: home.id,
      recipeId: quizId,
      quality: "standard",
      brief: brief.trim(),
      expectedMilliEnergy: price,
    });
  }

  return (
    <Office
      engine={engine}
      time="morning"
      onStats={noStats}
      connected={connected}
      onStart={() => setRequestOpen(true)}
      production={{
        secretary: lead.name,
        portrait: character && launchPortrait(character),
        status,
        wallet,
        work,
        busy,
        producing: running || waitingForStart || (busy && requestOpen),
        arcadeUrl: work?.state === "released" ? `/home/town/ceo?at=arcade&work=${work.id}` : "/home/town/ceo?at=arcade",
        canStart: enabled && connected && !busy && (retryingStart || (enough && !running && !waitingForStart)),
        release: work?.state === "private" ? () => void send({ type: "work.release", workId: work.id }) : undefined,
        message: requestOpen ? undefined : message,
      }}
      controls={
        <>
          <div className="office-home-navigation">
            <Link to="/home/town/ceo">街へ出る</Link>
            <Link to="/home">拠点へ戻る</Link>
          </div>
          <BottomSheet
            open={requestOpen}
            title="秘書に診断を頼む"
            onClose={() => {
              if (!busy) setRequestOpen(false);
            }}
          >
            <form className="office-home-brief" onSubmit={start}>
              <label htmlFor="quiz-brief">どんな診断にしますか？</label>
              <textarea
                id="quiz-brief"
                value={brief}
                maxLength={500}
                rows={3}
                disabled={busy || retryingStart}
                onChange={(event) => setBrief(event.target.value)}
                placeholder="例：友だちに送れる、休日の過ごし方診断"
              />
              <span>使うエネルギー {price === undefined ? "—" : `${price / 1000}E`}</span>
              {message && <Notice kind="warning">{message}</Notice>}
              <Button
                type="submit"
                variant="primary"
                disabled={
                  !connected || busy || (!retryingStart && (!brief.trim() || !enough || running || waitingForStart))
                }
              >
                {busy ? "依頼を送っています" : "この仕事を任せる"}
              </Button>
            </form>
          </BottomSheet>
        </>
      }
    />
  );
}
