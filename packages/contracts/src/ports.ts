// 外部サービスへの接続口。生成の関門（apps/server/src/gateway）だけが、これを呼ぶ。
// 提供元を1社足すのは、この形に合わせた部品を1つ書き、設定に1行足すこと。
// 通常の試験は、決まった答えを返す偽の部品で動かす。

/** 使った量と原価。原価は 1/1,000,000 米ドルの整数。 */
export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
  /** 文字数、枚数、秒数など、提供元の課金の単位での量。 */
  units?: number;
  costMicroUsd: number;
}

/**
 * 中止の合図。AbortSignal と同じ形の、最小の型。
 * ブラウザの型（DOM）にも Node の型にも頼らないために、ここで決める。本物の AbortSignal を、そのまま渡せる。
 */
export interface AbortSignalLike {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

/** どの呼び出しにも付く。同じキーの呼び出しは、1回だけ課金される。 */
export interface CallContext {
  idempotencyKey: string;
  signal?: AbortSignalLike;
}

// ── 文章 ───────────────────────────────────────

export type TextPart = { type: "text"; text: string } | { type: "image"; bytes: Uint8Array; mime: string };

export interface TextMessage {
  role: "user" | "assistant";
  content: string | TextPart[];
}

export interface TextRequest {
  model: string;
  system: string;
  messages: TextMessage[];
  maxOutputTokens: number;
  /** JSON だけを返させる。 */
  json?: boolean;
  temperature?: number;
}

export type TextChunk = { type: "delta"; text: string } | { type: "done"; text: string; usage: Usage };

export interface TextPort {
  /** 流しながら返す。最後に必ず done が1回来る。 */
  stream(request: TextRequest, context: CallContext): AsyncIterable<TextChunk>;
}

// ── 絵・音・声・映像 ───────────────────────────────

export interface MediaResult {
  bytes: Uint8Array;
  mime: string;
  width?: number;
  height?: number;
  seconds?: number;
  usage: Usage;
}

export interface ImageRequest {
  model: string;
  prompt: string;
  width: number;
  height: number;
  /** 同じ人物を保つための絵。 */
  references?: { bytes: Uint8Array; mime: string }[];
  transparent?: boolean;
  seed?: number;
}

export interface ImagePort {
  generate(request: ImageRequest, context: CallContext): Promise<MediaResult>;
}

export interface MusicRequest {
  model: string;
  /** 曲調の説明。 */
  prompt: string;
  /** 歌詞。省くと歌のない曲。 */
  lyrics?: string;
  seconds: number;
}

export interface MusicPort {
  generate(request: MusicRequest, context: CallContext): Promise<MediaResult>;
}

export interface SpeechRequest {
  model: string;
  /** 提供元での声の番号。 */
  voice: string;
  text: string;
  /** 気持ちや話し方の指示。対応していない提供元は無視する。 */
  style?: string;
}

export interface SpeechPort {
  speak(request: SpeechRequest, context: CallContext): Promise<MediaResult>;
}

export interface VideoRequest {
  /** 絵を順に見せる。 */
  frames: { bytes: Uint8Array; mime: string; seconds: number }[];
  audio?: { bytes: Uint8Array; mime: string };
  width: number;
  height: number;
}

export interface VideoPort {
  compose(request: VideoRequest, context: CallContext): Promise<MediaResult>;
}

// ── 検査 ───────────────────────────────────────

export type ModerationReason =
  "real_person" | "existing_character" | "sexual" | "minor" | "violence" | "self_harm" | "personal_data" | "other";

export interface ModerationRequest {
  text?: string;
  image?: { bytes: Uint8Array; mime: string };
  /** 公開の前の検査か。公開の前は厳しくする。 */
  forRelease: boolean;
  /**
   * 利用者と社員の会話の検査か（T-091）。会話では、利用者が自分の子どもや家族・知人（18歳未満を含む）の話を
   * することを受ける。18歳未満を性的に扱う内容や、危害をあおる内容は止める。省くと作品の検査（受けない）。
   */
  conversation?: boolean;
}

export interface ModerationResult {
  allowed: boolean;
  reasons: ModerationReason[];
  /** 危機をうかがわせる言葉があったか。あれば、つくり手は役を離れて相談先を示す。 */
  crisis: boolean;
  usage: Usage;
}

export interface ModerationPort {
  check(request: ModerationRequest, context: CallContext): Promise<ModerationResult>;
}

// ── 置き場 ──────────────────────────────────────

/** 作品の部品を置く場所。はじめはディスク、あとで外部の保管サービスに替える。 */
export interface StoragePort {
  put(key: string, bytes: Uint8Array, mime: string): Promise<{ url: string; sha256: string }>;
  get(key: string): Promise<Uint8Array | undefined>;
  delete(key: string): Promise<void>;
}

/** 航海記録や認証情報を送らず、調べたい言葉に合う公開記事を探す。 */
export interface ReferenceSearchPort<Signal> {
  search(words: string, signal: Signal): Promise<{ title: string; url: string }[]>;
}

/** 関門が持つ接続口の一式。 */
export interface Ports {
  text: { house: TextPort; premium: TextPort };
  image: ImagePort;
  music: MusicPort;
  speech: SpeechPort;
  video: VideoPort;
  moderation: ModerationPort;
  storage: StoragePort;
}
