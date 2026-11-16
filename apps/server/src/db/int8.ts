/**
 * PostgreSQL の bigint（int8）を、JavaScript の number として読む。
 * 台帳は整数だけで持つが、どちらの入口でも同じ型（number）で返し、安全に扱えない大きさなら止める。
 */
export const INT8_OID = 20;

export function parseInt8(text: string): number {
  const value = Number(text);
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("bigint の値が、number で安全に扱える範囲（±2^53）を超えています");
  }
  return value;
}
