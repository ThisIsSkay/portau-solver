# Portau solver QA • 10–11 December 2026

Audited main at `d99d2db`. The live index, application script and log script matched that revision. During verification, main advanced to `20ed09c`. The branch also incorporates its score reader, live capture updates, and full-board default. The changes are on `qa/offline-solver-checks`. The page reads screenshots and window captures. The tests use generated pixels and never interact with Warframe.

## Checks

- Ran `node tests/run.js` on the original and repaired versions. This covers all 8,192 board occupancy patterns and an independent, card-by-card reference for 322 option values. Added terminal-state, empty-stock, last-card capture, three-Joker, fresh-card, zero-point and draw-probability checks.
- Ran `python tests/browser.py` through Playwright against Chromium 149 with networking disabled. The test packages the app, extracts it, and opens the extracted `index.html` via `file://`. The system Chromium launcher had no executable, so the run used a temporary binary selected with `CHROMIUM_PATH`.
- All 23 Playwright tests passed. Browser checks cover both hands, copy limits, slot cycling, turn switching, all four action types, Undo, New game, rule controls, reload, 1.5-second grouping, notes, review pictures, JSON download, and forced storage quota failure. The suite fails on browser console or page errors.
- Synthetic tables at 1000×576, 1440×810 and 1600×670 exercised alignment, empty/rank/Joker slots, and unknown cards in both hands. Additional checks covered a non-table image, both turn labels at 2000×1152, upload, paste, correction, learned shapes after reload, and starting/stopping a canvas-backed live stream.

## Reproduced defects

Locations refer to `d99d2db` unless indicated. All rows below are fixed on the branch.

| Severity | Original location | Reproduction and result |
|---|---|---|
| High | `js/app.js:69` | Fill the recommended Ace slot, then immediately click the previous “Did this”. It awarded two points on the occupied slot. State changes now invalidate the old verdict and buttons. |
| High | `js/app.js:95` | Press New game while analysis runs. A 30 ms UI heartbeat stalled for about 2.45 s. A repeat on the patched page recorded a longest gap of 41 ms during 2.53 s of analysis. Search now runs in a cancellable local worker. |
| High | `js/app.js:42`, `js/app.js:194` | Record a play drawing the last deck card, or scan a play after an End turn. The next search lost the outstanding draw or retained the previous pass. |
| Medium | `js/engine.js:46`, `js/app.js:162` | Omit the optional eligibility array and redraw a discarded rank, or manually remove a fresh duplicate from a mixed pair. The wrong copy was eligible for the next trade. |
| Medium | `js/engine.js:141`, `js/engine.js:51` | Query a terminal position, or model a free Trade All that is unavailable at zero. The root offered actions after game end and the zero-point rule could not be represented separately. |
| Medium | `js/engine.js:56` | With an equally likely dead rank or Joker left to draw, one play evaluated to 88.76%. Enumerating both leaves gave 87.80%. The search now averages outcome values and resolves visible draws before decisions. |
| Medium | `js/app.js:180` | Edit a slot, change a Rules control, press Undo. It reverted the earlier board edit. Settings now participate in Undo. |
| High | `js/scan.js:245`, `js/scanui.js:54` | Scan a table without a turn label, or tap an unknown hand card without a learnable glyph. The first assigned House's turn and the second dropped the correction. Ambiguous turns now require selecting a side, and correction applies to the tapped slot. |
| Medium | `js/scanui.js:47`, `js/scan.js:156` | Restart live capture on the same table, or paste a one-pixel image. The stability counter could skip the first read after restart, and the scale loop could start at zero. |
| High | `js/log.js:25`, `js/log.js:98`, `js/log.js:108`, `js/log.js:117` | Change only rules, discards or confidence, or export/reset before a hand edit settles. Entries could disappear or land in the next match. |
| Medium | `js/log.js:60`, `js/log.js:78`, `js/log.js:91` | Two simultaneous placements, a capture from neither hand, or three disappearing cards could escape review. Correcting one unknown could clear the other hand's warning. |
| Medium | `js/log.js:20` | Exhaust localStorage, then download. The retry discarded entries from session memory. Downloads now keep the session history within its normal cap even if persistence fails. |
| High | `20ed09c js/app.js:195` | After a single trade, scan the replacement hand. A comment had swallowed the declaration of the previous hand and the scan threw “old is not defined.” The scan now marks the replacement fresh and records the available scores. |
| High | `20ed09c js/scanui.js:51` | Show a rank, then an unreadable corner without changing turns. Live mode filled the unknown with the previous rank. Unread slots now remain unknown, including when the score is unchanged. |
| Low | `index.html:5` | Open the ZIP offline. The remote font request produced a console error. Local copies now use local font fallbacks. |

## Rules and remaining limits

The defaults remain four copies per rank, four Jokers, zero capture points, discarded cards leaving play, free Trade All allowed at zero, and game end on a full board (the current main default). Free Trade All at zero and the two match-end triggers now have explicit controls. A blank match trade counter leaves the per-turn original-card restriction in force.

The most informative in-game checks are:

1. With a playable card, are End turn and Trade All available? After one single trade, can Trade All replace the fresh card?
2. At zero points and at one point, is Trade All enabled, and what does it cost? After the House passes, does Trade All count as the second consecutive end?
3. With one card left in the deck, how many replacements does Trade All give? At zero cards, can a discard replenish the stock?
4. When the last empty slot fills while a Joker is still capturable, does the match end immediately? Do single-trade counters reset next turn? Does a capture award zero or one?
5. Is there a separate two-point tournament trade? The existing Rules control offers it. Your confirmed single-trade cost is one.

Synthetic fixtures exercise the reader but do not measure recognition accuracy on real footage or verify a native window chooser. Low-resolution labels can still be unreadable. The merged template set includes all 13 ranks and the Joker. Score OCR is included. An unread score retains its previous value and can be entered manually. Search still limits multi-trade continuations, and its heuristic percentages have not been calibrated against the live House in this audit.
