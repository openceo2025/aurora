import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./AppRoutes.tsx";
// 経路の試験ではGPUを必要としない。Pixiの実描画は別のPlaywrightで確認する。
vi.mock("../diorama/renderer.ts", () => ({
  OfficeRenderer: class {
    destroy() {}
    setTime() {}
    setReduced() {}
    focus() {}
  },
}));

function at(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe("経路", () => {
  it("/ は、入口を出す", () => {
    at("/");
    expect(screen.getByRole("heading", { name: "Aurora" })).toBeTruthy();
  });

  it("知らない経路も、入口を出す", () => {
    at("/nothing/here");
    expect(screen.getByRole("heading", { name: "Aurora" })).toBeTruthy();
  });

  it("/lab は、試しの部屋へのリンクを並べる", () => {
    at("/lab");
    for (const href of ["/lab/entry", "/lab/stage", "/lab/office", "/lab/ui"]) {
      const link = screen.getAllByRole("link").find((element) => element.getAttribute("href") === href);
      expect(link, href).toBeTruthy();
    }
  });

  it("/lab/office は、事務所と試す操作を出す", async () => {
    at("/lab/office");
    expect(await screen.findByRole("heading", { name: "小さな制作室" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "箱庭の試し方を開く" })).toBeTruthy();
  });

  it("/lab/ui は、部品と二つの配色を試せる", async () => {
    at("/lab/ui");
    expect(await screen.findByRole("heading", { name: "見た目の部品の試しの部屋" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "見る部品" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "「率いる」の配色" })).toBeTruthy();
  });
  it("/lab/stage は、舞台と出会いの操作を出す", async () => {
    // 経路の試験は音声装置を使わない。再生自体はstage/voiceとブラウザで検査する。
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const view = at("/lab/stage");
    try {
      expect(await screen.findByRole("heading", { name: "ADVの舞台の試しの部屋" })).toBeTruthy();
      expect(screen.getByRole("button", { name: /会いにいく/ })).toBeTruthy();
      expect(screen.getByRole("button", { name: /場面を試す/ })).toBeTruthy();
    } finally {
      view.unmount();
      load.mockRestore();
      pause.mockRestore();
    }
  });

  it("全体の枠に包まれている", () => {
    const { container } = at("/");
    expect(container.querySelector(".app-frame")).toBeTruthy();
  });
});
