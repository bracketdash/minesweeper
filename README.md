# Minesweeper

Play Minesweeper with advice at your side: which squares are safe to open, which are certainly mines, and, when nothing is certain, the best square to guess. It can help with a game you're playing somewhere else too, or play one by itself.

1. Go here: https://bracketdash.github.io/minesweeper/
2. Pick the board: 9 × 9 (Beginner, 10 mines), 16 × 16 (Intermediate, 40) or 30 × 16 (Expert, 99). Change the number of mines with − and + if you like.
3. **Play here** has a game ready for you. Tap a square to open it, and press and hold (or right-click, or press F) to flag one. The first square is always safe. The same advice shows, and the blue button opens the best square. Undo works even after a mine goes off. Turn off **Show hints** to work it out yourself.
4. Playing somewhere else? Tap **Help with my game**, then tap a square and what it shows in your game: a number from 0 to 8, a flag, or still covered. On a keyboard, the arrow keys move, digits enter numbers, F flags, and Backspace, Delete or . covers a square again.
5. Or try a random board: one from the middle of a real game, the size you picked.
6. The advice updates as you go. Green squares are safe to open and red ones are certainly mines. When nothing is certain, the best guess is ringed, with its chance of being a mine. Turn on *Show the odds on every square* to see every covered square's chance.
7. **Auto** plays the whole game: it flags every certain mine, opens what's safe, and guesses only when it has to. Turn on *Start another when it's over* to keep it going. The line under the buttons counts the wins.

If the numbers can't all be true at once (a typo, say, or the wrong number of mines), the advice turns red and says so. Undo goes back a step, Clear covers every square, and the board is saved in your browser. On a phone, the 30 × 16 board scrolls sideways; on a big screen, the pad sits beside the board, and every board fits the window's height.

## How it works

The helper counts every way the mines could be laid that fits what you've entered: each number, the flags (taken as mines), and the total. A square's chance is the share of those ways that put a mine on it.

There can be far too many ways to list, so it counts them in pieces. Covered squares beside a number are grouped with the others that share a number with them; each group is counted on its own, by going through its squares in order and remembering, for each situation (how many mines each number still waiting has so far), how many ways the rest can go. Covered squares away from every number all look alike: whatever mines the groups leave over are spread among them, in C(squares, mines) ways. Even a 30 × 16 board takes a few milliseconds, and a made-up one with long stripes of numbers well under a second.

The random boards (10 of each size, in `puzzles.js`) come from real games: mines laid at random, a first click on a 0, then a few rounds of opening what was certainly safe and flagging some certain mines, stopping while there's still something safe to open.

When nothing is certain, the best guess is the square least likely to be a mine. Of equally likely squares, it picks the one with the fewest covered neighbors, which is likeliest to open more of the board: on a fresh board, a corner.

In a game played here, the helper sees only what you see: where the mines are never goes into the odds. Your flags don't either, so a flag in the wrong place can't lead it astray, and a flagged square that's safe is ringed in green.

Playing by its own advice, it wins about 96 in 100 games on 9 × 9, 87 on 16 × 16 and 51 on 30 × 16. That's helped by the first square, which always opens a patch.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the Auto button, the help window and the light / dark / system switch. Its utils plugin saves the board with its undo history, moves between squares with the arrow keys, finds each square's neighbors and picks the random boards. All of it loads from jsDelivr, and the switch for how fast Auto goes comes from [Hatchlings](https://github.com/bracketdash/hatchlings), so the folder is just the page, `app.js` (the page's code), `engine.js` (the odds, and laying the mines), `puzzles.js` (the random boards) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/engine.test.js` checks hand-worked boards, the odds against a plain count of every way to lay the mines (on 200+ small boards), that safe squares are safe and certain mines are mines in real games, that made-up boards with long stripes of numbers are answered quickly, that every random board fits its rules and has something safe to open, and plays whole games on each size by the advice. It also checks that the mines are laid clear of the first square and that opening a 0 opens everything around it. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
