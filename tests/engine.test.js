// Minesweeper Helper checks. Run with: npm test, or node tests/engine.test.js
// The odds are checked against a plain count written here from scratch: try
// every way to put the unflagged mines among the covered squares, keep the
// ways every number agrees with, and count how often each square has a mine.
const { check, eq, section, done } = require("./check.js").suite();
const M = require("../engine.js");
const Random = require("playset/utils").random;
const BOARDS = require("../puzzles.js");
const { COVERED, FLAG } = M;

/** The squares around square i, worked out here the plain way. */
function around(rows, cols, i) {
  const r = Math.floor(i / cols), c = i % cols, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc;
    if ((dr || dc) && rr >= 0 && cc >= 0 && rr < rows && cc < cols) out.push(rr * cols + cc);
  }
  return out;
}

/** The chance of a mine on each covered square, by trying every placement. null if none fits. */
function plainOdds(rows, cols, cells, mines) {
  const covered = [];
  cells.forEach((v, i) => v === COVERED && covered.push(i));
  const left = mines - cells.filter((v) => v === FLAG).length;
  const hits = new Array(cells.length).fill(0);
  let fits = 0;
  const mine = new Uint8Array(cells.length);
  cells.forEach((v, i) => v === FLAG && (mine[i] = 1));
  (function go(k, placed) {
    if (placed > left) return;
    if (k === covered.length) {
      if (placed !== left) return;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] >= 0 && around(rows, cols, i).reduce((t, j) => t + mine[j], 0) !== cells[i]) return;
      }
      fits++;
      covered.forEach((i) => (hits[i] += mine[i]));
      return;
    }
    for (const m of [0, 1]) {
      mine[covered[k]] = m;
      go(k + 1, placed + m);
    }
    mine[covered[k]] = 0;
  })(0, 0);
  return fits ? cells.map((v, i) => (v === COVERED ? hits[i] / fits : null)) : null;
}

/** A game in progress: mines laid at random, then some squares opened (with 0s opening their neighbors) and some mines flagged. */
function midGame(rows, cols, mines, rng, opens) {
  const N = rows * cols;
  const order = Random.shuffle([...Array(N).keys()], rng);
  const isMine = new Uint8Array(N);
  order.slice(0, mines).forEach((i) => (isMine[i] = 1));
  const count = (i) => around(rows, cols, i).reduce((t, j) => t + isMine[j], 0);
  const cells = new Array(N).fill(COVERED);
  const open = (i) => {
    const todo = [i];
    while (todo.length) {
      const j = todo.pop();
      if (cells[j] !== COVERED || isMine[j]) continue;
      cells[j] = count(j);
      if (!cells[j]) todo.push(...around(rows, cols, j));
    }
  };
  for (let n = 0; n < opens; n++) open(order[mines + Math.floor(rng() * (N - mines))]);
  order.slice(0, mines).forEach((i) => { if (rng() < 0.3) cells[i] = FLAG; });
  return { cells, isMine, open };
}

const close = (a, b) => a === b || (a !== null && b !== null && Math.abs(a - b) < 1e-9);

section("By hand", () => {
  // A 1 on the left edge with two covered squares beside it: 50/50 between them.
  // 2 × 3 board, 1 mine: [1, ?, ?] / [1, ?, ?]... keep it small and certain instead.
  const a = M.analyze(1, 3, [1, COVERED, COVERED], 1);
  eq("a 1 at the end of a row: the square next to it is the mine", [a.ok, a.mines, a.safe], [true, [1], [2]]);
  const b = M.analyze(1, 3, [COVERED, 1, COVERED], 1);
  eq("a 1 between two squares: even odds", [b.odds[0], b.odds[2]], [0.5, 0.5]);
  const c = M.analyze(1, 3, [COVERED, 2, COVERED], 1);
  check("a 2 with only one mine on the board: nothing fits", !c.ok);
  const d = M.analyze(2, 2, [FLAG, 1, 1, COVERED], 1);
  eq("a flagged mine counts toward the numbers and the total", [d.ok, d.safe], [true, [3]]);
  const e = M.analyze(3, 3, new Array(9).fill(COVERED), 1);
  check("a fresh board: every square 1 in 9", e.ok && e.odds.every((p) => close(p, 1 / 9)));
  eq("and the first square to try is a corner", [0, 2, 6, 8].includes(e.best), true);
  const f = M.analyze(1, 3, [0, COVERED, COVERED], 1);
  eq("a 0 makes its neighbors safe", [f.safe, f.mines], [[1], [2]]);
  check("too many flags: nothing fits", !M.analyze(1, 3, [FLAG, FLAG, 1], 1).ok);
  check("a number bigger than its covered squares: nothing fits", !M.analyze(1, 2, [2, COVERED], 2).ok);
  eq("mines left, after flags", M.analyze(2, 2, [FLAG, COVERED, COVERED, COVERED], 3).left, 2);
});

section("Against a plain count", () => {
  const rng = Random.seeded(5);
  let tried = 0, unsure = 0;
  for (let t = 0; t < 300; t++) {
    const rows = 3 + Math.floor(rng() * 3), cols = 3 + Math.floor(rng() * 3);
    const mines = 2 + Math.floor(rng() * 4);
    const { cells } = midGame(rows, cols, mines, rng, 1 + Math.floor(rng() * 3));
    // Now and then, a number changed so that it might not fit any more.
    if (t % 5 === 0) {
      const opened = cells.map((v, i) => (v >= 0 ? i : -1)).filter((i) => i >= 0);
      if (opened.length) cells[opened[Math.floor(rng() * opened.length)]] = Math.floor(rng() * 4);
    }
    if (cells.filter((v) => v === COVERED).length > 18) continue;
    tried++;
    const plain = plainOdds(rows, cols, cells, mines);
    const mine = M.analyze(rows, cols, cells, mines);
    if (!plain !== !mine.ok || (plain && !plain.every((p, i) => close(p, mine.odds[i])))) {
      check(`board ${rows} × ${cols}, ${mines} mines: ${cells.join(",")}`, false, JSON.stringify({ plain, mine: mine.odds }));
      return;
    }
    if (plain && plain.some((p) => p !== null && p > 0 && p < 1)) unsure++;
  }
  check(`the odds match on ${tried} boards`, tried > 200, tried);
  check("many of them with real guesswork in them", unsure > 50, unsure);
});

section("The advice", () => {
  const rng = Random.seeded(9);
  let ok = true, guesses = 0;
  for (let t = 0; t < 200 && ok; t++) {
    const { cells, isMine } = midGame(6, 6, 6, rng, 2);
    const a = M.analyze(6, 6, cells, 6);
    if (!a.ok) { ok = false; break; }
    // Every square called safe really is safe, and every certain mine is a mine.
    if (a.safe.some((i) => isMine[i]) || a.mines.some((i) => !isMine[i])) ok = false;
    // The square to try is safe if any is, and otherwise no likelier to be a mine than any other.
    const covered = cells.map((v, i) => (v === COVERED ? i : -1)).filter((i) => i >= 0);
    if (a.safe.length ? !a.safe.includes(a.best) : covered.some((i) => a.odds[i] < a.odds[a.best] - 1e-9)) ok = false;
    if (!a.safe.length) guesses++;
  }
  check("on 200 games, safe means safe, sure means sure, and the pick is the best", ok);
  check("including ones that needed a guess", guesses > 10, guesses);
});

section("Made-up boards", () => {
  // Long stripes of numbers beside long stripes of covered squares have more
  // arrangements than could ever be listed one by one; the counting must still be quick.
  for (const v of [1, 2, 3]) {
    for (const [what, open] of [["rows", (i) => Math.floor(i / 30) % 2 === 0], ["columns", (i) => (i % 30) % 2 === 0]]) {
      const cells = Array.from({ length: 480 }, (_, i) => (open(i) ? v : COVERED));
      const t0 = Date.now();
      const a = M.analyze(16, 30, cells, 99);
      const ms = Date.now() - t0;
      check(`Expert, every other ${what} all ${v}s: answered within 2 seconds`, ms < 2000, `${ms} ms`);
      check(`... with every chance between 0 and 1`, !a.ok || a.odds.every((p) => p === null || (p >= -1e-9 && p <= 1 + 1e-9)));
    }
  }
});

section("The random boards", () => {
  for (const key of Object.keys(M.LEVELS)) {
    const L = M.LEVELS[key], list = BOARDS[key] || [];
    let ok = true;
    for (const text of list) {
      const cells = [...text].map((ch) => (ch === "." ? COVERED : ch === "F" ? FLAG : +ch));
      const a = cells.length === L.rows * L.cols && cells.every((v) => v >= FLAG && v <= 8) && M.analyze(L.rows, L.cols, cells, L.mines);
      // Fits the rules with the usual mines, has something safe to open, and is mid-game: some opened, plenty covered.
      if (!a || !a.ok || !a.safe.length || !cells.some((v) => v >= 0) || cells.filter((v) => v === COVERED).length < cells.length / 3) {
        ok = false;
        check(`${L.name}: ${text}`, false);
      }
    }
    check(`${L.name}: ${list.length} boards, each one a game in progress with something safe to open`, ok && list.length >= 8);
    check(`${L.name}: all different`, new Set(list).size === list.length);
  }
});

section("A game played here", () => {
  for (const L of Object.values(M.LEVELS)) {
    const rng = Random.seeded(L.cols);
    let laid = true, opened = true;
    for (let g = 0; g < 200; g++) {
      const first = Math.floor(rng() * L.rows * L.cols), hidden = M.lay(L.rows, L.cols, L.mines, first, rng), mine = new Set(hidden);
      if (mine.size !== L.mines || [first, ...around(L.rows, L.cols, first)].some((i) => mine.has(i))) laid = false;
      const cells = M.open(L.rows, L.cols, new Array(L.rows * L.cols).fill(COVERED), hidden, first);
      // Every number is right, no mine is open, and nothing beside a 0 is left covered.
      cells.forEach((v, i) => {
        if (v === COVERED) return;
        const near = around(L.rows, L.cols, i);
        if (mine.has(i) || v !== near.filter((j) => mine.has(j)).length || (!v && near.some((j) => cells[j] === COVERED))) opened = false;
      });
      if (cells[first] !== 0) opened = false;
    }
    check(`${L.name}: the right number of mines, clear of the first square`, laid);
    check(`${L.name}: opening it opens the whole patch, and only that`, opened);
  }
  check("too many mines to leave a patch: still not on the first square", Array.from({ length: 50 }, () => M.lay(9, 9, 80, 40)).every((h) => h.length === 80 && !h.includes(40)));
});

section("Playing whole games", () => {
  // Play by the advice, on each size, timing every look; a lost game is just bad luck.
  for (const [key, games] of [["beginner", 30], ["intermediate", 10], ["expert", 6]]) {
    const L = M.LEVELS[key];
    const rng = Random.seeded(key.length);
    let won = 0, slowest = 0, looks = 0;
    for (let g = 0; g < games; g++) {
      const { cells, isMine, open } = midGame(L.rows, L.cols, L.mines, rng, 0);
      for (;;) {
        const t0 = Date.now();
        const a = M.analyze(L.rows, L.cols, cells, L.mines);
        slowest = Math.max(slowest, Date.now() - t0);
        looks++;
        if (!a.ok) { check(`${L.name}: the advice always fits a real game`, false); return; }
        a.mines.forEach((i) => (cells[i] = FLAG));
        if (!cells.includes(COVERED)) { won++; break; }
        const next = a.safe.length ? a.safe : [a.best];
        if (next.some((i) => isMine[i])) break; // a guess went wrong
        next.forEach(open);
      }
    }
    check(`${L.name}: ${games} games, ${looks} looks, each under a second`, slowest < 1000, `${slowest} ms`);
    check(`${L.name}: wins some (${won} of ${games})`, won > 0);
  }
});

done();
