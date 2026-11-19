import type { ESLint } from "eslint";
export function auditCss(css: string): { property: string; line: number }[];
declare const plugin: ESLint.Plugin;
export default plugin;
