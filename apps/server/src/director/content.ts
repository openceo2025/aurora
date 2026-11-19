import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BannedFile,
  BeatsFile,
  BondFile,
  EmotionsFile,
  FirstSessionFile,
  FrontId,
  OutfitsFile,
  SituationsFile,
  SpriteCatalogue,
  SpritesFile,
  type Beat,
} from "@aurora/contracts";
import { parseDirectorTemplate } from "@aurora/core";

const rootDirectory = fileURLToPath(new URL("../../../../content/", import.meta.url));

async function readJson(root: string, file: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(root, file), "utf8"));
}

export async function loadDirectorContent(root = rootDirectory) {
  const [bond, situations, emotions, outfits, banned, sprites, template, crisisFile, fronts] = await Promise.all([
    readJson(root, "bond.json").then(BondFile.parse),
    readJson(root, "situations.json").then(SituationsFile.parse),
    readJson(root, "emotions.json").then(EmotionsFile.parse),
    readJson(root, "outfits.json").then(OutfitsFile.parse),
    readJson(root, "prompts/director/banned.json").then(BannedFile.parse),
    readJson(root, "sprites.json").then(SpritesFile.parse),
    readFile(path.join(root, "prompts/director/system.md"), "utf8").then(parseDirectorTemplate),
    readFile(path.join(root, "safety/crisis.md"), "utf8"),
    Promise.all(
      FrontId.options.map(async (front) => {
        const directory = path.join("fronts", front, "beats");
        const files = (await readdir(path.join(root, directory))).filter((file) => file.endsWith(".json")).sort();
        const groups = await Promise.all(
          files.map((file) => readJson(root, path.join(directory, file)).then(BeatsFile.parse)),
        );
        const script = FirstSessionFile.parse(
          await readJson(root, path.join("fronts", front, "first-session", "lines.json")),
        );
        const beats = groups.flat();
        if (script.front !== front || beats.some((beat) => beat.front !== front))
          throw new Error("場面の入口が一致しません。");
        return { front, beats, script };
      }),
    ),
  ]);

  const catalogue = SpriteCatalogue.parse({ emotions: emotions.emotions, sprites: sprites.sprites });
  const beatMap = new Map<string, Beat>();
  const knownActs = new Set(situations.userActs.map(({ id }) => id));
  const knownEmotions = new Set(emotions.emotions.map(({ id }) => id));
  if (
    !situations.userActs.some(({ id }) => id === "crisis") ||
    !situations.userActs.some(({ id }) => id === "none") ||
    !emotions.emotions.some(({ id }) => id === "neutral")
  ) {
    throw new Error("ふるまいに必要な感情・発言の種類がありません。");
  }
  for (const { beats, script } of fronts) {
    for (const beat of beats) {
      if (beatMap.has(beat.id)) throw new Error("場面のIDが重なっています。");
      if ([beat.when?.userAct ?? []].flat().some((act) => !knownActs.has(act)))
        throw new Error("場面の発言の種類が正しくありません。");
      beatMap.set(beat.id, beat);
    }
    if (
      [...script.lines, ...beats.flatMap(({ scripted }) => scripted)].some((line) => !knownEmotions.has(line.emotion))
    ) {
      throw new Error("台本の感情が正しくありません。");
    }
  }
  const crisis = crisisFile.match(/```text\r?\n([\s\S]*?)\r?\n```/u)?.[1]?.trim();
  if (!crisis) throw new Error("危機の定型文が見つかりません。");
  return {
    bond,
    situations,
    emotions: emotions.emotions,
    outfits,
    banned,
    catalogue,
    template,
    crisis,
    beats: [...beatMap.values()],
    scripts: new Map(fronts.map(({ front, script }) => [front, script])),
  };
}
export type DirectorContent = Awaited<ReturnType<typeof loadDirectorContent>>;
