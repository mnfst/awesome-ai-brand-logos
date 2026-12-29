# Contributing

## Layout

```
logos/<slug>/mark-color.svg      one file per shape and tint
logos/<slug>/meta.json           name, category, website, aliases, origin of each file
logos/<slug>/v1/                 the previous logo, kept when a brand changes its own
index.json                       generated catalogue of the logos served
data/brands.json                 generated list of the brands to cover
data/extra.json                  brands no upstream list has
data/overrides.json              brands left out, and category corrections
scripts/                         seed, import and build
```

## Where a logo comes from

A logo comes from the brand's own kit or website when there is one, and from
[Lobe Icons](https://github.com/lobehub/lobe-icons) otherwise. `meta.json` records the origin
of every file, and lists under `missing` the files still to source.

## Scripts

```
npm run seed                      rebuild data/brands.json from the upstream lists
npm run import:lobe -- openai     import a brand's drawings from Lobe Icons
npm run build:index               rebuild index.json from logos/
npm run build:readme              rebuild the grid of README.md from index.json
```

Never edit `index.json`, `data/brands.json` or the grid of `README.md` by hand.
