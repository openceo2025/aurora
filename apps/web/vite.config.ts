import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// 画面の開発サーバー。/api は、サーバー（既定 127.0.0.1:4310）へ中継する。スマホは画面にだけ入ればよい。
//   WEB_HOST   待ち受けるアドレス。既定は自分のPCだけ。スマホから開くときは 0.0.0.0（dev:lan が指定する）
//   WEB_PORT   画面のポート。既定 5273
//   AURORA_SERVER_ORIGIN   サーバーの場所。既定 http://127.0.0.1:4310
const host = process.env.WEB_HOST ?? "127.0.0.1";
const port = Number(process.env.WEB_PORT ?? 5273);
const serverOrigin = process.env.AURORA_SERVER_ORIGIN ?? `http://127.0.0.1:${process.env.PORT ?? 4310}`;

const proxy = { "/api": { target: serverOrigin }, "/media": { target: serverOrigin } };

export default defineConfig({
  plugins: [react()],
  server: {
    host,
    port,
    strictPort: true,
    proxy,
  },
  preview: { host, port, strictPort: true, proxy },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test-setup.ts"],
  },
});
