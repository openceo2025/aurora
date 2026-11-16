import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import { AppFrame } from "./AppFrame.tsx";
import { Door } from "./Door.tsx";
import { LabIndex } from "./LabIndex.tsx";
import { Loading, Screen } from "../ui/index.ts";

// 試しの部屋は、それぞれの票が自分のフォルダの index.tsx を書き換える（default export で、画面の部品を返す）。
// ここ（経路の表）は、書き換えなくてよい。
const LabStage = lazy(() => import("../lab/stage/index.tsx"));
const LabOffice = lazy(() => import("../lab/office/index.tsx"));
const LabUi = lazy(() => import("../lab/ui/index.tsx"));

export function AppRoutes() {
  return (
    <AppFrame>
      <Suspense
        fallback={
          <Screen>
            <Loading label="次の景色を準備しています" />
          </Screen>
        }
      >
        <Routes>
          <Route path="/" element={<Door />} />
          <Route path="/lab" element={<LabIndex />} />
          <Route path="/lab/stage" element={<LabStage />} />
          <Route path="/lab/office" element={<LabOffice />} />
          <Route path="/lab/ui" element={<LabUi />} />
          <Route path="*" element={<Door />} />
        </Routes>
      </Suspense>
    </AppFrame>
  );
}
