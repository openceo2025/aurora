import { createHash } from "node:crypto";
import { z } from "zod";

export const ConsentVersion = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/);
export const ProcessingCountries = z.array(z.string().trim().min(1).max(40)).min(1).max(10);
export interface ConsentPolicy {
  version: string;
  countries: readonly string[];
}

export function consentPolicy(revision = "draft-1", processingCountries: readonly string[] = ["米国"]): ConsentPolicy {
  const countries = [...new Set(processingCountries)].sort();
  const fingerprint = createHash("sha256").update(JSON.stringify(countries)).digest("base64url");
  return { version: revision + "." + fingerprint, countries };
}
