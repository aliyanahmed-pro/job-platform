import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fixtures } from '../evaluation/keyword-match/fixtures.mjs';
import { BANDS, NOISY_DESCRIPTION, classify, evaluate, summarize } from '../evaluation/keyword-match/run.mjs';
import { createHarness, loadOffline } from '../evaluation/keyword-match/offline.mjs';

const baselineScore = loadOffline('evaluation/keyword-match/baseline-v1.ts').scoreKeywordMatch;

test('evaluation band boundaries are explicit and invalid scores are rejected', () => {
  assert.deepEqual([0, 1, 34, 35, 69, 70, 100].map(classify), ['NONE', 'LOW', 'LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'HIGH']);
  for (const value of [-1, 101, NaN, Infinity, 1.5, null, '70']) assert.throws(() => classify(value));
});
test('fixtures are immutable, unique, synthetic and contain only the explicit evidence contract', () => {
  assert.equal(fixtures.length, 36);
  assert.equal(new Set(fixtures.map(item => item.id)).size, fixtures.length);
  for (const item of fixtures) {
    assert.equal(item.synthetic, true); assert.ok(Object.isFrozen(item));
    assert.ok(BANDS.includes(item.expected)); assert.ok(item.rationale.length > 20);
    assert.deepEqual(Object.keys(item.evidence).sort(), ['profileKeywords', 'resumeText']);
    assert.deepEqual(Object.keys(item.job).sort(), ['description', 'id', 'title']);
    assert.match(item.job.id, /^synthetic-/);
    assert.doesNotMatch(JSON.stringify(item), /https?:|@|storage_path|[A-Z]:\\|\/Users\/|\/home\/|match_score/);
  }
});
test('evaluation is deterministic and preserves mismatches instead of requiring all fixtures to pass', () => {
  const result = evaluate(fixtures, baselineScore);
  assert.deepEqual(result, evaluate(fixtures, baselineScore));
  assert.ok(result.agreement > 0 && result.agreement < result.fixtureCount);
  assert.equal(result.results.filter(row => row.delta !== 0).length,
    result.overestimates.length + result.underestimates.length);
  assert.equal(result.agreementPercent, result.agreement / result.fixtureCount * 100);
  assert.deepEqual(result.substringFalsePositives, []);
  assert.ok(result.falseLow.includes('machine-learning-ml'));
  assert.ok(result.falseHigh.includes('junior-principal'));
  const get = id => result.results.find(row => row.id === id);
  assert.equal(get('repeated-keywords').score, get('title-heavy').score);
});
test('metric classification counts severe errors separately from adjacent-band mismatches', () => {
  const sample = (id, expected, profileKeywords, resumeText) => ({
    id, expected, tags: ['synthetic'], rationale: 'Controlled metric test',
    evidence: { profileKeywords, resumeText }, job: { id, title: 'Python', description: '' },
  });
  const report = evaluate([
    sample('false-high', 'LOW', ['Python'], 'Python'),
    sample('adjacent-high', 'MEDIUM', ['Python'], 'Python'),
    sample('false-low', 'HIGH', [], 'Python'),
    sample('adjacent-low', 'MEDIUM', [], 'Python'),
    sample('exact', 'NONE', [], ''),
  ]);
  assert.deepEqual(report.falseHigh, ['false-high']); assert.deepEqual(report.falseLow, ['false-low']);
  assert.equal(report.agreement, 1); assert.equal(report.overestimates.length, 2); assert.equal(report.underestimates.length, 2);
});
test('offline loader refuses private paths, actual clients and providers; writes fail closed', () => {
  for (const file of ['.env.local', 'lib/supabase/server.ts', 'lib/auth/claims.ts', 'lib/ai.ts', '../private.pdf']) {
    assert.throws(() => loadOffline(file), /Denied source/);
  }
  const h = createHarness();
  for (const operation of ['insert', 'update', 'upsert', 'delete']) {
    assert.throws(() => h.db.from('jobs')[operation]({ match_score: 100 }), /denied/);
  }
  assert.equal(h.metrics.writes, 4);
});
for (const mode of ['profile-only', 'text', 'unavailable']) {
  test('real helper in offline mode ' + mode + ' performs one extraction per batch, no writes', async () => {
    const h = createHarness(mode, 20);
    const result = await h.helper();
    assert.equal(result.status, 'success'); assert.equal(result.scores.length, 20);
    assert.equal(h.metrics.extractionsMs.length, 1); assert.equal(h.metrics.downloads, 0);
    assert.equal(h.metrics.writes, 0);
    assert.doesNotMatch(JSON.stringify(result), /resume|storage|match_score/);
  });
}
for (const route of ['discover', 'search', 'saved']) {
  test('repeated offline ' + route + ' invokes actual loader with one extraction per returned batch', async () => {
    const h = createHarness('text', 50); h.prepare();
    for (let i = 0; i < 3; i++) {
      const result = await h[route]();
      assert.equal(result.error, null); assert.equal(result.jobs.length, route === 'discover' ? 50 : 20);
      assert.doesNotMatch(JSON.stringify(result), /resume|storage|matchScore|match_score/);
    }
    assert.deepEqual(h.metrics.helperJobs, Array(3).fill(route === 'discover' ? 50 : 20));
    assert.equal(h.metrics.extractionsMs.length, 3); assert.equal(h.metrics.writes, 0);
    assert.ok(h.rows.every(row => row.match_score === 99));
  });
}
test('timing summary reports observed min/median/max without fabricated percentiles', () => {
  assert.deepEqual(summarize([9, 2, 5]), { samples: 3, minMs: 2, medianMs: 5, maxMs: 9 });
});

test('long-description latency workload exercises tokenization within the protective limit', () => {
  const pure = loadOffline('lib/jobs/keyword-match.ts');
  assert.ok(NOISY_DESCRIPTION.length > 30000);
  assert.ok(NOISY_DESCRIPTION.length <= pure.KEYWORD_MATCH_LIMITS.description);
  assert.ok(pure.scoreKeywordMatch({ id: 'synthetic-stress', title: '', description: NOISY_DESCRIPTION },
    { profileKeywords: ['React'] }) > 0);
});

test('recorded quality artifact matches the deterministic scorer and frozen fixture set', () => {
  const artifact = JSON.parse(readFileSync(new URL('../evaluation/keyword-match/observed.json', import.meta.url), 'utf8'));
  assert.deepEqual(artifact.quality, evaluate(fixtures, baselineScore));
});
