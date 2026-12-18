import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { checkWorld } from '../lib/author.mjs';
import { buildAtlas } from '../lib/build.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-artwork-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const world = join(dir, 'world'), output = join(dir, 'site');
  await cp(new URL('../extensions/reader/example/', import.meta.url), world, {recursive:true});
  const write = (name, data) => writeFile(join(world,name), JSON.stringify(data));
  await write('build.json', {data:['world.json','index.json','art.json'], config:'config.json', extensions:['reader']});
  await mkdir(join(world, 'art', 'people'), {recursive:true});
  await writeFile(join(world, 'art', 'icon.png'), png);
  await writeFile(join(world, 'art', 'people', 'mira.webp'), webp);
  await writeFile(join(world, 'art', 'draft.png'), png);
  return {world, output, write};
}

test('JSON portraits and short labels preserve canonical names and publish just the referenced art', async t => {
  const {world, output, write} = await fixture(t);
  const webApp = {name:'Coast', display:'standalone', scope:'./', start_url:'./', id:'./',
    icons:[{src:'art/icon.png', type:'image/png', sizes:'1x1'}]};
  await write('config.json', {webApp, touchIcon:'art/icon.png'});
  await write('art.json', {
    displayNames: {'Mira Vale':'Mira'},
    portraits: {'Mira Vale':'art/people/mira.webp'},
    portraitsByEra: {'1':{'Mira Vale':'art/icon.png'}}
  });
  assert.equal((await checkWorld(world)).characters, 4);
  await buildAtlas(world, output);
  const html = await readFile(join(output,'index.html'),'utf8');
  assert.match(html, /rel="apple-touch-icon" href="art\/icon.png"/);
  assert.match(html, /rel="manifest" href="manifest.webmanifest"/);
  assert.deepEqual(JSON.parse(await readFile(join(output,'manifest.webmanifest'),'utf8')), webApp);
  assert.deepEqual((await readdir(join(output, 'art'))).sort(), ['icon.png','people']);
  assert.deepEqual(await readFile(join(output, 'art', 'people', 'mira.webp')), webp);
  const window = {};
  runInNewContext(await readFile(join(output, 'atlas-data.js'), 'utf8'), {window});
  const atlas = window.AtlasWorld;
  assert.equal(atlas.nodes['Mira Vale'], 'lighthouse');
  assert.equal(atlas.displayName('Mira Vale'), 'Mira');
  assert.equal(atlas.displayName('Tomas Reed'), 'Tomas Reed');
  assert.equal(atlas.displayName('constructor'), 'constructor');
  assert.equal(atlas.portrait('Mira Vale', 0), 'art/people/mira.webp');
  assert.equal(atlas.portrait('Mira Vale', 1), 'art/icon.png');
  assert.equal(atlas.portrait('Mira Vale', 2), 'art/people/mira.webp');
  assert.equal(atlas.portrait('Tomas Reed', 1), null);
});

test('both check and build reject invalid identities, redirects, file types and symlinks', async t => {
  const {world, output, write} = await fixture(t);
  await symlink('people', join(world,'art','linked'), 'dir');
  await symlink('icon.png', join(world,'art','link.png'));
  await writeFile(join(world,'art','fake.png'), 'not an image');
  for (const [data, config, error] of [
    [{displayNames:{Missing:'Short'}}, {}, /Invalid character/],
    [{portraitsByEra:{3:{}}}, {}, /Unknown portrait era/],
    [{portraits:{'Mira Vale':'art/../private.png'}}, {}, /local PNG/],
    [{portraits:{'Mira Vale':'art/linked/mira.webp'}}, {}, /symlinks/],
    [{}, {touchIcon:'art/link.png'}, /symlinks/],
    [{}, {touchIcon:'art/fake.png'}, /image header/],
    [{}, {webApp:{icons:[{src:'https://example.org/a.png'}]}}, /local PNG/],
    [{}, {webApp:{icons:[], start_url:'../'}}, /manifest/],
    [{}, {webApp:{icons:[], shortcuts:[]}}, /manifest/]
  ]) {
    await write('art.json', data);
    await write('config.json', config);
    await assert.rejects(checkWorld(world), error);
    await assert.rejects(buildAtlas(world, output), error);
  }
  await assert.rejects(readdir(output), {code:'ENOENT'});
});
