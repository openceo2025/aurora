import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { BottomSheet, Button, Notice } from "../../ui/index.ts";
import { Office } from "../../diorama/Office.tsx";
import type { OfficeStats, OfficeTime } from "../../diorama/renderer.ts";
import { OfficeDemo } from "./scenario.ts";
import { launchCast, launchPortrait, readSecretary, saveSecretary, type LaunchCharacter } from "../launch-cast.ts";
import "./lab.css";
export default function Lab() {
  const [secretary, setSecretary] = useState(() => {
    try {
      return readSecretary(window.localStorage);
    } catch {
      return undefined;
    }
  });
  const [secretaryOpen, setSecretaryOpen] = useState(!secretary);
  const [talk, setTalk] = useState("");
  const [session] = useState(
    () =>
      new OfficeDemo(
        (id) => setTalk(id),
        () => undefined,
      ),
  );
  useEffect(() => {
    if (secretary) session.appointSecretary(secretary.agentId);
  }, [secretary, session]);
  function chooseSecretary(character: LaunchCharacter) {
    setSecretary(character);
    setSecretaryOpen(false);
    try {
      saveSecretary(window.localStorage, character);
    } catch {
      // 保存できない環境でも、開いている事務所の任命は使える。
    }
  }
  const talkingSecretary = secretary?.agentId === talk ? secretary : undefined;
  const state = useSyncExternalStore(session.engine.subscribe, session.engine.getSnapshot);
  const [panel, setPanel] = useState(false),
    [time, setTime] = useState<OfficeTime>("morning"),
    [connected, setConnected] = useState(true),
    [focus, setFocus] = useState<{ id: string }>();
  const [stats, setStats] = useState<OfficeStats>();
  const onStats = useCallback((value: OfficeStats) => setStats(value), []);
  useEffect(() => {
    session.activate();
    return () => session.pause();
  }, [session]);
  const active = panel ? session.engine.actors.filter((actor) => actor.active) : [];
  const closeThen = (action: () => void) => {
    setPanel(false);
    window.setTimeout(action, 0);
  };
  return (
    <Office
      engine={session.engine}
      time={time}
      connected={connected}
      onStart={() => (secretary ? session.start() : setSecretaryOpen(true))}
      onStats={onStats}
      focusId={focus}
      controls={
        <>
          <div className="office-lab-toolbar">
            <span className="office-lab-label">試しの部屋 · AI {state.activeCount}人</span>
            <output
              aria-label="描画の毎秒コマ数"
              data-fps={stats?.fps.toFixed(2)}
              data-moving={stats?.moving}
              data-zoom={stats?.zoom.toFixed(3)}
            >
              {stats ? `${stats.fps.toFixed(1)} fps` : "計測中"}
            </output>
            <Button aria-label={secretary ? "秘書を交代" : "秘書を選ぶ"} onClick={() => setSecretaryOpen(true)}>
              {secretary ? `秘書 ${secretary.label}` : "秘書を選ぶ"}
            </Button>
            <Button onClick={() => setPanel(true)} aria-label="箱庭の試し方を開く">
              試し方
            </Button>
          </div>
          <BottomSheet
            open={secretaryOpen}
            title={secretary ? "秘書を交代" : "秘書を選ぶ"}
            onClose={() => setSecretaryOpen(false)}
          >
            <div className="office-secretary-options">
              {launchCast.map((character) => (
                <div key={character.id}>
                  <img
                    src={launchPortrait(character)}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                  <Button disabled={secretary?.id === character.id} onClick={() => chooseSecretary(character)}>
                    {secretary?.id === character.id ? `${character.label}（現在の秘書）` : `${character.label}を選ぶ`}
                  </Button>
                </div>
              ))}
            </div>
          </BottomSheet>
          <BottomSheet open={panel} title="箱庭の試し方" onClose={() => setPanel(false)}>
            <Notice>ここは偽の制作処理です。外部のAI・課金・公開にはつながりません。</Notice>
            <p>
              床を押すと分身が歩きます。人物を押すと隣まで歩き、2回押すと寄ります。指で見回し、2本指で寄り引きできます。
            </p>
            <label>
              時間帯
              <select aria-label="時間帯" value={time} onChange={(e) => setTime(e.target.value as OfficeTime)}>
                <option value="morning">朝</option>
                <option value="day">昼</option>
                <option value="evening">夕方</option>
                <option value="night">夜</option>
              </select>
            </label>
            <div className="office-lab-buttons">
              <Button disabled={state.activeCount === 20} onClick={() => closeThen(() => session.addPeople())}>
                20人で試す
              </Button>
              <Button onClick={() => closeThen(() => session.walkingTrial())}>20人の歩行を試す</Button>
              <Button onClick={() => closeThen(() => session.fail())}>失敗の場面</Button>
              <Button
                onClick={() => {
                  setConnected((value) => !value);
                  setPanel(false);
                }}
              >
                {connected ? "接続が切れた場面" : "接続を戻す"}
              </Button>
              <Button
                onClick={() => {
                  setFocus({ id: "user" });
                  setPanel(false);
                }}
              >
                分身に寄る
              </Button>
            </div>
            <p>音の接続口：{session.soundCount}回（この部屋では音源を接続していません）</p>
            <p>
              描画：{stats?.renderer ?? "準備中"} · 最長のコマ間隔 {stats?.worstFrameMs.toFixed(1) ?? "—"}ms
            </p>
            <h2>
              つくり手 <span className="ui-ai-label">全員AI</span>
            </h2>
            <div className="office-roster">
              {active.map((actor) => (
                <div key={actor.id}>
                  <strong>{actor.name}</strong>
                  <Button
                    onClick={() => {
                      setFocus({ id: actor.id });
                      setPanel(false);
                    }}
                  >
                    見に行く
                  </Button>
                  <Button
                    onClick={() => {
                      session.engine.talkTo(actor.id, performance.now());
                      setPanel(false);
                    }}
                  >
                    話しかける
                  </Button>
                  {actor.note && <p>{actor.note}</p>}
                </div>
              ))}
            </div>
            <Link to="/lab">試しの部屋へ戻る</Link>
          </BottomSheet>
          <BottomSheet
            open={Boolean(talk)}
            title={`${session.engine.getActor(talk)?.name ?? "つくり手"}の隣に着きました`}
            onClose={() => setTalk("")}
          >
            {talkingSecretary ? (
              <div className="office-secretary-talk">
                <img
                  key={talkingSecretary.id}
                  src={launchPortrait(talkingSecretary)}
                  alt={talkingSecretary.label}
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
                <p>次の仕事の準備ができています。</p>
              </div>
            ) : (
              <p>この人に話しかけました。</p>
            )}
          </BottomSheet>
        </>
      }
    />
  );
}
