import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const hasArchiveTools = ['zip', 'unzip'].every(command => spawnSync(command, ['-v']).status === 0);

test('homepage builds publish the standalone skill and commands for the available release', {
  skip: !hasArchiveTools && 'Homepage packaging uses zip and unzip'
}, async t => {
  const output = await mkdtemp(join(tmpdir(), 'saga-homepage-'));
  t.after(() => rm(output, {recursive: true, force: true}));
  const build = release => execFileSync(process.execPath, [join(root, 'scripts/build-homepage.mjs'), output], {
    env: {...process.env, LATEST_RELEASE: release}
  });
  build('v1.2.3');
  const html = await readFile(join(output, 'index.html'), 'utf8');
  assert.ok(html.includes('releases/download/v1.2.3/saga-atlas-engine-1.2.3.tgz'));
  assert.ok(html.includes('https://atlas.app.ali.mk/skills/build-saga-atlas/SKILL.md'));
  assert.ok(html.includes('id="extensions"'));
  assert.ok(html.includes('rel="icon" type="image/svg+xml" href="saga-atlas-engine.svg"'));
  assert.ok(html.includes('<img src="saga-atlas-engine.svg"'));
  assert.deepEqual(await readFile(join(output, 'saga-atlas-engine.svg')),
    await readFile(join(root, 'src', 'saga-atlas-engine.svg')));
  for (const id of ['reader', 'politics']) {
    assert.ok(html.includes('href="' + id + '/"'));
    const demo = await readFile(join(output, id, 'index.html'), 'utf8');
    assert.ok(demo.includes('src="' + id + '.js"'));
    assert.ok(demo.includes('href="' + id + '.css"'));
    assert.doesNotMatch(demo, /<!-- WORLD_/);
  }
  const skill = 'build-saga-atlas';
  const archive = join(output, skill + '.zip');
  for (const name of ['SKILL.md', 'references/world-authoring.md', 'LICENSE']) {
    const expected = await readFile(name === 'LICENSE' ? join(root, name) : join(root, 'skills', skill, name));
    assert.deepEqual(await readFile(join(output, 'skills', skill, name)), expected);
    assert.deepEqual(execFileSync('unzip', ['-p', archive, skill + '/' + name]), expected);
  }
  build('');
  const fallback = await readFile(join(output, 'index.html'), 'utf8');
  assert.ok(fallback.includes('https://github.com/horotat/saga-atlas-engine.git'));
  assert.doesNotMatch(fallback, /--branch|releases\/download\//);
});
