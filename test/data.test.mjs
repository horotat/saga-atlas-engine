import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { checkWorld } from '../lib/author.mjs';
import { buildAtlas, readWorldInputs } from '../lib/build.mjs';

const unusual = 'A "name" \\ : </script>\u2028\u2029"; window.injected = true; //';
const pair = ['met', { kind: 'friends', direction: 'mutual', label: 'met' }];
const categories = { friends: ['Friends', '#abcdef'] };

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-data-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const world = join(dir, 'world'), output = join(dir, 'site');
  await mkdir(world);
  const write = (name, value) => writeFile(join(world, name), JSON.stringify(value));
  const parts = {
    'world.json': {
      title: 'Rivers & roads', setting: 'the coast', groupLabel: 'Town', groupPlural: 'Towns',
      allLabel: 'All towns', groups: [{id:'bay', name:'Bay'}]
    },
    'people.json': { nodes: { Mira: 'bay', Tomas: 'bay' }, bios: { Mira: unusual },
      details: { ['__proto__']: { inherited: true }, constructor: 'a literal name' } },
    'scenes.json': { chapters: [{short:'All'}, {short:'I'}], stops: [{title:'At sea', era:1}] },
    'records.json': { records: [['Mira','Tomas',1,'met',1]] },
    'rules.json': { rules: { categories, definitions: [pair], weights: {met:2} } },
    'reader.json': { readerOptions: {places:[{name:'Bay', scenes:[1]}]} }
  };
  const manifest = {data:Object.keys(parts), extensions:['reader']};
  await Promise.all(Object.entries(parts).map(([name,value]) => write(name, value)));
  await write('build.json', manifest);
  const reject = async error => {
    await assert.rejects(checkWorld(world), error);
    await assert.rejects(buildAtlas(world, output), error);
    await assert.rejects(readdir(output), {code:'ENOENT'});
  };
  return { world, output, write, manifest, reject };
}

test('split data uses one identical script for checking and publishing before reader scripts', async t => {
  const {world, output, write} = await fixture(t);
  await write('private.json', {note:'unpublished'});
  await writeFile(join(world, 'unexpected.js'), 'throw Error("not a world script")');
  assert.deepEqual(await checkWorld(world), {characters:2, groups:1, moments:1, records:1});
  await buildAtlas(world, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  assert.match(html, /<title>Rivers &amp; roads<\/title>/);
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(scripts.slice(scripts.indexOf('atlas-data.js'), scripts.indexOf('relations.js')),
    ['atlas-data.js','reader-paths.js','reader-index.js','reader.js']);
  const names = await readdir(output);
  assert.ok(names.includes('theme.css'));
  assert.ok(!names.some(n => n.endsWith('.json') || n === 'unexpected.js'));
  const code = await readFile(join(output,'atlas-data.js'), 'utf8');
  assert.equal(code, (await readWorldInputs(world)).scripts[0].code);
  assert.doesNotMatch(code, /<\/script>|[\u2028\u2029]/);
  const window = {};
  runInNewContext(code, {window, Map});
  assert.equal(window.injected, undefined);
  assert.equal(window.AtlasWorld.bios.Mira, unusual);
  assert.equal(window.AtlasWorld.details.inherited, undefined);
  assert.equal(window.AtlasWorld.details.__proto__.inherited, true);
  assert.equal(window.AtlasWorld.details.constructor, 'a literal name');
  assert.equal(window.AtlasWorld.rules, undefined);
  assert.ok(window.AtlasRules.definitions instanceof Map);
  assert.equal(window.AtlasRules.definitions.get('met').label, 'met');
  assert.equal(window.AtlasRules.weights.met, 2);
});

test('optional appearance JSON feeds the generated theme without requiring extensions', async t => {
  const {world, output, write, manifest} = await fixture(t);
  await write('build.json', {data: manifest.data, config: 'display.json'});
  await write('display.json', {title:'Map <II>', colors:{accent:'#123456'}});
  await checkWorld(world);
  await buildAtlas(world, output);
  const html = await readFile(join(output,'index.html'),'utf8');
  assert.match(html, /<title>Map &lt;II&gt;<\/title>/);
  assert.doesNotMatch(html, /reader\.js/);
  assert.match(await readFile(join(output,'theme.css'),'utf8'), /--palette-accent: #123456/);
  assert.ok(!(await readdir(output)).includes('display.json'));
});

test('both commands reject ambiguous manifests, unsafe names, symlinks and collisions', async t => {
  const {world, write, manifest, reject} = await fixture(t);
  await symlink('people.json', join(world,'linked.json'));
  for (const [changes, error] of [
    [{data:[]}, /nonempty array/], [{data:'world.json'}, /nonempty array/],
    [{scripts:[]}, /combine data and scripts/], [{data:['world.json','WORLD.json']}, /Duplicate data file/],
    [{config:'rules.json'}, /Duplicate data file/], [{config:'../config.json'}, /Invalid data filename/],
    [{data:['../world.json']}, /Invalid data filename/], [{data:['build.json']}, /Invalid data filename/],
    [{data:[null]}, /Invalid data filename/], [{data:['file.js']}, /Invalid data filename/],
    [{data:['missing.json']}, /Missing world data file/], [{data:['linked.json']}, /Missing world data file/]
  ]) {
    await write('build.json', {...manifest,...changes});
    await reject(error);
  }
  await write('build.json', manifest);
  await write('ATLAS-DATA.JS', {});
  await reject(/conflicts with generated script/);
});

test('data parts must be JSON objects with distinct properties and valid definition pairs', async t => {
  const {world, write, reject} = await fixture(t);
  await write('reader.json', {title: 'overwrites'});
  await reject(/Duplicate data key "title" in reader.json/);
  await write('reader.json', []);
  await reject(/must contain a JSON object/);
  await writeFile(join(world, 'reader.json'), 'not json');
  await reject(/reader.json:/);
  await write('reader.json', {});
  await write('rules.json', {});
  await reject(/must include rules/);
  await write('rules.json', {rules:{categories, definitions:[['met']]}});
  await reject(/must be a .* pair/);
  await write('rules.json', {rules:{categories, definitions:[pair,pair]}});
  await reject(/Duplicate relationship definition/);
});

test('appearance escapes guide content and keeps user configuration out of templates', async () => {
  const {appearance} = await import('../lib/appearance.mjs');
  const {fragments, theme} = appearance({title:'Salt & Sea', canonical:'https://example.org/atlas/',
    colors:{accent:'#112233'}, emblem:'<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    guide:[{heading:'{{title}}', paragraphs:['Wind < rain'], links:[{label:'A & B',href:'https://example.org/'}]}]});
  assert.match(fragments.head, /Salt &amp; Sea/);
  assert.match(fragments.guide, /v-pre/);
  assert.match(fragments.guide, /Wind &lt; rain/);
  assert.match(fragments.brand, /data:image\/svg\+xml;base64/);
  assert.match(theme, /--palette-accent: #112233/);
  assert.throws(() => appearance({canonical:'javascript:void(0)'}), /HTTP/);
  assert.throws(() => appearance({colors:{accent:'red;display:none'}}), /hex color/);
});
