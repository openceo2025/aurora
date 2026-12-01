import { useState } from "react";
import { useNavigate } from "react-router";
import Harbour from "./Harbour.tsx";
import { applyMove, newTown, plots } from "./game.ts";
import type { InteriorId } from "./interiors.ts";

function exampleTown(id: InteriorId) {
  let town = newTown();
  if (id === "studio") return town;
  for (let n = 1; n <= 6; n++) {
    const work = "lab-" + n;
    town = applyMove(town, { kind: "idea", id: work, company: "studio", brief: "浜辺の手帖 " + n, format: "小冊子" });
    town = applyMove(town, { kind: "tool", id: "press" });
    town = applyMove(town, { kind: "shelve", id: work });
  }
  for (const plot of plots) town = applyMove(town, { kind: "build", id: plot.id, name: plot.idea });
  town = applyMove(town, { kind: "tool", id: "archive" });
  return applyMove(town, { kind: "tool", id: "telescope" });
}

// A separate in-memory voyage lets visitors try the late-game buildings without opening a save slot.
export function InteriorLab({ id }: { id: InteriorId }) {
  const [town, setTown] = useState(() => exampleTown(id));
  const [player, setPlayer] = useState("社長");
  const navigate = useNavigate();
  return (
    <Harbour
      start={id}
      game={town}
      player={player}
      slot={1}
      onTitle={() => navigate("/lab/world")}
      onRename={async (name) => setPlayer(name)}
      onMove={async (move) => setTown(applyMove(town, move))}
    />
  );
}
