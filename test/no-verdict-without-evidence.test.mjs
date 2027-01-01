/**
 * #95 — a verdict that established nothing is NOT_EVALUATED, never COMPLIANT.
 *
 * Before the guard, an evaluation in which every applicable rule was skipped (or every rule was
 * declared not-applicable) fell through to the final `else` and reported COMPLIANT: nothing failed,
 * therefore everything passed. COMPLIANT means "everything checked passed", which is false when
 * nothing was checked.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFile, mkdtemp, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, STATUS } from "../scripts/compliance.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "scripts/standards.mjs");
const TODAY = "2026-12-23";

function rule(over = {}) {
  return {
    id: "leakage.example", kind: "requirement", title: "Example", standard: 8, requirement: "R1",
    category: "leakage", level: "required", severity: "error", verification: "code-analysis",
    assurance: "partial", nonExemptible: false, attestable: false, triggers: [], introducedIn: "1.0.0",
    description: "d", rationale: "r", remediation: "fix it", evidenceExpected: "e", $assuranceNote: "n",
    deprecatedIn: null, supersededBy: null, removedIn: null, ...over,
  };
}
const catalog = (rules) => ({
  rules: new Map(rules.map((r) => [r.id, r])), invariants: new Map(), byCategory: new Map(), byKind: new Map(),
});
const run = (opts) =>
  evaluate({ findings: [], evaluated: [], invariantFindings: [], today: TODAY, digests: new Map(), ...opts });

function cli(dir) {
  const r = spawnSync(process.execPath, [CLI, "evaluate", `--dir=${dir}`, "--json"], { encoding: "utf8" });
  return { code: r.status, json: JSON.parse(r.stdout) };
}

test("every applicable rule skipped is NOT_EVALUATED, not COMPLIANT", () => {
  const v = run({ catalog: catalog([rule()]), policy: { rules: {} }, evaluated: [] });
  assert.equal(v.status, STATUS.NOT_EVALUATED);
});

test("every rule declared not-applicable is NOT_EVALUATED, not COMPLIANT", () => {
  const v = run({
    catalog: catalog([rule()]),
    policy: { rules: {}, applicability: { "leakage.example": { status: "not-applicable", reason: "no data here" } } },
    evaluated: ["leakage.example"],
  });
  assert.equal(v.status, STATUS.NOT_EVALUATED);
});

test("one established passing rule still yields COMPLIANT", () => {
  const v = run({ catalog: catalog([rule()]), policy: { rules: {} }, evaluated: ["leakage.example"] });
  assert.equal(v.status, STATUS.COMPLIANT);
});

test("a real failure is still NON_COMPLIANT", () => {
  const v = run({
    catalog: catalog([rule()]), policy: { rules: {} }, evaluated: ["leakage.example"],
    findings: [{ rule: "leakage.example", message: "leak" }],
  });
  assert.equal(v.status, STATUS.NON_COMPLIANT);
});

test("this repository's own evaluation reports NOT_EVALUATED and exits 2", () => {
  const res = cli(ROOT);
  assert.equal(res.json.status, "NOT_EVALUATED");
  assert.equal(res.code, 2);
  assert.equal(res.json.summary.passed, 0);
});

test("a fixture that really evaluates passing rules is COMPLIANT and exits 0", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "mls-95-"));
  try {
    await cp(path.join(ROOT, "test/fixtures/clean-repo"), dir, { recursive: true });
    await writeFile(path.join(dir, "project-policy.yml"), 'standardVersion: "1.0.0"\nproject: "under-test"\nexceptions: []\n');
    const res = cli(dir);
    assert.equal(res.json.status, "COMPLIANT");
    assert.equal(res.code, 0);
    assert.ok(res.json.summary.passed > 0, "a COMPLIANT verdict must rest on at least one passed rule");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
