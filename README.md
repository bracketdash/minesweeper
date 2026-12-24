# Minesweeper Helper

For a game of Minesweeper you're playing somewhere else: copy in what your board shows, and the helper says which squares are safe to open, which are certainly mines, and, when nothing is certain, the best square to guess.

1. Go here: https://bracketdash.github.io/minesweeper/
2. Pick the board: 9 × 9 (Beginner, 10 mines), 16 × 16 (Intermediate, 40) or 30 × 16 (Expert, 99). Change the number of mines with − and + if your game uses another.
3. Tap a square, then what it shows in your game: a number from 0 to 8, a flag, or still covered. On a keyboard, the arrow keys move, digits enter numbers, F flags, and Backspace, Delete or . covers a square again.
4. Or try a random board: one from the middle of a real game, the size you picked.
5. The advice updates as you go. Green squares are safe to open and red ones are certainly mines. When nothing is certain, the best guess is ringed, with its chance of being a mine. Turn on *Show the odds on every square* to see every covered square's chance.

If the numbers can't all be true at once (a typo, say, or the wrong number of mines), the advice turns red and says so. Undo goes back a step, Clear covers every square, and the board is saved in your browser. On a phone, the 30 × 16 board scrolls sideways; on a big screen, the pad sits beside the board, and every board fits the window's height.

## How it works

The helper counts every way the mines could be laid that fits what you've entered: each number, the flags (taken as mines), and the total. A square's chance is the share of those ways that put a mine on it.

There can be far too many ways to list, so it counts them in pieces. Covered squares beside a number are grouped with the others that share a number with them; each group is counted on its own, by going through its squares in order and remembering, for each situation (how many mines each number still waiting has so far), how many ways the rest can go. Covered squares away from every number all look alike: whatever mines the groups leave over are spread among them, in C(squares, mines) ways. Even a 30 × 16 board takes a few milliseconds, and a made-up one with long stripes of numbers well under a second.

The random boards (10 of each size, in `puzzles.js`) come from real games: mines laid at random, a first click on a 0, then a few rounds of opening what was certainly safe and flagging some certain mines, stopping while there's still something safe to open.

When nothing is certain, the best guess is the square least likely to be a mine. Of equally likely squares, it picks the one with the fewest covered neighbors, which is likeliest to open more of the board: on a fresh board, a corner.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. Its utils plugin saves the board with its undo history, moves between squares with the arrow keys, finds each square's neighbors and picks the random boards. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `engine.js` (the odds), `puzzles.js` (the random boards) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/engine.test.js` checks hand-worked boards, the odds against a plain count of every way to lay the mines (on 200+ small boards), that safe squares are safe and certain mines are mines in real games, that made-up boards with long stripes of numbers are answered quickly, that every random board fits its rules and has something safe to open, and plays whole games on each size by the advice. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
