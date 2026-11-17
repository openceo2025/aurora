import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "./AppRoutes.tsx";
import { vi } from "vitest";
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
  it("/ は、入口（仮）を出す", () => {
    at("/");
    expect(screen.getByRole("heading", { name: "Aurora（仮）" })).toBeTruthy();
  });

  it("知らない経路も、入口を出す", () => {
    at("/nothing/here");
    expect(screen.getByRole("heading", { name: "Aurora（仮）" })).toBeTruthy();
  });

  it("/lab は、3つの試しの部屋へのリンクを並べる", () => {
    at("/lab");
    for (const href of ["/lab/stage", "/lab/office", "/lab/ui"]) {
      const link = screen.getAllByRole("link").find((element) => element.getAttribute("href") === href);
      expect(link, href).toBeTruthy();
    }
  });

  it.each([["/lab/stage", "ADVの舞台の試しの部屋"]])("%s は、「まだありません」を出す", async (path, title) => {
    at(path);
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(screen.getByText(/まだありません/)).toBeTruthy();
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

  it("全体の枠に包まれている", () => {
    const { container } = at("/");
    expect(container.querySelector(".app-frame")).toBeTruthy();
  });
});
