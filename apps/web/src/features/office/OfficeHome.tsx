import {
  AgentId,
  type RecipeId,
  type AgentView,
  type Command,
  type HomeView,
  type WalletView,
} from "@aurora/contracts";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Link } from "react-router";
import { Office } from "../../diorama/Office.tsx";
import { defaultOffice } from "../../diorama/data.ts";
import { OfficeEngine } from "../../diorama/engine.ts";
import { findLaunchCharacter, launchPortrait } from "../../lab/launch-cast.ts";
import { createHttpTransport, createWorldStore, prepareCommand } from "../../net/index.ts";
import { BottomSheet, Button, Loading, Notice, Screen } from "../../ui/index.ts";
import { HomeScene, useHomeScene } from "../home/HomeScene.tsx";
import { officeJobs, OfficeJobs } from "./OfficeJobs.tsx";
import "./office-home.css";

const transport = createHttpTransport();
const desk =
  defaultOffice.stations.find(({ kind, x, y }) => kind === "desk" && x === 6 && y === 13) ?? defaultOffice.avatar;
const staffDesks = defaultOffice.stations.filter(({ kind, x, y }) => kind === "desk" && y === 13 && x !== 6);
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
      key={[home.id, lead.id, ...home.agents.filter(({ role }) => role === "staff").map(({ id }) => id)].join("/")}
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
  const [selectedId, setSelectedId] = useState<RecipeId>();
  const [assignedId, setAssignedId] = useState<AgentId>();
  const [consultOpen, setConsultOpen] = useState(false);
  const visit = useHomeScene(home.id);
  const [brief, setBrief] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedAfter, setStartedAfter] = useState<string | null>();
  const [retry, setRetry] = useState<{ command: ReturnType<typeof prepareCommand>; type: Command["type"] }>();
  const staff = home.agents.filter(({ role }) => role === "staff");
  const [engine] = useState(
    () =>
      new OfficeEngine(defaultOffice, [
        {
          id: lead.id,
          name: lead.name,
          role: "secretary",
          art: lead.look.id === "g12" ? "agent_01" : "agent_00",
          tile: desk,
          activity: "idle",
        },
        ...staff.map((agent, index) => ({
          id: agent.id,
          name: agent.name,
          role: "staff" as const,
          art: `agent_${agent.look.id.slice(-2)}`,
          tile: staffDesks[index] ?? defaultOffice.avatar,
          activity: "idle" as const,
        })),
      ]),
  );
  useEffect(() => {
    let seq = engine.getSnapshot().seq;
    return store.onEvent((packet) => {
      // 利用者全体の通し番号から、この事務所に届く出来事だけを描画する。
      if (packet.homeId === home.id) engine.accept({ ...packet, seq: ++seq }, performance.now());
    });
  }, [engine, home.id, store]);

  const project = home.projects.findLast(({ recipeId }) => officeJobs.some(({ id }) => id === recipeId));
  const character = findLaunchCharacter(lead.look.id);
  const currentProjectId = project?.id ?? null;
  const running = project?.state === "running" || project?.state === "waiting_answer";
  const waitingForStart = startedAfter !== undefined && startedAfter === currentProjectId;
  const scene = running || waitingForStart || requestOpen || consultOpen ? undefined : visit.scene;
  const retryingStart = retry?.type === "project.start";
  const choices = officeJobs.flatMap((job) => {
    const price = home.recipePrices?.[job.id]?.standard;
    if (!home.recipes.includes(job.id) || price === undefined) return [];
    return [{ ...job, price, disabled: retryingStart ? selectedId !== job.id : wallet.milliEnergy < price }];
  });
  const selected = choices.find(({ id }) => id === selectedId);
  const price = selected?.price;
  const enough = price !== undefined && wallet.milliEnergy >= price;
  const latestWork = home.works.find(({ recipeId }) => officeJobs.some(({ id }) => id === recipeId));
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
  let status = "この事務所で、まず何をしましょうか。";
  if (running || waitingForStart) status = currentStep?.label ?? "作品の制作を進めています。";
  else if (project?.state === "failed") status = "仕上げられませんでした。別の題で、もう一度頼めます。";
  else if (work?.state === "blocked") status = "確認を通らなかったため、公開できません。別の題で作れます。";
  else if (work?.state === "released") {
    if (work.humans.likes) status = `街の利用者から、拍手が${work.humans.likes}件届きました。`;
    else if (work.review) status = "評が届きました。ゲームセンターで読み、次の仕事の参考にしましょう。";
    else status = "発表した作品はゲームセンターで遊べます。";
  } else if (work) status = "できあがりました。まずは遊んでみてください。";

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
    if (!selected || (!retryingStart && (running || waitingForStart || !enough || !brief.trim()))) return;
    void send({
      type: "project.start",
      homeId: home.id,
      recipeId: selected.id,
      agentIds: assignedId ? [assignedId] : undefined,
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
      onStart={() => {
        if (!visit.loading && !scene) setConsultOpen(true);
      }}
      production={{
        secretary: lead.name,
        portrait: character && launchPortrait(character),
        status,
        wallet,
        work,
        busy,
        producing: running || waitingForStart || (busy && requestOpen),
        workKind:
          busy && requestOpen
            ? selected?.name
            : waitingForStart
              ? selected?.name
              : officeJobs.find(({ id }) => id === (running ? project?.recipeId : work?.recipeId))?.name,
        arcadeUrl: work?.state === "released" ? `/home/town/ceo?at=arcade&work=${work.id}` : "/home/town/ceo?at=arcade",
        startLabel: "秘書と仕事を相談する",
        canStart: connected && !busy && !running && !waitingForStart && !visit.loading && !scene,
        release: work?.state === "private" ? () => void send({ type: "work.release", workId: work.id }) : undefined,
        message: requestOpen ? undefined : message,
      }}
      controls={
        <>
          <div className="office-home-navigation">
            <Link to="/home/town/ceo">街へ出る</Link>
            <Link to="/home">拠点へ戻る</Link>
          </div>
          {scene && character && (
            <HomeScene
              key={scene.id}
              scene={scene}
              agent={{ id: lead.id, name: lead.name, lookId: character.id }}
              endLabel={scene.id !== "debut" && work?.state !== "private" ? "仕事の相談へ" : "事務所へ"}
              onFinish={async (completed) => {
                await visit.finish(scene);
                if (completed && scene.id !== "debut" && work?.state !== "private") setConsultOpen(true);
              }}
            />
          )}
          <BottomSheet open={consultOpen} title="事務所の仕事" onClose={() => setConsultOpen(false)}>
            <div className="office-home-brief">
              <p>何を作りましょうか。先に街で作品を見ても大丈夫です。</p>
              {!choices.length && <Notice>いまは作品づくりの準備中です。</Notice>}
              {choices.length > 0 && choices.every(({ disabled }) => disabled) && (
                <Notice>作品を作るエネルギーが足りません。</Notice>
              )}
              <OfficeJobs
                choices={choices}
                onSelect={(id) => {
                  if (id !== selectedId) setBrief("");
                  setSelectedId(id);
                  if (!retryingStart) setAssignedId(staff[0]?.id);
                  setConsultOpen(false);
                  setRequestOpen(true);
                }}
              />
              <Link className="ui-button ui-button-secondary" to="/home/town/ceo">
                街を見て考える
              </Link>
            </div>
          </BottomSheet>
          <BottomSheet
            open={requestOpen && Boolean(selected)}
            title={`秘書に${selected?.name ?? "仕事"}を頼む`}
            onClose={() => {
              if (!busy) setRequestOpen(false);
            }}
          >
            <form className="office-home-brief" onSubmit={start}>
              <label htmlFor="office-brief">どんな{selected?.name}にしますか？</label>
              <textarea
                id="office-brief"
                value={brief}
                maxLength={500}
                rows={3}
                disabled={busy || retryingStart}
                onChange={(event) => setBrief(event.target.value)}
                placeholder={selected?.brief}
              />
              <span>使うエネルギー {price === undefined ? "—" : `${price / 1000}E`}</span>
              {staff.length > 0 && (
                <label className="office-home-assignment">
                  担当
                  <select
                    value={assignedId ?? lead.id}
                    disabled={busy || retryingStart}
                    onChange={(event) => setAssignedId(AgentId.parse(event.target.value))}
                  >
                    {[lead, ...staff].map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
