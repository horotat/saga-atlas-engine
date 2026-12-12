import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../src/universe.js', import.meta.url), 'utf8');
const noop = () => {};

function layout(rows) {
  const groups = ['left', 'right'].map(id => ({ id, name: id, short: id }));
  const context = vm.createContext({
    performance,
    AtlasWorld: { groups },
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  });
  context.window = context;
  vm.runInContext(source, context);
  const nodes = [...'ABCDEFGHIJ'].map((id, i) => ({ id, name: id, group: groups[i < 5 ? 0 : 1].id }));
  const edges = rows.map(([source, target, layoutWeight = 1], id) => ({
    source, target, id, layoutWeight, weight: 1
  }));
  const drawing = new Proxy({ measureText: text => ({ width: text.length * 7 }) }, {
    get: (target, key) => target[key] ?? noop
  });
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    getContext: () => drawing,
    getBoundingClientRect: () => ({ width: 900, height: 650 })
  });
  return new context.Universe(canvas, { nodes, edges });
}

function crossingCount(map) {
  const side = (a, b, p) => (b.x-a.x)*(p.y-a.y) - (b.y-a.y)*(p.x-a.x);
  const segments = map.charLinks.map(({ a, b }) => [map.positions.get(a), map.positions.get(b)]);
  let count = 0;
  for (const [i, [a, b]] of segments.entries()) {
    for (let j = 0; j < i; j++) {
      const [c, d] = segments[j];
      if (side(a,b,c)*side(a,b,d) < 0 && side(c,d,a)*side(c,d,b) < 0) count++;
    }
  }
  return count;
}

test('character placement untangles a cycle and ties that connect two territories', () => {
  for (const pairs of ['AB BC CD DE AE', 'AF BG CH DI EJ BC DG']) {
    const rows = pairs.split(' ').map(pair => [...pair]);
    const map = layout(rows);
    assert.equal(crossingCount(map), 0, pairs);
    for (const { id, group } of map.nodes) {
      const zone = map.zones.get(group), p = map.positions.get(id);
      assert.ok(Math.hypot((p.x-zone.x)/zone.rx, (p.y-zone.y)/zone.ry) < .94, id);
    }
    const repeat = layout(rows);
    for (const { id } of map.nodes) {
      assert.equal(map.positions.get(id).x, repeat.positions.get(id).x);
      assert.equal(map.positions.get(id).y, repeat.positions.get(id).y);
    }
    map.destroy();
    repeat.destroy();
  }
});

test('stronger evidence brings endpoints closer inside a territory and across its border', () => {
  for (const neighbor of ['B', 'F']) {
    const distance = strength => {
      const map = layout([
        ['A','B',neighbor === 'B' ? strength : 2], ['A','C',2],
        ['D','E',2], ['A','F',neighbor === 'F' ? strength : 2]
      ]);
      const a = map.positions.get('A'), b = map.positions.get(neighbor);
      map.destroy();
      return Math.hypot(b.x-a.x, b.y-a.y);
    };
    assert.ok(distance(16) < distance(.1) * .8, neighbor);
  }
});
