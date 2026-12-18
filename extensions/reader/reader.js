(() => {
  'use strict';
  const world = window.AtlasWorld;
  // Build and validate the same index in the CLI and the browser.
  const {books, scenes, places, directory, roster, terms, clean, trace,
    start, end, tabs, byHash, note, unit} = window.AtlasReaderIndex.create(world, window.AtlasRules);
  if (!window.Vue) return;
  const sectionName = world.readerOptions?.sectionName || 'chapter';

  const compact = () => window.matchMedia('(max-width: 979px), (max-height: 580px)').matches;
  const reader = {
    props:['beat','person','filtered'], emits:['pause','resize-map','jump','person','pair'],
    data() {
      return {expanded:!compact(),tab:tabs[0],volume:null,query:'',place:null,entry:null,limit:70,
        start,end,edit:'',lookup:'',mobile:compact()};
    },
    mounted(){
      this.onResize = () => {
        if(this.mobile === compact()) return;
        this.mobile = compact();
        this.expanded = !this.mobile;
        this.$emit('resize-map');
      };
      window.addEventListener('resize',this.onResize);
      this.followLink = () => {
        const scene = byHash.get(window.location.hash);
        if(scene) this.jump(scene.index);
        else if(!window.location.hash && this.beat) this.jump(0);
      };
      window.addEventListener('hashchange',this.followLink);
      this.$nextTick(this.followLink);
    },
    beforeUnmount(){
      window.removeEventListener('resize',this.onResize);
      window.removeEventListener('hashchange',this.followLink);
    },
    computed:{
      books:()=>books, scenes:()=>scenes, places:()=>places,
      tabs:()=>tabs, note:()=>note,
      unit:()=>unit, units:()=>unit.toLowerCase()+'s',
      searchLabel(){
        if(this.tab==='Places'&&!this.selected) return 'Search places or regions';
        return 'Search scenes, names, '+sectionName+'s';
      },
      otherNames(){return world.aliases?.[this.entry?.person]?.join(' · ')},
      referenceNote:()=>world.readerOptions?.referenceNote,
      footer(){
        if(this.filtered) return 'Index opens the unfiltered map';
        if(this.tab !== 'Books' || this.book || this.search) return this.note;
        return [books.length+' '+this.units,scenes.length+' scenes',this.total+' records',this.note].filter(Boolean).join(' · ');
      },
      total:()=>world.records.length.toLocaleString('en'),
      current(){return scenes[this.beat-1]},
      book(){return books.find(b=>b.era===this.volume)},
      selected(){return places.find(p=>p.name===this.place)},
      search(){return clean(this.query)},
      matches(){
        if (this.tab==='Paths'||this.tab==='Names') return [];
        const pool = this.selected ? this.selected.matches : this.book ? scenes.filter(s=>s.book===this.book) : scenes;
        const locator = this.search.match(/^([a-z]*)\s*(\d+)$/);
        if (locator && (!locator[1] || locator[1]===sectionName || (sectionName==='chapter' && locator[1]==='ch'))) {
          return pool.filter(s=>s.sections.some(part=>String(part)===locator[2]));
        }
        return this.search ? pool.filter(s=>s.search.includes(this.search)) : pool;
      },
      entries(){
        if(!this.search)return directory;
        const results=directory.filter(item=>item.search.includes(this.search));
        const score=item=>clean(item.name)===this.search?0:clean(item.name).startsWith(this.search)?1:2;
        return results.sort((a,b)=>score(a)-score(b));
      },
      mentions(){return this.entry?.refs || []},
      towns(){return places.filter(p=>p.search.includes(this.search))},
      people(){return roster.filter(n=>terms.get(n).includes(clean(this.lookup))).slice(0,40)},
      route(){return trace?.(this.start,this.end)}
    },
    watch:{
      beat(){
        const hash = this.current?.hash || '';
        if(window.location.hash!==hash && window.location.protocol!=='file:') {
          window.history.replaceState(null,'',window.location.pathname+window.location.search+hash);
        }
        if(this.tab !== 'Books' || this.search) return;
        if(!this.beat) {this.volume=null;return}
        this.volume=this.current.era;
        this.$nextTick(()=>this.$refs.list?.querySelector('[aria-current="step"]')?.scrollIntoView({block:'nearest'}));
      },
      query(){this.limit=70;this.top()}
    },
    methods:{
      profile(name){return world.bios?.[name] || ''},
      top(){this.$nextTick(()=>{if(this.$refs.list)this.$refs.list.scrollTop=0})},
      toggle(){this.expanded=!this.expanded; this.$emit('resize-map')},
      browse(tab){
        this.tab=tab; this.volume=null; this.place=null; this.entry=null; this.limit=70; this.query=''; this.edit=''; this.top();
        if(tab==='Paths' && this.person) {
          if(this.end===this.person) this.end=this.start!==this.person ? this.start : roster.find(n=>n!==this.person);
          this.start=this.person;
        }
      },
      jump(index){
        if(this.mobile) this.expanded=false;
        this.$emit('jump',index);
      },
      selectBook(b){this.volume=b.era;this.query='';this.top();if(!this.mobile)this.jump(b.first)},
      shortcut(select){
        const index=Number(select.value);
        select.selectedIndex=0;
        if(index){this.query='';this.jump(index)}
      },

      choosePlace(p){this.place=p.name;this.query='';this.top()},
      pick(which){this.edit=which;this.lookup='';this.$nextTick(()=>this.$refs.lookup.focus())},
      choose(n){this[this.edit]=n;this.edit='';this.top()},
      inspect(type,item){if(this.mobile)this.expanded=false;this.$emit(type,item)}
    },
    template:`
      <button v-if="!expanded" class="open-reader atlas-reader glass" @click="toggle" :aria-label="'Open '+unit.toLowerCase()+' index'">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg> Index
      </button>
      <aside v-else class="reader atlas-reader glass" aria-label="Reader’s index" @keydown.esc.stop="toggle">
        <div class="reader-tabs">
          <button v-for="t in tabs" :aria-pressed="tab===t" @click="browse(t)">{{t==='Books'?unit+'s':t}}</button>
          <button class="hide-reader" aria-label="Hide index" @click="toggle"><svg aria-hidden="true"><use href="#i-close"/></svg></button>
        </div>
        <template v-if="tab==='Names'">
          <button v-if="entry" class="up-link" @click="entry=null;top()"><svg aria-hidden="true"><use href="#i-chevron"/></svg> Back to names</button>
          <label v-else class="reader-search">
            <svg aria-hidden="true"><use href="#i-search"/></svg>
            <input type="search" v-model="query" @focus="$emit('pause')" placeholder="Name, alias or title" aria-label="Search all names">
          </label>
        </template>
        <template v-else-if="tab!=='Paths'">
          <button v-if="book||selected" class="up-link" @click="browse(tab)">
            <svg aria-hidden="true"><use href="#i-chevron"/></svg> All {{book?units:tab.toLowerCase()}}
          </button>
          <div class="reader-head" v-if="book||selected">
            <small>{{book ? (book.number ? unit+' '+book.number : 'Prequel')+(book.year?' · '+book.year:'') : selected.region}}</small>
            <h2>{{book ? book.title : selected.name}}</h2>
            <div class="reader-desc">{{book ? book.desc : selected.desc}}</div>
            <a v-if="selected?.url" :href="selected.url" target="_blank" rel="noopener">Place reference ↗</a>
          </div>
          <select v-if="book?.shortcuts.length" class="reader-shortcuts" aria-label="Jump to a section" @change="shortcut($event.target)">
            <option value="" disabled selected>Jump to…</option>
            <option v-for="item in book.shortcuts" :value="item.index">{{item.label}}</option>
          </select>
          <label class="reader-search">
            <svg aria-hidden="true"><use href="#i-search"/></svg>
            <input type="search" @focus="$emit('pause')" v-model="query" :placeholder="searchLabel" :aria-label="searchLabel">
          </label>
        </template>
        <div class="reader-list" ref="list">
          <template v-if="tab==='Books'&&!book&&!search">
            <button class="book-row overview" :aria-current="!beat?'page':null" @click="jump(0)">
              <svg aria-hidden="true"><use href="#i-all"/></svg>All {{units}} <small>{{scenes.length}}</small>
            </button>
            <button v-for="b in books" class="book-row" :aria-current="current?.era===b.era?'page':null" @click="selectBook(b)">
              <span>{{b.number ? String(b.number).padStart(2,'0') : 'P'}}</span>{{b.title}}<small>{{b.count}}</small>
            </button>
          </template>
          <template v-else-if="tab==='Names'">
            <div v-if="entry" class="name-detail">
              <h2>{{entry.name}}</h2>
              <div v-if="otherNames" class="reader-desc">{{otherNames}}</div>
              <button v-if="entry.person" class="on-map" @click="inspect('person',entry.person)">Find {{entry.person}} on the map ↗</button>
              <div v-if="entry.person" class="reader-desc">{{profile(entry.person)}}</div>
              <div v-if="entry.refs.length && referenceNote" class="reader-desc">{{referenceNote}}</div>
              <div class="mention" v-for="ref in mentions">
                <span>{{ref.book}}</span>
                <div><button v-if="ref.index" @click="jump(ref.index)">{{ref.section}} · {{ref.context?'Context':'Scene'}}</button><small v-else>{{ref.section}}</small>
                <a v-if="ref.url" :href="ref.url" target="_blank" rel="noopener">Source ↗</a></div>
              </div>
            </div>
            <template v-else>
              <small class="row-title">{{entries.length.toLocaleString('en')}} names &amp; titles</small>
              <div class="reader-message" v-if="!entries.length">No matches. Try a surname or a shorter spelling.</div>
              <button class="town-row" v-for="item in entries.slice(0,limit)" @click="entry=item;top()">
                <span>{{item.name}}</span><small v-if="item.person">Map</small>
              </button>
              <button v-if="entries.length>limit" class="up-link" @click="limit+=100">More names ↓</button>
            </template>
          </template>
          <template v-else-if="tab==='Places'&&!selected">
            <small class="row-title">{{towns.length}} {{towns.length===1?'place':'places'}}</small>
            <button class="town-row" v-for="p in towns" @click="choosePlace(p)">
              <span>{{p.name}}</span><small>{{p.region}}</small>
            </button>
            <div v-if="!towns.length" class="reader-message">Try a different spelling or region.</div>
          </template>
          <template v-else-if="tab==='Paths'">
            <div v-if="edit">
              <button class="up-link" @click="edit=''"><svg aria-hidden="true"><use href="#i-chevron"/></svg> Back to path</button>
              <label class="reader-search"><svg aria-hidden="true"><use href="#i-search"/></svg><input type="search" ref="lookup" aria-label="Look up a character" placeholder="Name or alias" v-model="lookup"></label>
              <button class="town-row" v-for="n in people" @click="choose(n)">{{n}}</button>
              <div v-if="!people.length" class="reader-message">No matching character.</div>
            </div>
            <div v-else class="path-body">
              <h2>Trace a connection</h2>
              <div class="reader-desc">Choose two people to find a shortest chain of relationships across all {{units}}.</div>
              <button v-for="side in ['start','end']" class="path-field" @click="pick(side)">
                <small>{{side==='start'?'From':'To'}}</small>{{side==='start'?start:end}}<svg aria-hidden="true"><use href="#i-chevron"/></svg>
              </button>
              <div class="reader-message" v-if="!route">No chain connects these two people in this index.</div>
              <div class="reader-message" v-else-if="!route.length">Choose two different people.</div>
              <template v-else>
                <small class="row-title">{{route.length}} {{route.length===1?'link':'links'}} · full series</small>
                <button class="person-node" @click="inspect('person',start)">{{start}}</button>
                <div v-for="link in route">
                  <div class="path-link">
                    <button @click="inspect('pair',link)">{{link.first}} {{link.both?'↔':'→'}} {{link.label}} {{link.last}}</button>
                    <button @click="jump(link.beat)">{{scenes[link.beat-1].book.short}} · {{scenes[link.beat-1].citation}} ↗</button>
                  </div>
                  <button class="person-node" @click="inspect('person',link.next)">{{link.next}}</button>
                </div>
              </template>
            </div>
          </template>
          <template v-else>
            <small class="row-title">{{matches.length}} {{matches.length===1?'scene':'scenes'}}{{selected?' linked to this place':''}}</small>
            <div v-if="!matches.length" class="reader-message">{{search?'No matching scenes. Try a shorter search.':'This geographical entry has no linked scenes.'}}</div>
            <div v-for="s in matches" :key="s.index" class="scene-row" :aria-current="s.index===beat?'step':null">
              <button @click="jump(s.index)">
                <small>{{book?'':s.book.short+' · '}}{{s.citation}}</small>{{s.title}}
              </button>
              <div class="scene-detail" v-if="s.index===beat">
                <div>{{s.summary}}</div>
                <button v-for="n in s.cast" @click="inspect('person',n)">{{n}}</button>
                <a v-if="s.sourceUrl" :href="s.sourceUrl" target="_blank" rel="noopener">Scene source ↗</a>
              </div>
            </div>
          </template>
        </div>
        <div class="reader-foot">{{footer}}</div>
      </aside>`
  };
  world.readerComponent = window.Vue.markRaw(reader);
})();
