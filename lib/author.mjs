import { spawnSync } from 'node:child_process';
import { cp, lstat, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exampleWorld, readWorldInputs } from './build.mjs';

export async function initWorld(directory, { politics = false, reader = false } = {}) {
  if (politics && reader) throw new Error('Choose a single starter world.');
  const target = resolve(directory);
  try {
    await lstat(target);
    throw new Error('Choose a new world directory. Already exists: ' + target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await mkdir(dirname(target), { recursive: true });
  const stage = await mkdtemp(join(dirname(target), '.saga-atlas-'));
  try {
    const starter = politics ? 'politics' : reader ? 'reader' : null;
    const source = starter ? fileURLToPath(new URL('../extensions/' + starter + '/example/', import.meta.url)) : exampleWorld;
    await cp(source, stage, { recursive: true });
    await rename(stage, target);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

function requireField(condition, message) {
  if (!condition) throw new Error(message);
}
const text = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = id => text(id) || Number.isFinite(id);

function validateWorld({ world, rules }) {
  requireField(object(world), 'Define window.AtlasWorld in a script listed in build.json.');
  requireField(object(rules), 'Define window.AtlasRules in a script listed in build.json.');
  for (const key of ['title', 'setting', 'groupLabel', 'groupPlural', 'allLabel']) {
    requireField(text(world[key]), 'AtlasWorld.' + key + ' needs a display label.');
  }
  for (const key of ['groups', 'chapters', 'stops', 'records']) {
    requireField(Array.isArray(world[key]), 'AtlasWorld.' + key + ' must be an array.');
  }
  const { groups, chapters, nodes, stops, records } = world;
  const ids = new Set();
  for (const [index, group] of groups.entries()) {
    requireField(validId(group?.id) && text(group?.name), 'groups[' + index + '] needs an id and name.');
    requireField(!ids.has(group.id), 'Duplicate group id: ' + group.id);
    ids.add(group.id);
  }
  requireField(object(nodes), 'AtlasWorld.nodes must map character names to group ids.');
  for (const [name, id] of Object.entries(nodes)) {
    requireField(text(name) && ids.has(id), 'Unknown group for character "' + name + '": ' + id);
  }
  if (world.aliases != null) {
    requireField(object(world.aliases), 'AtlasWorld.aliases must map character names to lists of alternate names.');
    for (const [name, terms] of Object.entries(world.aliases)) {
      requireField(Object.hasOwn(nodes, name) && Array.isArray(terms) && terms.every(text),
        'Expected a known character and a list of alternate names in aliases for "' + name + '".');
    }
  }
  const parents = world.groupParents ?? [];
  requireField(Array.isArray(parents), 'AtlasWorld.groupParents must be an array.');
  const assigned = new Set();
  for (const [index, parent] of parents.entries()) {
    requireField(text(parent?.name) && Array.isArray(parent?.groups), 'groupParents[' + index + '] needs a name and a list of groups.');
    for (const id of parent.groups) {
      requireField(ids.has(id), 'Unknown group in parent "' + parent.name + '": ' + id);
      requireField(!assigned.has(id), 'Group assigned more than once in groupParents: ' + id);
      assigned.add(id);
    }
  }

  requireField(chapters.length > 0, 'chapters[0] must describe the overview.');
  for (const [index, chapter] of chapters.entries()) {
    requireField(text(chapter?.short), 'chapters[' + index + '] needs a short label.');
  }
  for (const [index, stop] of stops.entries()) {
    const where = 'Story moment ' + (index + 1);
    requireField(text(stop?.title), where + ' needs a title.');
    requireField(Number.isInteger(stop.era) && stop.era >= 1 && stop.era < chapters.length,
      where + ' must refer to an existing numbered era.');
  }
  requireField(object(rules.categories), 'AtlasRules.categories must map category keys to [name, color].');
  for (const [key, category] of Object.entries(rules.categories)) {
    requireField(Array.isArray(category) && text(category[0]) && text(category[1]), 'Category "' + key + '" needs [name, color].');
  }
  requireField(Array.isArray(rules.definitions), 'AtlasRules.definitions must be a Map of phrase definitions.');
  const definitions = new Map(rules.definitions);
  for (const [phrase, rule] of definitions) {
    requireField(text(phrase) && text(rule?.label), 'Relationship phrase "' + phrase + '" needs a label.');
    requireField(Object.hasOwn(rules.categories, rule.kind), 'Unknown category for "' + phrase + '": ' + rule.kind);
    requireField(['forward', 'reverse', 'mutual'].includes(rule.direction), 'Invalid direction for "' + phrase + '": ' + rule.direction);
  }
  if (rules.weights != null) {
    requireField(object(rules.weights), 'AtlasRules.weights must map phrases to numbers.');
    for (const [phrase, weight] of Object.entries(rules.weights)) {
      requireField(definitions.has(phrase) && Number.isFinite(weight) && weight >= 0,
        'Expected a defined phrase and a nonnegative weight for "' + phrase + '".');
    }
  }
  for (const [index, row] of records.entries()) {
    const where = 'records[' + index + ']';
    requireField(Array.isArray(row) && row.length >= 5, where + ' needs two characters, era, phrase and moment.');
    const [first, second, era, phrase, moment, context] = row;
    for (const name of [first, second]) {
      requireField(text(name) && Object.hasOwn(nodes, name), where + ' references unknown character "' + name + '".');
    }
    requireField(first !== second, where + ' must connect two different characters.');
    requireField(definitions.has(phrase), where + ' has no relationship definition for "' + phrase + '".');
    requireField(Number.isInteger(moment) && moment >= 1 && moment <= stops.length,
      where + ' references unknown story moment ' + moment + '.');
    requireField((text(era) || Number.isInteger(era)) && Number(era) === stops[moment - 1].era,
      where + ' era ' + era + ' disagrees with story moment ' + moment + '.');
    requireField(context === undefined || typeof context === 'boolean', where + ' context flag must be true or false.');
  }
  return { characters: Object.keys(nodes).length, groups: groups.length, moments: stops.length, records: records.length };
}

export async function checkWorld(directory) {
  const world = resolve(directory);
  const { scripts } = await readWorldInputs(world);
  const sources = await Promise.all(scripts.map(async ({ name, path, code }) => ({
    name, code: code ?? await readFile(path, 'utf8')
  })));
  const worker = fileURLToPath(new URL('./inspect-world.cjs', import.meta.url));
  // Earlier Node 22 releases use the experimental spelling.
  const permissionFlag = process.allowedNodeEnvironmentFlags.has('--permission') ? '--permission' : '--experimental-permission';
  const run = spawnSync(process.execPath, [permissionFlag, '--allow-fs-read=' + worker, '--max-old-space-size=128', worker], {
    env: {}, input: JSON.stringify(sources), encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(run.stderr.trim() || 'World inspection did not finish.');
  return validateWorld(JSON.parse(run.stdout));
}
