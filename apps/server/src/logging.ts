import type { FastifyServerOptions } from "fastify";

type FastifyLogger = Exclude<FastifyServerOptions["logger"], boolean | undefined>;

/**
 * エラーを記録するときに、残してよい項目。
 * データベースのエラーの detail（「Key (email)=(…)」）、where、parameters などには、利用者の値が入るので残さない。
 */
export interface SerializedError {
  [key: string]: unknown;
  type: string;
  message: string;
  stack: string;
}

export function serializeError(error: unknown): SerializedError {
  if (!(error instanceof Error)) return { type: typeof error, message: "", stack: "" };
  const code = (error as { code?: unknown }).code;
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return {
    type: error.name,
    message: error.message,
    ...(typeof code === "string" ? { code } : {}),
    ...(typeof statusCode === "number" ? { statusCode } : {}),
    stack: error.stack ?? "",
  };
}

/**
 * 記録の決まり：クッキー、認証ヘッダー、問い合わせ（?以降。認証の code や state が入る）を、記録に出さない。
 * 要求は、番号・メソッド・道筋だけを記録する。エラーは、serializeError の項目だけを記録する。
 * stream を渡すと、標準出力のかわりに、そこへ書く（試験で、記録の中身を調べるため）。
 */
export function loggerOptions(level: string, stream?: { write(message: string): void }): FastifyLogger {
  return {
    level,
    ...(stream ? { stream } : {}),
    redact: {
      paths: [
        "req.headers.cookie",
        "req.headers.authorization",
        'req.headers["x-dev-user"]',
        'res.headers["set-cookie"]',
      ],
      remove: true,
    },
    serializers: {
      req: (request) => ({ id: request.id, method: request.method, path: request.url.split("?")[0] }),
      res: (reply) => ({ statusCode: reply.statusCode }),
      err: serializeError,
    },
  };
}
