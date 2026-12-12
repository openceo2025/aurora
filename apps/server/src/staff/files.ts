import { StaffWorkId, staffFileKind, staffPageSandbox, type UserId } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db/types.ts";
import { readFile } from "./records.ts";
import { pathProblem } from "./tools.ts";

// できたものを開く（T-101）。作品のファイルの中身と、ページを隔離して動かすための配り方。どちらも本人だけ。

const Params = z.object({ work: StaffWorkId });
const Query = z.object({
  path: z.string().refine((path) => pathProblem(path) === undefined),
  /** 開く版。省くと最新の版。 */
  v: z.coerce.number().int().min(1).max(1_000_000).optional(),
  /** 端末に保存する。 */
  download: z.literal("1").optional(),
});

/**
 * 枠の中でできること。外との通信（送信、外の部品・画像・音の読み込み、外のページへの移動）は、どれも許さない。
 * 画像・音・文字は、ファイルの中に書いたもの（data: と、コードが作る blob:）だけ。
 */
const isolation = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
];
export const pageIsolation = [...isolation, `sandbox ${staffPageSandbox}`].join("; ");
/** 中身だけを返すときの応答。直接開いても、何も動かさず、何も読み込まない。 */
const inert = "default-src 'none'; frame-ancestors 'none'; sandbox";

/**
 * 社員のコードより先に動かす、小さな補い。
 * - 隔離した枠では localStorage に触るとエラーになるので、閉じるまで覚えている入れ物に替える。
 * - CSP で止められない通信の部品（WebRTC）を外す。
 * - 同じページの中の場所（#）への移動を、枠の中で済ませる（srcdoc では、枠の外側のURLへ移ろうとするため）。
 */
const preparation = `(() => {
  const box = () => {
    const kept = new Map();
    const own = {
      getItem: (key) => kept.get(String(key)) ?? null,
      setItem: (key, value) => void kept.set(String(key), String(value)),
      removeItem: (key) => void kept.delete(String(key)),
      clear: () => kept.clear(),
      key: (index) => [...kept.keys()][index] ?? null,
    };
    return new Proxy(own, {
      get: (_, key) => (key === "length" ? kept.size : key in own ? own[key] : kept.get(key)),
      set: (_, key, value) => (kept.set(key, String(value)), true),
      deleteProperty: (_, key) => (kept.delete(key), true),
      has: (_, key) => key in own || kept.has(key),
      ownKeys: () => [...kept.keys()],
      getOwnPropertyDescriptor: (_, key) =>
        kept.has(key) ? { value: kept.get(key), writable: true, enumerable: true, configurable: true } : undefined,
    });
  };
  for (const name of ["localStorage", "sessionStorage"])
    Object.defineProperty(window, name, { value: box(), configurable: true });
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"])
    Object.defineProperty(window, name, { value: undefined });
  addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    location.hash = link.getAttribute("href");
  });
  document.currentScript.remove();
})();`;

const attribute = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/**
 * ページを動かす外枠。社員のファイルは、外枠の中の枠（srcdoc）で動かす。中の枠は外枠の決まり（CSP）を引き継ぎ、
 * 外枠の frame-src が、中の枠から外のページへの移動も止める。だから、直接開いても、同じ隔離になる。
 * 中身は、枠の大きさが決まってから入れる（先に動くと、幅と高さが0で始まり、画面の大きさを1回だけ測るゲームが崩れる）。
 * 指で滑らせたとき、ブラウザの「戻る」や読み直しが働かないように、外枠の html で止める（中の枠や本体では止まらない）。
 */
export function isolatedPage(html: string) {
  const inner = `<!doctype html><script>${preparation}</script>${html}`;
  return `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>作品</title>
<style>html{overscroll-behavior:none}html,body{margin:0;height:100%;overflow:hidden;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style>
<iframe title="作品" sandbox="${staffPageSandbox}" data-page="${attribute(inner)}"></iframe>
<script>
const frame = document.querySelector("iframe");
const open = () => (innerWidth && innerHeight ? (frame.srcdoc = frame.dataset.page) : requestAnimationFrame(open));
requestAnimationFrame(() => requestAnimationFrame(open));
</script>
</html>
`;
}

/** 保存するファイルの名前。フォルダは外す。 */
const savedName = (path: string) => encodeURIComponent(path.slice(path.lastIndexOf("/") + 1)).replaceAll("'", "%27");

/**
 * 経路は2つ。
 * - GET /api/staff/works/:work/file?path=&v=&download=1 ファイルの中身（文字のまま。動かさない）。
 * - GET /api/staff/works/:work/page?path=&v= ページを、隔離して動かす形で返す。
 * いまは本体と同じ場所から配り、応答の sandbox で本体から切り離す。作品用の別の場所（オリジン）に移すときは、
 * frame-ancestors と、画面の pagesOrigin（apps/web の open.ts）を替える（T-105・T-111）。
 */
export function registerStaffFiles(app: FastifyInstance, db: Db) {
  async function find(params: unknown, query: unknown, userId: UserId | undefined) {
    const target = Params.safeParse(params);
    const asked = Query.safeParse(query);
    if (!target.success || !asked.success || !userId) return undefined;
    const { path, v } = asked.data;
    const file = await readFile(db, userId, target.data.work, path, v);
    return file && { ...file, path, download: asked.data.download !== undefined };
  }

  app.get("/api/staff/works/:work/file", { preHandler: app.requireUser }, async (request, reply) => {
    const file = await find(request.params, request.query, request.user?.userId);
    if (!file) return reply.code(404).send({ ok: false, code: "not_found", message: "ファイルが見つかりません。" });
    void reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", inert);
    if (file.download) {
      return reply
        .header("Content-Disposition", `attachment; filename*=UTF-8''${savedName(file.path)}`)
        .type("application/octet-stream")
        .send(Buffer.from(file.content, "utf8"));
    }
    return reply.type("text/plain; charset=utf-8").send(file.content);
  });

  app.get("/api/staff/works/:work/page", { preHandler: app.requireUser }, async (request, reply) => {
    const file = await find(request.params, request.query, request.user?.userId);
    if (!file || staffFileKind(file.path) !== "page") {
      return reply.code(404).send({ ok: false, code: "not_found", message: "ページが見つかりません。" });
    }
    return reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header("Content-Security-Policy", pageIsolation)
      .type("text/html; charset=utf-8")
      .send(isolatedPage(file.content));
  });
}
