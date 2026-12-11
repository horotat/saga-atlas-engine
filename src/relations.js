(() => {
  'use strict';
  const {categories, definitions, weights = {}} = window.AtlasRules;

  function pair(focus,neighbor,records) {
    const groups=new Map();
    for (const record of records) {
      const [first,second,era,phrase]=record;
      if (!((first===focus && second===neighbor)||(second===focus && first===neighbor))) continue;
      const rule=definitions.get(phrase);
      if (!rule) throw new Error('Missing relationship definition: '+phrase);
      const mutual=rule.direction==='mutual';
      const [source,target]=mutual ? [first,second].sort() :
        rule.direction==='reverse' ? [second,first] : [first,second];
      const id=JSON.stringify([source,target,mutual]);
      let group=groups.get(id);
      if (!group) {
        group={id,source,target,mutual,records:[],details:[],weight:0};
        groups.set(id,group);
      }
      group.records.push(record);
      group.weight++;
      group.details.push({source,target,mutual,era:+era,label:rule.label,phrase,
        importance:weights[phrase] ?? 1, category:categories[rule.kind][0],color:categories[rule.kind][1]});
    }
    for (const group of groups.values()) {
      // Prefer the most relevant kind of evidence, preserving recency for equal weights.
      const main=group.details.reduce((best, detail) => detail.importance > best.importance ? detail : best);
      group.label=main.label;
      group.color=main.color;
      group.category=main.category;
    }
    return [...groups.values()];
  }
  window.AtlasRelations={pair, legend:Object.values(categories).map(([name,color])=>({name,color}))};
})();
