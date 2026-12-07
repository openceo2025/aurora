/** 提供元が処理開始前に拒否したと確認できる場合だけ再試行できる。 */
export class ProviderRejected extends Error {
  readonly retryable: boolean;
  constructor(retryable: boolean) {
    super("提供元が生成の要求を受け付けませんでした。");
    this.retryable = retryable;
  }
}

/**
 * 結果が分からない失敗（処理したかもしれない）。再試行しない。
 * reason は中身を含まない符号（例：http_500、network、stream、finish_content_filter、no_text）。
 * 提供元の本文・URL・鍵・指示は、文言にも理由にも入れない（T-089）。
 */
export class ProviderUnknown extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super("文章の生成結果を確かめられませんでした。");
    this.reason = reason;
  }
}
