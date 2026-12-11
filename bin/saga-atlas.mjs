#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { buildAtlas, exampleWorld } from '../lib/build.mjs';

const args = process.argv.slice(2);
const usage = 'Usage: saga-atlas [world-directory] [output-directory]';
if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
} else if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(usage);
  console.log('Build a static atlas. Defaults to the Lantern Coast example and ./dist.');
} else if (args.length > 2 || args.some(arg => arg.startsWith('-'))) {
  console.error(usage);
  process.exitCode = 1;
} else {
  const [world = exampleWorld, output = 'dist'] = args;
  try {
    await buildAtlas(world, output);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
