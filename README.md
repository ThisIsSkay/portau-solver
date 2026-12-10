# Portau Solver

**▶ Use it here: https://thisisskay.github.io/portau-solver/**

Fan-made move solver for **Portau**, the 13-slot card minigame in Warframe. Enter the board and both face-up hands; it ranks every legal play by points now and by a look-ahead that averages unknown draws and assumes the House replies well. With no legal play it compares ending the turn, trading a card and redrawing.

Everything runs in your browser. Nothing is uploaded.

## Rules assumed
- Slots A to K; a rank card only goes in its own slot, a Joker in any empty slot.
- Points: nearest card on each side; open on either side = 2, equal gaps = 7, unequal = 4. Jokers on the board count as cards.
- Playing a rank card onto a Joker takes the Joker into your hand, draws nothing, scores 0 (1 is a setting).
- Trade (1 point in Update 45, 2 in the tournament rules) and redraw only when you have no legal play.

## Reading the game screen
The page can read the board, both hands and whose turn it is straight from Warframe, in your browser:
- **Live scan** (Chrome or Edge on PC): click it, pick the Warframe window, and the solver follows the game. Use Windowed or Borderless mode; exclusive Full Screen captures black.
- **Upload** a screenshot, **paste** one (Win+Shift+S, then Ctrl+V), or drag it onto the page.
- **Pop out answer** opens a small always-on-top window with the best move (Chrome and Edge).

Rank shapes are matched against examples. If a card shows red with a "?", tap it and pick its rank once; the page remembers that shape in your browser. *Learned shapes → Copy* gives you text you can send in so the shape gets built in for everyone (`js/templates.js`).

Any window size or shape works: the page finds the row of 13 slots wherever it is in the picture and at whatever size, then reads everything else from there. So a small window, 4:3 or ultrawide with black bars, or sharing your whole screen with Warframe in a corner all work. Tested from an 1100-px-wide window up to 3440×1440. If it can't find the table, it says so and leaves your board alone.

Scores are not read yet; enter them by hand if you want the edge to show the real totals.

## Develop
No build step. Open `index.html`, or serve the folder. Tests: `node tests/run.js` (checks the engine against an independent brute-force solver).

Not affiliated with or endorsed by Digital Extremes. Warframe and Portau belong to Digital Extremes.
