#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkWorld, initWorld } from '../lib/author.mjs';
import { buildAtlas, exampleWorld } from '../lib/build.mjs';

const args = process.argv.slice(2);
const politics = args[0] === 'init' && args[1] === '--politics';
const reader = args[0] === 'init' && args[1] === '--reader';
if (politics || reader) args.splice(1,1);
const usage = [
  'Usage: saga-atlas [world-directory] [output-directory]',
  '       saga-atlas init [--reader | --politics] <new-world-directory>',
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
  console.log('Use init --reader to start a JSON-only atlas with chapter, name, place and path indexes.');
  console.log('Use init --politics to start a JSON-only election and parliament atlas.');
  console.log('Prefix a world directory named init or check with ./ to build it.');
} else if (args.length > 2 || args.some(arg => arg.startsWith('-')) ||
    ((politics || reader) && !directory) || (authorCommand && !directory && !existsSync(join(action, 'build.json')))) {
  console.error(usage);
  process.exitCode = 1;
} else {
  try {
    if (action === 'init' && directory) {
      await initWorld(directory, { politics, reader });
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
