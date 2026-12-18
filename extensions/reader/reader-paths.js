(() => {
  'use strict';

  // Follow relationships in either direction, but always show the evidence
  // with the subject and object of the authored predicate.
  function createIndex(world, rules) {
    const neighbors = new Map(Object.keys(world.nodes).map(name => [name, new Map()]));
    for (const [a, b, , phrase, beat, context] of world.records) {
      const rule = rules.definitions.get(phrase);
      if (!rule) throw new Error('Missing relationship definition: ' + phrase);
      if (!neighbors.has(a) || !neighbors.has(b)) {
        throw new Error('Unknown character: ' + (neighbors.has(a) ? b : a));
      }
      let pair = neighbors.get(a).get(b);
      if (!pair) {
        pair = {count: 0};
        neighbors.get(a).set(b, pair);
        neighbors.get(b).set(a, pair);
      }
      pair.count++;
      // Prefer the first specific scene. Keep a period record as a fallback.
      if (!pair.evidence || (pair.context && !context)) {
        const [first, last] = rule.direction === 'reverse' ? [b, a] : [a, b];
        pair.evidence = {first, last, label: rule.label, both: rule.direction === 'mutual', beat};
        pair.context = context;
      }
    }

    return function trace(start, end) {
      if (!neighbors.has(start) || !neighbors.has(end)) return null;
      if (start === end) return [];
      // Breadth-first traversal gives a minimum number of hops. Ties follow
      // record insertion order. Reconstruct only the path that was requested.
      const queue = [start];
      const parent = new Map([[start, null]]);
      for (let i = 0; i < queue.length; i++) {
        const name = queue[i];
        for (const next of neighbors.get(name).keys()) {
          if (parent.has(next)) continue;
          parent.set(next, name);
          if (next === end) {
            const path = [];
            for (let to = end; to !== start; to = parent.get(to)) {
              const from = parent.get(to);
              const pair = neighbors.get(from).get(to);
              path.push({name: from, next: to, ...pair.evidence, count: pair.count});
            }
            return path.reverse();
          }
          queue.push(next);
        }
      }
      return null;
    };
  }

  window.AtlasReaderPaths = {createIndex};
})();
