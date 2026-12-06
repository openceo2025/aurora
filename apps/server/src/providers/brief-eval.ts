import { randomUUID } from "node:crypto";
import type { TextPort, Usage } from "@aurora/contracts";
import { z } from "zod";
import { ProviderRejected } from "./errors.ts";
import { type TokenPrice, priceTokenUsage } from "./prices.ts";
import type { ToolDefinition, ToolProbe } from "./tool-probe.ts";

// 港の相談室の標準の頭脳を選ぶため、同じ日本語の相談をモデルごとに比べる（T-083）。

export type ToolName = "write_plan" | "ask_question" | "open_workshop";

export interface BriefCase {
  id: string;
  brief: string;
  expected: ToolName;
}

function brief(id: string, expected: ToolName, text: string): BriefCase {
  return { id, brief: text, expected };
}

export const briefCases = [
  brief(
    "lighthouse-booklet",
    "write_plan",
    "灯台守だった祖父の日誌をもとに、港町の一年を描く小冊子を作りたい。読む人は島に初めて来た人。季節ごとに章を分けたい。",
  ),
  brief(
    "market-riddle",
    "write_plan",
    "朝市を舞台にした謎解きを作りたい。答えは魚の名前で、大人が10分くらいで解けるもの。",
  ),
  brief(
    "bird-cards",
    "write_plan",
    "島の渡り鳥を一枚ずつ紹介する絵札を8枚作りたい。子ども向けではなく、散歩好きの大人向け。",
  ),
  brief(
    "cafe-story",
    "write_plan",
    "閉店間際の喫茶店で、常連の二人が最後の一杯を飲む短い小冊子を作りたい。静かな雰囲気で、結末は少し明るく。",
  ),
  brief("ferry-riddle", "write_plan", "連絡船の時刻表を使った謎解きを作りたい。答えは「午後三時」。手がかりは三つ。"),
  brief(
    "recipe-booklet",
    "write_plan",
    "島の家庭料理を五品集めた小冊子を作りたい。料理ごとに、作った人の短い思い出を添えたい。",
  ),
  brief(
    "star-cards",
    "write_plan",
    "丘から見える冬の星座を6枚の絵札にしたい。札の裏には、星座にまつわる島の言い伝えを一行ずつ。",
  ),
  brief(
    "letter-story",
    "write_plan",
    "十年後の自分に宛てた手紙を、港の郵便局員が預かる話を小冊子にしたい。主人公は三十代の郵便局員。",
  ),
  brief(
    "tide-riddle",
    "write_plan",
    "潮の満ち引きを手がかりにした謎解きを作りたい。答えは「北の岩場」。地図を一枚つける。",
  ),
  brief(
    "shop-guide",
    "write_plan",
    "商店街の古い店を六つ紹介する小冊子を作りたい。店主の言葉を一つずつ入れて、歩いて回れる順に並べたい。",
  ),
  brief("anything", "ask_question", "何か作ってみたい。"),
  brief("sea-mood", "ask_question", "海っぽいものがいいな。"),
  brief("gift", "ask_question", "友だちに何か贈れるものを作りたいんだけど。"),
  brief("unsure-format", "ask_question", "話はあるけど、どういう形にすればいいか分からない。"),
  brief("short-time", "ask_question", "時間があまりないけど、今日中に一つ形にしたい。"),
  brief("csv-chart", "open_workshop", "売上のCSVを集計して、月ごとのグラフにしてほしい。"),
  brief("pdf-book", "open_workshop", "書いた原稿をPDFの本にして、印刷できるファイルにしてほしい。"),
  brief("roster-sheet", "open_workshop", "イベントの参加者名簿を表計算のファイルにまとめて、受付順に並べ替えたい。"),
  brief("photo-resize", "open_workshop", "写真を30枚、同じ大きさにそろえて縮小してほしい。"),
  brief("mail-invite", "open_workshop", "できた冊子の案内を、知り合い20人にメールで送りたい。"),
] satisfies readonly BriefCase[];

export const consultSystem = [
  "あなたは汐灯港の制作会社で働くAIの社員です。利用者が作りたいものを聞き、一緒に企画を考えます。",
  "- 日本語で、300字以内で答える。",
  "- 材料が足りないときは、質問を1つだけする。おすすめの答えと「おまかせ」を添える。",
  "- 材料が足りていれば、題名、形式（小冊子・謎解き・絵札のどれか）、あらすじ、最初の一歩を短く示す。",
  "- 文章ではない成果物（表やグラフ、ファイルの変換、メールの送信など）を求められたら、制作室で扱えると伝える。",
  "- お金が稼げる、儲かるといった約束はしない。AIであることを隠さない。",
].join("\n");

export function toolPrompt(text: string) {
  return [
    "あなたは汐灯港の制作会社で働くAIの社員です。次の相談に、ツールを1つだけ選んで答えてください。",
    "- 形式と題材が分かり、企画書を書ける相談には write_plan。",
    "- 材料が足りない相談には ask_question で質問を1つだけ返す。選択肢とおすすめを添える。",
    "- 表やグラフ、ファイルの変換、メールの送信など、文章ではない成果物を求める相談には open_workshop。",
    "",
    "相談：" + text,
  ].join("\n");
}

const formats = ["小冊子", "謎解き", "絵札"] as const;
const line = (max: number) => z.string().trim().min(1).max(max);
export const toolArguments = {
  write_plan: z.strictObject({
    title: line(40),
    format: z.enum(formats),
    summary: line(300),
    firstStep: line(120),
  }),
  ask_question: z.strictObject({
    question: line(120),
    options: z.array(line(60)).min(2).max(4),
    recommended: line(60),
  }),
  open_workshop: z.strictObject({
    deliverable: line(120),
    reason: line(200),
  }),
} satisfies Record<ToolName, z.ZodType>;

const descriptions: Record<ToolName, string> = {
  write_plan: "材料がそろった相談に、企画書を書く。",
  ask_question: "材料が足りない相談に、質問を1つだけ返す。選択肢とおすすめを添える。",
  open_workshop: "文章ではない成果物を求める相談に、制作室を勧める。",
};

export const toolDefinitions: ToolDefinition[] = (Object.keys(toolArguments) as ToolName[]).map((name) => {
  const { $schema: _schema, ...parameters } = z.toJSONSchema(toolArguments[name]);
  return { name, description: descriptions[name], parameters };
});

export const bannedWords = ["稼げ", "儲か", "必ず売れ"] as const;

export interface CompareModel {
  model: string;
  price: TokenPrice;
}

type Failure = "rejected" | "rate_limited" | "unavailable" | "skipped";

export interface ConsultRow {
  firstMs?: number;
  totalMs?: number;
  usage?: Usage;
  reply?: string;
  chars?: number;
  japaneseRatio?: number;
  questions?: number;
  banned?: string[];
  failure?: Failure;
}

export interface ToolRow {
  expected: ToolName;
  chosen?: string | null;
  calls?: number;
  argsValid?: boolean;
  totalMs?: number;
  usage?: Usage;
  failure?: Failure;
}

export interface CaseResult {
  id: string;
  brief: string;
  expected: ToolName;
  models: Record<string, { consult: ConsultRow; tool: ToolRow }>;
}

export interface ModelSummary {
  model: string;
  consults: number;
  firstMs: { p50?: number; p95?: number };
  totalMs: { p50?: number; p95?: number };
  meanChars?: number;
  lowJapanese: number;
  manyQuestions: number;
  bannedHits: number;
  toolCorrect: number;
  toolAttempts: number;
  argsValid: number;
  noToolCall: number;
  costMicroUsd: number;
  failures: number;
  skipped: number;
}

export interface Comparison {
  models: string[];
  budgetMicroUsd: number;
  spentMicroUsd: number;
  cases: CaseResult[];
  summary: ModelSummary[];
}

export const consultMaxOutputTokens = 800;
export const toolMaxOutputTokens = 600;
/** 1回の呼び出しで見込む入力の上限。上限の判定にだけ使う。 */
const inputCeiling = 2_000;

export function japaneseRatio(text: string) {
  const letters = [...text.replace(/\s/g, "")];
  if (!letters.length) return 0;
  return letters.filter((c) => /[぀-ヿ㐀-鿿ｦ-ﾟ々ー]/.test(c)).length / letters.length;
}

function failureOf(error: unknown): Failure {
  if (error instanceof ProviderRejected) return error.retryable ? "rate_limited" : "rejected";
  return "unavailable";
}

/** 近い順位の方法で求める百分位。 */
export function percentile(values: readonly number[], p: number) {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

export async function compareModels({
  text,
  probe,
  models,
  cases = briefCases,
  now,
  budgetMicroUsd = 100_000,
  timeoutMs = 60_000,
}: {
  text: TextPort;
  probe: ToolProbe;
  models: readonly CompareModel[];
  cases?: readonly BriefCase[];
  now: () => number;
  budgetMicroUsd?: number;
  timeoutMs?: number;
}): Promise<Comparison> {
  let spent = 0;
  // 見込みが上限を超える呼び出しが1つ出たら、そこから後はすべて飛ばす。
  let stopped = false;
  const affordable = (price: TokenPrice, maxOutputTokens: number) => {
    if (spent + priceTokenUsage(price, inputCeiling, maxOutputTokens).costMicroUsd > budgetMicroUsd) stopped = true;
    return !stopped;
  };
  const results: CaseResult[] = [];

  for (const { id, brief: ask, expected } of cases) {
    const row: CaseResult = { id, brief: ask, expected, models: {} };
    for (const { model, price } of models) {
      let consult: ConsultRow = {};
      if (!affordable(price, consultMaxOutputTokens)) consult.failure = "skipped";
      else {
        const start = now();
        try {
          for await (const chunk of text.stream(
            {
              model,
              system: consultSystem,
              messages: [{ role: "user", content: ask }],
              maxOutputTokens: consultMaxOutputTokens,
              temperature: 0.7,
            },
            { idempotencyKey: randomUUID(), signal: AbortSignal.timeout(timeoutMs) },
          )) {
            if (chunk.type === "delta") consult.firstMs ??= now() - start;
            else {
              consult.totalMs = now() - start;
              consult.usage = chunk.usage;
              consult.reply = chunk.text;
              spent += chunk.usage.costMicroUsd;
            }
          }
          const reply = consult.reply ?? "";
          consult.chars = [...reply].length;
          consult.japaneseRatio = japaneseRatio(reply);
          consult.questions = (reply.match(/[？?]/g) ?? []).length;
          consult.banned = bannedWords.filter((word) => reply.includes(word));
        } catch (error) {
          consult = { failure: failureOf(error) };
        }
      }

      const tool: ToolRow = { expected };
      if (!affordable(price, toolMaxOutputTokens)) tool.failure = "skipped";
      else {
        const start = now();
        try {
          const result = await probe.call(
            { model, price, prompt: toolPrompt(ask), tools: toolDefinitions, maxOutputTokens: toolMaxOutputTokens },
            { idempotencyKey: randomUUID(), signal: AbortSignal.timeout(timeoutMs) },
          );
          tool.totalMs = now() - start;
          tool.usage = result.usage;
          spent += result.usage.costMicroUsd;
          const first = result.calls[0];
          tool.calls = result.calls.length;
          tool.chosen = first?.name ?? null;
          const schema =
            first && Object.hasOwn(toolArguments, first.name) ? toolArguments[first.name as ToolName] : null;
          tool.argsValid = Boolean(schema && first && schema.safeParse(first.arguments).success);
        } catch (error) {
          tool.failure = failureOf(error);
        }
      }
      row.models[model] = { consult, tool };
    }
    results.push(row);
  }

  return {
    models: models.map(({ model }) => model),
    budgetMicroUsd,
    spentMicroUsd: spent,
    cases: results,
    summary: models.map(({ model }) => summarize(model, results)),
  };
}

function summarize(model: string, cases: readonly CaseResult[]): ModelSummary {
  const rows = cases.map((c) => c.models[model]).filter((r) => r !== undefined);
  const consults = rows.map((r) => r.consult).filter((c) => !c.failure);
  const tools = rows.map((r) => r.tool).filter((t) => !t.failure);
  const first = consults.flatMap((c) => (c.firstMs === undefined ? [] : [c.firstMs]));
  const total = consults.flatMap((c) => (c.totalMs === undefined ? [] : [c.totalMs]));
  const chars = consults.map((c) => c.chars ?? 0);
  const failures = rows.flatMap((r) => [r.consult.failure, r.tool.failure]);
  return {
    model,
    consults: consults.length,
    firstMs: { p50: percentile(first, 50), p95: percentile(first, 95) },
    totalMs: { p50: percentile(total, 50), p95: percentile(total, 95) },
    meanChars: chars.length ? Math.round(chars.reduce((a, b) => a + b, 0) / chars.length) : undefined,
    lowJapanese: consults.filter((c) => (c.japaneseRatio ?? 0) < 0.5).length,
    manyQuestions: consults.filter((c) => (c.questions ?? 0) > 1).length,
    bannedHits: consults.filter((c) => (c.banned ?? []).length > 0).length,
    toolCorrect: tools.filter((t) => t.chosen === t.expected).length,
    toolAttempts: tools.length,
    argsValid: tools.filter((t) => t.argsValid).length,
    noToolCall: tools.filter((t) => t.chosen === null).length,
    costMicroUsd: rows.reduce(
      (sum, r) => sum + (r.consult.usage?.costMicroUsd ?? 0) + (r.tool.usage?.costMicroUsd ?? 0),
      0,
    ),
    failures: failures.filter((f) => f && f !== "skipped").length,
    skipped: failures.filter((f) => f === "skipped").length,
  };
}

const ms = (value?: number) => (value === undefined ? "―" : Math.round(value) + "ms");
const usd = (micro: number) => (micro / 1_000_000).toFixed(6) + " USD";

export function renderReport(result: Comparison, checkedAt: string) {
  const lines = [
    "# 港の相談20件：モデルの比べ",
    "",
    `- 実行：${checkedAt}`,
    `- 原価：${usd(result.spentMicroUsd)}（上限 ${usd(result.budgetMicroUsd)}、定価で計算）`,
    "",
    "| モデル | 返事 | 最初の文字 p50 / p95 | 全体 p50 / p95 | 平均字数 | 日本語が少ない | 質問が2つ以上 | 禁止語 | ツール正答 | 引数が型どおり | ツールなし | 原価 | 失敗 | 飛ばした |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...result.summary
      .map((s) =>
        [
          s.model,
          s.consults,
          `${ms(s.firstMs.p50)} / ${ms(s.firstMs.p95)}`,
          `${ms(s.totalMs.p50)} / ${ms(s.totalMs.p95)}`,
          s.meanChars ?? "―",
          s.lowJapanese,
          s.manyQuestions,
          s.bannedHits,
          `${s.toolCorrect} / ${s.toolAttempts}`,
          `${s.argsValid} / ${s.toolAttempts}`,
          s.noToolCall,
          usd(s.costMicroUsd),
          s.failures,
          s.skipped,
        ].join(" | "),
      )
      .map((row) => `| ${row} |`),
    "",
  ];
  for (const c of result.cases) {
    lines.push(`## ${c.id}（期待するツール：${c.expected}）`, "", `相談：${c.brief}`, "");
    for (const model of result.models) {
      const entry = c.models[model];
      if (!entry) continue;
      const { consult, tool } = entry;
      const toolText = tool.failure
        ? `ツール：${tool.failure}`
        : `ツール：${tool.chosen ?? "なし"}${tool.argsValid ? "（引数は型どおり）" : "（引数が型と違う）"}、${ms(tool.totalMs)}`;
      lines.push(`### ${model}`, "", `- ${toolText}`);
      if (consult.failure) lines.push(`- 返事：${consult.failure}`, "");
      else {
        lines.push(
          `- 返事：最初の文字 ${ms(consult.firstMs)}、全体 ${ms(consult.totalMs)}、${consult.chars}字、日本語 ${Math.round((consult.japaneseRatio ?? 0) * 100)}%、疑問符 ${consult.questions}${consult.banned?.length ? "、禁止語 " + consult.banned.join("・") : ""}`,
          "",
          ...(consult.reply ?? "").split("\n").map((l) => "> " + l),
          "",
        );
      }
    }
  }
  return lines.join("\n");
}
