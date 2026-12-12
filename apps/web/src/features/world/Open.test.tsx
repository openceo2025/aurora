import { act, fireEvent, render, screen } from "@testing-library/react";
import { StaffFileView, staffPageSandbox } from "@aurora/contracts";
import { describe, expect, it, vi } from "vitest";
import { Document } from "./Document.tsx";
import { Open, type FileSource, type OpenedWork } from "./Open.tsx";
import type { Keeper, KeptState } from "./kept.ts";
import { fileUrl, firstFile, nameOf, pageUrl, saveUrl } from "./open.ts";

// できたものを開く画面（T-101）。何を先に開くか、枠の属性、版の替わり方。

const workId = "3b3b3b3b-0000-4000-8000-000000000001";
const file = (path: string, version = 1, minute = 0) =>
  StaffFileView.parse({
    workId,
    path,
    version,
    chars: 10,
    updatedAt: `2026-12-12T03:${String(minute).padStart(2, "0")}:00.000Z`,
  });
const work: OpenedWork = {
  id: workId,
  title: "指で遊べる小さなゲームを作って",
  released: false,
  working: false,
  asking: false,
  files: [file("メモ.md"), file("ゲーム.html", 2)],
  runs: [],
};

function show(initial: Partial<OpenedWork> = {}, source?: FileSource) {
  const onTalk = vi.fn<(words?: string) => void>(),
    onRelease = vi.fn<() => void>();
  const element = (changes: Partial<OpenedWork>) => (
    <Open work={{ ...work, ...changes }} agent="澪" onTalk={onTalk} onRelease={onRelease} source={source} />
  );
  const view = render(element(initial));
  return { onTalk, onRelease, rerender: (changes: Partial<OpenedWork>) => view.rerender(element(changes)) };
}
const frame = () => screen.getByTitle<HTMLIFrameElement>("ゲーム.html");

describe("先に開くものと、呼び方", () => {
  it("動くもの、文書、そのほかの順。同じ種類なら、本体らしい名前、浅い場所、新しいもの", () => {
    const first = (...files: StaffFileView[]) => firstFile(files)?.path;
    expect(first(file("本文.md", 1, 9), file("遊び.html"), file("表.csv"))).toBe("遊び.html");
    expect(first(file("別.html", 1, 9), file("index.html"))).toBe("index.html");
    expect(first(file("古い/a.html", 1, 9), file("b.html"))).toBe("b.html");
    expect(first(file("a.md"), file("b.md", 1, 5))).toBe("b.md");
    // 端末から取り込んだ作品は、メモではなく本文。
    expect(first(file("メモ.md", 1, 9), file("本文.md"))).toBe("本文.md");
    expect(first()).toBeUndefined();
  });

  it("そのものの名前で呼び、見分けられなければファイルの名前で呼ぶ", () => {
    const page = file("作品/index.html");
    expect(nameOf(page, "星を集めるゲーム", [])).toBe("ゲーム");
    expect(nameOf(page, "割り勘", [{ ask: "割り勘のアプリがほしい" }])).toBe("アプリ");
    expect(nameOf(page, "星", [{ ask: "もっと速く" }])).toBe("index.html");
    expect(nameOf(file("案内.md"), "ゲームの案内", [])).toBe("文書");
    expect(nameOf(file("表/予算.csv"), "予算", [])).toBe("予算.csv");
  });

  it("ファイルの場所は、名前と版を入れて作る", () => {
    const one = file("案内/朝市 & 夜市.html", 3);
    const query = "path=%E6%A1%88%E5%86%85%2F%E6%9C%9D%E5%B8%82+%26+%E5%A4%9C%E5%B8%82.html&v=3";
    expect(pageUrl(one)).toBe(`/api/staff/works/${workId}/page?${query}`);
    expect(fileUrl(one)).toBe(`/api/staff/works/${workId}/file?${query}`);
    expect(saveUrl(one)).toBe(`/api/staff/works/${workId}/file?${query}&download=1`);
  });
});

describe("開く画面", () => {
  it("ゲームは、本体から切り離した枠で動かし、保存・街に出す・直してもらうを出す", () => {
    const { onTalk, onRelease } = show();
    expect(frame().getAttribute("sandbox")).toBe(staffPageSandbox);
    expect(frame().getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame().getAttribute("src")).toBe(pageUrl(file("ゲーム.html", 2)));
    expect(screen.getByRole("status").textContent).toBe("ゲーム2版目");
    const save = screen.getByRole("link", { name: "端末に保存" });
    expect([save.getAttribute("href"), save.getAttribute("download")]).toEqual([
      saveUrl(file("ゲーム.html", 2)),
      "ゲーム.html",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "街に出す" }));
    expect(onRelease).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "澪に直してもらう" }));
    expect(onTalk).toHaveBeenCalledTimes(1);
  });

  it("作業している間は開いたときの版のまま、終わったら新しい版にする", () => {
    const { rerender } = show({ working: true });
    const newer = [file("メモ.md"), file("ゲーム.html", 3)];
    rerender({ working: true, files: newer });
    expect(frame().getAttribute("src")).toContain("v=2");
    expect(screen.getByRole("status").textContent).toContain("澪が作業しています");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "街に出す" }).disabled).toBe(true);
    rerender({ working: false, files: newer });
    expect(frame().getAttribute("src")).toContain("v=3");
  });

  it("はじめての作品は、できたところから出す", () => {
    const { rerender } = show({ working: true, files: [] });
    expect(screen.getByText("できあがると、ここに出ます。")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "街に出す" })).toBeNull();
    rerender({ working: true, files: [file("ゲーム.html")] });
    expect(frame().getAttribute("src")).toContain("v=1");
  });

  it("ほかのファイルを一覧から開く。文書は読み、読めなければ、もう一度読める", async () => {
    let fail = true;
    const text = vi.fn<FileSource["text"]>(async () => {
      if (fail) throw new Error("切れた");
      return "# 遊び方\n\n- 指で動かす";
    });
    show({ released: true }, { page: () => ({ srcDoc: "" }), save: () => "#", text });
    expect(screen.queryByRole("button", { name: "街に出す" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "ほかのファイル" }));
    fireEvent.click(screen.getByRole("button", { name: /^メモ\.md/ }));
    expect(await screen.findByText("うまく読めませんでした。")).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "もう一度読む" }));
    expect(await screen.findByRole("heading", { name: "遊び方" })).toBeTruthy();
    expect(screen.getByRole("listitem").textContent).toBe("指で動かす");
  });
});

describe("アプリに書いたことを残す（T-119）", () => {
  function setup(first: KeptState = "saved") {
    let state = first;
    let tell: () => void = () => undefined;
    const keeper = {
      put: vi.fn<Keeper["put"]>(),
      erase: vi.fn<Keeper["erase"]>(async () => undefined),
      state: () => state,
      subscribe(listener: () => void) {
        const before = tell;
        tell = () => (before(), listener());
        return () => undefined;
      },
      flush: () => undefined,
    };
    const element = (version: number) => (
      <Open work={{ ...work, files: [file("ゲーム.html", version)] }} agent="澪" onRelease={vi.fn()} keeper={keeper} />
    );
    const view = render(element(2));
    const turn = (next: KeptState) =>
      act(() => {
        state = next;
        tell();
      });
    return { keeper, turn, update: (version: number) => view.rerender(element(version)) };
  }
  const entries = [["best", "<b>12</b>"]];
  const post = (source: Window | null, data: unknown) =>
    act(() => void window.dispatchEvent(new MessageEvent("message", { source, data })));

  it("いま開いている枠から来た、形の合うものだけを受ける", () => {
    const { keeper, update } = setup();
    const old = frame().contentWindow;
    for (const data of [
      null,
      "kept",
      { kind: "kept" },
      { kind: "other", entries },
      { kind: "kept", entries: [["a", 1]] },
    ])
      post(old, data);
    post(window, { kind: "kept", entries });
    post(null, { kind: "kept", entries });
    expect(keeper.put).not.toHaveBeenCalled();
    post(old, { kind: "kept", entries });
    expect(keeper.put.mock.calls).toEqual([[workId, entries]]);
    update(3);
    post(old, { kind: "kept", entries });
    expect(keeper.put).toHaveBeenCalledTimes(1);
    post(frame().contentWindow, { kind: "kept", entries });
    expect(keeper.put).toHaveBeenCalledTimes(2);
  });

  it("つながらないときは知らせる。送り残しがある間は、古い中身で開かない", () => {
    const { turn, update } = setup();
    turn("waiting");
    expect(screen.getByRole("status").textContent).toContain("まだ保存できていません");
    expect(frame()).toBeTruthy();
    update(3);
    expect(screen.queryByTitle("ゲーム.html")).toBeNull();
    turn("saved");
    expect(frame().getAttribute("src")).toContain("v=3");
    expect(screen.getByRole("status").textContent).toBe("ゲーム3版目");
  });

  it("書いたことは、1回確かめてから消し、はじめから開き直す。消せなければ知らせる", async () => {
    const { keeper } = setup();
    const before = frame();
    const ask = () => fireEvent.click(screen.getByRole("button", { name: "書いたことを消す" }));
    ask();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(keeper.erase).not.toHaveBeenCalled();
    ask();
    keeper.erase.mockRejectedValueOnce(new Error("切れた"));
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    expect(await screen.findByText(/消せませんでした/)).toBeTruthy();
    expect(frame()).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(keeper.erase.mock.calls).toEqual([[workId], [workId]]);
    expect(frame()).not.toBe(before);
  });
});

describe("使っていて出たエラー（T-103）", () => {
  const broken = (message: string, line?: number) =>
    act(
      () =>
        void window.dispatchEvent(
          new MessageEvent("message", {
            source: frame().contentWindow,
            data: { kind: "error", error: { message, ...(line ? { line } : {}) } },
          }),
        ),
    );
  const fix = () => fireEvent.click(screen.getByRole("button", { name: "澪に直してもらう" }));

  it("短く知らせ、押すと、エラーの文を添えた頼みを渡す。勝手には渡さない", () => {
    const { onTalk, rerender } = show();
    fix();
    expect(onTalk).toHaveBeenLastCalledWith(undefined);
    broken("ReferenceError: stars is\nnot defined", 24);
    broken("ReferenceError: stars is\nnot defined", 24);
    broken("<b>止まった</b>");
    expect(screen.getByRole("status").textContent).toBe("ゲームエラーが出ました");
    expect(onTalk).toHaveBeenCalledTimes(1);
    fix();
    expect(onTalk).toHaveBeenLastCalledWith(
      [
        "「ゲーム.html」を使っていたら、エラーが出ました。直してください。",
        "",
        "出たエラー：",
        "・ReferenceError: stars is not defined（2版目の24行目）",
        "・<b>止まった</b>",
      ].join("\n"),
    );
    // 直った版を開いたら、知らせは消える。
    rerender({ files: [file("ゲーム.html", 3)] });
    expect(screen.getByRole("status").textContent).toBe("ゲーム3版目");
    fix();
    expect(onTalk).toHaveBeenLastCalledWith(undefined);
  });

  it("エラーが続けて出ても、頼みは送れる長さに収まる", () => {
    const { onTalk } = show();
    for (let index = 0; index < 20; index++) broken(index + "あ".repeat(298), 1);
    fix();
    expect(onTalk.mock.lastCall?.[0]?.length).toBeLessThan(1100);
  });
});

describe("文書", () => {
  const html = (text: string) => render(<Document text={text} markdown />).container.innerHTML;

  it("見出し・箇条書き・表・引用・コードを読む形にする", () => {
    const out = html(
      "# 題\n本文の**太字**\n\n1. 一\n2. 二\n\n| 品 | 数 |\n|---|---|\n| 靴下 | 2 |\n\n> 引用\n\n```\na | b\n```",
    );
    for (const part of ["<h3>題</h3>", "<strong>太字</strong>", "<li>二</li>", "<td>靴下</td>", "引用</blockquote>"]) {
      expect(out).toContain(part);
    }
    expect(out).toContain("<pre>a | b</pre>");
  });

  it("書かれたタグは文字のまま出し、リンクは http と https だけにする", () => {
    const { container } = render(
      <Document text={'<img src=x onerror="x()"> [悪](javascript:x) [良](https://example.com/a)'} markdown />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://example.com/a"]);
  });

  it("どんな行でも、終わりまで読む", () => {
    const out = html("| 途中の表\n|---|\n- \n#\n```\n閉じない");
    expect(out).toContain("閉じない");
  });
});
