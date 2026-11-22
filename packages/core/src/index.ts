// 純粋な計算の置き場。台帳、値付け、売れ行き、絵の選び方、絆などが、ここに入る。
// 時計、乱数、通信、ファイルに触れない。必要なものは引数で受け取る（lint が検査する）。
// 読み込めるのは @aurora/contracts だけ（AGENTS.md の5）。
export * from "./ledger/index.ts";
export * from "./recipes/index.ts";
export * from "./bond/index.ts";
export * from "./situations/index.ts";
export * from "./sprites/select.ts";
export * from "./sprites/outfit.ts";
export * from "./director/beats.ts";
export * from "./director/reply.ts";
export * from "./director/rules.ts";
export * from "./director/prompt.ts";
export * from "./director/script.ts";
export { rankDailySales, scheduleReactions } from "./market/index.ts";
