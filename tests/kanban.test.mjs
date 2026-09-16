import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// Compile only the modules under test in memory; no extra test runner or generated files.
function loadTs(file, mocks = {}) {
  const filename = path.resolve(file);
  const nativeRequire = createRequire(filename);
  const loadedModule = { exports: {} };
  const localRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('@/')) return loadTs(existsSync(name.slice(2) + '.ts') ? name.slice(2) + '.ts' : name.slice(2) + '/index.ts', mocks);
    if (name.startsWith('.')) return loadTs(path.resolve(path.dirname(filename), name) + '.ts', mocks);
    return nativeRequire(name);
  };
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  });
  new Function('require', 'module', 'exports', outputText)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}



const { APPLICATION_STATUSES } = loadTs('lib/types/index.ts');
const app = (id, status = 'wishlist', linked = false) => ({
  id, userId: 'owner', jobId: linked ? 'job' : null, status, appliedAt: null,
  job: linked ? { title: 'Engineer', company: 'Acme' } : undefined,
  notes: null, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
});
function nodes(tree) {
  const result = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object' || !node.props) return;
    result.push(node);
    visit(node.props.children);
  }
  visit(tree);
  return result;
}
function textOf(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node !== 'object') return String(node);
  return textOf(node.props?.children);
}
// Lightweight persistent hook adapters for component handlers, no DOM dependency.
function stateHooks() {
  const slots = [];
  let index = 0;
  return {
    reset() { index = 0; },
    useRef(value) {
      const slot = index++;
      slots[slot] ??= { current: value };
      return slots[slot];
    },
    useState(initial) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? initial() : initial;
      return [slots[slot], value => { slots[slot] = typeof value === 'function' ? value(slots[slot]) : value; }];
    },
    useMemo(callback, dependencies) {
      const slot = index++;
      const previous = slots[slot];
      if (previous && dependencies && previous.dependencies
        && dependencies.length === previous.dependencies.length
        && dependencies.every((value, i) => Object.is(value, previous.dependencies[i]))) {
        return previous.value;
      }
      const value = callback();
      slots[slot] = { value, dependencies: dependencies ? [...dependencies] : undefined };
      return value;
    },
  };
}
function boardHarness(applications, pendingIds = new Set()) {
  const hooks = stateHooks();
  const moves = [];
  const Board = loadTs('app/(app)/applications/applications-board.tsx', {
    react: hooks, 'next/link': 'a', 'lucide-react': { GripVertical: 'icon' },
  }).default;
  const render = () => {
    hooks.reset();
    return Board({ applications, pendingIds, onStatusChange: (...args) => moves.push(args) });
  };
  return { render, moves };
}
function dragEvent() {
  const payload = new Map();
  return { prevented: false, preventDefault() { this.prevented = true; },
    dataTransfer: { setData(key, value) { payload.set(key, value); }, payload } };
}
test('board renders every canonical column with correct grouping/counts and standalone fallback', () => {
  const rows = [app('a', 'wishlist'), app('b', 'interview', true), app('c', 'interview')];
  const tree = boardHarness(rows).render();
  const columns = nodes(tree).filter(node => node.type === 'section');
  assert.deepEqual(columns.map(node => node.key), [...APPLICATION_STATUSES]);
  for (const column of columns) {
    const expected = rows.filter(row => row.status === column.key);
    assert.equal(nodes(column).filter(node => node.type === 'article').length, expected.length);
    const heading = nodes(column).find(node => node.type === 'h2');
    assert.ok(textOf(heading).endsWith(String(expected.length)));
  }
  assert.match(textOf(tree), /Standalone application/);
  assert.match(textOf(tree), /No company linked/);
  assert.match(textOf(tree), /Engineer/);
  assert.match(textOf(tree), /Acme/);
});
test('empty board retains all eight usable columns and empty states', () => {
  const tree = boardHarness([]).render();
  assert.equal(nodes(tree).filter(node => node.type === 'section').length, APPLICATION_STATUSES.length);
  assert.equal(nodes(tree).filter(node => node.type === 'p' && textOf(node) === 'No applications').length, APPLICATION_STATUSES.length);
  const region = nodes(tree).find(node => node.props.role === 'region');
  assert.equal(region.props.tabIndex, 0);
  assert.match(region.props.className, /overflow-x-auto/);
});
test('all board cards have correct detail links and keyboard/mobile selects with canonical values', () => {
  const harness = boardHarness([app('a'), { ...app('b', 'applied', true), appliedAt: '2026-09-01' }]);
  const tree = harness.render();
  assert.deepEqual(nodes(tree).filter(node => node.type === 'a').map(node => node.props.href), ['/applications/a', '/applications/b']);
  assert.ok(nodes(tree).filter(node => node.type === 'a').every(node => node.props.draggable === false));
  const selects = nodes(tree).filter(node => node.type === 'select');
  assert.equal(selects.length, 2);
  for (const select of selects) {
    assert.ok(select.props['aria-label']);
    assert.deepEqual(nodes(select).filter(node => node.type === 'option').map(node => node.props.value), [...APPLICATION_STATUSES]);
  }
  selects[0].props.onChange({ target: { value: 'offer' } });
  assert.deepEqual(harness.moves, [['a', 'offer']]);
  assert.equal(nodes(tree).filter(node => node.type === 'time').length, 1);
});
test('cross-column drop sends only application id/status; same column and repeated drop do nothing', () => {
  const harness = boardHarness([app('a')]);
  const tree = harness.render();
  const handle = nodes(tree).find(node => node.props.draggable === true);
  const columns = nodes(tree).filter(node => node.type === 'section');
  handle.props.onDragStart(dragEvent());
  columns.find(node => node.key === 'wishlist').props.onDrop(dragEvent());
  assert.deepEqual(harness.moves, []);
  const event = dragEvent();
  handle.props.onDragStart(event);
  assert.deepEqual([...event.dataTransfer.payload], [['application/x-jobseek-application', 'a']]);
  const target = columns.find(node => node.key === 'interview');
  target.props.onDrop(dragEvent());
  target.props.onDrop(dragEvent());
  assert.deepEqual(harness.moves, [['a', 'interview']]);
});
test('external forged drag and cancelled drag cannot move a card', () => {
  const harness = boardHarness([app('a')]);
  const tree = harness.render();
  const target = nodes(tree).find(node => node.type === 'section' && node.key === 'applied');
  const event = dragEvent();
  event.dataTransfer.setData('application/x-jobseek-application', 'a');
  event.dataTransfer.setData('user_id', 'victim');
  target.props.onDrop(event);
  const handle = nodes(tree).find(node => node.props.draggable === true);
  handle.props.onDragStart(dragEvent());
  handle.props.onDragEnd();
  target.props.onDrop(dragEvent());
  assert.deepEqual(harness.moves, []);
});
test('only moving cards are disabled, with accessible pending state', () => {
  const tree = boardHarness([app('a'), app('b')], new Set(['a'])).render();
  const cards = nodes(tree).filter(node => node.type === 'article');
  assert.equal(cards[0].props['aria-busy'], true);
  assert.equal(cards[1].props['aria-busy'], false);
  assert.equal(nodes(cards[0]).find(node => node.type === 'select').props.disabled, true);
  assert.equal(nodes(cards[1]).find(node => node.type === 'select').props.disabled, false);
  assert.equal(nodes(cards[0]).find(node => node.type === 'button').props.draggable, false);
  assert.match(textOf(cards[0]), /Moving/);
});
test('drag handle click focuses status select without navigating', () => {
  const tree = boardHarness([app('a')]).render();
  let focused = false;
  nodes(tree).find(node => node.props.draggable === true).props.onClick({
    currentTarget: { closest: () => ({ querySelector: () => ({ focus() { focused = true; } }) }) },
  });
  assert.equal(focused, true);
});

function moveHarness(initial) {
  let server = initial;
  let optimistic = new Map();
  let reducer;
  let active = 0;
  const tasks = [];
  const requests = [];
  const hooks = stateHooks();
  const api = loadTs('lib/applications/use-application-status.ts', {
    react: {
      ...hooks,
      useOptimistic(base, reduce) {
        reducer = reduce;
        if (!active) optimistic = base;
        return [optimistic, move => { optimistic = reducer(optimistic, move); }];
      },
      useTransition: () => [active > 0, callback => {
        active++;
        const task = Promise.resolve(callback()).finally(() => { active--; if (!active) optimistic = new Map(); });
        tasks.push(task);
      }],
    },
    '@/lib/actions/applications': { updateApplicationStatus: (...args) =>
      new Promise((resolve, reject) => requests.push({ args, resolve, reject })) },
  });
  return {
    requests,
    render() { hooks.reset(); return api.useApplicationStatus(server); },
    setServer(rows) { server = rows; },
    async settle() { await Promise.all(tasks); },
  };
}
test('same-status, invalid status and unknown applications never call action', () => {
  const harness = moveHarness([app('a')]);
  const state = harness.render();
  state.moveApplication('a', 'wishlist');
  state.moveApplication('a', 'admin');
  state.moveApplication('a', 'applied,user_id.eq.victim');
  state.moveApplication('not-visible', 'applied');
  assert.equal(harness.requests.length, 0);
});
test('optimistic move is prompt, blocks duplicate same-card requests, sends no ownership, preserves timestamps', async () => {
  const original = app('a');
  const harness = moveHarness([original]);
  const state = harness.render();
  state.moveApplication('a', 'applied');
  state.moveApplication('a', 'offer');
  assert.deepEqual(harness.requests.map(request => request.args), [['a', 'applied']]);
  assert.deepEqual(harness.render().applications, [{ ...original, status: 'applied' }]);
  assert.equal(original.status, 'wishlist');
  assert.ok(harness.render().pendingIds.has('a'));
  harness.requests[0].resolve({ error: 'not accessible' });
  await harness.settle();
});
test('failed update restores server status, removes pending and sanitizes action errors', async () => {
  const harness = moveHarness([app('a')]);
  harness.render().moveApplication('a', 'offer');
  harness.requests[0].resolve({ error: 'private Supabase detail' });
  await harness.settle();
  const state = harness.render();
  assert.equal(state.applications[0].status, 'wishlist');
  assert.equal(state.pendingIds.size, 0);
  assert.match(state.updateError, /Unable to move/);
  assert.ok(!state.updateError.includes('private'));
});
test('thrown update failure rolls back and allows retry', async () => {
  const harness = moveHarness([app('a')]);
  harness.render().moveApplication('a', 'offer');
  harness.requests[0].reject(new Error('private database exception'));
  await harness.settle();
  assert.equal(harness.render().applications[0].status, 'wishlist');
  harness.render().moveApplication('a', 'applied');
  assert.equal(harness.requests.length, 2);
  harness.requests[1].resolve({ error: 'failure' });
  await harness.settle();
});
test('success converges to revalidated server props and later refreshes remain authoritative', async () => {
  const original = app('a');
  const harness = moveHarness([original]);
  harness.render().moveApplication('a', 'applied');
  // The existing server action revalidates both routes, returning refreshed props.
  harness.setServer([{ ...original, status: 'applied', updatedAt: '2026-09-17T12:00:00Z' }]);
  harness.requests[0].resolve({ success: true });
  await harness.settle();
  assert.equal(harness.render().applications[0].status, 'applied');
  assert.equal(harness.render().applications[0].updatedAt, '2026-09-17T12:00:00Z');
  assert.equal(harness.render().pendingIds.size, 0);
  harness.setServer([{ ...original, status: 'interview' }]);
  assert.equal(harness.render().applications[0].status, 'interview');
});
test('concurrent different-card moves are allowed and one rollback preserves the other', async () => {
  const harness = moveHarness([app('a'), app('b')]);
  const state = harness.render();
  state.moveApplication('a', 'applied');
  state.moveApplication('b', 'offer');
  assert.equal(harness.requests.length, 2);
  harness.requests[0].resolve({ error: 'failed' });
  await new Promise(resolve => setImmediate(resolve));
  const during = harness.render();
  assert.equal(during.applications[0].status, 'wishlist');
  assert.equal(during.applications[1].status, 'offer');
  assert.deepEqual([...during.pendingIds], ['b']);
  harness.setServer([app('a'), app('b', 'offer')]);
  harness.requests[1].resolve({ success: true });
  await harness.settle();
  assert.equal(harness.render().pendingIds.size, 0);
});

function listHarness() {
  const hooks = stateHooks();
  let applications = [app('a', 'wishlist', true), app('b', 'applied')];
  const changes = [], navigations = [];
  const Client = loadTs('app/(app)/applications/applications-client.tsx', {
    react: hooks, 'next/link': 'a',
    'next/navigation': { useRouter: () => ({ push: path => navigations.push(path) }) },
    'lucide-react': { Plus: 'icon', ChevronDown: 'icon', ChevronUp: 'icon' },
    '@/components/ui/button': { Button: 'button' },
    '@/components/ui/badge': { Badge: 'badge' },
    '@/components/ui/card': { Card: 'card', CardContent: 'content' },
    './applications-board': 'board',
    '@/lib/applications/use-application-status': {
      useApplicationStatus: rows => ({ applications: rows, pendingIds: new Set(), updateError: null,
        moveApplication: (...args) => changes.push(args) }),
    },
  }).default;
  return { changes, navigations, setServer(rows) { applications = rows; },
    render(error = null) {
      hooks.reset();
      return Client({ initialApplications: applications, initialError: error });
    } };
}
test('Board/List toggle preserves list filter and uses the same data without navigation/refetch', () => {
  const harness = listHarness();
  let tree = harness.render();
  assert.ok(nodes(tree).some(node => node.type === 'board'));
  assert.ok(!nodes(tree).some(node => node.type === 'button' && textOf(node).startsWith('All (')));
  const clickView = view => nodes(tree).find(node => node.type === 'button' && textOf(node) === view).props.onClick();
  clickView('List');
  tree = harness.render();
  nodes(tree).find(node => node.type === 'button' && textOf(node).startsWith('Wishlist (')).props.onClick();
  tree = harness.render();
  assert.equal(nodes(tree).filter(node => node.type === 'card').length, 1);
  clickView('Board');
  tree = harness.render();
  assert.equal(nodes(tree).find(node => node.type === 'board').props.applications.length, 2);
  clickView('List');
  tree = harness.render();
  assert.equal(nodes(tree).filter(node => node.type === 'card').length, 1);
  assert.deepEqual(harness.navigations, []);
  assert.deepEqual(harness.changes, []);
});
test('List retains detail links, expanded status selector, creation button and server prop synchronization', () => {
  const harness = listHarness();
  let tree = harness.render();
  nodes(tree).find(node => node.type === 'button' && textOf(node) === 'List').props.onClick();
  tree = harness.render();
  assert.deepEqual(nodes(tree).filter(node => node.type === 'a' && node.props.href.startsWith('/applications/')).map(node => node.props.href),
    ['/applications/a', '/applications/b']);
  nodes(tree).find(node => node.type === 'card').props.onClick();
  tree = harness.render();
  nodes(tree).find(node => node.type === 'select').props.onChange({ stopPropagation() {}, target: { value: 'interview' } });
  assert.deepEqual(harness.changes, [['a', 'interview']]);
  nodes(tree).find(node => node.type === 'button' && textOf(node).includes('New application')).props.onClick();
  assert.deepEqual(harness.navigations, ['/applications/new']);
  harness.setServer([app('a', 'interview', true), app('b', 'applied')]);
  assert.equal(nodes(harness.render()).find(node => node.type === 'select').props.value, 'interview');
});
test('existing application load errors remain visible in both views', () => {
  const harness = listHarness();
  let tree = harness.render('Friendly load error');
  assert.match(textOf(tree), /Friendly load error/);
  nodes(tree).find(node => node.type === 'button' && textOf(node) === 'List').props.onClick();
  tree = harness.render('Friendly load error');
  assert.match(textOf(tree), /Friendly load error/);
});

test('List filter-only changes recompute visible cards with the same applications reference', () => {
  const harness = listHarness();
  let tree = harness.render();
  const applications = nodes(tree).find(node => node.type === 'board').props.applications;
  nodes(tree).find(node => node.type === 'button' && textOf(node) === 'List').props.onClick();
  tree = harness.render();
  const visibleIds = () => nodes(tree).filter(node => node.type === 'card').map(node => node.key);
  assert.deepEqual(visibleIds(), ['a', 'b']);
  for (const [label, expected] of [['Wishlist', ['a']], ['Applied', ['b']], ['All', ['a', 'b']]]) {
    nodes(tree).find(node => node.type === 'button' && textOf(node).startsWith(label + ' (')).props.onClick();
    tree = harness.render();
    assert.deepEqual(visibleIds(), expected);
  }
  nodes(tree).find(node => node.type === 'button' && textOf(node) === 'Board').props.onClick();
  assert.equal(nodes(harness.render()).find(node => node.type === 'board').props.applications, applications);
  assert.deepEqual(harness.changes, []);
  assert.deepEqual(harness.navigations, []);
});
