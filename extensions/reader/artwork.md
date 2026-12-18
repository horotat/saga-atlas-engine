# Portraits and app icons

## Short map labels and portraits

Include these optional properties in a JSON file listed under `data` in `build.json`. Use the same character names as `nodes`.

```json
{
  "displayNames": {
    "Mira Vale": "Mira"
  },
  "portraits": {
    "Mira Vale": "art/portraits/mira.webp"
  },
  "portraitsByEra": {
    "1": {
      "Mira Vale": "art/portraits/mira-apprentice.webp"
    }
  }
}
```

In this example, the map uses “Mira” for a compact label. Search, profiles and records keep “Mira Vale”. The first era shows her as an apprentice. The overview and other eras use her default portrait. The keys in `portraitsByEra` are indexes into `chapters`, with 0 for the overview. Characters without a matching portrait keep their initials.

## Home screen setup

In the appearance file named by `config`, add a `touchIcon` for Apple devices and a `webApp` object for the browser manifest. Either can be used independently.

```json
{
  "touchIcon": "art/icon-192.png",
  "webApp": {
    "id": "./",
    "name": "The Lantern Coast",
    "short_name": "Lantern Coast",
    "description": "Follow the lighthouse keepers through the storm.",
    "start_url": "./",
    "scope": "./",
    "display": "standalone",
    "display_override": ["fullscreen", "standalone"],
    "background_color": "#0a1720",
    "theme_color": "#0a1720",
    "icons": [
      {"src": "art/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
      {"src": "art/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"}
    ]
  }
}
```

The engine writes `manifest.webmanifest` using the fields shown above. Supply an `icons` array. Use `"./"` for any of `id`, `start_url` and `scope` that you provide so the app launches within this atlas even under a subpath.

## Asset paths

Place PNG and WebP files in the world's `art/` directory. Use letters A–Z or a–z, digits, underscores and hyphens in names, with lowercase `.png` or `.webp` extensions. Subfolders are supported. The check and build commands verify the path, regular file type and image signature. Symbolic links are rejected. Only the referenced images are copied into a fresh output directory.
