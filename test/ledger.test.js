import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import Ledger from '../src/ledger.js';

test('Ledger adds findings and prevents duplicates', () => {
  const dateStr = '2026-03-30-test';
  const ledger = new Ledger(dateStr);

  const f1 = { key: 'rule1:file.js:10', rule: 'rule1', file: 'file.js', line: 10, message: 'Bug 1' };
  const f2 = { key: 'rule1:file.js:10', rule: 'rule1', file: 'file.js', line: 10, message: 'Duplicate Bug 1' };
  const f3 = { key: 'rule2:file.js:20', rule: 'rule2', file: 'file.js', line: 20, message: 'Bug 2' };

  const added1 = ledger.addFindings([f1, f2]);
  assert.strictEqual(added1, 1);
  assert.strictEqual(ledger.findings.length, 1);

  const added2 = ledger.addFindings([f3]);
  assert.strictEqual(added2, 1);
  assert.strictEqual(ledger.findings.length, 2);

  const next = ledger.getNextQueued();
  assert.strictEqual(next.key, 'rule1:file.js:10');

  ledger.updateFinding('rule1:file.js:10', { status: 'triaging' });
  const updatedNext = ledger.getNextQueued();
  assert.strictEqual(updatedNext.key, 'rule2:file.js:20');

  const summary = ledger.getSummary();
  assert.strictEqual(summary.total, 2);
  assert.strictEqual(summary.triaging, 1);
  assert.strictEqual(summary.queued, 1);

  // Cleanup test files
  try {
    fs.rmSync(path.join('runs', dateStr), { recursive: true, force: true });
  } catch {}
});

test('Ledger atomic write leaves valid JSON', () => {
  const dateStr = '2026-03-30-atomic';
  const ledger = new Ledger(dateStr);

  ledger.addFindings([{ key: 'test:1', rule: 'r1', file: 'a.js', line: 1, message: 'm' }]);

  const ledgerPath = path.join('runs', dateStr, 'state', 'ledger.json');
  assert.ok(fs.existsSync(ledgerPath));

  const content = fs.readFileSync(ledgerPath, 'utf8');
  const parsed = JSON.parse(content);
  assert.strictEqual(parsed.length, 1);
  assert.strictEqual(parsed[0].key, 'test:1');

  // Cleanup test files
  try {
    fs.rmSync(path.join('runs', dateStr), { recursive: true, force: true });
  } catch {}
});
