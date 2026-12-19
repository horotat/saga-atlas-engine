import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildAtlas, exampleWorld } from '../lib/build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
async function workdir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'saga-atlas-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('source checkout builds a custom world at the requested path', async t => {
  const dir = await workdir(t);
  const world = join(dir, 'world');
  const output = join(dir, 'public', 'atlas');
  await cp(exampleWorld, world, { recursive: true });
  await writeFile(join(world, 'brand.html'), '<strong>Custom guilds</strong>');
  execFileSync(process.execPath, [join(root, 'build.mjs'), world, output]);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  assert.match(html, /<strong>Custom guilds<\/strong>/);
  assert.match(html, /<script defer src="world\.js"><\/script>/);
  assert.doesNotMatch(html, /<!-- WORLD_/);
  assert.ok(html.includes('<footer class="engine-credit">'));
  assert.ok(html.includes('src="saga-atlas-engine.svg"'));
  assert.deepEqual(await readFile(join(output, 'saga-atlas-engine.svg')),
    await readFile(join(root, 'src', 'saga-atlas-engine.svg')));
  assert.match(html, /href="vendor\/saga-atlas-engine-LICENSE\.txt"/);
  assert.equal(await readFile(join(output, 'vendor', 'saga-atlas-engine-LICENSE.txt'), 'utf8'),
    await readFile(join(root, 'LICENSE'), 'utf8'));
});

test('missing world scripts are reported before producing output', async t => {
  const dir = await workdir(t);
  const world = join(dir, 'world');
  await cp(exampleWorld, world, { recursive: true });
  await writeFile(join(world, 'build.json'), JSON.stringify({ scripts: ['missing.js'] }));
  await assert.rejects(buildAtlas(world, join(dir, 'dist')), /Missing world file: missing\.js/);
});

test('installing the release tarball exposes the CLI and the bundled example', async t => {
  const dir = await workdir(t);
  const options = { encoding: 'utf8', env: { ...process.env, npm_config_cache: join(dir, 'cache') } };
  const stdout = execFileSync('npm', ['pack', '--json', '--pack-destination', dir], { ...options, cwd: root });
  const [{ filename }] = JSON.parse(stdout);
  execFileSync('npm', ['install', '--offline', '--no-audit', '--no-fund', '--ignore-scripts', join(dir, filename)],
    { ...options, cwd: dir });
  const cli = join(dir, 'node_modules', '.bin', 'saga-atlas');
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  assert.equal(execFileSync(cli, ['--version'], options).trim(), pkg.version);
  execFileSync(cli, [], { ...options, cwd: dir });
  assert.match(await readFile(join(dir, 'dist', 'index.html'), 'utf8'), /The Lantern Coast/);
  assert.match(await readFile(join(dir, 'dist', 'world.js'), 'utf8'), /Mira Vale/);
});
