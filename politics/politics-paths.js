// Treat a pair as traversable in either direction. Retain the actual actor and
// direction for every individual record when displaying a step.
(() => {
  const w=window.AtlasWorld;
  const {nodes,stops,records,politics:config}=w;
  if (!Array.isArray(config?.partyIds) || !config.partyIds.length)
    throw Error('AtlasWorld.politics.partyIds must list party group IDs in seat order.');
  const institutions=new Set(config.institutionGroupIds??[]);
  const names=Object.keys(nodes).sort((a,b)=>a.localeCompare(b,config.locale||'en'));
  const entities=new Set(w.groups.filter(g=>config.partyIds.includes(g.id)).map(p=>p.name));
  const person=n=>!entities.has(n)&&!institutions.has(nodes[n]);
  for (const name of config.organizationNodes??[]) entities.add(name);
  const adjacency=new Map(names.map(n=>[n,new Map()]));
  const add=(a,b,entry)=>{
    const edges=adjacency.get(a);
    if(!edges.has(b))edges.set(b,[]);
    edges.get(b).push(entry);
  };
  for (const [a,b,,phrase,index] of records){
    const rule=window.AtlasRules.definitions.get(phrase);
    if (!rule || !adjacency.has(a) || !adjacency.has(b) || !stops[index-1])
      throw Error('Invalid political relationship at stop '+index+': '+phrase);
    const [source,target]=rule.direction==='reverse'?[b,a]:[a,b];
    const fact={index,a:source,b:target,mutual:rule.direction==='mutual',verb:rule.label,stop:stops[index-1]};
    add(a,b,fact);add(b,a,fact);
  }
  w.names=names;
  const defaults=config.pathDefaults??[names[0],names.at(-1)];
  if (defaults.length!==2 || defaults.some(n=>!Object.hasOwn(nodes,n)))
    throw Error('politics.pathDefaults needs two known node names.');
  [w.origin,w.destination]=defaults;
  w.viaPeople=true;
  w.pathPeriod=0;
  w.route=(a,b,personal=true,period=0)=>{
    if(!adjacency.has(a)||!adjacency.has(b)||a===b)return [];
    const queue=[a],via=new Map([[a,null]]);
    for(let i=0;i<queue.length&&!via.has(b);i++){
      const n=queue[i];
      for(const [next,facts] of adjacency.get(n)){
        if(via.has(next) || (personal && next!==b && !person(next)))continue;
        const eligible=period?facts.filter(r=>r.stop.era===period):facts;
        if(!eligible.length)continue;
        via.set(next,{from:n,to:next,facts:eligible});
        queue.push(next);
      }
    }
    const result=[];
    if(via.has(b))for(let n=b;n!==a;n=via.get(n).from) result.unshift(via.get(n));
    return result;
  };
})();
