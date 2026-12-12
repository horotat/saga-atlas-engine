// Receives reviewed author scripts over stdin. Keep Node APIs outside the world
// context, which only needs JavaScript built-ins and the browser global "window".
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

try {
  const scripts = JSON.parse(readFileSync(0, 'utf8'));
  const context = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate'
  });
  vm.runInContext('globalThis.window = globalThis', context);
  for (const { name, code } of scripts) {
    try {
      vm.runInContext(code, context, { filename: name, timeout: 2000 });
    } catch (error) {
      throw new Error(name + ': ' + error.message);
    }
  }
  // Only JSON data crosses into the validator. Optional rendering callbacks
  // such as portrait() stay in the context.
  const snapshot = vm.runInContext(`
    JSON.stringify({
      world: window.AtlasWorld,
      rules: window.AtlasRules && {
        categories: window.AtlasRules.categories,
        definitions: window.AtlasRules.definitions instanceof Map
          ? Array.from(window.AtlasRules.definitions) : null,
        weights: window.AtlasRules.weights
      }
    })
  `, context, { timeout: 2000 });
  process.stdout.write(snapshot);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
