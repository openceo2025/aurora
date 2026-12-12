import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StaffFileView, StaffRunView, type Command, type StaffLogEntry } from "@aurora/contracts";
import { describe, expect, it, vi } from "vitest";
import type { Company } from "./game.ts";
import { Talk, type TalkWork, type WorkLink } from "./Talk.tsx";
import { plain } from "./talk.ts";

// 社員と話す画面（T-099）。様子ごとの表示と、送る命令。

const at = "2026-12-10T03:00:00.000Z";
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const work = uuid("3b3b3b3b", 1);
const run = (n: number) => uuid("5a5a5a5a", n);
const company: Company = { id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" };

function runOf(n: number, state: string, log: StaffLogEntry[], more: object = {}) {
  return StaffRunView.parse({
    id: run(n),
    companyId: "studio",
    workId: work,
    state,
    ask: n === 1 ? "朝市の案内を作って" : "写真の場所も入れて",
    reply: "",
    steps: [],
    log,
    startedAt: at,
    updatedAt: at,
    ...more,
  });
}
const question: StaffLogEntry = {
  kind: "question",
  text: "雰囲気はどれにしますか？",
  choices: ["明るく", "落ち着いて"],
  recommended: "明るく",
  expiresAt: "2026-12-10T03:02:00.000Z",
  at,
};

/** 港の画面の代わり。開いている作品を持ち、作品を替えると描き直す。 */
function Harbour({
  initial,
  runs,
  files,
  onOpen,
  ...props
}: Omit<Parameters<typeof Talk>[0], "workId" | "work"> & {
  initial: string | null;
  runs?: StaffRunView[];
  files?: StaffFileView[];
}) {
  const [workId, setWorkId] = useState(initial);
  const work: TalkWork | undefined = runs && workId !== null ? { title: "朝市の案内を作って", runs, files } : undefined;
  return (
    <Talk
      {...props}
      workId={workId}
      work={work}
      onOpen={(next) => {
        onOpen(next);
        setWorkId(next);
      }}
    />
  );
}

/** 話す画面を描く。send は通る（reject を渡すと、その一文で断る）。 */
function show({
  runs,
  workId = runs ? work : null,
  busy,
  previous,
  reject,
  files,
}: {
  runs?: StaffRunView[];
  files?: StaffFileView[];
  workId?: string | null;
  busy?: WorkLink;
  previous?: WorkLink;
  reject?: string;
}) {
  const sent: Command[] = [];
  const send = vi.fn(async (command: Command) => {
    sent.push(command);
    if (reject) throw new Error(reject);
  });
  const onOpen = vi.fn<(id: string | null) => void>();
  const onRead = vi.fn<(id: string) => void>();
  let n = 0;
  const props = {
    company,
    player: "汐見",
    initial: workId,
    busy,
    previous,
    send,
    onOpen,
    onRead,
    newId: () => uuid("9c9c9c9c", ++n),
  };
  const view = render(<Harbour {...props} runs={runs} files={files} />);
  return {
    sent,
    onOpen,
    onRead,
    unmount: view.unmount,
    /** 出来事が届いたあとの写しで描き直す。 */
    rerender: (next: StaffRunView[]) => view.rerender(<Harbour {...props} runs={next} files={files} />),
  };
}
const log = () => within(screen.getByRole("list", { name: "やりとり" }));

describe("社員と話す画面（T-099）", () => {
  it("新しい作品では、社員のひとことと頼む欄を出し、頼むとすぐ送っている言葉を出す", async () => {
    const { sent, onOpen } = show({ previous: { id: "old", title: "灯台の手紙" } });
    expect(
      log().getByText("汐見、今日は何を作りましょうか。まだ名前のないアイデアでも、聞かせてください。"),
    ).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("頼みを待っています");
    // たたき台をおまかせ。
    fireEvent.click(screen.getByRole("button", { name: "たたき台をおまかせ" }));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "頼みごと" }).value).toBe(
      "指で遊べる小さなゲームを作って",
    );
    // もう一度押すと、別の例になる。文書ばかりにしない。
    fireEvent.click(screen.getByRole("button", { name: "たたき台をおまかせ" }));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "頼みごと" }).value).toMatch(/アプリ/);

    fireEvent.change(screen.getByRole("textbox", { name: "頼みごと" }), { target: { value: "  朝市の案内を作って " } });
    fireEvent.click(screen.getByRole("button", { name: "澪に頼む" }));
    // 押したら、出来事を待たずに、作品を開き、送っている言葉を出す。
    expect(onOpen).toHaveBeenLastCalledWith(uuid("9c9c9c9c", 1));
    expect(log().getByText("朝市の案内を作って")).toBeTruthy();
    expect(log().getByText("送っています")).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "頼みごと" }).value).toBe("");
    await waitFor(() => expect(log().getByText("届きました")).toBeTruthy());
    expect(sent).toEqual([
      {
        type: "staff.ask",
        runId: uuid("9c9c9c9c", 2),
        workId: uuid("9c9c9c9c", 1),
        companyId: "studio",
        text: "朝市の案内を作って",
      },
    ]);
  });

  it("新しい作品から、前の作品を開ける", () => {
    const { onOpen } = show({ previous: { id: "old", title: "灯台の手紙" } });
    fireEvent.click(screen.getByRole("button", { name: "前の作品を開く" }));
    expect(onOpen).toHaveBeenCalledWith("old");
    // 開いた作品では、新しい作品に替えられる。
    expect(screen.getByRole("button", { name: "新しい作品を頼む" })).toBeTruthy();
  });

  it("断られたら、その一文を出し、書いた言葉と作品を戻す", async () => {
    const { onOpen } = show({ reject: "社員はいま別の頼みを進めています。終わるか、止めてから頼んでください。" });
    fireEvent.change(screen.getByRole("textbox", { name: "頼みごと" }), { target: { value: "朝市の案内を作って" } });
    fireEvent.click(screen.getByRole("button", { name: "澪に頼む" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "社員はいま別の頼みを進めています。終わるか、止めてから頼んでください。",
    );
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "頼みごと" }).value).toBe("朝市の案内を作って");
    expect(onOpen).toHaveBeenLastCalledWith(null);
    expect(log().queryByText("送っています")).toBeNull();
  });

  it("進めている間は、考えていること・道具・口を挟んだ言葉を古い順に出し、伝える・止めるを送る", async () => {
    const working = runOf(1, "working", [
      { kind: "thought", text: "まず、**作業場**のファイルを見ます。", at },
      { kind: "tool", tool: "list_files", ok: true, at },
      { kind: "said", text: "見出しは短めに", heard: true, at },
      { kind: "tool", tool: "write_file", path: "朝市の案内.md", ok: true, at },
      { kind: "tool", tool: "edit_file", path: "地図.md", ok: false, at },
      { kind: "said", text: "写真も", heard: false, at },
    ]);
    const { sent, rerender } = show({ runs: [working] });
    expect(screen.getByRole("status").textContent).toContain("作業しています");
    expect(
      log()
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "朝市の案内を作って",
      "まず、作業場のファイルを見ます。",
      "ファイルの一覧を見た",
      "見出しは短めに届きました",
      "「朝市の案内.md」を書いた",
      "「地図.md」を直せなかった",
      "写真も次の手で伝えます",
    ]);
    // 進めている間は、頼む欄ではなく、伝える欄。
    expect(screen.queryByRole("textbox", { name: "頼みごと" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "伝えること" }), { target: { value: "地図も入れて" } });
    fireEvent.click(screen.getByRole("button", { name: "伝える" }));
    expect(log().getByText("地図も入れて")).toBeTruthy();
    await waitFor(() => expect(sent).toEqual([{ type: "staff.say", runId: run(1), text: "地図も入れて" }]));
    // 出来事で言葉が届いたら、送っている言葉は消え、写しの側で出す。
    rerender([{ ...working, log: [...working.log, { kind: "said", text: "地図も入れて", heard: false, at }] }]);
    expect(log().getAllByText("地図も入れて")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "止める" }));
    expect(screen.getByRole("button", { name: "止めています" })).toBeTruthy();
    await waitFor(() => expect(sent.at(-1)).toEqual({ type: "staff.stop", runId: run(1) }));
  });

  it("質問には、選ぶ・おまかせ・書いて答えるで答え、おすすめに印を付ける", async () => {
    const asking = runOf(1, "working", [{ kind: "thought", text: "1つだけ聞きます。", at }, question]);
    const { sent, rerender } = show({ runs: [asking] });
    expect(screen.getByRole("status").textContent).toContain("質問の答えを待っています");
    const card = within(log().getByText("雰囲気はどれにしますか？").closest("li")!);
    expect(card.getByText("澪からの質問")).toBeTruthy();
    expect(card.getByRole("button", { name: "明るく（おすすめ）" })).toBeTruthy();
    expect(card.getByText("答えがなければ、12:02におすすめで進めます")).toBeTruthy();

    fireEvent.click(card.getByRole("button", { name: "落ち着いて" }));
    expect(card.getByText("「落ち着いて」で答えています")).toBeTruthy();
    await waitFor(() => expect(sent).toEqual([{ type: "staff.answer", runId: run(1), text: "落ち着いて" }]));
    rerender([{ ...asking, log: [asking.log[0]!, { ...question, answer: { text: "落ち着いて", by: "owner", at } }] }]);
    expect(log().getByText("「落ち着いて」を選びました")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "おまかせ" })).toBeNull();
    // 答えたあとは、伝える欄に戻る。
    expect(screen.getByRole("textbox", { name: "伝えること" })).toBeTruthy();
  });

  it("質問には、おまかせでも、書いても答えられる。断られたら、選び直せる", async () => {
    const asking = runOf(1, "working", [question]);
    const first = show({ runs: [asking], reject: "答えを待っている質問はありません。" });
    fireEvent.click(screen.getByRole("button", { name: "おまかせ" }));
    expect(screen.getByText("おまかせで答えています")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toBe("答えを待っている質問はありません。");
    expect(first.sent).toEqual([{ type: "staff.answer", runId: run(1) }]);
    // 断られたら、選択肢に戻る。
    expect(screen.getByRole("button", { name: "おまかせ" })).toBeTruthy();
    first.unmount();

    const { sent } = show({ runs: [asking] });
    fireEvent.change(screen.getByRole("textbox", { name: "答え" }), { target: { value: " 夜市の雰囲気 " } });
    fireEvent.click(screen.getByRole("button", { name: "答える" }));
    expect(screen.getByText("「夜市の雰囲気」で答えています")).toBeTruthy();
    await waitFor(() => expect(sent).toEqual([{ type: "staff.answer", runId: run(1), text: "夜市の雰囲気" }]));
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "答え" }).value).toBe("");
  });

  it("報告は文で見せ、続きを同じ作品に頼める。新しい作品・作品を開くもある", async () => {
    const done = runOf(1, "done", [{ ...question, answer: { text: "明るく", by: "omakase", at } }], {
      reply: "## 朝市の案内\n**見出し**を短くしました。\n- 地図を足した\n* 時間を書いた",
    });
    const { sent, onOpen, onRead } = show({ runs: [done] });
    expect(screen.getByRole("status").textContent).toContain("報告しました");
    const report = log().getByText(/見出しを短くしました。/);
    expect(report.textContent).toBe("澪の報告朝市の案内\n見出しを短くしました。\n・地図を足した\n・時間を書いた");
    expect(log().getByText("おまかせしました（おすすめの「明るく」）")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "作品を開く" }));
    expect(onRead).toHaveBeenCalledWith(work);
    fireEvent.change(screen.getByRole("textbox", { name: "頼みごと" }), { target: { value: "写真の場所も入れて" } });
    fireEvent.click(screen.getByRole("button", { name: "澪に頼む" }));
    await waitFor(() =>
      expect(sent).toEqual([
        {
          type: "staff.ask",
          runId: uuid("9c9c9c9c", 1),
          workId: work,
          companyId: "studio",
          text: "写真の場所も入れて",
        },
      ]),
    );
    // 続きの頼みは、作品を替えない。
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "新しい作品を頼む" }));
    expect(onOpen).toHaveBeenCalledWith(null);
  });

  it("止めた・失敗は社員の一文で伝え、失敗の符号は見せない。もう一度頼むと、同じ頼みを同じ作品に送る", async () => {
    const stopped = runOf(1, "stopped", [{ kind: "said", text: "英語でも", heard: false, at }], { stopReason: "user" });
    const { sent, rerender } = show({ runs: [stopped] });
    expect(log().getByText("ここで手を止めました。続きは、また頼んでください。")).toBeTruthy();
    expect(log().getByText("届く前に終わりました")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("手を止めました");

    rerender([runOf(1, "failed", [], { failure: "provider_failed" })]);
    expect(log().getByText("途中でうまく進められませんでした。もう一度頼んでください。")).toBeTruthy();
    expect(screen.queryByText(/provider_failed/)).toBeNull();
    rerender([runOf(1, "stopped", [], { stopReason: "limit" })]);
    expect(log().getByText(/決められた手数を使い切ったので/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "もう一度頼む" }));
    await waitFor(() =>
      expect(sent).toEqual([
        {
          type: "staff.ask",
          runId: uuid("9c9c9c9c", 1),
          workId: work,
          companyId: "studio",
          text: "朝市の案内を作って",
        },
      ]),
    );
  });

  it("報告から、できたものを1回で開ける。進めている間も、いまのものを開ける（T-101）", () => {
    const files = [
      StaffFileView.parse({ workId: work, path: "ゲーム.html", version: 2, chars: 100, updatedAt: at }),
      StaffFileView.parse({ workId: work, path: "メモ.md", version: 1, chars: 10, updatedAt: at }),
    ];
    const asked = { ask: "指で遊べる小さなゲームを作って" };
    const done = runOf(1, "done", [], { ...asked, reply: "ゲーム.html を作りました。" });
    const { onRead, rerender } = show({ runs: [done], files });
    fireEvent.click(log().getByRole("button", { name: "ゲームを開く" }));
    expect(onRead).toHaveBeenCalledWith(work);
    rerender([done, runOf(2, "working", [])]);
    expect(log().queryByRole("button", { name: "ゲームを開く" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "いまのゲームを開く" }));
    expect(onRead).toHaveBeenCalledTimes(2);
  });

  it("同じ社員がほかの作品を進めていれば、頼めないことと、その作品を開く口を出す", () => {
    const { onOpen, sent } = show({ workId: null, busy: { id: "busy", title: "運河の地図" } });
    expect(screen.getByText("澪は「運河の地図」を進めています。終わってから頼めます。")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "その作品を開く" }));
    expect(onOpen).toHaveBeenCalledWith("busy");
    expect(sent).toEqual([]);
  });

  it("新しいものが来たら、やりとりを下まで送る", () => {
    const { rerender } = show({ runs: [runOf(1, "working", [])] });
    const list = screen.getByRole("list", { name: "やりとり" });
    Object.defineProperty(list, "scrollHeight", { configurable: true, value: 900 });
    act(() => rerender([runOf(1, "working", [{ kind: "thought", text: "書きます。", at }])]));
    expect(list.scrollTop).toBe(900);
  });
});

describe("社員の文を、画面で読む文にする", () => {
  it("強調と見出しの印を外し、箇条書きの印を「・」にする。改行は保つ", () => {
    expect(plain("# 見出し\r\n本文の**強調**と__下線__\n  - 字下げの項目\n+ 項目\n\n終わり")).toBe(
      "見出し\n本文の強調と下線\n  ・字下げの項目\n・項目\n\n終わり",
    );
    // 行の途中の # や、かけ算の * はそのまま。
    expect(plain("色は #fff。2 * 3 = 6")).toBe("色は #fff。2 * 3 = 6");
  });

  it("動かして確かめている間は、動いている枠を小さく見せ、結果をやりとりに出す（T-103）", async () => {
    const trial = (n: number, state: "running" | "tried" | "unseen", errors = 0): StaffLogEntry => ({
      kind: "trial",
      trial: n,
      path: "ゲーム.html",
      version: n,
      state,
      errors,
      at,
    });
    const { sent, rerender } = show({ runs: [runOf(1, "working", [trial(1, "tried", 1), trial(2, "running")])] });
    expect(screen.getByRole("status").textContent).toContain("動かして確かめています");
    expect(log().getByText("「ゲーム.html」を動かすと、エラーが1つ出た")).toBeTruthy();
    expect(log().getByText("「ゲーム.html」を動かしている")).toBeTruthy();
    const frame = screen.getByTitle<HTMLIFrameElement>("ゲーム.htmlを試しに動かす枠");
    const look = { text: "星ひろい", buttons: [] };
    act(
      () =>
        void window.dispatchEvent(
          new MessageEvent("message", {
            source: frame.contentWindow,
            data: { kind: "tried", opened: look, after: look },
          }),
        ),
    );
    expect(sent).toEqual([
      { type: "staff.tried", runId: run(1), trial: 2, report: { errors: [], screens: { opened: look, after: look } } },
    ]);
    rerender([runOf(1, "working", [trial(1, "unseen"), trial(2, "tried")])]);
    expect(screen.queryByTitle("ゲーム.htmlを試しに動かす枠")).toBeNull();
    expect(log().getByText("「ゲーム.html」を動かして確かめられなかった")).toBeTruthy();
    expect(log().getByText("「ゲーム.html」を動かした。エラーは出なかった")).toBeTruthy();
    rerender([runOf(1, "stopped", [trial(1, "running")], { stopReason: "user" })]);
    expect(log().getByText("「ゲーム.html」を動かす前に終わった")).toBeTruthy();
  });
});
