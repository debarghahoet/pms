# pms

The performance management system. The design lives in the pack next to this folder (`../HoE-PMS`): start with 00, then 08 (low-level design), 11 and 12 (design system and components) and 14 (how the build is split).

| Command | What it does |
|---|---|
| `npm run check` | Types, lint, dependency layers, dependency count, tests, build: the merge gate (14 §4) |
| `npm run tokens` | Regenerates `packages/ui/src/tokens.css` from `design/DESIGN.md` (D96) |
| `npm run dev:api` / `npm run dev:web` | The Worker on :8787 and the SPA with hot reload, proxied to it |

Data in this repository is synthetic only. Secrets are never written to files.
