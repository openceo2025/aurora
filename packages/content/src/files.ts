// content/ のファイルの入れ物。要素の形は @aurora/contracts が決める。
// 共通の型に「ファイルの入れ物」がないので、ここで { note?, <名前>: [...] } の形を決める。
// 1つのデータを1ファイルにする品目（content/recipes/*.json）は、この入れ物を使わない。
import { z } from "zod";
import { Agency, Item, Milestone, Place, Recipe, Relation, Resident, Studio } from "@aurora/contracts";

const note = z.string().optional();

export const StudiosFile = z.object({ note, studios: z.array(Studio).min(1) });
export type StudiosFile = z.infer<typeof StudiosFile>;

export const AgenciesFile = z.object({ note, agencies: z.array(Agency).min(1) });
export type AgenciesFile = z.infer<typeof AgenciesFile>;

export const PlacesFile = z.object({ note, places: z.array(Place).min(1) });
export type PlacesFile = z.infer<typeof PlacesFile>;

export const ResidentsFile = z.object({ note, residents: z.array(Resident).min(1) });
export type ResidentsFile = z.infer<typeof ResidentsFile>;

export const ItemsFile = z.object({ note, items: z.array(Item).min(1) });
export type ItemsFile = z.infer<typeof ItemsFile>;

export const MilestonesFile = z.object({ note, milestones: z.array(Milestone).min(1) });
export type MilestonesFile = z.infer<typeof MilestonesFile>;

export const RelationsFile = z.object({ note, relations: z.array(Relation).min(1) });
export type RelationsFile = z.infer<typeof RelationsFile>;

/** 品目のファイル（content/recipes/<id>.json）。ファイル名と id を同じにする。 */
export const RecipeFile = Recipe;
export type RecipeFile = z.infer<typeof RecipeFile>;
