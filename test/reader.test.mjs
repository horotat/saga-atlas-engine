import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { checkWorld } from '../lib/author.mjs';
import { buildAtlas, exampleWorld } from '../lib/build.mjs';

const reader = fileURLToPath(new URL('../extensions/reader/', import.meta.url));

async function fixture(t, scripts = ['world.js']) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-reader-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const world = join(dir, 'world');
  await cp(exampleWorld, world, { recursive: true });
  const enable = () => writeFile(join(world, 'build.json'), JSON.stringify({ scripts, extensions: ['reader'] }));
  return { world, output: join(dir, 'site'), enable };
}

// Run the authored data and index without a DOM, Vue, or a simulated browser.
async function load(files = ['world.js', 'reader-paths.js', 'reader-index.js'], output) {
  const context = vm.createContext({ window: {} });
  for (const name of files) {
    const path = join(output ?? (name === 'world.js' ? exampleWorld : reader), name);
    vm.runInContext(await readFile(path, 'utf8'), context, { filename: name });
  }
  const { AtlasReaderIndex, AtlasWorld: world, AtlasRules: rules } = context.window;
  return { world, create: () => AtlasReaderIndex.create(world, rules) };
}

test('reader scripts, styles and data checks are opt-in per world', async t => {
  const { world, output, enable } = await fixture(t);
  const script = join(world, 'world.js');
  const source = await readFile(script, 'utf8');
  await writeFile(script, source + "\nwindow.AtlasWorld.readerOptions = { start: 'Unknown' };");
  await checkWorld(world);
  await buildAtlas(world, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /reader(?:-paths|-index)?\.(?:js|css)/);
  assert.deepEqual((await readdir(output)).filter(name => name.startsWith('reader')), []);
  await enable();
  await assert.rejects(checkWorld(world), /Reader: unknown start character/);
});

test('enabling Reader on the original example needs no additional metadata', async t => {
  const { world, enable } = await fixture(t);
  await enable();
  assert.equal((await checkWorld(world)).moments, 2);
  const { create } = await load();
  const index = create();
  assert.equal(index.unit, 'Book');
  assert.deepEqual(Array.from(index.tabs), ['Books', 'Names', 'Paths']);
  assert.deepEqual(Array.from(index.books, b => b.title), ['Low tide', 'The storm']);
  assert.deepEqual(Array.from(index.scenes, s => s.hash), ['#book-1-ch-1', '#book-2-ch-1']);
  assert.deepEqual(Array.from(index.directory, row => row.person), Array.from(index.roster));
  assert.equal(index.places.length, 0);
  assert.notEqual(index.start, index.end);
});

test('phase shortcuts follow scene ids and cannot silently move into a different phase', async () => {
  const { world, create } = await load();
  world.readerOptions = { unit: 'Phase' };
  world.stops[1].id = 'opening';
  world.chapters[2].shortcuts = [{label:'Second film', id:'opening'}];
  assert.equal(create().unit, 'Phase');
  assert.equal(create().books[1].shortcuts[0].index, 2);
  world.stops.splice(1, 0, {era:2, title:'Earlier film'});
  assert.equal(create().books[1].shortcuts[0].index, 3);
  world.chapters[1].shortcuts = world.chapters[2].shortcuts;
  assert.throws(create, /invalid shortcut/);
  delete world.chapters[1].shortcuts;
  world.readerOptions.unit = 'Unknown';
  assert.throws(create, /unknown index unit/);
});

test('built demo loads JSON data before Reader and links the directory, places and path', async t => {
  const { output } = await fixture(t);
  const world = join(reader, 'example');
  assert.equal((await checkWorld(world)).moments, 3);
  await buildAtlas(world, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  assert.match(html, /href="reader\.css"/);
  const scripts = Array.from(html.matchAll(/<script defer src="([^"]+)"/g), m => m[1]);
  const files = scripts.slice(scripts.indexOf('atlas-data.js'), scripts.indexOf('relations.js'));
  assert.deepEqual(files, ['atlas-data.js', 'reader-paths.js', 'reader-index.js', 'reader.js']);
  const { create } = await load(files, output);
  const index = create();
  assert.deepEqual(Array.from(index.tabs), ['Books', 'Names', 'Places', 'Paths']);
  assert.equal(index.books[0].number, 0);
  assert.equal(index.byHash.get('#storm-warning').index, 2);
  assert.equal(index.byHash.get('#homeward').index, 3);
  const captain = index.directory.find(row => row.name === 'Captain Nell Pike');
  assert.equal(captain.person, null);
  assert.equal(captain.refs[0].index, 3);
  assert.equal(index.directory.find(row => row.name === 'The Lantern Keeper').person, 'Mira Vale');
  const point = index.places.find(place => place.name === 'Lantern Point');
  assert.deepEqual(Array.from(point.matches, s => s.index), [1, 2, 3]);
  assert.deepEqual(Array.from(index.trace(index.start, index.end), hop => hop.next), ['Mira Vale', 'Sami West']);
});

test('the names index resolves only unique spellings and respects explicit mappings', async () => {
  const { world, create } = await load();
  world.aliases = { 'Mira Vale': ['L’étoile', 'Keeper'], 'Edie Flint': ['Keeper'], 'Sami West': ['West Wind'] };
  world.readerOptions = { directory: [
    { name: "L'ETOILE" }, { name: 'keeper' }, { name: 'Mira' },
    { name: 'First keeper', person: 'Edie Flint' }, { name: 'West Wind', person: null }
  ] };
  const index = create();
  const entry = name => index.directory.find(row => row.name === name);
  assert.equal(entry("L'ETOILE").person, 'Mira Vale');
  assert.equal(entry('keeper').person, null);
  assert.equal(entry('Mira').person, null);
  assert.equal(entry('First keeper').person, 'Edie Flint');
  assert.equal(entry('West Wind').person, null);
  assert.equal(entry('Sami West').person, 'Sami West');
  assert.match(index.scenes[0].search, /letoile/);
  world.aliases['Mira Vale'] = ['Beacon'];
  const revised = create();
  assert.equal(revised.directory.find(row => row.name === 'keeper').person, 'Edie Flint');
  assert.equal(revised.directory.find(row => row.name === "L'ETOILE").person, null);
  assert.doesNotMatch(revised.scenes[0].search, /letoile/);
  assert.match(revised.scenes[0].search, /beacon/);
});

test('references use era and section, preferring a scene with the person when a chapter repeats', async () => {
  const { world, create } = await load();
  world.stops[0].citation = 'Ch. 1–3';
  world.stops[1].citation = 'Ch. 1–3';
  world.stops.push(
    { era: 2, title: 'After dark', citation: 'Ch. 1–3' },
    { era: 2, title: 'Landfall', citation: 'Final entry', sections: ['Epilogue'], id: 'shore' }
  );
  world.records.push(['Edie Flint', 'Mira Vale', '2', 'Trains', 3, false]);
  world.readerOptions = { tabs: ['Names', 'Books'], directory: [
    { name: 'Edie Flint', refs: [{ era: 1, section: 2 }, { era: 2, section: 2 }] },
    { name: 'A reader', refs: [{ era: 2, section: 'Epilogue' }, { era: 2, section: 9, url: 'notes.html' }] }
  ] };
  const index = create();
  assert.deepEqual(Array.from(index.tabs), ['Names', 'Books']);
  assert.equal(index.trace, null);
  assert.deepEqual(Array.from(index.scenes[0].sections), [1, 2, 3]);
  assert.equal(index.byHash.get('#book-2-ch-1-3-part-2').index, 3);
  assert.equal(index.byHash.get('#shore').title, 'Landfall');
  const refs = index.directory.find(row => row.name === 'Edie Flint').refs;
  assert.deepEqual(Array.from(refs, ref => ref.index), [1, 3]);
  const other = index.directory.find(row => row.name === 'A reader').refs;
  assert.equal(other[0].index, 4);
  assert.equal(other[1].index, undefined);
  assert.equal(other[1].url, 'notes.html');
});

test('places combine whole words, literal aliases and explicit moment numbers without duplicates', async () => {
  const { world, create } = await load();
  world.stops[0].title = 'Red Bay';
  world.stops[0].summary = 'A boat near Baytown.';
  world.stops[1].summary = 'At the pier (east) outside Blue Bayou.';
  world.readerOptions = { places: [
    { name: 'Bay', scenes: [1, 1] }, { name: 'East Dock', aliases: ['Pier (East)'] },
    { name: 'Red Bay', autoMatch: false, scenes: [2] }
  ] };
  const index = create();
  assert.ok(index.tabs.includes('Places'));
  assert.deepEqual(Array.from(index.places, p => [p.name, ...p.matches.map(s => s.index)]),
    [['Bay', 1], ['East Dock', 2], ['Red Bay', 2]]);
});

test('invalid input fails during indexing with a useful diagnostic', async () => {
  const { world, create } = await load();
  const cases = [
    [{ tabs: [] }, /tabs/],
    [{ tabs: ['Names', 'Names'] }, /tabs/],
    [{ tabs: ['Waves'] }, /tabs/],
    [{ end: 'Unknown' }, /unknown end/],
    [{ places: [{ name: 'Pier', scenes: [0] }] }, /unknown moment 0/],
    [{ places: [{ name: 'Pier', url: '//outside.example' }] }, /invalid source URL/],
    [{ directory: [{ name: 'Edie', person: 'Unknown' }] }, /unknown profile/],
    [{ directory: [{ name: 'Unknown', refs: [{ era: 0, section: 1 }] }] }, /invalid reference/],
    [{ directory: [{ name: 'Unknown', refs: [{ era: 1, section: 99 }] }] }, /no scene or source/]
  ];
  for (const [options, error] of cases) {
    world.readerOptions = options;
    assert.throws(create, error);
  }
  delete world.readerOptions;
  const original = world.stops[0];
  world.stops[1].id = 'a-b';
  for (const [stop, error] of [
    [{ id: 'A B' }, /duplicate scene address/],
    [{ citation: 'Ch. 7–3' }, /invalid chapter range/],
    [{ sections: [] }, /invalid sections/],
    [{ sourceUrl: 'javascript:void(0)' }, /invalid source URL/]
  ]) {
    world.stops[0] = { ...original, ...stop };
    assert.throws(create, error);
  }
});

test('the Reader CLI starter contains only editable JSON files', async t => {
  const {execFileSync} = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'atlas-reader-init-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const cli = fileURLToPath(new URL('../bin/saga-atlas.mjs', import.meta.url));
  const target = join(dir, 'novels');
  execFileSync(process.execPath, [cli, 'init', '--reader', target]);
  assert.deepEqual((await readdir(target)).sort(), ['build.json','config.json','index.json','world.json']);
  assert.equal((await checkWorld(target)).moments, 3);
});
