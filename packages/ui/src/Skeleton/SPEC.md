# Skeleton

## 1. Why it exists
- Needed by: CMP-27 (12 §3.2); UX-29 and 09 §3.7 (nothing for 300 ms, then a skeleton, with `aria-busy`); 11 §11.6.
- Screens: every signed-in screen (shell set).
- Not covered by: no other component times a load. A spinner in a region is not allowed (11 §13.2).

## 2. Anatomy
- Parts: `useSkeleton(loading)`, which returns `aria-busy` and `data-skeleton` for the region element; `SkeletonBar` (`data-component="skeleton-bar"`), a stand-in for one data text run.
- Built on: native elements. The region is the owning component's own element; the bar is a `<span aria-hidden="true">`.
- DOM order = reading order: yes; bars sit where the text will be.
- **Deviation from CMP-27:** its variants (`page`, `table`, `list`, `form`, `panel`) are not separate drawings here. 11 §11.6 rule 1 and §13.2 make the skeleton each component's own loading state ("not a separate drawing", "Not: separate skeleton drawings"), so each variant arrives as the `loading` state of DataTable, TaskList, FormShell and so on, using these two parts.

## 3. Tokens
| Part | Property | Token |
|---|---|---|
| bar | background-color | --color-bg-subtle |
| bar | border-radius | --radius-4 |
| bar | block-size | 1lh: the surrounding `--text-*` line height (11 §7.1 allows `lh` for reservations) |
| bar | inline-size | --bar, a local property set from `width` (11 §11.6) |

## 4. Variants and sizes
| Variant | When to use | Control size | Notes |
|---|---|---|---|
| SkeletonBar | a data text run inside a loading component | n/a | `width` as a percentage, default 60% |
| region timing | any region whose data loads | n/a | `SKELETON_ROWS` (5) for lists of unknown length (rule 4) |

## 5. State matrix
| State | Trigger | What changes | Box size | Announced as |
|---|---|---|---|---|
| idle | data present | — | the loaded box | — |
| loading, first 300 ms (`pending`) | `loading` true | the region is `visibility: hidden` | identical to loaded: same element, same boxes | `aria-busy="true"` |
| loading (`shown`) | 300 ms pass | bars and real labels paint | identical to loaded | `aria-busy="true"` |
| loaded | `loading` false | bars become text in the same element; busy flag cleared | identical: a bar is 1lh, a line of text is 1lh | not announced (the page's own content) |
| inside `SkeletonNow` (a page's skeleton, already waited for) | `loading` true | `shown` from the first frame, no 300 ms wait | identical to loaded | `aria-busy="true"` |
| a load under 300 ms | data before the timer | nothing ever paints but the data | — | — |
| hover, focus-visible, pressed, disabled, pending, selected | n/a: not interactive | — | — | — |
| empty, error and 09 §3.7's other states | the owner's | — | — | — |

## 6. Accessibility
- Role and accessible name: none; the region's own. Bars are `aria-hidden`.
- Keyboard and focus: n/a.
- Live announcements: none; `aria-busy` on the region (09 §3.7).
- Target size: n/a. Text spacing (1.4.12): bars are `1lh`, so they grow with line height.

## 7. Layout-shift plan
| Change | Async? | Technique (§11.3 row) | Why nothing moves |
|---|---|---|---|
| Load starts | — | reserved box | The region renders at once in its loaded boxes, invisible for 300 ms (tested: same element, labels present from the first render) |
| Skeleton → data | yes | same boxes (§11.6) | A bar is one line at the text's own token; the element is reused (tested) |
| Lists of unknown length | yes | bottom-anchored region (LS-2) | 5 rows; nothing sits below the region |

## 8. Nesting
- Hosts rounded children? no. Is nested? inside its owner; a bar is not concentric with anything. Relay? no. Ladder: the owner's.

## 9. Motion
- What animates: nothing. No shimmer and no pulse (CMP-27; 11 §11.6 rule 5 allows a pulse at most).
- Reduced motion: nothing to reduce.

## 10. Copy
- n/a: real labels are the owner's.

## 11. Tests
- `Skeleton.test.ts`: busy and box from the first render; invisible until exactly 300 ms; data replaces bars in the same element; no flash under 300 ms; the timer restarts; the bar is hidden and sized.
- Skeleton fidelity (§12.2), probe and journeys: open, with each owner's loading state.

## 12. Inventory record
- Status: built, gate G1a, owner role Build lead.
