# Portau Solver

**▶ Use it here: https://thisisskay.github.io/portau-solver/**

Fan-made solver for **Portau**, the 13-slot card minigame in Warframe. Enter the board and both face-up hands (or scan the screen); it ranks every option (each play, each single-card trade, and with no play, ending the turn or Trade All) by its **chance of winning the match**, not just points now.

Everything runs in your browser. Nothing is uploaded.

## Rules
**Confirmed in game** (fixed in the solver):
- Slots A to K; a rank card only goes in its own slot, a Joker in any empty slot. Each hand holds 4 cards.
- Points: nearest card on each side; open on either side = 2, equal gaps = 7, unequal = 4. Jokers on the board count as cards.
- A single-card trade costs 1 point, and needs at least that many points: none at 0 points, never a negative score.
- You may trade with a playable hand. Every card held at the start of the turn can be traded once, one at a time.
- A card drawn this turn can't be traded ("Cards drawn this turn may not be discarded") but can be played straight away.
- A hand can hold 3 or more Jokers.

**Not confirmed yet** (settings under *Rules*; defaults marked "assumed"):
- Single trades: limited to 4 per turn only (default), or also per match (enter trades left).
- Trade All & End Turn: cost (default 0), whether it is allowed at 0 points, whether it is allowed after single trades (assumed yes, when you have no play).
- Card onto a Joker: takes the Joker into your hand, draws nothing, scores 0 (1 is a setting); any board Joker can be taken.
- Deck: 4 of each rank and 4 Jokers (both settings). Discarded cards leave the game (default) or go back into the deck.
- With no play you may end your turn for free. The match ends only when all 13 slots are filled (confirmed); a Joker on the board counts as a card there.

## How it decides
- Expectimax search: every unknown draw is averaged by its exact odds (cards not on the board, in either hand, or in the discards), and the House picks the reply that is worst for you (or the most points now, a setting).
- A trade is valued by averaging every card you could draw and what you would do next with it (play it, or trade again after a miss), against its point cost. After a real trade the page re-solves with the card you drew, which it marks as drawn this turn.
- Where the look-ahead stops, a model learned from 80,000 self-played matches turns the position into a win chance: score gap, Jokers held, dead cards and extra copies in each hand, live ranks, Jokers that can be captured, best points now, 7s each side can take, and whether each side can afford a trade (`tests/leaf-data.js`, `tests/leaf-fit.py`). Looking 2 plays ahead, it wins 62% against the older lead-only estimate and lifts the win rate against a House that plays like the in-game one from 74% to 84%. With *a tie counts as nothing*, the older estimate (lead plus 3 per Joker, from `tests/calibrate.js`) is used. When the look-ahead reaches the end of the game the chance is exact. A tie counts half (or as a loss, a setting). *Biggest points lead* is still available.
- The look-ahead deepens in steps (2, 4, 6 plays) in the background and shows its answer after each step. The default goes to 6 plays; when a step does not finish within about 2.5 seconds (often early in a match), the last finished step's answer stands. Every play is searched to the same depth; trades well behind after a shorter look are not searched deeper (shown faded). Inside the look-ahead a side with no play trades one card if it can, else ends its turn; further trades and Trade All are weighed at the current turn only.
- Limits: the win chance is a model estimate, not a guarantee; the House's real decision rules are unknown.

## Quick rules (playing without the tool)
Found by playing thousands of full matches between strategies (`tests/playbook.js`):
1. **Clear one junk card.** With 1+ points, before you play, trade away one dead card (its slot is filled) or a second copy of a rank you hold. One trade a turn; never trade a card just because it scores only 2.
2. **Points minus reply.** For each play: its points, minus the most the House could score straight after (its hand is face up, Jokers count). Pick the highest. Above all, don't leave the House an equal-gap 7.
3. **Save Jokers for 7s.** Play a Joker only for 7, or when it is your only play.
4. **Capture a Joker as a last resort**, only when every other play leaves the House ahead on that exchange.
5. **Ties: play nearer the ends** (A or K side).

These win about 75% against a player who always grabs the most points and about 66% against a House that plays like the one seen in logged matches (it always took the most points now and kept its Joker on ties). The tool's own advice does better: it times trades and looks several turns ahead.

## Reading the game screen
The page can read the board, both hands and whose turn it is straight from Warframe, in your browser:
- **Live scan** (Chrome or Edge on PC): click it, pick the Warframe window, and the solver follows the game. Use Windowed or Borderless mode; exclusive Full Screen captures black.
- **Upload** a screenshot, **paste** one (Win+Shift+S, then Ctrl+V), or drag it onto the page.
- **Pop out answer** opens a small always-on-top window with the best move (Chrome and Edge).

Ranks are recognised by comparing the ink of each card's corner mark with examples taken from real screenshots. Built in so far: every rank (9 only from the House's hand, 10 only from yours); a card with no close match shows as unknown (red "?") until you tap one and pick its rank once. Jokers are found by the JOKER lettering down their corner, and on the A–10 board slots also by their artwork (number cards are mostly white). A board slot that is misread can be fixed by tapping it on the board (empty → card → Joker). One example works for every card of that rank, in your hand or the House's, at any window size. A card with no close match is left unknown rather than guessed, and is left out of the advice until you identify it; live mode still follows the board while it waits. *Learned shapes → Copy* gives you text you can send in so the shape gets built in for everyone (`js/templates.js`). Shapes learned before this version used an older fingerprint and need teaching once more.

Any window size or shape works: the page finds the row of 13 slots wherever it is in the picture and at whatever size, then reads everything else from there. So a small window, 4:3 or ultrawide with black bars, or sharing your whole screen with Warframe in a corner all work. Tested from an 1100-px-wide window up to 3440×1440. If it can't find the table, it says so and leaves your board alone.

Scores are read from the "N POINTS" text above each portrait (digits 0, 1, 2, 5, 8 from real screenshots, the rest from a matching font). They matter: they decide whether you can trade and how safe a lead is. On very small windows (under about 1100 px wide) they may not be found; the page then says so and keeps the scores you typed.

Live mode reads the game 5 times a second by default. **Scan speed**, next to the Live scan button, offers 2, 5, 10 or 20 a second (kept in your browser); the counter beside it shows how many scans were really made in the last 2 seconds. Faster follows the game a little quicker and catches more misreads for the log, but uses more of the computer. The same video frame is read only once, so one frame never votes twice, and a picture that does not change is read about 3 times a second. Once the table and the turn label have been found on both sides, a scan takes about 15–30 ms. On the live site the look-ahead runs in a background worker (`js/solver-worker.js`), so scanning keeps its pace while the solver thinks; a page opened as a file cannot start one, and there scanning pauses while it thinks (up to about 2 s early in a game). Each board slot, each card in a hand, the turn label and each score is taken as what most of the recent reads agree on (3 of the last 5 at 5 a second; 2 of 3 at 2, 5 of 9 at 10, 8 of 15 at 20 a second), card by card, so a read that catches a card mid-animation (a wrong rank, a "?", a Joker flash) is outvoted by the others even when no two reads are exactly alike; until enough agree, what is shown stays. A change shows about half a second after it happens. When a card's old reading is voted out a read or two before its new one is agreed (common mid-animation), the hand shown stays as it was for up to a second instead of flashing a "?" (`PortauScan.vote`, `tests/scan-vote.js`, `tests/scan-vote-live.js`, `tests/scan-rate.js`, `tests/worker.js`). A card it cannot recognise (or whose rank the reads keep disagreeing on) also goes into a **Needs your help** tray (pulsing red) with a picture of the card's corner taken when it was seen; it stays there until you tap it and pick its rank, or clear the tray, so a fast refresh cannot hide it. In live mode a card only goes in when the same shape sits in the same place in as many recent reads as a vote needs (3 of the last 5 at 5 a second), so cards caught sliding in or out stay out of it, and nothing goes in once the board is full (the end-of-game screen dims and moves the cards). Shapes in the green and yellow of the face-card artwork are ignored too: rank marks are always printed in blue or red (`tests/scan-tray.js`). While a card stays unread, the answer says **Not final** and which hand it is in: an unread House card is averaged over (it could be the Q or Joker that wins the House the last slot), so the advice can differ from what you'd do knowing it, and an unread card of yours is left out. Identify it and the answer updates.

Your cards are the bottom row in the game, the House's the top row. Every play ends a turn: right after a play the board already shows the new card while the game's turn label still shows the player who made it, so the page passes the turn itself on every card that lands (until the label agrees). On the House's turn the page only says *House's turn: wait* and shows its likely move as information.

Trades you make in the game are worked out from the start of the turn: on the same turn with the same board, each point your score has dropped is one trade. Cards that were not in your hand when the turn began were drawn by trading (they can be played, not traded again), and the cards that left are counted as discarded. If the same rank comes back, the hand looks unchanged; the rank the page told you to trade is the one marked. A new turn starts whenever the board or the turn changes, so marks never carry over, even when one reading catches your play and the House's reply together. Live mode smooths out flicker: while the board and the turn stay the same, a card can only leave a hand by a trade, which costs a point. So a card that drops to "?" keeps its last reading, a card that turns into another rank while that player's score stays the same is treated as a misread, and a card that only arrives (the draw) is accepted. A card still sliding into its slot can look like a Joker for a moment; if a hand just lost that rank and no hand lost a Joker, it is taken as the card. The cyan glow around playable cards is ignored when reading ranks; where it washes out one side of a rank so only part of it is found, the box is tried again at the usual widths for its height and taken only on a clear match. A J corner with the JOKER lettering below it is read as a Joker.

## Match log

Every change of the game is recorded in your browser: each scan, each "Did this", and your own edits, with the advice shown at that moment. Each card is marked by how it got there: plain = read with confidence, `~` = read but not sure, `?` = not recognised (left out of the advice), `*` = entered or corrected by hand. Each entry is checked against the one before: a board card that vanishes or changes, a card played that was in neither hand, more copies of a card than the deck holds, or several cards appearing at once (missed steps) marks it **needs review**, and a scan that needs review keeps a small picture of the screen. Correcting a `?` later fills it in on the earlier entries too. Add a note to any entry to say what really happened. In live mode the log also keeps full-size close-ups of card corners the scanner could not read or was unsure of (each shape once, the newest 24), with its nearest guess and the shape fingerprint, so they can be turned into built-in shapes. **Download log** saves everything (entries, legend, settings, pictures, close-ups) as one JSON file to send in when a match needs checking. A cleared board, three or more board cards gone at once, or New game starts a new match in the log.

## Develop
No build step. Open `index.html`, or serve the folder. Tests: `node tests/run.js` checks the engine against an independent brute-force solver (plays, single trades, ending the turn, Trade All) and the trading rules. `node tests/calibrate.js` re-measures the win-chance table. `node tests/selfplay.js A B games` plays full matches between two strategies (greedy, holdjk, deny, denyhold, capfirst, tradeearly, solver1–4) and prints who finishes ahead.

Not affiliated with or endorsed by Digital Extremes. Warframe and Portau belong to Digital Extremes.
