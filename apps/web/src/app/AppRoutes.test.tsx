import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./AppRoutes.tsx";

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

  it.each([["/lab/office", "箱庭の試しの部屋"]])("%s は、「まだありません」を出す", async (path, title) => {
    at(path);
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(screen.getByText(/まだありません/)).toBeTruthy();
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
