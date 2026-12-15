import {
  StaffKeptSave,
  StaffWorkId,
  staffFileKind,
  staffKeptLimit,
  staffPageSandbox,
  type StaffKept,
  type UserId,
} from "@aurora/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { sameOrigin } from "../auth/cookies.ts";
import type { Db } from "../db/types.ts";
import { readFile } from "./records.ts";
import { eraseKept, readKept, writeKept } from "./storage.ts";
import { pathProblem } from "./tools.ts";

// できたものを開く（T-101）。作品のファイルの中身と、ページを隔離して動かすための配り方。どちらも本人だけ。
// アプリに書いたことを残す（T-119）。枠には中身を渡して開き、変わった中身は、本体の画面が受けてサーバーに送る。

const Params = z.object({ work: StaffWorkId });
const Query = z.object({
  path: z.string().refine((path) => pathProblem(path) === undefined),
  /** 開く版。省くと最新の版。 */
  v: z.coerce.number().int().min(1).max(1_000_000).optional(),
  /** 端末に保存する。 */
  download: z.literal("1").optional(),
  /** 社員が作ったものを、動かして確かめる（T-103）。 */
  trial: z.literal("1").optional(),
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
 * - 隔離した枠では localStorage に触るとエラーになるので、同じ形の入れ物に替える。localStorage には、前に書いたこと
 *   （kept）を入れておき、変わったら全部を外枠へ渡す。sessionStorage は、閉じると消える。
 * - 上限を超えて入れようとしたら、ふつうのブラウザと同じエラーにして、前の中身を残す。
 * - CSP で止められない通信の部品（WebRTC）を外す。
 * - 同じページの中の場所（#）への移動を、枠の中で済ませる（srcdoc では、枠の外側のURLへ移ろうとするため）。
 * - 社員のコードが出したエラーを、外枠へ渡す（T-103）。同じ文は1回、5つまで。行は、社員のファイルの中の行に直す。
 *   音を鳴らせなかった（NotAllowedError）など、遊ぶのに困らないブラウザの知らせは渡さない。
 * - 試しの枠（trial。T-103）では、書いたことを渡さずに捨て、入力の場所を奪わず、driver で動かして見る。
 */
const preparation = `((before, limit, skipped, trial) => {
  const box = (entries, changed) => {
    const kept = new Map(entries);
    let size = 0;
    for (const [key, value] of kept) size += key.length + value.length;
    const put = (key, value) => {
      const old = kept.get(key);
      if (old === value) return;
      const next = size + value.length - (old === undefined ? -key.length : old.length);
      if (next > limit) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      size = next;
      kept.set(key, value);
      changed(kept);
    };
    const drop = (key) => {
      const old = kept.get(key);
      if (old === undefined) return;
      size -= key.length + old.length;
      kept.delete(key);
      changed(kept);
    };
    const own = {
      getItem: (key) => kept.get(String(key)) ?? null,
      setItem: (key, value) => put(String(key), String(value)),
      removeItem: (key) => drop(String(key)),
      clear: () => {
        if (!kept.size) return;
        size = 0;
        kept.clear();
        changed(kept);
      },
      key: (index) => [...kept.keys()][index] ?? null,
    };
    return new Proxy(own, {
      get: (_, key) => (key === "length" ? kept.size : key in own ? own[key] : kept.get(key)),
      set: (_, key, value) => (typeof key === "string" && put(key, String(value)), true),
      deleteProperty: (_, key) => (drop(key), true),
      has: (_, key) => key in own || kept.has(key),
      ownKeys: () => [...kept.keys()],
      getOwnPropertyDescriptor: (_, key) =>
        kept.has(key) ? { value: kept.get(key), writable: true, enumerable: true, configurable: true } : undefined,
    });
  };
  // 変わったら、その処理の終わりにすぐ渡す。続けて変わるときは、0.1秒ごとにまとめる。
  const shell = parent;
  let latest = null, timer = 0, queued = false;
  const send = () => {
    queued = false;
    if (!latest) return;
    shell.postMessage({ kind: "kept", entries: [...latest] }, "*");
    latest = null;
    timer = setTimeout(() => { timer = 0; send(); }, 100);
  };
  const changed = (kept) => {
    if (trial) return;
    latest = kept;
    if (timer || queued) return;
    queued = true;
    queueMicrotask(send);
  };
  addEventListener("pagehide", send);
  addEventListener("visibilitychange", send);
  Object.defineProperty(window, "localStorage", { value: box(before, changed), configurable: true });
  Object.defineProperty(window, "sessionStorage", { value: box([], () => {}), configurable: true });
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"])
    Object.defineProperty(window, name, { value: undefined });
  const told = new Set();
  const tell = (error, text, line) => {
    const name = error instanceof Error || error instanceof DOMException ? error.name : "";
    if (["NotAllowedError", "AbortError"].includes(name) || text.startsWith("ResizeObserver loop")) return;
    const message = (text.replace(/^Uncaught /, "").trim() || "エラー").slice(0, 300);
    if (told.has(message) || told.size > 4) return;
    told.add(message);
    const own = Number(line) - skipped;
    shell.postMessage({ kind: "error", error: { message, ...(own > 0 ? { line: own } : {}) } }, "*");
  };
  addEventListener("error", (event) => {
    if (event instanceof ErrorEvent) tell(event.error, event.message, event.filename === "about:srcdoc" && event.lineno);
  });
  addEventListener("unhandledrejection", ({ reason }) => {
    const line = reason instanceof Error && /about:srcdoc:(\\d+)/.exec(reason.stack);
    tell(reason, String(reason), line && line[1]);
  });
  addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    location.hash = link.getAttribute("href");
  });
  if (trial) trial(shell);
  document.currentScript.remove();
})`;

/** 試しの枠で、人の代わりにすること（T-122）。社員に返す文（trial.ts）も、これで途中の様子を見分ける。 */
export const trialMoves = {
  pressed: "最初のボタンを押して待った",
  swiped: "下の方を左から右へなぞった",
  tapped: "左と右を1回ずつ押した",
  wrote: "欄に「ためし」と書いて決めた",
  still: "何もせず待った",
} as const;

/**
 * 試しの枠で、人の代わりに動かす（T-103、T-122）：開いて少し待つ → 画面を読む → 始めるボタンのような最初のボタンを
 * 押す（ボタンがなければ画面のまん中を押す）→ 待つ → なぞる → 左と右を押す → 欄があれば書いて決める → 何もせず待つ（3回）。
 * 1つするごとに、途中の様子（いつ、何をしたか、画面が変わったか、画面の文字）を控える。全部で約12秒。
 * 画面が変わったかは、文字（数字を除く）・要素の位置・キャンバスの絵（小さく縮めたもの）から作る印で比べる。
 * 数字を除くのは、残り時間や点数だけが変わる画面を、動いていると見ないため。
 * 社員のコードより先に、使う部品を取っておく。
 */
const driver = `((shell) => {
  const wait = setTimeout, post = (data) => shell.postMessage(data, "*");
  const clock = Date.now, began = clock();
  const moves = ${JSON.stringify(trialMoves)};
  // 利用者が別の所に書いている途中で、入力の場所を奪わない。作った指の動きでは、指をつかめない（つかむとエラーになる）。
  HTMLElement.prototype.focus = window.focus = () => {};
  Element.prototype.setPointerCapture = Element.prototype.releasePointerCapture = () => {};
  const trim = (text, length) => text.replace(/\\s+/g, " ").trim().slice(0, length);
  const visible = (one) => !one.disabled && one.getClientRects().length && getComputedStyle(one).visibility === "visible";
  const buttons = () =>
    [...document.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"]')]
      .filter(visible)
      .map((one) => ({ one, name: trim(one.innerText || one.value || one.getAttribute("aria-label") || "", 40) }));
  const words = (length) =>
    (document.body?.innerText ?? "").split("\\n").map((line) => trim(line, length)).filter(Boolean);
  const look = () => ({
    text: words(600).join("\\n").slice(0, 600),
    buttons: buttons().map(({ name }) => name).filter(Boolean).slice(0, 12),
  });
  // 画面の印。同じ画面なら同じ数になる。
  let pen = null;
  const mark = () => {
    if (!pen) {
      const small = document.createElement("canvas");
      small.width = small.height = 48;
      pen = small.getContext("2d", { willReadFrequently: true });
    }
    let sum = 7;
    const add = (n) => { sum = (Math.imul(sum, 31) + (n | 0)) | 0; };
    const text = document.body?.innerText ?? "";
    // 数字（残り時間や点数）だけが変わっても、画面が動いたとは見ない。
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 48 || text.charCodeAt(i) > 57) add(text.charCodeAt(i));
    const all = document.body ? document.body.getElementsByTagName("*") : [];
    for (let i = 0; i < Math.min(all.length, 400); i++) {
      const { left, top, width, height } = all[i].getBoundingClientRect();
      add(left); add(top); add(width); add(height);
    }
    for (const one of [...document.getElementsByTagName("canvas")].slice(0, 3)) {
      try {
        pen.clearRect(0, 0, 48, 48);
        pen.drawImage(one, 0, 0, 48, 48);
        const data = pen.getImageData(0, 0, 48, 48).data;
        for (let i = 0; i < data.length; i += 4) add(data[i] + data[i + 1] * 256 + data[i + 2] * 65536);
      } catch {
        add(-1);
      }
    }
    return sum;
  };
  const moments = [];
  let last = 0;
  const note = (did) => {
    const now = mark();
    moments.push({ at: Math.min(60, Math.round((clock() - began) / 100) / 10), did, changed: now !== last, text: words(200).join(" / ").slice(0, 200) });
    last = now;
  };
  const touch = (type, x, y, target) => {
    const at = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y };
    target.dispatchEvent(new PointerEvent("pointer" + type, { ...at, pointerId: 1, isPrimary: true, pointerType: "touch" }));
    try {
      const finger = new Touch({ identifier: 1, target, clientX: x, clientY: y });
      const fingers = type === "up" ? [] : [finger];
      target.dispatchEvent(new TouchEvent({ down: "touchstart", move: "touchmove", up: "touchend" }[type], { ...at, touches: fingers, targetTouches: fingers, changedTouches: [finger] }));
    } catch {
      // 指の出来事を作れないブラウザでは、指の分は送らない。
    }
    target.dispatchEvent(new MouseEvent("mouse" + type, at));
  };
  const at = (x, y) => document.elementFromPoint(x, y) ?? document.body ?? document.documentElement;
  const tap = (x, y, one = at(x, y)) => {
    touch("down", x, y, one);
    touch("up", x, y, one);
    one.click ? one.click() : one.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y }));
  };
  const press = (one) => {
    const { left, top, width, height } = one.getBoundingClientRect();
    tap(left + width / 2, top + height / 2, one);
  };
  const swipe = (done) => {
    const y = innerHeight * 0.75, from = innerWidth * 0.15, to = innerWidth * 0.85, target = at(from, y);
    touch("down", from, y, target);
    let step = 0;
    const next = () => {
      step += 1;
      touch(step < 10 ? "move" : "up", from + ((to - from) * step) / 10, y, target);
      if (step < 10) wait(next, 50);
      else done();
    };
    wait(next, 50);
  };
  const write = () => {
    const field = [...document.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="search"], input[type="number"]')].find(visible);
    if (!field) return false;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set;
    setter ? setter.call(field, field.type === "number" ? "1" : "ためし") : (field.value = "ためし");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    const enter = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
    field.dispatchEvent(new KeyboardEvent("keydown", enter));
    field.dispatchEvent(new KeyboardEvent("keyup", enter));
    const form = field.form;
    const near = (form ?? field.parentElement)?.querySelectorAll('button, input[type="submit"], input[type="button"]') ?? [];
    const button = [...near].find(visible);
    if (button) press(button);
    else if (form) form.requestSubmit?.();
    return true;
  };
  post({ kind: "running" });
  wait(() => {
    const opened = look(), all = buttons();
    last = mark();
    const first = all.find(({ name }) => /はじ|始|スタート|プレイ|遊|あそ|start|play/i.test(name)) ?? all[0];
    const target = first?.one ?? at(innerWidth / 2, innerHeight / 2);
    if (target) press(target);
    const pressed = first ? first.name || "名前のないボタン" : target ? "画面のまん中" : undefined;
    const steps = [
      (go) => wait(() => (note(moves.pressed), go()), 1500),
      (go) => swipe(() => wait(() => (note(moves.swiped), go()), 1000)),
      (go) => {
        tap(innerWidth * 0.25, innerHeight * 0.6);
        wait(() => {
          tap(innerWidth * 0.75, innerHeight * 0.6);
          wait(() => (note(moves.tapped), go()), 1000);
        }, 300);
      },
      (go) => (write() ? wait(() => (note(moves.wrote), go()), 1000) : go()),
      (go) => wait(() => (note(moves.still), go()), 1500),
      (go) => wait(() => (note(moves.still), go()), 1500),
      (go) => wait(() => (note(moves.still), go()), 1500),
    ];
    const run = (index) => {
      const step = steps[index];
      if (!step) return post({ kind: "tried", opened, ...(pressed ? { pressed } : {}), after: look(), moments });
      try {
        step(() => run(index + 1));
      } catch {
        run(index + 1);
      }
    };
    run(0);
  }, 1500);
})`;

/** 文字を、スクリプトの中に書ける形にする（値に </script> や <!-- があっても、そこで切れない）。 */
const literal = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

const attribute = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/**
 * ページを動かす外枠。社員のファイルは、外枠の中の枠（srcdoc）で動かす。中の枠は外枠の決まり（CSP）を引き継ぎ、
 * 外枠の frame-src が、中の枠から外のページへの移動も止める。だから、直接開いても、同じ隔離になる。
 * 中身は、枠の大きさが決まってから入れる（先に動くと、幅と高さが0で始まり、画面の大きさを1回だけ測るゲームが崩れる）。
 * 中の枠が渡してきたもの（StaffPageMessage）は、そのまま本体の画面へ渡す。受けて確かめるのは本体。
 * 指で滑らせたとき、ブラウザの「戻る」や読み直しが働かないように、外枠の html で止める（中の枠や本体では止まらない）。
 */
export function isolatedPage(html: string, kept: StaffKept = [], trial = false) {
  const lines = [preparation, ...(trial ? [driver] : [])].join("").split("\n").length - 1;
  const start = `${preparation}(${literal(kept)}, ${staffKeptLimit}, ${lines}, ${trial ? driver : "null"});`;
  const inner = `<!doctype html><script>${start}</script>${html}`;
  return `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>作品</title>
<style>html{overscroll-behavior:none}html,body{margin:0;height:100%;overflow:hidden;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style>
<iframe title="作品" sandbox="${staffPageSandbox}" data-page="${attribute(inner)}"></iframe>
<script>
const frame = document.querySelector("iframe");
addEventListener("message", (event) => {
  if (event.source === frame.contentWindow && parent !== window) parent.postMessage(event.data, "*");
});
const open = () => (innerWidth && innerHeight ? (frame.srcdoc = frame.dataset.page) : requestAnimationFrame(open));
requestAnimationFrame(() => requestAnimationFrame(open));
</script>
</html>
`;
}

/** 保存するファイルの名前。フォルダは外す。 */
const savedName = (path: string) => encodeURIComponent(path.slice(path.lastIndexOf("/") + 1)).replaceAll("'", "%27");

/**
 * 経路。
 * - GET /api/staff/works/:work/file?path=&v=&download=1 ファイルの中身（文字のまま。動かさない）。
 * - GET /api/staff/works/:work/page?path=&v=&trial=1 ページを、隔離して動かす形で返す。前に書いたことを、枠の中へ渡す。
 *   trial=1 は、動かして確かめる試しの枠（T-103）。隔離は同じで、書いたことは外へ渡さない。
 * - PUT /api/staff/works/:work/kept アプリに書いたことを残す（全部を入れ替える）。命令にはしない（書くたびに出来事が増えるため）。
 * - DELETE /api/staff/works/:work/kept 書いたことを消す。
 * writeOrigin は、書く要求を受ける画面の場所（Google の認証のとき）。違う場所からの要求は断る。
 * いまは本体と同じ場所から配り、応答の sandbox で本体から切り離す。作品用の別の場所（オリジン）に移すときは、
 * frame-ancestors と、画面の pagesOrigin（apps/web の open.ts）を替える（T-105・T-111）。
 */
export function registerStaffFiles(app: FastifyInstance, db: Db, { writeOrigin }: { writeOrigin?: string } = {}) {
  async function find(params: unknown, query: unknown, userId: UserId | undefined) {
    const target = Params.safeParse(params);
    const asked = Query.safeParse(query);
    if (!target.success || !asked.success || !userId) return undefined;
    const { path, v } = asked.data;
    const file = await readFile(db, userId, target.data.work, path, v);
    const { download, trial } = asked.data;
    return (
      file && {
        ...file,
        userId,
        workId: target.data.work,
        path,
        download: download !== undefined,
        trial: trial !== undefined,
      }
    );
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
      .send(isolatedPage(file.content, await readKept(db, file.userId, file.workId), file.trial));
  });

  /** 書いたことの経路の、相手の作品。 */
  function target(request: FastifyRequest) {
    const params = Params.safeParse(request.params);
    return params.success && request.user ? { workId: params.data.work, userId: request.user.userId } : undefined;
  }
  const foreign = (request: FastifyRequest) => writeOrigin !== undefined && !sameOrigin(request, writeOrigin);
  const invalid = { ok: false, code: "invalid", message: "要求が正しくありません。" };
  const missing = { ok: false, code: "not_found", message: "作品が見つかりません。" };
  const kept = "/api/staff/works/:work/kept";

  // 上限の字数を、1字ずつ番号で書いた JSON でも受けられる大きさ。
  app.put(kept, { preHandler: app.requireUser, bodyLimit: 2_000_000 }, async (request, reply) => {
    if (foreign(request)) return reply.code(403).send(invalid);
    const save = StaffKeptSave.safeParse(request.body);
    if (!save.success) return reply.code(400).send(invalid);
    const to = target(request);
    const done = to && (await writeKept(db, to.userId, to.workId, save.data, app.now().toISOString()));
    return done ? reply.code(204).send() : reply.code(404).send(missing);
  });

  app.delete(kept, { preHandler: app.requireUser }, async (request, reply) => {
    if (foreign(request)) return reply.code(403).send(invalid);
    const to = target(request);
    const done = to && (await eraseKept(db, to.userId, to.workId));
    return done ? reply.code(204).send() : reply.code(404).send(missing);
  });
}
