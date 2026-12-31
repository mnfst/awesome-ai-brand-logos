# The website

A static site built from `index.json`, `waiting.json` and `logos/`. No framework, no database.

```
npm run site:build     # writes site/dist
npm run site:serve     # serves site/dist on http://localhost:4321
```

Set `SITE_URL` (for example `SITE_URL=https://example.com npm run site:build`) to get canonical links, share images and `sitemap.xml`.

| File | What it does |
| --- | --- |
| `build.mjs` | Writes every page: the grid, one page per category, one page per brand, API, About, 404 |
| `src/shared.mjs` | Names, addresses and the brand panel. The build and the browser both run it |
| `src/app.js` | Search, filters, brand panel, downloads, score, hidden things |
| `src/game.js` | The hidden game. It loads only when someone finds the way in |
| `src/styles.css` | The day level and the night level |
| `src/art/` | The sunglasses, the heart and the title, cut out of `.github/banner-light.png` by `tools/extract-art.mjs` |
| `serve.mjs` | A small local server |

`waiting.json`, at the root, lists the brands that wait for a logo. `scripts/build-coverage.mjs` writes it with `COVERAGE.md`.

A logo is never redrawn, recoloured or animated by the site. The game style lives on the tile and the page.
