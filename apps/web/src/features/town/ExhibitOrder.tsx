import { Button } from "../../ui/index.ts";
import "./town.css";

const orders = [
  { id: "new", label: "新着" },
  { id: "today", label: "今日の順位" },
  { id: "yesterday", label: "昨日の順位" },
] as const;
export type ExhibitOrder = (typeof orders)[number]["id"];

export function ExhibitOrder({ value, onChange }: { value: ExhibitOrder; onChange: (value: ExhibitOrder) => void }) {
  return (
    <div className="town-exhibit-order" role="group" aria-label="作品の並べ方">
      {orders.map(({ id, label }) => (
        <Button
          key={id}
          variant={id === value ? "primary" : "secondary"}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
