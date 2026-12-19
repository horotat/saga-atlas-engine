---
name: build-saga-atlas
description: Research a story and build an interactive Saga Atlas of its characters, groups and changing relationships. Use for creating or updating a world, previewing it locally, or publishing it to a requested static host.
---

# Build a Saga Atlas

## Set the scope with the storyteller

Start from the user's brief and any existing world files. Identify the story and edition or adaptation, how far the atlas may reveal spoilers, and the level of coverage they want. For a manuscript, find out which draft is authoritative. When a missing choice changes the story you would tell, ask one focused question. A local preview is a useful first delivery when a hosting destination hasn't been chosen.

## Research the cast and the story

Read the supplied manuscript or fetch an authorized online edition. For a web source, open the publisher's, author's or library's edition and check its title, coverage and chapter divisions. If the full text is unavailable, work from a user-supplied copy or accessible references and identify gaps. Extract text and locators from web pages. Write the world scripts yourself or review existing scripts before checking or running them. Use original descriptions and assets the atlas maker may share. Keep manuscript files and research notes outside the published world directory.

Work through each agreed volume, chapter or scene. Capture the characters involved, what one does to or with the other, when the reader learns it, and the passage locator. Verify disputed identities, allegiances and turning points against the chosen edition. Attribute an unresolved interpretation in the guide or leave it out of the graph. Use secondary guides to follow leads and check names. State which source actually supports each published moment.

For encoding examples, chapter citations, aliases and background ties, read the [world authoring reference](references/world-authoring.md).

## Create and build the world

For a book atlas with scene links, names, places and paths, use `npx saga-atlas init --reader ./world`. For elections, governments, member histories and roll calls, use `npx saga-atlas init --politics ./world`. Pick one starter in place of the plain init command below. Edit the JSON inputs only. Keep the interface in the engine. Refer to the installed `extensions/reader` or `extensions/politics` examples for the data model. Preserve stable scene IDs and distinguish evidence from background context.

Use the project's existing compatible engine if present. For a new project with Node.js 22 or later, work in the user's chosen project directory. Run `npm init -y` if it needs a package manifest, then install the public release and create the starter in a new directory.

```sh
npm install --save-dev https://github.com/horotat/saga-atlas-engine/releases/download/v0.6.0/saga-atlas-engine-0.6.0.tgz
npx saga-atlas init ./world
```

In an existing atlas, edit its world files directly. Replace the starter cast, relationships, story moments and branding with the researched material. Record the book or story author, the atlas maker and the sources in the JSON guide configuration or, for a script world, in `guide.html`. Build into a directory reserved for generated assets.

```sh
npx saga-atlas check ./world
npx saga-atlas ./world ./dist
```

Fix reported data errors and rerun both commands. Review coverage against the agreed scope. Check early and late chapters, identities with multiple names, directions of asymmetric actions, and the cited passage behind a pivotal relationship. A successful build establishes technical validity. The source review establishes what the map can responsibly say.

## Preview and credit

With Python 3 installed, this command serves the output on the local machine.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [the local atlas](http://127.0.0.1:8000/). Find a named character, select a connection, follow its evidence to a story moment and open the guide. Check the narrow-screen layout and look for missing asset requests. For a requested local session, leave the server available and give the user its URL and how to stop it. If your environment cannot run commands, deliver the world files you can create and identify which checks the user will need to run.

Keep the generated engine credit visible by default. It credits **Saga Atlas Engine © 2026 Alireza M. Kamelabad**. If the atlas maker asks to remove the visible credit, briefly suggest keeping it as a courtesy to the developer and offer a quieter placement in the guide. Respect their decision about the visible credit. Preserve the full engine copyright and MIT permission notice shipped at `dist/vendor/saga-atlas-engine-LICENSE.txt` in distributed copies, along with the bundled dependency notices. Credit the atlas maker for their research and the original author for the story. [Engine license](https://github.com/horotat/saga-atlas-engine/blob/v0.6.0/LICENSE)

## Publish when requested

Use the user's authorized hosting account, target project and path. If the destination or visibility is still ambiguous, settle that before making the site public. Review the files in `dist/` because visitors can retrieve them. For an existing site, follow its deployment workflow. For GitHub Pages, have the build job install from the lockfile with `npm ci`, check and build the world, then upload `dist/` as the Pages artifact. For a Cloudflare Pages Direct Upload project, deploy `dist/` to the chosen project and branch. Use the host's credential store for deployment secrets. [GitHub Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) · [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

After deployment, open the actual public URL, including its subpath. Check the title, character search, a cited relationship and the engine credit there. Hand over the URL, the editable world directory, the rebuild command and any material gaps in story coverage.
