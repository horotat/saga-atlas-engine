import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

async function renderExample(width, height, groupParents, overrides = {}) {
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
  await load('../example/world.js');
  const world = context.AtlasWorld;
  Object.assign(world, overrides);
  world.groupParents = groupParents;
  await load('../src/universe.js');
  async function load(path) {
    vm.runInContext(await readFile(new URL(path, import.meta.url), 'utf8'), context);
  }
  const nodes = Object.entries(world.nodes).map(([name, group]) => ({ id: name, name, group }));
  const edges = world.records.map(([source, target], id) => ({ id, source, target, weight: 1 }));
  const labels = [];
  const drawing = new Proxy({
    measureText: text => ({ width: text.length * 7 }),
    fillText: text => labels.push(text)
  }, {
    get: (target, key) => target[key] ?? noop
  });
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    getContext: () => drawing,
    getBoundingClientRect: () => ({ width, height })
  });
  const atlas = new context.Universe(canvas, { nodes, edges });
  return { atlas, world, nodes, labels };
}

test('group ordering untangles strong links while retaining authored rows and stable time anchors', async () => {
  const ids = ['A', 'B', 'C', 'D'];
  const rows = [['A','B'], ['C','D']];
  const { atlas } = await renderExample(1200, 800, [], {
    groups: ids.map(id => ({id, name:id, short:id})),
    nodes: Object.fromEntries(ids.map(id => [id, id])),
    groupRows: { wide: rows },
    records: [['A','D'], ['B','C']]
  });
  const [a,b,c,d] = ids.map(id => atlas.zones.get(id));
  assert.equal(a.ay, b.ay);
  assert.equal(c.ay, d.ay);
  assert.ok(a.ay < c.ay);
  assert.ok((a.x-b.x)*(d.x-c.x)>0, 'linked pairs have the same left-to-right order across their rows');
  const anchors = ids.map(id => [atlas.zones.get(id).ax, atlas.zones.get(id).ay]);
  atlas.setView({edges: [], time: 1});
  assert.deepEqual(ids.map(id => [atlas.zones.get(id).ax, atlas.zones.get(id).ay]), anchors);
  atlas.destroy();
});

test('a parent ring puts tied children beside each other around its courtyard', async () => {
  const ids = ['A', 'B', 'C', 'D'];
  const family = {id:'school', name:'School', groups:ids};
  const { atlas } = await renderExample(900, 650, [family], {
    groups: ids.map(id => ({id, name:id, short:id})),
    nodes: Object.fromEntries(ids.map(id => [id, id])),
    records: [['A','C'], ['B','D']]
  });
  const [a,b,c,d] = ids.map(id => atlas.zones.get(id));
  const dist = (p,q) => Math.hypot(p.x-q.x, p.y-q.y);
  assert.ok(dist(a,c) < Math.max(dist(a,b),dist(a,d)));
  assert.ok(dist(b,d) < Math.max(dist(b,a),dist(b,c)));
  assert.equal(atlas.parentFrames.length, 1);
  atlas.destroy();
});

test('Lantern Coast renders its named guilds and their connected characters', async () => {
  const { atlas, world, nodes } = await renderExample(900, 650);
  assert.equal(atlas.parentFrames.length, 0);
  assert.equal(atlas.zoneHits.length, world.groups.length);
  assert.equal(atlas.nodeHits.length, nodes.length);
  for (const hit of atlas.nodeHits) {
    assert.ok(Number.isFinite(hit.x) && Number.isFinite(hit.y), hit.n.name);
  }
  atlas.destroy();
});

for (const [width, height] of [[1200, 800], [375, 700]]) {
  test(`parent territories contain only their visible guilds at ${width} × ${height}`, async () => {
    const parent = { id: 'shore', name: 'Shore Guilds', groups: ['lighthouse', 'harbor'] };
    const { atlas, labels } = await renderExample(width, height, [parent]);
    function verifyTerritory() {
      const [frame] = atlas.parentFrames;
      assert.equal(atlas.parentFrames.length, 1);
      assert.ok(frame.outline.length > 4);
      // A point lies inside a convex counterclockwise contour when every edge
      // has it on the left. Sample the full child ellipse, including its rim.
      function enclosed(x, y) {
        return frame.outline.every((p, i, outline) => {
          const q = outline[(i + 1) % outline.length];
          return (q.x-p.x)*(y-p.y) - (q.y-p.y)*(x-p.x) >= -1e-8;
        });
      }
      assert.ok(enclosed(frame.center.x, frame.center.y));
      const left = frame.x, right = frame.x + frame.w, top = frame.y, bottom = frame.y + frame.h;
      for (const zone of atlas.zones.values()) {
        const rx = zone.rx * 1.058, ry = zone.ry * 1.058;
        if (parent.groups.includes(zone.d)) {
          for (let i = 0; i < 32; i++) {
            const angle = 2 * Math.PI * i / 32;
            assert.ok(enclosed(zone.x + rx*Math.cos(angle), zone.y + ry*Math.sin(angle)), zone.d);
          }
          assert.ok(zone.x - rx > left && zone.x + rx < right, zone.d);
          assert.ok(zone.y - ry > top && zone.y + ry < bottom, zone.d);
        } else {
          assert.ok(zone.x - rx > right || zone.x + rx < left ||
            zone.y - ry > bottom || zone.y + ry < top, zone.d);
        }
      }
    }
    verifyTerritory();
    assert.ok(labels.includes(parent.name));
    const frame = atlas.parentFrames[0];
    const left = atlas.screen(frame).x, right = left + frame.w * atlas.camera.k;
    const guildLabels = atlas.zoneHits.filter(hit => parent.groups.includes(hit.g.d));
    for (const label of guildLabels) {
      assert.ok(label.x - label.w / 2 >= left && label.x + label.w / 2 <= right);
      assert.equal(atlas.hit(label.x, label.y).value, label.g.d);
    }
    const [first, second] = guildLabels;
    if (Math.abs(first.y - second.y) < 18) {
      assert.ok(Math.abs(first.x - second.x) >= (first.w + second.w) / 2 - 3);
    }
    atlas.setView({ nodeIds: new Set(['Mira Vale', 'Tomas Reed']), edges: [] });
    verifyTerritory();
    atlas.setView({ nodeIds: new Set(['Sami West']), edges: [] });
    assert.equal(atlas.parentFrames.length, 0);
    atlas.setView({ nodeIds: new Set(['Mira Vale', 'Tomas Reed']), edges: [] });
    verifyTerritory();
    atlas.destroy();
  });
}
