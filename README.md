# Portau Solver

**▶ Use it here: https://thisisskay.github.io/portau-solver/**

Fan-made move solver for **Portau**, the 13-slot card minigame in Warframe. Enter the board and both face-up hands; it ranks every legal play by points now and by a look-ahead that averages unknown draws and assumes the House replies well. With no legal play it compares ending the turn, trading a card and redrawing.

Everything runs in your browser. Nothing is uploaded.

## Rules assumed
- Slots A to K; a rank card only goes in its own slot, a Joker in any empty slot.
- Points: nearest card on each side; open on either side = 2, equal gaps = 7, unequal = 4. Jokers on the board count as cards.
- Playing a rank card onto a Joker takes the Joker into your hand, draws nothing, scores 0 (1 is a setting).
- Trade (1 point in Update 45, 2 in the tournament rules) and redraw only when you have no legal play.

## Develop
No build step. Open `index.html`, or serve the folder. Tests: `node tests/run.js` (checks the engine against an independent brute-force solver).

Not affiliated with or endorsed by Digital Extremes. Warframe and Portau belong to Digital Extremes.
