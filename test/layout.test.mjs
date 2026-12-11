import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('Lantern Coast renders its named guilds and their connected characters', async () => {
  const noop = () => {};
  const context = vm.createContext({
    performance,
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  });
  context.window = context;
  for (const file of ['../example/world.js', '../src/universe.js']) {
    vm.runInContext(await readFile(new URL(file, import.meta.url), 'utf8'), context);
  }
  const world = context.AtlasWorld;
  const nodes = Object.entries(world.nodes).map(([name, group]) => ({ id: name, name, group }));
  const edges = world.records.map(([source, target], id) => ({ id, source, target, weight: 1 }));
  const drawing = new Proxy({ measureText: text => ({ width: text.length * 7 }) }, {
    get: (target, key) => target[key] ?? noop
  });
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    getContext: () => drawing,
    getBoundingClientRect: () => ({ width: 900, height: 650 })
  });
  const atlas = new context.Universe(canvas, { nodes, edges });
  assert.equal(atlas.zoneHits.length, world.groups.length);
  assert.equal(atlas.nodeHits.length, nodes.length);
  for (const hit of atlas.nodeHits) {
    assert.ok(Number.isFinite(hit.x) && Number.isFinite(hit.y), hit.n.name);
  }
  atlas.destroy();
});
