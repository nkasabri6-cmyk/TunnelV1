# Fonts — licenses

Every font is served from TUNNEL's own server (this folder, or bundled by the build). Nothing is loaded from Google Fonts at runtime.
Files come from the Fontsource npm packages, which repackage the original releases unchanged.

## Brand fonts (bundled with the app)

| Font | Use | License | Package |
|---|---|---|---|
| Rubik | all text in the system (Hebrew, Arabic, English) | OFL-1.1 | `@fontsource-variable/rubik` |
| Titan One | large English display headings on the marketing site and landing pages | OFL-1.1 | `@fontsource/titan-one` |
| Oswald | small uppercase labels, marketing numbers, short English headings | OFL-1.1 | `@fontsource-variable/oswald` |

## Store-design fonts (`public/fonts/<slug>/`, loaded only on a store that chose them)

| Font | Script | License | Files | Package |
|---|---|---|---|---|
| Heebo | he | OFL-1.1 | 3 | `@fontsource-variable/heebo` |
| Assistant | he | OFL-1.1 | 3 | `@fontsource-variable/assistant` |
| Alef | he | OFL-1.1 | 4 | `@fontsource/alef` |
| Varela Round | he | OFL-1.1 | 3 | `@fontsource/varela-round` |
| Secular One | he | OFL-1.1 | 3 | `@fontsource/secular-one` |
| Suez One | he | OFL-1.1 | 3 | `@fontsource/suez-one` |
| Frank Ruhl Libre | he | OFL-1.1 | 3 | `@fontsource-variable/frank-ruhl-libre` |
| David Libre | he | OFL-1.1 | 6 | `@fontsource/david-libre` |
| Amatic SC | he | OFL-1.1 | 6 | `@fontsource/amatic-sc` |
| Cairo | ar | OFL-1.1 | 3 | `@fontsource-variable/cairo` |
| Tajawal | ar | OFL-1.1 | 4 | `@fontsource/tajawal` |
| Noto Kufi Arabic | ar | OFL-1.1 | 3 | `@fontsource-variable/noto-kufi-arabic` |
| Noto Naskh Arabic | ar | OFL-1.1 | 3 | `@fontsource-variable/noto-naskh-arabic` |
| Inter | latin | OFL-1.1 | 2 | `@fontsource-variable/inter` |
| Noto Sans | latin | OFL-1.1 | 2 | `@fontsource-variable/noto-sans` |
| Playfair Display | latin | OFL-1.1 | 2 | `@fontsource-variable/playfair-display` |

OFL-1.1: SIL Open Font License 1.1 — https://openfontlicense.org. Free to use, embed and self-host; the fonts may not be sold on their own.
Each package's full LICENSE file is in `node_modules/<package>/LICENSE`.
