import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const configured = {
  AI_PROVIDER_BASE_URL: 'https://fixture.invalid/v1',
  AI_PROVIDER_KEY: 'offline-test-key',
  AI_MODEL: 'offline-test-model',
};
const sources = {
  profileAssertions: { headline: 'Self-reported analyst' },
  profilePreferences: ['operations roles'],
  resumeKeywordEvidence: { tokens: ['sql'] },
  jobSource: { title: 'Analyst', company: 'Fixture Co', description: 'Analyze data.' },
};
const completePolicy = () => ({
  providerIdentity: 'offline-fixture', endpointIdentity: 'https://fixture.invalid/v1', modelIdentity: 'fixture-model',
  routingMode: 'direct', openRouterCompatible: false,
  verification: {
    verifiedAt: new Date().toISOString(),
    retention: { verified: true, source: 'offline fixture' },
    training: { verified: true, policy: 'disabled', source: 'offline fixture' },
    dataCollection: { verified: true, policy: 'deny', source: 'offline fixture' },
    routing: { verified: true, source: 'offline fixture' },
    applicationLogging: { reviewed: true, source: 'offline fixture' },
  },
});
const response = new Response(JSON.stringify({ choices: [{
  finish_reason: 'stop', message: { role: 'assistant', content: 'Offline generated text.' },
}] }), { headers: { 'Content-Type': 'application/json' } });

function harness(responder = () => response) {
  const cache = new Map();
  const calls = [];
  function load(file) {
    const filename = path.resolve(file);
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule);
    const localRequire = name => {
      if (name === 'server-only') return {};
      const base = name.startsWith('.') ? path.resolve(path.dirname(filename), name) : path.resolve(name.slice(2));
      const resolved = [base + '.ts', path.join(base, 'index.ts')].find(candidate => {
        try { readFileSync(candidate); return true; } catch { return false; }
      });
      if (!resolved) throw Error('Unexpected import: ' + name);
      return load(resolved);
    };
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new Function('require', 'module', 'exports', 'process', 'fetch', 'setTimeout', 'clearTimeout', outputText)(
      localRequire, loadedModule, loadedModule.exports, { env: { ...configured } },
      (...args) => { calls.push(args); return responder(...args); }, setTimeout, clearTimeout,
    );
    return loadedModule.exports;
  }
  return { ai: load('lib/ai.ts'), prompts: load('lib/ai-prompts.ts'), requests: load('lib/cover-letters/ai-request.ts'), calls };
}

test('missing provider approval cannot create a cover-letter request', () => {
  const h = harness();
  assert.equal(h.requests.createProtectedCoverLetterAIRequest(sources), null);
  assert.equal(h.calls.length, 0);
});

test('stale and incomplete approval cannot create a cover-letter request', () => {
  const h = harness();
  const stale = completePolicy();
  stale.verification.verifiedAt = '2020-01-01T00:00:00.000Z';
  const incomplete = completePolicy();
  delete incomplete.verification.applicationLogging;
  assert.equal(h.requests.createProtectedCoverLetterAIRequest(sources, stale), null);
  assert.equal(h.requests.createProtectedCoverLetterAIRequest(sources, incomplete), null);
  assert.equal(h.calls.length, 0);
});

test('complete current approval creates an opaque single-use cover-letter request', () => {
  const h = harness();
  const request = h.requests.createProtectedCoverLetterAIRequest(sources, completePolicy());
  assert.ok(request);
  assert.deepEqual(Object.keys(request), []);
  assert.equal(JSON.stringify(request), '{}');
  const prompt = h.requests.consumeProtectedCoverLetterAIRequest(request);
  assert.equal(typeof prompt.system, 'string');
  assert.equal(typeof prompt.user, 'string');
  assert.equal(h.requests.consumeProtectedCoverLetterAIRequest(request), null);
});

test('generic prompt builder only creates generic prompts, never protected capabilities', () => {
  const h = harness();
  const generic = h.prompts.buildAIPrompt({ instructions: 'Summarize facts.', data: { profileText: 'Public profile.' } });
  assert.ok(generic);
  assert.equal(h.requests.consumeProtectedCoverLetterAIRequest(generic), null);
  assert.equal(h.prompts.COVER_LETTER_INSTRUCTIONS, undefined);
  assert.equal(h.prompts.buildCoverLetterAIInput, undefined);
});

test('generic AI transport and forged public request shapes cannot submit protected requests', async () => {
  const h = harness();
  const forged = { kind: 'cover_letter', status: 'approved', system: 'secret prompt', user: 'resume text' };
  assert.equal((await h.ai.generateAIText(forged)).code, 'invalid_input');
  assert.equal((await h.ai.generateCoverLetterAIText(forged)).code, 'invalid_input');
  assert.equal((await h.ai.generateCoverLetterAIText({ instructions: 'Draft a cover letter.', data: { resumeText: 'private' } })).code, 'invalid_input');
  assert.equal(h.calls.length, 0);
});

test('protected request reaches only the gated cover-letter transport; test fetch is synthetic', async () => {
  const h = harness();
  const request = h.requests.createProtectedCoverLetterAIRequest(sources, completePolicy());
  assert.ok(request);
  assert.deepEqual(await h.ai.generateCoverLetterAIText(request), { status: 'success', text: 'Offline generated text.' });
  assert.equal(h.calls.length, 1);
  assert.doesNotMatch(h.calls[0][1].body, /offline-test-key/u);
  assert.deepEqual(await h.ai.generateCoverLetterAIText(request), {
    status: 'failure', code: 'invalid_input', error: 'AI input is invalid or too large.',
  });
  assert.equal(h.calls.length, 1);
});
