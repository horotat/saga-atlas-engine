// Derive the same view model during CLI checks and in the browser. Keep the
// large searchable indices out of the serialised AtlasWorld inspection data.
(() => {
  'use strict';
  const world = window.AtlasWorld;
  const { politics: config, stops, nodes, elections, governments = [], rosters = {}, portfolios = {} } = world;
  const { partyIds, directory = {}, locale = 'en', memberAliases = {} } = config;
  const types = window.AtlasRules.categories;
  const check = (condition, message) => {
    if (!condition) throw new Error('Politics: ' + message);
  };
  const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const byName = new Intl.Collator(locale).compare;
  const group = id => world.groups.find(g => g.id === id);
  const known = name => Object.hasOwn(nodes, name);
  const indexed = n => Number.isInteger(n) && n > 0 && n <= stops.length;
  const dated = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const primary = partyIds.map(group);
  check(config.assembly?.trim(), 'set politics.assembly to a chamber name.');
  check(primary.every(Boolean) && new Set(partyIds).size === partyIds.length,
    'partyIds must be distinct group IDs in seat order.');
  check((config.institutionGroupIds ?? []).every(group), 'unknown institution group.');
  check((config.organizationNodes ?? []).every(known), 'unknown organisation node.');
  check(Array.isArray(elections) && elections.length, 'provide at least one election result.');
  check(stops.length, 'provide dated events.');
  const participants = stops.map(() => new Set());
  for (const [a, b, , , n] of world.records) participants[n-1].add(a).add(b);
  const events = stops.map((s, i) => {
    check(dated(s.date) && (!i || s.date >= stops[i-1].date), 'expected chronological ISO dates at stop ' + (i+1));
    check(types[s.kind] && s.title && s.source && s.sourceUrl && s.summary,
      'stop ' + (i+1) + ' needs a known kind, title, summary and source with URL.');
    const [when, ...title] = s.title.split(' · ');
    return { ...s, when: title.length ? when : s.date, heading: title.join(' · ') || s.title, index: i+1,
      key: normalize([s.date, s.title, s.summary, s.source, ...participants[i]].join(' ')) };
  });
  const presets = (config.presets ?? []).map(([title, ids]) => {
    check(title && ids.every(id => types[id]), 'unknown category in preset ' + title);
    return [title, ids.map(id => types[id][0])];
  });

  // Partition a semicircle into concentric rings proportional to arc length.
  // Cumulative rounding preserves the exact total as the chamber size changes.
  function chamber(size) {
    const rings = Math.max(1, Math.round(Math.sqrt(size / 4.3)));
    const radii = Array.from({length: rings}, (_, i) => rings === 1 ? 99 : 50 + 68*i/(rings-1));
    const sum = radii.reduce((a,b) => a+b, 0), points = [];
    let cumulative = 0;
    for (const r of radii) {
      cumulative += r;
      const n = Math.round(size*cumulative/sum) - points.length;
      for (let i=0; i<n; i++) {
        const theta = Math.PI*(i+0.5)/n;
        points.push({theta, x:(124-r*Math.cos(theta)).toFixed(2), y:(125-r*Math.sin(theta)).toFixed(2)});
      }
    }
    const radius = Math.min(7, 0.36*Math.PI*sum/size, 24/Math.max(1,rings-1));
    return { points: points.sort((a,b) => a.theta-b.theta), radius };
  }
  function checkIndex(row, i, rows, label) {
    check(indexed(row.index) && (!i || rows[i-1].index < row.index) &&
      (!row.date || stops[row.index-1].date === row.date), label + ' needs an ordered event index and matching date at row ' + (i+1));
  }
  const polls = elections.map((e, i) => {
    checkIndex(e,i,elections,'Election');
    check(e.year && e.url && e.seats?.length === primary.length && e.seats.every(n => Number.isSafeInteger(n) && n >= 0),
      'election ' + (i+1) + ' needs a year, URL and one nonnegative seat count per party.');
    const size = e.seats.reduce((a,b) => a+b, 0);
    check(size > 0 && size <= 100000, 'invalid chamber size at election ' + e.year);
    const threshold = e.threshold ?? Math.floor(size/2) + 1;
    check(Number.isInteger(threshold) && threshold > 0 && threshold <= size, 'invalid threshold at election ' + e.year);
    const { points, radius } = chamber(size);
    let offset = 0;
    const parties = primary.map((p,j) => {
      const count = e.seats[j], diff = i ? count - elections[i-1].seats[j] : 0;
      const seats = points.slice(offset,offset+count);
      offset += count;
      return {...p, count, points: seats, change: i ? (diff > 0 ? '+' : '') + diff : '–'};
    }).sort((a,b) => b.count-a.count);
    return {...e, parties, radius, size, threshold};
  });
  governments.forEach((g,i) => {
    checkIndex(g,i,governments,'Government');
    check(known(g.pm) && Array.isArray(g.coalition) && g.coalition.every(id => partyIds.includes(id)),
      'invalid head of government or cabinet party at stop ' + g.index);
  });
  const peers = Object.create(null);
  for (const [date, roster] of Object.entries(rosters)) {
    const event = events.find(s => s.kind === 'cabinet' && s.date === date);
    check(event && roster.every(([name]) => known(name)), 'cabinet roster needs a cabinet event and known people on ' + date);
    const names = new Set(roster.map(row => row[0]));
    for (const name of names) {
      const colleagues = peers[name] ??= Object.create(null);
      for (const other of names) if (other !== name) (colleagues[other] ??= []).push(event);
    }
  }
  const shared = Object.fromEntries(Object.entries(peers).map(([name,map]) => [name,
    Object.entries(map).sort((a,b) => b[1].length-a[1].length || byName(a[0],b[0]))]));
  for (const [name,roles] of Object.entries(portfolios)) {
    check(known(name) && roles.every(r => dated(r.date) && r.role && r.url), 'invalid portfolio for ' + name);
  }

  // IDs join ballots to profiles. A party at a vote may differ from the
  // profile party. Avoid joining a namesake to the graph on name alone.
  const membersById = new Map(), profiles = Object.create(null);
  check(!directory.asOf || dated(directory.asOf), 'directory.asOf must be an ISO date.');
  const people = (directory.members ?? []).map(m => {
    check(m.id && !membersById.has(m.id) && m.name && m.party && Array.isArray(m.roles),
      'invalid member or duplicate member ID ' + m.id);
    const serving = m.serving ?? m.roles.some(r => !r.to && !r.role.includes('on leave'));
    const matches = known(m.name) && (nodes[m.name] === m.party || nodes[m.name] === m.previousParty);
    const graph = Object.hasOwn(memberAliases,m.id) ? memberAliases[m.id] : matches ? m.name : null;
    const member = {...m, serving, graph, key:normalize(m.name+' '+(m.area ?? ''))};
    if (graph) {
      check(known(graph) && !profiles[graph], 'ambiguous profile for ' + graph + '. Resolve it with memberAliases.');
      profiles[graph] = member;
    }
    membersById.set(m.id,member);
    return member;
  });
  for (const id of Object.keys(memberAliases)) check(membersById.has(id), 'unknown member alias ID ' + id);
  const calls = Object.create(null);
  const choices = ['Yes','No','Abstain','Absent'];
  for (const [key,call] of Object.entries(directory.ballots ?? {})) {
    const index = Number(key), event = events[index-1], rows = [], seen = new Set();
    check(indexed(index) && String(index) === key && call.url && call.subject && call.rows?.length,
      'invalid ballot at event ' + key);
    for (const [id,party,vote] of call.rows) {
      const m = membersById.get(id);
      check(m && !seen.has(id) && party && choices.includes(vote), 'invalid or repeated vote for ' + id + ' at event ' + key);
      seen.add(id);
      rows.push({id, name:m.name, profileParty:m.party, search:normalize(m.name), party, vote});
      (m.ballots ??= []).unshift({index,title:event.title,party,vote});
    }
    const counts = choices.map(vote => ({vote,total:rows.filter(r => r.vote===vote).length}));
    calls[index] = {...event,subject:call.subject,url:call.url,counts,
      parties:[...new Set(rows.map(r => r.party))].sort(),rows:rows.sort((a,b) => byName(a.name,b.name))};
  }
  const ballots = Object.values(calls).reverse();
  const codes = [...new Set([...partyIds,...people.map(m => m.party)])];
  const colors = Object.fromEntries(codes.map(id => [id,group(id)?.color || '#c5c6cf']));
  const yearRange = [...new Set([stops[0].date.slice(0,4), stops.at(-1).date.slice(0,4)])].join(' – ');
  const asOf = directory.asOf && new Intl.DateTimeFormat('en-GB', {
    day:'numeric', month:'short', year:'numeric', timeZone:'UTC'
  }).format(new Date(directory.asOf));
  const view = window.AtlasPolitics = {
    assembly:config.assembly, period:config.period ?? yearRange, subtitle:config.subtitle ?? '',
    officeLabel:config.officeLabel ?? 'Prime minister', memberLabel:config.memberLabel ?? 'Members',
    directoryTitle:config.directoryTitle ?? 'Members & substitutes', directoryUrl:directory.url,
    hasMembers:!!people.length, asOf, types, presets, codes, colors, profiles, shared, portfolios,
    elections:polls, calls:Object.freeze(calls), ballots, ballotIndex:ballots[0]?.index,
    party:'', serving:false, eventType:'', newest:true, limit:100, voteParty:'', result:'', chosen:[],
    directory(search,party,serving) {
      const term=normalize(search);
      return people.filter(m => (!serving||m.serving) && (!party||m.party===party) && m.key.includes(term));
    },
    events(search,kind) {
      const term=normalize(search);
      const list=events.filter(e => (!kind||e.kind===kind) && e.key.includes(term));
      return this.newest ? list.reverse() : list;
    },
    voters(e,search,party,vote) {
      const term=normalize(search);
      return e.rows.filter(r => (!party||r.party===party) && (!vote||r.vote===vote) && r.search.includes(term));
    },
    election:beat => polls.findLast(e => !beat || e.index<=beat) ?? polls[0],
    government:beat => governments.findLast(g => !beat || g.index<=beat || (g===governments[0] && g.date===stops[beat-1]?.date)),
    toggle(id) {
      this.chosen = this.chosen.includes(id) ? this.chosen.filter(d => d!==id) : this.chosen.concat(id);
    },
    total(e) {
      return this.chosen.length ? e.parties.filter(p => this.chosen.includes(p.id)).reduce((n,p) => n+p.count,0) : e.size;
    },
    math(e) {
      const label = e.threshold===Math.floor(e.size/2)+1 ? 'a majority' : 'the threshold';
      if (!this.chosen.length) return e.threshold+' seats for '+label;
      const gap=this.total(e)-e.threshold;
      return gap<0 ? (-gap)+' short of '+label : gap===0 ? 'Exactly '+e.threshold+' seats' : gap+' above '+e.threshold+' seats';
    }
  };
  if (typeof document === 'undefined') return;
  const w = Object.assign(world,view), app = document.querySelector('#app');
  const marks = new Map(), originalPortrait = w.portrait;
  for (const p of primary) {
    const code = String(p.id);
    const badge = document.createElementNS('http://www.w3.org/2000/svg','svg');
    badge.setAttribute('xmlns',badge.namespaceURI);
    badge.setAttribute('width',100);
    badge.setAttribute('height',100);
    badge.innerHTML = '<rect width="100" height="100"/><text x="50" y="65" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" fill="#081526"/>';
    badge.firstChild.setAttribute('fill',p.color);
    badge.lastChild.setAttribute('font-size',Math.min(52,100/code.length));
    badge.lastChild.textContent = code;
    marks.set(p.name,'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(badge.outerHTML));
  }
  w.portrait = (name,era) => originalPortrait?.(name,era) ?? marks.get(name);
  // Adapt the unmounted Vue template only for opted-in worlds.
  function find(root,selector) {
    const direct=root.querySelector(selector);
    if(direct)return direct;
    for(const template of root.querySelectorAll('template')){
      const match=find(template.content,selector);
      if(match)return match;
    }
  }
  const nav=app.querySelector('#politics-nav'), seats=app.querySelector('#politics-seats'), sheets=app.querySelector('#politics-records');
  sheets.content.querySelector('template[v-if*="seats"]').content.querySelector('.seat-dialog').append(seats.content.cloneNode(true));
  const shell=app.querySelector('main');
  shell.append(nav.content, seats.content);
  app.querySelector('dialog').append(sheets.content);
  nav.remove();seats.remove();sheets.remove();
  app.querySelector('.brand p').textContent='{{atlas.period}}{{atlas.subtitle ? " · "+atlas.subtitle : ""}}';
  app.querySelector('.gesture-hint').remove();
  find(app,'.note-body .source-note').insertAdjacentHTML('beforebegin',`
    <button v-if="atlas.calls[currentBeat]" class="open-ballot" @click="atlas.ballotIndex=currentBeat;atlas.result='';atlas.voteParty='';showSheet('ballots')">See {{atlas.calls[currentBeat].rows.length}} individual votes →</button>`);
  app.querySelector('.chronology').insertAdjacentHTML('beforeend',`
    <div class="presets" v-if="atlas.presets.length" aria-label="Network views">
      <button v-for="[title,kinds] in atlas.presets" :aria-pressed="!kinds.length?!filterCount:JSON.stringify(kinds)===JSON.stringify(filters.categories)" @click="fitAll();if(kinds.length)setFilter('categories',kinds)">{{title}}</button>
    </div>`);
  app.querySelector('.readout > strong').textContent='{{filterCount?"Filtered network":"All connections"}}';
  app.querySelector('.beat-location span').textContent="{{storyStop?chapters[storyStop.era].short:storyStops.length+' events · '+atlas.period}}";
  find(app,'.person-info .bio').insertAdjacentHTML('afterend',`
    <div class="profile-actions">
      <button @click="atlas.eventType='';showSheet('events',focus)">Events &amp; sources →</button>
      <button v-if="atlas.profiles[focus]" @click="atlas.party=atlas.profiles[focus].party;atlas.serving=false;showSheet('members',atlas.profiles[focus].name)">Member records →</button>
      <button @click="atlas.origin=focus;atlas.pathPeriod=0;showSheet('paths')">Find a path →</button>
    </div>
    <details class="fold" v-if="atlas.portfolios[focus]"><summary>Cabinet roles<svg><use href="#i-chevron"/></svg></summary>
      <div class="row-scroll"><a class="role-link" v-for="r in atlas.portfolios[focus]" :href="r.url" target="_blank" rel="noopener">{{r.date}} · {{r.role}} ↗</a></div>
    </details>
    <details class="fold" v-if="atlas.shared[focus]"><summary>Cabinet colleagues · {{atlas.shared[focus].length}}<svg><use href="#i-chevron"/></svg></summary>
      <div class="row-scroll"><div class="colleague" v-for="[other,meetings] in atlas.shared[focus]">
        <button @click="fitAll();selectPerson(other)">{{other}}</button>
        <a v-for="s in meetings" :href="s.sourceUrl" target="_blank" rel="noopener" :title="s.title">{{s.date.slice(0,4)}} ↗</a>
      </div></div>
    </details>`);
  find(app,'.pair-evidence .fact .fact').insertAdjacentHTML('beforeend',`
    <a v-if="recordStop(e)" class="role-link" :href="storyStops[recordStop(e)-1].sourceUrl" target="_blank" rel="noopener">Read source ↗</a>`);
  const scope=find(app,'#scope');
  if(scope) find(app,'.guide-scroll').prepend(scope);
  for(const heading of find(app,'.guide-scroll').querySelectorAll('h3')){
    if(heading.textContent==='Story time'){
      heading.nextElementSibling.textContent='Each tick is a sourced event. Use the arrow keys to step, Home for the overview and End for the last event. Records accumulate within each period. Faded nodes can belong to other periods. Use Events to jump to a date or inspect a source. The seat chart shows the election result in effect at that point. The overview shows the latest result.';
    }
  }
  // Apply local terminology before Vue compiles its inline controls.
  const plainMap=[['Story time','Timeline'],['Story moments','Recorded events'],['story beat','event'],['characters','nodes'],['Characters','People and organisations'],['character','node'],['Character','Name'],['narrative relevance, including rivalry','the density and recency of indexed records'],['the whole universe','the full network'],['universe explorer','network explorer']];
  // Only rename the renderer's labels. Preserve guide text and user-supplied URLs.
  const relabel = text => plainMap.reduce((s,[from,to]) => s.replaceAll(from,to),text);
  function relabelControls(parent) {
    for (const child of parent.childNodes) {
      if (child.nodeType === 3) child.textContent = relabel(child.textContent);
      if (child.nodeType !== 1 || child.id === 'scope' || child.hasAttribute('v-pre')) continue;
      for (const attr of ['aria-label',':aria-label','title',':title','placeholder']) {
        if (child.hasAttribute(attr)) child.setAttribute(attr,relabel(child.getAttribute(attr)));
      }
      relabelControls(child.tagName==='TEMPLATE' ? child.content : child);
    }
  }
  relabelControls(app);
  for(const selector of ['.indicator-readout b','.filter-outcome output']){
    find(app,selector).textContent="{{visibleSummary.replace('characters','nodes').replace('character','node')}}";
  }
})();
