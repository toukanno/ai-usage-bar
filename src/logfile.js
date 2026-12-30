"use strict";

// ログ保持量の上限 (#213): 本体 1MB + 退避 1 世代 (.1) まで。
// 上限を超える追記前に退避し、古い退避は削除する。無制限に増えない。
const fs = require("fs");
const path = require("path");

const MAX_LOG_BYTES = 1024 * 1024;

function backupPath(filePath) {
  return `${filePath}.1`;
}

function appendLogLine(filePath, line, maxBytes = MAX_LOG_BYTES) {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : MAX_LOG_BYTES;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  let size = 0;
  try {
    size = fs.statSync(filePath).size;
  } catch {
    size = 0;
  }
  if (size > 0 && size + Buffer.byteLength(line) > limit) {
    fs.rmSync(backupPath(filePath), { force: true });
    fs.renameSync(filePath, backupPath(filePath));
  }
  fs.appendFileSync(filePath, line);
}

// 診断ログ導線 (#215): 開く前に保存先ファイル自体を用意する。
function ensureLogFile(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.closeSync(fs.openSync(filePath, "a"));
  return filePath;
}

module.exports = { MAX_LOG_BYTES, appendLogLine, ensureLogFile };
