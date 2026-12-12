import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const exampleWorld = join(root, 'example');

export async function readWorldInputs(world) {
  const { scripts } = JSON.parse(await readFile(join(world, 'build.json'), 'utf8'));
  if (!Array.isArray(scripts) || !scripts.length ||
      scripts.some(name => typeof name !== 'string' || !/^[\w-]+\.js$/.test(name))) {
    throw new Error('build.json must list the world scripts in load order.');
  }

  const fragments = {};
  for (const name of ['head', 'brand', 'guide']) {
    fragments[name] = await readFile(join(world, name + '.html'), 'utf8');
  }
  fragments.scripts = scripts.map(name => '<script defer src="' + name + '"></script>').join('\n  ');
  const worldEntries = await readdir(world, { withFileTypes: true });
  const excluded = new Set(['head.html', 'brand.html', 'guide.html', 'build.json']);
  const assets = worldEntries.filter(entry => !excluded.has(entry.name));
  const engineFiles = new Set(await readdir(join(root, 'src')));
  for (const entry of assets) {
    if (engineFiles.has(entry.name)) throw new Error('World file conflicts with engine: ' + entry.name);
  }
  for (const name of ['theme.css', ...scripts]) {
    if (!assets.some(entry => entry.isFile() && entry.name === name)) {
      throw new Error('Missing world file: ' + name);
    }
  }
  return { scripts, assets, fragments };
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
  for (const entry of assets) {
    await cp(join(world, entry.name), join(output, entry.name), { recursive: true });
  }
  await cp(join(root, 'LICENSE'), join(output, 'vendor', 'saga-atlas-engine-LICENSE.txt'));
  await writeFile(join(output, 'index.html'), html);
}
