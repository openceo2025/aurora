import { useSearchParams } from "react-router";
import { Entry } from "../features/entry/Entry.tsx";

export function Door() {
  const [query] = useSearchParams();
  return <Entry failed={query.get("login") === "failed"} />;
}
