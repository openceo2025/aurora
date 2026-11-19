import type { CallContext, Ports } from "@aurora/contracts";
import { MicroUsd } from "@aurora/contracts";
import { GenerationError } from "../jobs/types.ts";
import { ModerationResult, Output, type GenerationRequest } from "./requests.ts";

function textOutput(text: string, cost: number, mime: string): Output {
  return Output.parse({ text, cost, content: { bytes: Buffer.from(text, "utf8"), mime } });
}

export async function executeProvider(ports: Ports, input: GenerationRequest, context: CallContext): Promise<Output> {
  switch (input.kind) {
    case "text": {
      let result: Output | undefined;
      for await (const chunk of ports.text[input.route].stream(input.request, context)) {
        if (result) throw new Error("文章の応答が完了後も続きました。");
        if (chunk.type === "done") {
          result = textOutput(
            chunk.text,
            MicroUsd.parse(chunk.usage.costMicroUsd),
            input.request.json ? "application/json" : "text/plain",
          );
        }
      }
      if (!result) throw new Error("文章の応答に完了の印がありません。");
      return result;
    }
    case "moderation": {
      const { usage, ...result } = ModerationResult.parse(await ports.moderation.check(input.request, context));
      return textOutput(JSON.stringify(result), usage.costMicroUsd, "application/json");
    }
    default: {
      const media =
        input.kind === "image"
          ? await ports.image.generate(input.request, context)
          : input.kind === "music"
            ? await ports.music.generate(input.request, context)
            : input.kind === "speech"
              ? await ports.speech.speak(input.request, context)
              : await ports.video.compose(input.request, context);
      return Output.parse({ content: media, cost: media.usage.costMicroUsd });
    }
  }
}

export function validateTextOutput(input: GenerationRequest, output: Output) {
  if (input.kind !== "text" || !input.request.json) return;
  try {
    const value: unknown = JSON.parse(output.text ?? "");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
  } catch {
    throw new GenerationError("provider_failed");
  }
}
