import { MicroUsd } from "@aurora/contracts";
import { z } from "zod";

const name = z.string().min(1).max(180);
const script = z.string().min(1).max(20_000);
const optionalScript = z.string().max(20_000).optional();
const dimension = z.number().int().min(1).max(4096);
const seconds = z.number().positive().max(600);
const imageMime = z.enum(["image/png", "image/jpeg", "image/webp"]);
const bytes = z.instanceof(Uint8Array).refine((data) => data.length > 0 && data.length <= 4 * 1024 * 1024);
const picture = z.object({ bytes, mime: imageMime });
const audio = z.object({ bytes, mime: z.enum(["audio/wav", "audio/ogg", "audio/mpeg"]) });
const part = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: script }),
  picture.extend({ type: z.literal("image") }),
]);
const content = z.union([script, z.array(part).min(1).max(8)]);
/** モデルが呼んだ道具（T-096）。引数は、モデルが書いた JSON の文字列のまま（2万字のファイルを書く引数が入る）。 */
export const ToolCall = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(64),
  arguments: z.string().max(100_000),
});
const message = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content }),
  z
    .object({
      role: z.literal("assistant"),
      // 道具だけを呼んだ返事は、本文が空。
      content: z.union([z.string().max(20_000), z.array(part).min(1).max(8)]),
      toolCalls: z.array(ToolCall).min(1).max(16).optional(),
    })
    .refine(({ content: text, toolCalls }) => text !== "" || (toolCalls?.length ?? 0) > 0),
  // 道具の返事。ファイルを読んだ結果（2万字まで。絵文字は1字が2つに数えられる）と、その見出しが入る。
  z.object({ role: z.literal("tool"), toolCallId: z.string().min(1).max(200), content: z.string().max(50_000) }),
]);
const tool = z.object({
  name: z.string().regex(/^[a-z][a-z_]{0,63}$/),
  description: z.string().min(1).max(2000),
  parameters: z.record(z.string(), z.unknown()),
});
const textRequest = z.object({
  model: name,
  system: z.string().max(20_000),
  // 社員の頼みは、手数12回と、1回の返事の道具8つ分の発言を持つ（T-096）。
  messages: z.array(message).min(1).max(200),
  maxOutputTokens: z.number().int().min(1).max(8000),
  temperature: z.number().min(0).max(2).optional(),
  json: z.boolean().optional(),
  tools: z.array(tool).min(1).max(16).optional(),
});

export const GenerationRequest = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    route: z.enum(["house", "premium"]),
    request: textRequest,
  }),
  z.object({
    kind: z.literal("image"),
    request: z.object({
      model: name,
      prompt: script,
      width: dimension,
      height: dimension,
      references: z.array(picture).max(4).optional(),
      transparent: z.boolean().optional(),
      seed: z.number().int().optional(),
    }),
  }),
  z.object({
    kind: z.literal("music"),
    request: z.object({ model: name, prompt: script, lyrics: optionalScript, seconds }),
  }),
  z.object({
    kind: z.literal("speech"),
    request: z.object({ model: name, voice: name, text: script, style: optionalScript }),
  }),
  z.object({
    kind: z.literal("video"),
    request: z.object({
      frames: z.array(picture.extend({ seconds })).min(1).max(12),
      audio: audio.optional(),
      width: dimension,
      height: dimension,
    }),
  }),
]);
export type GenerationRequest = z.infer<typeof GenerationRequest>;

const media = z.object({
  bytes: z.instanceof(Uint8Array).refine((data) => data.length > 0 && data.length <= 32 * 1024 * 1024),
  mime: z.string(),
  width: dimension.optional(),
  height: dimension.optional(),
  seconds: seconds.optional(),
});

export const Output = z.object({
  content: media,
  cost: MicroUsd,
  text: z.string().optional(),
});
export type Output = z.infer<typeof Output>;

/** 道具を渡した文章の依頼の結果。置き場には、この JSON を保存する（T-096）。 */
export const ToolTurn = z.object({ text: z.string(), toolCalls: z.array(ToolCall) });
export type ToolTurn = z.infer<typeof ToolTurn>;

export function validMedia(kind: GenerationRequest["kind"], output: Output): boolean {
  const { mime, bytes } = output.content;
  const header = Buffer.from(bytes.subarray(0, 16));
  if (kind === "text") return typeof output.text === "string" && output.text.trim() !== "";
  if (kind === "image") {
    if (mime === "image/png") return header.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    if (mime === "image/jpeg") return header[0] === 255 && header[1] === 216 && header[2] === 255;
    return (
      mime === "image/webp" &&
      header.subarray(0, 4).toString() === "RIFF" &&
      header.subarray(8, 12).toString() === "WEBP"
    );
  }
  if (kind === "video") return mime === "video/mp4" && header.subarray(4, 8).toString() === "ftyp";
  if (mime === "audio/wav")
    return header.subarray(0, 4).toString() === "RIFF" && header.subarray(8, 12).toString() === "WAVE";
  if (mime === "audio/ogg") return header.subarray(0, 4).toString() === "OggS";
  return (
    mime === "audio/mpeg" &&
    (header.subarray(0, 3).toString() === "ID3" || (header[0] === 255 && ((header[1] ?? 0) & 224) === 224))
  );
}
