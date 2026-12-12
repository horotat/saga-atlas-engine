(() => {
  'use strict';
  function createDefaults() {
    return {categories: [], group: null, direction: 'all', geography: 'all', isolate: null};
  }

  // The graph, inspector, and event stream all refer to the same edge instances.
  // Compute time-dependent fields from the retained evidence even after filtering.
  function indexEdges(groups, people, beat) {
    const edges = [], events = [], byId = new Map();
    const incident = new Map(Object.keys(people).map(name => [name, []]));
    for (const group of groups) {
      const edge = {...group, weight: group.records.length, layoutWeight: 0,
        activity: 0, fresh: false, freshScene: false};
      group.records.forEach((record, i) => {
        const age = Math.max(0, beat - record[4]);
        const relevance = beat === 0 ? 1 : .16 + .84 * Math.exp(-age / 2.8);
        edge.activity = Math.max(edge.activity, relevance);
        edge.layoutWeight += relevance * (group.details[i].importance ?? 1);
        if (beat > 0 && record[4] === beat) {
          edge.fresh = true;
          if (!record[5]) edge.freshScene = true;
          events.push({record, edge, context: record[5], ...edge.details[i]});
        }
      });
      edges.push(edge);
      byId.set(edge.id, edge);
      incident.get(edge.source).push(edge);
      incident.get(edge.target).push(edge);
    }
    return {edges, events, byId, incident};
  }

  function project(frame, filters, people, beat) {
    const {categories, group: selectedGroup, geography, direction, isolate} = filters;
    if (!categories.length && selectedGroup == null && geography === 'all' &&
        direction === 'all' && !isolate) return {...frame, nodeIds: null};

    const categorySet = new Set(categories);
    const groups = [];
    const nodeIds = new Set();
    if (isolate?.kind === 'person' && Object.hasOwn(people, isolate.id)) nodeIds.add(isolate.id);

    for (const edge of frame.edges) {
      const {source, target} = edge;
      const a = people[source], b = people[target];
      if (selectedGroup != null && a !== selectedGroup && b !== selectedGroup) continue;
      if (direction === 'one' && edge.mutual || direction === 'mutual' && !edge.mutual) continue;
      const unknownGroup = window.AtlasWorld?.unknownGroup;
      if (geography !== 'all' && (a === unknownGroup || b === unknownGroup || (geography === 'within') !== (a === b))) continue;
      if (isolate?.kind === 'person' && source !== isolate.id && target !== isolate.id) continue;
      if (isolate?.kind === 'group' && (a !== isolate.id || b !== isolate.id)) continue;
      if (isolate?.kind === 'pair' && edge.id !== isolate.id &&
          JSON.stringify([source, target].sort()) !== isolate.id) continue;

      let group = edge;
      if (categorySet.size) {
        const retained = edge.records.filter((row, i) => categorySet.has(edge.details[i].category));
        if (!retained.length) continue;
        if (retained.length !== edge.records.length) {
          // Reclassify from the surviving records in their original narrative order.
          // Input rows all belong to one direction, so the pair produces one group.
          [group] = window.AtlasRelations.pair(source, target, retained);
        }
      }
      groups.push(group);
      nodeIds.add(source);
      nodeIds.add(target);
    }
    return {...indexEdges(groups, people, beat), nodeIds};
  }

  window.AtlasFilters = Object.freeze({createDefaults, indexEdges, project});
})();
