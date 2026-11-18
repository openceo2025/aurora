// content/ のデータを読み、@aurora/contracts の型で検査する。
// 型にない決まり（番号の重複、存在しない番号への参照、住民の好みの偏り）も、ここで調べる。
// ファイルを読むのはこのパッケージの仕事。@aurora/core には置かない。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { ZodType, infer as ZodInfer } from "zod";
import {
  Agency,
  Beat,
  BeatsFile,
  BannedFile,
  BondFile,
  Economy,
  EmotionsFile,
  FirstSessionFile,
  Item,
  Look,
  Milestone,
  OutfitsFile,
  Persona,
  Personality,
  Place,
  Recipe,
  Relation,
  Resident,
  SituationsFile,
  SpriteCatalogue,
  SpritesFile,
  Studio,
} from "@aurora/contracts";
import {
  AgenciesFile,
  ItemsFile,
  MilestonesFile,
  PlacesFile,
  RelationsFile,
  ResidentsFile,
  StudiosFile,
} from "./files.ts";

/** 住民と品目で使う好みの札（票 T-013 の3）。足さない。 */
export const TASTE_TAGS = [
  "かわいい",
  "かっこいい",
  "泣ける",
  "笑える",
  "こわい",
  "不思議",
  "恋",
  "友情",
  "家族",
  "仕事",
  "日常",
  "冒険",
  "歴史",
  "未来",
  "動物",
  "食べ物",
  "音楽",
  "ゲーム",
  "学び",
  "癒やし",
  "刺激",
  "短い",
  "じっくり",
  "おしゃれ",
  "なつかしい",
] as const;

/** docs/05-catalogue.md の3の15品目。下書きの番号の一覧。 */
export const DRAFT_RECIPE_IDS = [
  "quiz",
  "minigame",
  "novel_game",
  "story",
  "picture_book",
  "manga4",
  "song",
  "bgm",
  "voice_drama",
  "illust",
  "sticker_set",
  "mv",
  "tool",
  "site",
  "post_kit",
] as const;

/** ファイル名と中身の組。 */
export interface NamedJson {
  readonly file: string;
  readonly data: unknown;
}

/** ほかの票が持つデータ。あれば読んで検査する。 */
export interface RawExtras {
  readonly emotions?: unknown;
  readonly bond?: unknown;
  readonly situations?: unknown;
  readonly outfits?: unknown;
  readonly sprites?: unknown;
  readonly relations?: unknown;
  readonly banned?: unknown;
  readonly personas: NamedJson[];
  readonly personalities: NamedJson[];
  readonly looks: NamedJson[];
  readonly beats: (NamedJson & { readonly front: string })[];
  readonly firstSessions: (NamedJson & { readonly front: string })[];
}

/** 読み込む前の、content/ の中身。 */
export interface RawContent {
  readonly studios: unknown;
  readonly agencies: unknown;
  readonly places: unknown;
  readonly residents: unknown;
  readonly items: unknown;
  readonly milestones: unknown;
  readonly economy: unknown;
  /** 本物の品目（content/recipes/<id>.json）。 */
  readonly recipes: NamedJson[];
  /** 下書き（content/recipes/_drafts/<id>.json）。 */
  readonly drafts: NamedJson[];
  readonly extras: RawExtras;
}

/** 検査に通った、ほかの票のデータ。 */
export interface Extras {
  emotions?: EmotionsFile;
  bond?: BondFile;
  situations?: SituationsFile;
  outfits?: OutfitsFile;
  sprites?: SpritesFile;
  relations: Relation[];
  personas: Persona[];
  personalities: Personality[];
  looks: Look[];
  beats: Beat[];
  firstSessions: FirstSessionFile[];
  banned?: BannedFile;
}

/** 検査に通った content/ のデータ。 */
export interface Content {
  studios: Studio[];
  agencies: Agency[];
  places: Place[];
  residents: Resident[];
  items: Item[];
  milestones: Milestone[];
  economy: Economy;
  recipes: Recipe[];
  drafts: Recipe[];
  /** places.json にある会場の番号。 */
  venues: string[];
  extras: Extras;
}

export type ContentResult = { ok: true; content: Content } | { ok: false; errors: string[] };

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

function jsonFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
}

function namedJson(dir: string): NamedJson[] {
  return jsonFiles(dir).map((file) => ({ file, data: readJson(path.join(dir, file)) }));
}

/** content/ を読み、JSON に直したものを返す。ファイルがないときは、その旨のエラーを投げる。 */
export function readContentRaw(contentDir: string): RawContent {
  const required = (relative: string): unknown => {
    const file = path.join(contentDir, relative);
    if (!existsSync(file)) throw new Error(`content/${relative} がありません`);
    return readJson(file);
  };
  const optional = (relative: string): unknown => {
    const file = path.join(contentDir, relative);
    return existsSync(file) ? readJson(file) : undefined;
  };

  const frontsDir = path.join(contentDir, "fronts");
  const fronts = existsSync(frontsDir)
    ? readdirSync(frontsDir)
        .filter((name) => statSync(path.join(frontsDir, name)).isDirectory())
        .sort()
    : [];
  const beats = fronts.flatMap((front) =>
    namedJson(path.join(frontsDir, front, "beats")).map((entry) => ({ ...entry, front })),
  );
  const firstSessions = fronts.flatMap((front) => {
    const relative = "first-session/lines.json";
    const file = path.join(frontsDir, front, relative);
    return existsSync(file) ? [{ file: relative, data: readJson(file), front }] : [];
  });

  return {
    studios: required("studios.json"),
    agencies: required("agencies.json"),
    places: required("places.json"),
    residents: required("residents.json"),
    items: required("items.json"),
    milestones: required("milestones.json"),
    economy: required("economy.json"),
    recipes: namedJson(path.join(contentDir, "recipes")),
    drafts: namedJson(path.join(contentDir, "recipes", "_drafts")),
    extras: {
      emotions: optional("emotions.json"),
      bond: optional("bond.json"),
      situations: optional("situations.json"),
      outfits: optional("outfits.json"),
      sprites: optional("sprites.json"),
      relations: optional("relations.json"),
      banned: optional("prompts/director/banned.json"),
      personas: namedJson(path.join(contentDir, "personas")),
      personalities: namedJson(path.join(contentDir, "personalities")),
      looks: namedJson(path.join(contentDir, "looks")),
      beats,
      firstSessions,
    },
  };
}

function parse<T extends ZodType>(errors: string[], label: string, schema: T, data: unknown): ZodInfer<T> | undefined {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  for (const issue of result.error.issues) {
    const where = issue.path.length > 0 ? issue.path.map((part) => String(part)).join(".") : "(全体)";
    errors.push(`${label} ${where}: ${issue.message}`);
  }
  return undefined;
}

function checkDuplicates<T extends { id: string }>(errors: string[], label: string, items: readonly T[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) errors.push(`${label}: 番号が重なっています：${item.id}`);
    seen.add(item.id);
  }
}

function checkUniqueStrings(errors: string[], label: string, values: readonly string[], what: string): void {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) errors.push(`${label}: ${what}が重なっています：${value}`);
    seen.add(value);
  }
}

/** 品目の段の並び。段の番号の重複、after と question の参照先を調べる。 */
function checkRecipe(errors: string[], label: string, recipe: Recipe, venues: ReadonlySet<string>): void {
  if (!venues.has(recipe.venue)) {
    errors.push(`${label}: 会場が places.json にありません：${recipe.venue}`);
  }
  const stepIds = new Set<string>();
  for (const step of recipe.steps) {
    if (stepIds.has(step.id)) errors.push(`${label}: 段の番号が重なっています：${step.id}`);
    stepIds.add(step.id);
  }
  for (const step of recipe.steps) {
    for (const after of step.after) {
      if (!stepIds.has(after)) errors.push(`${label}: 段 ${step.id} の after に、ない段があります：${after}`);
    }
  }
  if (recipe.question !== undefined && !stepIds.has(recipe.question.after)) {
    errors.push(`${label}: 分かれ道の質問の after に、ない段があります：${recipe.question.after}`);
  }
}

const KINDS = ["home", "venue", "studios", "agencies", "shop", "plaza", "lot"] as const;
const ITEM_KINDS = ["furniture", "outfit", "prop", "resource", "skill"] as const;

/** 読み込んだ JSON を、すべての決まりで検査する。 */
export function validateContent(raw: RawContent): ContentResult {
  const errors: string[] = [];

  const studiosFile = parse(errors, "content/studios.json", StudiosFile, raw.studios);
  const agenciesFile = parse(errors, "content/agencies.json", AgenciesFile, raw.agencies);
  const placesFile = parse(errors, "content/places.json", PlacesFile, raw.places);
  const residentsFile = parse(errors, "content/residents.json", ResidentsFile, raw.residents);
  const itemsFile = parse(errors, "content/items.json", ItemsFile, raw.items);
  const milestonesFile = parse(errors, "content/milestones.json", MilestonesFile, raw.milestones);
  const economy = parse(errors, "content/economy.json", Economy, raw.economy);

  const recipes: Recipe[] = [];
  for (const { file, data } of raw.recipes) {
    const label = `content/recipes/${file}`;
    const recipe = parse(errors, label, Recipe, data);
    if (!recipe) continue;
    if (`${recipe.id}.json` !== file) errors.push(`${label}: ファイル名と番号が違います：${recipe.id}`);
    recipes.push(recipe);
  }

  const drafts: Recipe[] = [];
  for (const { file, data } of raw.drafts) {
    const label = `content/recipes/_drafts/${file}`;
    const recipe = parse(errors, label, Recipe, data);
    if (!recipe) continue;
    if (`${recipe.id}.json` !== file) errors.push(`${label}: ファイル名と番号が違います：${recipe.id}`);
    drafts.push(recipe);
  }

  // ── スタジオ ─────────────────────────────────
  const studios = studiosFile?.studios ?? [];
  if (studiosFile) {
    checkDuplicates(errors, "content/studios.json", studios);
    if (studios.length !== 6) errors.push(`content/studios.json: スタジオは6つです（いま ${studios.length}）`);
    checkUniqueStrings(
      errors,
      "content/studios.json",
      studios.map((studio) => studio.primitive),
      "力",
    );
  }

  // ── 派遣元 ──────────────────────────────────
  const agencies = agenciesFile?.agencies ?? [];
  if (agenciesFile) {
    checkDuplicates(errors, "content/agencies.json", agencies);
    const house = agencies.filter((agency) => agency.tier === "house");
    const premium = agencies.filter((agency) => agency.tier === "premium");
    if (agencies.length !== 9) errors.push(`content/agencies.json: 派遣元は9つです（いま ${agencies.length}）`);
    if (house.length !== 1) errors.push(`content/agencies.json: 標準（house）は1つです（いま ${house.length}）`);
    if (premium.length !== 8) errors.push(`content/agencies.json: 上位は8つです（いま ${premium.length}）`);
  }

  // ── 街 ────────────────────────────────────
  const places = placesFile?.places ?? [];
  const venueIds = new Set<string>();
  if (placesFile) {
    checkDuplicates(errors, "content/places.json", places);
    if (places.length !== 13) errors.push(`content/places.json: 場所は13か所です（いま ${places.length}）`);
    const expectedKinds: Readonly<Record<(typeof KINDS)[number], number>> = {
      home: 1,
      venue: 7,
      studios: 1,
      agencies: 1,
      shop: 1,
      plaza: 1,
      lot: 1,
    };
    for (const kind of KINDS) {
      const count = places.filter((place) => place.kind === kind).length;
      if (count !== expectedKinds[kind]) {
        errors.push(`content/places.json: ${kind} は${expectedKinds[kind]}か所です（いま ${count}）`);
      }
    }
    const positions = new Set<string>();
    for (const place of places) {
      const key = `${place.map.x},${place.map.y}`;
      if (positions.has(key)) errors.push(`content/places.json: 地図の位置が重なっています：${key}`);
      positions.add(key);
      if (place.kind === "venue") {
        if (place.venue === undefined) {
          errors.push(`content/places.json: 会場 ${place.id} に会場の番号がありません`);
        } else if (venueIds.has(place.venue)) {
          errors.push(`content/places.json: 会場の番号が重なっています：${place.venue}`);
        } else {
          venueIds.add(place.venue);
        }
      } else if (place.venue !== undefined) {
        errors.push(`content/places.json: 会場でない ${place.id} に会場の番号があります`);
      }
    }
  }

  // ── 住民 ───────────────────────────────────
  const residents = residentsFile?.residents ?? [];
  if (residentsFile) {
    checkDuplicates(errors, "content/residents.json", residents);
    checkUniqueStrings(
      errors,
      "content/residents.json",
      residents.map((resident) => resident.name),
      "名前",
    );
    checkUniqueStrings(
      errors,
      "content/residents.json",
      residents.map((resident) => resident.voice),
      "口調",
    );
    if (residents.length !== 200) errors.push(`content/residents.json: 住民は200人です（いま ${residents.length}）`);
    const known = new Set<string>(TASTE_TAGS);
    const tagCounts = new Map<string, number>(TASTE_TAGS.map((tag) => [tag, 0]));
    for (const resident of residents) {
      if (resident.age < 18 || resident.age > 79) {
        errors.push(`content/residents.json: ${resident.id} の年齢が18〜79の外です：${resident.age}`);
      }
      const tastes = Object.keys(resident.tastes);
      if (tastes.length < 3 || tastes.length > 6) {
        errors.push(`content/residents.json: ${resident.id} の好みの札は3〜6個です（いま ${tastes.length}）`);
      }
      for (const tag of tastes) {
        if (!known.has(tag)) {
          errors.push(`content/residents.json: ${resident.id} の好みの札が一覧にありません：${tag}`);
          continue;
        }
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
      for (const venue of resident.venues) {
        if (!venueIds.has(venue)) {
          errors.push(`content/residents.json: ${resident.id} の会場が places.json にありません：${venue}`);
        }
      }
    }
    for (const tag of TASTE_TAGS) {
      const count = tagCounts.get(tag) ?? 0;
      if (count < 10 || count > 60) {
        errors.push(`content/residents.json: 好みの札「${tag}」が10〜60人の外です：${count}人`);
      }
    }
  }

  // ── 品物 ───────────────────────────────────
  const items = itemsFile?.items ?? [];
  if (itemsFile) {
    checkDuplicates(errors, "content/items.json", items);
    const expected: Readonly<Record<(typeof ITEM_KINDS)[number], number>> = {
      furniture: 20,
      outfit: 10,
      prop: 10,
      resource: 5,
      skill: 6,
    };
    for (const kind of ITEM_KINDS) {
      const count = items.filter((item) => item.kind === kind).length;
      if (count !== expected[kind]) {
        errors.push(`content/items.json: ${kind} は${expected[kind]}個です（いま ${count}）`);
      }
    }
    const skills = items.filter((item) => item.kind === "skill");
    for (const skill of skills) {
      if (skill.primitive === undefined) errors.push(`content/items.json: 技能 ${skill.id} に力がありません`);
    }
    checkUniqueStrings(
      errors,
      "content/items.json",
      skills.map((item) => item.primitive ?? "（力なし）"),
      "技能の力",
    );
  }

  // ── 節目 ───────────────────────────────────
  const milestones = milestonesFile?.milestones ?? [];
  if (milestonesFile) {
    checkDuplicates(errors, "content/milestones.json", milestones);
    for (const front of ["oshi", "ceo"] as const) {
      const count = milestones.filter((milestone) => milestone.front === front).length;
      if (count !== 10) {
        errors.push(`content/milestones.json: ${front} の節目は10です（いま ${count}）`);
      }
    }
  }

  // ── 品目の値段 ─────────────────────────────────
  if (economy) {
    const knownIds = new Set([...recipes, ...drafts].map((recipe) => recipe.id as string));
    for (const id of knownIds) {
      if (!(id in economy.recipePrices)) errors.push(`content/economy.json: 品目 ${id} の値段がありません`);
    }
    for (const id of Object.keys(economy.recipePrices)) {
      if (!knownIds.has(id)) errors.push(`content/economy.json: 知らない品目の値段があります：${id}`);
    }
    for (const weight of ["small", "medium", "large"] as const) {
      const range = economy.coins.marketRange[weight];
      if (range === undefined) {
        errors.push(`content/economy.json: 街の売上の幅（${weight}）がありません`);
      } else if (range.min > range.max) {
        errors.push(`content/economy.json: 街の売上の幅（${weight}）の下限が上限より大きい`);
      }
    }
  }

  // ── 品目の段と会場 ─────────────────────────────
  checkDuplicates(errors, "content/recipes", recipes);
  for (const recipe of recipes) checkRecipe(errors, `content/recipes/${recipe.id}.json`, recipe, venueIds);
  checkDuplicates(errors, "content/recipes/_drafts", drafts);
  for (const recipe of drafts) {
    checkRecipe(errors, `content/recipes/_drafts/${recipe.id}.json`, recipe, venueIds);
  }
  const draftIds = new Set(drafts.map((recipe) => recipe.id as string));
  for (const id of DRAFT_RECIPE_IDS) {
    if (!draftIds.has(id)) errors.push(`content/recipes/_drafts: 品目 ${id} の下書きがありません`);
  }
  if (drafts.length !== DRAFT_RECIPE_IDS.length) {
    errors.push(`content/recipes/_drafts: 下書きは${DRAFT_RECIPE_IDS.length}品目です（いま ${drafts.length}）`);
  }

  // ── ほかの票のデータ ───────────────────────────
  const extras = validateExtras(errors, raw.extras, { agencies });

  if (!economy) {
    return { ok: false, errors: errors.length > 0 ? errors : ["content/economy.json を読み込めません"] };
  }
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    content: {
      studios,
      agencies,
      places,
      residents,
      items,
      milestones,
      economy,
      recipes,
      drafts,
      venues: [...venueIds].sort(),
      extras,
    },
  };
}

/** ほかの票が持つデータを、あれば型で検査し、番号の参照も調べる。 */
function validateExtras(errors: string[], raw: RawExtras, known: { readonly agencies: readonly Agency[] }): Extras {
  const emotions =
    raw.emotions === undefined ? undefined : parse(errors, "content/emotions.json", EmotionsFile, raw.emotions);
  const bond = raw.bond === undefined ? undefined : parse(errors, "content/bond.json", BondFile, raw.bond);
  const situations =
    raw.situations === undefined ? undefined : parse(errors, "content/situations.json", SituationsFile, raw.situations);
  const outfits =
    raw.outfits === undefined ? undefined : parse(errors, "content/outfits.json", OutfitsFile, raw.outfits);
  const banned =
    raw.banned === undefined
      ? undefined
      : parse(errors, "content/prompts/director/banned.json", BannedFile, raw.banned);

  const spriteFile =
    raw.sprites === undefined ? undefined : parse(errors, "content/sprites.json", SpritesFile, raw.sprites);
  if (spriteFile && emotions) {
    // 感情の一覧との突き合わせ（重複する番号、一覧にない感情）も、ここで確かめる。
    parse(errors, "content/sprites.json", SpriteCatalogue, {
      emotions: emotions.emotions,
      sprites: spriteFile.sprites,
    });
  }
  const sprites = spriteFile;

  const relationsFile =
    raw.relations === undefined ? undefined : parse(errors, "content/relations.json", RelationsFile, raw.relations);
  const relations = relationsFile?.relations ?? [];
  if (relationsFile) checkDuplicates(errors, "content/relations.json", relations);

  const personalities: Personality[] = [];
  for (const { file, data } of raw.personalities) {
    const label = `content/personalities/${file}`;
    const personality = parse(errors, label, Personality, data);
    if (!personality) continue;
    if (`${personality.id}.json` !== file) errors.push(`${label}: ファイル名と番号が違います：${personality.id}`);
    personalities.push(personality);
  }
  checkDuplicates(errors, "content/personalities", personalities);
  const personalityIds = new Set(personalities.map((personality) => personality.id as string));

  const looks: Look[] = [];
  for (const { file, data } of raw.looks) {
    const label = `content/looks/${file}`;
    const look = parse(errors, label, Look, data);
    if (!look) continue;
    if (`${look.id}.json` !== file) errors.push(`${label}: ファイル名と番号が違います：${look.id}`);
    looks.push(look);
  }
  checkDuplicates(errors, "content/looks", looks);
  const lookIds = new Set(looks.map((look) => look.id as string));

  const personas: Persona[] = [];
  for (const { file, data } of raw.personas) {
    const label = `content/personas/${file}`;
    const persona = parse(errors, label, Persona, data);
    if (!persona) continue;
    if (`${persona.id}.json` !== file) errors.push(`${label}: ファイル名と番号が違います：${persona.id}`);
    personas.push(persona);
  }
  checkDuplicates(errors, "content/personas", personas);
  const agencyIds = new Set(known.agencies.map((agency) => agency.id as string));
  for (const persona of personas) {
    if (!personalityIds.has(persona.personality)) {
      errors.push(`content/personas: ${persona.id} の性格の型がありません：${persona.personality}`);
    }
    if (persona.look !== undefined && !lookIds.has(persona.look)) {
      errors.push(`content/personas: ${persona.id} の見た目がありません：${persona.look}`);
    }
    if (persona.agency !== undefined && !agencyIds.has(persona.agency)) {
      errors.push(`content/personas: ${persona.id} の派遣元がありません：${persona.agency}`);
    }
  }

  if (sprites) {
    const spriteIds = new Set(sprites.sprites.map((sprite) => sprite.id as string));
    for (const look of looks) {
      for (const id of look.sprites) {
        if (!spriteIds.has(id)) errors.push(`content/looks: ${look.id} の絵が目録にありません：${id}`);
      }
    }
  }

  const beats: Beat[] = [];
  const beatIds = new Set<string>();
  for (const { file, data, front } of raw.beats) {
    const label = `content/fronts/${front}/beats/${file}`;
    const list = parse(errors, label, BeatsFile, data);
    if (!list) continue;
    for (const beat of list) {
      if (beat.front !== front) errors.push(`${label}: 入口が違います：${beat.id}`);
      if (beatIds.has(beat.id)) errors.push(`${label}: 場面の番号が重なっています：${beat.id}`);
      beatIds.add(beat.id);
      beats.push(beat);
    }
  }
  if (situations) {
    const acts = new Set(situations.userActs.map((act) => act.id as string));
    for (const beat of beats) {
      for (const act of [beat.when?.userAct ?? []].flat()) {
        if (!acts.has(act)) errors.push(`content/fronts: ${beat.id} の発言の種類がありません：${act}`);
      }
    }
  }

  const firstSessions: FirstSessionFile[] = [];
  for (const { file, data, front } of raw.firstSessions) {
    const label = `content/fronts/${front}/${file}`;
    const parsed = parse(errors, label, FirstSessionFile, data);
    if (!parsed) continue;
    if (parsed.front !== front) errors.push(`${label}: 入口が違います：${parsed.front}`);
    firstSessions.push(parsed);
  }

  return {
    emotions,
    bond,
    situations,
    outfits,
    sprites,
    relations,
    personas,
    personalities,
    looks,
    beats,
    firstSessions,
    banned,
  };
}

/** content/ のフォルダを読み、すべての決まりで検査する。 */
export function loadContent(contentDir: string): ContentResult {
  return validateContent(readContentRaw(contentDir));
}
