const atlas = window.AtlasWorld;
const {nodes, records, chapters, bios = {}} = atlas;
const roster=Object.keys(nodes).sort((a,b)=>a.localeCompare(b));
// Records carry their narrative stop and whether the timing is contextual.
const storyStops = atlas.stops.map((stop, i) => ({
  ...stop, index: i + 1, records: records.filter(r => r[4] === i + 1)
}));

function buildFrame(beat) {
  const stop = storyStops[beat - 1];
  const rows = stop ? records.filter(r => Number(r[2]) === stop.era && r[4] <= beat) : records;
  const pairs = new Map();
  for (const row of rows) {
    const key = JSON.stringify(row.slice(0, 2).sort());
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(row);
  }
  const edges = [];
  for (const pairRows of pairs.values()) {
    // Recency breaks ties when one direction has evidence in several categories.
    const ordered = pairRows.slice().sort((a,b) => b[4]-a[4] || Number(a[5])-Number(b[5]));
    edges.push(...AtlasRelations.pair(ordered[0][0], ordered[0][1], ordered));
  }
  return AtlasFilters.indexEdges(edges, nodes, beat);
}
const frames = [buildFrame(0), ...storyStops.map(s => buildFrame(s.index))];
const groups = atlas.groups.map(group => group.id);
const groupDetails = new Map(atlas.groups.map(group => [group.id, group]));
const groupName = id => groupDetails.get(id).name;
const groupParents = atlas.groupParents ?? [];
const parentByGroup = new Map();
for (const parent of groupParents) {
  for (const id of parent.groups) parentByGroup.set(id, parent);
}
const groupSections = [
  ...groupParents.map(parent => ({ name:parent.name, groups:parent.groups })),
  { name:groupParents.length ? 'Other ' + atlas.groupPlural.toLowerCase() : '', groups:groups.filter(id => !parentByGroup.has(id)) }
].filter(section => section.groups.length);
const portraitPath = (name, era) => atlas.portrait?.(name, era) ?? null;
const portraitsByEra = chapters.map((_, era) =>
  Object.fromEntries(roster.map(name => [name, portraitPath(name, era)]))
);
const graphNodes = roster.map(id => ({id, name:id, group:nodes[id], portrait:portraitPath(id,0)}));
const searchText = text => String(text).normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,'').trim();
const characterTerms = new Map(roster.map(name => [
  name, [name, ...(atlas.aliases?.[name] ?? [])].map(searchText)
]));
let universe, playClock, motionPreference, dragStart = null;
const beatDuration = 3400;

const GroupEmblem = {
  props: { group: { type: [Number, String], required: true } },
  computed: {
    path() { return groupDetails.get(this.group).path; }
  },
  template: '<svg class="group-emblem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path :d="path"/></svg>'
};

Vue.createApp({
  components: { GroupEmblem },
  data() {
    return {
      atlas, rosterSize:roster.length, chapters, nodes, storyStops:Vue.markRaw(storyStops), timeValue:0, legend:AtlasRelations.legend, focus:null, group:null, edge:null,
      relationshipId:null, playing:false, trail:[], sheet:'', query:'', full:false, fullSupported:false,
      groups, groupSections, filters:AtlasFilters.createDefaults(), flowEnabled:true, reduceMotion:false,
      announce:atlas.allLabel
    };
  },
  computed: {
    currentBeat() { return Math.round(this.timeValue); },
    storyStop() { return storyStops[this.currentBeat - 1] || null; },
    era() { return this.storyStop?.era || 0; },
    frameAt() {
      const filters = this.filters;
      // The inspector can request historical records without changing the map's story time.
      const cache = new Map();
      return beat => {
        if (!cache.has(beat)) cache.set(beat, Vue.markRaw(AtlasFilters.project(frames[beat], filters, nodes, beat)));
        return cache.get(beat);
      };
    },
    visibleFrame() { return this.frameAt(this.currentBeat); },
    visiblePairs() { return Vue.markRaw(Universe.bundleEdges(this.visibleFrame.edges)); },
    relationshipRows() { return this.edge ? Universe.relationshipRows(this.edge) : []; },
    visiblePeopleCount() { return this.visibleFrame.nodeIds?.size ?? roster.length; },
    visibleEdgeCount() { return this.visiblePairs.size; },
    visibleSummary() {
      const people = this.visiblePeopleCount, ties = this.visibleEdgeCount;
      if (!people) return 'No matching connections';
      return people + (people === 1 ? ' character · ' : ' characters · ') + ties + (ties === 1 ? ' tie' : ' ties');
    },
    filterCount() {
      const f = this.filters;
      return Number(f.categories.length > 0) + Number(f.direction !== 'all') +
        Number(f.geography !== 'all') + Number(f.group !== null) + Number(!!f.isolate);
    },
    selectionScope() {
      if (this.edge) return {kind:'pair', id:this.edge.id, label:this.edge.source + (this.edge.mutual?' ↔ ':' → ') + this.edge.target};
      if (this.focus) return {kind:'person', id:this.focus, label:this.focus};
      if (this.group !== null) return {kind:'group', id:this.group, label:groupName(this.group)};
      return null;
    },
    canIsolate() {
      const scope = this.selectionScope, isolated = this.filters.isolate;
      return !!scope && (scope.kind !== isolated?.kind || scope.id !== isolated?.id);
    },
    isolationLabel() { return this.filters.isolate?.label || ''; },
    filterStatus() {
      const f = this.filters, parts = [];
      if (f.isolate) parts.push(this.isolationLabel);
      if (f.group !== null) parts.push(groupName(f.group));
      if (f.categories.length) parts.push(f.categories.join(' + '));
      if (f.geography !== 'all') parts.push(f.geography === 'cross' ? 'Cross-'+atlas.groupLabel.toLowerCase() : 'Within '+atlas.groupLabel.toLowerCase());
      if (f.direction !== 'all') parts.push(f.direction === 'one' ? 'One-way' : 'Two-way');
      return parts.join(' · ');
    },
    visibleGroups() {
      return this.visibleFrame.nodeIds ? new Set(Array.from(this.visibleFrame.nodeIds, n => nodes[n])) : null;
    },
    beatEvents() { return this.visibleFrame.events; },
    personHistory() {
      if (!this.focus) return [];
      return storyStops.filter(s => this.frameAt(s.index).events.some(e => e.source === this.focus || e.target === this.focus));
    },
    neighbors() {
      if (!this.focus) return [];
      const pairs = new Set((this.visibleFrame.incident.get(this.focus)||[]).map(Universe.pairId));
      return [...pairs].map(id => {
        const edge = this.visiblePairs.get(id);
        const n = edge.source === this.focus ? edge.target : edge.source;
        const arrow = edge.mutual ? '↔' : edge.source === this.focus ? '→' : '←';
        return {n, edge, label:arrow+' '+edge.label};
      }).sort((a,b) => b.edge.weight-a.edge.weight || a.n.localeCompare(b.n));
    },
    groupRoster() {
      if (this.group === null) return [];
      const frame = this.visibleFrame;
      return roster.filter(n => nodes[n] === this.group && (frame.nodeIds?.has(n) || frame.incident.get(n).length));
    },
    matches() {
      const term = searchText(this.query);
      const visible = this.visibleFrame.nodeIds;
      return roster.filter(n => (!visible || visible.has(n)) && characterTerms.get(n).some(value => value.includes(term)));
    },
    matchingGroupSections() {
      const term = searchText(this.query);
      return groupSections.map(section => {
        const parentMatch = searchText(section.name).includes(term);
        const matches = section.groups.filter(id => {
          if (this.visibleGroups && !this.visibleGroups.has(id)) return false;
          const { name, industry = '', label = '', short = '' } = groupDetails.get(id);
          return parentMatch || [name, industry, label, short].some(text => searchText(text).includes(term));
        });
        return { name:section.name, groups:matches };
      }).filter(section => section.groups.length);
    },
    pairHistory() {
      if (!this.edge) return [];
      const {source,target} = this.edge;
      const idSet = new Set([source,target]);
      return storyStops.map(s => ({
        index:s.index, era:s.era, name:chapters[s.era].short + ' · ' + s.title,
        events:this.frameAt(s.index).events.filter(ev => idSet.has(ev.source) && idSet.has(ev.target))
      })).filter(section => section.events.length);

    }
  },
  methods: {
    recordStop(row) { return row[4]; },
    recordContext(row) { return row[5]; },
    groupId(value) { return groups.find(id => String(id) === value) ?? null; },
    emblem(d) { return groupDetails.get(d); },
    parentOfGroup(id) { return parentByGroup.get(id); },
    groupName, groupOf(n) { return nodes[n]; },
    bio(n) {return bios[n] || '';},
    portrait(n) {return portraitPath(n,this.era);},
    remember() {
      this.trail.push({timeValue:this.timeValue,focus:this.focus,group:this.group,edge:this.edge,relationshipId:this.relationshipId,filters:this.filters});
      if (this.trail.length>80) this.trail.shift();
    },
    render(camera, fit=false) {
      this.$nextTick(() => {
        universe.setView({
        era:this.era,time:this.currentBeat,focus:this.focus,group:this.group,edgeId:this.edge?.id||null,
        edges:this.visibleFrame.edges,pairs:this.visiblePairs,relationshipId:this.relationshipId,
        nodeIds:this.visibleFrame.nodeIds,portraits:portraitsByEra[this.era]
        },{camera});
        if(fit) universe.fit();
      });
      this.announce = [this.focus || (this.group!==null ? groupName(this.group) : atlas.setting),chapters[this.era].short].join(', ');
    },
    stop() {
      cancelAnimationFrame(playClock);
      this.playing=false;
    },
    selectPerson(id) {
      if (!Object.hasOwn(nodes,id)) return;
      this.closeSheet();this.stop();
      if (this.focus!==id || this.edge) this.remember();
      this.focus=id;this.edge=null;this.group=null;
      this.render(true);
    },
    selectGroup(d) {
      if (!groups.includes(d)) return;
      this.closeSheet();this.stop();this.remember();
      this.group=d;this.focus=null;this.edge=null;
      this.render(true);
    },
    openEdge(edge, record = null) {
      const visible = edge && this.visiblePairs.get(edge.pairId ?? Universe.pairId(edge));
      if (!visible) return;
      const rows = Universe.relationshipRows(visible);
      const selectedRow = edge.pairId ? edge : rows.find(row => row.records.includes(record));
      const relationshipId = selectedRow?.id ?? (rows.length === 1 ? rows[0].id : null);
      if (this.edge === visible && this.relationshipId === relationshipId) return;
      const framePair = this.edge?.id !== visible.id;
      this.stop();this.remember();this.edge=Vue.markRaw(visible);this.relationshipId=relationshipId;
      this.render(framePair);
      if (relationshipId) this.$nextTick(() => {
        this.$refs.inspector?.querySelector('.predicate-choice[aria-expanded="true"]')?.scrollIntoView({block:'nearest'});
      });
      this.announce=visible.source+' and '+visible.target+', '+visible.label;
    },
    toggleRelationship(row) {
      if (this.relationshipId !== row.id) { this.openEdge(row); return; }
      this.relationshipId = null;
      this.render(false);
    },
    clearSelection() {
      this.stop();
      if(this.edge) {this.edge=null;this.render(true);return;}
      this.focus=null;this.group=null;
      this.render(false);
    },
    fitAll() {
      this.closeSheet();this.stop();this.remember();
      this.timeValue=0;this.focus=null;this.group=null;this.edge=null;
      this.filters=AtlasFilters.createDefaults();
      this.render(false,true);
    },
    zoom(factor) {universe.zoomBy(factor);},
    back() {
      this.closeSheet();this.stop();
      const last=this.trail.pop();
      if (!last) return;
      Object.assign(this,last);
      this.reconcileSelection();
      this.render(true,this.focus===null&&this.group===null&&!this.edge);
    },
    setTime(value) {
      if (!Number.isFinite(value)) return;
      const before = this.currentBeat;
      this.timeValue = Math.max(0, Math.min(storyStops.length, value));
      if (before === this.currentBeat) return;
      this.reconcileSelection();
      this.render(false);
    },
    goToStop(index) {
      this.stop();
      if (index !== this.timeValue) this.remember();
      this.setTime(index);
    },
    // One drag creates one Back entry, even when it crosses many scenes.
    startScrub() {
      this.stop();
      if (dragStart === null) dragStart = this.timeValue;
    },
    scrub(value) {
      this.stop();
      if (dragStart === null) dragStart = this.timeValue;
      if (dragStart !== false && value !== dragStart) {
        this.remember();
        dragStart = false;
      }
      this.setTime(value);
    },
    finishScrub() {
      if (dragStart === null) return;
      dragStart = null;
      this.setTime(this.currentBeat);
    },
    stepTime(delta) {
      this.goToStop(Math.max(0, Math.min(storyStops.length, this.currentBeat + delta)));
    },
    togglePlay() {
      if (this.playing) { this.stop(); return; }
      this.remember();
      if (!this.currentBeat || this.currentBeat === storyStops.length) this.setTime(1);
      const start = performance.now(), origin = this.timeValue;
      this.playing = true;
      const advance = now => {
        if (!this.playing) return;
        this.setTime(origin + (now - start) / beatDuration);
        if (this.timeValue >= storyStops.length) this.stop();
        else playClock = requestAnimationFrame(advance);
      };
      playClock = requestAnimationFrame(advance);
    },
    showSheet(kind, query = '') {
      if (kind !== 'filters') this.stop();
      this.query=query;this.sheet=kind;
      this.$nextTick(()=>{
        const dialog=this.$refs.sheetDialog;
        if(!dialog.open)dialog.showModal();
        if(kind==='search')this.$refs.searchInput?.focus();
      });
    },
    reconcileSelection() {
      const frame = this.visibleFrame;
      if (this.edge) {
        this.edge = this.visiblePairs.get(this.edge.id) || null;
        if (this.relationshipId && !this.relationshipRows.some(row => row.id === this.relationshipId)) this.relationshipId = null;
      }
      if (!frame.nodeIds) return;
      if (this.focus && !frame.nodeIds.has(this.focus)) this.focus = null;
      if (this.group !== null && !this.visibleGroups.has(this.group)) this.group = null;
    },
    applyFilters(next, fitSubset=false) {
      this.remember();
      this.filters = next;
      if (fitSubset) {
        this.focus = null;
        this.edge = null;
        this.group = null;
      } else {
        this.reconcileSelection();
      }
      this.render(true);
    },
    setFilter(key, value) {
      if (key === 'categories') {
        if (value.length === this.filters.categories.length && value.every(v => this.filters.categories.includes(v))) return;
      } else if (this.filters[key] === value) return;
      this.applyFilters({...this.filters, [key]:value});
    },
    toggleCategory(name) {
      const current = this.filters.categories;
      this.setFilter('categories', current.includes(name) ? current.filter(v => v !== name) : [...current, name]);
    },
    isolateSelection() {
      if (!this.canIsolate) return;
      this.applyFilters({...this.filters, isolate:this.selectionScope}, true);
      this.$nextTick(() => this.$refs.filterReadout?.focus({preventScroll:true}));
    },
    clearIsolation() { this.setFilter('isolate', null); },
    clearFilters() {
      if (!this.filterCount) return;
      this.applyFilters(AtlasFilters.createDefaults(), true);
      if (!this.sheet) this.$nextTick(() => this.$refs.filterLauncher?.focus({preventScroll:true}));
    },
    openFilters() { this.showSheet('filters'); },
    updateMotionPreference() {
      this.reduceMotion = !!motionPreference?.matches;
      universe?.setFlowEnabled?.(this.flowEnabled && !this.reduceMotion);
    },
    toggleFlow() {
      if (this.reduceMotion) return;
      this.flowEnabled = !this.flowEnabled;
      this.updateMotionPreference();
    },
    openSearch() {this.showSheet('search');},
    openGuide() {this.showSheet('guide');},
    closeSheet() {
      if(this.$refs.sheetDialog?.open)this.$refs.sheetDialog.close();
      this.sheet='';
    },
    syncFullscreen() {
      this.full=Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    },
    async toggleFullscreen() {
      try {
        if(this.full) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else {
          const root=document.documentElement;
          await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
        }
        this.syncFullscreen();
      } catch {
        this.openGuide();
      }
    },
    keys(event) {
      if(this.sheet || event.altKey || event.ctrlKey || event.metaKey || event.target?.matches('input,textarea'))return;
      if(event.key==='/'){event.preventDefault();this.openSearch();}
      if(event.key==='Escape'){this.clearSelection();}
    },
    visibility() {if(document.hidden)this.stop();}
  },
  mounted() {
    this.fullSupported=Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    this.syncFullscreen();
    document.addEventListener('fullscreenchange',this.syncFullscreen);
    document.addEventListener('webkitfullscreenchange',this.syncFullscreen);
    document.addEventListener('keydown',this.keys);
    document.addEventListener('visibilitychange',this.visibility);
    universe=new Universe(this.$refs.canvas,{
      nodes:graphNodes, edges:frames[0].edges,
      onNode:this.selectPerson,onGroup:this.selectGroup,onEdge:this.openEdge
    });
    motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionPreference.addEventListener?.('change',this.updateMotionPreference);
    this.updateMotionPreference();
    this.render(false,true);
  },
  beforeUnmount() {
    this.stop();universe?.destroy();
    motionPreference?.removeEventListener?.('change',this.updateMotionPreference);
    document.removeEventListener('keydown',this.keys);
    document.removeEventListener('fullscreenchange',this.syncFullscreen);
    document.removeEventListener('webkitfullscreenchange',this.syncFullscreen);
    document.removeEventListener('visibilitychange',this.visibility);
  }
}).mount('#app');
