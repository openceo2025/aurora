import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";

export type FeedbackKind = "press" | "success";
export interface FeedbackSettings {
  vibration: boolean;
  sound: boolean;
  onSound?: (kind: FeedbackKind) => void;
}
const FeedbackContext = createContext<FeedbackSettings>({ vibration: false, sound: false });

export function FeedbackProvider({ children, ...settings }: FeedbackSettings & { children: ReactNode }) {
  return <FeedbackContext value={settings}>{children}</FeedbackContext>;
}

export function useFeedback() {
  const settings = useContext(FeedbackContext);
  return (kind: FeedbackKind = "press") => {
    if (settings.vibration && typeof navigator.vibrate === "function")
      navigator.vibrate(kind === "success" ? [8, 35, 8] : 8);
    if (settings.sound) settings.onSound?.(kind);
  };
}

const media = "(prefers-reduced-motion: reduce)";
const subscribe = (listener: () => void) => {
  const query = window.matchMedia?.(media);
  query?.addEventListener("change", listener);
  return () => query?.removeEventListener("change", listener);
};
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(media).matches ?? false,
    () => true,
  );
}

/** 音源を持つ呼び出し元へ差し替え可能。AudioContextは押された後だけ作る。 */
export function createTapSound() {
  let audio: AudioContext | undefined;
  return {
    play(kind: FeedbackKind) {
      if (typeof AudioContext === "undefined") return;
      audio ??= new AudioContext();
      void audio.resume().catch(() => undefined);
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = kind === "success" ? 660 : 440;
      gain.gain.setValueAtTime(0.018, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.06);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.065);
    },
    dispose() {
      void audio?.close();
      audio = undefined;
    },
  };
}
