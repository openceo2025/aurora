import { useState } from "react";
import { Entry } from "./Entry.tsx";
import { entryPreview } from "./api.ts";

export default function LabEntry() {
  const [api] = useState(entryPreview);
  return <Entry api={api} preview />;
}
