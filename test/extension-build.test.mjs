import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkWorld } from '../lib/author.mjs';
import { buildAtlas, exampleWorld } from '../lib/build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const extension = join(root, 'extensions', 'politics');
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-extensions-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const world = join(dir, 'world');
  await cp(exampleWorld, world, { recursive: true });
  const manifest = (extensions, scripts = ['world.js']) =>
    writeFile(join(world, 'build.json'), JSON.stringify({ scripts, extensions }));
  return { dir, world, output: join(dir, 'dist'), manifest };
}

test('ordinary worlds do not load or reserve politics assets', async t => {
  const { world, output, manifest } = await fixture(t);
  await buildAtlas(world, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /politics\.(js|css)|politics-paths\.js/);
  assert.equal((await readdir(output)).some(name => name.startsWith('politics')), false);
  await manifest([]);
  await writeFile(join(world, 'politics.js'), '// world-owned file');
  await buildAtlas(world, output);
  assert.equal(await readFile(join(output, 'politics.js'), 'utf8'), '// world-owned file');
  assert.equal(await readFile(join(output, 'index.html'), 'utf8'), html);
});

test('politics appends its brand, styles and ordered scripts only after world inputs', async t => {
  const { world, output, manifest } = await fixture(t);
  await manifest(['politics'], ['world.js', 'revision.js']);
  await writeFile(join(world, 'revision.js'), '// world revision');
  await writeFile(join(world, 'brand.html'), '<b>World brand</b>');
  await buildAtlas(world, output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  const brand = (await readFile(join(extension, 'politics.html'), 'utf8')).trim();
  assert.ok(html.includes('<b>World brand</b>') && html.indexOf(brand) > html.indexOf('<b>World brand</b>'));
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(links.slice(-2), ['theme.css', 'politics.css']);
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(scripts.slice(scripts.indexOf('world.js'), scripts.indexOf('relations.js')),
    ['world.js', 'revision.js', 'politics-paths.js', 'politics.js']);
  assert.ok(scripts.indexOf('app.js') > scripts.indexOf('politics.js'));
  for (const name of ['politics.css', 'politics-paths.js', 'politics.js']) {
    assert.deepEqual(await readFile(join(output, name)), await readFile(join(extension, name)));
  }
});

test('check runs extension scripts in the same VM after the last world script', async t => {
  const { dir, world, manifest } = await fixture(t);
  // Isolate loader behaviour from the real extension's dataset requirements.
  await cp(join(root, 'lib'), join(dir, 'lib'), { recursive: true });
  await mkdir(join(dir, 'src'));
  const bundle = join(dir, 'extensions', 'politics');
  await mkdir(bundle, { recursive: true });
  await manifest(['politics'], ['world.js', 'revision.js']);
  await writeFile(join(world, 'revision.js'), 'window.steps = ["world"];');
  await writeFile(join(bundle, 'politics.html'), '');
  await writeFile(join(bundle, 'politics.css'), '');
  await writeFile(join(bundle, 'politics-paths.js'), 'window.steps.push("paths");');
  await writeFile(join(bundle, 'politics.js'), 'if (window.steps.join() === "world,paths") throw Error("scripts visited");');
  const local = await import(pathToFileURL(join(dir, 'lib', 'author.mjs')));
  await assert.rejects(local.checkWorld(world), /politics\.js: scripts visited/);
});

test('check and build reject invalid extensions and file collisions before writing output', async t => {
  const { world, output, manifest } = await fixture(t);
  const reject = async error => {
    await assert.rejects(checkWorld(world), error);
    await assert.rejects(buildAtlas(world, output), error);
    await assert.rejects(readdir(output), { code: 'ENOENT' });
  };
  await manifest('politics');
  await reject(/extensions must be an array/);
  await manifest(['../politics']);
  await reject(/Unknown extension/);
  await manifest(['politics', 'politics']);
  await reject(/Duplicate extension: politics/);
  await manifest(['politics'], ['world.js', 'politics.js']);
  await reject(/conflicts with extension politics/);
  await manifest(['politics']);
  for (const name of ['politics.html', 'politics.css', 'politics-paths.js', 'politics.js', 'POLITICS.JS']) {
    await writeFile(join(world, name), '// conflict');
    await reject(/conflicts with extension politics/);
    await rm(join(world, name));
  }
});
