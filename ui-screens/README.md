# UI export for Figma

SVG files of the web app's screens, its components and its design foundations, with every piece of text kept as an editable text layer. They are drawn from the live pages, so they match what the app shows.

## Import

- Drag one or more SVG files onto a Figma page, or use File > Place image and pick many at once.
- Text is set in Manrope, which Figma already has, so it stays editable with no font install.
- Layers are named after the component tree: a component is a group such as `Button / primary`, landmarks are `Navigation`, `Main`, `Dialog / <label>`, and a box is named after its role, such as `card background`.
- What does not carry over: tabular figures (the SVG carries them as a style a browser honours, but Figma shows normal digits, so numbers can shift a pixel or two), and CSS animation.

## What is in each folder

| Folder | Holds |
|---|---|
| `screens/` | One SVG per screen and state, 1440 px wide and as tall as the page, named `<area>-<state>.svg`. `screens/png/` has a screenshot of each, for comparing; each run makes them and git ignores them. Overlays (drawers, dialogs, menus, tooltip, the tour, the view-as dialog) are `<area>-<tab>-drawer`, `<area>-new` and `overlay-*`; `home-view-as` is Home with the view-only banner. |
| `components/` | One SVG per kit component and variant (`<component>[-<variant>].svg`), the first instance found, cropped to its box. |
| `foundations/` | Colour swatches with token names and values, the type scale, the spacing ladder, radii and shadows, built from `packages/ui/src/tokens.css`. |

## Regenerate

The exporter needs the app running locally in staging mode with its synthetic demo data, and the persona access code. It reads the address and the code from the environment and never writes the code anywhere. Everything here is local: no remote database, no deploy.

```sh
npm run build -- --mode staging
# a local database, migrated and seeded (db/tools/seed.mjs writes the seed files to dist/seed; apply them with
# `wrangler d1 execute pms-staging --local --env staging --config apps/pms-web/wrangler.toml --persist-to <folder> --file <seed file>`)
npx wrangler dev --config apps/pms-web/wrangler.toml --env staging --local --port <port> --persist-to <folder> \
  --var APP_ORIGIN:http://127.0.0.1:<port> --var ALLOWED_HD:synthetic.example --var PERSONA_ACCESS_CODE:<48 random characters> \
  --var SESSION_PEPPER:<random> --var CONTENT_KEK_V1:<32 random bytes, base64> --var KEK_CURRENT:1
PMS_BASE_URL=http://127.0.0.1:<port> PMS_PERSONA_CODE=<the same code> npm run export:ui
```

A run takes about ten minutes, because it stays under the API's rate limit. A person who has answered the tour offer does not see it again, so for the offer screen clear the `tour.*` rows in `ws_pref` first (the exporter then falls back to starting the tour from the sidebar).

`PMS_CHROME_PATH` names a Chromium binary if Playwright's own is not installed; `PMS_OUT` changes the output folder; `PMS_ONLY=<regex>` re-captures just the screens whose name matches.

Check the result against the app: `PMS_BASE_URL=... node tools/ui-export/compare.mjs ui-screens/screens/home-admin.svg` draws the SVG, compares it with its screenshot and writes a side-by-side image.

The serializer (`tools/ui-export/serialize.js`) reads computed styles from the page, so a restyle needs no change to the tool: run the export again.
