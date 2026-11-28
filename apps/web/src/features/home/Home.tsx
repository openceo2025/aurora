import { useEffect, useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "react-router";
import { LookId, PersonalityId, VoiceId, type Command, type FrontId, type HomeId } from "@aurora/contracts";
import { launchCast, launchPortrait, type LaunchCharacter } from "../../lab/launch-cast.ts";
import { createHttpTransport, createWorldStore, prepareCommand } from "../../net/index.ts";
import { BottomSheet, Button, Loading, Screen } from "../../ui/index.ts";
import "./home.css";

const fronts = [
  { id: "oshi", title: "支える", description: "つくり手と話し、作品ができるまでを見守る。" },
  { id: "ceo", title: "率いる", description: "秘書と相談し、事務所の仕事を決める。" },
] as const;
type Selection = { front: FrontId; homeId?: HomeId };
const transport = createHttpTransport();

export default function Home() {
  const navigate = useNavigate();
  const [store] = useState(() => createWorldStore(transport));
  const { view, connection } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [selection, setSelection] = useState<Selection>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retryRequest, setRetryRequest] = useState<ReturnType<typeof prepareCommand>>();
  useEffect(() => {
    store.start();
    return store.stop;
  }, [store]);

  const active = view?.homes.find(({ id }) => id === view.activeHomeId);
  const lead = active?.agents.find(({ id }) => id === active.leadAgentId);
  const theme = selection?.front ?? active?.front ?? "oshi";

  async function send(request: ReturnType<typeof prepareCommand>) {
    setBusy(true);
    setMessage("");
    setRetryRequest(undefined);
    try {
      const result = await request.send();
      if (result.ok) {
        setSelection(undefined);
        if (selection?.front === "oshi") void navigate("/home/story");
      } else setMessage(result.message);
    } catch {
      setRetryRequest(request);
      setMessage("接続できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  function run(command: Command) {
    void send(prepareCommand(transport, command));
  }

  function openFront(front: FrontId) {
    const home = view?.homes.find((home) => home.front === front);
    if (home) run({ type: "home.activate", homeId: home.id });
    else setSelection({ front });
  }

  function choose(character: LaunchCharacter) {
    if (!selection) return;
    if (selection.homeId) {
      run({ type: "home.change_secretary", homeId: selection.homeId, lookId: character.id });
      return;
    }
    const office = selection.front === "ceo";
    run({
      type: "home.create",
      front: selection.front,
      build: {
        name: character.label,
        look: { kind: "catalogue", id: LookId.parse(character.id) },
        personality: {
          kind: "catalogue",
          id: PersonalityId.parse(office ? "orderly" : character.id === "h14" ? "curious" : "gentle"),
        },
        voiceId: VoiceId.parse("unrecorded"),
      },
    });
  }

  const notice = message && (
    <div role="alert">
      <p>{message}</p>
      {retryRequest && (
        <Button disabled={busy} onClick={() => void send(retryRequest)}>
          もう一度試す
        </Button>
      )}
    </div>
  );

  return (
    <Screen theme={theme} className="launch-home">
      <div className="launch-home-content">
        <header>
          <h1>拠点を選ぶ</h1>
          <Link to="/">入口へ戻る</Link>
        </header>
        {!view ? (
          connection === "reconnecting" ? (
            <p role="status">接続を待っています。ログインの状態は入口で確認できます。</p>
          ) : (
            <Loading label="拠点を読み込んでいます" />
          )
        ) : !view.profile.accepted ? (
          <p>入口でログインと利用条件の確認を済ませてください。</p>
        ) : (
          <>
            <div className="launch-home-fronts">
              {fronts.map(({ id, title, description }) => {
                const home = view.homes.find((home) => home.front === id);
                return (
                  <article key={id} data-current={active?.front === id}>
                    <h2>{title}</h2>
                    <p>{description}</p>
                    <Button disabled={busy || active?.front === id} onClick={() => openFront(id)}>
                      {active?.front === id
                        ? "利用中"
                        : home
                          ? id === "oshi"
                            ? "部屋を開く"
                            : "事務所を開く"
                          : id === "oshi"
                            ? "部屋を作る"
                            : "事務所を作る"}
                    </Button>
                  </article>
                );
              })}
            </div>
            {lead && (
              <div className="launch-home-lead">
                <p>
                  {active?.front === "ceo" ? "秘書" : "つくり手"} <strong>{lead.name}</strong>
                </p>
                {active?.front === "ceo" && (
                  <Button disabled={busy} onClick={() => setSelection({ front: "ceo", homeId: active.id })}>
                    秘書を交代
                  </Button>
                )}
              </div>
            )}
            {connection === "reconnecting" && <p role="status">接続を待っています。</p>}
            {!selection && notice}
            {active?.front === "oshi" && <Link to="/home/story">会いにいく</Link>}
            {active?.front === "ceo" && <Link to="/home/office">事務所に入る</Link>}
            <Link to={active?.front === "ceo" ? "/lab/office" : "/lab/stage"}>試しの部屋</Link>
          </>
        )}
      </div>
      <BottomSheet
        open={Boolean(selection)}
        title={selection?.homeId ? "秘書を交代" : selection?.front === "ceo" ? "秘書を選ぶ" : "つくり手を選ぶ"}
        onClose={() => {
          if (!busy) {
            setMessage("");
            setSelection(undefined);
          }
        }}
      >
        <div className="launch-home-cast">
          {launchCast.map((character) => (
            <div key={character.id}>
              <img
                src={launchPortrait(character)}
                alt=""
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
              <Button
                disabled={busy || (Boolean(selection?.homeId) && lead?.look.id === character.id)}
                onClick={() => choose(character)}
              >
                {character.label}を選ぶ
              </Button>
            </div>
          ))}
        </div>
        {selection && notice}
      </BottomSheet>
    </Screen>
  );
}
