import {
  Command,
  HarbourImport,
  type HarbourRecordView,
  type StaffFileView,
  type StaffRunView,
  type WorldView,
} from "@aurora/contracts";
import type { EntryStatus } from "../entry/api.ts";
import { companyNameSchema, playerNameSchema, readName, type FileChange, type IslandFile } from "./files.ts";
import { newId } from "../../net/id.ts";
import { balance, type Company, type Move, type Town, type Work } from "./game.ts";
import { waitingQuestion } from "./talk.ts";

// サーバーの港（T-098）。ログインした利用者の港は、写し（/api/view）と出来事で動き、変えるときは命令を送る。
// 港の画面（Harbour.tsx）は端末の港と同じ形（Town）で描くので、ここで写しを Town に、操作を命令に読み替える。

/** 港の経路。device：端末の港。account：ログインの入口（/account）へ。view：写しを読んで決める。 */
export type HarbourRoute = "device" | "account" | "view";

/** ログインの状態から、港の経路を決める。状態を読めなければ（undefined）端末の港。 */
export function routeFor(entry: EntryStatus | undefined): HarbourRoute {
  if (!entry) return "device";
  if (entry.step === "login") return entry.available ? "account" : "device";
  return entry.step === "ready" ? "view" : "account";
}

/** 立ち絵の経路。版を付けるので、新しい絵になれば読み直す。 */
export const portraitUrl = (companyId: string, version: number) => `/api/harbour/portraits/${companyId}?v=${version}`;

/** 作品ごとの、社員の進み。 */
export interface OnlineWork {
  /** 社員が作業している。 */
  working: boolean;
  /** 社員が質問して、答えを待っている（T-099）。 */
  asking: boolean;
  /** 作品のファイル（最新の版）。開く画面（Open.tsx。T-101）が、これから中身を読む。 */
  files: StaffFileView[];
  /** 作品への頼み（古い順）。話す画面のやりとりは、これから作る（T-099）。 */
  runs: StaffRunView[];
}

/**
 * 写しから、港の画面の形（Town）と作品の進みを作る。会社を開く前は undefined。
 * 作品は社員の作品で、中身はファイル（開く画面が読む）。コインは写しの残高。
 */
export function harbourFromView(view: WorldView): { town: Town; works: Record<string, OnlineWork> } | undefined {
  const record = view.harbour?.record;
  if (record?.phase !== "harbour") return undefined;
  const staff = view.staff ?? { works: [], runs: [] };
  const companies: Company[] = record.companies.map(({ greeting, portrait, ...company }) => ({
    ...company,
    ...(greeting ? { greeting } : {}),
    ...(portrait ? { portrait: portraitUrl(company.id, portrait) } : {}),
  }));
  const works: Record<string, OnlineWork> = {};
  // 写しは新しい順。港の画面は古い順に持つ。
  const list = [...staff.works].reverse().map((work): Work => {
    const runs = staff.runs.filter(({ workId }) => workId === work.id);
    const latest = runs[0];
    works[work.id] = {
      working: latest?.state === "working",
      asking: waitingQuestion(latest) !== undefined,
      files: work.files,
      runs: [...runs].reverse(),
    };
    return {
      id: work.id,
      company: work.companyId,
      brief: runs.at(-1)?.ask ?? work.title,
      title: work.title,
      body: "",
      kind: "text",
      released: work.releasedAt !== undefined,
      notes: "",
      versions: [],
    };
  });
  return {
    town: {
      version: 2,
      companies,
      works: list,
      ledger: [{ id: "wallet", label: "いまの残高", amount: view.wallet.coins }],
      archive: record.furniture.includes("archive"),
      telescope: record.furniture.includes("telescope"),
      welcome: record.welcome,
    },
    works,
  };
}

/** 写しの記録を、序章の画面（Prologue）が読む形にする。会社を開いた記録は、港の画面で読む。 */
export function prologueFile(record: HarbourRecordView): IslandFile {
  const head = { token: "account", savedAt: record.updatedAt, player: record.player };
  if (record.phase === "arrival") return { ...head, phase: "arrival" };
  if (record.phase === "founding" && record.partner) return { ...head, phase: "founding", partner: record.partner };
  return { ...head, phase: "partners" };
}

/** 序章の操作を、サーバーの命令にする。名前は端末の記録と同じ決まりで確かめ、画面に出せる一文で断る。 */
export function commandForChange(change: FileChange): Command {
  switch (change.type) {
    case "start":
      return Command.parse({ type: "harbour.begin", player: readName(playerNameSchema, change.player) });
    case "listen":
      return Command.parse({ type: "harbour.listen" });
    case "choose":
      return Command.parse({ type: "harbour.choose", partner: change.partner });
    case "reconsider":
      return Command.parse({ type: "harbour.reconsider" });
    case "found":
      return Command.parse({ type: "harbour.found", name: readName(companyNameSchema, change.name) });
    case "rename":
      return Command.parse({ type: "harbour.rename", player: readName(playerNameSchema, change.player) });
    default:
      throw new Error("この操作は、アカウントの航海記録では使えません。");
  }
}

/** 港の画面の操作を、サーバーの命令にする。手で直すことと資料は、サーバーの港ではまだ使えない。 */
export function commandFor(move: Move, town: Town, id: () => string = newId): Command {
  switch (move.kind) {
    case "idea":
      return Command.parse({
        type: "staff.ask",
        runId: id(),
        workId: move.id,
        companyId: move.company,
        text: move.brief.trim(),
      });
    case "release":
      return Command.parse({ type: "staff.release", workId: move.id });
    case "build":
      return Command.parse({ type: "harbour.build", plot: move.id, name: move.name });
    case "tool":
      return Command.parse({ type: "harbour.place", item: move.id });
    case "greeted":
      return Command.parse({ type: "harbour.greeted" });
    case "custom": {
      // 立ち絵：選び直していなければ送らない（そのまま）。新しい絵は送る。外したら null。
      const current = town.companies.find((company) => company.id === move.id)?.portrait;
      const portrait =
        move.portrait === current
          ? undefined
          : move.portrait?.startsWith("data:")
            ? move.portrait
            : move.portrait === undefined && current !== undefined
              ? null
              : undefined;
      const greeting = move.greeting?.trim();
      return Command.parse({
        type: "harbour.customize",
        companyId: move.id,
        agent: move.agent,
        face: move.face,
        tone: move.tone,
        preference: move.preference.trim(),
        ...(greeting ? { greeting } : {}),
        ...(portrait !== undefined ? { portrait } : {}),
      });
    }
    case "edit":
    case "note":
      throw new Error("この港では、作品を手で直す画面はまだ使えません。");
  }
}

/**
 * 端末の記録を、取り込む形にする。以前の記録（legacy）は、画面で聞いた名前で送る。
 * 作品は新しい100まで、前の版は新しい20まで。立ち絵は含めない（取り込んだあとに portraitCommands で送る）。
 * 形が合わなければ投げる。
 */
export function importFrom(file: IslandFile, player?: string): HarbourImport {
  if (file.phase !== "legacy" && file.phase !== "harbour") {
    return HarbourImport.parse({
      player: file.player,
      phase: file.phase,
      ...(file.phase === "founding" ? { partner: file.partner } : {}),
      welcome: false,
      companies: [],
      furniture: [],
      coins: 0,
      works: [],
    });
  }
  const { town } = file;
  return HarbourImport.parse({
    player: file.phase === "legacy" ? player : file.player,
    phase: "harbour",
    welcome: town.welcome ?? false,
    companies: town.companies.map(({ id, name, agent, face, tone, preference, greeting }) => ({
      id,
      name,
      agent,
      face,
      tone,
      preference,
      ...(greeting ? { greeting } : {}),
    })),
    furniture: [...(town.archive ? ["archive"] : []), ...(town.telescope ? ["telescope"] : [])],
    coins: Math.min(Math.max(balance(town), 0), 1_000_000),
    works: town.works.slice(-100).map((work) => ({
      companyId: work.company,
      title: work.title,
      body: work.body,
      notes: work.notes,
      released: work.released,
      versions: work.versions.slice(-20),
    })),
  });
}

/** 取り込んだあとに、会社ごとに送る立ち絵（1回の命令を小さくするため、取り込みとは分ける）。 */
export function portraitCommands(file: IslandFile): Command[] {
  if (file.phase !== "legacy" && file.phase !== "harbour") return [];
  return file.town.companies.flatMap(({ id, agent, face, tone, preference, greeting, portrait }) =>
    portrait
      ? [
          Command.parse({
            type: "harbour.customize",
            companyId: id,
            agent,
            face,
            tone,
            preference: preference.trim(),
            ...(greeting?.trim() ? { greeting: greeting.trim() } : {}),
            portrait,
          }),
        ]
      : [],
  );
}
