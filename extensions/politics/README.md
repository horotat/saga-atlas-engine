# Politics

Build a parliamentary atlas by editing JSON. The engine provides the map, seat calculator, events, government and cabinet panels, member directory, roll calls, search, filters and evidence paths. The fictional Island Assembly example has two elections, a change in chamber size, two cabinets and a recorded vote.

## Start a new atlas

Run these commands from an engine checkout with Node.js 22 or later. An installed package also exposes the same commands as `npx saga-atlas`.

```sh
node bin/saga-atlas.mjs init --politics ./my-parliament
node bin/saga-atlas.mjs check ./my-parliament
node bin/saga-atlas.mjs ./my-parliament ./dist/parliament
python3 -m http.server 8000 --bind 127.0.0.1 --directory ./dist/parliament
```

Open [the local example](http://127.0.0.1:8000/). Select Beacon and Current in 2024 to reach four of seven seats. Switch to 2020 and confirm that the threshold changes to three. In Paths, follow Nera Venn through Tavi Quill to Ivo Kest. In Votes, select Absent and open that member's service record. On narrow screens the seat explorer opens from Seats.

## The four input files

[build.json](example/build.json) opts in to the extension and names the data files. Use local filenames without subdirectories. Keep the output in a separate directory. Only the compiled page and required assets go there.

```json
{
  "extensions": ["politics"],
  "config": "config.json",
  "data": "data.json",
  "members": "members.json"
}
```

### [config.json](example/config.json)

- Supply the standard world title, setting, group labels, chapters and relationship categories. The first chapter is the overview. The remaining chapters are numbered from one.
- Set `politics.assembly` and `politics.partyIds`. These IDs refer to groups. Their order defines both the seat arrays and the left-to-right arrangement of the schematic chamber. Keep the order stable across elections, recording zeroes for parties without seats.
- Party nodes use the corresponding group name. List non-person groups in `institutionGroupIds` and additional non-person names in `organizationNodes`. These are excluded as intermediaries when a path is limited to people. `pathDefaults` supplies two initial names.
- Optional settings include `locale` for name sorting, `period`, `subtitle`, `memberLabel`, `directoryTitle` and `officeLabel`. A preset such as `["Cabinets",["cabinet"]]` in `politics.presets` selects categories by ID. An empty list clears filters.
- `page` can set title, description, canonical URL, a base64 image data URL as icon, and guide sections with heading and paragraphs. Use **bold**, *emphasis* or Markdown links in paragraphs. Optional local source entries use an id, title and paragraphs. Reference them as `sources.html#id`. Use primary sources for real events and replace the example's fictional sources.

### [data.json](example/data.json)

- Define groups, named nodes, bios and optional search aliases. Each stop needs an ISO calendar date, era, title, summary, category key as kind, source label and sourceUrl. List stops chronologically. Prefixing a title with a date and a spaced middle dot gives it a separate date line.
- Records have the form `[from,to,era,phrase,stopIndex,context]`. Stop indices start at one. Each phrase maps to a label, category key as kind, and forward, reverse or mutual direction in rules. A shortest path can traverse a fact in either direction and preserves its recorded direction. A chain across dates does not establish a personal acquaintance.
- Each election has year, index, URL as url and seats. Optional fields include date, turnout percentage, note and an explicit numeric threshold. The default is half the seats rounded down plus one. The calculator adds seats without inferring an alliance or predicting a vote. Include an opening result when the timeline begins mid-term.
- A government uses index, pm and coalition (a list of party IDs). Record the actual transfer of office. Include only cabinet parties. Separately record outside support agreements.
- Optional rosters map a cabinet date to rows of `[name,party,role]`. Supply a stop of kind cabinet on that date. Portfolios map each name to entries with date, role and url. Recording a shared cabinet describes public service together.

### [members.json](example/members.json)

Omit the members key in build.json to omit the entire directory. The directory uses a source url, snapshot date asOf and members with stable string id, name, party, area, url and roles. Roles have a role, from, optional to and optional cover name. Supply a boolean serving for exceptions to the open-ended service rule. Graph matching checks name and party or previousParty. Resolve ambiguous identities with `politics.memberAliases` keyed by ID. Set a value to null to leave a profile unlinked.

Ballots are optional. Key them by stop index. Provide subject, url and rows of `[memberId,partyAtVote,choice]`. Choices are Yes, No, Abstain and Absent. Include absences explicitly. Published totals count the supplied rows. The engine checks for duplicate and unknown IDs. Verify complete roll calls, totals, dates and the meaning of each proposition against official records before publishing.
