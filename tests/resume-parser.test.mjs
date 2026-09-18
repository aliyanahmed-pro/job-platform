import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawn as nativeSpawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import path from 'node:path';
import ts from 'typescript';
import { MAX_RESUME_BYTES, MAX_PARSER_RESULT_BYTES, PARSER_TIMEOUT_MS, PARSER_CLEANUP_TIMEOUT_MS } from '../lib/resume/parser-protocol.mjs';

const PDF = new TextEncoder().encode('%PDF-1.7 synthetic candidate');
const ENTRY = path.resolve('lib/resume/parser-process.mjs');
const HOSTILE = path.resolve('tests/fixtures/resume/hostile-child.mjs');
const NOT_IMPLEMENTED = { status: 'not_implemented' };
const FAILURE = { status: 'failure', reason: 'parser_failed' };

function harness({ mode, result, spawnMock, scope = {}, fakeClock = false } = {}) {
  const children = [], calls = [], timers = [];
  function load(file) {
    const filename = path.resolve(file), nativeRequire = createRequire(filename);
    const loadedModule = { exports: {} };
    const localRequire = name => {
      if (name === 'server-only') return {};
      if (name === 'node:child_process') return { spawn(executable, args, options) {
        calls.push({ executable, args, options });
        assert.equal(executable, process.execPath);
        assert.deepEqual(args, ['--max-old-space-size=128', ENTRY]);
        assert.equal(options.shell, false);
        assert.equal(options.detached, false);
        assert.equal(options.windowsHide, true);
        assert.deepEqual(options.stdio, ['pipe', 'ignore', 'ignore', 'pipe']);
        assert.equal(options.env.TZ, 'UTC');
        const expectedEnv = { TZ: 'UTC' };
        if (process.platform === 'win32') {
          for (const key of ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'PATH', 'SYSTEMDRIVE',
            'TEMP', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR']) expectedEnv[key] = '';
          expectedEnv.SystemRoot = process.env.SystemRoot;
        }
        assert.deepEqual(options.env, expectedEnv);
        assert.equal(options.cwd, path.resolve('lib/resume'));
        if (spawnMock) return spawnMock();
        const child = nativeSpawn(executable,
          mode ? ['--max-old-space-size=128', HOSTILE, mode, ...(result === undefined ? [] : [result])] : args,
          options);
        const record = { child, closed: false, killSignals: [] };
        const kill = child.kill.bind(child);
        child.kill = signal => { record.killSignals.push(signal); return kill(signal); };
        child.once('close', () => { record.closed = true; });
        children.push(record);
        return child;
      } };
      if (name.endsWith('.mjs')) return nativeRequire(name);
      if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name + '.ts'));
      assert.equal(name, 'node:path', 'Unexpected parser import: ' + name);
      return nativeRequire(name);
    };
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new Function('require', 'module', 'exports', 'globalThis', 'setTimeout', 'clearTimeout', outputText)(
      localRequire, loadedModule, loadedModule.exports, scope,
      fakeClock ? (callback, delay) => { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; } : setTimeout,
      fakeClock ? timer => { if (timer) timer.cleared = true; } : clearTimeout,
    );
    return loadedModule.exports;
  }
  return { ...load('lib/resume/parser.ts'), children, calls, timers, scope };
}

function fakeChild({ closeOnKill = false, throwOnKill = false } = {}) {
  const child = new EventEmitter();
  child.stdin = new Writable({ write(chunk, encoding, callback) { callback(); } });
  child.output = new PassThrough();
  child.stdio = [child.stdin, null, null, child.output];
  child.killSignals = [];
  child.kill = signal => {
    child.killSignals.push(signal);
    if (throwOnKill) throw Error('synthetic kill failure');
    if (closeOnKill) queueMicrotask(() => child.emit('close', null, 'SIGKILL'));
    return !throwOnKill;
  };
  return child;
}

test('production subprocess returns truthful not_implemented and confirms close', async () => {
  const h = harness();
  assert.deepEqual(await h.parsePDF(PDF), NOT_IMPLEMENTED);
  assert.equal(h.children[0].closed, true);
  assert.equal(h.children[0].child.stdout, null);
  assert.equal(h.children[0].child.stderr, null);
  assert.deepEqual(await h.parsePDF(PDF), NOT_IMPLEMENTED);
  assert.equal(h.calls.length, 2);
});

test('parent rejects malformed and oversized input without spawning', async () => {
  const h = harness();
  for (const bytes of [new Uint8Array(), new TextEncoder().encode('not PDF'), null]) {
    assert.deepEqual(await h.parsePDF(bytes), { status: 'invalid_file' });
  }
  assert.deepEqual(await h.parsePDF(new Uint8Array(MAX_RESUME_BYTES + 1)), { status: 'failure', reason: 'resource_limit' });
  assert.equal(h.calls.length, 0);
});

test('exact 10 MiB passes parent, backpressured transfer and child bound', async () => {
  const bytes = new Uint8Array(MAX_RESUME_BYTES); bytes.set(PDF);
  const h = harness();
  assert.deepEqual(await h.parsePDF(bytes), NOT_IMPLEMENTED);
  assert.equal(h.children[0].closed, true);
});

async function invokeChild(bytes) {
  const child = nativeSpawn(process.execPath, ['--max-old-space-size=128', ENTRY], {
    env: { TZ: 'UTC' }, shell: false, detached: false, windowsHide: true,
    stdio: ['pipe', 'ignore', 'ignore', 'pipe'],
  });
  let text = '';
  const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
  try {
    return await new Promise((resolve, reject) => {
      child.on('error', reject);
      // An early bounded rejection may close input while the last write is pending.
      child.stdin.on('error', error => { if (error.code !== 'EPIPE' && error.code !== 'ECONNRESET') reject(error); });
      child.stdio[3].on('data', chunk => { text += chunk.toString('utf8'); });
      child.on('close', code => {
        try { assert.equal(code, 0); resolve(JSON.parse(text)); } catch (error) { reject(error); }
      });
      child.stdin.end(bytes);
    });
  } finally { clearTimeout(timer); }
}
test('child independently rejects more than 10 MiB', async () => {
  const bytes = new Uint8Array(MAX_RESUME_BYTES + 1); bytes.set(PDF);
  assert.deepEqual(await invokeChild(bytes), { status: 'failure', reason: 'resource_limit' });
});
test('child independently rejects malformed, empty and incomplete signature', async () => {
  for (const value of ['', 'no PDF', '%PDF']) {
    assert.deepEqual(await invokeChild(new TextEncoder().encode(value)), { status: 'invalid_file' });
  }
});
test('signature split across stdin chunks is accepted by child', async () => {
  const child = nativeSpawn(process.execPath, ['--max-old-space-size=128', ENTRY], {
    env: { TZ: 'UTC' }, shell: false, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore', 'pipe'],
  });
  let text = '';
  const completion = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.stdio[3].on('data', data => { text += data; });
    child.on('close', code => { try { assert.equal(code, 0); resolve(JSON.parse(text)); } catch (e) { reject(e); } });
  });
  child.stdin.write('%P');
  child.stdin.end('DF-1.7');
  assert.deepEqual(await completion, NOT_IMPLEMENTED);
});

for (const mode of ['normal', 'noise', 'environment']) test('isolated child ' + mode, async () => {
  const h = harness({ mode });
  assert.deepEqual(await h.parsePDF(PDF), NOT_IMPLEMENTED);
  assert.equal(h.children[0].closed, true);
});
for (const mode of ['crash', 'throw', 'malformed', 'utf8', 'oversized', 'multiple', 'missing', 'nonzero']) {
  test('hostile child rejected: ' + mode, async () => {
    const h = harness({ mode });
    assert.deepEqual(await h.parsePDF(PDF), FAILURE);
    assert.equal(h.children[0].closed, true);
    assert.deepEqual(await harness({ scope: h.scope }).parsePDF(PDF), NOT_IMPLEMENTED);
  });
}
for (const mode of ['hang', 'cpu']) test('real ' + mode + ' child is forcibly killed at deadline', { timeout: 15000 }, async () => {
  const h = harness({ mode });
  const pending = h.parsePDF(PDF);
  assert.deepEqual(await h.parsePDF(PDF), { status: 'failure', reason: 'resource_limit' });
  assert.deepEqual(await pending, { status: 'failure', reason: 'timeout' });
  assert.equal(h.children[0].closed, true);
  assert.deepEqual(h.children[0].killSignals, ['SIGKILL']);
  assert.deepEqual(await harness({ scope: h.scope }).parsePDF(PDF), NOT_IMPLEMENTED);
});

for (const result of [
  null, [], {}, { status: 'unknown' }, { status: 'not_implemented', secret: 'synthetic' },
  { status: 'failure', reason: 'secret' }, { status: 'too_large', reason: 'bytes' },
  { status: 'success', text: 'x', pageCount: 1.5 },
  { status: 'success', text: 'x', pageCount: 0 },
  { status: 'success', text: 'x', pageCount: 21 },
  { status: 'success', text: 42, pageCount: 1 },
  { status: 'success', text: 'x'.repeat(100001), pageCount: 1 },
]) {
  // Large payloads are generated by the test child to avoid OS argv limits.
  const oversized = typeof result?.text === 'string' && result.text.length > 100000;
  test('strict result validation ' + (oversized ? 'oversized text' : JSON.stringify(result)), async () => {
    const h = harness({ mode: oversized ? 'large-text' : 'result', result: oversized ? undefined : JSON.stringify(result) });
    assert.deepEqual(await h.parsePDF(PDF), FAILURE);
  });
}
for (const result of [
  { status: 'invalid_file' }, { status: 'too_large', reason: 'pages' }, { status: 'too_large', reason: 'raw_text' },
  ...['password_protected', 'timeout', 'resource_limit', 'parser_failed'].map(reason => ({ status: 'failure', reason })),
  { status: 'success', text: 'synthetic', pageCount: 1 },
]) test('allowlisted future result ' + JSON.stringify(result), async () => {
  const h = harness({ mode: 'result', result: JSON.stringify(result) });
  assert.deepEqual(await h.parsePDF(PDF), result);
});
test('640 KiB protocol permits worst-case JSON escaping of 100k code units', async () => {
  assert.equal(MAX_PARSER_RESULT_BYTES, 640 * 1024);
  const result = await harness({ mode: 'escaped' }).parsePDF(PDF);
  assert.equal(result.status, 'success');
  assert.equal(result.text.length, 100000);
});

test('representative parent secrets are absent in actual child environment', async () => {
  const keys = ['AI_PROVIDER_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'AUTH_SECRET',
    'NODE_OPTIONS', 'NODE_PATH', 'HTTP_PROXY', 'HTTPS_PROXY', 'HOME', 'USERPROFILE', 'VERCEL_TOKEN', 'ARBITRARY_APP_SECRET'];
  const prior = new Map(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) process.env[key] = 'FAKE_TEST_VALUE_DO_NOT_LOG';
    assert.deepEqual(await harness({ mode: 'environment' }).parsePDF(PDF), NOT_IMPLEMENTED);
  } finally {
    for (const [key, value] of prior) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('module copies share the slot and wait for close rather than exit', async () => {
  const child = fakeChild(), scope = {};
  const h = harness({ scope, fakeClock: true, spawnMock: () => child });
  const other = harness({ scope, fakeClock: true, spawnMock: () => { throw Error('must not spawn'); } });
  let resolved = false;
  const pending = h.parsePDF(PDF).then(result => { resolved = true; return result; });
  await new Promise(resolve => setImmediate(resolve));
  child.output.end(JSON.stringify(NOT_IMPLEMENTED));
  child.emit('exit', 0, null);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resolved, false);
  assert.deepEqual(await other.parsePDF(PDF), { status: 'failure', reason: 'resource_limit' });
  child.emit('close', 0, null);
  assert.deepEqual(await pending, NOT_IMPLEMENTED);
  assert.ok(h.timers.every(timer => timer.cleared));
  assert.equal(child.listenerCount('error'), 0);
  assert.equal(child.listenerCount('close'), 0);
});

test('timeout marks state before kill errors and retains slot until close', async () => {
  const child = fakeChild();
  child.kill = signal => { child.killSignals.push(signal); child.emit('error', Error('synthetic')); return true; };
  const h = harness({ fakeClock: true, spawnMock: () => child });
  const pending = h.parsePDF(PDF);
  assert.equal(h.timers[0].delay, PARSER_TIMEOUT_MS);
  h.timers[0].callback();
  assert.equal(h.timers[1].delay, PARSER_CLEANUP_TIMEOUT_MS);
  assert.deepEqual(await h.parsePDF(PDF), { status: 'failure', reason: 'resource_limit' });
  child.emit('close', null, 'SIGKILL');
  assert.deepEqual(await pending, { status: 'failure', reason: 'timeout' });
  assert.ok(h.timers.every(timer => timer.cleared));
});

for (const throwOnKill of [false, true]) test('unconfirmed close quarantines slot ' + throwOnKill, async () => {
  const child = fakeChild({ throwOnKill });
  const h = harness({ fakeClock: true, spawnMock: () => child });
  const pending = h.parsePDF(PDF);
  h.timers[0].callback();
  h.timers[1].callback();
  assert.deepEqual(await pending, { status: 'failure', reason: 'resource_limit' });
  assert.deepEqual(await h.parsePDF(PDF), { status: 'failure', reason: 'resource_limit' });
  child.emit('error', Error('late synthetic error'));
  child.emit('close', null, 'SIGKILL');
  assert.equal(child.listenerCount('error'), 0);
  assert.equal(child.listenerCount('close'), 0);
  assert.deepEqual(await h.parsePDF(PDF), { status: 'failure', reason: 'resource_limit' });
  assert.equal(h.calls.length, 1);
});
test('synchronous spawn failure releases slot and sanitizes exception', async () => {
  const h = harness({ spawnMock: () => { throw Error('PRIVATE spawn failure'); } });
  assert.deepEqual(await h.parsePDF(PDF), FAILURE);
  assert.deepEqual(await harness({ scope: h.scope }).parsePDF(PDF), NOT_IMPLEMENTED);
});
test('async spawn error requires close before slot release', async () => {
  const child = fakeChild();
  const h = harness({ fakeClock: true, spawnMock: () => child });
  const pending = h.parsePDF(PDF);
  child.emit('error', Error('PRIVATE ENOENT'));
  assert.deepEqual(await h.parsePDF(PDF), { status: 'failure', reason: 'resource_limit' });
  child.emit('close', -2, null);
  assert.deepEqual(await pending, FAILURE);
  assert.deepEqual(await harness({ scope: h.scope }).parsePDF(PDF), NOT_IMPLEMENTED);
});
test('source boundary contains no network, provider, app credentials or temporary files', () => {
  const child = readFileSync(ENTRY, 'utf8');
  assert.doesNotMatch(child, /console\.|process\.env|fetch\s*\(|https?:|supabase|AI_PROVIDER|tmpdir|writeFile/);
  const parent = readFileSync('lib/resume/parser.ts', 'utf8');
  assert.doesNotMatch(parent, /\.\.\.process\.env|\.unref\(|shell:\s*true|console\.|createSignedUrl|generateAIText/);
  assert.match(parent, /env: parserEnvironment\(\)/);
});