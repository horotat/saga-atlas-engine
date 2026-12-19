# Turn a passage into a map connection

Keep a working inventory outside `world/`. For each moment, write down the edition, chapter or scene, participants, action, actor and recipient, and whether the reader sees the action or learns it as background. Retain the actual URL for web evidence. For a manuscript, use the draft identifier and scene heading. The published code and guide can carry the locator without exposing a private file path or transcript.

## Choose the input format

Check the world’s `build.json` first. For a Reader world, edit the JSON objects listed in `data`. Store stable IDs on scenes, use one-based eras for chapter references and record a character’s aliases under their canonical name. Keep the directory, optional place links and tab selection under `readerOptions`. Add sources and coverage notes in the guide in `config.json`.

A Politics world uses separate configuration, event and optional member JSON. Preserve source identifiers across roll calls, distinguish party affiliation at the vote from current membership and record absences separately. Never infer private ties from public votes. Both extensions supply their own interface. See the [Reader example](https://github.com/horotat/saga-atlas-engine/tree/v0.6.0/extensions/reader/example) and [Politics example](https://github.com/horotat/saga-atlas-engine/tree/v0.6.0/extensions/politics/example).

The following JavaScript examples describe the original script format. The same record ordering applies to JSON, which stores the relationship definitions as an array of pairs for Reader.

## Encode the cast

Start from the initialized `world.js`. Give each person one canonical name in `AtlasWorld.nodes` and one group ID matching a defined group. Resolve common aliases to that name. The opening overview and search expose the whole cast. For a spoiler-limited edition, apply the cutoff to the shipped names, bios, stops and records, including which identities the reader already knows. Short original bios can explain affiliations that change. To enclose multiple groups within a school, house or faction, list their IDs in a `groupParents` entry. Each child can belong to one parent.

## Encode a sourced action

When a character has an alias readers might search for, add it under the canonical name in `AtlasWorld.aliases`, for example `{ "Lio": ["The Ferryman"] }`. All records still refer to Lio.

Suppose the atlas maker's own story says that Lio warns Ina as the ferry departs, in chapter 2 of draft 3. Add both characters to `nodes` and add a danger category to `AtlasRules.categories`, such as `danger: ['Danger', '#d48564']`. The `definitions` map needs an entry for warnings.

```js
['Warns', { kind: 'danger', direction: 'forward', label: 'warns' }]
```

Place the event among the ordered `AtlasWorld.stops`. Here the warning happens at the third stop in the whole story, during era 1.

```js
// stops[2]
{
  era: 1,
  title: 'The ferry leaves',
  summary: 'Lio warns Ina as the ferry departs.',
  source: 'Draft 3, chapter 2, ferry scene'
}

// records entry
['Lio', 'Ina', '1', 'Warns', 3, false]
```

The rule yields an arrow from Lio to Ina. A genuinely shared relationship uses `mutual`. The `reverse` direction puts the actor second in the source row. The phrase must exactly match a definition, and the definition's `kind` must match a category key. A second action by the same pair can use a different phrase. Repeated records should identify distinct evidence, since each record changes the visible line width.

The first entry of `chapters` names the overview. Eras start at 1. Stop numbers also start at 1 and continue across the entire world. The era on a record must match the era of the referenced stop. Use the sixth value, `true`, for period context such as kinship introduced in that chapter. When an earlier incident is revealed in a later chapter, place it at the revelation for an atlas following reading order. If a reader can open the evidence online, add a verified `sourceUrl` to the stop beside the human-readable `source`.

## Finish the edition

In `head.html`, set the atlas page title. In `guide.html`, describe covered editions, spoiler scope, timeline order and source locators, and credit the people responsible for the story and atlas. Identify any portions supported only by secondary references. For large worlds, split cast, rules and scenes into scripts listed in dependency order in `build.json`. Use relative paths for local images and fonts so the atlas can run under a site subpath.

Trace a record for each direction you use from its source to its place on the timeline and through to its displayed arrow. Review chapters with no entries and characters with no relationships against the source. Gaps can be honest, and naming them helps the next contributor extend the map.
