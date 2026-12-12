/**
 * 新しい番号（UUID v4）。命令、作品、頼みに使う。
 * crypto.randomUUID は安全な接続（https か自分のPC）でしか使えないので、同じネットワークのスマホから開いても動く
 * getRandomValues から作る。画面の番号は、どこでもこれで作る。
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
