import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fixtures } from '../evaluation/keyword-match/fixtures.mjs';
import { holdouts } from '../evaluation/keyword-match/holdouts-3d.mjs';
import { calibrationReport, compactReport } from '../evaluation/keyword-match/calibrate.mjs';
import { loadOffline } from '../evaluation/keyword-match/offline.mjs';
const { scoreKeywordMatch: score, scoreKeywordMatches: batch, KEYWORD_MATCH_LIMITS: limits } = loadOffline('lib/jobs/keyword-match.ts');
const job = (title, description = '', experienceLevel) => ({ id: 'synthetic', title, description, experienceLevel });
const evidence = (profileKeywords, resumeText = '', experienceLevel) => ({ profileKeywords, resumeText, experienceLevel });

for (const [short, long] of [['AI', 'artificial intelligence'], ['ML', 'machine learning'],
  ['CRM', 'customer relationship management'], ['JS', 'JavaScript'], ['TS', 'TypeScript'],
  ['software developer', 'software engineer']]) {
  test('bounded alias equivalence and deduplication: ' + short, () => {
    const full = score(job(long), evidence([long], long));
    assert.equal(score(job(short), evidence([long], long)), full);
    assert.equal(score(job(long), evidence([short], short)), full);
    assert.equal(score(job(short), evidence([short, long, short], long)), full);
    assert.ok(full >= 70);
  });
}
for (const [left, right] of [['Java', 'JavaScript'], ['C', 'C++'], ['SQL', 'NoSQL'], ['C', 'React']]) {
  test('non-equivalent token boundaries in both directions: ' + left + '/' + right, () => {
    assert.equal(score(job(left), evidence([right], right)), 0);
    assert.equal(score(job(right), evidence([left], left)), 0);
  });
}
test('React Native remains a distinct phrase, despite acknowledged component-token overlap', () => {
  assert.ok(score(job('React'), evidence(['React Native'])) < score(job('React Native'), evidence(['React Native'])));
  assert.ok(score(job('React Native'), evidence(['React'], 'React')) < score(job('React Native'), evidence(['React Native'], 'React Native')));
});
test('context guards reject measurement ML and TS clearance, not related technical skills', () => {
  for (const text of ['Measure 5 ml solution', 'Measure 5.5 ml solution']) {
    assert.equal(score(job('Lab Technician', text), evidence(['machine learning'], 'machine learning')), 0);
  }
  for (const text of ['TS Clearance Analyst', 'TS/SCI Analyst']) {
    assert.equal(score(job(text), evidence(['TypeScript'], 'TypeScript')), 0);
  }
  assert.equal(score(job('XML'), evidence(['ML'], 'ML')), 0);
  assert.equal(score(job('Civil Engineer'), evidence(['software developer'], 'software developer')) < 70, true);
});
test('aliases cannot expand over field bounds or accept caller-defined mappings', () => {
  assert.equal(score(job('AI '.repeat(300)), evidence(['AI'])), 0); // expansion > title bound
  assert.equal(score(job('Rust'), { ...evidence(['Python']), aliases: { python: 'rust' }, profileWeight: 1000 }), 0);
  assert.equal(score(job('Python', 'Python '.repeat(limits.description)), evidence(['Python'], 'Python')), 100);
  assert.equal(score(job('Python'), evidence(['Python'], 'x'.repeat(limits.resume + 1))), 70);
});
for (const [level, resume, expectedFactor] of [
  ['intern', 'Intern Rust Developer', 1 / 4], ['junior', 'Junior Rust Developer', 1 / 3],
  ['mid', 'Mid-level Rust Developer', 1 / 2], ['senior', 'Senior Rust Developer', 1],
]) {
  test('explicit ' + level + ' role gives graduated seniority adjustment, never an automatic zero', () => {
    const matching = score(job('Senior Rust Developer'), evidence(['Rust'], resume, 'senior'));
    const actual = score(job('Senior Rust Developer'), evidence(['Rust'], resume));
    assert.equal(actual, Math.round(matching * expectedFactor));
    assert.ok(actual > 0);
  });
}
test('staff/principal/lead matching; manager/director are not universal IC equivalents', () => {
  for (const level of ['Staff', 'Principal', 'Lead']) {
    assert.equal(score(job(level + ' Rust Engineer'), evidence(['Rust'], level + ' Rust Engineer')), 100);
  }
  assert.equal(score(job('Director Python Platform'), evidence(['Python'], 'Manager Python Platform')), 45);
  assert.equal(score(job('Python Manager'), evidence(['Python'], 'Senior Python Engineer')),
    score(job('Python Manager'), evidence(['Python'], 'Python Engineer')));
});
test('structured profile/job levels override old resume titles; malformed levels are ignored', () => {
  const input = job('Principal Rust Engineer', '', 'mid');
  const plain = evidence(['Rust'], 'Junior Rust Engineer', 'mid');
  assert.ok(score(input, plain) > score(job('Principal Rust Engineer'), evidence(['Rust'], 'Junior Rust Engineer')));
  assert.equal(score(job('Rust'), evidence(['Rust'], 'Rust', 'unknown')), 100);
  assert.equal(score(job('Rust', '', {}), evidence(['Rust'], 'Rust', {})), 100);
});
test('ambiguous history, associate titles, mentoring and unrelated personal attributes do not establish low seniority', () => {
  for (const resume of ['Mentored junior engineers; Rust', 'Associate Professor Rust',
    'Junior Rust Engineer\nSenior Rust Engineer', 'Rust; age 22; graduation 2026']) {
    assert.equal(score(job('Principal Rust Engineer'), evidence(['Rust'], resume)),
      score(job('Principal Rust Engineer'), evidence(['Rust'], resume, 'lead')));
  }
});
test('only explicit resume role statements establish level; profile keyword preferences are not a self-role claim', () => {
  const low = score(job('Senior Rust Engineer'), evidence(['Rust'], 'Role: Junior Rust Engineer'));
  assert.ok(low > 0 && low < 35);
  assert.ok(score(job('Senior Rust Engineer'), evidence(['Rust', 'junior'], 'Rust')) > low);
});
test('generic skills retain discounted title/description credit and cannot alone reach HIGH', () => {
  for (const phrase of ['communication', 'teamwork', 'leadership', 'problem solving', 'project management']) {
    const title = score(job(phrase), evidence([phrase], phrase));
    const description = score(job('Accountant', phrase), evidence([phrase], phrase));
    assert.ok(title > description && title < 70);
    assert.ok(description > 0 && description < 35);
  }
  assert.equal(score(job('Accountant', 'taxation payroll'), evidence(['React', 'TypeScript'], 'React TypeScript')), 0);
});
test('keep fixed missing-evidence caps and avoid reweighting negated evidence into a HIGH score', () => {
  assert.equal(score(job('Rust'), evidence(['Rust'])), 70);
  assert.equal(score(job('Rust'), evidence([], 'Rust')), 30);
  assert.equal(score(job('Rust'), evidence([], 'No Rust experience')), 30);
  assert.equal(score(job('Rust'), evidence([], '')), 0);
});
test('repetition adds no credit; distinct unrelated description noise does not inflate evidence', () => {
  const e = evidence(['Rust', 'SQL'], 'Rust SQL');
  const base = score(job('Rust SQL', 'Rust SQL'), e);
  assert.equal(score(job('Rust SQL', 'Rust SQL '.repeat(1000)), e), base);
  assert.ok(score(job('Developer', 'Rust SQL ' + Array.from({ length: 1000 }, (_, i) => 'noise' + i).join(' ')), e)
    <= score(job('Developer', 'Rust SQL'), e));
});
test('frozen inputs remain unchanged; scalar and batch results agree deterministically with bounded integers', () => {
  const datasets = [...fixtures, ...holdouts];
  const snapshot = JSON.stringify(datasets);
  for (const item of datasets) {
    const value = score(item.job, item.evidence);
    assert.ok(Number.isInteger(value) && value >= 0 && value <= 100);
    assert.equal(score(item.job, item.evidence), value);
    assert.equal(batch(Object.freeze([item.job, item.job]), item.evidence)[1].personalizedMatchScore, value);
  }
  assert.equal(JSON.stringify(datasets), snapshot);
});
test('diagnostic/holdout improvements retain baseline evidence, severe-error gates, and the disclosed regression', () => {
  const r = calibrationReport();
  assert.equal(r.diagnostic.baseline.agreement, 17); assert.equal(r.diagnostic.calibrated.agreement, 25);
  assert.equal(r.holdout.baseline.agreement, 12); assert.equal(r.holdout.calibrated.agreement, 22);
  for (const group of [r.diagnostic, r.holdout]) {
    assert.deepEqual(group.newOverestimates, []);
    assert.deepEqual(group.newSevereFalseHighs, []); assert.deepEqual(group.newSevereFalseLows, []);
  }
  assert.deepEqual(r.holdout.delta.filter(row => row.afterDistance > row.beforeDistance).map(row => row.id), ['specific-plus-generic']);
  assert.ok(r.availabilityAlternatives['reweight-available-to-100'].holdout.falseHigh.includes('negated-resume-holdout'));
});
test('holdouts are immutable synthetic data and the archived comparison is reproducible', () => {
  assert.equal(holdouts.length, 30);
  assert.equal(new Set(holdouts.map(row => row.id)).size, 30);
  for (const row of holdouts) {
    assert.ok(row.synthetic && Object.isFrozen(row) && Object.isFrozen(row.evidence));
    assert.doesNotMatch(JSON.stringify(row), /https?:|storage_path|[A-Z]:\\|\/Users\/|\/home\//);
  }
  const saved = JSON.parse(readFileSync('evaluation/keyword-match/observed-3d.json', 'utf8'));
  assert.deepEqual(saved, compactReport(calibrationReport()));
});
test('pure scorer and server helper keep I/O, persistence, providers and per-user caches out of scoring', () => {
  const pure = readFileSync('lib/jobs/keyword-match.ts', 'utf8');
  assert.doesNotMatch(pure, /^import\s|\bfetch\s*\(|\bprocess\.|globalThis|use cache|localStorage|match_score|\.from\(/m);
  const helper = readFileSync('lib/jobs/personalized-match.ts', 'utf8');
  assert.match(helper, /^import 'server-only'/);
  assert.doesNotMatch(helper, /\.insert\(|\.update\(|\.upsert\(|\.delete\(|\bfetch\s*\(|globalThis|use cache|service.role|embedding|pgvector/i);
  for (const file of ['components/ui/job-card.tsx', 'components/ui/personalized-match-badge.tsx']) {
    const client = readFileSync(file, 'utf8');
    assert.match(client, /Keyword match/); assert.doesNotMatch(client, /Your match|resumeText|resume_storage_path|personalized-match['"]/);
  }
  const dependencies = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.doesNotMatch(JSON.stringify(dependencies), /pgvector|embedding|transformers|sentence-transformers/i);
});
test('3D baseline retained except explicitly authorized 3E extraction and dependency changes', () => {
  // Intentionally scoped to 3D. A future explicitly approved persistence checkpoint must review this fence.
  const fence = JSON.parse(readFileSync('evaluation/keyword-match/design-only-fence.json', 'utf8'));
  assert.deepEqual(readdirSync('supabase/migrations').sort(), Object.keys(fence).filter(file => file.startsWith('supabase/migrations/')).map(file => file.split('/').at(-1)).sort());
  // 3E explicitly authorizes extraction/storage wiring and PostgreSQL dependency.
  // Old migrations, parser implementation, upload actions and calibration stay frozen.
  const authorized3E = new Set(['lib/resume/extract.ts', 'lib/resume/storage.ts', 'package.json', 'package-lock.json']);
  for (const [file, expected] of Object.entries(fence)) {
    if (authorized3E.has(file)) continue;
    assert.equal(createHash('sha256').update(readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')).digest('hex'), expected, file);
  }
});
