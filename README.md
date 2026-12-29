# LLM Provider Logos

Logos of LLM providers, models, gateways and agents. Each logo comes as SVG and PNG, in
colour, black and white. By [Manifest](https://manifest.build).

Status: the repository holds the brand list and the import scripts. No logo is published yet.

## What a brand gets

| Shape      | What it is                  | Tints                       |
| ---------- | --------------------------- | --------------------------- |
| `mark`     | The symbol alone            | `color`, `black` and `white` |
| `wordmark` | The name in its lettering   | `color`, `black` and `white` |
| `lockup`   | The symbol with the name    | `color`, `black` and `white` |

A brand has only the shapes its owner draws. PNG files come in 32, 64, 128, 256 and 512 pixels.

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

`data/brands.json` lists 622 brands in two waves. Wave 1 has 366 brands: the AI brands of
Lobe Icons and the ones in `data/extra.json`. Wave 2 has 256 providers that only
[models.dev](https://models.dev) lists.

## URLs

Files are served by jsDelivr, straight from this repository.

```
https://cdn.jsdelivr.net/gh/mnfst/llm-provider-logos@1/logos/openai/mark-white.svg
https://cdn.jsdelivr.net/gh/mnfst/llm-provider-logos@1/index.json
```

`@1` follows every release of major version 1. Pin an exact tag to freeze a logo.

## Scripts

```
npm run seed                      rebuild data/brands.json from the upstream lists
npm run import:lobe -- openai     import a brand's drawings from Lobe Icons
npm run build:index               rebuild index.json from logos/
```

## Where the logos come from

A logo comes from the brand's own kit or website when there is one, and from Lobe Icons
otherwise. `meta.json` records the origin of every file, and lists under `missing` the files
still to source.

## License

The code is under the MIT License. Logos belong to their owners: see [NOTICE.md](NOTICE.md).
