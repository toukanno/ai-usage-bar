// 応答が遅い・返らない取得で更新全体が無限待ちしないためのタイムアウト
// (#133/#136/#145)。制限時間を超えたら TimeoutError で打ち切り、
// 呼び出し側は通常の取得失敗として扱う。
class TimeoutError extends Error {
  constructor(ms) {
    super(`Timed out after ${ms}ms`);
    this.name = "TimeoutError";
    this.timeoutMs = ms;
  }
}

function withTimeout(promise, ms) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isTimeoutError(error) {
  return Boolean(error) && error.name === "TimeoutError";
}

module.exports = { TimeoutError, withTimeout, isTimeoutError };
