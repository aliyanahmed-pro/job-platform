import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fixtures } from './fixtures.mjs';
import { holdouts } from './holdouts-3d.mjs';
import { evaluate } from './run.mjs';
import { loadOffline } from './offline.mjs';

const baseline = loadOffline('evaluation/keyword-match/baseline-v1.ts').scoreKeywordMatch;
const current = loadOffline('lib/jobs/keyword-match.ts').scoreKeywordMatch;
const round = value => Math.max(0, Math.min(100, Math.round(value)));
const available = (job, evidence, profileMax, resumeMax) => {
  const value = current(job, evidence);
  const profile = evidence.profileKeywords?.length > 0;
  const resume = typeof evidence.resumeText === 'string' && evidence.resumeText.trim().length > 0;
  // Offline alternatives only, for these valid synthetic channels, never production configuration.
  return round(profile && !resume ? value / 70 * profileMax : resume && !profile ? value / 30 * resumeMax : value);
};
function comparison(dataset) {
  const before = evaluate(dataset, baseline), after = evaluate(dataset, current);
  return {
    baseline: before, calibrated: after,
    newOverestimates: after.overestimates.filter(id => !before.overestimates.includes(id)),
    newSevereFalseHighs: after.falseHigh.filter(id => !before.falseHigh.includes(id)),
    newSevereFalseLows: after.falseLow.filter(id => !before.falseLow.includes(id)),
    delta: after.results.map((row, i) => ({
      id: row.id, expected: row.expected, before: before.results[i].score, after: row.score,
      beforeBand: before.results[i].actual, afterBand: row.actual,
      beforeDistance: Math.abs(before.results[i].delta), afterDistance: Math.abs(row.delta),
    })),
  };
}
export function calibrationReport() {
  const recorded = JSON.parse(readFileSync(new URL('./observed.json', import.meta.url), 'utf8'));
  const diagnostic = comparison(fixtures);
  assert.deepEqual(diagnostic.baseline, recorded.quality, 'Do not overwrite or drift the 3C baseline');
  return {
    startingCommit: '1a45e75bdecea4ae76311cc56384e85278d4abdd',
    rules: 'keyword-overlap-v2; frozen 3C bands; aliases + generic discounts + explicit seniority; fixed 70/30 channel caps',
    diagnostic, holdout: comparison(holdouts),
    availabilityAlternatives: Object.fromEntries([
      ['fixed-70-30', current],
      ['reweight-available-to-100', (job, evidence) => available(job, evidence, 100, 100)],
      ['bounded-profile-85-resume-50', (job, evidence) => available(job, evidence, 85, 50)],
    ].map(([name, scorer]) => [name, { diagnostic: evaluate(fixtures, scorer), holdout: evaluate(holdouts, scorer) }])),
  };
}

const metricSummary = report => {
  const metrics = { ...report };
  delete metrics.results;
  return metrics;
};
export function compactReport(report = calibrationReport()) {
  const group = value => ({
    ...value, baseline: metricSummary(value.baseline), calibrated: metricSummary(value.calibrated),
  });
  return {
    ...report, diagnostic: group(report.diagnostic), holdout: group(report.holdout),
    availabilityAlternatives: Object.fromEntries(Object.entries(report.availabilityAlternatives).map(([name, value]) =>
      [name, { diagnostic: metricSummary(value.diagnostic), holdout: metricSummary(value.holdout) }])),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--compact')) throw Error('Only --compact is accepted');
  process.stdout.write(JSON.stringify(process.argv[2] === '--compact' ? compactReport() : calibrationReport(), null, 2) + '\n');
}
