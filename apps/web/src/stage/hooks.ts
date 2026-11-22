import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "../ui/feedback.tsx";
import { motionMilliseconds } from "../ui/tokens/motion.ts";
import { spriteSource, type SpriteReader, type StageActor } from "./assets.ts";
import type { StageLine } from "./director.ts";

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
export function useTypewriter(line: StageLine | undefined, speed: number) {
  const [normal] = useState(() => motionMilliseconds("normal") || 240);
  const chars = useMemo(() => [...segmenter.segment(line?.text ?? "")].map((part) => part.segment), [line?.text]);
  const key = line?.lineId ?? "";
  const [progress, setProgress] = useState({ key: "", count: 0 });
  const revealed = useRef("");
  const cursor = useRef({ key: "", count: 0 });
  const count = progress.key === key ? progress.count : 0;
  useEffect(() => {
    if (!key) return;
    let index = cursor.current.key === key ? cursor.current.count : 0,
      timer = 0,
      stopped = false;
    const interval = Math.max(8, normal / 10 / speed);
    const tick = () => {
      if (stopped || revealed.current === key) return;
      index++;
      cursor.current = { key, count: index };
      setProgress({ key, count: index });
      if (index < chars.length)
        timer = window.setTimeout(tick, /[。、！？.!?]/.test(chars[index - 1] ?? "") ? normal / speed : interval);
    };
    timer = window.setTimeout(tick, interval);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [key, chars, speed, normal]);
  return {
    text: chars.slice(0, count).join(""),
    complete: !line || count >= chars.length,
    reveal: () => {
      revealed.current = key;
      cursor.current = { key, count: chars.length };
      setProgress({ key, count: chars.length });
    },
  };
}

export interface PresentedSprite {
  actor: StageActor;
  id: string;
  url: string;
  previous?: string;
  line?: StageLine;
  failed: boolean;
  serial: number;
}
export function usePresentedSprite(
  actor: StageActor,
  line: StageLine | undefined,
  resolution: "1024" | "2048",
  loader: SpriteReader,
  record: (code: string, detail: string) => void,
) {
  const reduced = useReducedMotion();
  const [crossDuration] = useState(() => motionMilliseconds("cross") || 120);
  const [shown, setShown] = useState<PresentedSprite>(() => ({
    actor,
    ...spriteSource(actor, actor.manifest.defaultSprite, resolution),
    failed: false,
    serial: 0,
  }));
  const requested = line?.spriteId ?? (shown.actor.id === actor.id ? shown.id : actor.manifest.defaultSprite);
  const target = spriteSource(actor, requested, resolution);
  useEffect(() => {
    let active = true;
    if (target.fallback) record("missing_sprite", requested);
    void loader
      .load(target.url)
      .then((url) => {
        if (active)
          setShown((previous) => ({
            actor,
            id: target.id,
            url,
            previous: !reduced && previous.url !== url ? previous.url : undefined,
            line,
            failed: false,
            serial: previous.serial + (previous.line?.lineId === line?.lineId ? 0 : 1),
          }));
      })
      .catch(() => {
        if (!active) return;
        record("sprite_load_failed", requested);
        const neutral = spriteSource(actor, actor.manifest.defaultSprite, resolution);
        void loader
          .load(neutral.url)
          .then((url) => {
            if (active)
              setShown((previous) => ({
                actor,
                id: neutral.id,
                url,
                previous: !reduced && previous.url !== url ? previous.url : undefined,
                line,
                failed: false,
                serial: previous.serial + 1,
              }));
          })
          .catch(() => {
            if (active)
              setShown((previous) => ({
                actor,
                id: neutral.id,
                url: "",
                line,
                failed: true,
                serial: previous.serial + 1,
              }));
          });
      });
    return () => {
      active = false;
    };
  }, [actor, line, target.url, target.id, target.fallback, requested, loader, record, resolution, reduced]);
  useEffect(() => {
    if (!shown.previous) return;
    const url = shown.url;
    const timer = window.setTimeout(
      () =>
        setShown((current) =>
          current.url === url && current.previous ? { ...current, previous: undefined } : current,
        ),
      reduced ? 0 : crossDuration,
    );
    return () => window.clearTimeout(timer);
  }, [shown.previous, shown.url, reduced, crossDuration]);
  return shown;
}

export function useBlink(
  actor: StageActor,
  sprite: string,
  lineKey: string,
  loader: SpriteReader,
  resolution: "1024" | "2048",
) {
  const reduced = useReducedMotion();
  const [blinkTiming] = useState(() => ({
    closed: motionMilliseconds("cross") || 120,
    between: motionMilliseconds("press") || 100,
  }));
  const enabled =
    !reduced &&
    actor.blink !== false &&
    sprite === actor.manifest.defaultSprite &&
    actor.look.sprites.some((id) => id === "neutral_blink") &&
    !!actor.manifest.sprites.neutral_blink;
  const [blink, setBlink] = useState({ key: "", closed: false });
  const key = `${actor.id}/${lineKey}`;
  const source = actor.manifest.sprites.neutral_blink;
  const url = source?.[resolution] ?? source?.["1024"];
  useEffect(() => {
    if (!enabled || !url) return;
    const timers: number[] = [];
    let stopped = false;
    const { closed, between } = blinkTiming;
    const later = (callback: () => void, ms: number) => {
      timers.push(window.setTimeout(callback, ms));
    };
    later(() => setBlink({ key, closed: false }), 0);
    void loader
      .load(url)
      .then(() => {
        const schedule = () =>
          later(
            () => {
              if (stopped) return;
              setBlink({ key, closed: true });
              later(() => setBlink({ key, closed: false }), closed);
              const double = Math.random() < 0.12;
              if (double) {
                later(() => setBlink({ key, closed: true }), closed + between);
                later(() => setBlink({ key, closed: false }), closed * 2 + between);
              }
              schedule();
            },
            3000 + Math.random() * 3000,
          );
        if (!stopped) schedule();
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [enabled, url, loader, key, blinkTiming]);
  return { url: actor.blink === false ? undefined : url, closed: enabled && blink.key === key && blink.closed };
}
