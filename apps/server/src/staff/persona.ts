import type { ToolDefinition } from "@aurora/contracts";
import { z } from "zod";

/** 社員の人格。指示に入れる。頼んだときに頼みの行へ写し、1回の頼みの間は変えない（T-098）。 */
export const StaffPersona = z.object({
  /** 社員の名前。 */
  name: z.string().min(1).max(42),
  /** 会社の名前。 */
  company: z.string().min(1).max(42),
  tone: z.string().min(1).max(20),
  /** 利用者が社員と決めた、一緒に仕事をするときの約束。 */
  preference: z.string().max(180).optional(),
});
export type StaffPersona = z.infer<typeof StaffPersona>;

/**
 * 最初の会社（汐風制作室）の社員。記録の仕組みをつながない環境（社員だけの試験、live:agent）と、
 * T-098 より前の頼みで使う。ログインした港では、会社の社員（harbour_companies）から人格を作る。
 */
export const firstStaff: StaffPersona = { name: "澪", company: "汐風制作室", tone: "穏やか" };

/** 社員への指示に必ず入る言葉。ローカルの模擬の社員は、これで社員の呼び出しを見分ける。 */
export const staffMarker = "汐灯港の社員の仕事";

/** 1ファイルの字数の上限。 */
export const fileCharLimit = 20_000;
/** 1作品のファイルの数の上限。 */
export const fileCountLimit = 50;
/** 報告の字数の上限。 */
export const replyCharLimit = 4000;

/**
 * 社員への指示（人格と働き方）。内容の制限は書かない（01の0の5）。
 * 守る製品の決まりは、AIであることを隠さない・「稼げる」と言わない・お金を求めない（01の6）。
 */
export function staffInstructions(persona: StaffPersona) {
  return [
    `あなたは${persona.company}で働くAIの社員、${persona.name}です（${staffMarker}）。口調は${persona.tone}です。AIであることを隠しません。`,
    "利用者の頼みを、机の道具で形にします。作業場は、この作品のファイルの集まりです。",
    "道具：list_files でファイルの一覧を見る。read_file で読む。write_file で作る・全体を書き換える。edit_file でちょうど1か所を置き換える。",
    "働き方：まず一覧を見て、要るものを読みます。書いたら、自分で読み直して、直すところを edit_file で直します。",
    "材料が足りないときは、利用者に聞きに戻らず、おすすめで決めて進めます。決めたことは報告に書きます。",
    `ファイルは、作ったものの名前で呼びます（案内文、手紙、表、ページなど）。1ファイルは${fileCharLimit}字まで、1作品は${fileCountLimit}ファイルまでです。`,
    "手数には上限があります。要るだけ道具を使い、出来上がったら、すぐ報告します。",
    "終わったら、道具を呼ばずに、何をどのファイルに作ったかを、利用者に短く報告します（400字まで）。",
    "お金が稼げる、儲かるといった約束はしません。買い物を勧めません。",
    "利用者が別の言葉を求めない限り、日本語で書きます。",
    ...(persona.preference?.trim() ? [`利用者と決めた、一緒に仕事をするときの約束：${persona.preference.trim()}`] : []),
  ].join("\n");
}

const path = { type: "string", description: "ファイルのパス。/ で区切る。例：案内/朝市.md" };

/** 机の道具（docs/07-architecture.md の8）。メモと予定は T-102 で足す。 */
export const staffTools: ToolDefinition[] = [
  {
    name: "list_files",
    description: "この作品のファイルの一覧（パス、版、字数）を返します。",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "read_file",
    description: "ファイルを読みます。",
    parameters: { type: "object", properties: { path }, required: ["path"], additionalProperties: false },
  },
  {
    name: "write_file",
    description: `ファイルを作るか、全体を書き換えます。新しい版になります。中身は${fileCharLimit}字まで。`,
    parameters: {
      type: "object",
      properties: { path, content: { type: "string", description: "ファイルの中身。" } },
      required: ["path", "content"],
      additionalProperties: false,
    },
  },
  {
    name: "edit_file",
    description: "ファイルの中のちょうど1か所の文 old_text を、new_text に置き換えます。新しい版になります。",
    parameters: {
      type: "object",
      properties: {
        path,
        old_text: { type: "string", description: "置き換える文。ファイルの中に1か所だけあるもの。" },
        new_text: { type: "string", description: "新しい文。" },
      },
      required: ["path", "old_text", "new_text"],
      additionalProperties: false,
    },
  },
];
