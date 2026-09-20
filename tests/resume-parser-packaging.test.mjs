// Run npm run build first. This validates emitted traces and a relocated child,
// not a Next.js route integration (the extraction helper has no route caller).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { syntheticPDF } from './fixtures/resume/synthetic-pdf.mjs';

const ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const REQUIRED = [
  'lib/resume/parser-process.mjs',
  'lib/resume/parser-protocol.mjs',
  'lib/resume/pdf-extraction.mjs',
  'node_modules/pdfjs-dist/package.json',
  'node_modules/pdfjs-dist/legacy/build/pdf.mjs',
  'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
];
const TIMEOUT = 5000, CLEANUP = 1000, RESULT_LIMIT = 640 * 1024;
const SUCCESS = { status: 'success', text: 'Synthetic embedded text', pageCount: 1 };
const slash = value => value.replaceAll('\\', '/');
function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}
function json(file) { return JSON.parse(readFileSync(file, 'utf8')); }

function productionTraces() {
  const build = path.join(ROOT, '.next');
  const id = path.join(build, 'BUILD_ID');
  assert.ok(existsSync(id), 'Missing production BUILD_ID; run npm run build before packaging tests');
  assert.ok(readFileSync(id, 'utf8').trim(), 'Empty production BUILD_ID');
  for (const input of [...REQUIRED, 'next.config.ts', 'package.json', 'package-lock.json', 'lib/resume/parser.ts']) {
    assert.ok(statSync(id).mtimeMs >= statSync(path.join(ROOT, input)).mtimeMs,
      `Stale production build after ${input}; run npm run build`);
  }
  const server = path.join(build, 'server');
  const appPaths = json(path.join(server, 'app-paths-manifest.json'));
  const prerender = json(path.join(build, 'prerender-manifest.json'));
  const edge = json(path.join(server, 'middleware-manifest.json')).functions;
  const traces = [];
  for (const [entry, output] of Object.entries(appPaths)) {
    const route = '/' + entry.split('/').filter(part => part && !part.startsWith('(')).slice(0, -1).join('/');
    if (Object.hasOwn(prerender.routes, route) || Object.hasOwn(prerender.dynamicRoutes, route)
      || Object.hasOwn(edge, route)) continue;
    const manifest = path.join(server, output + '.nft.json');
    assert.ok(existsSync(manifest), `Missing server trace for ${route}; run npm run build`);
    const trace = json(manifest);
    assert.equal(trace.version, 1);
    assert.ok(Array.isArray(trace.files));
    // NFT paths are relative to the manifest, NOT to the application root.
    const authorized = new Map(trace.files.map(file => {
      const absolute = path.resolve(path.dirname(manifest), file);
      return [slash(path.relative(ROOT, absolute)), absolute];
    }));
    for (const file of REQUIRED) assert.ok(authorized.has(file), `${route} trace is missing ${file}`);
    traces.push({ route, authorized });
  }
  assert.ok(traces.length > 0, 'No dynamic Node server traces found; run npm run build');
  // Inspect all emitted traces as well, including middleware and Next server.
  for (const file of readdirSync(build, { recursive: true }).filter(file => file.endsWith('.nft.json'))) {
    const manifest = path.join(build, file);
    for (const item of json(manifest).files) {
      const relative = slash(path.relative(ROOT, path.resolve(path.dirname(manifest), item)));
      assert.ok(!/node_modules\/@napi-rs\/canvas(?:-|\/)/.test(relative), `Unexpected canvas in ${file}: ${relative}`);
      if (relative.startsWith('node_modules/pdfjs-dist/')) {
        // Turbopack 16.3.2 adds sibling maps even with exact tracing exclusions.
        // They are trace metadata extras, never copied into the runtime artifact.
        const automaticMap = REQUIRED.filter(file => file.endsWith('/pdf.mjs') || file.endsWith('/pdf.worker.mjs')).some(file => relative === file + '.map');
        assert.ok(REQUIRED.includes(relative) || automaticMap, `Unnecessary PDF.js asset in ${file}: ${relative}`);
      }
    }
  }
  return traces;
}

function validateArtifact(root) {
  for (const file of REQUIRED) {
    const target = path.join(root, file);
    assert.ok(existsSync(target), `Artifact is missing ${file}`);
    assert.ok(inside(root, realpathSync(target)), `Artifact symlink escapes: ${file}`);
    assert.ok(statSync(target).isFile(), `Not a regular file: ${file}`);
  }
  assert.equal(json(path.join(root, REQUIRED[3])).version, '6.3.289');
}
function artifact(t) {
  const [{ authorized }] = productionTraces();
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'resume-packaging-')));
  assert.ok(!inside(ROOT, root) && !inside(root, ROOT), 'Artifact must be outside the repository');
  const tempRoot = realpathSync(tmpdir());
  assert.ok(inside(tempRoot, root) && root !== tempRoot);
  t.after(() => {
    // Recursive cleanup is confined to this exact, generated temporary directory.
    assert.ok(inside(tempRoot, root) && path.basename(root).startsWith('resume-packaging-'));
    rmSync(root, { recursive: true, force: true });
  });
  for (let ancestor = path.dirname(root); ; ancestor = path.dirname(ancestor)) {
    for (const pkg of ['pdfjs-dist', '@napi-rs/canvas']) {
      assert.ok(!existsSync(path.join(ancestor, 'node_modules', pkg)), `Ancestor dependency could hide missing artifact files: ${ancestor}`);
    }
    if (ancestor === path.dirname(ancestor)) break;
  }
  // Copy the parser subset ONLY after every consuming trace authorized it.
  // No fallback to path.join(ROOT, file) is permitted here.
  for (const file of REQUIRED) {
    const source = authorized.get(file);
    assert.ok(source, `Not trace-authorized: ${file}`);
    assert.ok(inside(ROOT, realpathSync(source)));
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(source, target);
    assert.deepEqual(readFileSync(target), readFileSync(source));
  }
  validateArtifact(root);
  assert.deepEqual(readdirSync(root, { recursive: true }).filter(file => statSync(path.join(root, file)).isFile()).map(slash).sort(), [...REQUIRED].sort());
  return root;
}
function environment() {
  const env = { TZ: 'UTC' };
  if (process.platform === 'win32') {
    for (const key of ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'PATH', 'SYSTEMDRIVE',
      'TEMP', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR']) env[key] = '';
    env.SystemRoot = process.env.SystemRoot;
  }
  return env;
}
function preload(root, stall) {
  // Test instrumentation is a data URL, never a copied runtime dependency.
  const guard = readFileSync(new URL('./fixtures/resume/no-network-preload.mjs', import.meta.url), 'utf8');
  return 'data:text/javascript,' + encodeURIComponent(guard + `
    import { fileURLToPath } from 'node:url';
    import path from 'node:path';
    const root = ${JSON.stringify(root)};
    registerHooks({ resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (result.url.startsWith('file:')) {
        const relative = path.relative(root, fileURLToPath(result.url));
        if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
          process.exitCode = 79; throw Error('Import escaped artifact');
        }
      }
      return result;
    }, load(url, context, next) {
      const result = next(url, context);
      if (${Boolean(stall)} && url.endsWith('/pdf.worker.mjs')) {
        return { ...result, source: 'while (true) {}' };
      }
      return result;
    } });
  `);
}
async function invoke(root, { guard = false, stall = false, bytes = syntheticPDF() } = {}) {
  const args = ['--max-old-space-size=128', path.resolve(root, REQUIRED[0])];
  if (guard || stall) args.unshift('--import', preload(root, stall));
  const child = spawn(process.execPath, args, {
    cwd: root, env: environment(), shell: false, detached: false, windowsHide: true,
    stdio: ['pipe', 'ignore', 'ignore', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    let text = '', size = 0, killed = false, cleanup;
    const deadline = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
      cleanup = setTimeout(() => reject(Error('Child close was not confirmed within cleanup watchdog')), CLEANUP);
    }, TIMEOUT);
    child.on('error', reject);
    child.stdin.on('error', error => {
      if (!['EPIPE', 'ECONNRESET'].includes(error.code)) reject(error);
    });
    child.stdio[3].on('error', reject);
    child.stdio[3].on('data', chunk => {
      size += chunk.length;
      if (size > RESULT_LIMIT) { child.kill('SIGKILL'); reject(Error('Oversized parser result')); }
      else text += chunk.toString('utf8');
    });
    child.once('close', (code, signal) => {
      clearTimeout(deadline); clearTimeout(cleanup);
      let result;
      try { result = JSON.parse(text); } catch { /* Missing/invalid output cannot be success. */ }
      resolve({ code, signal, result, killed, closed: true });
    });
    child.stdin.end(bytes);
  });
}
function assertSuccess(run, expected = SUCCESS) {
  assert.equal(run.closed, true);
  assert.equal(run.killed, false);
  assert.equal(run.code, 0);
  assert.equal(run.signal, null);
  assert.deepEqual(run.result, expected);
}

test('fresh production server traces authorize the complete minimal parser package', () => {
  productionTraces();
});
test('relocated production child extracts exact embedded text', async t => {
  assertSuccess(await invoke(artifact(t)));
});
test('relocated production child returns empty text for image-only PDF', async t => {
  assertSuccess(await invoke(artifact(t), { bytes: syntheticPDF(undefined, { imageOnly: true }) }),
    { status: 'success', text: '', pageCount: 1 });
});
test('relocated worker and adapter load with network, WASM and canvas unavailable', async t => {
  const root = artifact(t);
  assertSuccess(await invoke(root, { guard: true }));
  assertSuccess(await invoke(root, { guard: true, bytes: syntheticPDF(undefined, { imageOnly: true }) }),
    { status: 'success', text: '', pageCount: 1 });
});
for (const missing of REQUIRED) test(`missing artifact file fails validation: ${missing}`, async t => {
  const root = artifact(t);
  unlinkSync(path.join(root, missing));
  assert.throws(() => validateArtifact(root), { message: `Artifact is missing ${missing}` });
  // .mjs remains executable without package metadata; enforce that file above.
  if (!missing.endsWith('/package.json')) {
    const run = await invoke(root);
    assert.equal(run.closed, true);
    assert.equal(run.killed, false, 'Missing file should fail without waiting for timeout');
    assert.notEqual(run.result?.status, 'success');
  }
});
test('production parent uses artifact cwd without any source-entry fallback', async t => {
  const root = artifact(t);
  const nativeRequire = createRequire(import.meta.url);
  const protocol = nativeRequire(path.join(root, REQUIRED[1]));
  assert.equal(protocol.PARSER_TIMEOUT_MS, TIMEOUT);
  assert.equal(protocol.PARSER_CLEANUP_TIMEOUT_MS, CLEANUP);
  // The unused parent is not in a Next route bundle. Transpile it in memory to
  // exercise its real path selection; ALL child execution files are relocated.
  const source = ts.transpileModule(readFileSync(path.join(ROOT, 'lib/resume/parser.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loadedModule = { exports: {} };
  const localRequire = name => {
    if (name === 'server-only') return {};
    if (name === './limits') return protocol;
    if (name === 'node:path') return path;
    assert.equal(name, 'node:child_process');
    return { spawn(executable, args, options) {
      assert.equal(executable, process.execPath);
      assert.deepEqual(args, ['--max-old-space-size=128', path.join(root, REQUIRED[0])]);
      assert.equal(options.cwd, path.join(root, 'lib/resume'));
      assert.deepEqual(options.env, environment());
      assert.deepEqual(options.stdio, ['pipe', 'ignore', 'ignore', 'pipe']);
      return spawn(executable, args, options);
    } };
  };
  new Function('require', 'module', 'exports', 'globalThis', 'process', source)(
    localRequire, loadedModule, loadedModule.exports, {},
    { cwd: () => root, execPath: process.execPath, platform: process.platform, env: environment() });
  assert.deepEqual(await loadedModule.exports.parsePDF(syntheticPDF()), SUCCESS);
  unlinkSync(path.join(root, REQUIRED[0]));
  assert.deepEqual(await loadedModule.exports.parsePDF(syntheticPDF()), { status: 'failure', reason: 'parser_failed' });
});
test('relocated child worker stall is killed with close confirmation', async t => {
  const run = await invoke(artifact(t), { stall: true });
  assert.equal(run.killed, true);
  assert.equal(run.closed, true);
  assert.equal(run.signal, 'SIGKILL');
  assert.notEqual(run.result?.status, 'success');
});
