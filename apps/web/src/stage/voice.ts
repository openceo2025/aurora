export type VoiceAudio = Pick<
  HTMLAudioElement,
  "src" | "preload" | "volume" | "muted" | "currentTime" | "onended" | "play" | "pause" | "load"
>;
export type VoiceStatus = "idle" | "loading" | "playing" | "ended" | "blocked";
/** 音声素材の接続口。古いplayの完了が次の台詞へ作用しないよう通し番号で守る。 */
export class VoicePlayer {
  private cache = new Map<string, VoiceAudio>();
  private current?: VoiceAudio;
  private generation = 0;
  private volume = 0.65;
  private muted = false;
  private listeners = new Set<() => void>();
  private status: VoiceStatus = "idle";
  private factory: (url: string) => VoiceAudio;
  constructor(factory: (url: string) => VoiceAudio = (url) => new Audio(url)) {
    this.factory = factory;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.status;
  private update(status: VoiceStatus) {
    this.status = status;
    for (const listener of this.listeners) listener();
  }
  private audio(url: string) {
    let audio = this.cache.get(url);
    if (!audio) {
      audio = this.factory(url);
      audio.preload = "auto";
      audio.load();
      this.cache.set(url, audio);
    }
    for (const [key, cached] of this.cache) {
      if (this.cache.size <= 4) break;
      if (cached !== this.current) {
        cached.pause();
        cached.src = "";
        cached.load();
        this.cache.delete(key);
      }
    }
    return audio;
  }
  preload(urls: readonly string[]) {
    for (const url of urls.slice(0, 3)) this.audio(url);
  }
  setOptions(volume: number, muted: boolean) {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.current) {
      this.current.volume = this.volume;
      this.current.muted = muted;
    }
  }
  start(url?: string) {
    this.stop();
    if (!url) {
      this.update("ended");
      return;
    }
    const token = this.generation;
    this.current = this.audio(url);
    this.current.currentTime = 0;
    this.current.volume = this.volume;
    this.current.muted = this.muted;
    this.current.onended = () => {
      if (token === this.generation) this.update("ended");
    };
    this.update("loading");
    this.resume();
  }
  resume = () => {
    if (!this.current) return;
    const token = this.generation;
    void this.current
      .play()
      .then(() => {
        if (token === this.generation) this.update("playing");
      })
      .catch(() => {
        if (token === this.generation) this.update("blocked");
      });
  };
  stop() {
    this.generation++;
    if (this.current) {
      this.current.pause();
      this.current.onended = null;
      this.current.currentTime = 0;
    }
    this.current = undefined;
    this.update("idle");
  }
  dispose() {
    this.stop();
    for (const audio of this.cache.values()) {
      audio.pause();
      audio.src = "";
      audio.load();
    }
    this.cache.clear();
  }
}
