import { RecipeId } from "@aurora/contracts";
import { Button } from "../../ui/index.ts";

export const officeJobs = [
  { id: RecipeId.parse("quiz"), name: "診断", brief: "例：友だちに送れる、休日の過ごし方診断" },
  { id: RecipeId.parse("minigame"), name: "ミニゲーム", brief: "例：霧の灯台から、船を港へ案内する謎解き" },
];

export function OfficeJobs({
  choices,
  onSelect,
}: {
  choices: readonly { id: RecipeId; name: string; price: number; disabled: boolean }[];
  onSelect: (id: RecipeId) => void;
}) {
  return choices.map(({ id, name, price, disabled }) => (
    <Button key={id} disabled={disabled} onClick={() => onSelect(id)}>
      {name}を作る · {price / 1000}E
    </Button>
  ));
}
