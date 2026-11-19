import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Entry } from "./Entry.tsx";
import { entryPreview, httpEntry, type EntryApi } from "./api.ts";

function show(api: EntryApi, preview = false) {
  render(
    <MemoryRouter>
      <Entry api={api} preview={preview} />
    </MemoryRouter>,
  );
}

describe("ログインの入口", () => {
  it("招待、18歳以上の申告と同意、ログアウトを同じ入口で進める", async () => {
    show(entryPreview(), true);
    fireEvent.click(await screen.findByRole("button", { name: "Google でログイン" }));
    const invite = await screen.findByRole("textbox", { name: /招待コード/ });
    fireEvent.change(invite, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "登録する" }));
    expect((await screen.findByRole("alert")).textContent).toBe("招待コードを確認してください。");
    fireEvent.change(invite, { target: { value: "おためし" } });
    fireEvent.click(screen.getByRole("button", { name: "登録する" }));
    const agree = await screen.findByRole<HTMLButtonElement>("button", { name: "同意して進む" });
    expect(agree.disabled).toBe(true);
    expect(screen.getByText("会話の内容を処理する国は米国です。")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "18歳以上です。" }));
    expect(agree.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "利用規約と国外での処理に同意します。" }));
    expect(agree.disabled).toBe(false);
    fireEvent.click(agree);
    expect(await screen.findByRole("heading", { name: "利用を始める準備ができました" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    expect(await screen.findByRole("button", { name: "Google でログイン" })).toBeTruthy();
  });

  it("同意は既存の命令の経路に、表示中の版とともに送る", async () => {
    const requests: unknown[] = [];
    let accepted = false;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/auth/entry") {
        return Response.json(
          accepted ? { step: "ready" } : { step: "consent", version: "trial-1.fingerprint", countries: ["米国"] },
        );
      }
      if (url === "/api/command" && init?.method === "POST" && typeof init.body === "string") {
        requests.push(JSON.parse(init.body));
        accepted = true;
        return Response.json({ ok: true });
      }
      throw new Error("予期しない要求");
    });
    try {
      show(httpEntry);
      fireEvent.click(await screen.findByRole("checkbox", { name: "18歳以上です。" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "利用規約と国外での処理に同意します。" }));
      fireEvent.click(screen.getByRole("button", { name: "同意して進む" }));
      expect(await screen.findByRole("heading", { name: "利用を始める準備ができました" })).toBeTruthy();
      expect(requests).toEqual([
        {
          commandId: expect.stringMatching(/^[0-9a-f-]{36}$/),
          command: { type: "profile.accept", adult: true, consentVersion: "trial-1.fingerprint" },
        },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("通信をやり直せて、設定で指定された処理国を表示する", async () => {
    const api = entryPreview();
    vi.spyOn(api, "read")
      .mockRejectedValueOnce(new Error())
      .mockResolvedValue({
        step: "consent",
        version: "trial-2",
        countries: ["米国", "日本"],
      });
    show(api);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(await screen.findByText("会話の内容を処理する国は米国、日本です。")).toBeTruthy();
  });
});
