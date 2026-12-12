#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkWorld, initWorld } from '../lib/author.mjs';
import { buildAtlas, exampleWorld } from '../lib/build.mjs';

const args = process.argv.slice(2);
const usage = [
  'Usage: saga-atlas [world-directory] [output-directory]',
  '       saga-atlas init <new-world-directory>',
  '       saga-atlas check <world-directory>'
].join('\n');
const [action, directory] = args;
const authorCommand = action === 'init' || action === 'check';
if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
} else if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(usage);
  console.log('Build a static atlas. Defaults to the Lantern Coast example and ./dist.');
  console.log('Use init to copy an editable example into a new folder. Use check to validate a world you authored or reviewed.');
  console.log('Prefix a world directory named init or check with ./ to build it.');
} else if (args.length > 2 || args.some(arg => arg.startsWith('-')) ||
    (authorCommand && !directory && !existsSync(join(action, 'build.json')))) {
  console.error(usage);
  process.exitCode = 1;
} else {
  try {
    if (action === 'init' && directory) {
      await initWorld(directory);
      console.log('Created editable world in ' + directory);
    } else if (action === 'check' && directory) {
      const { characters, groups, moments, records } = await checkWorld(directory);
      console.log('World valid: ' + characters + ' characters, ' + groups + ' groups, ' +
        moments + ' story moments, ' + records + ' relationship records.');
    } else {
      const [world = exampleWorld, output = 'dist'] = args;
      await buildAtlas(world, output);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
