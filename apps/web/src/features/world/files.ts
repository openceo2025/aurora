import { z } from "zod";
import { applyMove, cast, castIds, newTown, releasedCount, townSchema, type Move, type Town } from "./game.ts";

export const slots = [1, 2, 3] as const;
export type Slot = (typeof slots)[number];
export const founders = castIds;
export type Founder = (typeof founders)[number];
const playerNameSchema = z
  .string()
  .trim()
  .min(1, "名前を入力してください。")
  .max(20, "名前は20文字までです。")
  .regex(/^[^\p{C}\r\n]+$/u, "名前に改行や制御文字は使えません。");
const companyNameSchema = z
  .string()
  .trim()
  .min(1, "会社の名前を入力してください。")
  .max(42, "会社名は42文字までです。");
const head = { token: z.string().min(1), savedAt: z.iso.datetime() };
const named = { ...head, player: playerNameSchema };
export const fileSchema = z.discriminatedUnion("phase", [
  z.object({ ...head, phase: z.literal("legacy"), town: townSchema }),
  z.object({ ...named, phase: z.literal("arrival") }),
  z.object({ ...named, phase: z.literal("partners") }),
  z.object({ ...named, phase: z.literal("founding"), partner: z.enum(founders) }),
  z.object({ ...named, phase: z.literal("harbour"), town: townSchema }),
]);
export type IslandFile = z.infer<typeof fileSchema>;
export type FileChange =
  | { type: "start"; player: string }
  | { type: "adopt"; player: string }
  | { type: "listen" }
  | { type: "choose"; partner: Founder }
  | { type: "reconsider" }
  | { type: "found"; name: string }
  | { type: "rename"; player: string }
  | { type: "work"; move: Move }
  | { type: "erase" };

export function scenery(town: Town) {
  if (town.companies.length >= 3)
    return { id: "restored", label: "灯りの戻った港", map: "/world/harbour.webp", chart: "/world/chart.webp" };
  if (town.companies.length >= 2)
    return { id: "mending", label: "修繕の始まった港", map: "/world/mending.webp", chart: "/world/mending-chart.webp" };
  if (releasedCount(town) > 0)
    return {
      id: "firstlight",
      label: "ギャラリーに灯りがともる港",
      map: "/world/firstlight.webp",
      chart: "/world/firstlight-chart.webp",
    };
  return { id: "weathered", label: "潮風に眠る港", map: "/world/weathered.webp", chart: "/world/weathered-chart.webp" };
}
function readName(schema: typeof playerNameSchema, value: string) {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? "名前を確認してください。");
  return result.data;
}
export function transition(
  current: IslandFile | null,
  expected: string | null,
  change: FileChange,
  now: string,
  newToken: string,
): IslandFile | null {
  if ((current?.token ?? null) !== expected)
    throw new Error("このファイルは別の画面で入れ替わりました。ファイルを選び直してください。");
  if (!current) {
    if (change.type === "start")
      return { phase: "arrival", token: newToken, savedAt: now, player: readName(playerNameSchema, change.player) };
  } else {
    const common = { token: current.token, savedAt: now };
    if (change.type === "erase") return null;
    if (current.phase === "legacy" && change.type === "adopt")
      return { ...common, phase: "harbour", player: readName(playerNameSchema, change.player), town: current.town };
    if (current.phase === "arrival" && change.type === "listen")
      return { ...common, phase: "partners", player: current.player };
    if (current.phase === "partners" && change.type === "choose")
      return { ...common, phase: "founding", player: current.player, partner: change.partner };
    if (current.phase === "founding" && change.type === "reconsider")
      return { ...common, phase: "partners", player: current.player };
    if (current.phase === "founding" && change.type === "found") {
      const town = newTown();
      town.welcome = true;
      const lead = town.companies[0]!;
      lead.name = readName(companyNameSchema, change.name);
      lead.face = current.partner;
      lead.agent = cast[current.partner].name;
      lead.tone = cast[current.partner].tone;
      return { ...common, phase: "harbour", player: current.player, town };
    }
    if (current.phase === "harbour" && change.type === "rename")
      return { ...current, ...common, player: readName(playerNameSchema, change.player) };
    if (current.phase === "harbour" && change.type === "work") {
      const town = applyMove(current.town, change.move);
      return town === current.town ? current : { ...current, town, savedAt: now };
    }
  }
  throw new Error("ファイルの進み具合が変わりました。もう一度開いてください。");
}
