import { readFile, readdir } from 'node:fs/promises';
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
  const { appearance } = await import('./appearance.mjs');
  const { fragments, theme } = appearance({title: world.title, ...settings});
  const code = 'window.AtlasWorld = ' + jsonExpression(world) + ';\n' +
    'window.AtlasRules = ' + jsonExpression(rules) + ';\n' +
    'window.AtlasRules.definitions = new Map(window.AtlasRules.definitions);\n';
  return {
    fragments,
    files: [{ name: 'theme.css', code: theme }, { name: script, code }],
    scripts: [script]
  };
}
