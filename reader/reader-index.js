(() => {
  'use strict';

  // Index only the supplied world. No DOM, network, or edition-specific lookups.
  const clean = value => String(value ?? '').normalize('NFD').toLowerCase()
    .replace(/[’‘'.\p{M}]/gu, '').replace(/\s+/gu, ' ').trim();
  const token = value => clean(value).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const check = (ok, message) => {
    if (!ok) throw new Error('Reader: ' + message);
  };
  const text = value => typeof value === 'string' && value.trim();
  const section = value => text(value) || Number.isSafeInteger(value) && value >= 0;
  const list = (value, label) => {
    check(value === undefined || Array.isArray(value), label + ' must be an array');
    return value ?? [];
  };
  function link(url) {
    if (url == null || url === '') return '';
    check(text(url) && !/[\x00-\x1f\\]/.test(url) &&
      /^(?:https?:\/\/[^/\s]+|[^:/?#]+(?:[/?#]|$)|\/(?!\/)|[?#])/i.test(url.trim()), 'invalid source URL');
    return url.trim();
  }
  function sectionsFor(stop, ordinal) {
    if (stop.sections !== undefined) {
      check(Array.isArray(stop.sections) && stop.sections.length && stop.sections.every(section),
        'invalid sections at ' + stop.title);
      return stop.sections;
    }
    const label = String(stop.citation ?? ordinal).trim();
    const range = /^(?:ch(?:apter)?\.?\s*)?(\d+)(?:\s*[-–—]\s*(\d+))?$/i.exec(label);
    if (!range) return [label];
    const start = Number(range[1]), end = Number(range[2] ?? start);
    check(section(start) && section(end) && end >= start && end - start < 10000,
      'invalid chapter range at ' + stop.title);
    return Array.from({length: end - start + 1}, (_, i) => start + i);
  }

  function create(world, rules) {
    const { chapters, stops, nodes, records, aliases = {}, readerOptions: options = {} } = world;
    check(options && typeof options === 'object' && !Array.isArray(options), 'expected readerOptions to be an object');
    const unit = options.unit ?? 'Book';
    check(['Book', 'Phase', 'Era', 'Part'].includes(unit), 'unknown index unit');
    const roster = Object.keys(nodes).sort((a,b) => a.localeCompare(b));
    const terms = new Map(), identities = new Map();
    for (const name of roster) {
      const spellings = [name, ...(Object.hasOwn(aliases, name) ? aliases[name] : [])];
      terms.set(name, clean(spellings.join(' ')));
      for (const spelling of spellings) {
        const key = clean(spelling);
        identities.set(key, identities.has(key) && identities.get(key) !== name ? null : name);
      }
    }

    const books = chapters.slice(1).map((chapter, i) => ({
      era: i + 1, title: chapter.title || chapter.short, short: chapter.short,
      number: chapter.number ?? i + 1, year: chapter.year ?? chapter.time,
      desc: chapter.desc, count: 0, first: null
    }));
    const byHash = new Map(), bySection = new Map(), repeats = new Map();
    const sectionKey = (era, part) => era + '/' + clean(part);
    const scenes = stops.map((stop, i) => {
      const book = books[stop.era - 1];
      check(book, 'unknown era at moment ' + (i + 1));
      book.first ??= i + 1;
      const ordinal = ++book.count;
      const citation = String(stop.citation ?? 'Ch. ' + ordinal);
      const base = 'book-' + token(book.number) + '-' + (token(citation) || ordinal);
      const order = (repeats.get(base) ?? 0) + 1;
      repeats.set(base, order);
      if (stop.id != null) check(section(stop.id) && token(stop.id), 'invalid scene id at ' + stop.title);
      const id = stop.id == null ? base + (order > 1 ? '-part-' + order : '') : token(stop.id);
      const hash = '#' + encodeURIComponent(id);
      check(!byHash.has(hash), 'duplicate scene address ' + hash);
      const scene = {...stop, index: i + 1, book, citation, hash, sections: sectionsFor(stop, ordinal),
        sourceUrl: link(stop.sourceUrl), cast: new Set(), actions: []};
      byHash.set(hash, scene);
      for (const part of scene.sections) {
        const key = sectionKey(stop.era, part);
        if (!bySection.has(key)) bySection.set(key, []);
        bySection.get(key).push(scene);
      }
      return scene;
    });
    for (const [a,b,,phrase,index] of records) {
      const scene = scenes[index - 1];
      check(scene, 'unknown moment ' + index);
      scene.cast.add(a).add(b);
      scene.actions.push(rules.definitions.get(phrase)?.label ?? phrase);
    }
    for (const s of scenes) {
      s.cast = [...s.cast];
      s.prose = clean([s.title, s.summary, ...s.actions].join(' '));
      s.search = [s.prose, clean(s.book.title), clean(s.citation), ...s.cast.map(n => terms.get(n))].join(' ');
    }
    // A subdivision can link to its opening scene without creating a new timeline era.
    for (const book of books) {
      book.shortcuts = list(chapters[book.era].shortcuts, 'shortcuts').map(item => {
        const scene = byHash.get('#' + encodeURIComponent(item?.id));
        check(text(item?.label) && scene?.era === book.era, 'invalid shortcut in ' + book.title);
        return { label: item.label, index: scene.index };
      });
    }

    const compare = (a,b) => a.name.localeCompare(b.name);
    const placeNames = new Set();
    const places = list(options.places, 'places').map(place => {
      check(text(place?.name) && !placeNames.has(place.name), 'missing or duplicate place name');
      placeNames.add(place.name);
      const { name, region = '', desc = '' } = place;
      const aliases = list(place.aliases, 'place aliases');
      check(aliases.every(text), 'invalid place alias at ' + name);
      const explicit = new Set(list(place.scenes, 'place scenes'));
      for (const index of explicit) {
        check(Number.isInteger(index) && scenes[index - 1], 'unknown moment ' + index + ' at ' + name);
      }
      const keys = [name, ...aliases].map(clean).filter(Boolean);
      const patterns = keys.map(key => new RegExp('(?:^|[^\\p{L}\\p{N}])' +
        key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'u'));
      const matches = scenes.filter(s => explicit.has(s.index) ||
        (place.autoMatch !== false && patterns.some(re => re.test(s.prose))));
      return {name, region, desc, url: link(place.url), matches, search: clean([region,...keys].join(' '))};
    }).sort(compare);

    const directory = list(options.directory, 'directory').map(entry => {
      check(text(entry?.name), 'missing directory name');
      const { name } = entry;
      const person = Object.hasOwn(entry, 'person') ? entry.person : identities.get(clean(name)) ?? null;
      check(person === null || Object.hasOwn(nodes,person), 'unknown profile for ' + name);
      const refs = list(entry.refs, 'refs').map(ref => {
        check(Number.isInteger(ref?.era) && books[ref.era-1] && section(ref.section),
          'invalid reference at ' + name);
        const pool = bySection.get(sectionKey(ref.era, ref.section)) ?? [];
        const match = pool.find(s => s.cast.includes(person)) || pool[0];
        const url = link(ref.url);
        check(match || url, 'reference has no scene or source for ' + name);
        return {book: books[ref.era - 1].title, index: match?.index, url, context: ref.context === true,
          section: typeof ref.section === 'number' ? 'Ch. ' + ref.section : ref.section};
      });
      return {name, person, refs, search: clean([name, terms.get(person)].join(' '))};
    });
    const represented = new Set(directory.map(row => row.person));
    for (const name of roster) {
      if (!represented.has(name)) directory.push({name, person:name, search:terms.get(name), refs:[]});
    }
    directory.sort(compare);

    const available = ['Books','Names','Places','Paths'];
    const tabs = options.tabs ?? available.filter(tab => tab !== 'Places' || places.length);
    check(Array.isArray(tabs) && tabs.length && tabs.length === new Set(tabs).size &&
      tabs.every(tab => available.includes(tab)), 'tabs must be a nonempty selection of Books, Names, Places and Paths');
    for (const key of ['start','end']) {
      if (options[key] != null) check(Object.hasOwn(nodes, options[key]), 'unknown ' + key + ' character');
    }
    const start = options.start ?? roster[0];
    const end = options.end ?? roster.find(name => name !== start) ?? start;
    const trace = tabs.includes('Paths') ? window.AtlasReaderPaths.createIndex(world, rules) : null;
    return {books: books.filter(b => b.count), scenes, places, directory, roster, terms, tabs, byHash, unit,
      clean, trace, start, end, note: options.note ?? 'Includes all scenes'};
  }
  window.AtlasReaderIndex = {create};
})();
