import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { BottomSheet, Button } from "../../ui/index.ts";
import { Stage } from "../../stage/Stage.tsx";
import { demoActors, roomArt, type TimeOfDay } from "../../stage/placeholder-art.ts";
import { DemoSession, defaultWord, demoVoiceUrls, type DemoScene } from "./scenario.ts";
import { loadSpriteManifest } from "../../stage/manifest.ts";
import type { StageActor } from "../../stage/assets.ts";
import { launchCast, loadLaunchActor } from "../launch-cast.ts";
import "./lab.css";

export default function Lab() {
  const [actors, setActors] = useState<readonly StageActor[]>(demoActors);
  useEffect(() => {
    const controller = new AbortController();
    for (const character of launchCast) {
      void loadLaunchActor(character, controller.signal).then(
        (actor) => {
          if (!controller.signal.aborted) {
            setActors((current) => {
              const found = current.some((entry) => entry.id === actor.id);
              return found ? current.map((entry) => (entry.id === actor.id ? actor : entry)) : [...current, actor];
            });
          }
        },
        () => undefined,
      );
    }
    return () => controller.abort();
  }, []);
  const [manifestUrl, setManifestUrl] = useState(""),
    [artStatus, setArtStatus] = useState("");
  const [artPending, setArtPending] = useState(false);
  const [actorIndex, setActorIndex] = useState(1),
    [word, setWord] = useState(defaultWord),
    [scene, setScene] = useState<DemoScene>("meet");
  const [speed, setSpeed] = useState(1),
    [time, setTime] = useState<TimeOfDay>("morning"),
    [connected, setConnected] = useState(true);
  const [modal, setModal] = useState<"controls" | "gallery" | null>(null);
  const [session, setSession] = useState(() => ({ id: 0, source: new DemoSession(demoActors[1]!.id) }));
  const source = session.source;
  const state = useSyncExternalStore(
    source.director.subscribe,
    source.director.getSnapshot,
    source.director.getSnapshot,
  );
  const background = useMemo(() => roomArt(time), [time]);
  useEffect(() => {
    if (!modal) source.activate();
    else source.pause();
    return () => source.pause();
  }, [source, modal]);
  const restart = () => {
    source.pause();
    const next = new DemoSession(actors[actorIndex]!.id, word, scene, speed);
    setSession((previous) => ({ id: previous.id + 1, source: next }));
    setModal(null);
  };
  const galleryActor = actors[actorIndex]!;
  const replaceArt = async () => {
    if (artPending) return;
    const id = galleryActor.id;
    setArtPending(true);
    setArtStatus("絵の一覧を読み込んでいます…");
    try {
      const manifest = await loadSpriteManifest(manifestUrl);
      setActors((current) => current.map((actor) => (actor.id === id ? { ...actor, manifest } : actor)));
      setArtStatus("絵の一覧を読み込みました。この人の場面で、差し替えた絵を使います。");
    } catch {
      setArtStatus("絵の一覧を読み込めませんでした。場所と、ふつうの絵の番号を確かめてください。");
    } finally {
      setArtPending(false);
    }
  };
  return (
    <div className="adv-lab-shell">
      <Stage
        key={session.id}
        state={state}
        actors={actors}
        background={background}
        onNext={source.advance}
        onAnswer={source.answer}
        onPublish={source.publish}
        onDiagnostic={source.director.record}
        speed={speed}
        connected={connected}
        label="試しの部屋"
        paused={!!modal}
        preloadVoices={demoVoiceUrls}
      />
      <div className="ui-screen adv-lab-overlay" data-theme="oshi">
        <h2 className="ui-sr-only">ADVの舞台の試しの部屋</h2>
        <Button className="adv-lab-toggle" onClick={() => setModal("controls")}>
          場面を試す ☷
        </Button>
        <BottomSheet open={modal === "controls"} title="舞台を試す" onClose={() => setModal(null)}>
          <div className="adv-lab-form">
            <label>
              始める場面
              <select
                value={scene}
                onChange={(event) => {
                  const found = ["meet", "choice", "working", "complete", "released"].find(
                    (value) => value === event.target.value,
                  );
                  if (
                    found === "meet" ||
                    found === "choice" ||
                    found === "working" ||
                    found === "complete" ||
                    found === "released"
                  )
                    setScene(found);
                }}
              >
                <option value="meet">出会い</option>
                <option value="choice">好みの選択</option>
                <option value="working">作品づくり</option>
                <option value="complete">完成</option>
                <option value="released">発表</option>
              </select>
            </label>
            <label>
              見本の人物
              <select value={actorIndex} onChange={(event) => setActorIndex(Number(event.target.value))}>
                {actors.map((actor, index) => (
                  <option key={actor.id} value={index}>
                    {actor.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="adv-lab-word">
              作品に入れる言葉
              <input value={word} maxLength={60} onChange={(event) => setWord(event.target.value)} />
            </label>
            <label>
              速さ
              <select
                value={speed}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setSpeed(next);
                  source.setSpeed(next);
                }}
              >
                <option value={1}>いつもの速さ</option>
                <option value={3}>3倍</option>
                <option value={20}>20倍</option>
              </select>
            </label>
            <label>
              部屋の時間
              <select
                value={time}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "morning" || value === "day" || value === "evening" || value === "night")
                    setTime(value);
                }}
              >
                <option value="morning">朝</option>
                <option value="day">昼</option>
                <option value="evening">夕方</option>
                <option value="night">夜</option>
              </select>
            </label>
            <label className="adv-lab-check">
              <input type="checkbox" checked={!connected} onChange={(event) => setConnected(!event.target.checked)} />
              通信が切れた状態を試す
            </label>
          </div>
          <Button variant="primary" onClick={restart}>
            この場面から始める
          </Button>
          <Button onClick={() => setModal("gallery")}>表情を一覧する</Button>
          <label className="adv-lab-asset">
            差し替える絵の一覧の場所
            <input
              disabled={artPending}
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="/assets/looks/demo_sumika/manifest.json"
            />
          </label>
          <Button disabled={!manifestUrl || artPending} onClick={() => void replaceArt()}>
            この人の絵を読み込む
          </Button>
          {artStatus && (
            <p role="status" className="adv-lab-status">
              {artStatus}
            </p>
          )}
          <Button
            disabled={source.phase !== "working"}
            onClick={() => {
              source.fail();
              setModal(null);
            }}
          >
            作り直す場面を流す
          </Button>
          <p className="adv-lab-status">
            出会いから完成・発表までを、偽の出来事で試せます。実際の生成や公開はしません。見本の声はWindowsで作った動作確認用です。
          </p>
          <Link to="/lab">試しの部屋へ戻る</Link>
        </BottomSheet>
        <BottomSheet open={modal === "gallery"} title={`${galleryActor.name}の表情`} onClose={() => setModal(null)}>
          <div className="adv-lab-gallery">
            {Object.keys(galleryActor.manifest.sprites).map((id) => (
              <figure key={id}>
                <img
                  loading="lazy"
                  src={galleryActor.manifest.sprites[id]?.["1024"]}
                  alt={`${galleryActor.name} ${id}`}
                />
                <figcaption>{id}</figcaption>
              </figure>
            ))}
          </div>
        </BottomSheet>
      </div>
    </div>
  );
}
