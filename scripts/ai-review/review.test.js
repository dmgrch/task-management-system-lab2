'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  excluded, annotatePatch, validateReview, fallback,
  deterministicCancellationFindings, combineFindings,
} = require('./review');

const samplePatch = [
  'diff --git a/src/A.cs b/src/A.cs',
  '--- a/src/A.cs',
  '+++ b/src/A.cs',
  '@@ -10,3 +10,5 @@',
  ' existing',
  '-old',
  '+new',
  '+new2',
  ' next',
].join('\n');

test('filters generated and binary file paths', () => {
  for (const f of ['package-lock.json','foo.lock','dist/bundle.js','generated/X.cs',
    'src/bin/x.dll','logo.png','x.Designer.cs']) {
    assert.equal(excluded(f), true, f);
  }
  assert.equal(excluded('services/ProjectTaskService/Services/TaskService.cs'), false);
});

test('new-file diff anchors count only additions', () => {
  const { allowed, numberedPatch } = annotatePatch(samplePatch);
  assert.equal(allowed.get('src/A.cs:11'), 'new');
  assert.equal(allowed.get('src/A.cs:12'), 'new2');
  assert.equal(allowed.has('src/A.cs:10'), false);
  assert.ok(numberedPatch.includes('src/A.cs:11'));
});

test('invalid anchors go into summary, not inline comments', () => {
  const { allowed } = annotatePatch(samplePatch);
  const result = validateReview({ summary:'Found issues',comments:[
    { file:'src/A.cs',line:11,severity:'error',message:'Real issue'},
    { file:'src/A.cs',line:12,severity:'warning',message:'Another issue'},
    { file:'src/A.cs',line:99,severity:'warning',message:'Invalid anchor'},
  ]}, allowed);
  assert.equal(result.comments.length, 2);
  assert.match(result.summary, /Invalid anchor/);
});

test('discards arbitrary natural-language model suggestions', () => {
  const { allowed } = annotatePatch(samplePatch);
  const result = validateReview({ summary:'x',comments:[
    { file:'src/A.cs',line:11,severity:'error',message:'Problem',
      suggestion:'Add an [Authorize] attribute here.' },
  ]}, allowed);
  assert.equal(result.comments.length, 1);
  assert.doesNotMatch(result.comments[0].body, /```suggestion/);
});

test('verified CancellationToken.None produces a compilable one-line replacement', () => {
  const patch = [
    'diff --git a/src/A.cs b/src/A.cs',
    '--- /dev/null',
    '+++ b/src/A.cs',
    '@@ -0,0 +1,5 @@',
    '+public async Task Search(CancellationToken ct)',
    '+{',
    '+    var x = await _db.Tasks',
    '+        .ToListAsync(CancellationToken.None);',
    '+}',
  ].join('\n');
  const { numberedPatch, allowed } = annotatePatch(patch);
  const deterministic = deterministicCancellationFindings(numberedPatch, allowed);
  assert.equal(deterministic.length, 1);
  assert.equal(deterministic[0].line, 4);
  assert.equal(deterministic[0].suggestion, '        .ToListAsync(ct);');
  const result = combineFindings({ summary:'LLM check', comments: [] }, numberedPatch, allowed);
  assert.equal(result.comments.length, 1);
  assert.match(result.comments[0].body, /```suggestion\n        \.ToListAsync\(ct\);\n```/);
});

test('does not make ct suggestions when no ct argument was observed', () => {
  const patch = [
    'diff --git a/src/A.cs b/src/A.cs',
    '--- /dev/null',
    '+++ b/src/A.cs',
    '@@ -0,0 +1,1 @@',
    '+ .ToListAsync(CancellationToken.None);',
  ].join('\n');
  const { numberedPatch, allowed } = annotatePatch(patch);
  assert.equal(deterministicCancellationFindings(numberedPatch, allowed).length, 0);
});

test('model and deterministic finding are not repeated when both mention cancellation', () => {
  const patch = [
    'diff --git a/src/A.cs b/src/A.cs',
    '--- /dev/null',
    '+++ b/src/A.cs',
    '@@ -0,0 +1,2 @@',
    '+public void Run(CancellationToken ct) {}',
    '+    .ToListAsync(CancellationToken.None);',
  ].join('\n');
  const { numberedPatch, allowed } = annotatePatch(patch);
  const result = combineFindings({ summary:'x', comments:[{
    file:'src/A.cs',line:2,severity:'warning',
    message:'CancellationToken is ignored',reason:'Uses None',
  }]}, numberedPatch, allowed);
  assert.equal(result.comments.length, 1);
  assert.match(result.comments[0].body, /```suggestion/);
});

test('duplicate distinct findings can share a diff line without disappearing', () => {
  const { allowed } = annotatePatch(samplePatch);
  const result = validateReview({ summary:'x', comments:[
    { file:'src/A.cs',line:11,severity:'error',message:'Security problem'},
    { file:'src/A.cs',line:11,severity:'warning',message:'Missing tests'},
    { file:'src/A.cs',line:11,severity:'warning',message:'Missing tests'},
  ]}, allowed);
  assert.equal(result.comments.length, 2);
});

test('fallback always has expected machine-readable shape', () => {
  const result = fallback('Groq HTTP 429');
  assert.deepEqual(result.comments, []);
  assert.match(result.summary, /429/);
});
