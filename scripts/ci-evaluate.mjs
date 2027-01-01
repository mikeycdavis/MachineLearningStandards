#!/usr/bin/env node
/**
 * CI gate for `evaluate`, asserting both directions (#95).
 *
 * 1. This repository, which has no ML subject and declares every rule not-applicable, must report
 *    NOT_EVALUATED (exit 2). Passing here would be the false green the verdict guard exists to stop.
 * 2. A fixture that really evaluates passing rules must report COMPLIANT (exit 0) on at least one
 *    passed rule, so the guard cannot be satisfied by a verdict engine that never says COMPLIANT.
 */
import { spawnSync } from "node:child_process";
import { mkdtemp, cp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "scripts/standards.mjs");

function evaluate(dir) {
  const r = spawnSync(process.execPath, [CLI, "evaluate", `--dir=${dir}`, "--json"], { encoding: "utf8" });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* configuration error */ }
  return { code: r.status, json, stderr: r.stderr };
}

const failures = [];
const self = evaluate(ROOT);
if (self.json?.status !== "NOT_EVALUATED" || self.code !== 2) {
  failures.push(`self-evaluation: expected NOT_EVALUATED exit 2, got ${self.json?.status} exit ${self.code} ${self.stderr?.trim() ?? ""}`);
} else if (self.json.summary?.passed !== 0) {
  failures.push(`self-evaluation: expected 0 passed rules, got ${self.json.summary?.passed}`);
}

const dir = await mkdtemp(path.join(tmpdir(), "mls-ci-"));
try {
  await cp(path.join(ROOT, "test/fixtures/clean-repo"), dir, { recursive: true });
  await writeFile(path.join(dir, "project-policy.yml"), 'standardVersion: "1.0.0"\nproject: "ci-fixture"\nexceptions: []\n');
  const fx = evaluate(dir);
  if (fx.json?.status !== "COMPLIANT" || fx.code !== 0 || !(fx.json.summary.passed > 0)) {
    failures.push(`fixture: expected COMPLIANT exit 0 with passed > 0, got ${fx.json?.status} exit ${fx.code} ${fx.stderr?.trim() ?? ""}`);
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log("ci-evaluate: self-evaluation NOT_EVALUATED (exit 2); fixture COMPLIANT (exit 0, passed > 0).");
