import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import { AppFrame } from "./AppFrame.tsx";
import Island from "../features/world/Island.tsx";
import { Door } from "./Door.tsx";
import { LabIndex } from "./LabIndex.tsx";
import { LegalPlaceholder } from "../features/entry/Entry.tsx";
import { Loading, Screen } from "../ui/index.ts";

// 試しの部屋は、それぞれの票が自分のフォルダの index.tsx を書き換える（default export で、画面の部品を返す）。
// ここ（経路の表）は、書き換えなくてよい。
const Story = lazy(() => import("../features/story/Story.tsx"));
const Home = lazy(() => import("../features/home/Home.tsx"));
const OfficeHome = lazy(() => import("../features/office/OfficeHome.tsx"));
const Arcade = lazy(() => import("../features/office/Arcade.tsx"));
const Town = lazy(() => import("../features/town/Town.tsx"));
const LabStage = lazy(() => import("../lab/stage/index.tsx"));
const LabOffice = lazy(() => import("../lab/office/index.tsx"));
const LabUi = lazy(() => import("../lab/ui/index.tsx"));
const LabEntry = lazy(() => import("../features/entry/LabEntry.tsx"));
const LabTalk = lazy(() => import("../features/world/TalkLab.tsx"));
const LabOpen = lazy(() => import("../features/world/OpenLab.tsx"));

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
          <Route path="/" element={<Island />} />
          <Route path="/lab/world" element={<Island />} />
          <Route path="/account" element={<Door />} />
          <Route path="/account/homes" element={<Home />} />
          <Route path="/account/stories" element={<Story />} />
          <Route path="/account/office" element={<OfficeHome />} />
          <Route path="/account/town/:front" element={<Town />} />
          <Route path="/home" element={<Island />} />
          <Route path="/home/story" element={<Island start="studio" />} />
          <Route path="/home/office" element={<Island start="studio" />} />
          <Route path="/home/arcade" element={<Arcade />} />
          <Route path="/home/town/:front" element={<Island />} />
          <Route path="/terms" element={<LegalPlaceholder title="利用規約" />} />
          <Route path="/privacy" element={<LegalPlaceholder title="プライバシーの説明" />} />
          <Route path="/lab" element={<LabIndex />} />
          <Route path="/lab/entry" element={<LabEntry />} />
          <Route path="/lab/stage" element={<LabStage />} />
          <Route path="/lab/office" element={<LabOffice />} />
          <Route path="/lab/ui" element={<LabUi />} />
          <Route path="/lab/talk" element={<LabTalk />} />
          <Route path="/lab/open" element={<LabOpen />} />
          <Route path="*" element={<Island />} />
        </Routes>
      </Suspense>
    </AppFrame>
  );
}
