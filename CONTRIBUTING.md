# Contributing

## Layout

```
logos/<slug>/mark-light.svg      one file per shape and page (light, dark)
logos/<slug>/meta.json           name, category, website, aliases, origin of each file
logos/<slug>/v1/                 the previous logo, kept when a brand changes its own
index.json                       generated catalogue of the logos served
data/brands.json                 generated list of the brands to cover
data/extra.json                  brands no upstream list has
data/overrides.json              brands left out, and category corrections
scripts/                         seed, import and build
```

## Where a logo comes from

A logo comes from the brand's own website when it can be taken there as clean SVG, and from a
logo library otherwise: the brand's own GitHub organisation, [Lobe Icons](https://github.com/lobehub/lobe-icons),
[Wikimedia Commons](https://commons.wikimedia.org), [thesvg.org](https://thesvg.org) or
[dashboardicons.com](https://dashboardicons.com). [Brandfetch](https://brandfetch.com) is asked last, for a
brand none of them has.

`scripts/acquire.mjs` takes it. It first looks for the brand's press or brand page and the SVG files or
zip it offers there (`scripts/acquire/press.mjs`). It opens the site in a browser as a light and as a dark page and
reads the logo of the header whole, as the site draws it. What the site does not give, it looks
for in the libraries (`scripts/acquire/libraries.mjs`). It draws nothing and cuts nothing: a logo
that is a bitmap, that writes its name with a font, or that no library holds is refused with the
reason. `meta.json` records the origin of every file, and the library and licence when there is one.

## Add a logo by hand

A brand whose logo could not be taken has an issue labelled `logo wanted`. To close one, get the
brand's own SVG files from its press kit or brand page and open a pull request:

1. Put them in `logos/<slug>/`, named `<shape>-<page>.svg`: `mark`, `wordmark` or `lockup`, then
   `light` or `dark`. Leave out a shape the brand does not draw. Never trace, redraw or assemble one.
2. Write `meta.json` like the one of a neighbouring brand, with `"origin": "official"` and the
   page each file comes from as `source`.
3. Run `npm run check -- --render <slug>`.

The issue closes by itself once the pull request is merged.

## Scripts

```
npm run seed                      rebuild data/brands.json from the upstream lists
npm run acquire -- --slug x --name X --website https://x.com    take a logo from the brand's site
npm run check -- --render x       check a brand's files and draw them on a light and a dark page
npm run import:lobe -- openai     import a brand's drawings from Lobe Icons
npm run build:index               rebuild index.json from logos/
npm run build:readme              rebuild the grid of README.md from index.json
```

Never edit `index.json`, `data/brands.json` or the grid of `README.md` by hand.
