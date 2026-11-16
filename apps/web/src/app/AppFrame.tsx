import type { ReactNode } from "react";

/**
 * 画面全体の枠。縦にも横にもスクロールしない。切り欠きとホームバーを避ける。
 * 下へ下へと部品を積まない（docs/08-quality-bar.md の2）。足したくなったら、押すと開く層にする。
 */
export function AppFrame({ children }: { children: ReactNode }) {
  return <div className="app-frame">{children}</div>;
}
