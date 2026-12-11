import { fileURLToPath } from 'node:url';
import { buildAtlas, exampleWorld } from './lib/build.mjs';

const [world = exampleWorld, output = fileURLToPath(new URL('./dist', import.meta.url))] = process.argv.slice(2);
await buildAtlas(world, output);
