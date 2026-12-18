import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const exampleWorld = join(root, 'example');

// Only bundled extensions can supply files outside the world directory.
const bundledExtensions = new Map([
  ['reader', { brand: 'reader.html', style: 'reader.css', scripts: ['reader-paths.js', 'reader-index.js', 'reader.js'] }],
  ['politics', { brand: 'politics.html', style: 'politics.css', scripts: ['politics-paths.js', 'politics.js'] }]
]);

async function worldFiles(world, manifest, enabled) {
  if (Object.hasOwn(manifest, 'data') && Object.hasOwn(manifest, 'scripts')) {
    throw new Error('build.json cannot combine data and scripts.');
  }
  if (Object.hasOwn(manifest, 'data') && !enabled.has('politics')) {
    const { readDataInputs } = await import('./data.mjs');
    return readDataInputs(world, manifest);
  }
  if (enabled.has('politics') && Object.hasOwn(manifest, 'config')) {
    const { readPoliticsInputs } = await import('./politics.mjs');
    const { fragments, assets, scripts } = await readPoliticsInputs(world, manifest);
    // Data-only worlds publish just the generated files, never the source directory.
    const names = new Set();
    const files = assets.map(({ name, code }) => {
      if (typeof name !== 'string' || !/^[\w-][\w.-]*$/.test(name) || typeof code !== 'string') {
        throw new Error('Invalid generated asset: ' + name);
      }
      if (names.has(name.toLowerCase())) throw new Error('Duplicate generated asset: ' + name);
      names.add(name.toLowerCase());
      return { name, code };
    });
    return { fragments, files, scripts };
  }

  const fragments = {};
  for (const name of ['head', 'brand', 'guide']) {
    fragments[name] = await readFile(join(world, name + '.html'), 'utf8');
  }
  const worldEntries = await readdir(world, { withFileTypes: true });
  const excluded = new Set(['head.html', 'brand.html', 'guide.html', 'build.json']);
  const files = worldEntries.filter(entry => !excluded.has(entry.name))
    .map(entry => ({ name: entry.name, path: join(world, entry.name), isFile: entry.isFile() }));
  return { fragments, files, scripts: manifest.scripts };
}

export async function readWorldInputs(world) {
  const manifest = JSON.parse(await readFile(join(world, 'build.json'), 'utf8'));
  const { extensions = [] } = manifest;
  if (!Array.isArray(extensions)) throw new Error('build.json extensions must be an array.');
  const enabled = new Set();
  for (const id of extensions) {
    if (!bundledExtensions.has(id)) throw new Error('Unknown extension: ' + JSON.stringify(id));
    if (enabled.has(id)) throw new Error('Duplicate extension: ' + id);
    enabled.add(id);
  }

  const { fragments, files, scripts } = await worldFiles(world, manifest, enabled);
  if (!Array.isArray(scripts) || !scripts.length ||
      scripts.some(name => typeof name !== 'string' || !/^[\w-]+\.js$/.test(name))) {
    throw new Error('build.json must list the world scripts in load order.');
  }
  const engineFiles = new Set((await readdir(join(root, 'src'))).map(name => name.toLowerCase()));
  const assets = new Map();
  for (const file of files) {
    if (engineFiles.has(file.name.toLowerCase())) throw new Error('World file conflicts with engine: ' + file.name);
    assets.set(file.name, file);
  }

  const reserved = new Set([...engineFiles, ...assets.keys(), ...scripts].map(name => name.toLowerCase()));
  const extensionScripts = [];
  const styles = [];
  for (const id of enabled) {
    const extension = bundledExtensions.get(id);
    const dir = join(root, 'extensions', id);
    for (const name of [extension.brand, extension.style, ...extension.scripts]) {
      if (reserved.has(name.toLowerCase())) throw new Error('Asset conflicts with extension ' + id + ': ' + name);
      reserved.add(name.toLowerCase());
    }
    fragments.brand += '\n' + await readFile(join(dir, extension.brand), 'utf8');
    styles.push('<link rel="stylesheet" href="' + extension.style + '">');
    const extraScripts = extension.scripts.map(name => ({ name, path: join(dir, name) }));
    files.push({ name: extension.style, path: join(dir, extension.style) }, ...extraScripts);
    extensionScripts.push(...extraScripts);
  }
  for (const name of ['theme.css', ...scripts]) {
    if (!assets.has(name) || assets.get(name).isFile === false) {
      throw new Error('Missing world file: ' + name);
    }
  }
  const scriptFiles = [...scripts.map(name => assets.get(name)), ...extensionScripts];
  fragments.scripts = [...styles, ...scriptFiles.map(({ name }) => '<script defer src="' + name + '"></script>')].join('\n  ');
  return { scripts: scriptFiles, assets: files, fragments };
}

export async function buildAtlas(worldArg, outputArg) {
  const world = resolve(worldArg);
  const output = resolve(outputArg);
  const { assets, fragments } = await readWorldInputs(world);
  let html = await readFile(join(root, 'src', 'index.html'), 'utf8');
  for (const [name, content] of Object.entries(fragments)) {
    html = html.replace('<!-- WORLD_' + name.toUpperCase() + ' -->', () => content.trim());
  }

  await mkdir(output, { recursive: true });
  await cp(join(root, 'src'), output, { recursive: true });
  for (const { name, path, code } of assets) {
    if (code !== undefined) await writeFile(join(output, name), code);
    else await cp(path, join(output, name), { recursive: true });
  }
  await cp(join(root, 'LICENSE'), join(output, 'vendor', 'saga-atlas-engine-LICENSE.txt'));
  await writeFile(join(output, 'index.html'), html);
}
