import { AgentId, Emotion, ProjectView } from "@aurora/contracts";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AtelierConversation, type AtelierDraft } from "../../features/story/AtelierConversation.tsx";
import "../../features/story/story.css";
import { HomeScene } from "../../features/home/HomeScene.tsx";
import { officeJobs, OfficeJobs } from "../../features/office/OfficeJobs.tsx";
import { OfficeQueue } from "../../features/office/OfficeQueue.tsx";
import { ApplauseButton } from "../../features/town/ApplauseButton.tsx";
import { ExhibitOrder } from "../../features/town/ExhibitOrder.tsx";
import { HireChoices, HiringTerms } from "../../features/town/HiringDesk.tsx";
import {
  Balance,
  BottomSheet,
  Button,
  DialogueWindow,
  FeedbackProvider,
  Loading,
  Notice,
  ProposalPicker,
  PurchaseConfirm,
  Screen,
  WorkCard,
  createTapSound,
  type Theme,
} from "../../ui/index.ts";
import "./lab.css";

const examples = [
  "ADVのジャンル相談",
  "会話",
  "初回の挨拶",
  "昨日の結果",
  "はじめての反応",
  "仕事の相談",
  "制作担当の候補",
  "仕事一覧",
  "会場の並べ方",
  "ボタン",
  "作品",
  "提案",
  "残高",
  "知らせ",
  "読み込み",
  "購入の確認",
];
const proposals = [
  { id: "song", title: "短い歌", description: "心に残った言葉から。", recommended: true },
  { id: "art", title: "一枚の絵", description: "あの日の景色を、色に。" },
  { id: "story", title: "小さな物語", description: "まだ知らない続きを。" },
];
const portrait = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120"><rect width="100" height="120" fill="#d8d9cc"/><path d="M12 120Q8 72 50 73Q92 72 88 120" fill="#2e6757"/><rect x="42" y="64" width="16" height="22" rx="7" fill="#d6ad8b"/><ellipse cx="50" cy="47" rx="25" ry="31" fill="#e3bd9b"/><path d="M24 49Q15 10 48 9Q84 7 78 48L66 30L39 37L26 58" fill="#303342"/><path d="M35 50h7m16 0h7m-21 15q6 3 12 0" stroke="#303342" stroke-width="2" fill="none"/></svg>')}`;

export default function Lab() {
  const [theme, setTheme] = useState<Theme>("oshi");
  const [example, setExample] = useState("会話");
  const [atelier, setAtelier] = useState<AtelierDraft>({ material: "" });
  const [atelierOpen, setAtelierOpen] = useState(false);
  const [exhibitOrder, setExhibitOrder] = useState<ExhibitOrder>("new");
  const [selected, setSelected] = useState<string>();
  const [sheet, setSheet] = useState<"settings" | "work" | "intro" | "morning" | "audience" | null>(null);
  const [purchase, setPurchase] = useState(false);
  const [notice, setNotice] = useState("");
  const [coins, setCoins] = useState(1280);
  const [applauded, setApplauded] = useState(false);
  const [sound, setSound] = useState(false);
  const [vibration, setVibration] = useState(true);
  const [tap] = useState(createTapSound);
  useEffect(() => () => tap.dispose(), [tap]);
  const tryAction = () => {
    if (example === "ADVのジャンル相談") return setAtelierOpen(true);
    if (example === "購入の確認") setPurchase(true);
    else if (example === "初回の挨拶") setSheet("intro");
    else if (example === "昨日の結果") setSheet("morning");
    else if (example === "はじめての反応") setSheet("audience");
    else {
      setCoins((n) => n + 20);
      setNotice("ひと押し、届きました。");
    }
  };
  return (
    <FeedbackProvider vibration={vibration} sound={sound} onSound={(kind) => tap.play(kind)}>
      <Screen
        theme={theme}
        className="ui-lab"
        header={
          <>
            <div className="ui-lab-heading">
              <div className="ui-lab-brand">
                aurora<span>DESIGN ROOM</span>
              </div>
              <div className="ui-lab-tools">
                <Link to="/lab" aria-label="試しの部屋へ戻る">
                  ↖ 戻る
                </Link>
                <Button variant="round" aria-label="表示と音の設定" onClick={() => setSheet("settings")}>
                  ☷
                </Button>
              </div>
            </div>
            <h1 className="ui-sr-only">見た目の部品の試しの部屋</h1>
            <div className="ui-lab-controls">
              <select
                aria-label="見る部品"
                value={example}
                onChange={(e) => {
                  setExample(e.target.value);
                  setNotice("");
                }}
              >
                {examples.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <div className="ui-lab-theme">
                <Button aria-label="「支える」の配色" aria-pressed={theme === "oshi"} onClick={() => setTheme("oshi")}>
                  支える
                </Button>
                <Button aria-label="「率いる」の配色" aria-pressed={theme === "ceo"} onClick={() => setTheme("ceo")}>
                  率いる
                </Button>
              </div>
            </div>
          </>
        }
        footer={
          <div className="ui-lab-footer">
            <p role="status">{notice || "小さな操作が、つぎの景色へ。"}</p>
            <Button variant="primary" onClick={tryAction}>
              {example === "購入の確認" ? "確認を開く" : "この操作を試す"} <span aria-hidden="true">↗</span>
            </Button>
          </div>
        }
      >
        {(sheet === "intro" || sheet === "morning" || sheet === "audience") && (
          <HomeScene
            scene={
              sheet === "morning"
                ? {
                    id: "morning",
                    date: "2026-11-23",
                    title: "昨日の結果",
                    lines: [
                      {
                        text: "AI住民から購入1件。利用者からの拍手は2件、売上は7コインでした。",
                        emotion: Emotion.parse("proud"),
                      },
                      { text: "次は、選んだ理由を結末に添えてみましょうか。", emotion: Emotion.parse("thinking") },
                    ],
                  }
                : sheet === "audience"
                  ? {
                      id: "audience",
                      title: theme === "ceo" ? "はじめての売上" : "はじめての拍手",
                      lines: [
                        {
                          text:
                            theme === "ceo"
                              ? "「灯台」がAI住民に初めて購入されました。"
                              : "「雨の駅」に街の利用者から拍手が届いたよ。",
                          emotion: Emotion.parse("joy"),
                        },
                      ],
                    }
                  : {
                      id: "intro",
                      title: theme === "ceo" ? "事務所ではじめまして" : "アトリエでの出会い",
                      lines: [
                        {
                          text: theme === "ceo" ? "H14です。" : "はじめまして、G12だよ。",
                          emotion: Emotion.parse("smile"),
                        },
                        {
                          text:
                            theme === "ceo"
                              ? "この事務所で、まず何をしましょうか。"
                              : "一緒に短い物語を作ってみたいな。",
                          emotion: Emotion.parse("thinking"),
                        },
                      ],
                    }
            }
            agent={{
              id: AgentId.parse("10000000-0000-4000-8000-000000000001"),
              name: theme === "ceo" ? "H14" : "G12",
              lookId: theme === "ceo" ? "h14" : "g12",
            }}
            endLabel={theme === "ceo" ? "仕事の相談へ" : "一緒に作る"}
            onFinish={async () => setSheet(null)}
          />
        )}
        <div className="ui-lab-stage">
          <div className="ui-lab-intro">
            <h2>{example === "会話" ? "あなたのひと押しから。" : example}</h2>
            <span>触れて、確かめる。</span>
          </div>
          <div className="ui-lab-example">
            {example === "会話" && (
              <>
                <p className="ui-lab-quote">
                  つくる時間を、
                  <br />
                  いっしょに。
                </p>
                <DialogueWindow
                  name="直"
                  text="さっきの「雨あがり」、いいね。その景色から、次の歌をつくってみたい。"
                  portrait={{ src: portrait, alt: "直の仮の顔絵" }}
                />
              </>
            )}
            {example === "ボタン" && (
              <>
                <p className="ui-lab-quote">
                  押した気持ちが、
                  <br />
                  すぐ届く。
                </p>
                <div className="ui-lab-buttons">
                  <Button onClick={() => setNotice("下から開く層も、ここで確かめられます。")}>控えめなボタン</Button>
                  <Button variant="round" aria-label="丸いボタンを試す" onClick={() => setSheet("work")}>
                    ↗
                  </Button>
                  <Button disabled>準備中</Button>
                </div>
              </>
            )}
            {example === "会場の並べ方" && <ExhibitOrder value={exhibitOrder} onChange={setExhibitOrder} />}
            {example === "作品" && (
              <>
                <WorkCard
                  title="雨あがりの、つづき"
                  residents={12}
                  human={applauded ? 4 : 3}
                  onOpen={() => setSheet("work")}
                />
                <ApplauseButton sent={applauded} onSend={() => setApplauded(true)} />
              </>
            )}
            {example === "仕事の相談" && (
              <OfficeJobs
                choices={officeJobs.map((job) => ({ ...job, price: 3000, disabled: false }))}
                onSelect={(id) => setNotice(`${officeJobs.find((job) => job.id === id)?.name}を選びました。`)}
              />
            )}
            {example === "制作担当の候補" && (
              <HireChoices
                terms={HiringTerms.parse({
                  priceCoins: 300,
                  candidates: [
                    {
                      lookId: "m003",
                      name: "巧",
                      personality: "craftsman",
                      description: "遊びやすさを考え、まず小さく形にする。",
                    },
                  ],
                })}
                employed={[]}
                coins={350}
                onSelect={({ name }) => setNotice(`${name}の雇用を選びました。`)}
              />
            )}
            {example === "仕事一覧" && (
              <OfficeQueue
                projects={[
                  ProjectView.parse({
                    id: "10000000-0000-4000-8000-000000000004",
                    title: "ミニゲーム",
                    recipeId: "minigame",
                    quality: "standard",
                    state: "running",
                    startedAt: "2026-11-23T00:00:00.000Z",
                    agentIds: ["10000000-0000-4000-8000-000000000001"],
                    steps: [{ id: "build", label: "ゲームの仕組みを組んでいる", state: "running" }],
                  }),
                ]}
                agents={[{ id: AgentId.parse("10000000-0000-4000-8000-000000000001"), name: "巧" }]}
                works={[]}
                onOpen={() => undefined}
              />
            )}
            {example === "提案" && (
              <ProposalPicker
                proposals={proposals}
                selected={selected}
                onSelect={(id) => {
                  setSelected(id);
                  setNotice(id === "auto" ? "おすすめに任せました。" : "その案を選びました。");
                }}
              />
            )}
            {example === "残高" && (
              <>
                <p className="ui-lab-quote">
                  できたことが、
                  <br />
                  少しずつ積もる。
                </p>
                <Balance milliEnergy={12500} coins={coins} />
                <p className="ui-lab-caption">下のボタンで、数字の増え方を試せます。</p>
              </>
            )}
            {example === "知らせ" && (
              <>
                <Notice>接続が戻るのを待っています。画面はこのままで大丈夫。</Notice>
                <Notice kind="warning">作り始めるには、エネルギーがあと2必要です。</Notice>
              </>
            )}
            {example === "読み込み" && <Loading label="次の景色を準備しています" />}
            {example === "購入の確認" && (
              <>
                <p className="ui-lab-quote">
                  確かめてから、
                  <br />
                  次の一歩。
                </p>
                <p>購入前に、値段・個数・今回と今月の合計を見せます。この部屋では、請求は発生しません。</p>
              </>
            )}
          </div>
        </div>
        <BottomSheet open={sheet === "settings"} title="表示と音" onClose={() => setSheet(null)}>
          <label className="ui-lab-setting">
            操作の音
            <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} />
          </label>
          <label className="ui-lab-setting">
            押したときの振動
            <input type="checkbox" checked={vibration} onChange={(e) => setVibration(e.target.checked)} />
          </label>
          <p>動きを減らす設定は、端末の設定に合わせます。</p>
        </BottomSheet>
        <BottomSheet open={sheet === "work"} title="雨あがりの、つづき" onClose={() => setSheet(null)}>
          <p className="ui-lab-quote">
            雨がやんでも、
            <br />
            ことばは残る。
          </p>
          <p>見本の作品。あなたがくれた景色を、小さな歌に。</p>
        </BottomSheet>
        <PurchaseConfirm
          open={purchase}
          onClose={() => setPurchase(false)}
          item="見本のポストカード"
          unitPriceYen={120}
          quantity={2}
          monthlyTotalYen={480}
          onConfirm={() => {
            setPurchase(false);
            setNotice("確認の操作を試しました。請求はありません。");
          }}
        />
        {atelierOpen && example === "ADVのジャンル相談" && (
          <AtelierConversation
            name="G12"
            lookId="g12"
            draft={atelier}
            onDraft={setAtelier}
            onClose={() => setAtelierOpen(false)}
            onStart={() => setAtelierOpen(false)}
            allowance={2000}
            enabled={atelier.genre === "story" || atelier.genre === "game" || atelier.genre === "web_app"}
            connected
            busy={false}
          />
        )}
      </Screen>
    </FeedbackProvider>
  );
}
