import { lstat, open, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const script = 'atlas-data.js';

async function readObject(directory, name) {
  const source = await readFile(join(directory, name), 'utf8');
  let value;
  try {
    value = JSON.parse(source, (_, item) => {
      if (typeof item === 'number' && !Number.isFinite(item)) throw new Error('Number outside supported range');
      return item;
    });
  } catch (error) {
    throw new Error(name + ': ' + error.message, { cause: error });
  }
  if (!object(value)) throw new Error(name + ' must contain a JSON object.');
  return value;
}

function verifyRules(rules) {
  if (!object(rules) || !object(rules.categories) || !Array.isArray(rules.definitions)) {
    throw new Error('World data must include rules with categories and a definitions array.');
  }
  const phrases = new Set();
  for (const [i, pair] of rules.definitions.entries()) {
    if (!Array.isArray(pair) || pair.length !== 2 ||
        typeof pair[0] !== 'string' || !pair[0].trim() || !object(pair[1])) {
      throw new Error('rules.definitions[' + i + '] must be a [phrase, definition] pair.');
    }
    if (phrases.has(pair[0])) throw new Error('Duplicate relationship definition: ' + pair[0]);
    phrases.add(pair[0]);
  }
}

// JSON.parse preserves literal "__proto__" fields even in nested name maps.
// A JavaScript object literal would instead change the object's prototype.
function jsonExpression(value) {
  const literal = JSON.stringify(JSON.stringify(value))
    .replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  return 'JSON.parse(' + literal + ')';
}

// JSON worlds publish individual referenced images, never a whole asset tree.
async function imageFile(directory, name) {
  if (typeof name !== 'string' || !/^art\/(?:[\w-]+\/)*[\w-]+\.(?:png|webp)$/.test(name)) {
    throw new Error('Expected a local PNG or WebP under art/: ' + JSON.stringify(name));
  }
  const parts = name.split('/');
  let path = directory;
  for (const [i, part] of parts.entries()) {
    path = join(path, part);
    const info = await lstat(path);
    if (i === parts.length - 1 ? !info.isFile() : !info.isDirectory()) {
      throw new Error('Expected a regular image without symlinks: ' + name);
    }
  }
  const file = await open(path);
  try {
    const header = Buffer.alloc(16);
    const { bytesRead } = await file.read(header);
    const valid = name.endsWith('.png')
      ? header.toString('hex') === '89504e470d0a1a0a0000000d49484452'
      : header.toString('latin1', 0, 4) === 'RIFF' && /^WEBPVP8[ LX]$/.test(header.toString('latin1', 8));
    if (bytesRead !== header.length || !valid) throw new Error('Unexpected image header: ' + name);
  } finally {
    await file.close();
  }
  return { name, path, isFile: true };
}

async function artwork(directory, world, settings) {
  const { portraits = {}, portraitsByEra = {}, displayNames = {} } = world;
  const { webApp, touchIcon } = settings;
  const names = new Set(), files = [];
  function people(map, key) {
    if (!object(map)) throw new Error(key + ' must map character names to strings.');
    for (const [name, value] of Object.entries(map)) {
      if (!Object.hasOwn(world.nodes ?? {}, name) || typeof value !== 'string' || !value.trim()) {
        throw new Error('Invalid character or value in ' + key + ': ' + name);
      }
      if (key !== 'displayNames') names.add(value);
    }
  }
  people(displayNames, 'displayNames');
  people(portraits, 'portraits');
  if (!object(portraitsByEra)) throw new Error('portraitsByEra must map eras to portraits.');
  for (const [era, map] of Object.entries(portraitsByEra)) {
    if (!/^(0|[1-9]\d*)$/.test(era) || !world.chapters?.[era]) throw new Error('Unknown portrait era: ' + era);
    people(map, 'portraitsByEra.' + era);
  }
  if (touchIcon !== undefined) names.add(touchIcon);
  if (webApp !== undefined) {
    // Keep launch and scope within the current atlas, including subpath deployments.
    const fields = ['id','name','short_name','description','start_url','scope','display',
      'display_override','background_color','theme_color','icons'];
    if (!object(webApp) || Object.keys(webApp).some(key => !fields.includes(key)) ||
        ['id','scope','start_url'].some(key => Object.hasOwn(webApp, key) && webApp[key] !== './') ||
        !Array.isArray(webApp.icons)) throw new Error('Invalid webApp manifest or scope.');
    for (const icon of webApp.icons) {
      if (!object(icon) || Object.keys(icon).some(key => !['src','sizes','type','purpose'].includes(key))) {
        throw new Error('Invalid webApp icon.');
      }
      names.add(icon.src);
    }
    files.push({ name: 'manifest.webmanifest', code: JSON.stringify(webApp, null, 2) + '\n' });
  }
  for (const name of names) files.push(await imageFile(directory, name));
  return files;
}

export async function readDataInputs(directory, { data, config }) {
  if (!Array.isArray(data) || !data.length) throw new Error('build.json data must be a nonempty array.');
  const entries = await readdir(directory, { withFileTypes: true });
  const seen = new Set();
  const inputs = config === undefined ? data : [...data, config];
  for (const name of inputs) {
    if (typeof name !== 'string' || !/^[\w-]+\.json$/.test(name) || name.toLowerCase() === 'build.json') {
      throw new Error('Invalid data filename in build.json: ' + JSON.stringify(name));
    }
    if (seen.has(name.toLowerCase())) throw new Error('Duplicate data file: ' + name);
    seen.add(name.toLowerCase());
    if (!entries.some(entry => entry.name === name && entry.isFile())) {
      throw new Error('Missing world data file: ' + name);
    }
  }
  if (entries.some(entry => entry.name.toLowerCase() === script)) {
    throw new Error('Asset conflicts with generated script: ' + script);
  }

  const world = Object.create(null);
  for (const name of data) {
    const properties = await readObject(directory, name);
    for (const [key, value] of Object.entries(properties)) {
      if (Object.hasOwn(world, key)) throw new Error('Duplicate data key "' + key + '" in ' + name);
      world[key] = value;
    }
  }
  const rules = world.rules;
  delete world.rules;
  verifyRules(rules);

  const settings = config === undefined ? { title: world.title } : await readObject(directory, config);
  const assets = await artwork(directory, world, settings);
  const { appearance } = await import('./appearance.mjs');
  const { fragments, theme } = appearance({title: world.title, ...settings});
  let code = 'window.AtlasWorld = ' + jsonExpression(world) + ';\n' +
    'window.AtlasRules = ' + jsonExpression(rules) + ';\n' +
    'window.AtlasRules.definitions = new Map(window.AtlasRules.definitions);\n';
  if (world.displayNames || world.portraits || world.portraitsByEra) {
    code += `(() => {
  const world = window.AtlasWorld;
  const get = (map, key) => map && Object.hasOwn(map, key) ? map[key] : null;
  world.displayName = name => get(world.displayNames, name) ?? name;
  world.portrait = (name, era) => get(get(world.portraitsByEra, era), name) ?? get(world.portraits, name);
})();\n`;
  }
  return {
    fragments,
    files: [{ name: 'theme.css', code: theme }, { name: script, code }, ...assets],
    scripts: [script]
  };
}
