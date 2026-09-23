import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { fixtures } from './fixtures.mjs';
import { createHarness, jobs, loadOffline, workload } from './offline.mjs';

const pure = loadOffline('lib/jobs/keyword-match.ts');
export const NOISY_DESCRIPTION = 'React TypeScript Next.js ' + 'syntheticbenefit '.repeat(2500);
export const BANDS = Object.freeze(['NONE', 'LOW', 'MEDIUM', 'HIGH']);
export function classify(value) {
  if (!Number.isInteger(value) || value < 0 || value > 100) throw Error('Invalid score');
  return value === 0 ? 'NONE' : value < 35 ? 'LOW' : value < 70 ? 'MEDIUM' : 'HIGH';
}
export function evaluate(dataset = fixtures, scorer = pure.scoreKeywordMatch) {
  const results = dataset.map(item => {
    const score = scorer(item.job, item.evidence), actual = classify(score);
    const delta = BANDS.indexOf(actual) - BANDS.indexOf(item.expected);
    return { id: item.id, expected: item.expected, actual, score, delta, tags: item.tags, rationale: item.rationale };
  });
  const mismatch = results.filter(row => row.delta !== 0);
  return {
    fixtureCount: results.length,
    agreement: results.length - mismatch.length,
    agreementPercent: 100 * (results.length - mismatch.length) / results.length,
    overestimates: results.filter(row => row.delta > 0).map(row => row.id),
    underestimates: results.filter(row => row.delta < 0).map(row => row.id),
    // Severe errors cross HIGH vs LOW/NONE; adjacent-band errors are separately reported above.
    falseHigh: results.filter(row => row.actual === 'HIGH' && ['NONE', 'LOW'].includes(row.expected)).map(row => row.id),
    falseLow: results.filter(row => row.expected === 'HIGH' && ['NONE', 'LOW'].includes(row.actual)).map(row => row.id),
    failuresByTag: Object.fromEntries([...new Set(results.flatMap(row => row.tags))].map(tag =>
      [tag, mismatch.filter(row => row.tags.includes(tag)).map(row => row.id)])),
    substringFalsePositives: results.filter(row => row.tags.includes('substring') && row.expected === 'NONE' && row.score > 0).map(row => row.id),
    results,
  };
}
export function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return { samples: sorted.length, minMs: sorted[0], medianMs: sorted[Math.floor(sorted.length / 2)], maxMs: sorted.at(-1) };
}
function measureSync(fn, iterations = 50, samples = 9) {
  for (let i = 0; i < 10; i++) fn();
  const wall = [], cpu = [];
  for (let sample = 0; sample < samples; sample++) {
    const start = performance.now(), usage = process.cpuUsage();
    for (let i = 0; i < iterations; i++) fn();
    const consumed = process.cpuUsage(usage);
    wall.push((performance.now() - start) / iterations);
    cpu.push((consumed.user + consumed.system) / 1000 / iterations);
  }
  return { wall: summarize(wall), parentCpu: summarize(cpu), iterationsPerSample: iterations };
}
async function measureAsync(fn, samples, warmup = true) {
  if (warmup) await fn();
  const wall = [];
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    const result = await fn();
    assert.ok(result.status === 'success' || (result.error === null && result.jobs.length > 0), 'Benchmark operation failed');
    wall.push(performance.now() - start);
  }
  return summarize(wall);
}

export async function benchmark({ parser = true } = {}) {
  const evidence = { profileKeywords: workload.profileKeywords, resumeText: workload.resumeText };
  const pureResults = Object.fromEntries([1, 20, 50, 100].map(count => {
    const batch = jobs(count);
    return [count, measureSync(() => pure.scoreKeywordMatches(batch, evidence), { 1: 10000, 20: 1000, 50: 400, 100: 200 }[count])];
  }));
  // Empty batch executes the actual private prepareEvidence once, without job scoring.
  // Includes tiny empty-array overhead; job-field tokenization remains within pureResults.
  const evidencePreparation = measureSync(() => pure.scoreKeywordMatches([], evidence), 20000);
  const noisyJobs = jobs(20).map(job => ({ ...job,
    description: NOISY_DESCRIPTION }));
  assert.ok(NOISY_DESCRIPTION.length < pure.KEYWORD_MATCH_LIMITS.description);
  const noisyTwentyJobs = { descriptionCharacters: NOISY_DESCRIPTION.length,
    timing: measureSync(() => pure.scoreKeywordMatches(noisyJobs, evidence), 5, 5) };
  const helper = {};
  for (const mode of ['profile-only', 'text', 'unavailable']) {
    const h = createHarness(mode, 20);
    helper[mode] = await measureAsync(h.helper, 9);
    assert.equal(h.metrics.extractionsMs.length, 10);
    assert.equal(h.metrics.writes, 0);
  }
  const loaders = {};
  for (const route of ['discover', 'search', 'saved']) {
    const h = createHarness('text', 50);
    h.prepare();
    loaders[route] = { total: await measureAsync(h[route], 9), callsIncludingWarmup: h.metrics.helperJobs };
    assert.equal(h.metrics.extractionsMs.length, 10);
    assert.equal(h.metrics.writes, 0);
  }
  const localPdf = {};
  if (parser) {
    // Five fresh parser subprocesses per path, sequentially; no discarded cold sample.
    for (const route of ['helper', 'discover', 'search', 'saved']) {
      const h = createHarness('pdf', route === 'helper' ? 20 : 50);
      h.prepare();
      const total = await measureAsync(h[route], 5, false);
      assert.deepEqual(h.metrics.extractionStatuses, Array(5).fill('success'), 'Synthetic PDF extraction must really succeed');
      assert.equal(h.metrics.parserMs.length, 5);
      assert.equal(h.metrics.downloads, 5); assert.equal(h.metrics.writes, 0);
      assert.equal(h.metrics.extractionsMs.length, 5);
      localPdf[route] = {
        total, extraction: summarize(h.metrics.extractionsMs), parser: summarize(h.metrics.parserMs),
        calls: h.metrics.helperJobs, downloads: h.metrics.downloads,
      };
    }
  }
  return {
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    workload: { titleCharacters: workload.title.length, descriptionCharacters: workload.description.length,
      resumeCharacters: workload.resumeText.length, keywordCount: workload.profileKeywords.length },
    methodology: 'Sequential local timings; TS compilation outside timers; 10 pure warmups, 9 averaged pure samples; 1 helper/loader warmup + 9 samples; PDF 5 fresh children, no warmup. Network and real auth/DB latency excluded. Parent CPU excludes parser child CPU.',
    pure: pureResults, evidencePreparation, noisyTwentyJobs, helper, loaders, localPdf,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = process.argv.slice(2);
  if (options.some(option => !['--quality-only', '--no-parser'].includes(option))) throw Error('Unknown option; no input paths accepted');
  const result = { quality: evaluate() };
  if (!options.includes('--quality-only')) result.latency = await benchmark({ parser: !options.includes('--no-parser') });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
