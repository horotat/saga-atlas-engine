import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function exampleApp() {
  let options;
  const browser = vm.createContext({
    Vue: {markRaw: value => value, createApp(app) { options = app; return {mount() {}}; }}
  });
  browser.window = browser;
  function load(path) {
    vm.runInContext(readFileSync(new URL(path, import.meta.url), 'utf8'), browser);
  }
  load('../example/world.js');
  browser.AtlasWorld.records.push(
    ['Mira Vale', 'Tomas Reed', '2', 'Warns', 2, false],
    ['Mira Vale', 'Tomas Reed', '2', 'Trains', 2, true],
    ['Tomas Reed', 'Mira Vale', '2', 'Warns', 2, false]
  );
  for (const name of ['relations', 'universe', 'filters', 'app']) load('../src/' + name + '.js');
  const app = {...options.data(), ...options.methods, stop() {}, render() {}, $nextTick() {}};
  for (const [name, get] of Object.entries(options.computed)) {
    Object.defineProperty(app, name, {get});
  }
  return app;
}

test('the pair inspector preserves predicate, direction, evidence and the selected event', () => {
  const app = exampleApp();
  app.focus = 'Mira Vale';
  const neighbor = app.neighbors.find(row => row.n === 'Tomas Reed');
  assert.equal(neighbor.edge.weight, 5);
  assert.equal(app.neighbors.filter(row => row.n === 'Tomas Reed').length, 1);
  app.openEdge(neighbor.edge);
  assert.equal(app.relationshipRows.length, 4);
  const shared = app.relationshipRows.find(row => row.mutual);
  assert.equal(shared.records.length, 2);
  assert.equal(shared.label, 'work together');
  app.openEdge(shared);
  assert.equal(app.relationshipId, shared.id);
  app.toggleRelationship(shared);
  assert.equal(app.relationshipId, null);
  app.goToStop(2);
  const event = app.beatEvents.find(e => e.source === 'Tomas Reed' && e.label === 'warns');
  app.openEdge(event.edge, event.record);
  const active = app.relationshipRows.find(row => row.id === app.relationshipId);
  assert.equal(active.source, 'Tomas Reed');
  assert.equal(active.target, 'Mira Vale');
  assert.equal(active.label, 'warns');
  assert.equal(active.records[0], event.record);
});

test('pair isolation retains every direction and recomputes widths and details after filters or time changes', () => {
  const app = exampleApp();
  app.focus = 'Mira Vale';
  app.openEdge(app.neighbors.find(row => row.n === 'Tomas Reed').edge);
  app.isolateSelection();
  assert.equal(app.visiblePairs.size, 1);
  const pair = [...app.visiblePairs.values()][0];
  assert.equal(pair.weight, 5);
  app.openEdge(pair);
  app.setFilter('categories', ['Warning']);
  assert.equal(app.edge.weight, 2);
  assert.equal(app.relationshipRows.length, 2);
  app.setFilter('categories', []);
  app.goToStop(1);
  assert.equal(app.edge.weight, 1);
  assert.equal(app.relationshipRows[0].label, 'work together');
  app.setFilter('direction', 'one');
  assert.equal(app.edge, null);
  assert.equal(app.visiblePairs.size, 0);
});
