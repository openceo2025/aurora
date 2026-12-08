import type { CallContext, Ports } from "@aurora/contracts";
import { MicroUsd } from "@aurora/contracts";
import { GenerationError } from "../jobs/types.ts";
import { Output, ToolTurn, type GenerationRequest } from "./requests.ts";

function textOutput(text: string, cost: number, mime: string): Output {
  return Output.parse({ text, cost, content: { bytes: Buffer.from(text, "utf8"), mime } });
}

/** 道具を渡した依頼の結果は、本文と呼んだ道具を1つの JSON にして保存する（T-096）。 */
function toolOutput(turn: ToolTurn, cost: number): Output {
  return textOutput(JSON.stringify(ToolTurn.parse(turn)), cost, "application/json");
}

export async function executeProvider(ports: Ports, input: GenerationRequest, context: CallContext): Promise<Output> {
  switch (input.kind) {
    case "text": {
      let result: Output | undefined;
      for await (const chunk of ports.text[input.route].stream(input.request, context)) {
        if (result) throw new Error("文章の応答が完了後も続きました。");
        if (chunk.type === "done") {
          const cost = MicroUsd.parse(chunk.usage.costMicroUsd);
          result = input.request.tools?.length
            ? toolOutput({ text: chunk.text, toolCalls: chunk.toolCalls ?? [] }, cost)
            : textOutput(chunk.text, cost, input.request.json ? "application/json" : "text/plain");
        }
      }
      if (!result) throw new Error("文章の応答に完了の印がありません。");
      return result;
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
