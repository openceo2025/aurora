import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Balance,
  BottomSheet,
  Button,
  DialogueWindow,
  Loading,
  Notice,
  ProposalPicker,
  PurchaseConfirm,
  Screen,
  WorkCard,
} from "./components.tsx";
import { FeedbackProvider } from "./feedback.tsx";

describe("見た目の部品", () => {
  it("入口の配色と枠の上下を分ける", () => {
    const { container } = render(
      <Screen theme="ceo" header="上" footer={<Button variant="primary">進む</Button>}>
        舞台
      </Screen>,
    );
    expect(container.querySelector('[data-theme="ceo"] main')?.textContent).toBe("舞台");
    expect(screen.getByRole("button", { name: "進む" }).closest("footer")).toBeTruthy();
  });
  it("押す時だけ音と対応端末の振動を呼び、消音なら呼ばない", () => {
    const onSound = vi.fn(),
      onClick = vi.fn();
    const vibration = vi.fn();
    Object.defineProperty(navigator, "vibrate", { value: vibration, configurable: true });
    const { rerender } = render(
      <FeedbackProvider sound vibration onSound={onSound}>
        <Button onClick={onClick}>押す</Button>
      </FeedbackProvider>,
    );
    expect(onSound).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSound).toHaveBeenCalledWith("press");
    expect(vibration).toHaveBeenCalledWith(8);
    rerender(
      <FeedbackProvider sound={false} vibration={false} onSound={onSound}>
        <Button>押す</Button>
      </FeedbackProvider>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onSound).toHaveBeenCalledTimes(1);
    expect(vibration).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(navigator, "vibrate");
  });
  it("下の層はEscapeで閉じ、焦点を戻す", () => {
    function Example() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>開く</Button>
          <BottomSheet open={open} title="記録" onClose={() => setOpen(false)}>
            <Button>中の操作</Button>
          </BottomSheet>
        </>
      );
    }
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "開く" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "記録" });
    const close = within(dialog).getByRole("button", { name: "層を閉じる" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "中の操作" }));
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it("名前・台詞と顔あり／なし、はみ出す立ち絵を出せる", () => {
    const { rerender, container } = render(<DialogueWindow name="澄香" text="続きを見せます。" />);
    expect(screen.getByText("AIのつくり手")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    rerender(
      <DialogueWindow
        name="澄香"
        text="続きを見せます。"
        portrait={{ src: "/stand.webp", alt: "澄香" }}
        portraitMode="standing"
      />,
    );
    expect(screen.getByRole("img", { name: "澄香" }).getAttribute("src")).toBe("/stand.webp");
    expect(container.querySelector(".ui-dialogue-standing")).toBeTruthy();
  });
  it("残高はミリエネルギーを整数に丸めず、コインと分ける", () => {
    render(<Balance milliEnergy={12500} coins={1280} />);
    const balance = screen.getByLabelText("残高");
    expect(balance.textContent).toContain("12.5");
    expect(balance.textContent).toContain("1,280");
  });
  it("作品は人とAI住民の数字を別々に示す", () => {
    const open = vi.fn();
    render(<WorkCard title="雨あがり" human={2} residents={12} onOpen={open} />);
    expect(screen.getByText("人 2")).toBeTruthy();
    expect(screen.getByText("AI住民 12")).toBeTruthy();
    fireEvent.click(screen.getByRole("button"));
    expect(open).toHaveBeenCalledOnce();
  });
  it("提案3枚とおまかせは選択を通知し、勝手に処理しない", () => {
    const choose = vi.fn();
    render(
      <ProposalPicker
        proposals={[
          { id: "a", title: "歌", description: "言葉から", recommended: true },
          { id: "b", title: "絵", description: "景色から" },
          { id: "c", title: "物語", description: "記憶から" },
        ]}
        onSelect={choose}
      />,
    );
    expect(choose).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: /おまかせ/ }));
    expect(choose).toHaveBeenCalledWith("auto");
  });
  it("購入は明示した確認後だけ通知し、価格・個数・今月の合計を示す", () => {
    const confirm = vi.fn();
    render(
      <PurchaseConfirm
        open
        onClose={() => {}}
        onConfirm={confirm}
        item="ポストカード"
        unitPriceYen={120}
        quantity={2}
        monthlyTotalYen={480}
      />,
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText("￥240")).toBeTruthy();
    expect(screen.getByText("￥720")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "確認して進む" }));
    expect(confirm).toHaveBeenCalledOnce();
  });
  it("月の上限を超えた購入と処理中の二重操作を止める", () => {
    const confirm = vi.fn();
    const { rerender } = render(
      <PurchaseConfirm
        open
        onClose={() => {}}
        onConfirm={confirm}
        item="見本"
        unitPriceYen={500}
        quantity={1}
        monthlyTotalYen={9900}
      />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "確認して進む" }));
    expect(confirm).not.toHaveBeenCalled();
    rerender(
      <PurchaseConfirm
        open
        pending
        onClose={() => {}}
        onConfirm={confirm}
        item="見本"
        unitPriceYen={500}
        quantity={1}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "確認しています…" }).disabled).toBe(true);
  });
  it("知らせを閉じても残っている舞台を壊さない", () => {
    const dismiss = vi.fn();
    render(
      <>
        <p>作りかけ</p>
        <Notice kind="warning" onDismiss={dismiss}>
          接続が切れました
        </Notice>
      </>,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
    expect(dismiss).toHaveBeenCalledOnce();
    expect(screen.getByText("作りかけ")).toBeTruthy();
  });
  it("読み込み中も絵と説明を出す", () => {
    const { container } = render(<Loading label="準備しています" />);
    expect(screen.getByRole("status").textContent).toContain("準備しています");
    expect(container.querySelector(".ui-loading-art")).toBeTruthy();
  });
});
