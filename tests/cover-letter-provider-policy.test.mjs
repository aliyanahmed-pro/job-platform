import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function loadTs(file, cache = new Map()) {
  const filename = path.resolve(file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const localRequire = name => {
    if (name === 'server-only') return {};
    const base = name.startsWith('@/') ? path.resolve(name.slice(2)) : path.resolve(path.dirname(filename), name);
    const resolved = [base + '.ts', path.join(base, 'index.ts')].find(candidate => {
      try { readFileSync(candidate); return true; } catch { return false; }
    });
    if (!resolved) throw Error('Unexpected import: ' + name);
    return loadTs(resolved, cache);
  };
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  new Function('require', 'module', 'exports', outputText)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const policyModule = loadTs('lib/cover-letters/provider-policy.ts');
const { DEFAULT_PROVIDER_POLICY, PROVIDER_POLICY_MAX_AGE_MS, evaluateProviderPolicy, providerPolicyPublicResult } = policyModule;
const NOW = Date.parse('2026-10-02T12:00:00.000Z');
const source = 'synthetic offline policy fixture';

function completePolicy(overrides = {}) {
  return {
    providerIdentity: 'fixture-provider',
    endpointIdentity: 'https://fixture.invalid/v1',
    modelIdentity: 'fixture-model',
    routingMode: 'direct',
    openRouterCompatible: false,
    verification: {
      verifiedAt: new Date(NOW - 24 * 60 * 60 * 1000).toISOString(),
      retention: { verified: true, source },
      training: { verified: true, policy: 'disabled', source },
      dataCollection: { verified: true, policy: 'deny', source },
      routing: { verified: true, source },
      applicationLogging: { reviewed: true, source },
    },
    ...overrides,
  };
}

test('default configuration is blocked', () => {
  assert.deepEqual(DEFAULT_PROVIDER_POLICY, { status: 'blocked', reason: 'not_configured' });
  assert.deepEqual(evaluateProviderPolicy(undefined, NOW), DEFAULT_PROVIDER_POLICY);
  assert.deepEqual(evaluateProviderPolicy(null, NOW), DEFAULT_PROVIDER_POLICY);
});

test('missing provider, endpoint, or model identity is blocked', () => {
  for (const field of ['providerIdentity', 'endpointIdentity', 'modelIdentity']) {
    const value = completePolicy();
    delete value[field];
    assert.equal(evaluateProviderPolicy(value, NOW).status, 'blocked', field);
  }
});

test('missing, unverified, or source-less retention evidence is blocked', () => {
  for (const retention of [undefined, { verified: false, source }, { verified: true, source: '' }]) {
    const value = completePolicy();
    value.verification.retention = retention;
    assert.equal(evaluateProviderPolicy(value, NOW).status, 'blocked');
  }
});

test('training and data-collection verification are separate mandatory controls', () => {
  const missingTraining = completePolicy();
  missingTraining.verification.training = undefined;
  assert.equal(evaluateProviderPolicy(missingTraining, NOW).status, 'blocked');
  for (const training of [
    { verified: false, policy: 'disabled', source },
    { verified: true, policy: 'enabled', source },
    { verified: true, policy: 'unknown', source },
  ]) {
    const value = completePolicy();
    value.verification.training = training;
    assert.equal(evaluateProviderPolicy(value, NOW).status, 'blocked');
  }
  for (const dataCollection of [
    undefined,
    { verified: false, policy: 'deny', source },
    { verified: true, policy: 'allow', source },
    { verified: true, policy: 'unknown', source },
  ]) {
    const value = completePolicy();
    value.verification.dataCollection = dataCollection;
    assert.equal(evaluateProviderPolicy(value, NOW).status, 'blocked');
  }
});

test('missing route verification, log review, or verified source metadata is blocked', () => {
  for (const control of ['routing', 'applicationLogging']) {
    const value = completePolicy();
    value.verification[control] = undefined;
    assert.equal(evaluateProviderPolicy(value, NOW).status, 'blocked', control);
  }
  const noSource = completePolicy();
  noSource.verification.routing.source = ' ';
  assert.equal(evaluateProviderPolicy(noSource, NOW).status, 'blocked');
});

test('stale, malformed, ambiguous, and future verification timestamps are blocked', () => {
  for (const timestamp of [
    'not-a-date',
    new Date(NOW - PROVIDER_POLICY_MAX_AGE_MS - 1).toISOString(),
    new Date(NOW + 10 * 60 * 1000).toISOString(),
    '2026-10-02',
  ]) {
    const value = completePolicy();
    value.verification.verifiedAt = timestamp;
    assert.equal(evaluateProviderPolicy(value, NOW).status, 'blocked', timestamp);
  }
  const futureClock = completePolicy();
  assert.equal(evaluateProviderPolicy(futureClock, Number.NaN).status, 'blocked');
});

test('complete current explicit synthetic evidence is approved; dynamic routing is blocked', () => {
  assert.deepEqual(evaluateProviderPolicy(completePolicy(), NOW), { status: 'approved' });
  const dynamic = completePolicy({ routingMode: 'dynamic' });
  assert.deepEqual(evaluateProviderPolicy(dynamic, NOW), { status: 'blocked', reason: 'dynamic_routing' });
  const unpinned = completePolicy({ routingMode: 'fixed', upstreamProviderIdentities: [] });
  assert.deepEqual(evaluateProviderPolicy(unpinned, NOW), { status: 'blocked', reason: 'upstream_not_pinned' });
  const pinned = completePolicy({ routingMode: 'fixed', upstreamProviderIdentities: ['fixture-upstream'] });
  assert.deepEqual(evaluateProviderPolicy(pinned, NOW), { status: 'approved' });
});

test('OpenRouter-compatible approval requires endpoint-level ZDR and data-collection request controls', () => {
  const openRouterCompatible = completePolicy({
    providerIdentity: 'synthetic-openrouter-compatible-fixture',
    openRouterCompatible: true,
  });
  assert.deepEqual(evaluateProviderPolicy(openRouterCompatible, NOW), {
    status: 'blocked', reason: 'openrouter_controls_missing',
  });
  openRouterCompatible.requestControls = { provider: { zdr: true, data_collection: 'deny' } };
  assert.deepEqual(evaluateProviderPolicy(openRouterCompatible, NOW), {
    status: 'approved',
    requestRequirements: { provider: { zdr: true, data_collection: 'deny' } },
  });
  openRouterCompatible.requestControls.provider.zdr = false;
  assert.equal(evaluateProviderPolicy(openRouterCompatible, NOW).status, 'blocked');
});

test('blocked public result is stable and excludes internal policy, prompt, resume, and secret values', () => {
  const sentinels = ['RESUME_TEXT_SENTINEL', 'PROMPT_SENTINEL', 'PROVIDER_KEY_SENTINEL', 'ENDPOINT_SECRET_SENTINEL'];
  const unverified = completePolicy({
    providerIdentity: sentinels[2], endpointIdentity: sentinels[3],
    verification: { verifiedAt: 'invalid', retention: { verified: false, source: sentinels[1] } },
  });
  const result = providerPolicyPublicResult(unverified, NOW);
  assert.deepEqual(result, {
    status: 'error', code: 'provider_policy_blocked',
    message: 'Cover-letter drafting is unavailable until provider privacy review is complete.',
  });
  for (const sentinel of sentinels) assert.equal(JSON.stringify(result).includes(sentinel), false);
  assert.deepEqual(providerPolicyPublicResult(undefined, NOW), result);
});

test('policy evaluation is deterministic and has no environment or network dependency', () => {
  const value = completePolicy();
  assert.deepEqual(evaluateProviderPolicy(value, NOW), evaluateProviderPolicy(value, NOW));
  const sourceText = readFileSync('lib/cover-letters/provider-policy.ts', 'utf8');
  assert.match(sourceText, /^import 'server-only';/u);
  assert.doesNotMatch(sourceText, /\bfetch\s*\(|process\.env|from ['"](?:https?|node:)|AI_PROVIDER_KEY/u);
});
