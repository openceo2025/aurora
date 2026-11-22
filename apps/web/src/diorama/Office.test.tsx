import { WalletView, WorkView } from "@aurora/contracts";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import { defaultOffice } from "./data.ts";
import { OfficeEngine } from "./engine.ts";
import { Office } from "./Office.tsx";

vi.mock("./renderer.ts", () => ({
  OfficeRenderer: class {
    destroy() {}
    setTime() {}
    setReduced() {}
  },
}));

const id = "10000000-0000-4000-8000-000000000001";
const work = WorkView.parse({
  id,
  homeId: id,
  recipeId: "quiz",
  title: "診断",
  viewer: "page",
  parts: [{ id, kind: "html", mime: "text/html", url: "/media/example" }],
  agentIds: [id],
  state: "private",
  completedAt: "2026-11-22T00:00:00.000Z",
  residents: { views: 0, likes: 0, buys: 0 },
  humans: { views: 0, likes: 0, buys: 0 },
  coins: 0,
});
const wallet = WalletView.parse({
  milliEnergy: 4000,
  coins: 0,
  planId: "free",
  talksLeftToday: 1,
  voicedLinesLeftToday: 0,
});

it("箱庭は制作中、完成、発表で主ボタンを切り替える", () => {
  const engine = new OfficeEngine(defaultOffice, []);
  const onStart = vi.fn();
  const release = vi.fn();
  const arcadeUrl = "/home/arcade?work=" + id;
  const stage = (producing: boolean, piece?: WorkView) => (
    <MemoryRouter>
      <Office
        engine={engine}
        time="morning"
        onStart={onStart}
        onStats={() => undefined}
        production={{
          secretary: "H14",
          status: "制作室",
          wallet,
          work: piece,
          canStart: !producing,
          producing,
          arcadeUrl,
          release,
          busy: false,
        }}
      />
    </MemoryRouter>
  );
  const view = render(stage(true));
  expect(screen.getByRole("button", { name: "診断を制作中…" }).hasAttribute("disabled")).toBe(true);
  view.rerender(stage(false, work));
  expect(screen.queryByRole("button", { name: "秘書に診断を頼む" })).toBeNull();
  const play = screen.getByRole("button", { name: "完成した診断で遊ぶ" });
  expect(play.classList.contains("ui-button-primary")).toBe(true);
  fireEvent.click(play);
  fireEvent.click(screen.getByRole("button", { name: "ゲームセンターに発表" }));
  expect(release).toHaveBeenCalledOnce();
  view.rerender(stage(false, { ...work, state: "released" }));
  expect(screen.getByRole("dialog").querySelector("a")?.getAttribute("href")).toBe(arcadeUrl);
  expect(onStart).not.toHaveBeenCalled();
});
