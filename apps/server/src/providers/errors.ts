/** 提供元が処理開始前に拒否したと確認できる場合だけ再試行できる。 */
export class ProviderRejected extends Error {
  readonly retryable: boolean;
  constructor(retryable: boolean) {
    super("提供元が生成の要求を受け付けませんでした。");
    this.retryable = retryable;
  }
}
