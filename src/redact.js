// ログへ機密情報を出さないための伏せ字処理（Electron非依存）。
// セッション値・アカウント識別子・トークン類はキー名と文字列パターンの両方で落とす。
const SENSITIVE_KEY = /cookie|session|token|authorization|password|passwd|secret|api[-_]?key|credential|account|email|user[-_]?id/i;

function redactString(value) {
  return String(value)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(
      /\b(sessionKey|session|cookie|token|access_token|refresh_token|api[-_]?key|password|secret|authorization)\s*[:=]\s*[^\s,;]+/gi,
      "$1=[redacted]",
    )
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]");
}

function redactMeta(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value !== "object") return value;
  if (value instanceof Error) {
    return { message: redactString(value.message), stack: value.stack ? redactString(value.stack) : undefined };
  }
  if (depth >= 5) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => redactMeta(item, depth + 1));
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redactMeta(item, depth + 1);
  }
  return result;
}

function serializeMeta(meta) {
  if (!meta) return "";
  try {
    return ` ${JSON.stringify(redactMeta(meta))}`;
  } catch {
    return ` ${redactString(String(meta))}`;
  }
}

module.exports = { redactString, redactMeta, serializeMeta };
