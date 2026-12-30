# Contributing

## Suggest a logo

A brand is missing? [Open an issue](../../issues/new) with its name and its website.

## Add or fix a logo

A brand that waits for a logo has an issue labelled `logo wanted`. To add its logo, or to fix one
that is wrong, open a pull request:

1. Put the brand's own SVG files in `logos/<slug>/`, named `<shape>-<page>.svg`: `mark`, `wordmark`
   or `lockup`, then `light` or `dark`. Leave out a shape the brand does not draw. Never trace,
   redraw or assemble one.
2. Write `meta.json` like the one of a neighbouring brand: `slug`, `name`, `category` (`lab`,
   `provider`, `gateway`, `model`, `agent` or `app`), `website`, `aliases`, `version`, `versions`
   and the list of `files`.
3. Run `npm ci`, then `npm run check -- --render <slug>`.

Leave the PNG files, `index.json` and the grid of `README.md` alone: they are rebuilt after the merge.
The issue closes by itself once the pull request is merged.

## Layout

```
logos/<slug>/mark-light.svg      one file per shape and page (light, dark)
logos/<slug>/meta.json           name, category, website, aliases and files of the brand
logos/<slug>/v1/                 the previous logo, kept when a brand changes its own
index.json                       generated catalogue of the logos served
```

## You own a logo

Every logo is the trademark of its owner. If you own one and want a file changed or removed,
open an issue and we act on it.
