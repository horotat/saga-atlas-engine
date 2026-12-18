import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildAtlas, readWorldInputs } from '../lib/build.mjs';
import { checkWorld } from '../lib/author.mjs';

const cli = fileURLToPath(new URL('../bin/saga-atlas.mjs', import.meta.url));
async function start(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-house-'));
  t.after(() => rm(dir, {recursive:true,force:true}));
  const world = join(dir,'world'), output = join(dir,'site');
  execFileSync(process.execPath,[cli,'init','--politics',world]);
  const read = async name => JSON.parse(await readFile(join(world,name),'utf8'));
  const write = (name,data) => writeFile(join(world,name),JSON.stringify(data));
  return {world,output,read,write};
}

async function load(world) {
  const context = {};
  context.window = context;
  for (const file of (await readWorldInputs(world)).scripts) {
    runInNewContext(file.code ?? await readFile(file.path,'utf8'),context,{filename:file.name});
  }
  return {model:context.AtlasPolitics, atlas:context.AtlasWorld};
}

test('politics starter contains only JSON and gets every view from the engine', async t => {
  const {world,output} = await start(t);
  assert.deepEqual((await readdir(world)).sort(),['build.json','config.json','data.json','members.json']);
  assert.equal((await checkWorld(world)).records,19);
  await writeFile(join(world,'unlisted.js'),'throw Error("not for publication")');
  await buildAtlas(world,output);
  const names = await readdir(output);
  assert.ok(names.includes('politics.css') && names.includes('politics.js'));
  assert.ok(!names.includes('unlisted.js') && !names.some(n=>n.endsWith('.json')));
  const sources = await readFile(join(output,'sources.html'),'utf8');
  assert.match(sources,/id="ferry"/);
  const {model:v,atlas:w} = await load(world);
  const before = v.election(1), after = v.election(0);
  assert.equal(before.size,5);
  assert.equal(before.threshold,3);
  assert.equal(after.size,7);
  assert.equal(after.threshold,4);
  for (const e of v.elections) assert.equal(e.parties.flatMap(p=>p.points).length,e.size);
  assert.equal(v.government(4).pm,'Nera Venn');
  assert.equal(v.government(5).pm,'Ivo Kest');
  v.toggle('C'); v.toggle('B');
  assert.equal(v.total(after),4);
  assert.equal(v.math(after),'Exactly 4 seats');
  assert.equal(v.ballots[0].counts.map(c=>c.total).join(),'4,1,1,1');
  assert.equal(v.voters(v.ballots[0],'','A','No')[0].name,'Nera Venn');
  assert.equal(v.directory('tavi','C',true)[0].ballots[0].index,7);
  assert.equal(v.shared['Tavi Quill'].length,2);
  assert.equal(w.route(w.origin,w.destination)[0].to,'Tavi Quill');
  assert.equal(w.route(w.origin,w.destination,true,1).length,0);
  assert.equal(v.events('Tavi Quill','cabinet').length,2);
});

test('legislature can omit cabinets, governments, member directory and votes',async t=>{
  const {world,read,write} = await start(t);
  const manifest=await read('build.json'), data=await read('data.json');
  delete manifest.members;
  for(const key of ['governments','rosters','portfolios']) delete data[key];
  await write('build.json',manifest);
  await write('data.json',data);
  await checkWorld(world);
  const {model:v}=await load(world);
  assert.equal(v.hasMembers,false);
  assert.equal(v.ballots.length,0);
  assert.equal(v.government(3),undefined);
});

test('check rejects bad seats, ballot identities, source links and input paths',async t=>{
  const {world,read,write} = await start(t);
  for(const [name,mutate,error] of [
    ['data.json',d=>d.elections[0].seats.pop(),/seat count/],
    ['members.json',d=>d.ballots[7].rows.push(d.ballots[7].rows[0]),/repeated vote/],
    ['members.json',d=>d.ballots[7].rows[0][0]='unknown',/invalid or repeated/],
    ['data.json',d=>d.stops[0].sourceUrl='sources.html#missing',/Missing local source/],
    ['data.json',d=>d.stops[0].sourceUrl='javascript:alert()',/HTTP/],
    ['build.json',d=>d.config='../config.json',/local JSON/]
  ]){
    const original=await read(name), modified=structuredClone(original);
    mutate(modified);
    await write(name,modified);
    await assert.rejects(checkWorld(world),error);
    await write(name,original);
  }
});
