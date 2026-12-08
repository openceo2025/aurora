import type { StaffRunState, ToolCall } from "@aurora/contracts";
import type { GenerationRequest } from "../gateway/requests.ts";
import { staffInstructions, staffTools, type StaffPersona } from "./persona.ts";
import type { MessageRow } from "./records.ts";

/** 字数（コードポイントで数える。データベースの char_length と同じ）。 */
export const charCount = (text: string) => Array.from(text).length;

/** limit 字までで切る。サロゲートの途中では切らない。 */
export function cut(text: string, limit: number) {
  const chars = Array.from(text);
  return chars.length <= limit ? text : chars.slice(0, limit).join("");
}

/** 最初の発言の、今回の頼みの見出し。模擬の社員は、ここから頼みを読む。 */
export const askHeading = "今回の頼み：";

/** 作品の題。最初の頼みの1行目（40字まで）。 */
export function workTitle(ask: string) {
  return cut((ask.trim().split("\n")[0] ?? "").trim(), 40) || "無題";
}

/** 前の頼み（新しい順）。続きの頼みの最初の発言に入れる。 */
export interface PastRun {
  ask: string;
  reply: string;
  state: StaffRunState;
}

const endings: Record<Exclude<StaffRunState, "working" | "done">, string> = {
  stopped: "（途中で止めたので、報告はありません）",
  failed: "（続けられずに終わったので、報告はありません）",
};

/**
 * 頼みの最初の発言。社員の指示は、ここに入れない（提供元の部品が、道具を渡すときに頭に置く）。
 * 続きの頼みには、同じ作品の前の頼みと報告を、新しい順に3つまで入れる。
 */
export function openingMessage(ask: string, title: string, past: readonly PastRun[]) {
  if (past.length === 0)
    return `作品「${title}」の頼みです。作業場には、まだファイルがありません。\n\n${askHeading}\n${ask}`;
  const history = past.slice(0, 3).map((run, index) => {
    const reply =
      run.state === "done"
        ? cut(run.reply, 1200) || "（報告は空でした）"
        : endings[run.state === "working" ? "stopped" : run.state];
    return `${index + 1}. 頼み：${cut(run.ask, 600)}\n   報告：${reply}`;
  });
  return [
    `作品「${title}」の続きの頼みです。作業場には、前の頼みで作ったファイルがあります。`,
    "前の頼みと報告（新しい順）：",
    ...history,
    "",
    askHeading,
    ask,
  ].join("\n");
}

type RequestMessage = Extract<GenerationRequest, { kind: "text" }>["request"]["messages"][number];

/** 発言の記録を、モデルに渡す発言にする。社員の発言は、どれも文だけ。 */
function toTextMessage(row: MessageRow): RequestMessage {
  if (row.role === "user") return { role: "user", content: row.content };
  if (row.role === "tool") return { role: "tool", toolCallId: row.toolCallId ?? "", content: row.content };
  const toolCalls: ToolCall[] = row.toolCalls ?? [];
  return toolCalls.length > 0
    ? { role: "assistant", content: row.content, toolCalls }
    : { role: "assistant", content: row.content };
}

/**
 * 社員の次の呼び出しの依頼。発言の記録だけから作るので、同じ手からは同じ依頼になる
 * （ワーカーが重なっても、関門の冪等キーで呼び出しは1つにまとまる）。
 */
export function staffRequest(messages: readonly MessageRow[], persona: StaffPersona, model: string): GenerationRequest {
  return {
    kind: "text",
    route: "house",
    request: {
      model,
      system: staffInstructions(persona),
      messages: messages.map(toTextMessage),
      maxOutputTokens: 6000,
      temperature: 0.4,
      tools: staffTools,
    },
  };
}
