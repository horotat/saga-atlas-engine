# Contributing to Saga Atlas Engine

The engine builds an interactive character map from a world folder. The small Lantern Coast world in `example/` is the shared fixture for development. Panem is a separate world with its own sources and assets.

## Run the engine locally

Fork the repository, clone your fork, and use Node.js 22 or later. Run the tests and build the example from the repository root.

```sh
npm test
node build.mjs
```

Serve the resulting `dist/` directory with a local static server. For example, with Python 3 installed, run `python3 -m http.server 8000 --directory dist` and open <http://localhost:8000/>. Rebuild after changing source files.

- Change the viewer in `src/`. Keep its visible labels, colors, and group names compatible with independently authored worlds.
- Change the build in `build.mjs`. Exercise both the bundled example and a world supplied as a command-line argument.
- Change the project homepage in `site/`. Build it with `node scripts/build-homepage.mjs` and serve `dist/homepage/`. The page includes a freshly generated Lantern Coast demo.

## Report an issue

Use the [bug report or feature request form](https://github.com/horotat/saga-atlas-engine/issues/new/choose). For a rendering issue, include the browser, viewport, engine version, and steps to reach the affected story moment. For a build issue, include the Node version, command, and a minimal world that demonstrates it. A few fictional names and one relationship often suffice. Share only world material you have permission to publish.

## Submit a pull request

Create a branch on your fork and focus the change on one behavior. Describe how to try it using the example, and include a regression test when fixing a reproducible bug. For changes to the viewer, check character search, timeline navigation, keyboard controls, and a narrow viewport. Include a screenshot when the visual change would be hard to understand from the description.

The engine and Lantern Coast example use the [MIT License](LICENSE). Keep third-party notices with their components and identify the origin and license of contributed assets.
