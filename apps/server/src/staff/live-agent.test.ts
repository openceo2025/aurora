import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffTrialReport } from "@aurora/contracts";
import { agentPassed, gameAsk, gameAsks, main, reviewed, runAgentTrial, trialAsk } from "./live-agent.ts";

const glm = "zai-org/GLM-5.3-Flash";
const deepseek = "deepseek-ai/DeepSeek-V4.1-Flash";
const env = { TEXT_HOUSE_API_KEY: "fake-key", TEXT_HOUSE_MODEL: glm, TEXT_HOUSE_FALLBACK_MODEL: deepseek };

interface Reply {
  text?: string;
  calls?: { name: string; args: object }[];
}

/** 流しながら返す応答。本文と、道具の呼び出し（引数を2つの断片に分ける）と、使った量を送る。 */
function sse({ text, calls = [] }: Reply) {
  const packets: object[] = [];
  if (text) packets.push({ choices: [{ delta: { content: text } }] });
  for (const [index, call] of calls.entries()) {
    const args = JSON.stringify(call.args);
    const half = Math.floor(args.length / 2);
    const head = {
      index,
      id: `call_${index}`,
      type: "function",
      function: { name: call.name, arguments: args.slice(0, half) },
    };
    packets.push({ choices: [{ delta: { tool_calls: [head] } }] });
    packets.push({ choices: [{ delta: { tool_calls: [{ index, function: { arguments: args.slice(half) } }] } }] });
  }
  packets.push({
    choices: [{ delta: {}, finish_reason: calls.length > 0 ? "tool_calls" : "stop" }],
    usage: { prompt_tokens: 1000, completion_tokens: 200 },
  });
  return new Response(packets.map((packet) => `data: ${JSON.stringify(packet)}\n\n`).join("") + "data: [DONE]\n\n");
}

interface Body {
  model: string;
  messages: { role: string; content: unknown; tool_calls?: unknown; tool_call_id?: string }[];
  tools?: { function: { name: string } }[];
  tool_choice?: string;
  temperature?: number;
  max_tokens?: number;
}

/** 社員の返事を、何手目か（送られた発言の中の社員の返事の数）で決める。 */
type Script = (turn: number, body: Body) => Response | undefined;

const doc = "朝市の案内.md";
const report = { text: `${doc} に朝市の案内を書き、読み直して1か所直しました。` };

/** 一覧→書く→読む→直す→報告と、きちんと働く社員。 */
const diligent: Script = (turn) => {
  const replies: Reply[] = [
    { calls: [{ name: "list_files", args: {} }] },
    {
      text: "案内を書きます。",
      calls: [{ name: "write_file", args: { path: doc, content: "朝市は土曜の朝6時から。\n（下書き）" } }],
    },
    { calls: [{ name: "read_file", args: { path: doc } }] },
    { calls: [{ name: "edit_file", args: { path: doc, old_text: "（下書き）", new_text: "雨の日は休みです。" } }] },
  ];
  return sse(replies[turn] ?? report);
};

/** 偽の DeepInfra。届いた依頼を残し、script の応答を返す。 */
function deepinfra(script: Script = diligent) {
  const bodies: Body[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body)) as Body;
    bodies.push(body);
    const turn = body.messages.filter(({ role }) => role === "assistant").length;
    return script(turn, body) ?? diligent(turn, body) ?? sse(report);
  });
  return { request, bodies };
}

describe("社員の頼みを実AIの経路で通す（偽の DeepInfra）", { timeout: 30_000 }, () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "aurora-live-agent-"));
  });
  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("--run がなければ何もしない。鍵やモデルの単価がなければ、通信を始めない", async () => {
    const { request } = deepinfra();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await main([], env, { request, folder })).toBe(1);
    expect(quiet).toHaveBeenCalledWith("オーナーが実接続を了承した場合のみ --run を指定してください。");
    await expect(runAgentTrial({}, { request, folder })).rejects.toThrow(
      "必要な設定: TEXT_HOUSE_API_KEY, TEXT_HOUSE_MODEL",
    );
    await expect(
      runAgentTrial({ TEXT_HOUSE_API_KEY: "fake-key", TEXT_HOUSE_MODEL: glm }, { request, folder, fallback: true }),
    ).rejects.toThrow("必要な設定: TEXT_HOUSE_FALLBACK_MODEL");
    await expect(runAgentTrial({ ...env, TEXT_HOUSE_MODEL: "unknown/model" }, { request, folder })).rejects.toThrow(
      "有効な原価",
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("一覧→書く→読む→直す→報告で合格し、DeepInfra の形で道具を渡して、道具の返事を送る", async () => {
    const { request, bodies } = deepinfra();
    const { summary, file } = await runAgentTrial(env, { request, folder, pollMs: 5 });
    expect(summary).toMatchObject({
      models: { standard: glm, fallback: deepseek },
      state: "done",
      stopReason: null,
      failure: null,
      calls: 5,
      tools: {
        list_files: { ok: 1, failed: 0 },
        write_file: { ok: 1, failed: 0 },
        read_file: { ok: 1, failed: 0 },
        edit_file: { ok: 1, failed: 0 },
      },
      readAfterWrite: true,
      edited: true,
      files: 1,
      versions: 2,
      replyChars: Array.from(report.text).length,
      inputTokens: 5000,
      outputTokens: 1000,
      inputByCall: [1000, 1000, 1000, 1000, 1000],
      outputByCall: [200, 200, 200, 200, 200],
      thoughts: 1,
      asked: false,
      fallbacks: 0,
      jobs: 5,
      reserves: 5,
      settles: 5,
      returns: 0,
      failures: [],
    });
    expect(summary.costMicroUsd).toBeGreaterThan(0);
    expect(summary.firstReplyMs).not.toBeNull();
    expect(summary.msByCall).toHaveLength(5);
    expect(agentPassed(summary)).toBe(true);

    // 道具と指示の渡し方（DeepInfra の案内、T-083）。
    expect(bodies).toHaveLength(5);
    const [first, second] = bodies;
    expect(first?.model).toBe(glm);
    expect(first?.tool_choice).toBe("auto");
    expect(first?.tools?.map(({ function: { name } }) => name)).toEqual([
      "list_files",
      "read_file",
      "write_file",
      "edit_file",
      "try_page",
      "ask_question",
    ]);
    expect(first?.temperature).toBe(0.4);
    expect(first?.max_tokens).toBe(8000);
    expect(first?.messages.map(({ role }) => role)).toEqual(["user"]);
    expect(first?.messages[0]?.content).toEqual(expect.stringContaining("AIの社員、澪"));
    expect(first?.messages[0]?.content).toEqual(expect.stringContaining(trialAsk));
    expect(second?.messages.slice(1)).toEqual([
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "call_0", type: "function", function: { name: "list_files", arguments: "{}" } }],
      },
      { role: "tool", tool_call_id: "call_0", content: "まだファイルはありません。" },
    ]);

    // 全文はファイルに書く。画面に出すまとめには、中身と鍵を入れない。
    const text = await readFile(file, "utf8");
    expect(text).toContain("朝市は土曜の朝6時から。\n雨の日は休みです。");
    expect(text).toContain(report.text);
    expect(JSON.stringify(summary)).not.toMatch(/朝市は土曜|fake-key|deepinfra\.com/);
  });

  it("--game では、ゲームを頼み、作ったものを元の名前で書き出す。画面には中身を出さない", async () => {
    const game = "ゲーム/星:ひろい.html";
    const gamer: Script = (turn) => {
      const replies: Reply[] = [
        {
          text: "遊び方を聞きます。",
          calls: [
            {
              name: "ask_question",
              args: { question: "どんな遊びにしますか？", choices: ["星を集める", "迷路"], recommended: "星を集める" },
            },
          ],
        },
        { text: "ゲームを書きます。", calls: [{ name: "write_file", args: { path: game, content: "<p>星A</p>" } }] },
        { calls: [{ name: "read_file", args: { path: game } }] },
        { calls: [{ name: "edit_file", args: { path: game, old_text: "ない文", new_text: "x" } }] },
        { text: "直します。", calls: [{ name: "edit_file", args: { path: game, old_text: "星A", new_text: "星B" } }] },
      ];
      return sse(replies[turn] ?? { text: "星ひろいを作りました。" });
    };
    const { request, bodies } = deepinfra(gamer);
    const said = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await main(["--run", "--game"], env, { request, folder, pollMs: 5 })).toBe(0);

    const opening = String(bodies[0]?.messages[0]?.content);
    expect(opening).toContain(gameAsk);
    expect(opening).not.toContain(trialAsk);
    expect(opening).toContain("1つの HTML ファイル");

    const names = await readdir(folder);
    const report = names.find((name) => name.endsWith(".md")) ?? "";
    const works = names.find((name) => !name.endsWith(".md")) ?? "";
    expect(await readFile(path.join(folder, works, "ゲーム", "星_ひろい.html"), "utf8")).toBe("<p>星B</p>");
    const text = await readFile(path.join(folder, report), "utf8");
    const order = [
      "一言：遊び方を聞きます。",
      "質問：どんな遊びにしますか？",
      "一言：ゲームを書きます。",
      "一言：直します。",
    ];
    const places = order.map((line) => text.indexOf(line));
    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(text).toContain("→ 星を集める");
    expect(text).toContain("（失敗：old_text がファイルの中に見つかりません。");

    const printed = said.mock.calls.map((call) => call.join(" ")).join("\n");
    // 最初の報告は、報告の前の確かめ（T-122）で続いたので、考えていることに数える。
    expect(printed).toContain('"thoughts": 4');
    expect(JSON.stringify(bodies.at(-1)?.messages.at(-1))).toContain("報告の前の確かめ");
    expect(printed).toContain('"asked": true');
    expect(printed).toContain("作ったもの: ");
    expect(printed).not.toMatch(/星|遊び|fake-key|deepinfra\.com/);
  });

  it("読み直さない・直さない社員は、終わっても不合格", async () => {
    const hasty: Script = (turn) =>
      turn === 0
        ? sse({ calls: [{ name: "write_file", args: { path: doc, content: "朝市は土曜。" } }] })
        : sse({ text: "書きました。" });
    const { request } = deepinfra(hasty);
    const { summary } = await runAgentTrial(env, { request, folder, pollMs: 5 });
    expect(summary).toMatchObject({ state: "done", readAfterWrite: false, edited: false, calls: 2, jobs: 2 });
    expect(agentPassed(summary)).toBe(false);

    expect(
      reviewed([
        { tool: "write_file", path: "a", ok: true },
        { tool: "read_file", path: "b", ok: true },
      ]),
    ).toEqual({
      readAfterWrite: false,
      edited: false,
    });
    expect(
      reviewed([
        { tool: "write_file", path: "a", ok: true },
        { tool: "read_file", path: "a", ok: true },
        { tool: "edit_file", path: "a", ok: false },
        { tool: "write_file", path: "a", ok: true },
      ]),
    ).toEqual({ readAfterWrite: true, edited: true });
    // 2つ目に書いたファイルを読み直して直しても、合格の条件を満たす。
    expect(
      reviewed([
        { tool: "write_file", path: "a", ok: true },
        { tool: "write_file", path: "b", ok: true },
        { tool: "read_file", path: "b", ok: true },
        { tool: "edit_file", path: "b", ok: true },
      ]),
    ).toEqual({ readAfterWrite: true, edited: true });
    // 読む前に直したもの、失敗した書き込みは数えない。
    expect(
      reviewed([
        { tool: "write_file", path: "a", ok: false },
        { tool: "read_file", path: "a", ok: true },
        { tool: "edit_file", path: "a", ok: true },
      ]),
    ).toEqual({ readAfterWrite: false, edited: false });
    expect(
      reviewed([
        { tool: "write_file", path: "a", ok: true },
        { tool: "edit_file", path: "a", ok: true },
        { tool: "read_file", path: "a", ok: true },
      ]),
    ).toEqual({ readAfterWrite: true, edited: false });
  });

  it("呼び出しが失敗したら、種類と理由の符号を出し、応答の中身は出さない", async () => {
    const broken: Script = (turn) => (turn === 2 ? new Response("secret-content", { status: 500 }) : undefined);
    const { request } = deepinfra(broken);
    const { summary } = await runAgentTrial(env, { request, folder, pollMs: 5 });
    expect(summary).toMatchObject({
      state: "failed",
      failure: "provider_unknown",
      calls: 2,
      jobs: 3,
      returns: 1,
      failures: [{ kind: "unknown", detail: "http_500" }],
    });
    expect(agentPassed(summary)).toBe(false);
    expect(JSON.stringify(summary)).not.toContain("secret-content");
  });

  it("標準が処理の前に断ったら、控えで続け、切り替えた回数を出す", async () => {
    const busy: Script = (turn, body) =>
      turn === 1 && body.model === glm ? new Response("busy", { status: 429 }) : undefined;
    const { request, bodies } = deepinfra(busy);
    const { summary } = await runAgentTrial(env, { request, folder, pollMs: 5 });
    expect(summary).toMatchObject({ state: "done", fallbacks: 1, failures: [], jobs: 5 });
    expect(bodies.map(({ model }) => model)).toEqual([glm, glm, deepseek, glm, glm, glm]);
    expect(agentPassed(summary)).toBe(true);
  });

  it("--fallback では、控えのモデルを標準にして、切り替えずに試す", async () => {
    const { request, bodies } = deepinfra();
    const said = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await main(["--run", "--fallback"], env, { request, folder, pollMs: 5 })).toBe(0);
    expect(new Set(bodies.map(({ model }) => model))).toEqual(new Set([deepseek]));
    const printed = said.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(printed).toContain(`"standard": "${deepseek}"`);
    expect(printed).toContain(`"fallback": null`);
    expect(printed).not.toMatch(/朝市は土曜|fake-key/);
  });

  describe("--games（T-122）", () => {
    const stuck: StaffTrialReport = {
      errors: [],
      screens: {
        opened: { text: "星ひろい", buttons: ["はじめる"] },
        pressed: "はじめる",
        after: { text: "星 0", buttons: [] },
        moments: [
          { at: 3, did: "最初のボタンを押して待った", changed: true, text: "星 0" },
          { at: 7, did: "何もせず待った", changed: false, text: "星 0" },
        ],
      },
    };
    /** 画面の代わり。動かされたページと、閉じたかを控える。 */
    const fakeTrials = () => {
      const pages: string[] = [];
      let closed = false;
      return {
        pages,
        closed: () => closed,
        open: async () => ({
          run: async (html: string) => (pages.push(html), stuck),
          close: async () => void (closed = true),
        }),
      };
    };

    it("模擬の社員で、選んだ頼みを順に通し、動かした結果と確かめを数え、表を書く。外へ通信しない", async () => {
      const trials = fakeTrials();
      const request = vi.fn();
      const said = vi.spyOn(console, "log").mockImplementation(() => {});
      expect(
        await main(["--mock", "--games", "--only=1,7"], {}, { folder, pollMs: 5, openTrials: trials.open, request }),
      ).toBe(0);
      expect(request).not.toHaveBeenCalled();
      expect(trials.closed()).toBe(true);
      expect(trials.pages).toHaveLength(2);
      expect(trials.pages[0]).toContain("<canvas");
      const [games] = await readdir(folder);
      const names = await readdir(path.join(folder, games ?? ""));
      expect(names.toSorted()).toEqual(["01", "01.md", "07", "07.md", "summary.md"]);
      const summary = await readFile(path.join(folder, games ?? "", "summary.md"), "utf8");
      expect(summary).toContain(`| 1 | ${gameAsks[0]} | done |`);
      expect(summary).toContain(`| 7 | ${gameAsks[6]} | done |`);
      expect(summary).toContain("| 1/1 | 0 | 1 | あり |");
      const full = await readFile(path.join(folder, games ?? "", "01.md"), "utf8");
      expect(full).toContain("最後に何もせず待った間、画面は止まっていました。");
      const printed = said.mock.calls.map((call) => call.join(" ")).join("\n");
      expect(printed).toContain('"checked": true');
      expect(printed).not.toContain(gameAsks[0]);
    });

    it("--before では、途中の様子を渡さず、報告の前の確かめもしない。上限を超えそうなら、次の頼みをしない", async () => {
      const trials = fakeTrials();
      vi.spyOn(console, "log").mockImplementation(() => {});
      expect(
        await main(["--mock", "--games", "--before", "--only=1"], {}, { folder, pollMs: 5, openTrials: trials.open }),
      ).toBe(0);
      const [games] = await readdir(folder);
      expect(games).toMatch(/-before$/u);
      const full = await readFile(path.join(folder, games ?? "", "01.md"), "utf8");
      expect(full).not.toContain("途中の様子");
      expect(full).toContain("「はじめる」を押して、数秒あとの画面");
      const summary = await readFile(path.join(folder, games ?? "", "summary.md"), "utf8");
      expect(summary).toContain("| なし |");

      // 1回の頼みの上限（0.05ドル）より少ない上限では、1つも頼まない。
      expect(
        await main(["--mock", "--games", "--budget=0.01"], {}, { folder, pollMs: 5, openTrials: fakeTrials().open }),
      ).toBe(1);
      expect(await main(["--games", "--budget=x", "--mock"], {}, { folder })).toBe(1);
    });
  });
});
