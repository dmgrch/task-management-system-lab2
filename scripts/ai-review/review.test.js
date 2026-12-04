'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { excluded, annotatePatch, validateReview, fallback } = require('./review');

test('filters generated and binary file paths', () => {
  for (const f of ['package-lock.json','foo.lock','dist/bundle.js','generated/X.cs','src/bin/x.dll','logo.png','x.Designer.cs']) {
    assert.equal(excluded(f), true, f);
  }
  assert.equal(excluded('services/ProjectTaskService/Services/TaskService.cs'), false);
});

test('verified anchors count only new-file added lines', () => {
  const patch = [
    'diff --git a/src/A.cs b/src/A.cs',
    '--- a/src/A.cs',
    '+++ b/src/A.cs',
    '@@ -10,3 +10,4 @@',
    ' existing',
    '-old',
    '+new',
    '+new2',
    ' next',
  ].join('\n');
  const { allowed, numberedPatch } = annotatePatch(patch);
  assert.equal(allowed.get('src/A.cs:11'), 'new');
  assert.equal(allowed.get('src/A.cs:12'), 'new2');
  assert.equal(allowed.has('src/A.cs:10'), false);
  assert.ok(numberedPatch.includes('src/A.cs:11'));
});

test('rejects invalid anchors while retaining report in summary', () => {
  const allowed = new Map([['src/A.cs:11', 'bad']]);
  const output = validateReview({ summary: 'Found issues', comments: [
    { file: 'src/A.cs', line: 11, severity: 'error', message: 'Real issue', suggestion: 'fixed' },
    { file: 'src/A.cs', line: 12, severity: 'warning', message: 'Outside diff' },
  ] }, allowed);
  assert.equal(output.comments.length, 1);
  assert.match(output.comments[0].body, /```suggestion\nfixed\n```/);
  assert.match(output.summary, /Outside diff/);
});

test('fallback always has expected machine-readable shape', () => {
  const result = fallback('Groq HTTP 429');
  assert.equal(result.comments.length, 0);
  assert.match(result.summary, /429/);
});
