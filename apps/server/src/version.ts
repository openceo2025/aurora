import pkg from "../package.json" with { type: "json" };

/** サーバーの版。package.json の version と同じ。 */
export const VERSION: string = pkg.version;
