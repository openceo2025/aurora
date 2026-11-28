import type { Ports } from "@aurora/contracts";
import { z } from "zod";

const Material = z.object({ brief: z.string() });
const fields: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function escape(text: string) {
  return text.replace(/[&<>"']/g, (char) => fields[char] ?? char);
}
function page(title: string, mode: string, body: string) {
  return (
    '<!doctype html><html lang="ja"><meta charset="utf-8"><title>' +
    escape(title) +
    "</title><style>" +
    "html{color-scheme:light}body{margin:0;padding:clamp(18px,5vw,48px);background:#f5eddd;color:#29282b;font:16px/1.75 system-ui,sans-serif}" +
    "main{max-width:37rem;margin:auto}header{margin:0 0 1.5rem;border-bottom:1px solid #b8a48f;padding-bottom:1rem}" +
    "small{display:block;color:#5c3c34;margin-bottom:0.35rem}h1{font:700 clamp(1.55rem,6vw,2.4rem)/1.35 Georgia,serif;margin:0}" +
    "details{border:1px solid #b8a48f;background:#fff9ec;border-radius:.65rem;margin:.65rem 0;padding:.7rem 1rem}" +
    "summary,label{cursor:pointer;font-weight:650}section{margin:1.5rem 0}a{color:#743b32}" +
    "input[type=checkbox]{width:1.1rem;height:1.1rem;accent-color:#755045}.done{display:none}input:checked~.done{display:block}" +
    "</style><main><header><small>" +
    escape(mode) +
    " · ローカル試遊作品</small><h1>" +
    escape(title) +
    "</h1></header>" +
    body +
    "</main></html>"
  );
}

export function localAtelier(next: Ports["text"]["house"]): Ports["text"]["house"] {
  return {
    async *stream(input, context) {
      if (!input.system?.includes("舞台裏の進行であり")) {
        yield* next.stream(input, context);
        return;
      }
      const message = input.messages.at(-1)?.content;
      const material = Material.safeParse(JSON.parse(typeof message === "string" ? message : "{}"));
      const theme = (material.success ? material.data.brief.trim() : "").slice(0, 90) || "帰り道の灯り";
      const words = escape(theme);
      const game = input.system.includes("ジャンルは「ゲーム」");
      const web = input.system.includes("ジャンルは「Web・アプリ」");
      const title = game ? "夜番の合図" : web ? "小さな案内帖" : "最終便が待つあいだ";
      const text = input.json
        ? JSON.stringify({
            title,
            concept: game
              ? "夜番の見習いになり、積み荷の行き先を当てる。"
              : web
                ? "誰かに渡せる簡単な案内を作る。"
                : "最終便の運転手が小さな選択をする。",
            contribution:
              "「" +
              theme +
              "」を、" +
              (game ? "行き先を示す合図" : web ? "案内の目的" : "扉を開けるきっかけ") +
              "にする。",
            outline: game
              ? ["札を読む", "荷物を選ぶ", "正しい場所に届ける"]
              : web
                ? ["準備を見る", "一つ試す", "渡す前に見直す"]
                : ["鍵を返す", "合図に気づく", "扉を開ける"],
          })
        : game
          ? page(
              title,
              "ゲーム",
              "<p>夜の配達所に、差出人のない小包が三つ。見回りに出る前に、合図と同じ札の小包を一つだけ裏口へ運んでください。</p><details open><summary>引き継ぎ帳を読む</summary><p>今夜の合図は「" +
                words +
                "」。宛先の名前で選ぶと、表の受付に戻ってしまいます。</p></details><details><summary>港三丁目の札</summary><p>表の受付に戻ってきました。引き継ぎ帳で、場所の名前と合図の違いを読み直せます。</p></details><details><summary>" +
                words +
                "の札</summary><p>裏口の鍵が開きました。中身は、夜番の机に足りなかったランプ。これで引き継ぎ帳を読めます。</p></details><details><summary>宛先が空白の札</summary><p>荷物は保留棚へ。札のない箱はここで預かり、合図のある荷物を探してください。</p></details>",
            )
          : web
            ? page(
                title,
                "Web・アプリ",
                "<p>「" +
                  words +
                  '」を誰かに渡す前に、伝えたいことを順番に整えるチェックリストです。</p><section><h2>渡す準備</h2><p><input id="purpose" type="checkbox"><label for="purpose"> 何に使うかをひとことで言える</label><span class="done">目的が決まりました。次は使いはじめの一歩です。</span></p><p><input id="first" type="checkbox"><label for="first"> 最初にやることを一つに絞った</label><span class="done">使い方を、最初から説明し直さずに渡せます。</span></p><details><summary>渡す前の例を開く</summary><p>「' +
                  words +
                  "」のために用意しました。まず必要なものを一つ確かめて、あとから使うものは別に置いてください。</p></details></section>",
              )
            : "最終便の鍵を返しに行くと、無人の待合室に「" +
              theme +
              "」と書いた札が立っていた。いつもと違う札が立った日は、知らない誰かがもう一人乗る決まりだった。\n\n運転手は外灯を消しかけた手を止めた。今日は自分が最後の客になるつもりだった。明日からは違う路線に行く。座席に座ってみれば、通るたびに見ていた店の灯りが、ほんとうはどれくらい遠いのか分かると思ったのだ。\n\nドアの外で、小さな靴音がした。乗ってきた人は切符を二枚置いた。「一枚は帰ってこない人の分。もう一枚は私のです」\n\n運転手は一枚だけ受け取った。それから、いちばんよく外が見える席を指した。そこは自分が座ろうとしていた席だった。鍵を回すと、明日からよそへ運ぶはずのバスが、今夜だけはいつもの道を走り出した。";
      yield { type: "delta", text };
      yield { type: "done", text, usage: { costMicroUsd: 0 } };
    },
  };
}
