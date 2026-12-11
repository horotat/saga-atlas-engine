# Saga Atlas Engine

An interactive map for stories with characters, relationships, time, and groups such as factions, houses, or districts. The browser renders the graph, timeline, animated relationship paths, search, and filters from an independently maintained world.

## Run the example

Requires Node.js 22 or later. Run `node build.mjs`, then serve `dist` with a static web server. The built-in Lantern Coast contains fictional example characters and guilds.

## Build a different world

Run `node build.mjs /path/to/world /path/to/empty/output`. Use the example as a starting point. Each world contains:

- `world.js` defining `window.AtlasWorld`. Define the title, setting, group names, era labels, moments, characters, and relationships. Group IDs may be strings or numbers. Character names must be unique. Group records may provide an emblem path, subtitle, and compact label. Supply optional bios, portraits, canvas fonts and palette, and preferred group layout rows.
- Relationship rules in `window.AtlasRules`, including category names and colors, phrase definitions, and optional evidence weights. Directions are `forward`, `reverse`, and `mutual`.
- Relationship rows in the form `[first, second, era, phrase, moment, context]`. Eras and moments start at 1. Era 0 is the overview. Moment numbers index the full story in order. Set `context` to true for period background.
- `theme.css` for the background, palette, and typography. Start with the example tokens and override the values. Keep optional assets and any web fonts in the world folder.
- `head.html`, `brand.html`, and `guide.html` for metadata, visual identity, and supplementary guide content. Empty fragments are fine.
- `build.json` listing world scripts in their loading order. Any paths used by the app should be relative to the generated page so it works at a subpath.

## License

Engine and example code are MIT-licensed. Vue and Lucide notices are in `src/vendor`. External worlds set their own terms.
