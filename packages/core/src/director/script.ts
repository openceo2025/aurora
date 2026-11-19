import type {
  Field,
  FirstSessionFile,
  FrontId,
  Gender,
  Personality,
  PersonalityId,
  ScriptedLine,
} from "@aurora/contracts";

export function firstSessionLines(
  file: FirstSessionFile,
  front: FrontId,
  personality: PersonalityId,
  scene: string,
  field?: Field,
) {
  if (file.front !== front) return [];
  return file.lines.filter(
    (line) =>
      line.personality === personality &&
      line.scene === scene &&
      (line.field === undefined || (front === "oshi" && line.field === field)),
  );
}

export interface ScriptIdentity {
  gender?: Gender;
  firstPerson?: Personality["firstPerson"];
  callName?: string;
  name?: string;
}

export function expandScript(line: ScriptedLine, identity: ScriptIdentity): string | undefined {
  const replacements: Readonly<Record<string, string | undefined>> = {
    i: identity.gender && identity.firstPerson?.[identity.gender],
    call: identity.callName,
    self: identity.name,
  };
  const text = line.text.replace(/\{([^{}]+)\}/g, (token, name: string) => replacements[name]?.trim() || token);
  return /[{}]/.test(text) ? undefined : text;
}
