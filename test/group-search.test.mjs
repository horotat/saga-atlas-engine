import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function loadGroupSearch(groupParents) {
  const groups = [
    { id: 0, name: 'North House' },
    { id: 'staff', name: 'Faculty' },
    { id: 'town', name: 'Village', industry: 'Númenor' }
  ];
  let app;
  const context = vm.createContext({
    Vue: { createApp(options) { app = options; return { mount() {} }; } },
    AtlasFilters: { indexEdges() { return {}; } },
    window: { AtlasWorld: { groups, groupParents, groupPlural:'Circles', nodes:{}, records:[], stops:[], chapters:[] } }
  });
  const script = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  vm.runInContext(script, context);
  return (query, visibleGroups = null) =>
    structuredClone(app.computed.matchingGroupSections.call({query, visibleGroups}));
}

test('group search resolves a parent name and keeps active visibility filters', () => {
  const search = loadGroupSearch([{id:'school', name:'Academy', groups:[0, 'staff']}]);
  assert.deepEqual(search('academy'), [{name:'Academy', groups:[0,'staff']}]);
  assert.deepEqual(search('academy', new Set([0,'town'])), [{name:'Academy', groups:[0]}]);
  assert.deepEqual(search('faculty'), [{name:'Academy', groups:['staff']}]);
  assert.deepEqual(search('village'), [{name:'Other circles', groups:['town']}]);
  assert.deepEqual(search('numenor'), [{name:'Other circles', groups:['town']}]);
  assert.deepEqual(search('academy', new Set(['town'])), []);
});

test('worlds without parents keep one flat list in authored order', () => {
  const search = loadGroupSearch(undefined);
  assert.deepEqual(search(''), [{name:'', groups:[0,'staff','town']}]);
});
