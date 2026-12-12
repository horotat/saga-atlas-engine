import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkWorld } from '../lib/author.mjs';
import { exampleWorld } from '../lib/build.mjs';

const cli = fileURLToPath(new URL('../bin/saga-atlas.mjs', import.meta.url));
async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-author-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

test('a scaffold with a command name can be checked, edited and built without overwriting an existing world', async t => {
  const cwd = await workspace(t);
  const created = run(cwd, 'init', './check');
  assert.equal(created.status, 0, created.stderr);
  const checked = run(cwd, 'check', './check');
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /4 characters, 3 groups, 2 story moments, 4 relationship records/);
  assert.deepEqual(await readdir(cwd), ['check']);
  const brand = join(cwd, 'check', 'brand.html');
  await writeFile(brand, '<b>My own title</b>');
  assert.equal(run(cwd, 'init', './check').status, 1);
  assert.equal(await readFile(brand, 'utf8'), '<b>My own title</b>');
  const built = run(cwd, './check', './site');
  assert.equal(built.status, 0, built.stderr);
  assert.match(await readFile(join(cwd, 'site', 'index.html'), 'utf8'), /My own title/);
});

test('check diagnoses authoring mistakes in a multi-script world using manifest order', async t => {
  const cwd = await workspace(t);
  await cp(exampleWorld, cwd, { recursive: true });
  await writeFile(join(cwd, 'build.json'), JSON.stringify({ scripts: ['world.js', 'revision.js'] }));
  const cases = [
    ["window.AtlasWorld.nodes['Edie Flint'] = 'unassigned';", /Unknown group.*Edie Flint/],
    ["window.AtlasWorld.records[0][0] = 'Unknown';", /records\[0\].*Unknown/],
    ["window.AtlasWorld.records[0][3] = 'Forgets';", /records\[0\].*Forgets/],
    ['window.AtlasWorld.records[0][4] = 3;', /unknown story moment 3/],
    ['window.AtlasWorld.records[0][2] = 2;', /era 2 disagrees with story moment 1/],
    ["window.AtlasRules.definitions.get('Trains').kind = 'other';", /Unknown category.*Trains/],
    ["window.AtlasWorld.groupParents = [{name:'Shore',groups:['harbor','harbor']}];", /assigned more than once/]
  ];
  for (const [source, expected] of cases) {
    await writeFile(join(cwd, 'revision.js'), source);
    await assert.rejects(checkWorld(cwd), expected);
  }
  await writeFile(join(cwd, 'revision.js'), 'window.AtlasWorld.stops[0].era = 9;');
  const invalid = run(cwd, 'check', '.');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Story moment 1.*existing numbered era/);
});
