# Reader

Add `"extensions": ["reader"]` to a world’s `build.json` and rebuild. The Reader uses your existing chapters, moments, cast and relationships. All `readerOptions` settings are optional.

## Try the Lantern Coast demo

The [live demo](https://atlas.app.ali.mk/reader/) is built from [three JSON inputs and a manifest](example/). To run a copy from the engine root with Node.js 22 or later, use these commands.

```sh
node bin/saga-atlas.mjs init --reader my-reader
node bin/saga-atlas.mjs check my-reader
node build.mjs my-reader dist/reader
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/reader
```

Open [the storm warning](http://127.0.0.1:8000/#storm-warning). In **Names**, look up Captain Nell Pike and follow her reference to [the final moment](http://127.0.0.1:8000/#homeward). **Places** connects Lantern Point to all three moments. **Paths** connects Edie Flint to Sami West through Mira Vale.

## Author your own index

Edit `readerOptions` in [index.json](example/index.json). Existing script-based worlds can set `window.AtlasWorld.readerOptions` before the reader loads. Use `tabs` to choose among `Books`, `Names`, `Places` and `Paths`. Use `note` for a coverage or spoiler notice. The optional `referenceNote` credits the source above a name’s chapter links. Without `tabs`, the Places tab appears when the world includes places.

- **Books** use `chapters[era]`. Keep `chapters[0]` for the overview. Each book needs a `short` label and can include `title`, `desc`, `year` and `number`. Use `number: 0` for a prequel.
- **Moments** use `stops`. Give each a unique, stable `id` such as `storm-warning` for links. Use `citation` for a label such as `Ch. 1–2` or `Prologue`. Without it, moments are numbered within each era. Set `sections` to the covered sections when using custom labels.
- **Names** can include `directory` entries with a `name` and optional `refs`. Each reference needs an `era` and a `section` in that era. A unique canonical name or alias links to its character. Set `person` to the canonical name to resolve ambiguity, or to `null` to keep the entry off the graph.
- **Places** need a `name`. Add `region`, `desc` and `aliases` as useful. Whole-word matches in titles, summaries and relationship labels find moments automatically. Add `scenes` for implied locations using one-based moment numbers across the entire story. Set `autoMatch: false` to use only these explicit links for an ambiguous place name.
- **Paths** accept canonical character names in `start` and `end`. The search follows relationships in either direction and preserves the direction of each cited action.

For sources, use `sourceUrl` on a moment or `url` on a place or directory reference. Use HTTPS or a relative link. Omit links when there is no separate source.


## Beyond books

Set `context: true` on a directory reference when the scene supplies background, such as a family relationship or roster entry. It appears as “Context” in Names. Use optional `compactBands` alongside `bands` on the world for abbreviated timeline labels at narrow widths.

Set `readerOptions.unit` to `Phase`, `Era` or `Part` to change the default `Book` heading throughout the Reader. Keep the `Books` key in `tabs`. Use a custom `citation` and `sections` for non-chapter locators.

Use `readerOptions.sectionName` for a numbered unit such as `film` or `moment` (default `chapter`). Include its number in the scene’s `sections`. Searching for “film 2” then selects the second film without including films 20 through 29.

To jump directly to a film within a phase, give the opening scene an explicit ID. Put `"shortcuts": [{"label": "First film (2008)", "id": "opening-scene"}]` on the corresponding entry in `chapters`. Each shortcut must resolve to a scene in that same era.

## Configure a JSON world

See [Portraits and app icons](artwork.md) for per-era portraits, short map labels and home-screen icons.

The manifest lists JSON files in `data` and an optional appearance file in `config`. Split the data by topic if useful. Each top-level property belongs in a single file. Store `rules.categories` as an object, `rules.definitions` as a list of pairs and optional `rules.weights` as an object keyed by phrase. The build creates the runtime data script. All supplied data is public in a published atlas.

The appearance file supports a page `title`, `description`, `canonical` URL, `emblem` and `backdrop` SVG image strings, and `colors` with hex values for `background`, `surface`, `text`, `muted`, `accent` and `highlight`. The optional `guide` is a list of sections with a `heading`, plain-text `paragraphs` and `links` containing a `label` and HTTP or HTTPS `href`. The engine formats the guide and adds the license credit.

Keep chapter numbers distinct from engine eras. Era 1 can represent book 0. For two scenes covering the same chapter, give them different IDs so shared links survive edits. A directory reference prefers a scene involving the named person. If several scenes cover a section and none mentions that person, it points to the first one. A source URL can also lead to a glossary without a scene.

The whole cast, index and paths cover the entire supplied world, even when the timeline is at an early scene. Limit the data itself when preparing a spoiler-free edition.
