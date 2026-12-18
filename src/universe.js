/* Hierarchical weighted-spring map. The camera and the time-varying layout have independent transitions. */
(() => {
  const TAU = Math.PI * 2;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const mix = (a,b,t) => a+(b-a)*t;
  const smooth = t => t*t*(3-2*t);
  const world = window.AtlasWorld;
  const groupDetails = new Map((world?.groups ?? []).map(group => [group.id, group]));
  const displayName = world?.displayName ?? (name => name);
  const colorOf = id => groupDetails.get(id)?.color ?? '#a5b4fc';
  const sans = world?.canvasFont ?? 'system-ui';
  const display = world?.canvasDisplayFont ?? 'Georgia, serif';
  const palette = world?.palette ?? {};
  const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
  const source=e=>typeof e.source==='object'?e.source.id:e.source;
  const target=e=>typeof e.target==='object'?e.target.id:e.target;
  const pairId = e => JSON.stringify([source(e), target(e)].sort());

  // The graph receives only the evidence retained by the current story stop and filters.
  function bundleEdges(edges) {
    const pairs = new Map();
    for (const edge of edges) {
      const id = pairId(edge);
      let pair = pairs.get(id);
      if (!pair) {
        pair = {id, source:source(edge), target:target(edge), members:[], weight:0,
          activity:0, mutual:false, freshScene:false, color:edge.color, label:edge.label};
        pairs.set(id, pair);
      }
      pair.members.push(edge);
      pair.weight += edge.weight ?? 1;
      pair.activity = Math.max(pair.activity, edge.activity ?? 1);
      pair.mutual ||= edge.mutual || source(edge) !== pair.source;
      pair.freshScene ||= edge.freshScene;
      if (edge.color !== pair.color || edge.details?.some(d => d.color !== pair.color)) pair.color = null;
      if (pair.weight > 1) pair.label = pair.weight + ' records';
    }
    return pairs;
  }

  // One predicate in one direction gets one lane, with its repeated evidence attached.
  // Detail geometry is needed only for the pair currently being inspected.
  function relationshipRows(pair) {
    const rows = new Map();
    for (const member of pair.members) {
      const details = member.details?.length ? member.details : [member];
      details.forEach((detail, i) => {
        const id = JSON.stringify([source(member), target(member), !!member.mutual, detail.label ?? member.id, detail.category]);
        let row = rows.get(id);
        if (!row) {
          row = {id, pairId:pair.id, source:source(member), target:target(member), mutual:member.mutual,
            label:detail.label, category:detail.category, color:detail.color, records:[], weight:0, activity:member.activity};
          rows.set(id, row);
        }
        if (member.records?.[i]) row.records.push(member.records[i]);
        row.weight++;
      });
    }
    return [...rows.values()].sort((a,b) => a.id.localeCompare(b.id));
  }
  const ease=t=>1-(1-t)**3;
  const at=(p,q,u,t)=>({x:(1-t)**2*p.x+2*(1-t)*t*q.x+t*t*u.x,y:(1-t)**2*p.y+2*(1-t)*t*q.y+t*t*u.y});
  function distSegment(x,y,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(x-a.x-t*dx,y-a.y-t*dy);}
  function arrow(ctx,p,theta,size){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-size*Math.cos(theta-.45),p.y-size*Math.sin(theta-.45));ctx.lineTo(p.x-size*Math.cos(theta+.45),p.y-size*Math.sin(theta+.45));ctx.closePath();ctx.fill();}
  const weightOf = e => Math.max(0,Number(e.layoutWeight??e.weight)||0);
  function connections(edges, key) {
    const groups = new Map();
    for(const edge of edges) {
      let a=key(source(edge)), b=key(target(edge));
      if(a==null || b==null || a===b || !weightOf(edge)) continue;
      if(a>b)[a,b]=[b,a];
      let row=groups.get(a);
      if(!row){row=new Map();groups.set(a,row);}
      row.set(b,(row.get(b)||0)+weightOf(edge));
    }
    const result=[];
    for(const [a,row] of groups)for(const [b,w] of row)result.push({a,b,w});
    return result;
  }
  function separateCircles(points,gap) {
    for(let i=0;i<points.length;i++){
      const a=points[i];
      for(let j=i+1;j<points.length;j++){
        const b=points[j],min=a.r+b.r+gap;
        let dx=b.x-a.x,dy=b.y-a.y;
        if(dx>=min||dx<=-min||dy>=min||dy<=-min)continue;
        if(!dx&&!dy){dx=.01;dy=.01;}
        const d=Math.sqrt(dx*dx+dy*dy);
        if(d>=min)continue;
        const shift=(min-d)*.5/d;
        a.x-=dx*shift;a.y-=dy*shift;b.x+=dx*shift;b.y+=dy*shift;
      }
    }
  }
  function repelGroups(zones,inflation=1) {
    for(let i=0;i<zones.length;i++)for(let j=i+1;j<zones.length;j++){
      const a=zones[i],b=zones[j];
      let dx=b.x-a.x,dy=b.y-a.y;
      if(!dx&&!dy)dx=.01;
      const clearance=Math.hypot(dx/((1.065*(a.rx+b.rx)+8)*inflation),dy/((1.065*(a.ry+b.ry)+18)*inflation));
      if(clearance>=1)continue;
      const shift=(1/clearance-1)*.5;
      a.x-=dx*shift;a.y-=dy*shift;b.x+=dx*shift;b.y+=dy*shift;
    }
  }
  // The geometric mean of weight per member on either side keeps a large cast
  // from dominating a smaller, more densely connected pair of groups.
  function groupAffinities(edges, zones, memberGroup) {
    return connections(edges, id => memberGroup.get(id)).map(link => {
      const a = zones.get(link.a), b = zones.get(link.b);
      return { a, b, w: link.w / Math.sqrt(a.nodes.length * b.nodes.length) };
    });
  }

  function settleGroups(zones, affinities, fullSeries) {
    // Rescale to the membership of a typical territory before compressing the
    // spring constants. This keeps forces comparable between rich and sparse casts.
    const meanSize=zones.reduce((sum,g) => sum + g.nodes.length, 0) / (zones.length || 1);
    const springs=(ties, share) => ties.map(({a,b,w}) => ({a,b,w:share*Math.log1p(meanSize*w)}));
    // Keep the geography recognizable while scrubbing. A beat modifies a
    // quarter of the group pull; its character ties still respond in full.
    const links=fullSeries?.length ? [...springs(affinities,.25), ...springs(fullSeries,.75)] : springs(affinities,1);
    for (const g of zones) {
      g.ax=g.x; g.ay=g.y;
      g.y+=Math.sin((typeof g.d === 'number' ? g.d : hash(g.d)%97)*2.39+1)*g.ry*.25;
    }
    for(let pass=0;pass<33;pass++){
      for(const g of zones){g.fx=(g.ax-g.x)*.11;g.fy=(g.ay-g.y)*.11;g.mass=1;}
      for(const {a,b,w} of links){
        const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.01;
        const clearance=(a.r+b.r)*.90;
        const force=Math.max(0,1-clearance/d)*.085*w;
        a.fx+=dx*force;a.fy+=dy*force;b.fx-=dx*force;b.fy-=dy*force;
        a.mass+=w*.18;b.mass+=w*.18;
      }
      for(const g of zones){g.x+=g.fx/g.mass;g.y+=g.fy/g.mass;}
      repelGroups(zones,.55+.45*Math.min(1,pass/24));
    }
    for(let pass=0;pass<14;pass++)repelGroups(zones);
  }

  function crossSide(a, b, c) {
    return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
  }

  // Evaluate real packings, including unequal territories. Swaps stay inside
  // the supplied family or authored row. Only the ordering is cached; a new
  // time slice gets its own coordinates and current relationship forces.
  function orderGroups(buckets, pack, links, aspect, cache, key, settle) {
    const seed = buckets.map(items => items.slice());
    const swap = (bucket, i, j) => { [bucket[i], bucket[j]] = [bucket[j], bucket[i]]; };
    const known = cache.get(key);
    if (known) {
      buckets.forEach((items, k) => known[k].forEach((index, i) => { items[i] = seed[k][index]; }));
      return pack();
    }
    const initial = pack();
    if (!links.length) return initial;
    const initialFit = Math.max(initial.w/aspect, initial.h);
    const distanceScale = Math.hypot(initial.w, initial.h) * links.reduce((sum, link) => sum + link.w, 0);
    const pairs = [];
    let crossScale = 0;
    // All affinities contribute to length. Bound the quadratic crossing term
    // for large custom atlases using the most visually important connections.
    const strongest = [...links].sort((a,b) => b.w-a.w).slice(0, 48);
    for (let i=0; i<strongest.length; i++) {
      const {a,b,w} = strongest[i];
      for (let j=i+1; j<strongest.length; j++) {
        const {a:c,b:d,w:v} = strongest[j];
        if (a===c || a===d || b===c || b===d) continue;
        const weight = Math.sqrt(w*v);
        pairs.push({a,b,c,d,weight});
        crossScale += weight;
      }
    }
    function score(size) {
      let length = 0, crossings = 0;
      for (const {a,b,w} of links) length += w * Math.hypot(a.x-b.x, a.y-b.y);
      for (const {a,b,c,d,weight} of pairs) {
        if (crossSide(a,b,c)*crossSide(a,b,d)<0 && crossSide(c,d,a)*crossSide(c,d,b)<0) crossings += weight;
      }
      return length/distanceScale + .9*crossings/(crossScale || 1) + .43*Math.max(size.w/aspect,size.h)/initialFit;
    }
    const finalists = [seed];
    let best = score(initial);
    // Deterministic first-improvement search, with a work budget on large maps.
    // Strided pairs give distant items a chance to trade places on the first pass.
    let budget = 360;
    for (let pass=0; pass<4 && budget>0; pass++) {
      let changed = false;
      for (const items of buckets) {
        for (let step=items.length-1; step>0 && budget>0; step--) {
          for (let i=0; i+step<items.length && budget>0; i++, budget--) {
            swap(items, i, i+step);
            const cost = score(pack());
            if (cost < best-1e-8) { best = cost; changed = true; }
            else swap(items, i, i+step);
          }
        }
      }
      if (!changed) break;
      if (settle) finalists.push(buckets.map(items => items.slice()));
    }
    if (settle && finalists.length>1) {
      // The collision solver can bend rows after packing. Compare the seed and
      // pass winners again at their settled positions before choosing anchors.
      const restore = candidate => buckets.forEach((items,k) => items.splice(0,items.length,...candidate[k]));
      let winner, settledBest=Infinity;
      for (const candidate of finalists) {
        restore(candidate);
        const size=pack();
        const cost=score(settle(size, links));
        if (cost<settledBest) { winner=candidate; settledBest=cost; }
      }
      restore(winner);
    }
    cache.set(key, buckets.map((items,k) => items.map(item => seed[k].indexOf(item))));
    if (cache.size>16) cache.delete(cache.keys().next().value);
    return pack();
  }
  // Choose the grid that fits the most map units into the available viewport.
  // Unequal groups keep their natural size and short rows remain centered.
  function packRows(items, aspect) {
    let best;
    const gap = 10;
    for (let columns = 1; columns <= items.length; columns++) {
      const rows = [];
      let width = 0, height = 0;
      for (let i = 0; i < items.length; i += columns) {
        const row = items.slice(i, i + columns);
        const w = row.reduce((sum, item) => sum + item.w, gap * (row.length - 1));
        const h = Math.max(...row.map(item => item.h));
        rows.push({ row, w, h });
        width = Math.max(width, w);
        height += h + (i ? gap : 0);
      }
      const cost = Math.max(width / aspect, height);
      if (!best || cost < best.cost) best = { w: width, h: height, rows, cost };
    }
    let y = 0;
    for (const { row, w, h } of best.rows) {
      let x = (best.w - w) / 2;
      for (const item of row) {
        item.left = x;
        item.top = y + (h - item.h) / 2;
        x += item.w + gap;
      }
      y += h + gap;
    }
    return { w: best.w, h: best.h };
  }

  // Reserve a small courtyard for the parent title and fit each child around it.
  // Distances are solved in map units, so hit testing and camera zoom use the same geometry.
  function packAroundCenter(leaves, aspect) {
    const stretch = clamp(Math.sqrt(aspect), .76, 1.38);
    const slots = leaves.map((leaf, i) => {
      const angle = TAU * (i + .5) / leaves.length - Math.PI / 2;
      return { x: Math.cos(angle) * stretch, y: Math.sin(angle), w: leaf.w, h: leaf.h };
    });
    const center = { x: 0, y: 0, w: 82, h: 48 };
    let radius = 0;
    const previous = [center];
    for (const slot of slots) {
      for (const other of previous) {
        const horizontal = ((slot.w + other.w) / 2 + 8) / Math.abs(slot.x - other.x);
        const vertical = ((slot.h + other.h) / 2 + 8) / Math.abs(slot.y - other.y);
        radius = Math.max(radius, Math.min(horizontal, vertical));
      }
      previous.push(slot);
    }
    const left = Math.min(-center.w/2, ...slots.map(s => s.x*radius - s.w/2));
    const top = Math.min(-center.h/2, ...slots.map(s => s.y*radius - s.h/2));
    const right = Math.max(center.w/2, ...slots.map(s => s.x*radius + s.w/2));
    const bottom = Math.max(center.h/2, ...slots.map(s => s.y*radius + s.h/2));
    for (const [i, leaf] of leaves.entries()) {
      leaf.left = slots[i].x * radius - leaf.w / 2 - left;
      leaf.top = slots[i].y * radius - leaf.h / 2 - top;
    }
    return { w: right-left, h: bottom-top, center: {x: -left, y: -top} };
  }

  // The outside tangent to the padded circles in each direction defines the ink contour.
  // Include the title, so a filter that leaves a single child still encloses its parent.
  function territoryOutline(frame, leaves) {
    const envelopes = leaves.map(({zone}) => ({
      x: zone.x, y: zone.y - 7, rx: zone.rx * 1.06 + 12, ry: zone.ry * 1.06 + 22
    }));
    envelopes.push({ ...frame.center, rx: 49, ry: 34 });
    const steps = 64;
    const lines = Array.from({length: steps}, (_, i) => {
      const theta = TAU * i / steps, x = Math.cos(theta), y = Math.sin(theta);
      const distance = Math.max(...envelopes.map(e => e.x*x + e.y*y + Math.hypot(e.rx*x, e.ry*y)));
      return { x, y, distance };
    });
    return lines.map((a, i) => {
      const b = lines[(i + 1) % steps], cross = a.x*b.y - b.x*a.y;
      return { x: (a.distance*b.y - b.distance*a.y) / cross,
        y: (a.x*b.distance - b.x*a.distance) / cross };
    });
  }

  function placeNestedGroups(zones, families, aspect, arrange) {
    const inset = 15, label = 16;
    const unplaced = new Map([...zones].map(([id, zone]) => [id, {
      zone, w: zone.rx * 2.12 + 8, h: zone.ry * 2.12 + label + 4
    }]));
    const blocks = [];
    for (const family of families) {
      const children = [];
      for (const id of family.groups) {
        if (unplaced.has(id)) children.push(unplaced.get(id));
        unplaced.delete(id);
      }
      if (children.length) blocks.push({leaves: children, family});
    }
    if (unplaced.size) blocks.push({leaves: [...unplaced.values()], family: null});
    const size = arrange([blocks, ...blocks.map(block => block.leaves)], () => {
      for (const block of blocks) {
        const inner = block.family ? packAroundCenter(block.leaves, aspect) : packRows(block.leaves, clamp(aspect, .85, 2.3));
        block.w = inner.w + 2*inset;
        block.h = inner.h + 2*inset;
        block.center = inner.center;
      }
      const bounds = packRows(blocks, aspect);
      for (const block of blocks) {
        for (const leaf of block.leaves) {
          leaf.zone.x = block.left - bounds.w/2 + inset + leaf.left + leaf.w/2;
          leaf.zone.y = block.top - bounds.h/2 + inset + leaf.top + (leaf.h+label)/2;
        }
      }
      return bounds;
    });
    const frames = [];
    for (const block of blocks) {
      const x = block.left - size.w / 2, y = block.top - size.h / 2;
      const frame = block.family && { family: block.family, x, y, w: block.w, h: block.h };
      if (frame) {
        frame.center = {x: x + inset + block.center.x, y: y + inset + block.center.y};
        frames.push(frame);
      }
      for (const leaf of block.leaves) {
        leaf.zone.parentFrame = frame;
      }
      if (frame) {
        frame.outline = territoryOutline(frame, block.leaves);
        frame.emblem = frame.family.path && typeof Path2D !== 'undefined' ? new Path2D(frame.family.path) : null;
      }
    }
    return { frames, w: size.w + 16, h: size.h + 16 };
  }

  function placeGroupsInRows(zones, configured, aspect, columns, arrange) {
    const authored = configured.map(ids => ids.map(id => zones.get(id)).filter(Boolean)).filter(row => row.length);
    const assigned = new Set(authored.flat());
    const remaining = [...zones.values()].filter(zone => !assigned.has(zone));
    const groupList = [...zones.values()];
    const size = arrange([...authored, remaining], () => {
      const rows = [...authored];
      for (let i=0; i<remaining.length; i+=columns) rows.push(remaining.slice(i,i+columns));
      const widths = rows.map(row => row.reduce((sum,g) => sum + 2*g.rx + 18, 0));
      const heights = rows.map(row => Math.max(...row.map(g => 2*g.ry+29)));
      const width = Math.max(...widths);
      const height = heights.reduce((sum,h) => sum + h + 12, 0);
      const stretch = clamp(aspect*height/width, .72, 1.52);
      let y=0;
      for (const [i,row] of rows.entries()) {
        let x=(width-widths[i])/2;
        for (const g of row) {
          g.x=(x+g.rx+9-width/2)*stretch;
          g.y=y+heights[i]/2-height/2;
          x+=2*g.rx+18;
        }
        y+=heights[i]+12;
      }
      return { w:width*stretch+16, h:height+12, stretch };
    }, (size, links) => {
      const radii=groupList.map(zone => zone.rx);
      for (const zone of groupList) zone.rx *= size.stretch;
      settleGroups(groupList, links);
      for (const [i,zone] of groupList.entries()) {
        size.w=Math.max(size.w,2*(Math.abs(zone.x)+zone.rx+11));
        size.h=Math.max(size.h,2*(Math.abs(zone.y)+zone.ry+21));
        zone.rx=radii[i];
      }
      return size;
    });
    for (const zone of zones.values()) zone.rx *= size.stretch;
    return size;
  }
  // The drawn contour's smallest normalized radius is .942. Its 84 polygon chords
  // contain the .94 ellipse (.942 × cos(π/84) > .94). This conservative disk test
  // protects every point on a glyph, including its stroke, even on a narrow ellipse.
  const insideContour = .94;
  function confine(p,g,margin=p.r+2){
    const dx=p.x-g.x,dy=p.y-g.y;
    const radial=Math.hypot(dx/g.rx,dy/g.ry);
    const limit=Math.max(0,insideContour-margin/Math.min(g.rx,g.ry));
    if(radial>limit){
      const f=limit/radial;
      p.x=g.x+dx*f;
      p.y=g.y+dy*f;
    }
  }
  function segmentsCross(a,b,c,d) {
    // Strict inequalities omit shared endpoints and tangencies.
    const dx=b.x-a.x,dy=b.y-a.y,ex=d.x-c.x,ey=d.y-c.y;
    const acx=c.x-a.x,acy=c.y-a.y;
    const side=dx*acy-dy*acx;
    if(side*(side+dx*ey-dy*ex)>=0)return false;
    const other=ey*acx-ex*acy;
    return other*(other+ex*dy-ey*dx)<0;
  }

  function swapCost(a,b,probes,references,stamp) {
    // Movement away from stable seed positions has a small cost, so nearly
    // equivalent layouts keep their orientation across story stops.
    let cost=.20*(Math.hypot(a.x-a.ax,a.y-a.ay)+Math.hypot(b.x-b.ax,b.y-b.ay));
    for(const person of [a,b])for(const e of person.links){
      // A link between the two people has the same length after a swap.
      if(e.a===a && e.b===b || e.a===b && e.b===a)continue;
      const dx=e.a.x-e.b.x,dy=e.a.y-e.b.y;
      cost+=Math.sqrt(dx*dx+dy*dy)*e.pull;
    }
    for(const e of probes)for(const f of references){
      if(e.a===f.a || e.a===f.b || e.b===f.a || e.b===f.b)continue;
      if(f.stamp===stamp && e.rank<f.rank)continue; // counted by the other probe
      if(segmentsCross(e.a,e.b,f.a,f.b))cost+=10*e.visibility*f.visibility;
    }
    return cost;
  }

  // Springs can settle on crossed edges even when two people can trade
  // places. Compare alternative slots inside each person's own territory.
  function untanglePeople(locals, links) {
    if(links.length<2)return;
    const ordered=links.slice().sort((e,f)=>e.hash-f.hash);
    // Small graphs use every tie. Two deterministic samples bound crossing
    // checks on large graphs, including stars with high-degree protagonists.
    const references=ordered.slice(0,64);
    references.forEach((e,i)=>{e.rank=i;});
    for(const members of locals.values())for(const p of members){
      p.probes=p.links.length<=16?p.links:p.links.slice().sort((e,f)=>e.hash-f.hash).slice(0,16);
    }
    let stamp=0;
    for(const people of locals.values()){
      const n=people.length,alternatives=Math.min(n-1,3);
      for(let pass=0;pass<2;pass++){
        for(let i=0;i<n;i++){
          const a=people[i];
          if(!a.links.length)continue;
          for(let offset=0;offset<alternatives;offset++){
            const jump=1+(Math.floor((offset+.5*pass)*(n-1)/alternatives))%(n-1);
            const b=people[(i+jump)%n],probes=[];
            stamp++;
            for(const p of [a,b])for(const e of p.probes)if(e.stamp!==stamp){
              e.stamp=stamp;probes.push(e);
            }
            const before=swapCost(a,b,probes,references,stamp);
            const ax=a.x,ay=a.y;
            a.x=b.x;a.y=b.y;b.x=ax;b.y=ay;
            if(swapCost(a,b,probes,references,stamp)+.08*Math.hypot(ax-a.x,ay-a.y)>=before){
              b.x=a.x;b.y=a.y;a.x=ax;a.y=ay;
            }
          }
        }
      }
    }
  }
  // Only the small directional tracers animate once the graph has settled. The canvas
  // below the map keeps them beneath portraits, arrowheads, group names and controls.
  class FlowLayer {
    constructor(canvas, media) {
      this.media = media;
      this.enabled = true;
      this.frame = 0;
      this.lastDraw = null;
      this.elapsed = 0;
      this.groups = [];
      this.element = null;
      this.queue = this.queue.bind(this);
      this.tick = this.tick.bind(this);
      this.policyChange = this.policyChange.bind(this);
      if (!canvas.parentNode?.insertBefore) return;
      const element = document.createElement('canvas');
      const ctx = element.getContext('2d', {alpha:true});
      if (!ctx) return;
      element.className = 'connection-flow';
      element.setAttribute('aria-hidden', 'true');
      Object.assign(element.style, {
        position:'absolute', inset:'0', width:'100%', height:'100%',
        pointerEvents:'none', display:'block'
      });
      canvas.parentNode.insertBefore(element, canvas);
      this.element = element;
      this.ctx = ctx;
      document.addEventListener('visibilitychange', this.policyChange);
      if (media.addEventListener) media.addEventListener('change', this.policyChange);
      else media.addListener?.(this.policyChange);
    }
    active() {
      return !!this.element && this.enabled && !this.media.matches && !document.hidden && this.groups.length > 0;
    }
    setEnabled(enabled) {
      this.enabled = !!enabled;
      this.policyChange();
    }
    policyChange() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.lastDraw = null;
      if (this.active()) {
        this.draw();
        this.queue();
      } else {
        this.clear();
      }
    }
    clear() {
      if (this.element) this.ctx.clearRect(0,0,this.width||0,this.height||0);
    }
    resize(w, h, dpr) {
      if (!this.element) return;
      this.width = w;
      this.height = h;
      // These small moving highlights do not need a third retina-sized full-resolution surface.
      const ratio = Math.min(dpr, 1.5);
      this.element.width = Math.round(w*ratio);
      this.element.height = Math.round(h*ratio);
      this.ctx.setTransform(ratio,0,0,ratio,0,0);
    }
    setGeometry(groups) {
      this.groups = Array.from(groups.values());
      if (!this.active()) {
        if (this.frame) this.policyChange();
        return;
      }
      // Coordinates are already projected. During a gesture, match the static
      // canvas immediately; while idle only this overlay gets an animation frame.
      this.draw();
      this.queue();
    }
    queue() {
      if (!this.frame && this.active()) this.frame = requestAnimationFrame(this.tick);
    }
    tick(now) {
      this.frame = 0;
      if (!this.active()) return;
      if (this.lastDraw === null || now-this.lastDraw >= 31) {
        if (this.lastDraw !== null) this.elapsed += Math.min(80,now-this.lastDraw)*.001;
        this.lastDraw = now;
        this.draw();
      }
      this.queue();
    }
    draw() {
      const c=this.ctx;
      this.clear();
      for (const group of this.groups) {
        c.fillStyle=group.color;
        c.globalAlpha=group.opacity;
        c.beginPath();
        for (const lane of group.paths) {
          const pitch=lane.pitch, length=lane.length, half=lane.half;
          const lead=(this.elapsed*lane.speed+lane.phase*pitch)%pitch;
          for (let distance=lead; distance<length; distance+=pitch) {
            // Short strokes emerge from the source and slip into the destination.
            const size=clamp(Math.min(distance,length-distance)*.4,0,1);
            if(size<.14)continue;
            const t=distance/length;
            const x=lane.x+t*(lane.vx+t*lane.ax), y=lane.y+t*(lane.vy+t*lane.ay);
            let dx=lane.vx+2*t*lane.ax, dy=lane.vy+2*t*lane.ay;
            const l=Math.hypot(dx,dy)||1;
            dx/=l;dy/=l;
            const wing=half*size, head=wing*2.35, far=head+lane.tail*size;
            const bx=x-dx*head, by=y-dy*head, tx=x-dx*far, ty=y-dy*far;
            c.moveTo(x,y);
            c.lineTo(bx-dy*wing,by+dx*wing);
            c.lineTo(bx-dy*wing*.36,by+dx*wing*.36);
            c.lineTo(tx,ty);
            c.lineTo(bx+dy*wing*.36,by-dx*wing*.36);
            c.lineTo(bx+dy*wing,by-dx*wing);
            c.closePath();
          }
        }
        c.fill();
      }
      c.globalAlpha=1;
    }
    destroy() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame=0;this.groups=[];this.enabled=false;
      if (!this.element) return;
      document.removeEventListener('visibilitychange',this.policyChange);
      if (this.media.removeEventListener) this.media.removeEventListener('change',this.policyChange);
      else this.media.removeListener?.(this.policyChange);
      this.element.remove();
      this.element=null;
    }
  }

  function cacheTracer(groups, lane, strength, opacity) {
    const {p,mid,q,e,direction}=lane;
    const chord=Math.hypot(q.x-p.x,q.y-p.y);
    // Mean chord/control-polygon length is a close approximation for these shallow curves.
    const length=(2*chord+Math.hypot(mid.x-p.x,mid.y-p.y)+Math.hypot(q.x-mid.x,q.y-mid.y))/3;
    if(length<9)return;
    const color=e.color||(palette.tracer ?? '#c6d1ed'), key=color+'|'+strength+'|'+opacity;
    let group=groups.get(key);
    if(!group){group={color,opacity,paths:[]};groups.set(key,group);}
    const pitchTarget=strength===2?76:strength===1?101:173;
    const pitch=length/Math.max(1,Math.round(length/pitchTarget));
    const half=Math.min(length*.09,strength===2?3.9:strength===1?2.9:1.75);
    group.paths.push({
      x:p.x,y:p.y,vx:2*(mid.x-p.x),vy:2*(mid.y-p.y),
      ax:q.x-2*mid.x+p.x,ay:q.y-2*mid.y+p.y,length,pitch,half,
      tail:strength===2?9:strength===1?6:3.5,
      speed:Math.min(strength===2?31:strength===1?26:19,length*.53),
      phase:((hash(e.id)%997)/997+(direction===-1?.41:0))%1
    });
  }
  class Universe {
    constructor(canvas,options){
      this.canvas=canvas; this.options=options; this.allNodes=options.nodes; this.nodes=this.allNodes; this.nodeScope='*'; this.byId=new Map(this.nodes.map(n=>[n.id,n]));
      this.allEdges=options.edges; this.edges=this.allEdges;this.positions=new Map();this.camera={x:0,y:0,k:1};this.focus=null;this.group=null;this.era=0;this.portraits={};
      this.images=new Map();this.degree=new Map();this.active=new Set(this.nodes.map(n=>n.id));this.pointers=new Map();this.listeners=[];this.dpr=1;
      this.nodeHits=[];this.edgeHits=[];this.zoneHits=[];this.ties=new Map();this.actual=new Map();this.viewLevel=-1;this.frame=0;this.motion=null;this.lastTap=null;this.layoutKey='';this.previousScreen=new Map();this.media=window.matchMedia('(prefers-reduced-motion: reduce)');
      this.ctx=canvas.getContext('2d',{alpha:true});canvas.style.touchAction='none';canvas.style.userSelect='none';canvas.style.cursor='grab';
      this.allEdges.forEach(e=>{for(const n of [source(e),target(e)])this.degree.set(n,(this.degree.get(n)||0)+(e.weight||1));});
      this.flowLayer=new FlowLayer(canvas,this.media);
      this.actualZones=new Map();this.poseSeeds=new Map();this.emblemPaths=new Map();this.geometryCache=new Map();this.groupOrderCache=new Map();this.makeLanes();this.resize();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);this.input();
    }
    bind(el,type,fn,opts){el.addEventListener(type,fn,opts);this.listeners.push(()=>el.removeEventListener(type,fn,opts));}
    safe(){
      const css=getComputedStyle(this.canvas),get=(n,def)=>{const a=parseFloat(css.getPropertyValue('--map-safe-'+n));return Number.isFinite(a)?a:def;};
      let left=get('left',this.w<600?12:24),right=get('right',this.w<600?12:24),top=get('top',this.h<450?45:72),bottom=get('bottom',this.h<450?54:104);
      // The Reader and inspector can both be open on a small desktop.
      if(left+right>this.w*.59 && this.w-left-right<300){left=right=this.w*.12;}if(top+bottom>this.h*.60){const f=this.h*.60/(top+bottom);top*=f;bottom*=f;}
      return {x:left,y:top,w:Math.max(1,this.w-left-right),h:Math.max(1,this.h-top-bottom)};
    }
    resize(){
      const box=this.canvas.getBoundingClientRect();const w=Math.round(box.width),h=Math.round(box.height);if(!w||!h)return;
      const first=!this.w||!this.h;const dpr=Math.min(window.devicePixelRatio||1,2.25);if(w===this.w&&h===this.h&&dpr===this.dpr)return;
      this.w=w;this.h=h;this.dpr=dpr;this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);this.flowLayer.resize(w,h,dpr);
      this.motion=null;this.frameArea=this.safe();const reflow=this.layout();if(first||reflow||!this.userMoved)this.camera=this.targetCamera();if(first&&this.pending){const p=this.pending;this.pending=null;this.setView(p.view,p.opts);}if(first)this.paint(performance.now());else this.request();
    }
    layout(){
      const a=this.frameArea,ratio=this.w / Math.max(100,this.h-Math.min(this.h*.24,172));const key=ratio<.86?'tall':ratio<1.38?'square':'wide';
      // Deterministic anchors preserve orientation across slices. Spring and collision constraints can move every group.
      const geometryKey=this.w+'x'+this.h+'|'+(this.timeKey??'initial')+'|'+this.nodeScope+'|'+this.edgeSignature();
      const cached=this.geometryCache.get(geometryKey);
      if(cached){
        this.zones=cached.zones;this.parentFrames=cached.parentFrames;this.positions=cached.positions;this.world=cached.world;
        this.strengths=cached.strengths;this.charLinks=cached.links;
        this.fitScale=Math.min(a.w/this.world.w,a.h/this.world.h);
        return false;
      }
      const zones=new Map();
      for (const n of this.nodes) {
        const d=n.group;
        if (!zones.has(d)) zones.set(d,{d,nodes:[]});
        zones.get(d).nodes.push(n);
      }
      const oldKey = this.layoutKey;
      this.zones = zones;
      this.parentFrames = [];
      for (const g of zones.values()) {
        g.r = 20 + Math.sqrt(g.nodes.length) * 9.4;
        g.rx = g.r * (key === 'wide' ? 1.29 : 1.04);
        g.ry = g.r * .81;
      }
      const families = (world?.groupParents ?? []).filter(family => family.groups.some(id => zones.has(id)));
      const aspect = clamp(ratio, .47, 3.8);
      const memberGroup = new Map(this.nodes.map(n => [n.id, n.group]));
      const orderKey = this.w+'x'+this.h+'|'+this.nodeScope;
      const arrange = (buckets, pack, settle) => orderGroups(buckets, pack,
        this.groupOrderCache.has(orderKey) ? [] : groupAffinities(this.allEdges, zones, memberGroup),
        aspect, this.groupOrderCache, orderKey, settle);
      if (families.length) {
        const packed = placeNestedGroups(zones, families, aspect, arrange);
        this.parentFrames = packed.frames;
        this.world = { w: packed.w, h: packed.h };
        this.layoutKey = 'nested-' + key + '-' + packed.w + 'x' + packed.h;
      } else if (zones.size) {
        const configured = world?.groupRows?.[key] ?? [];
        const columns = Math.max(1, Math.ceil(Math.sqrt(zones.size * Math.max(.5, ratio))));
        const packed = placeGroupsInRows(zones, configured, aspect, columns, arrange);
        this.world = { w: packed.w, h: packed.h };
        this.layoutKey = key+'-'+Math.round(packed.stretch*100);
      } else {
        this.world = {w:a.w,h:a.h};
        this.layoutKey = key+'-empty';
      }
      this.positions = new Map();
      for (const g of zones.values()) {
        const sorted=[...g.nodes].sort((a,b)=>(this.degree.get(b.id)||0)-(this.degree.get(a.id)||0)||String(a.id).localeCompare(b.id));
        const phase=(hash('group'+g.d)%1000)/1000*TAU;
        sorted.forEach((n,j)=>{const r=j===0?0:Math.sqrt((j-.35)/sorted.length);const ang=phase+j*2.39996323;
          this.positions.set(n.id,{x:g.x+Math.cos(ang)*r*g.rx*.89,y:g.y+6+Math.sin(ang)*r*g.ry*.90});
        });
      }
      this.solveLayout(memberGroup);
      this.fitScale=Math.min(a.w/this.world.w,a.h/this.world.h);
      this.geometryCache.set(geometryKey,{zones:this.zones,parentFrames:this.parentFrames,positions:this.positions,world:this.world,strengths:this.strengths,links:this.charLinks});
      if(this.geometryCache.size>32)this.geometryCache.delete(this.geometryCache.keys().next().value);
      return oldKey!==this.layoutKey;
    }
    edgeSignature(){
      // Keys include weights so a custom scrubber can reuse a time label with changed evidence.
      return this.edges.map(e=>e.id+':'+weightOf(e)).join('|');
    }
    solveLayout(memberGroup){
      const zones=[...this.zones.values()];
      this.charLinks=connections(this.edges,id=>id);
      this.strengths=new Map();
      for(const {a,b,w} of this.charLinks)for(const id of [a,b])this.strengths.set(id,(this.strengths.get(id)||0)+w);
      for (const g of zones) { g.ax = g.x; g.ay = g.y; }
      // A hierarchy fixes the territories; individual characters still respond to
      // their current ties inside each territory.
      if (!this.parentFrames.length) {
        const fullSeries = this.timeKey && this.nodeScope === '*' ?
          groupAffinities(this.allEdges, this.zones, memberGroup) : null;
        settleGroups(zones, groupAffinities(this.edges, this.zones, memberGroup), fullSeries);
      }
      const points=new Map(),locals=new Map(),links=[];
      for(const g of zones){
        const members=[];
        for(const n of g.nodes){
          const seed=this.positions.get(n.id);
          const ax=g.x+(seed.x-g.ax),ay=g.y+(seed.y-g.ay);
          const p={g,x:ax,y:ay,ax,ay,r:2.7+.7*Math.sqrt(this.degree.get(n.id)||1),links:[],mass:1};
          points.set(n.id,p);members.push(p);
        }
        locals.set(g.d,members);
      }
      for(const {a:id,b:other,w} of this.charLinks){
        const a=points.get(id),b=points.get(other);
        if(!a||!b)continue;
        const internal=a.g===b.g;
        const pull=Math.log1p(w);
        const gap=internal?a.r+b.r+1+.25*Math.min(a.g.rx,a.g.ry)/(.6+w):0;
        const k=internal ? .16+.75*pull : .10*pull;
        // A local tie can be shortened across its entire length. Cross-group
        // distances are already optimized at the territory level.
        const edge={a,b,gap,k,pull:pull*(internal?3:1),internal,visibility:Math.min(1,w),hash:hash(JSON.stringify([id,other]))};
        links.push(edge);a.links.push(edge);b.links.push(edge);
        a.mass+=k;b.mass+=k;
      }
      for(let pass=0;pass<22;pass++){
        for(const p of points.values()){p.fx=(p.ax-p.x)*.09;p.fy=(p.ay-p.y)*.09;}
        for(const {a,b,gap,k,internal} of links){
          const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.01;
          // Cross-territory ties pull toward the actual other endpoint. Bound
          // their reach so distant groups cannot drag everyone to the same rim.
          const span=internal?d-gap:Math.min(d,.48*Math.min(a.g.ry,b.g.ry));
          const force=k*span/d;
          a.fx+=dx*force;a.fy+=dy*force;b.fx-=dx*force;b.fy-=dy*force;
        }
        for(const p of points.values()){p.x+=p.fx/p.mass;p.y+=p.fy/p.mass;}
        for(const ps of locals.values())separateCircles(ps,2);
        for(const p of points.values())confine(p,p.g);
      }
      untanglePeople(locals,links);
      for(let pass=0;pass<18;pass++)for(const ps of locals.values()){separateCircles(ps,1);for(const p of ps)confine(p,p.g);}
      for(const [id,p] of points)this.positions.set(id,{x:p.x,y:p.y});
      // A filtered pair has no competing neighbors. Give their relationship room
      // to read, retaining the orientation of the pair on the previously visible map.
      if(this.nodeScope!=='*' && zones.length===1 && this.nodes.length===2 && this.edges.length &&
          this.edges.every(e => pairId(e) === pairId(this.edges[0]))){
        const e=this.edges[0],u=source(e),v=target(e),g=zones[0];
        const from=this.actual.get(u)||this.positions.get(u),to=this.actual.get(v)||this.positions.get(v);
        if(u!==v && from && to){
          const dx=Math.sign(to.x-from.x||1)*g.rx*.49;
          const dy=Math.sign(to.y-from.y||-1)*g.ry*.17;
          this.positions.set(u,{x:g.x-dx,y:g.y-dy});
          this.positions.set(v,{x:g.x+dx,y:g.y+dy});
        }
      }
      // Reserve a stable neutral volume as well as the actual bounds, preventing camera pumping across adjacent times.
      for(const g of zones){
        this.world.w=Math.max(this.world.w,2*(Math.abs(g.x)+g.rx+11));
        this.world.h=Math.max(this.world.h,2*(Math.abs(g.y)+g.ry+21));
      }
    }
    screen(p){const a=this.frameArea;return{x:(p.x-this.camera.x)*this.camera.k+a.x+a.w/2,y:(p.y-this.camera.y)*this.camera.k+a.y+a.h/2};}
    worldAt(x,y){const a=this.frameArea;return{x:(x-a.x-a.w/2)/this.camera.k+this.camera.x,y:(y-a.y-a.h/2)/this.camera.k+this.camera.y};}
    focusScale(){
      const a=this.frameArea;
      return Math.max(this.fitScale*1.7,Math.min(a.w/247,a.h/208,4.7));
    }
    glyphDimensions(n,k,minorPx){
      const selected=n.id===this.focus;
      const endpoint=!!this.selectedEdge && (n.id===source(this.selectedEdge)||n.id===target(this.selectedEdge));
      const near=this.selectedEdge?endpoint:this.ties.has(n.id);
      const deg=this.degree.get(n.id)||1;
      let r=clamp((2.3+Math.sqrt(deg)*.72)*Math.pow(k,.72),1.4,23);
      if(this.focus&&near)r=clamp((this.ties.size>17?9:this.ties.size>9?12:15)*Math.sqrt(k/this.focusScale()),4,32);
      if(selected)r=clamp(21*Math.sqrt(k/this.focusScale()),8,42);
      const halo=selected||endpoint||(!this.focus&&this.sceneActors?.has(n.id));
      const available=minorPx*insideContour,ringPad=halo?Math.min(4,available*.12):0;
      const strokePad=halo?ringPad+.5:.6;
      r=Math.min(r,Math.max(.15,available*.65-strokePad));
      return{r,outerR:r+strokePad,halo,ringPad,near,selected,deg};
    }
    projectedEndpoint(id,k){
      const n=this.byId.get(id),seed=this.positions.get(id),zone=this.zones.get(n.group);
      const radius=this.glyphDimensions(n,k,Math.min(zone.rx,zone.ry)*k).outerR;
      const p={...seed};
      confine(p,zone,(radius+1)/k);
      return{...p,r:radius/k};
    }
    targetCamera(){
      const a=this.frameArea,k=this.focusScale();
      if(this.selectedEdge){
        const p=this.positions.get(source(this.selectedEdge)),q=this.positions.get(target(this.selectedEdge));
        if(p&&q){
          // Reserve room on either side for the full selected glyph, halo and inset.
          // This calculation uses the unobscured camera area, including mobile sheets.
          const mx=Math.min(a.w*.29,64),my=Math.min(a.h*.31,64);
          const sx=(a.w-2*mx)/Math.max(1,Math.abs(p.x-q.x));
          const sy=(a.h-2*my)/Math.max(1,Math.abs(p.y-q.y));
          let scale=Math.min(sx,sy,k*1.22);
          let x=(p.x+q.x)/2,y=(p.y+q.y)/2;
          for(let pass=0;pass<4;pass++){
            // A large portrait near a narrow territory edge must move inward. Frame the
            // contained visual endpoints, rather than the unconstrained spring anchors.
            const u=this.projectedEndpoint(source(this.selectedEdge),scale);
            const v=this.projectedEndpoint(target(this.selectedEdge),scale);
            const left=Math.min(u.x-u.r,v.x-v.r),right=Math.max(u.x+u.r,v.x+v.r);
            const top=Math.min(u.y-u.r,v.y-v.r),bottom=Math.max(u.y+u.r,v.y+v.r);
            x=(left+right)/2;y=(top+bottom)/2;
            const ratio=Math.min(1,(a.w-2*Math.min(20,a.w*.12))/((right-left)*scale),
              (a.h-2*Math.min(24,a.h*.13))/((bottom-top)*scale));
            if(ratio>=.999)break;
            scale*=ratio;
          }
          return{x,y,k:scale};
        }
      }
      if(this.focus&&this.positions.has(this.focus)){
        const p=this.positions.get(this.focus);return{x:p.x,y:p.y,k};
      }
      const g=this.zones?.get(this.group);
      if(g)return{x:g.x,y:g.y,k:Math.min(a.w/(g.rx*2.45),a.h/(g.ry*2.7+38),5.5)};
      return{x:0,y:0,k:this.fitScale??1};
    }
    setView(view={},opts={}){
      if(!this.w||!this.h){this.resize();if(!this.w||!this.h){this.pending={view,opts};return;}}
      const a=this.frameArea,b=this.safe();
      // Keep screen-space positions continuous when a focus inspector changes the available map area.
      this.camera.x+=(b.x+b.w/2-a.x-a.w/2)/this.camera.k;
      this.camera.y+=(b.y+b.h/2-a.y-a.h/2)/this.camera.k;
      this.frameArea=b;
      const previousTime=this.timeKey;this.timeKey=view.time??view.era??0;
      this.nodes=view.nodeIds?this.allNodes.filter(n=>view.nodeIds.has(n.id)):this.allNodes;
      this.nodeScope=view.nodeIds?JSON.stringify(this.nodes.map(n=>n.id)):'*';
      this.edgeId=view.edgeId??null;this.focus=view.focus??null;this.group=view.group??null;this.era=view.era??0;this.edges=view.edges||this.allEdges;this.portraits=view.portraits||{};
      this.makeLanes(view.pairs, view.relationshipId);
      this.layout();
      this.activity=new Map();
      for(const e of this.edges)for(const id of [source(e),target(e)])
        this.activity.set(id,Math.max(this.activity.get(id)||0,clamp(e.activity??1,0,1)));
      this.active=new Set(view.nodeIds||this.activity.keys());this.ties=new Map();
      for(const e of this.edges){const s=source(e),t=target(e);if(s!==this.focus&&t!==this.focus)continue;const n=s===this.focus?t:s;if(!this.ties.has(n))this.ties.set(n,[]);this.ties.get(n).push(e);}
      this.fromZones=this.media.matches || world?.groupParents?.length ? null : new Map(this.actualZones);
      this.sceneActors=new Map();
      for(const e of this.edges)if(e.freshScene && this.timeKey){
        for(const id of [source(e),target(e)])this.sceneActors.set(id,(this.sceneActors.get(id)||0)+1);
      }
      this.hasFresh=this.edges.some(e=>e.fresh||e.freshScene);this.pulseStart=performance.now();
      const followTime=!this.userMoved && previousTime!==this.timeKey;
      if(opts.camera!==false || followTime){this.userMoved=false;this.fly(this.targetCamera());}else{this.fromPositions=this.media.matches?null:new Map(this.poseSeeds);this.poseStart=performance.now();this.request();}
    }
    makeLanes(pairs = bundleEdges(this.edges), relationshipId = null){
      this.selectedEdge = pairs.get(this.edgeId);
      if (!this.selectedEdge && this.edgeId != null) {
        const member = this.edges.find(e => e.id === this.edgeId);
        if (member) this.selectedEdge = pairs.get(pairId(member));
      }
      this.drawLanes = [];
      this.relationshipId = relationshipId;
      for (const pair of pairs.values()) {
        const picked = pair === this.selectedEdge;
        const rows = picked ? relationshipRows(pair) : [pair];
        const bend = hash(pair.id);
        rows.forEach((e, i) => this.drawLanes.push({e, picked, bend, count:rows.length,
          orientation:source(e)<target(e)?1:-1, slot:i-(rows.length-1)/2}));
      }
    }
    setFlowEnabled(enabled){this.flowLayer.setEnabled(enabled);}
    fly(dest){
      if(!Number.isFinite(dest.k)||dest.k<=0||!Number.isFinite(dest.x)||!Number.isFinite(dest.y))return;
      if(!Number.isFinite(this.camera.k)||this.camera.k<=0)this.camera={...dest};
      const now=performance.now();this.motion=this.media.matches?null:{from:{...this.camera},to:dest,start:now,duration:540};
      if(!this.motion)this.camera=dest;
      this.fromPositions=this.media.matches?null:new Map(this.poseSeeds);this.poseStart=now;this.request();
    }
    fit(){if(!this.w||!this.h){this.resize();if(!this.w||!this.h)return;}this.userMoved=false;this.frameArea=this.safe();this.layout();this.fly({x:0,y:0,k:this.fitScale});}
    zoomBy(factor){const a=this.frameArea;this.userMoved=true;this.fly({...this.camera,k:clamp(this.camera.k*factor,this.fitScale*.68,Math.max(8,this.fitScale*20))});}
    request(){if(!this.frame)this.frame=requestAnimationFrame(t=>{this.frame=0;this.paint(t);});}
    pose(id,t){
      const dest=this.positions.get(id);
      const prev=this.fromPositions?.get(id);if(!prev||t>=1)return dest;
      return{x:mix(prev.x,dest.x,t),y:mix(prev.y,dest.y,t)};
    }
    picture(url){if(!url)return null;let im=this.images.get(url);if(!im){im=new Image();this.images.set(url,im);im.onload=()=>this.request();im.src=url;}return im.complete&&im.naturalWidth?im:null;}
    paint(now){
      if(!this.w||!this.h)return;
      const c=this.ctx,cam=this.motion;
      if(cam){const v=clamp((now-cam.start)/cam.duration,0,1),t=smooth(v);this.camera={x:mix(cam.from.x,cam.to.x,t),y:mix(cam.from.y,cam.to.y,t),k:Math.exp(mix(Math.log(cam.from.k),Math.log(cam.to.k),t))};if(v===1)this.motion=null;}
      const t=this.media.matches?1:ease(clamp((now-(this.poseStart??-1000))/560,0,1));
      const z=this.camera.k/this.fitScale,k=this.camera.k,area=this.frameArea,detail=z>=1.55,focused=!!(this.focus||this.selectedEdge);
      this.nodeHits=[];this.edgeHits=[];this.zoneHits=[];this.actual.clear();this.poseSeeds.clear();
      c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.w,this.h);
      const vis=(x,y,r)=>x+r>=0&&y+r>=0&&x-r<=this.w&&y-r<=this.h;
      const screenZones=new Map(),movingZones=[],zoneDrift=new Map();
      for (const frame of this.parentFrames) {
        const color = frame.family.color ?? palette.halo ?? '#c6b5fb';
        const outline = frame.outline.map(point => this.screen(point));
        c.save();
        c.beginPath();
        const last = outline[outline.length - 1], first = outline[0];
        c.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
        for (const [i, p] of outline.entries()) {
          const next = outline[(i + 1) % outline.length];
          c.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
        }
        c.closePath();
        c.fillStyle = color; c.globalAlpha = .038; c.fill();
        c.strokeStyle = color; c.globalAlpha = .13; c.lineWidth = 4; c.stroke();
        c.globalAlpha = .61; c.lineWidth = .85; c.stroke();
        c.restore();
      }
      this.actualZones.clear();
      for(const g of this.zones.values()){
        const prev=this.fromZones?.get(g.d);
        const x=prev?mix(prev.x,g.x,t):g.x,y=prev?mix(prev.y,g.y,t):g.y;
        movingZones.push({d:g.d,x,y,baseX:x,baseY:y,
          rx:prev?mix(prev.rx,g.rx,t):g.rx,ry:prev?mix(prev.ry,g.ry,t):g.ry});
      }
      // Straight lines between two valid packings can intersect. Separate the moving
      // envelopes before deriving any of this frame's members, edges, labels or hits.
      if(t<1 && this.fromZones)for(let pass=0;pass<14;pass++)repelGroups(movingZones);
      for(const g of movingZones){
        this.actualZones.set(g.d,{x:g.x,y:g.y,rx:g.rx,ry:g.ry});
        zoneDrift.set(g.d,{x:g.x-g.baseX,y:g.y-g.baseY});
        const p=this.screen(g),rx=g.rx*k,ry=g.ry*k;screenZones.set(g.d,{...p,rx,ry,members:[]});if(!vis(p.x,p.y,Math.max(rx,ry)+50))continue;
        const phase=typeof g.d === 'number' ? g.d : hash(g.d)%97;
        const col=colorOf(g.d),select=this.group===g.d;
        c.save();c.translate(p.x,p.y);c.scale(rx,ry);c.beginPath();
        // A soft contour identifies the group envelope without marking an invented geographic border.
        for(let i=0;i<=84;i++){const ang=TAU*i/84,rr=1+.036*Math.cos(3*ang+phase)+.022*Math.sin(5*ang+phase*.4),x=rr*Math.cos(ang),y=rr*Math.sin(ang);if(i)c.lineTo(x,y);else c.moveTo(x,y);}
        c.closePath();c.fillStyle=col;c.globalAlpha=select?.127:focused?.072:.052;c.fill();
        c.strokeStyle=col;c.globalAlpha=select?.68:focused?.44:.30;c.lineWidth=.85/Math.max(1,rx);c.stroke();c.restore();
      }
      const pos=new Map(),presentation=new Map(),emphasis=new Set();
      if(this.selectedEdge){
        emphasis.add(source(this.selectedEdge));
        emphasis.add(target(this.selectedEdge));
      }
      for(const n of this.nodes){
        const seed=this.pose(n.id,t);if(!seed)continue;
        const drift=zoneDrift.get(n.group);
        const p={x:seed.x+drift.x,y:seed.y+drift.y};
        this.poseSeeds.set(n.id,p);
        const zone=screenZones.get(n.group);
        const glyph=this.glyphDimensions(n,k,Math.min(zone.rx,zone.ry));
        const hot=this.active.has(n.id),isLocal=this.group===n.group;
        const s=this.screen(p);s.r=glyph.outerR;
        confine(s,zone,s.r+1);
        zone.members.push(s);
        presentation.set(n.id,{...glyph,hot,isLocal,s,n});
      }
      // Focus only enlarges glyphs locally. Any collision correction takes place separately
      // inside each person's current group frame; no proxy node crosses a group line.
      if(focused){
        for(const zone of screenZones.values()){
          for(let pass=0;pass<5;pass++){
            separateCircles(zone.members,1);
            for(const s of zone.members)confine(s,zone,s.r+1);
          }
        }
      }
      for(const v of presentation.values()){
        pos.set(v.n.id,v.s);
        this.actual.set(v.n.id,this.worldAt(v.s.x,v.s.y));
      }
      const smallScope=this.nodeScope!=='*' && this.nodes.length<=24;
      const sparseTies=this.nodeScope!=='*' && this.drawLanes.length<=4;
      const pairCenter=smallScope && this.nodes.length===2 && this.zones.size===1 ? screenZones.values().next().value : null;
      const captions=[],flowGroups=new Map();
      const edgePass=({e,picked,bend,orientation,slot,count},priority)=>{
        const s=source(e),tar=target(e),a=pos.get(s),b=pos.get(tar);
        if(!a||!b)return;
        if(Math.max(a.x,b.x)<-80||Math.min(a.x,b.x)>this.w+80||Math.max(a.y,b.y)<-80||Math.min(a.y,b.y)>this.h+80)return;
        const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
        if(len<2)return;
        const background=!!this.selectedEdge&&!picked;
        const highlighted=picked && this.relationshipId===e.id;
        const sceneEdge=e.freshScene&&this.timeKey&&!focused&&!background;
        const weight=1+Math.log2(Math.max(1,e.weight||1));
        const active=clamp(e.activity??1,0,1);
        const tone=picked?1:(sceneEdge?.94:priority?.84:focused?.065:sparseTies?.79:detail?.42:.32)*(.25+.75*active);
        const width=(highlighted?3.2:picked?2.1:background?.72:sceneEdge?1.85:priority?1.4:sparseTies?1.3:detail?.90:.68)*Math.sqrt(weight);
        const normalX=-dy/len,normalY=dx/len;
        const cross=this.byId.get(s)?.group!==this.byId.get(tar)?.group;
        const arch=(bend%2===0?1:-1)*orientation*Math.min(cross?43:23,len*(cross?.118:.075));
        // Bound the entire fan when many predicates connect a pair on a small screen.
        const spacing=Math.min(36,len*.3,Math.min(220,len)/Math.max(1,count-1));
        const bendBias=.42+((bend>>>5)%100)/620;
        const fraction=orientation===1?bendBias:1-bendBias;
        const off=arch+slot*orientation*spacing;
        const mid={x:a.x+dx*fraction+normalX*off,y:a.y+dy*fraction+normalY*off};
        const u=Math.hypot(mid.x-a.x,mid.y-a.y)||1,v=Math.hypot(mid.x-b.x,mid.y-b.y)||1;
        const ar=presentation.get(s).r+1,br=presentation.get(tar).r+1;
        const p={x:a.x+(mid.x-a.x)*ar/u,y:a.y+(mid.y-a.y)*ar/u};
        const q={x:b.x+(mid.x-b.x)*br/v,y:b.y+(mid.y-b.y)*br/v};
        const lane={e,p,mid,q,direction:1};
        c.strokeStyle=e.color||(palette.edge ?? '#b2bee4');c.fillStyle=c.strokeStyle;
        c.globalAlpha=background?.077:picked&&this.relationshipId&&!highlighted?.42:tone;
        c.lineWidth=width;
        c.beginPath();c.moveTo(p.x,p.y);c.quadraticCurveTo(mid.x,mid.y,q.x,q.y);c.stroke();
        if(!background){
          const headSize=Math.min(len*.2,picked?8:priority||sceneEdge||sparseTies?6.6:detail?4.7:3.1);
          arrow(c,q,Math.atan2(q.y-mid.y,q.x-mid.x),headSize);
          if(e.mutual)arrow(c,p,Math.atan2(p.y-mid.y,p.x-mid.x),headSize);
          if(!focused||priority||sceneEdge||picked){
            const strength=picked?2:priority||sceneEdge||sparseTies?1:0;
            const opacity=picked?1:strength===1?.93:active<.4?.28:.65;
            cacheTracer(flowGroups,lane,strength,opacity);
            if(e.mutual)cacheTracer(flowGroups,{...lane,p:q,q:p,direction:-1},strength,opacity);
          }
        }
        this.edgeHits.push(lane);
        if(!background&&(picked||sparseTies||priority&&len>70))captions.push({...lane,len,picked,highlighted,width:weight});
      };
      for(const lane of this.drawLanes)if(!lane.picked&&(!focused||source(lane.e)!==this.focus&&target(lane.e)!==this.focus))edgePass(lane,false);
      if(focused)for(const lane of this.drawLanes)if(!lane.picked&&(source(lane.e)===this.focus||target(lane.e)===this.focus))edgePass(lane,true);
      if(this.selectedEdge)for(const lane of this.drawLanes)if(lane.picked)edgePass(lane,true);
      c.globalAlpha=1;
      for (const frame of this.parentFrames) {
        const center = this.screen(frame.center);
        const scale = clamp(k, .72, 1.5);
        const ink = frame.family.color ?? palette.halo ?? '#c6b5fb';
        c.save();
        c.translate(center.x, center.y); c.scale(scale, scale);
        c.strokeStyle = ink; c.fillStyle = palette.groupLabel ?? '#191c2d';
        if (frame.emblem) {
          c.beginPath(); c.arc(0, -6, 14, 0, TAU);
          c.lineWidth = .8; c.fill(); c.stroke();
          c.save(); c.translate(-11, -17); c.scale(22/24, 22/24);
          c.lineWidth = 1.25; c.lineCap = 'round'; c.lineJoin = 'round';
          c.stroke(frame.emblem); c.restore();
        }
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '600 16px ' + display;
        const baseline = frame.emblem ? 17 : 0;
        c.strokeStyle = palette.groupLabel ?? '#191c2d'; c.lineWidth = 4;
        c.strokeText(frame.family.name, 0, baseline, 90);
        c.fillStyle = ink; c.fillText(frame.family.name, 0, baseline, 90);
        c.restore();
      }
      const labels=[];
      for(const v of [...presentation.values()].sort((a,b)=>a.selected-b.selected||a.near-b.near||a.deg-b.deg)){
        const {n,r,hot,near,selected,s,deg}=v;if(!vis(s.x,s.y,r+60))continue;
        const color=colorOf(n.group),inLocal=this.group===null||this.group===n.group;
        c.globalAlpha=(focused&&!selected&&!near?.21:!hot?.18:!inLocal?.32:1)*(selected||!this.activity?1:.40+.60*(this.activity.get(n.id)||0));
        const image=r>=6&&(hot||selected)?this.picture(this.portraits[n.id]||n.portrait):null;
        c.beginPath();c.arc(s.x,s.y,r,0,TAU);
        if(image){c.save();c.clip();c.drawImage(image,s.x-r,s.y-r,r*2,r*2);c.restore();c.lineWidth=selected?2:1.1;c.strokeStyle=selected?(palette.selected ?? '#e7dbff'):color;c.stroke();}
        else{c.fillStyle=color;c.fill();if(r>=7&&(!focused||near||selected)){c.fillStyle=(palette.initials ?? '#19223b');c.textAlign='center';c.textBaseline='middle';c.font='600 '+clamp(r*.83,8,13)+'px '+sans;c.fillText(String(n.name).split(/\s/).slice(0,2).map(s=>s[0]).join(''),s.x,s.y+.5);}}
        const sceneActor=!focused && this.sceneActors?.has(n.id);
        if(v.halo){c.beginPath();c.arc(s.x,s.y,r+v.ringPad,0,TAU);c.lineWidth=1;c.strokeStyle=(palette.halo ?? '#c6b5fb');c.stroke();}
        if(hot||selected)this.nodeHits.push({x:s.x,y:s.y,r,outerR:v.outerR,n});
        if(selected||near||emphasis.has(n.id)||sceneActor||smallScope&&hot||(detail&&hot&&inLocal&&(!focused)&&(z>3||deg>6||this.group===n.group)))labels.push(v);
      }
      c.globalAlpha=1;c.textBaseline='middle';
      let occupied=[];
      for(const g of this.zones.values()){
        const zone=screenZones.get(g.d),p={x:zone.x,y:zone.y},rx=zone.rx,ry=zone.ry;
        if(!vis(p.x,p.y,Math.max(rx,ry)+50))continue;
        const compact=this.w<550 || (area.w<1080 && this.zones.size>10),y=p.y-ry-6;
        let x=p.x;
        const emblem=groupDetails.get(g.d);
        const caption=(compact&&z<1.25 ? emblem?.short : null) ?? emblem?.name ?? String(g.d);
        const sz=clamp(Math.round(9.8+Math.min(rx*.015,3)),10,14);
        if(emblem?.path && typeof Path2D!=='undefined' && !this.emblemPaths.has(g.d))this.emblemPaths.set(g.d,new Path2D(emblem.path));
        const path=this.emblemPaths.get(g.d);
        c.font='600 '+sz+'px '+sans;
        const text=caption.toUpperCase()+' · '+g.nodes.length,tw=c.measureText(text).width;
        let icon=path?sz+4:0,gap=path?4:0,width=tw+icon+gap;
        if (g.parentFrame) {
          const frame = g.parentFrame, corner = this.screen(frame);
          let left = corner.x + 3, right = corner.x + frame.w * k - 3;
          // Label type stays readable through zoom. Reserve a screen-space slot
          // between adjacent labels and inside the parent border.
          for (const id of frame.family.groups) {
            const peer = screenZones.get(id);
            if (!peer || id === g.d || Math.abs(peer.y - peer.ry - 6 - y) > 18) continue;
            const midpoint = (peer.x + p.x) / 2;
            if (peer.x < p.x) left = Math.max(left, midpoint + 1);
            if (peer.x > p.x) right = Math.min(right, midpoint - 1);
          }
          const capacity = Math.max(1, right - left - 6);
          if (width > capacity) { icon = 0; gap = 0; width = Math.min(tw, capacity); }
          x = clamp(x, left + width / 2 + 3, right - width / 2 - 3);
        }
        const box={x:x-width/2-3,y:y-(icon||sz)*.57,w:width+6,h:(icon||sz)*1.14};
        if(vis(x,y,width)){
          c.globalAlpha=this.group!==null&&this.group!==g.d?.6:1;
          c.fillStyle=(palette.groupLabel ?? '#171d30');c.fillRect(box.x,box.y,box.w,box.h);c.fillStyle=colorOf(g.d);
          if(icon){
            c.save();c.translate(x-width/2,y-icon/2);c.scale(icon/24,icon/24);c.strokeStyle=colorOf(g.d);c.lineWidth=1.65;c.lineCap='round';c.lineJoin='round';c.stroke(path);c.restore();
          }
          c.textAlign='left';c.fillText(text,x-width/2+icon+gap,y,width-icon-gap);occupied.push(box);
        }
        this.zoneHits.push({g,x,y,w:width+9,h:20,center:p,rx,ry});
      }
      c.globalAlpha=1;
      const sceneScore=v=>!focused?(this.sceneActors?.get(v.n.id)||0):0;
      labels.sort((a,b)=>Number(emphasis.has(b.n.id))-Number(emphasis.has(a.n.id))||b.selected-a.selected||b.near-a.near||sceneScore(b)-sceneScore(a)||b.deg-a.deg);
      let sceneLabels=0;
      for(const v of labels){
        const {s,n,r,selected,near}=v;const isScene=sceneScore(v)>0,isEndpoint=emphasis.has(n.id);
        if(!isEndpoint&&!detail&&isScene&&sceneLabels>=(this.w<550?5:8))continue;
        const sz=selected?16:isEndpoint?14:isScene?12:focused?12:11;const desc=displayName(n.name);c.font=selected?'600 '+sz+'px '+display:sz+'px '+sans;const tw=c.measureText(desc).width;let x=s.x;
        const above=pairCenter && s.y<pairCenter.y;
        let y=above?s.y-r-sz*.7-3:s.y+r+sz*.77+3;
        if(isEndpoint && tw+10<area.w)x=clamp(x,area.x+tw/2+5,area.x+area.w-tw/2-5);
        let box={x:x-tw/2-3,y:y-sz*.65,w:tw+6,h:sz+4};
        const overlap=b=>occupied.some(a=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y);
        if(!selected&&overlap(box)){
          y=above?s.y+r+sz*.77+3:s.y-r-sz*.7-3;box.y=y-sz*.65;
          if(overlap(box)&&(isScene||isEndpoint||smallScope)){
            const sx=s.x,sy=s.y;let found=false;
            for(const hop of [16,31,45]){for(const sign of [1,-1]){
              const tx=isEndpoint&&tw+12<area.w?clamp(sx+sign*(r+tw/2+6),area.x+tw/2+6,area.x+area.w-tw/2-6):clamp(sx+sign*(r+tw/2+6),tw/2+6,this.w-tw/2-6);
              for(const dy of [0,-hop,hop]){
                const ty=sy+dy,b={x:tx-tw/2-3,y:ty-sz*.65,w:tw+6,h:sz+4};
                if(overlap(b))continue;
                x=tx;y=ty;box=b;found=true;break;
              }
              if(found)break;
            }if(found)break;}
            if(found){c.strokeStyle=(palette.leader ?? '#b7a9e3');c.lineWidth=.8;c.beginPath();c.moveTo(sx,sy);c.lineTo(x,y);c.stroke();}
          }
          if(overlap(box)&&!isEndpoint)continue;
        }
        if(isScene)sceneLabels++;
        if(!selected&&focused&&!near&&!isEndpoint&&!smallScope)continue;
        occupied.push(box);c.textAlign='center';c.lineJoin='round';c.lineWidth=4;c.strokeStyle=(palette.outline ?? '#151b30f2');c.strokeText(desc,x,y);c.fillStyle=selected||isScene||isEndpoint?(palette.highlight ?? '#f0e9ff'):(palette.text ?? '#e4e9f8');c.fillText(desc,x,y);
      }
      captions.sort((a,b)=>Number(b.highlighted)-Number(a.highlighted)||Number(b.picked)-Number(a.picked)||b.width-a.width);
      for(const row of captions){
        const {e,p,mid,q,picked}=row;
        if(!picked && this.ties.size>10&&occupied.filter(o=>o.caption).length>=4)continue;
        const text=e.label||'';c.font='11px '+sans;const width=c.measureText(text).width+8;
        if(!text||!pairCenter&&width>Math.hypot(p.x-q.x,p.y-q.y)*.86)continue;
        let center,box;
        const slots=picked||sparseTies?[.54,.38,.69,.27,.79]:[.54];
        for(const t of slots){
          const pt=at(p,mid,q,t),candidate={x:pt.x-width/2,y:pt.y-8,w:width,h:16,caption:true};
          if(occupied.some(o=>o.x<candidate.x+candidate.w&&o.x+o.w>candidate.x&&o.y<candidate.y+candidate.h&&o.y+o.h>candidate.y))continue;
          center=pt;box=candidate;break;
        }
        if(!box)continue;
        occupied.push(box);c.fillStyle=(palette.labelBox ?? '#191e32ed');c.beginPath();if(c.roundRect)c.roundRect(box.x,box.y,box.w,box.h,4);else c.rect(box.x,box.y,box.w,box.h);c.fill();
        c.fillStyle=e.color||(palette.edgeLabel ?? '#e1e9fa');c.textAlign='center';c.fillText(text,center.x,center.y);this.edgeHits.push({e,box});
      }
      c.globalAlpha=1;const viewLevel=Math.round(z*10)/10;if(viewLevel!==this.viewLevel){this.viewLevel=viewLevel;this.options.onView?.(viewLevel);}
      this.flowLayer.setGeometry(flowGroups);
      if(this.motion||t<1)this.request();
    }
    hit(x,y){
      let node=null,best=Infinity;
      for(const v of this.nodeHits){const d=Math.hypot(x-v.x,y-v.y);const min=this.focus?13:Math.min(10,4+this.camera.k*2);if(d<=Math.max(v.r+4,min)&&d<best){best=d;node=v.n;}}
      if(node)return{kind:'node',value:node.id};
      for(const z of this.zoneHits){if(Math.abs(x-z.x)<=z.w/2&&Math.abs(y-z.y)<12)return{kind:'group',value:z.g.d};}
      let edge=null, selected=false;
      const radius=this.focus?9:5;
      best=radius;
      for(const hit of this.edgeHits){
        if(hit.box){
          const b=hit.box;
          if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)return{kind:'edge',value:hit.e};
          continue;
        }
        const {p,mid,q,e}=hit;
        const detail=e.pairId!=null;
        if(selected&&!detail)continue;
        const limit=detail&&!selected?radius:best;
        if(x<Math.min(p.x,mid.x,q.x)-limit||x>Math.max(p.x,mid.x,q.x)+limit||
          y<Math.min(p.y,mid.y,q.y)-limit||y>Math.max(p.y,mid.y,q.y)+limit)continue;
        let last=p,distance=limit;
        for(let i=1;i<=8;i++){
          const point=at(p,mid,q,i/8);
          distance=Math.min(distance,distSegment(x,y,last,point));
          last=point;
        }
        if(distance<limit){best=distance;edge=e;selected=detail;}
      }
      if(edge)return{kind:'edge',value:edge};
      for(const z of this.zoneHits){if(((x-z.center.x)/z.rx)**2+((y-z.center.y)/z.ry)**2<1)return{kind:'group',value:z.g.d};}
      return null;
    }
    input(){
      const canvas=this.canvas,local=e=>{const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
      const pair=()=>{const [a,b]=this.pointers.values();return{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};};
      const zoomAt=(oldPoint,newPoint,k)=>{const p=this.worldAt(oldPoint.x,oldPoint.y);this.camera.k=clamp(k,this.fitScale*.68,Math.max(8,this.fitScale*22));const q=this.worldAt(newPoint.x,newPoint.y);this.camera.x+=p.x-q.x;this.camera.y+=p.y-q.y;this.request();};
      this.bind(canvas,'pointerdown',e=>{if(e.button!==0&&e.pointerType!=='touch')return;this.motion=null;const p=local(e);this.pointers.set(e.pointerId,p);canvas.setPointerCapture?.(e.pointerId);this.start=p;this.dragged=this.pointers.size>1;this.multi=this.pointers.size>1;canvas.style.cursor='grabbing';});
      this.bind(canvas,'pointermove',e=>{const p=local(e);if(!this.pointers.has(e.pointerId)){if(e.pointerType==='mouse')canvas.style.cursor=this.hit(p.x,p.y)?'pointer':'grab';return;}
        const old=this.pointers.get(e.pointerId),prevPair=this.pointers.size>=2?pair():null;this.pointers.set(e.pointerId,p);
        if(prevPair){const next=pair();this.multi=true;this.dragged=true;this.userMoved=true;zoomAt(prevPair,next,this.camera.k*next.d/Math.max(1,prevPair.d));}
        else {if(Math.hypot(p.x-this.start.x,p.y-this.start.y)>4)this.dragged=true;if(this.dragged){this.userMoved=true;this.camera.x-=(p.x-old.x)/this.camera.k;this.camera.y-=(p.y-old.y)/this.camera.k;this.request();}}
      });
      const up=(e,cancel)=>{if(!this.pointers.has(e.pointerId))return;const p=local(e);this.pointers.delete(e.pointerId);if(!cancel&&!this.multi&&!this.dragged){const h=this.hit(p.x,p.y);if(h){if(h.kind==='node')this.options.onNode?.(h.value);else if(h.kind==='group')this.options.onGroup?.(h.value);else this.options.onEdge?.(h.value);}
        else if(this.lastTap&&performance.now()-this.lastTap.time<380&&Math.hypot(this.lastTap.x-p.x,this.lastTap.y-p.y)<32){this.userMoved=true;zoomAt(p,p,this.camera.k*1.65);this.lastTap=null;}else this.lastTap={...p,time:performance.now()};}
        if(!this.pointers.size){canvas.style.cursor='grab';this.multi=false;this.dragged=false;}else this.start=[...this.pointers.values()][0];
      };
      this.bind(canvas,'pointerup',e=>up(e,false));this.bind(canvas,'pointercancel',e=>up(e,true));this.bind(canvas,'lostpointercapture',e=>{if(this.pointers.has(e.pointerId))up(e,true);});
      this.bind(canvas,'wheel',e=>{e.preventDefault();this.motion=null;this.userMoved=true;const p=local(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.h:1);zoomAt(p,p,this.camera.k*Math.exp(-clamp(delta,-160,160)*.0024));},{passive:false});
      this.bind(canvas,'keydown',e=>{const step=60/this.camera.k;if(e.key==='+'||e.key==='=')this.zoomBy(1.25);else if(e.key==='-')this.zoomBy(.8);else if(e.key==='Home')this.fit();else if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)){this.motion=null;this.userMoved=true;this.camera.x+=e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0;this.camera.y+=e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0;this.request();}else return;e.preventDefault();});
    }
    destroy(){this.flowLayer.destroy();this.observer.disconnect();this.listeners.forEach(fn=>fn());cancelAnimationFrame(this.frame);for(const im of this.images.values())im.onload=null;this.images.clear();}
  }
  Object.assign(Universe, {pairId, bundleEdges, relationshipRows});
  window.Universe=Universe;
})();
