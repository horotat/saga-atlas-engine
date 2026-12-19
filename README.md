# <img src="src/saga-atlas-engine.svg" width="56" height="56" align="absmiddle" alt=""> Saga Atlas Engine

An interactive map for stories with characters, relationships, time, and groups such as factions, houses, or districts. The browser renders the graph, timeline, animated relationship paths, search, and filters from an independently maintained world.

[Project homepage and live example](https://atlas.app.ali.mk/) · [Build with AI](https://atlas.app.ali.mk/#build-with-ai) · [Releases](https://github.com/horotat/saga-atlas-engine/releases) · [Contributing](CONTRIBUTING.md)

## Try the Lantern Coast

With Node.js 22 or later, build the original four-character example and serve it locally:

```sh
git clone --branch v0.6.0 https://github.com/horotat/saga-atlas-engine.git
cd saga-atlas-engine
node build.mjs
python3 -m http.server 8000 --directory dist
```

Open [the local atlas](http://localhost:8000/), choose a moment on the timeline, and select a character to explore their relationships.

## Use the engine in your project

From your own project directory, install the packaged CLI from GitHub Releases. The package includes the renderer and an editable example world.

```sh
npm install --save-dev https://github.com/horotat/saga-atlas-engine/releases/download/v0.6.0/saga-atlas-engine-0.6.0.tgz
npx saga-atlas init ./world
npx saga-atlas check ./world
npx saga-atlas ./world ./dist
```

Edit the files in `world/` and rerun the last command to rebuild. Publish the contents of `dist/` on a static host. The generated app runs entirely in the browser. People who visit it can read the story data and assets you include.

To build in CI, commit your package manifest and lockfile, then run `npm ci` and `npx saga-atlas ./world ./dist`. Installing from the public release requires no engine access token. To try the latest development code, clone the default branch and run its `build.mjs` directly.

## Optional extensions

Install the CLI as above. Pick a starter and give it a new directory. Each of these commands creates only JSON files.

| Starter | What readers can explore | Example |
| --- | --- | --- |
| `npx saga-atlas init --reader ./novels` | Chapters, aliases, names outside the map, places, scene links and shortest paths through cited relationships | [Lantern Coast Reader](https://atlas.app.ali.mk/reader/) · [Reader guide](extensions/reader/) |
| `npx saga-atlas init --politics ./assembly` | Elections, coalition seat totals, government changes, members, roll calls, sources and dated connections | [Island Assembly](https://atlas.app.ali.mk/politics/) · [Politics guide](extensions/politics/) |

Run `npx saga-atlas check ./novels` and `npx saga-atlas ./novels ./dist` for the first example. Substitute `./assembly` for the second. Publish only the generated output. Keep your data and configuration in your own repository. The CLI supplies the browser, styles and extension code at build time.

The [Wheel of Time atlas](https://atlas.ali.mk/wheel-of-time/) uses the Reader. To try the same tools with a smaller cast, open the Reader demo, look up West Wind and follow the link to the storm warning. In the Island Assembly demo, compare the two elections and check each member’s vote on the evening ferry.

The manifest selects the interface through `"extensions": ["reader"]` or `"extensions": ["politics"]`. The Reader starter combines objects from the files listed under `data`. Each top-level field appears once. Its `rules.definitions` contains pairs of phrase and definition. The separate `config` names a JSON file for metadata, colors, artwork and reading notes. The Politics starter uses its own election, member and configuration files. The engine bundles only enabled extensions.

## Build with AI

Give your assistant the story title, edition and spoiler limit, then share the [atlas-building instructions](https://atlas.app.ali.mk/skills/build-saga-atlas/SKILL.md). The assistant can research the cast, link each relationship to a story moment, check the world and run a local preview. Include the hosting destination if you want it to publish the atlas.

For assistants that support skill folders, unpack the [portable skill](https://atlas.app.ali.mk/build-saga-atlas.zip) into the assistant’s skills directory. The same folder ships at `node_modules/saga-atlas-engine/skills/build-saga-atlas`. Use the included world-authoring reference alongside the starter files.

## Build a different world

Run `node build.mjs /path/to/world /path/to/empty/output`. Use the example as a starting point. The original script-based format remains available. Its files include the following.

- `world.js` defining `window.AtlasWorld`. Define the title, setting, group names, era labels, moments, characters, and relationships. Group IDs may be strings or numbers. Character names must be unique. Group records may provide an emblem path, subtitle, and compact label. Supply optional bios, portraits, canvas fonts and palette, and preferred group layout rows.
- Relationship rules in `window.AtlasRules`, including category names and colors, phrase definitions, and optional evidence weights. Directions are `forward`, `reverse`, and `mutual`.
- Relationship rows in the form `[first, second, era, phrase, moment, context]`. Eras and moments start at 1. Era 0 is the overview. Moment numbers index the full story in order. Set `context` to true for period background.
- `theme.css` for the background, palette, and typography. Start with the example tokens and override the values. Keep optional assets and any web fonts in the world folder.
- `head.html`, `brand.html`, and `guide.html` for metadata, visual identity, and supplementary guide content. Empty fragments are fine.
- `build.json` listing world scripts in their loading order. Any paths used by the app should be relative to the generated page so it works at a subpath.

### How relationships shape the map

For characters with multiple names, add an optional `aliases` object to `AtlasWorld`, such as `{ "Mira Vale": ["The Lantern Keeper"] }`. Search finds the same character under either name. Relationship records still use the character’s canonical name.

The overview draws one line per pair of characters. Its thickness grows with the number of visible records. Select it to see the individual relationships, their directions and their story evidence. Changing the time or filters changes which records contribute to the line.

The layout uses the optional `AtlasRules.weights` values for relationship phrases. For example, `weights: { Trains: 3 }` gives a training record three times the layout weight of a default record. At a story moment, recent evidence carries more weight. A strong rivalry can draw characters close together just as a friendship can.

Groups with frequent, strong connections per member tend to sit closer. The engine also looks for placements that reduce crossings while keeping characters inside their groups. Authored group rows and parent territories constrain the search. On the full map, group positions retain a full-story influence as you step through time, so readers can keep their bearings.

### Group several circles under one parent

Use `groupParents` on `window.AtlasWorld` to enclose related groups on the map. For example, a school can contain houses and staff at the same level:

```js
groupParents: [{
  id: 'school',
  name: 'School',
  groups: ['north-house', 'south-house', 'staff'],
  color: '#b8a5db'
}]
```

Children form a ring around the parent name. The boundary follows the outside of the visible groups as filters change. Set the optional parent `path` to an SVG path in a 24 × 24 view box to draw an emblem above the name.

List IDs from the world's `groups` array, using their original string or numeric type. Give each child at most one parent. Characters keep their individual group assignments in `nodes`, and groups outside a parent appear independently. Worlds can omit `groupParents` to use a flat map.

## License

[MIT](LICENSE), copyright © 2026 Alireza M. Kamelabad. Each generated atlas credits the engine in its guide and includes the full notice in `vendor/saga-atlas-engine-LICENSE.txt`. Keep that notice with copies or substantial portions of the engine. Keeping the visible credit helps readers find the project and acknowledges its creator. Vue and Lucide notices are in [src/vendor](src/vendor). Authors choose the terms for their own story content and assets.
