const test = require("node:test");
const assert = require("node:assert/strict");
const {
  formatTrayTitle,
  getUsageTone,
  isExpectedUsageLocation,
  looksLikeAuthPage,
  parseClaudeUsage,
  parseCodexUsage,
} = require("../src/parsers");

test("parseClaudeUsage extracts current and weekly usage blocks", () => {
  const items = parseClaudeUsage(`
    設定
    プラン使用制限
    現在のセッション
    4時間24分後にリセット
    6% 使用済み
    週間制限
    すべてのモデル
    9:00 (月)にリセット
    6% 使用済み
    Sonnetのみ
    9:00 (月)にリセット
    0% 使用済み
  `);

  assert.equal(items.length, 3);
  assert.deepEqual(items.map((item) => item.remainingPercent), [94, 94, 100]);
});

test("parseCodexUsage extracts remaining percentages from cards (multi-line format)", () => {
  const items = parseCodexUsage(`
    使用状況ダッシュボード
    残高
    5時間の使用制限
    92%
    残り
    リセット：17:16
    週あたりの使用制限
    61%
    残り
    リセット：2026/03/19 4:55
    GPT-5.3-Codex-Spark 5時間の使用制限
    100%
    残り
    GPT-5.3-Codex-Spark 週あたりの使用制限
    100%
    残り
    コードレビュー
    100%
    残り
  `);

  assert.equal(items.length, 5);
  assert.equal(items[0].label, "5-hour limit");
  assert.equal(items[0].remainingPercent, 92);
  assert.equal(items[1].remainingPercent, 61);
});

test("parseCodexUsage still works with single-line format", () => {
  const items = parseCodexUsage(`
    使用状況ダッシュボード
    残高
    5時間の使用制限
    97% 残り
    リセット: 17:16
    週あたりの使用制限
    62% 残り
    リセット: 2026/03/19 4:55
  `);

  assert.equal(items.length, 2);
  assert.equal(items[0].label, "5-hour limit");
  assert.equal(items[0].remainingPercent, 97);
  assert.equal(items[1].remainingPercent, 62);
});

test("looksLikeAuthPage detects login redirects", () => {
  assert.equal(looksLikeAuthPage("Log in to continue", "https://chatgpt.com/auth/login"), true);
  assert.equal(looksLikeAuthPage("使用状況ダッシュボード", "https://chatgpt.com/codex/settings/usage"), false);
});

test("isExpectedUsageLocation distinguishes redirected pages", () => {
  assert.equal(
    isExpectedUsageLocation("https://chatgpt.com/codex/settings/usage", "https://chatgpt.com/codex/settings/usage"),
    true,
  );
  assert.equal(
    isExpectedUsageLocation("https://chatgpt.com/", "https://chatgpt.com/codex/settings/usage"),
    false,
  );
});

test("formatTrayTitle prefers primary metrics", () => {
  const title = formatTrayTitle({
    providers: {
      claude: {
        status: "ok",
        items: [{ id: "current-session", remainingPercent: 94 }],
      },
      codex: {
        status: "ok",
        items: [{ id: "5-hours-of-usage-limit", remainingPercent: 97 }],
      },
    },
  });

  assert.equal(title, "C:94% / O:97%");
});

test("getUsageTone applies requested thresholds", () => {
  assert.equal(getUsageTone(81), "good");
  assert.equal(getUsageTone(80), "warn");
  assert.equal(getUsageTone(50), "bad");
});

test("tray prefers account-wide limits when model-specific cards appear first", () => {
  const items = parseCodexUsage(`
    GPT-5.3-Codex-Spark Weekly limit
    100% remaining
    Weekly limit
    38.5% remaining
    GPT-5.3-Codex-Spark 5-hour limit
    90% remaining
    5-hour limit
    57% remaining
  `);
  assert.equal(new Set(items.map((item) => item.id)).size, 4);
  const state = { providers: { codex: { status: "loading", items } } };
  assert.equal(formatTrayTitle(state), "C:-- / O:38.5%");
  assert.equal(formatTrayTitle(state, "session"), "C:-- / O:57%");
});

test("Claude blocks do not borrow usage or reset times from the next block", () => {
  const items = parseClaudeUsage(`
    Current session
    All models
    Resets at 10:00
    40% used
  `);
  assert.equal(items[0].remainingPercent, null);
  assert.equal(items[0].resetText, null);
  assert.equal(items[1].remainingPercent, 60);
});

test("usage URL matches trailing slashes and rejects sibling routes", () => {
  const usage = "https://chatgpt.com/codex/settings/usage";
  assert.equal(isExpectedUsageLocation(usage + "/?tab=limits", usage), true);
  assert.equal(isExpectedUsageLocation(usage + "-history", usage), false);
});

test("out-of-range percentages are ignored", () => {
  const items = parseCodexUsage(`
    Weekly limit
    101% remaining
    5-hour limit
    0% remaining
  `);
  assert.deepEqual(items.map((item) => item.remainingPercent), [0]);
});

test("Codex associates reset times with their own card regardless of position", () => {
  const items = parseCodexUsage(`
    Weekly limit
    38% remaining
    5-hour limit
    Resets at 16:00
    60% remaining
  `);
  assert.equal(items[0].resetText, null);
  assert.equal(items[1].resetText, "Resets at 16:00");
});

test("Codex parses full-width digits and deduplicates equivalent labels", () => {
  const items = parseCodexUsage(`
    Weekly limit
    ４０．５％ remaining
    週あたりの使用制限
    残り 25%
  `);
  assert.equal(items.length, 1);
  assert.equal(items[0].remainingPercent, 40.5);
});

test("Codex does not attribute credit balances to quota cards", () => {
  const items = parseCodexUsage(`
    Weekly limit
    Credits
    70% remaining
    5-hour limit
    60% remaining
  `);
  assert.deepEqual(items.map((item) => item.id), ["5-hour-limit"]);
});

test("Claude waits when usage headings appear before percentage data", () => {
  assert.throws(() => parseClaudeUsage("Current session\nResets at 10:00"), /percentages/);
});

const { resolveProviderUrl } = require("../src/parsers");

test("resolveProviderUrl keeps overrides inside the documented scope", () => {
  const fallback = "https://claude.ai/settings/usage";
  assert.equal(resolveProviderUrl(undefined, fallback, ["claude.ai"]), fallback);
  assert.equal(resolveProviderUrl("", fallback, ["claude.ai"]), fallback);
  assert.equal(
    resolveProviderUrl("https://www.claude.ai/settings/usage", fallback, ["claude.ai"]),
    "https://www.claude.ai/settings/usage"
  );
  // Out of scope: other hosts, look-alike hosts, non-https, garbage.
  for (const bad of [
    "https://example.com/settings/usage",
    "https://claude.ai.example.com/settings/usage",
    "https://evilclaude.ai/settings/usage",
    "http://claude.ai/settings/usage",
    "file:///etc/passwd",
    "not a url",
  ]) {
    assert.equal(resolveProviderUrl(bad, fallback, ["claude.ai"]), fallback, bad);
  }
});

test("session and weekly frames are not swapped regardless of order (#79)", () => {
  const items = parseClaudeUsage(`
    All models
    Resets Monday 9:00
    80% used
    Current session
    Resets in 2 hours
    10% used
  `);
  const state = { providers: { claude: { status: "ok", items } } };
  assert.equal(formatTrayTitle(state), "C:20% / O:--");
  assert.equal(formatTrayTitle(state, "session"), "C:90% / O:--");
  const codex = parseCodexUsage(`
    Weekly limit
    30% remaining
    5-hour limit
    70% remaining
  `);
  const codexState = { providers: { codex: { status: "ok", items: codex } } };
  assert.equal(formatTrayTitle(codexState), "C:-- / O:30%");
  assert.equal(formatTrayTitle(codexState, "session"), "C:-- / O:70%");
});

test("100% used is 0% remaining and 0% used is 100% remaining (#81/#82)", () => {
  const claude = parseClaudeUsage(`
    Current session
    100% used
    All models
    0% used
  `);
  assert.deepEqual(claude.map((i) => i.remainingPercent), [0, 100]);
  const codex = parseCodexUsage(`
    5-hour limit
    0% remaining
    Weekly limit
    100% remaining
  `);
  assert.deepEqual(codex.map((i) => i.remainingPercent), [0, 100]);
});

test("decimal percentages round the same in tray and detail (#83)", () => {
  const items = parseClaudeUsage("Current session\n61.44% used\nAll models\n61.45% used");
  // remaining 38.56 -> 38.6 / 38.55 -> 38.6 (1桁丸めで一致)
  const state = { providers: { claude: { status: "ok", items } } };
  assert.equal(formatTrayTitle(state, "session"), "C:38.6% / O:--");
  assert.equal(formatTrayTitle(state), "C:38.6% / O:--");
});

test("extra-usage and billing cards are not quota (#89)", () => {
  const codex = parseCodexUsage(`
    Weekly limit
    40% remaining
    Extra usage
    90% remaining
    追加使用量
    80% remaining
    Billing
    70% remaining
  `);
  assert.deepEqual(codex.map((i) => i.id), ["weekly-limit"]);
  const claude = parseClaudeUsage(`
    All models
    Resets Monday 9:00
    Extra usage
    50% used
    Current session
    20% used
  `);
  assert.equal(claude.find((i) => i.id === "weekly-all-models").remainingPercent, null);
  assert.equal(claude.find((i) => i.id === "current-session").remainingPercent, 80);
});

test("Japanese and English dashboards parse the same frames (#94/#95)", () => {
  const ja = parseClaudeUsage("現在のセッション\n10% 使用済み\nすべてのモデル\n30% 使用済み\nSonnetのみ\n5% 使用済み");
  const en = parseClaudeUsage("Current session\n10% used\nAll models\n30% used\nSonnet only\n5% used");
  assert.deepEqual(ja.map((i) => [i.id, i.remainingPercent]), en.map((i) => [i.id, i.remainingPercent]));
  const codexJa = parseCodexUsage("5時間の使用制限\n90% 残り\n週あたりの使用制限\n60% 残り");
  const codexEn = parseCodexUsage("5-hour limit\n90% remaining\nWeekly limit\n60% remaining");
  assert.deepEqual(codexJa.map((i) => [i.id, i.remainingPercent]), codexEn.map((i) => [i.id, i.remainingPercent]));
});

const { looksLikeUnsupportedPlan } = require("../src/parsers");

test("unsupported-plan text is distinguished from parse failure (#98)", () => {
  assert.equal(looksLikeUnsupportedPlan("この機能は現在のプランには含まれていません"), true);
  assert.equal(looksLikeUnsupportedPlan("Codex is not included in your plan. Upgrade your plan."), true);
  assert.equal(looksLikeUnsupportedPlan("週あたりの使用制限 60% 残り"), false);
  assert.throws(() => parseCodexUsage("現在のプランには含まれていません"), /not found/);
});

test("first display with only one or both providers logged in (#70/#71/#72)", () => {
  const claudeOnly = { providers: {
    claude: { status: "ok", items: [{ id: "weekly-all-models", remainingPercent: 80 }] },
    codex: { status: "needs-auth", items: [] },
  } };
  assert.equal(formatTrayTitle(claudeOnly), "C:80% / O:--");
  const codexOnly = { providers: {
    claude: { status: "needs-auth", items: [] },
    codex: { status: "ok", items: [{ id: "weekly-limit", remainingPercent: 55 }] },
  } };
  assert.equal(formatTrayTitle(codexOnly), "C:-- / O:55%");
  const both = { providers: { ...claudeOnly.providers, codex: codexOnly.providers.codex } };
  assert.equal(formatTrayTitle(both), "C:80% / O:55%");
});
