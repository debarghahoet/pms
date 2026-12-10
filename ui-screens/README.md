# UI export for Figma

SVG files of the web app's screens, its components and its design foundations, with every piece of text kept as an editable text layer. They are drawn from the live pages, so they match what the app shows.

## Import

- Drag one or more SVG files onto a Figma page, or use File > Place image and pick many at once.
- Text is set in Manrope, which Figma already has, so it stays editable with no font install.
- Weights: Figma reads `font-weight="500"` as Regular, not Medium. The SVG carries the numeric weight; where Medium matters (buttons, KPI figures, the current navigation item), set the text layers to the `Manrope Medium` family name, which is what works.
- Layers are named after the component tree: a component is a group such as `Button / primary`, landmarks are `Navigation`, `Main`, `Dialog / <label>`, and a box is named after its role, such as `card background`.
- What does not carry over: tabular figures (the SVG carries them as a style a browser honours, but Figma shows normal digits, so numbers can shift a pixel or two), and CSS animation.

## What is in each folder

| Folder | Holds |
|---|---|
| `screens/` | One SVG per screen and state, 1440 px wide and as tall as the page, named `<area>-<state>.svg`. `screens/png/` has a screenshot of each, for comparing; each run makes them and git ignores them. Overlays (drawers, dialogs, menus, tooltips, the tour, the view-as dialog) are `<area>-<tab>-drawer`, `<area>-new` and `overlay-*`; `home-view-as` is Home with the view-only banner. States that are not a page's rest state are `goals-loading` (the skeleton, with the API held), `check-in-amend-errors` (a failed submit, with the error summary) and `overlay-chart-tooltip` (a chart hover). `targets-team` is the Team targets view, a manager's. The tour step is captured at 1440 x 900, as a person sees it; every other screen is as tall as its content (never shorter than 900 and never padded past its content). |
| `components/` | One SVG per kit component and variant (`<component>[-<variant>].svg`), the first instance found, cropped to its box. `skeleton` is a loading region (from `goals-loading`), `skeleton-bar` one stand-in text run, `error-summary` the failed-submit list and `chart-tooltip` the chart's hover card. |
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

`PMS_CHROME_PATH` names a Chromium binary if Playwright's own is not installed; `PMS_OUT` changes the output folder; `PMS_ONLY=<regex>` re-captures just the screens whose name matches (a step runs when the expression matches its name or a screen it makes; a filtered run that captures nothing fails, and the run's last line lists what it did capture).

The run refuses a wrong capture instead of saving it, lists every refusal in its summary, and exits 1 if there is one:

- a `*-drawer` capture must contain a `Drawer` or `Dialog` group (a role="dialog" popover, such as the person menu, is not a drawer); so must `feedback-new`, `check-in-draft`, `check-in-amend`, `check-in-amend-errors` and `feedback-respond` (and their `-part-<n>` captures), which are forms in a drawer over their page;
- no capture may show "Page not found" or another error page's words (only the `outcome-*` screens may);
- a screen must not be mostly blank (fewer than three runs of text, or, when taller than 1200 px, content that ends before half of its height).

Two things in the captures depend on where the pointer rests. The icon rail opens over the page when the pointer is on it, so the exporter parks the pointer on the page's top edge, clear of the rail, before it presses a link or captures a screen (the chart tooltip, which is a hover, is the exception). A card that scrolls inside a fixed box, such as the Goals alignment tree, asks the exporter for a window taller than the page can use; the capture is cut back to the content (not below 900 px).

`check-in-draft` is the draft's drawer over My tasks (`?write=`), `check-in-amend` and `check-in-amend-errors` the amend drawer over the record (`?amend=`), and `feedback-respond` the response drawer over To give (`?respond=`); each is captured once the drawer's loading bars have gone. Write a check-in, Amend a check-in and New feedback request (`feedback-new`) come a part at a time: each is captured at its first part under its own name and, with Next, at each later part as `<name>-part-<n>` (the submit button is on the last part and is never pressed; `check-in-amend-errors` is the amend form's last part after a submit with no reason). `check-in-amend` is captured as the person who wrote a shared check-in (the manager's own check-ins are written by others and offer no Amend). If no check-in can be amended, that step is listed as a failure, not saved as a Page not found.

Check the result against the app: `PMS_BASE_URL=... node tools/ui-export/compare.mjs ui-screens/screens/home-admin.svg` draws the SVG, compares it with its screenshot and writes a side-by-side image.

The serializer (`tools/ui-export/serialize.js`) reads computed styles from the page, so a restyle needs no change to the tool: run the export again.
