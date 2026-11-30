import { islandPortrait } from "../../lab/launch-cast.ts";
import { CreativeGenre, creativeGenres } from "@aurora/contracts";
import type { FormEvent } from "react";
import { BottomSheet, Button, DialogueWindow, Notice } from "../../ui/index.ts";

const ideas = {
  story: {
    h14: "一つの行動で、何かが変わる短い話を作りたいです。どんな場面が浮かびますか？",
    g12: "物語なら、一つの場面から広げられそう。どんな風景や言葉から始めたい？",
    example: "誰もいない駅に切符が一枚落ちている",
    material: "雨の日、いつもと違う停留所で降りる",
  },
  manga: {
    h14: "コマをめくったときに、少し驚きがあると面白いです。何を描くところから始めましょう？",
    g12: "マンガ、いいね。台詞がなくても伝わりそうな仕草、一つ思いつく？",
    example: "犬に仕事を手伝ってもらう",
    material: "落とした手袋を拾うと、相手も同じ手袋を持っている",
  },
  picture_book: {
    h14: "一ページに一つ、目が留まるものを置きたいです。誰か、最初に描いてみたいものはありますか？",
    g12: "絵本にしようか。ページをめくった先で、何に会えたらうれしい？",
    example: "月に会いにいく小さな動物",
    material: "ふたを開けると海が見える箱",
  },
  film: {
    h14: "空気まで伝わる短い映像、作ってみたいです。最初の数秒に、何を映しましょう？",
    g12: "一瞬だけ覚えている景色ってあるよね。映像にするなら、どんな瞬間を残したい？",
    example: "朝になって商店街のシャッターが開く",
    material: "最後まで日が当たっているベンチ",
  },
  animation: {
    h14: "動きだけで伝わるの、いいですね。まず何を動かしてみたいですか？",
    g12: "描いたものが動き出す瞬間、見てみたい。何に、どんな動きをさせようか？",
    example: "置いていかれた傘が追いかけてくる",
    material: "風で膨らむ紙が鳥のかたちになる",
  },
  game: {
    h14: "じゃあ、触って分かる小さな仕掛けから。どんなことができたら、もう一度遊びたくなりますか？",
    g12: "遊べるもの、好き。誰かが『できた！』って言うとき、何が起きていてほしい？",
    example: "光る石を見つけて、暗い部屋から出る",
    material: "手がかりから正しい配達先を探す",
  },
  web_app: {
    h14: "実際に使えるものを一つ作りましょう。誰が、何をできるようになったらいいですか？",
    g12: "誰かが使ってくれるもの、作ってみたいな。どんなときに、どんなページや道具があるとうれしい？",
    example: "散歩コースを友達に渡せるページ",
    material: "鍵を閉めたか、出かける前に確かめるチェック表",
  },
} as const satisfies Record<CreativeGenre, { h14: string; g12: string; example: string; material: string }>;

export interface AtelierDraft {
  genre?: CreativeGenre;
  material: string;
}

export function AtelierConversation({
  name,
  lookId,
  draft,
  onDraft,
  onClose,
  onStart,
  allowance,
  busy,
  connected,
  enabled,
  feedback,
}: {
  name: string;
  lookId: "h14" | "g12";
  draft: AtelierDraft;
  onDraft(draft: AtelierDraft): void;
  onClose(): void;
  onStart(material: string): void;
  allowance?: number;
  busy: boolean;
  connected: boolean;
  enabled?: boolean;
  feedback?: React.ReactNode;
}) {
  const { genre, material } = draft;
  const idea = genre && ideas[genre];
  const portrait = { src: islandPortrait(lookId, "close_relaxed_smile"), alt: "" };
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!busy && enabled && connected && material.trim()) onStart(material.trim());
  }

  return (
    <BottomSheet open title={genre ? creativeGenres[genre].label : "何を作ろうか"} onClose={onClose}>
      <div className="atelier-conversation">
        <DialogueWindow
          name={name}
          portrait={portrait}
          text={
            idea
              ? idea[lookId]
              : lookId === "h14"
                ? "まず、やってみたい分野を聞かせてください。"
                : "今日は何を作ってみたい？"
          }
        />
        {!genre || !idea ? (
          <div className="atelier-genres" aria-label="作りたいジャンル">
            {CreativeGenre.options.map((option) => (
              <Button key={option} onClick={() => onDraft({ genre: option, material: "" })}>
                <strong>{creativeGenres[option].label}</strong>
                <span>{creativeGenres[option].example}</span>
              </Button>
            ))}
          </div>
        ) : (
          <form className="story-brief" onSubmit={submit}>
            <label>
              一緒に作りたいもの
              <textarea
                value={material}
                onChange={(event) => onDraft({ genre, material: event.target.value })}
                maxLength={500}
                disabled={busy}
                rows={3}
                placeholder={idea.example}
              />
            </label>
            {!enabled && <Notice>このジャンルは制作の準備中です。ここで考えた案は、この端末に残せます。</Notice>}
            {enabled && allowance !== undefined && (
              <p className="atelier-price">必要なエネルギー {allowance / 1000}E</p>
            )}
            {feedback}
            <div className="atelier-actions">
              <Button onClick={() => onDraft({ material: "" })} disabled={busy}>
                ジャンルを選び直す
              </Button>
              <Button onClick={() => onDraft({ genre, material: idea.material })} disabled={busy}>
                おまかせで案を出す
              </Button>
              {enabled ? (
                <Button type="submit" variant="primary" disabled={busy || !connected || !material.trim()}>
                  {busy ? "準備しています" : "この案で一緒に作る"}
                </Button>
              ) : (
                <Button variant="primary" onClick={onClose}>
                  案を残して部屋へ
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </BottomSheet>
  );
}
