import { describe, expect, it } from "vitest";
import { OfficeCamera } from "./camera.ts";
describe("視点", () => {
  it("端で止まり、小さい部屋は中央になる", () => {
    const camera = new OfficeCamera(640, 576, 360, 400);
    camera.pan(10000, 10000);
    expect(camera.x).toBe(180);
    expect(camera.y).toBe(200);
    camera.resize(900, 800);
    expect(camera.x).toBe(320);
    expect(camera.y).toBe(288);
  });
  it("つまんだ中心を保ち、止まると整数倍になる", () => {
    const camera = new OfficeCamera(640, 576, 360, 400);
    const before = camera.toWorldX(120);
    camera.zoomAt(2.4, 120, 200);
    expect(camera.toWorldX(120)).toBeCloseTo(before);
    camera.settleZoom();
    for (let i = 0; i < 200; i++) camera.tick(16);
    expect(camera.zoom).toBe(2);
    expect(camera.toScreenX(camera.toWorldX(180))).toBeCloseTo(180);
  });
  it("離した後も少し動いて止まる", () => {
    const camera = new OfficeCamera(640, 576, 360, 400);
    const initial = camera.x;
    camera.release(0.1, 0);
    camera.tick(16);
    expect(camera.x).toBeLessThan(initial);
    for (let i = 0; i < 200; i++) camera.tick(16);
    const stopped = camera.x;
    camera.tick(16);
    expect(camera.x).toBe(stopped);
  });
});
