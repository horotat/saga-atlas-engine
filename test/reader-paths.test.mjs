import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const browser = {window: {}};
const script = new URL('../extensions/reader/reader-paths.js', import.meta.url);
vm.runInNewContext(readFileSync(script, 'utf8'), browser);
const {createIndex} = browser.window.AtlasReaderPaths;
const rules = {definitions: new Map([
  ['Follows', {direction: 'forward', label: 'follows'}],
  ['Taught by', {direction: 'reverse', label: 'teaches'}],
  ['Partner', {direction: 'mutual', label: 'works with'}]
])};
const nodes = {Ada: 0, Bo: 0, Cy: 1, Dia: 1, Eli: 2, Fay: 2};

test('traversal direction is independent from the evidence, including reverse and mutual rules', () => {
  const trace = createIndex({nodes, records: [
    ['Bo', 'Ada', '1', 'Follows', 1, true],
    ['Ada', 'Bo', 1, 'Taught by', 2],
    ['Bo', 'Ada', 1, 'Partner', 3, false],
    ['Cy', 'Bo', 1, 'Follows', 4],
    ['Dia', 'Cy', 1, 'Partner', 5, true]
  ]}, rules);
  const expected = [
    {name: 'Ada', next: 'Bo', first: 'Bo', last: 'Ada', label: 'teaches', both: false, beat: 2, count: 3},
    {name: 'Bo', next: 'Cy', first: 'Cy', last: 'Bo', label: 'follows', both: false, beat: 4, count: 1},
    {name: 'Cy', next: 'Dia', first: 'Dia', last: 'Cy', label: 'works with', both: true, beat: 5, count: 1}
  ];
  assert.deepEqual(structuredClone(trace('Ada', 'Dia')), expected);
  assert.deepEqual(structuredClone(trace('Dia', 'Ada')),
    expected.map(step => ({...step, name: step.next, next: step.name})).reverse());
});

test('shortest paths take precedence over record order and ties are stable across a cycle', () => {
  const records = [
    ['Ada', 'Bo', 1, 'Follows', 1],
    ['Bo', 'Cy', 1, 'Follows', 2],
    ['Cy', 'Dia', 1, 'Follows', 3],
    ['Ada', 'Eli', 1, 'Follows', 4],
    ['Eli', 'Dia', 1, 'Follows', 5],
    ['Ada', 'Fay', 1, 'Follows', 6],
    ['Fay', 'Dia', 1, 'Follows', 7]
  ];
  const trace = createIndex({nodes, records}, rules);
  assert.deepEqual(Array.from(trace('Ada', 'Dia'), step => step.next), ['Eli', 'Dia']);
  const direct = createIndex({nodes, records: [...records, ['Dia', 'Ada', 1, 'Partner', 8, true]]}, rules);
  assert.equal(direct('Ada', 'Dia').length, 1);
  assert.equal(trace('Ada', 'Dia').length, 2);
});

test('isolated, unknown and identical endpoints are distinguished', () => {
  const trace = createIndex({nodes, records: [['Ada', 'Bo', 1, 'Follows', 1]]}, rules);
  assert.equal(trace('Ada', 'Cy'), null);
  assert.equal(trace('Cy', 'Cy').length, 0);
  assert.equal(trace('Ada', 'Unknown'), null);
  assert.equal(trace('Unknown', 'Ada'), null);
  assert.equal(trace('Unknown', 'Unknown'), null);
  assert.equal(trace('constructor', 'Bo'), null);
});

test('malformed references are reported while building the index', () => {
  assert.throws(() => createIndex({nodes, records: [['Ada', 'Bo', 1, 'Lost', 1]]}, rules),
    /Missing relationship definition: Lost/);
  assert.throws(() => createIndex({nodes, records: [['Unknown', 'Bo', 1, 'Partner', 1]]}, rules),
    /Unknown character: Unknown/);
});
