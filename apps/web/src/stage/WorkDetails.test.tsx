import { WorkView } from "@aurora/contracts";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorkDetails } from "./WorkDetails.tsx";

const url = "https://works.example/works/1";
const tally = { views: 0, likes: 0, buys: 0 };
const work = WorkView.parse({
  id: "11111111-0000-4000-8000-000000000001",
  homeId: "11111111-0000-4000-8000-000000000002",
  recipeId: "story",
  title: "雨の駅",
  viewer: "reader",
  parts: [],
  agentIds: [],
  state: "released",
  completedAt: "2026-11-21T00:00:00Z",
  residents: tally,
  humans: tally,
  coins: 0,
  publicUrl: url,
});

afterEach(() => vi.unstubAllGlobals());

it("発表済みの作品のURLをコピーし、取り下げると共有を隠す", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const { rerender } = render(<WorkDetails work={work} reactions={[]} showResults={false} />);
  fireEvent.click(screen.getByRole("button", { name: "URLをコピー" }));
  expect(await screen.findByText("URLをコピーしました。")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(url);
  rerender(<WorkDetails work={{ ...work, state: "private" }} reactions={[]} showResults={false} />);
  expect(screen.queryByRole("button", { name: "URLをコピー" })).toBeNull();
});

it("コピーできないときは手動でコピーできる公開URLを表示する", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("許可なし"));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<WorkDetails work={work} reactions={[]} showResults={false} />);
  fireEvent.click(screen.getByRole("button", { name: "URLをコピー" }));
  expect(await screen.findByRole("textbox", { name: "公開URL" })).toHaveProperty("value", url);
});

it("発表済みでもURL未設定の作品では共有を表示しない", () => {
  render(<WorkDetails work={{ ...work, publicUrl: undefined }} reactions={[]} showResults={false} />);
  expect(screen.queryByRole("region", { name: "作品を共有" })).toBeNull();
});
