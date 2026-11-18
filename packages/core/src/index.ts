// 純粋な計算の置き場。台帳、値付け、売れ行き、絵の選び方、絆などが、ここに入る。
// 時計、乱数、通信、ファイルに触れない。必要なものは引数で受け取る（lint が検査する）。
// 読み込めるのは @aurora/contracts だけ（AGENTS.md の5）。
export * from "./ledger/index.ts";
export * from "./recipes/index.ts";
