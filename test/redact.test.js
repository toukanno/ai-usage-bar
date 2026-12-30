const assert = require("node:assert/strict");
const test = require("node:test");
const { redactString, redactMeta, serializeMeta } = require("../src/redact");

test("sensitive keys are redacted at any depth (#210)", () => {
  const out = redactMeta({
    code: "ECONNRESET",
    sessionKey: "abc123",
    nested: { cookie: "session=xyz", authorization: "Bearer abc", accountId: "u-1", email: "a@example.com" },
    list: [{ token: "t" }, { domain: "claude.ai" }],
  });
  const text = JSON.stringify(out);
  for (const secret of ["abc123", "xyz", "u-1", "a@example.com"]) {
    assert.ok(!text.includes(secret), secret);
  }
  assert.equal(out.code, "ECONNRESET");
  assert.equal(out.list[1].domain, "claude.ai");
});

test("secrets inside strings and errors are redacted (#212)", () => {
  assert.ok(!redactString("failed Bearer abc.def-123 retry").includes("abc.def"));
  assert.ok(!redactString("sessionKey=zzz; other=1").includes("zzz"));
  assert.ok(!redactString("user a@example.com failed").includes("a@example.com"));
  const out = serializeMeta(new Error("token=secretvalue boom"));
  assert.ok(!out.includes("secretvalue"));
  assert.ok(out.includes("boom"));
});

test("non-sensitive diagnostics survive", () => {
  assert.equal(serializeMeta({ code: "ENOENT", version: "1.2.3" }), ' {"code":"ENOENT","version":"1.2.3"}');
  assert.equal(serializeMeta(null), "");
  assert.equal(redactString("version 1.2.3 ready"), "version 1.2.3 ready");
});
